// repo-fix-group-batch.test.ts — 组内合批接线（applyGroupUpgrades）。
//
// 锁定接线契约：
// ① ≥2 个可批单元 → 一次合批（不调用逐包 upgradeAlert），记为 fixed 并产动作；
// ② 合批失败（组级验证 / 安装）→ 回退既有逐包路径，且不重复计数；
// ③ 环境性 / 取消 → 短路（环境性落 ENVIRONMENT_ERROR，取消不落），不再逐包重试；
// ④ 预算中止 → 直接返回；
// ⑤ 合批成功后，未入批的包仍走逐包路径（混合组）；
// ⑥ dry-run 不入批（由计划器返回空单元，逐包路径照旧）。
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { NormalizedSecurityAlert } from '@dependfix/core'

const {
    mockPlanBatch,
    mockTryBatch,
    mockUpgradeAlert,
    mockQuickVerify,
    mockSnapshot,
    mockRestore,
    mockBudgetAllows,
    mockIsAbortRequested,
    mockCheckpoint,
} = vi.hoisted(() => ({
    mockPlanBatch: vi.fn(),
    mockTryBatch: vi.fn(),
    mockUpgradeAlert: vi.fn(),
    mockQuickVerify: vi.fn(),
    mockSnapshot: vi.fn(() => ({ snapshot: true })),
    mockRestore: vi.fn(),
    mockBudgetAllows: vi.fn(() => true),
    mockIsAbortRequested: vi.fn(() => false),
    mockCheckpoint: vi.fn(async () => undefined),
}))

vi.mock('./manifest-batch-plan', () => ({ planManifestUpgradeBatch: mockPlanBatch }))
vi.mock('./repo-fix-batch-manifest', () => ({ tryBatchManifestUpgrades: mockTryBatch }))
vi.mock('./upgrade-alert', async (importOriginal) => {
    const actual = await importOriginal<typeof import('./upgrade-alert')>()
    return { ...actual, upgradeAlert: mockUpgradeAlert }
})
vi.mock('./verification-checkpoint', async (importOriginal) => {
    const actual = await importOriginal<typeof import('./verification-checkpoint')>()
    return { ...actual, recordVerificationCheckpoint: mockCheckpoint }
})
vi.mock('./budget', () => ({ budgetAllows: mockBudgetAllows }))
vi.mock('../runners/process-control', async (importOriginal) => {
    const actual = await importOriginal<typeof import('../runners/process-control')>()
    return { ...actual, isAbortRequested: mockIsAbortRequested }
})
vi.mock('../helpers', async (importOriginal) => {
    const actual = await importOriginal<typeof import('../helpers')>()
    return {
        ...actual,
        quickVerifyProject: mockQuickVerify,
        snapshotTrackedFiles: mockSnapshot,
        restoreTrackedFiles: mockRestore,
    }
})

import { applyGroupUpgrades } from './repo-fix-group'
import type { RepoFixCtx, RepoFixProgress } from './repo-fix'

let workDir: string

function makeAlert(packageName: string, id: number): NormalizedSecurityAlert {
    return {
        id,
        repository: 'demo/repo',
        packageName,
        severity: 'high',
        source: 'dependabot',
        fixable: true,
        recommendedVersion: '1.2.0',
        manifestPath: 'package.json',
    } as unknown as NormalizedSecurityAlert
}

function makeCtx(packages: string[] = ['a', 'b']): RepoFixCtx {
    return {
        workDir,
        config: { dryRun: false, upgradeGroups: { base: packages }, rollbackGranularity: 'unit' },
        logger: { info: vi.fn(), warn: vi.fn() },
        allErrors: [],
        allActions: [],
        summary: { alertsConverged: 0, alertsSkipped: 0, alertsSkippedByReason: {} },
        verificationCheckpoints: [],
    } as unknown as RepoFixCtx
}

function makeProgress(): RepoFixProgress {
    return {
        alertsCount: 2,
        fixable: 2,
        fixed: 0,
        failed: 0,
        lockfileRepaired: false,
        verificationPassed: undefined,
        verificationBlocking: undefined,
        defaultBranch: 'main',
    }
}

function makeSets() {
    return { lockfilePath: join(workDir, 'pnpm-lock.yaml'), alerts: [] } as unknown as Parameters<typeof applyGroupUpgrades>[2]
}

function eligibleUnits() {
    return [makeAlert('a', 1), makeAlert('b', 2)].map((alert) => ({
        manifestDir: '.',
        packageName: alert.packageName,
        alert,
        alerts: [alert],
        fromVersion: '1.0.0',
        targetVersion: '1.2.0',
    }))
}

const appliedOutcome = {
    applied: true,
    updates: [
        { packageName: 'a', fromVersion: '1.0.0', toVersion: '1.2.0', isMajor: false },
        { packageName: 'b', fromVersion: '1.0.0', toVersion: '1.2.0', isMajor: false },
    ],
}

beforeEach(() => {
    vi.clearAllMocks()
    workDir = mkdtempSync(join(tmpdir(), 'group-batch-'))
    writeFileSync(join(workDir, 'package.json'), JSON.stringify({ dependencies: { a: '^1.0.0', b: '^1.0.0' } }))
    writeFileSync(join(workDir, 'pnpm-lock.yaml'), 'lockfileVersion: 9.0\n')
    mockPlanBatch.mockResolvedValue({ eligibleUnits: eligibleUnits(), excluded: [] })
    mockUpgradeAlert.mockResolvedValue({ success: true, noOp: false, type: 'dependency-upgrade', repository: 'demo/repo', target: 'x', durationMs: 1 })
    mockQuickVerify.mockResolvedValue(true)
    mockBudgetAllows.mockReturnValue(true)
    mockIsAbortRequested.mockReturnValue(false)
    mockCheckpoint.mockResolvedValue(undefined)
})

afterEach(() => {
    rmSync(workDir, { recursive: true, force: true })
})

describe('applyGroupUpgrades 组内合批', () => {
    it('≥2 单元合批成功：一次安装、逐包不调用、计数与动作齐全', async () => {
        mockTryBatch.mockResolvedValue(appliedOutcome)
        const ctx = makeCtx()
        const progress = makeProgress()
        await applyGroupUpgrades(ctx, 'demo/repo', makeSets(), [makeAlert('a', 1), makeAlert('b', 2)], progress)

        expect(mockTryBatch).toHaveBeenCalledTimes(1)
        // 载荷字段完整（manifestDir / fromVersion / alerts 漏传时用例应红）
        const [calledCtx, calledRepo, calledItems] = mockTryBatch.mock.calls[0] as [unknown, string, Array<Record<string, unknown>>]
        expect(calledCtx).toBe(ctx)
        expect(calledRepo).toBe('demo/repo')
        expect(calledItems).toHaveLength(2)
        expect(calledItems[0]).toMatchObject({
            alert: expect.objectContaining({ packageName: 'a' }),
            manifestDir: '.', fromVersion: '1.0.0', targetVersion: '1.2.0',
        })
        expect(calledItems[0]?.alerts).toHaveLength(1)
        expect(calledItems[1]).toMatchObject({
            alert: expect.objectContaining({ packageName: 'b' }),
            manifestDir: '.', fromVersion: '1.0.0', targetVersion: '1.2.0',
        })
        expect(mockUpgradeAlert).not.toHaveBeenCalled()
        expect(progress.fixed).toBe(2)
        expect(ctx.allActions).toHaveLength(2)
        expect(ctx.allActions[0]).toMatchObject({ target: 'a', toVersion: '1.2.0', success: true })
        expect(ctx.allActions[1]).toMatchObject({ target: 'b', toVersion: '1.2.0', success: true })
        // 批次前记录 checkpoint（与既有安装前路径同源）
        expect(mockCheckpoint).toHaveBeenCalledWith(ctx, 'demo/repo', progress, 'group:base:batch')
        // 合批已通过验证，不再跑组级验证
        expect(mockQuickVerify).not.toHaveBeenCalled()
        // 验证跳过原因家族零漂移：合批成功不应写任何 skipped 归因
        expect(ctx.summary.alertsSkippedByReason).toEqual({})
    })

    it('合批失败回退逐包：不重复计数，逐包动作保留', async () => {
        mockTryBatch.mockResolvedValue({ applied: false, reason: 'group verification failed' })
        const ctx = makeCtx()
        const progress = makeProgress()
        await applyGroupUpgrades(ctx, 'demo/repo', makeSets(), [makeAlert('a', 1), makeAlert('b', 2)], progress)

        expect(mockUpgradeAlert).toHaveBeenCalledTimes(2)
        expect(progress.fixed).toBe(2) // 组级验证通过后按逐包计数
        // 报告回滚单元：日志点明批次成员，便于定位未验证包
        expect(ctx.logger.warn).toHaveBeenCalledWith(expect.stringContaining('rolled back'))
        expect(ctx.logger.warn).toHaveBeenCalledWith(expect.stringContaining('a, b'))
    })

    it('环境性失败短路：记 ENVIRONMENT_ERROR，不再逐包重试', async () => {
        mockTryBatch.mockResolvedValue({ applied: false, skipSequential: true, environmental: true, reason: 'install timeout' })
        const ctx = makeCtx()
        await applyGroupUpgrades(ctx, 'demo/repo', makeSets(), [makeAlert('a', 1), makeAlert('b', 2)], makeProgress())

        expect(mockUpgradeAlert).not.toHaveBeenCalled()
        expect(ctx.allErrors).toEqual([expect.objectContaining({ category: 'ENVIRONMENT_ERROR', repository: 'demo/repo' })])
    })

    it('运行取消优先于环境性：不记 ENVIRONMENT_ERROR，不逐包重试', async () => {
        mockTryBatch.mockResolvedValue({ applied: false, skipSequential: true, environmental: true, reason: 'aborted' })
        mockIsAbortRequested.mockReturnValue(true)
        const ctx = makeCtx()
        await applyGroupUpgrades(ctx, 'demo/repo', makeSets(), [makeAlert('a', 1), makeAlert('b', 2)], makeProgress())

        expect(mockUpgradeAlert).not.toHaveBeenCalled()
        expect(ctx.allErrors).toEqual([])
    })

    it('预算中止：不调用合批', async () => {
        // 第一次 budgetAllows 是组级检查，第二次是合批前检查
        mockBudgetAllows.mockReturnValueOnce(true).mockReturnValueOnce(false)
        const ctx = makeCtx()
        await applyGroupUpgrades(ctx, 'demo/repo', makeSets(), [makeAlert('a', 1), makeAlert('b', 2)], makeProgress())

        expect(mockTryBatch).not.toHaveBeenCalled()
        expect(mockUpgradeAlert).not.toHaveBeenCalled()
    })

    it('单单元不入批（阈值 2）：全部走逐包', async () => {
        mockPlanBatch.mockResolvedValue({ eligibleUnits: eligibleUnits().slice(0, 1), excluded: [] })
        const ctx = makeCtx()
        const progress = makeProgress()
        await applyGroupUpgrades(ctx, 'demo/repo', makeSets(), [makeAlert('a', 1), makeAlert('b', 2)], progress)
        expect(mockTryBatch).not.toHaveBeenCalled()
        expect(mockUpgradeAlert).toHaveBeenCalledTimes(2)
        expect(progress.fixed).toBe(2)
    })

    it('混合组：合批成功后未入批包仍走逐包，计数三者各一次', async () => {
        mockPlanBatch.mockResolvedValue({ eligibleUnits: eligibleUnits(), excluded: [] })
        mockTryBatch.mockResolvedValue(appliedOutcome)
        const ctx = makeCtx(['a', 'b', 'c'])
        const progress = makeProgress()
        await applyGroupUpgrades(
            ctx, 'demo/repo', makeSets(),
            [makeAlert('a', 1), makeAlert('b', 2), makeAlert('c', 3)], progress,
        )
        expect(mockTryBatch).toHaveBeenCalledTimes(1)
        // 只有未入批的 c 走逐包；a / b 由合批覆盖
        expect(mockUpgradeAlert).toHaveBeenCalledTimes(1)
        expect(mockUpgradeAlert).toHaveBeenCalledWith(ctx, expect.objectContaining({ packageName: 'c' }), expect.anything())
        // 逐包单元仍需一次组级验证（helper 内部验证由 helper 用例覆盖）
        expect(mockQuickVerify).toHaveBeenCalledTimes(1)
        expect(progress.fixed).toBe(3)
        // 批后快照刷新：组起点 + 批后 + 逐包 c 成功后各一次（缺批后刷新则后续组级回滚会连已计数批次一起回退）
        expect(mockSnapshot).toHaveBeenCalledTimes(3)
    })

    it('helper 回传预算中止：直接返回，不逐包重试', async () => {
        mockTryBatch.mockResolvedValue({ applied: false, budgetStop: true, reason: 'run budget exhausted' })
        const ctx = makeCtx()
        const progress = makeProgress()
        await applyGroupUpgrades(ctx, 'demo/repo', makeSets(), [makeAlert('a', 1), makeAlert('b', 2)], progress)
        expect(mockUpgradeAlert).not.toHaveBeenCalled()
        // 区分「预算短路」与「静默失败」：无计数、无审计条目
        expect(progress.fixed).toBe(0)
        expect(ctx.allErrors).toEqual([])
    })

    it('dry-run 由计划器返回空单元：不进入合批', async () => {
        mockPlanBatch.mockResolvedValue({ eligibleUnits: [], excluded: [] })
        const ctx = makeCtx()
        ;(ctx.config as { dryRun: boolean }).dryRun = true
        await applyGroupUpgrades(ctx, 'demo/repo', makeSets(), [makeAlert('a', 1), makeAlert('b', 2)], makeProgress())
        expect(mockTryBatch).not.toHaveBeenCalled()
        // 计划器必须收到 dry-run 上下文（由计划器据此返回空单元）
        expect(mockPlanBatch).toHaveBeenCalledWith(expect.objectContaining({ config: expect.objectContaining({ dryRun: true }) }), expect.anything())
    })
})
