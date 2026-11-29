// repo-fix-batch-manifest.test.ts — 同 manifest 的 minor/patch 变更单元合批助手（由 repo-fix-group.ts 接线的契约）。
//
// 锁定三要素与边界：
// ① ≥2 单元 → 一次 `applyManifestUpgrades` 调用（不是 K 次）；
// ② 安装失败 / 组级验证失败 → 回滚到批次起点，且不返回 updates（记账留给接线方）；
// ③ 环境性失败 / 运行取消 / 预算中止 → 短路标志，调用方不得再逐单元重试；
// ④ 单单元直通（不经特殊分支）；
// ⑤ 跨 manifest 直接拒绝；⑥ 本助手不写报告计数与审计条目。
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { NormalizedSecurityAlert } from '@dependfix/core'
import type { RepoFixCtx } from './repo-fix'

const {
    mockApplyManifestUpgrades,
    mockQuickVerifyProject,
    mockSnapshotTrackedFiles,
    mockRestoreTrackedFiles,
    mockBudgetAllows,
    mockIsAbortRequested,
    mockGetAbortReason,
} = vi.hoisted(() => ({
    mockApplyManifestUpgrades: vi.fn(),
    mockQuickVerifyProject: vi.fn(),
    mockSnapshotTrackedFiles: vi.fn(),
    mockRestoreTrackedFiles: vi.fn(),
    mockBudgetAllows: vi.fn(),
    mockIsAbortRequested: vi.fn(),
    mockGetAbortReason: vi.fn(),
}))

vi.mock('../fixers/dependency/manifest-upgrades', async (importOriginal) => {
    const actual = await importOriginal<typeof import('../fixers/dependency/manifest-upgrades')>()
    return { ...actual, applyManifestUpgrades: mockApplyManifestUpgrades }
})

vi.mock('../helpers', async (importOriginal) => {
    const actual = await importOriginal<typeof import('../helpers')>()
    return {
        ...actual,
        quickVerifyProject: mockQuickVerifyProject,
        snapshotTrackedFiles: mockSnapshotTrackedFiles,
        restoreTrackedFiles: mockRestoreTrackedFiles,
    }
})

vi.mock('./budget', () => ({ budgetAllows: mockBudgetAllows }))

vi.mock('../runners/process-control', async (importOriginal) => {
    const actual = await importOriginal<typeof import('../runners/process-control')>()
    return {
        ...actual,
        isAbortRequested: mockIsAbortRequested,
        getAbortReason: mockGetAbortReason,
    }
})

import { tryBatchManifestUpgrades, type ManifestUpgradeBatchItem } from './repo-fix-batch-manifest'

const SNAPSHOT: Record<string, string | null> = { 'package.json': 'before', 'pnpm-lock.yaml': null }

function makeCtx() {
    return {
        workDir: '/repo',
        logger: { info: vi.fn(), warn: vi.fn() },
        allErrors: [],
        allActions: [],
        summary: {},
    } as unknown as RepoFixCtx
}

function makeAlert(packageName: string, id: number): NormalizedSecurityAlert {
    return {
        id,
        packageName,
        severity: 'high',
        fixable: true,
        recommendedVersion: '2.0.0',
        manifestPath: 'package.json',
        source: 'dependabot',
    } as unknown as NormalizedSecurityAlert
}

function makeItem(packageName: string, targetVersion: string, manifestDir?: string): ManifestUpgradeBatchItem {
    const alert = makeAlert(packageName, packageName.length)
    return {
        alert,
        ...(manifestDir ? { manifestDir } : {}),
        targetVersion,
        fromVersion: '1.0.0',
        alerts: [alert],
    }
}

describe('tryBatchManifestUpgrades（同 manifest 变更单元合批）', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        mockBudgetAllows.mockReturnValue(true)
        mockSnapshotTrackedFiles.mockReturnValue(SNAPSHOT)
        mockIsAbortRequested.mockReturnValue(false)
        mockQuickVerifyProject.mockResolvedValue(true)
        mockApplyManifestUpgrades.mockResolvedValue({
            success: true,
            updates: [
                { packageName: 'left-pad', fromVersion: '1.0.0', toVersion: '2.0.0', isMajor: false },
                { packageName: 'right-pad', fromVersion: '1.0.0', toVersion: '2.0.0', isMajor: false },
            ],
        })
    })

    it('≥2 单元合批为一次安装，返回已落地声明且不写计数', async () => {
        const ctx = makeCtx()
        const outcome = await tryBatchManifestUpgrades(ctx, 'o/r', [
            makeItem('left-pad', '2.0.0'),
            makeItem('right-pad', '2.0.0'),
        ])

        expect(outcome.applied).toBe(true)
        expect(outcome.updates).toHaveLength(2)
        expect(mockApplyManifestUpgrades).toHaveBeenCalledTimes(1)
        expect(mockSnapshotTrackedFiles).toHaveBeenCalledWith('/repo', [])
        expect(mockApplyManifestUpgrades).toHaveBeenCalledWith({
            workDir: '/repo',
            requests: [
                { packageName: 'left-pad', targetVersion: '2.0.0' },
                { packageName: 'right-pad', targetVersion: '2.0.0' },
            ],
        })
        expect(mockQuickVerifyProject).toHaveBeenCalledTimes(1)
        // 本助手边界：不推送动作、不写审计、不改 summary
        expect(ctx.allActions).toHaveLength(0)
        expect(ctx.allErrors).toHaveLength(0)
        expect(ctx.summary).toEqual({})
        expect(mockRestoreTrackedFiles).not.toHaveBeenCalled()
    })

    it('安装失败回滚到批次起点且不返回 updates', async () => {
        mockApplyManifestUpgrades.mockResolvedValue({ success: false, updates: [], error: 'install failed', failurePhase: 'install' })
        const ctx = makeCtx()

        const outcome = await tryBatchManifestUpgrades(ctx, 'o/r', [
            makeItem('left-pad', '2.0.0'),
            makeItem('right-pad', '2.0.0'),
        ])

        expect(outcome).toMatchObject({ applied: false })
        expect(outcome.updates).toBeUndefined()
        expect(outcome.skipSequential).toBeUndefined()
        expect(mockRestoreTrackedFiles).toHaveBeenCalledWith('/repo', SNAPSHOT)
    })

    it('环境性失败短路：skipSequential + environmental，且回滚', async () => {
        mockApplyManifestUpgrades.mockResolvedValue({
            success: false,
            updates: [],
            error: 'killed by SIGKILL',
            environmental: true,
            failurePhase: 'install',
        })
        const ctx = makeCtx()

        const outcome = await tryBatchManifestUpgrades(ctx, 'o/r', [makeItem('left-pad', '2.0.0'), makeItem('right-pad', '2.0.0')])

        expect(outcome).toMatchObject({ applied: false, skipSequential: true, environmental: true, reason: 'killed by SIGKILL' })
        expect(mockRestoreTrackedFiles).toHaveBeenCalledTimes(1)
        // 审计条目由接线方按既有口径记录（本助手不写）
        expect(ctx.allErrors).toHaveLength(0)
    })

    it('运行取消优先于环境性判定', async () => {
        mockIsAbortRequested.mockReturnValue(true)
        mockGetAbortReason.mockReturnValue('platform timeout')
        mockApplyManifestUpgrades.mockResolvedValue({ success: false, updates: [], error: 'killed', environmental: true })

        const outcome = await tryBatchManifestUpgrades(makeCtx(), 'o/r', [makeItem('left-pad', '2.0.0'), makeItem('right-pad', '2.0.0')])

        expect(outcome).toMatchObject({ applied: false, skipSequential: true, reason: 'platform timeout' })
        expect(outcome.environmental).toBeUndefined()
    })

    it('预算中止：不调用安装、不拍快照', async () => {
        mockBudgetAllows.mockReturnValue(false)

        const outcome = await tryBatchManifestUpgrades(makeCtx(), 'o/r', [makeItem('left-pad', '2.0.0'), makeItem('right-pad', '2.0.0')])

        expect(outcome).toMatchObject({ applied: false, budgetStop: true })
        expect(mockApplyManifestUpgrades).not.toHaveBeenCalled()
        expect(mockSnapshotTrackedFiles).not.toHaveBeenCalled()
    })

    it('组级验证失败：回滚并回退逐单元重试', async () => {
        mockQuickVerifyProject.mockResolvedValue(false)

        const outcome = await tryBatchManifestUpgrades(makeCtx(), 'o/r', [makeItem('left-pad', '2.0.0'), makeItem('right-pad', '2.0.0')])

        expect(outcome).toMatchObject({ applied: false, reason: 'group verification failed' })
        expect(mockRestoreTrackedFiles).toHaveBeenCalledWith('/repo', SNAPSHOT)
    })

    it('单单元直通：同样走一次安装 + 组级验证', async () => {
        mockApplyManifestUpgrades.mockResolvedValue({
            success: true,
            updates: [{ packageName: 'left-pad', fromVersion: '1.0.0', toVersion: '2.0.0', isMajor: false }],
        })

        const outcome = await tryBatchManifestUpgrades(makeCtx(), 'o/r', [makeItem('left-pad', '2.0.0')])

        expect(outcome.applied).toBe(true)
        expect(mockApplyManifestUpgrades).toHaveBeenCalledTimes(1)
        expect(mockApplyManifestUpgrades.mock.calls[0][0].requests).toHaveLength(1)
    })

    it('子目录 manifest 透传 manifestDir', async () => {
        await tryBatchManifestUpgrades(makeCtx(), 'o/r', [
            makeItem('left-pad', '2.0.0', 'packages/app'),
            makeItem('right-pad', '2.0.0', 'packages/app'),
        ])

        expect(mockApplyManifestUpgrades.mock.calls[0][0]).toMatchObject({ manifestDir: 'packages/app' })
        // 批次起点快照必须纳入成员 manifest，否则组级验证失败只回滚根文件
        expect(mockSnapshotTrackedFiles).toHaveBeenCalledWith('/repo', ['packages/app/package.json'])
    })

    it('manifestDir 规范化：`./packages/app` 与 `packages/app/` 视为同一 manifest', async () => {
        await tryBatchManifestUpgrades(makeCtx(), 'o/r', [
            makeItem('left-pad', '2.0.0', './packages/app'),
            makeItem('right-pad', '2.0.0', 'packages/app/'),
        ])

        expect(mockApplyManifestUpgrades).toHaveBeenCalledTimes(1)
        expect(mockApplyManifestUpgrades.mock.calls[0][0]).toMatchObject({ manifestDir: 'packages/app' })
    })

    it('跨 manifest 拒绝（不安装、不拍快照）', async () => {
        const outcome = await tryBatchManifestUpgrades(makeCtx(), 'o/r', [
            makeItem('left-pad', '2.0.0', 'packages/app'),
            makeItem('right-pad', '2.0.0', 'packages/lib'),
        ])

        expect(outcome).toMatchObject({ applied: false, reason: 'mixed manifests' })
        expect(mockApplyManifestUpgrades).not.toHaveBeenCalled()
        expect(mockSnapshotTrackedFiles).not.toHaveBeenCalled()
    })

    it('空输入直接返回', async () => {
        const outcome = await tryBatchManifestUpgrades(makeCtx(), 'o/r', [])

        expect(outcome).toMatchObject({ applied: false, reason: 'no manifest upgrade items' })
        expect(mockApplyManifestUpgrades).not.toHaveBeenCalled()
    })

    it('同批重复包直接拒绝（避免底层 precheck 整批失败）', async () => {
        const outcome = await tryBatchManifestUpgrades(makeCtx(), 'o/r', [
            makeItem('left-pad', '2.0.0'),
            makeItem('left-pad', '2.0.1'),
        ])

        expect(outcome).toMatchObject({ applied: false, reason: 'duplicate packages' })
        expect(mockApplyManifestUpgrades).not.toHaveBeenCalled()
        // 守卫生效顺序：重复包在拍快照之前就返回
        expect(mockSnapshotTrackedFiles).not.toHaveBeenCalled()
    })

    it('快照原语（不打桩）：成员 manifest 可纳入快照并恢复（批次函数接线由载荷断言覆盖）', async () => {
        const actualHelpers = await vi.importActual<typeof import('../helpers')>('../helpers')
        const dir = mkdtempSync(join(tmpdir(), 'manifest-batch-snapshot-'))
        try {
            mkdirSync(join(dir, 'packages/app'), { recursive: true })
            writeFileSync(join(dir, 'package.json'), '{"name":"root"}')
            writeFileSync(join(dir, 'packages/app/package.json'), '{"name":"app","dependencies":{"left-pad":"1.0.0"}}')

            const snapshot = actualHelpers.snapshotTrackedFiles(dir, ['packages/app/package.json'])
            // 模拟「合批已写盘」：根与成员都被改动
            writeFileSync(join(dir, 'package.json'), '{"name":"root","dependencies":{"x":"2.0.0"}}')
            writeFileSync(join(dir, 'packages/app/package.json'), '{"name":"app","dependencies":{"left-pad":"2.0.0"}}')

            actualHelpers.restoreTrackedFiles(dir, snapshot)

            expect(readFileSync(join(dir, 'package.json'), 'utf-8')).toBe('{"name":"root"}')
            // 关键断言：成员声明也回到批次起点（默认快照清单不含成员 manifest）
            expect(readFileSync(join(dir, 'packages/app/package.json'), 'utf-8')).toContain('"left-pad":"1.0.0"')
        } finally {
            rmSync(dir, { recursive: true, force: true })
        }
    })
})
