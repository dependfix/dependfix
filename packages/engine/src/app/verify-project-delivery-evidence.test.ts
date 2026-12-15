// verify-project-delivery-evidence.test.ts — 交付前的验证证据口径（2026-12-02）。
//
// 背景：`momei#1136` / `caomei-ui#105` / `rss-impact-server#1207` 三个账号级 PR 在验证未全绿时
// 被创建。沙箱基线只能证明「同一命令在本次执行环境里也红」，无法区分「目标仓库本就红」与
// 「环境受限导致的假红」。本文件锁定三条新判定：
// - 环境受限（超时 / OOM / 终止未确认）一律不构成既有失败豁免；
// - 默认分支 CI 全绿时否决豁免（CI 绿而沙箱红 = 假红），CI 红才支持既有失败；
// - 首失败短路后未执行的门禁命令视为未验证，阻断交付（安装命令失败除外，走专属降级通道）。
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CiAlignmentRecord, CiDefaultBranchHealth } from '@dependfix/core'
import type { CommandResult } from '../runners/verification-runner'
import type { AppContext } from './helpers'
import { verifyProject } from './verify-project'

const verificationRunnerMock = vi.hoisted(() => ({
    runVerification: vi.fn(),
}))

const ciAlignmentMock = vi.hoisted(() => ({
    buildCiAlignmentRecord: vi.fn(),
}))

vi.mock('../runners/verification-runner', async (importOriginal) => {
    const actual = await importOriginal<typeof import('../runners/verification-runner')>()
    return { ...actual, runVerification: verificationRunnerMock.runVerification }
})

// 只替换记录构建（健康预检入口），保留 planCiMirrorCommands 等真实导出
vi.mock('../github/ci-alignment', async (importOriginal) => {
    const actual = await importOriginal<typeof import('../github/ci-alignment')>()
    return { ...actual, buildCiAlignmentRecord: ciAlignmentMock.buildCiAlignmentRecord }
})

const CHAIN = [
    'pnpm install --frozen-lockfile',
    'pnpm lint',
    'pnpm build',
    'pnpm typecheck',
    'pnpm test',
]

function ok(command: string): CommandResult {
    return { command, exitCode: 0, durationMs: 1, stdout: '', stderr: '' }
}

function fail(command: string, overrides: Partial<CommandResult> = {}): CommandResult {
    return { command, exitCode: 1, durationMs: 1, stdout: '', stderr: 'failure', ...overrides }
}

/** 修复前基线：除 `redCommand` 外全绿（默认链形态）。 */
function baselineRedAt(redCommand: string, overrides: Partial<CommandResult> = {}): CommandResult[] {
    return CHAIN.map((command) => (command === redCommand ? fail(command, overrides) : ok(command)))
}

function alignmentRecord(
    health?: CiDefaultBranchHealth[],
    overrides: Partial<CiAlignmentRecord> = {},
): CiAlignmentRecord {
    return {
        repository: 'foo/bar',
        // 与计划链等长 ⇒ recordCiAlignment 走「命令集未增长」复用分支，不发 API 调用
        commands: [...CHAIN],
        status: 'aligned',
        ciCategories: [],
        extraInExecution: [],
        missingInExecution: [],
        workflows: [],
        ...(health ? { defaultBranchHealth: health } : {}),
        ...overrides,
    }
}

describe('verifyProject 交付证据口径', () => {
    let workDir: string

    beforeEach(() => {
        workDir = mkdtempSync(join(tmpdir(), 'dependfix-verify-evidence-'))
        writeFileSync(join(workDir, 'package.json'), JSON.stringify({
            name: 'fixture',
            version: '1.0.0',
            scripts: { lint: 'eslint .', build: 'tsc', typecheck: 'tsc --noEmit', test: 'vitest run' },
        }, null, 2))
        verificationRunnerMock.runVerification.mockReset()
        verificationRunnerMock.runVerification.mockResolvedValue({ success: true, commandResults: [] })
        ciAlignmentMock.buildCiAlignmentRecord.mockReset()
    })

    afterEach(() => {
        rmSync(workDir, { recursive: true, force: true })
    })

    function makeCtx(ciAlignment: CiAlignmentRecord[] = []): Pick<
        AppContext,
        'config' | 'customCommands' | 'logger' | 'workDir' | 'allErrors' | 'ciAlignment'
    > {
        return {
            config: {} as AppContext['config'],
            customCommands: undefined,
            logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } as unknown as AppContext['logger'],
            workDir,
            allErrors: [],
            ciAlignment,
        }
    }

    // -----------------------------------------------------------------------
    // A：环境受限失败不构成既有失败豁免
    // -----------------------------------------------------------------------

    it('修复后 test 堆 OOM + 基线同命令也红 → 不豁免（环境受限未验证，阻断交付）', async () => {
        verificationRunnerMock.runVerification.mockResolvedValue({
            success: false,
            failedCommand: 'pnpm test',
            commandResults: [...CHAIN.slice(0, 4).map(ok), fail('pnpm test', {
                exitCode: 1,
                oomKilled: true,
                stderr: 'FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory',
            })],
        })
        const ctx = makeCtx()

        const actions = await verifyProject(ctx, 'foo/bar', { baseline: baselineRedAt('pnpm test') })

        const testAction = actions.find((action) => action.target === 'pnpm test')
        expect(testAction?.success).toBe(false)
        expect(testAction?.preExisting).toBeUndefined()
        expect(testAction?.oomKilled).toBe(true)
        expect(ctx.allErrors.some((error) => error.category === 'PRE_EXISTING_FAILURE')).toBe(false)
        expect(ctx.logger.warn).toHaveBeenCalledWith(expect.stringContaining('not eligible for pre-existing exemption'))
        expect(ctx.logger.warn).toHaveBeenCalledWith(expect.stringContaining('exit code 1 — FATAL ERROR: Reached heap limit'))
    })

    it('修复后 test 超时 + 基线同命令也红 → 不豁免（超时不算仓库既有失败）', async () => {
        verificationRunnerMock.runVerification.mockResolvedValue({
            success: false,
            failedCommand: 'pnpm test',
            commandResults: [...CHAIN.slice(0, 4).map(ok), fail('pnpm test', {
                exitCode: -1,
                timedOut: true,
                durationMs: 600_000,
            })],
        })
        const ctx = makeCtx()

        const actions = await verifyProject(ctx, 'foo/bar', { baseline: baselineRedAt('pnpm test') })

        expect(actions.find((action) => action.target === 'pnpm test')?.preExisting).toBeUndefined()
    })

    it('基线中的超时 / OOM 不构成豁免证据（未知不算既有）', async () => {
        verificationRunnerMock.runVerification.mockResolvedValue({
            success: false,
            failedCommand: 'pnpm test',
            commandResults: [...CHAIN.slice(0, 4).map(ok), fail('pnpm test')],
        })
        const ctx = makeCtx()
        const baseline = baselineRedAt('pnpm test', { exitCode: -1, timedOut: true })

        const actions = await verifyProject(ctx, 'foo/bar', { baseline })

        expect(actions.find((action) => action.target === 'pnpm test')?.preExisting).toBeUndefined()
    })

    // -----------------------------------------------------------------------
    // B：默认分支 CI 健康作为仓库侧证据
    // -----------------------------------------------------------------------

    it('CI 全绿 + 基线红 + 沙箱仍红 → 否决豁免（沙箱假红，判本次失败）', async () => {
        verificationRunnerMock.runVerification.mockResolvedValue({
            success: false,
            failedCommand: 'pnpm test',
            commandResults: [...CHAIN.slice(0, 4).map(ok), fail('pnpm test')],
        })
        const ctx = makeCtx([alignmentRecord([{ path: '.github/workflows/test.yml', conclusion: 'success' }])])

        const actions = await verifyProject(ctx, 'foo/bar', {
            baseline: baselineRedAt('pnpm test'),
            ciAlignment: { client: {} as never },
        })

        expect(actions.find((action) => action.target === 'pnpm test')?.preExisting).toBeUndefined()
        expect(ctx.allErrors.some((error) => error.category === 'PRE_EXISTING_FAILURE')).toBe(false)
    })

    it('CI 有失败 + 基线红 → 保留豁免（仓库侧证据支持既有失败）', async () => {
        verificationRunnerMock.runVerification.mockResolvedValue({
            success: false,
            failedCommand: 'pnpm test',
            commandResults: [...CHAIN.slice(0, 4).map(ok), fail('pnpm test')],
        })
        const ctx = makeCtx([alignmentRecord([{ path: '.github/workflows/test.yml', conclusion: 'failure' }])])

        const actions = await verifyProject(ctx, 'foo/bar', {
            baseline: baselineRedAt('pnpm test'),
            ciAlignment: { client: {} as never },
        })

        expect(actions.find((action) => action.target === 'pnpm test')?.preExisting).toBe(true)
    })

    it('有 CI 证据源但健康预检失败 → 未知不算既有，不豁免', async () => {
        verificationRunnerMock.runVerification.mockResolvedValue({
            success: false,
            failedCommand: 'pnpm test',
            commandResults: [...CHAIN.slice(0, 4).map(ok), fail('pnpm test')],
        })
        const ctx = makeCtx([alignmentRecord(undefined, { healthUnavailableReason: 'api rate limited' })])

        const actions = await verifyProject(ctx, 'foo/bar', {
            baseline: baselineRedAt('pnpm test'),
            ciAlignment: { client: {} as never },
        })

        expect(actions.find((action) => action.target === 'pnpm test')?.preExisting).toBeUndefined()
    })

    it('无 GitHub 客户端（本地 / pnpm-audit）→ 无证据源，维持既有基线口径', async () => {
        verificationRunnerMock.runVerification.mockResolvedValue({
            success: false,
            failedCommand: 'pnpm test',
            commandResults: [...CHAIN.slice(0, 4).map(ok), fail('pnpm test')],
        })
        const ctx = makeCtx()

        const actions = await verifyProject(ctx, 'foo/bar', {
            baseline: baselineRedAt('pnpm test'),
            ciAlignment: { client: null },
        })

        expect(actions.find((action) => action.target === 'pnpm test')?.preExisting).toBe(true)
    })

    // -----------------------------------------------------------------------
    // C：未执行完的门禁命令视为未验证
    // -----------------------------------------------------------------------

    it('首失败短路（非安装命令）→ 补「未验证」失败动作并写 VERIFICATION_INCOMPLETE', async () => {
        verificationRunnerMock.runVerification.mockResolvedValue({
            success: false,
            failedCommand: 'pnpm lint',
            commandResults: [ok(CHAIN[0]), fail('pnpm lint')],
        })
        const ctx = makeCtx()

        const actions = await verifyProject(ctx, 'foo/bar')

        const incomplete = actions.find((action) => action.target === 'verification chain')
        expect(incomplete?.success).toBe(false)
        expect(incomplete?.error).toContain('pnpm build')
        expect(ctx.allErrors).toEqual([expect.objectContaining({
            repository: 'foo/bar',
            stage: 'verify',
            category: 'VERIFICATION_INCOMPLETE',
            target: 'verification chain',
        })])
        expect(ctx.allErrors[0]!.message).toContain('pnpm test')
    })

    it('noChanges（无写操作）→ 不补未验证动作（零告警仓库出口码不变量）', async () => {
        verificationRunnerMock.runVerification.mockResolvedValue({
            success: false,
            failedCommand: 'pnpm lint',
            commandResults: [ok(CHAIN[0]), fail('pnpm lint')],
        })
        const ctx = makeCtx()

        const actions = await verifyProject(ctx, 'foo/bar', { noChanges: true })

        expect(actions.some((action) => action.target === 'verification chain')).toBe(false)
        expect(ctx.allErrors).toEqual([expect.objectContaining({ category: 'PRE_EXISTING_FAILURE' })])
    })

    it('安装命令失败短路 → 不补未验证动作（走 on-baseline-red 专属降级通道）', async () => {
        verificationRunnerMock.runVerification.mockResolvedValue({
            success: false,
            failedCommand: 'pnpm install --frozen-lockfile',
            commandResults: [fail(CHAIN[0], { stderr: 'ERR_PNPM_BROKEN_LOCKFILE' })],
        })
        const ctx = makeCtx()

        const actions = await verifyProject(ctx, 'foo/bar', {
            baseline: [fail(CHAIN[0], { stderr: 'ERR_PNPM_BROKEN_LOCKFILE' })],
        })

        expect(actions.some((action) => action.target === 'verification chain')).toBe(false)
        // 披露缺口补齐：报告/日志要能看出安装短路后还有门禁命令没跑
        expect(ctx.logger.warn).toHaveBeenCalledWith(expect.stringContaining('stopped at install'))
    })

    it('完整链全部执行 → 不补未验证动作', async () => {
        verificationRunnerMock.runVerification.mockResolvedValue({
            success: false,
            failedCommand: 'pnpm test',
            commandResults: [...CHAIN.slice(0, 4).map(ok), fail('pnpm test')],
        })
        const ctx = makeCtx()

        const actions = await verifyProject(ctx, 'foo/bar')

        expect(actions.some((action) => action.target === 'verification chain')).toBe(false)
        expect(ctx.allErrors).toEqual([])
    })

    it('同一仓库后续完整验证通过 → 清除上一轮留下的未验证条目', async () => {
        const ctx = makeCtx()
        verificationRunnerMock.runVerification.mockResolvedValueOnce({
            success: false,
            failedCommand: 'pnpm lint',
            commandResults: [ok(CHAIN[0]), fail('pnpm lint')],
        })
        await verifyProject(ctx, 'foo/bar')
        expect(ctx.allErrors.some((error) => error.category === 'VERIFICATION_INCOMPLETE')).toBe(true)

        // 第二轮（如跨 major 探针后的整链重验）全绿：后一轮才是当前事实
        verificationRunnerMock.runVerification.mockResolvedValueOnce({
            success: true,
            commandResults: CHAIN.map(ok),
        })
        await verifyProject(ctx, 'foo/bar')

        expect(ctx.allErrors.some((error) => error.category === 'VERIFICATION_INCOMPLETE')).toBe(false)
    })

    it('清除未验证条目按仓库归属：其它仓库的同类条目不受影响', async () => {
        verificationRunnerMock.runVerification.mockResolvedValue({
            success: true,
            commandResults: CHAIN.map(ok),
        })
        const ctx = makeCtx()
        ctx.allErrors.push({
            repository: 'other/repo',
            target: 'verification chain',
            stage: 'verify',
            category: 'VERIFICATION_INCOMPLETE',
            message: 'stale entry of another repository',
        })

        await verifyProject(ctx, 'foo/bar')

        expect(ctx.allErrors).toEqual([expect.objectContaining({
            repository: 'other/repo',
            category: 'VERIFICATION_INCOMPLETE',
        })])
    })

    // 顺序性锁定：健康预检必须在归因判定前写入 ctx.ciAlignment。
    // 若把 recordCiAlignment 移到 actions 映射之后，本用例会退化为 unknown → 不豁免而失败。
    it('CI 红记录在归因判定前取得 → 支持豁免（锁定健康预检顺序）', async () => {
        verificationRunnerMock.runVerification.mockResolvedValue({
            success: false,
            failedCommand: 'pnpm test',
            commandResults: [...CHAIN.slice(0, 4).map(ok), fail('pnpm test')],
        })
        ciAlignmentMock.buildCiAlignmentRecord.mockResolvedValueOnce(alignmentRecord([
            { path: '.github/workflows/test.yml', conclusion: 'failure' },
        ]))
        const ctx = makeCtx()

        const actions = await verifyProject(ctx, 'foo/bar', {
            baseline: baselineRedAt('pnpm test'),
            ciAlignment: { client: {} as never },
        })

        expect(ciAlignmentMock.buildCiAlignmentRecord).toHaveBeenCalledTimes(1)
        expect(actions.find((action) => action.target === 'pnpm test')?.preExisting).toBe(true)
    })

    it.each(['timed_out', 'startup_failure'])('CI 结论 %s 同样支持豁免', async (conclusion) => {
        verificationRunnerMock.runVerification.mockResolvedValue({
            success: false,
            failedCommand: 'pnpm test',
            commandResults: [...CHAIN.slice(0, 4).map(ok), fail('pnpm test')],
        })
        const ctx = makeCtx([alignmentRecord([{ path: '.github/workflows/test.yml', conclusion }])])

        const actions = await verifyProject(ctx, 'foo/bar', {
            baseline: baselineRedAt('pnpm test'),
            ciAlignment: { client: {} as never },
        })

        expect(actions.find((action) => action.target === 'pnpm test')?.preExisting).toBe(true)
    })

    it('修复后终止未确认（terminationUnconfirmed）→ 不豁免', async () => {
        verificationRunnerMock.runVerification.mockResolvedValue({
            success: false,
            failedCommand: 'pnpm test',
            commandResults: [...CHAIN.slice(0, 4).map(ok), fail('pnpm test', { exitCode: -1, terminationUnconfirmed: true })],
        })
        const ctx = makeCtx([alignmentRecord([{ path: '.github/workflows/test.yml', conclusion: 'failure' }])])

        const actions = await verifyProject(ctx, 'foo/bar', {
            baseline: baselineRedAt('pnpm test'),
            ciAlignment: { client: {} as never },
        })

        expect(actions.find((action) => action.target === 'pnpm test')?.preExisting).toBeUndefined()
    })

    it('有客户端但记录里没有健康结论 → 未知不算既有，不豁免', async () => {
        verificationRunnerMock.runVerification.mockResolvedValue({
            success: false,
            failedCommand: 'pnpm test',
            commandResults: [...CHAIN.slice(0, 4).map(ok), fail('pnpm test')],
        })
        ciAlignmentMock.buildCiAlignmentRecord.mockResolvedValueOnce(alignmentRecord(undefined))
        const ctx = makeCtx()

        const actions = await verifyProject(ctx, 'foo/bar', {
            baseline: baselineRedAt('pnpm test'),
            ciAlignment: { client: {} as never },
        })

        expect(actions.find((action) => action.target === 'pnpm test')?.preExisting).toBeUndefined()
    })
})
