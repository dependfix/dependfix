import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { RuntimeConfig } from '../config'
import { applyOverrideLifecycle, planOverrideLifecycle } from './repo-fix-lifecycle'
import type { RepoFixCtx, RepoFixProgress } from './repo-fix'

const dirs: string[] = []

afterEach(() => {
    for (const dir of dirs) {
        rmSync(dir, { recursive: true, force: true })
    }
    dirs.length = 0
})

describe('planOverrideLifecycle', () => {
    it('does no file reads when the feature is disabled', () => {
        // 目录不存在：若实现仍尝试读取会返回 ok:false，而不是 undefined
        expect(planOverrideLifecycle('/definitely/missing', false)).toBeUndefined()
    })

    it('returns candidates and kept reasons when enabled', () => {
        const dir = mkdtempSync(join(tmpdir(), 'dependfix-lifecycle-plan-'))
        dirs.push(dir)
        writeFileSync(join(dir, 'pnpm-workspace.yaml'), 'overrides:\n  gone: ^2.0.0\n  vite: ^7.0.0\n', 'utf-8')
        writeFileSync(join(dir, 'pnpm-lock.yaml'), 'lockfileVersion: \'9.0\'\npackages:\n  \'left-pad@1.0.0\': {}\n', 'utf-8')

        const report = planOverrideLifecycle(dir, true)
        expect(report?.ok).toBe(true)
        expect(report?.removable.map((entry) => entry.key)).toEqual(['gone'])
        expect(report?.entries.find((entry) => entry.key === 'vite')?.status).toBe('kept')
    })

    it('silently skips repositories without workspace files (non-workspace repos)', () => {
        const dir = mkdtempSync(join(tmpdir(), 'dependfix-lifecycle-missing-'))
        dirs.push(dir)
        expect(planOverrideLifecycle(dir, true)).toBeUndefined()
    })
})

const workspace = 'overrides:\n  gone: ^2.0.0\n  left-pad: ^1.1.0\n'
const lockfileWithOverrides = 'lockfileVersion: \'9.0\'\noverrides:\n  gone: ^2.0.0\n  left-pad: ^1.1.0\npackages:\n  \'left-pad@1.0.0\': {}\n'

const makeFixture = (): string => {
    const dir = mkdtempSync(join(tmpdir(), 'dependfix-lifecycle-apply-'))
    dirs.push(dir)
    writeFileSync(join(dir, 'pnpm-workspace.yaml'), workspace, 'utf-8')
    writeFileSync(join(dir, 'pnpm-lock.yaml'), lockfileWithOverrides, 'utf-8')
    return dir
}

const makeCtx = (workDir: string, overrides: Partial<RuntimeConfig> = {}): RepoFixCtx => ({
    config: { dryRun: false, overrideLifecycle: true, ...overrides } as RuntimeConfig,
    workDir,
    logger: { info: vi.fn(), warn: vi.fn(), debug: vi.fn(), error: vi.fn() } as unknown as RepoFixCtx['logger'],
    allActions: [],
    allErrors: [],
} as unknown as RepoFixCtx)

const makeProgress = (workDir: string): RepoFixProgress => {
    const plan = planOverrideLifecycle(workDir, true)
    return {
        alertsCount: 0,
        fixable: 0,
        fixed: 0,
        failed: 0,
        lockfileRepaired: false,
        verificationPassed: undefined,
        verificationBlocking: undefined,
        overrideLifecycle: plan,
        defaultBranch: 'main',
    }
}

describe('applyOverrideLifecycle', () => {
    it('records removed actions when L2 passes', async () => {
        const dir = makeFixture()
        const ctx = makeCtx(dir)
        const progress = makeProgress(dir)
        const install = async (workDir: string): Promise<void> => {
            writeFileSync(join(workDir, 'pnpm-lock.yaml'), 'lockfileVersion: \'9.0\'\noverrides:\n  left-pad: ^1.1.0\npackages:\n  \'left-pad@1.0.0\': {}\n', 'utf-8')
        }
        await applyOverrideLifecycle(ctx, 'owner/repo', progress, { install })

        expect(progress.overrideLifecycleRemoved).toBe(1)
        const removed = ctx.allActions.filter((a) => a.strategy === 'override-lifecycle' && a.success && !a.noOp)
        expect(removed).toHaveLength(1)
        expect(removed[0]).toMatchObject({ target: 'gone', toVersion: 'removed' })
        expect(removed[0]?.removalReason).toContain('依赖解析结果不变')
        expect(readFileSync(join(dir, 'pnpm-workspace.yaml'), 'utf-8')).not.toContain('gone')
    })

    it('records noOp actions with the rollback reason when L2 fails', async () => {
        const dir = makeFixture()
        const ctx = makeCtx(dir)
        const progress = makeProgress(dir)
        const install = async (): Promise<void> => {
            throw new Error('network down')
        }
        await applyOverrideLifecycle(ctx, 'owner/repo', progress, { install })

        expect(progress.overrideLifecycleRemoved).toBeUndefined()
        const removable = ctx.allActions.filter((a) => a.strategy === 'override-lifecycle' && a.target === 'gone')
        expect(removable).toHaveLength(1)
        expect(removable[0]).toMatchObject({ success: true, noOp: true })
        expect(removable[0]?.error).toContain('network down')
        expect(readFileSync(join(dir, 'pnpm-workspace.yaml'), 'utf-8')).toBe(workspace)
    })

    it('does not write in dry-run', async () => {
        const dir = makeFixture()
        const ctx = makeCtx(dir, { dryRun: true })
        const progress = makeProgress(dir)
        const install = vi.fn(() => Promise.resolve())
        await applyOverrideLifecycle(ctx, 'owner/repo', progress, { install })

        expect(install).not.toHaveBeenCalled()
        expect(ctx.allActions.find((a) => a.target === 'gone')?.removalReason).toContain('dry-run')
        expect(readFileSync(join(dir, 'pnpm-workspace.yaml'), 'utf-8')).toBe(workspace)
    })

    it('does not write when the baseline install already failed', async () => {
        const dir = makeFixture()
        const ctx = makeCtx(dir)
        const progress = makeProgress(dir)
        const install = vi.fn(() => Promise.resolve())
        await applyOverrideLifecycle(ctx, 'owner/repo', progress, { skipWrite: true, install })

        expect(install).not.toHaveBeenCalled()
        expect(ctx.allActions.find((a) => a.target === 'gone')?.removalReason).toContain('基线已失败')
    })
})
