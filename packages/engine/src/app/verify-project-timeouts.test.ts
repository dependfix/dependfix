// verify-project-timeouts.test.ts — 验证命令超时披露：动作字段、日志留痕与归因边界。
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { FixError } from '@dependfix/core'
import { resolveCommandTimeoutMs } from '../runners/verification-runner'
import { verifyProject } from './verify-project'

const runVerificationMock = vi.hoisted(() => vi.fn())

vi.mock('../runners/verification-runner', async (importOriginal) => {
    const actual = await importOriginal<typeof import('../runners/verification-runner')>()
    return { ...actual, runVerification: runVerificationMock }
})

const makeCtx = (workDir: string) => {
    const info = vi.fn()
    const warn = vi.fn()
    return {
        info,
        warn,
        ctx: {
            config: {} as never,
            customCommands: ['pnpm test'],
            logger: { info, warn, error: vi.fn(), debug: vi.fn() } as never,
            workDir,
            allErrors: [] as FixError[],
        },
    }
}

describe('verifyProject 超时披露', () => {
    let workDir: string

    afterEach(() => {
        runVerificationMock.mockReset()
        if (workDir) {
            rmSync(workDir, { recursive: true, force: true })
        }
    })

    it('超时动作携带 timedOut / timeoutMs，且不因 noChanges 被标成 preExisting', async () => {
        workDir = mkdtempSync(join(tmpdir(), 'dependfix-verify-timeout-'))
        const { ctx, warn } = makeCtx(workDir)
        runVerificationMock.mockResolvedValueOnce({
            success: false,
            failedCommand: 'pnpm test',
            commandResults: [
                {
                    command: 'pnpm test',
                    exitCode: -1,
                    durationMs: 699_819,
                    timedOut: true,
                    timeoutMs: 600_000,
                    stdout: '',
                    stderr: '',
                },
            ],
        })

        const actions = await verifyProject(ctx, 'foo/bar', { noChanges: true })

        expect(actions[0]).toMatchObject({
            type: 'verification',
            target: 'pnpm test',
            success: false,
            timedOut: true,
            timeoutMs: 600_000,
        })
        // 超时属于 environment-limited：即便零告警 noChanges 也不得渲染成「预存失败可豁免」
        expect(actions[0]?.preExisting).toBeUndefined()
        expect(ctx.allErrors.some((error) => error.category === 'PRE_EXISTING_FAILURE')).toBe(false)
        expect(warn).toHaveBeenCalledWith(expect.stringContaining('not eligible for pre-existing exemption'))
        // 错误文本附带上限，报告 / 日志可直接读出预算缺口依据
        expect(actions[0]?.error).toContain('timed out after 699819ms (limit 600000ms)')
    })

    it('noChanges 下 OOM / 终止未确认同样不豁免（环境受限一律不标 preExisting）', async () => {
        workDir = mkdtempSync(join(tmpdir(), 'dependfix-verify-timeout-env-'))
        const { ctx } = makeCtx(workDir)
        runVerificationMock.mockResolvedValueOnce({
            success: false,
            failedCommand: 'pnpm test',
            commandResults: [
                { command: 'pnpm test', exitCode: 137, durationMs: 12, stdout: '', stderr: '', oomKilled: true },
            ],
        })

        const actions = await verifyProject(ctx, 'foo/bar', { noChanges: true })

        expect(actions[0]?.preExisting).toBeUndefined()
        expect(ctx.allErrors.some((error) => error.category === 'PRE_EXISTING_FAILURE')).toBe(false)
    })

    it('记录 [verify] 命令开始 / 结束行（供运行级超时从日志定位在跑命令）', async () => {
        workDir = mkdtempSync(join(tmpdir(), 'dependfix-verify-timeout-log-'))
        const { ctx, info } = makeCtx(workDir)
        runVerificationMock.mockImplementationOnce(async (params: {
            onCommandStart?: (command: string, timeoutMs: number) => void
            onCommandEnd?: (event: { command: string, timeoutMs: number, exitCode: number, timedOut: boolean }) => void
        }) => {
            params.onCommandStart?.('pnpm test', 600_000)
            params.onCommandEnd?.({ command: 'pnpm test', timeoutMs: 600_000, exitCode: 1, timedOut: false })
            return {
                success: false,
                failedCommand: 'pnpm test',
                commandResults: [
                    { command: 'pnpm test', exitCode: 1, durationMs: 12, stdout: '', stderr: 'boom', timeoutMs: 600_000 },
                ],
            }
        })

        await verifyProject(ctx, 'foo/bar')

        const messages = info.mock.calls.map((call) => String(call[0]))
        expect(messages).toContain('[verify] foo/bar: running "pnpm test" (timeout 600000ms, phase=verify)')
        expect(messages).toContain('[verify] foo/bar: finished "pnpm test" (exit 1, phase=verify)')
    })

    it('验证链命令超时按剩余预算 − 60s 夹取，并保留仓库级覆盖上限', async () => {
        workDir = mkdtempSync(join(tmpdir(), 'dependfix-verify-timeout-clamp-'))
        const { ctx } = makeCtx(workDir)
        const withBudget = { ...ctx, deadlineAt: Date.now() + 5 * 60_000, verifyCommandTimeoutMs: 600_000 }
        runVerificationMock.mockResolvedValueOnce({ success: true, commandResults: [] })
        await verifyProject(withBudget as never, 'foo/bar')
        const params = runVerificationMock.mock.calls.at(-1)?.[0] as { commandTimeoutMs?: number }
        expect(params.commandTimeoutMs).toBeGreaterThan(200_000)
        expect(params.commandTimeoutMs).toBeLessThanOrEqual(240_000)
    })

    it('剩余预算充足时命令超时不高于默认验证超时，无 deadline 时保持缺省', async () => {
        workDir = mkdtempSync(join(tmpdir(), 'dependfix-verify-timeout-default-'))
        const { ctx } = makeCtx(workDir)
        runVerificationMock.mockResolvedValueOnce({ success: true, commandResults: [] })
        await verifyProject({ ...ctx, deadlineAt: Date.now() + 60 * 60_000 } as never, 'foo/bar')
        expect((runVerificationMock.mock.calls.at(-1)?.[0] as { commandTimeoutMs?: number }).commandTimeoutMs)
            .toBe(resolveCommandTimeoutMs())

        runVerificationMock.mockResolvedValueOnce({ success: true, commandResults: [] })
        await verifyProject(ctx as never, 'foo/bar')
        expect((runVerificationMock.mock.calls.at(-1)?.[0] as { commandTimeoutMs?: number }).commandTimeoutMs)
            .toBeUndefined()
    })

    it('预算接近下限时仍执行并产出动作（timeout 夹取到剩余预算）', async () => {
        workDir = mkdtempSync(join(tmpdir(), 'dependfix-verify-timeout-near-'))
        const { ctx } = makeCtx(workDir)
        const deadlineAt = Date.now() + 75_000
        runVerificationMock.mockImplementationOnce(async (params: { commandTimeoutMs?: number }) => ({
            success: false,
            failedCommand: 'pnpm test',
            commandResults: [{
                command: 'pnpm test', exitCode: -1, durationMs: params.commandTimeoutMs ?? 1, timedOut: true,
                timeoutMs: params.commandTimeoutMs, stdout: '', stderr: '',
            }],
        }))
        const actions = await verifyProject({ ...ctx, deadlineAt, verifyCommandTimeoutMs: 600_000 } as never, 'foo/bar')
        expect(actions).toHaveLength(1)
        expect(actions[0]?.timedOut).toBe(true)
        expect(actions[0]?.timeoutMs).toBeGreaterThan(0)
        expect(actions[0]?.timeoutMs).toBeLessThanOrEqual(15_000)
    })

    it('普通失败不携带 timedOut / timeoutMs', async () => {
        workDir = mkdtempSync(join(tmpdir(), 'dependfix-verify-timeout-none-'))
        const { ctx } = makeCtx(workDir)
        runVerificationMock.mockResolvedValueOnce({
            success: false,
            failedCommand: 'pnpm test',
            commandResults: [
                { command: 'pnpm test', exitCode: 1, durationMs: 1, stdout: '', stderr: 'fail', timeoutMs: 600_000 },
            ],
        })

        const actions = await verifyProject(ctx, 'foo/bar')

        expect(actions[0]?.timedOut).toBeUndefined()
        expect(actions[0]?.timeoutMs).toBe(600_000)
    })
})
