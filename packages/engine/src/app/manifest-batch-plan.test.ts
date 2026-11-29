// manifest-batch-plan.test.ts — 可批处理计划器的判定覆盖（纯函数、无副作用）。
//
// 覆盖：家族成员排除 / 间接依赖排除 / major 排除 / 保护名单排除 / 已回退排除 /
// 可批处理单元聚合（同包多告警合为一个单元）/ 空输入 / dry-run 粗筛。
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { NormalizedSecurityAlert } from '@dependfix/core'
import type { FamilyUpgradeClassification } from './family-upgrade'

const { mockClassifyFamilyUpgrade, mockReadLockfileVersions } = vi.hoisted(() => ({
    mockClassifyFamilyUpgrade: vi.fn(),
    mockReadLockfileVersions: vi.fn(),
}))

vi.mock('../fixers/dependency/lockfile-versions', () => ({
    readLockfileVersions: mockReadLockfileVersions,
}))

vi.mock('./family-upgrade', async (importOriginal) => {
    const actual = await importOriginal<typeof import('./family-upgrade')>()
    return { ...actual, classifyFamilyUpgrade: mockClassifyFamilyUpgrade }
})

import { planManifestUpgradeBatch } from './manifest-batch-plan'

const dirs: string[] = []

function makeProject(deps: Record<string, string>, devDeps: Record<string, string> = {}): string {
    const dir = mkdtempSync(join(tmpdir(), 'manifest-batch-plan-'))
    dirs.push(dir)
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ dependencies: deps, devDependencies: devDeps }))
    return dir
}

function makeAlert(packageName: string, recommendedVersion: string, id = 1): NormalizedSecurityAlert {
    return {
        id,
        repository: 'o/r',
        packageName,
        recommendedVersion,
        fixable: true,
        manifestPath: 'package.json',
        source: 'dependabot',
    } as unknown as NormalizedSecurityAlert
}

function makeCtx(workDir: string, options: { dryRun?: boolean, overrideProtect?: Record<string, string[]> } = {}) {
    return {
        config: { dryRun: options.dryRun ?? false, overrideProtect: options.overrideProtect },
        logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
        workDir,
        allErrors: [],
        summary: { alertsSkipped: 0, alertsSkippedByReason: {} as Record<string, number> },
    } as never
}

const notApplicable = (): FamilyUpgradeClassification => ({ status: 'not-applicable' })

describe('planManifestUpgradeBatch', () => {
    afterEach(() => {
        for (const dir of dirs.splice(0)) {
            rmSync(dir, { recursive: true, force: true })
        }
    })

    beforeEach(() => {
        vi.clearAllMocks()
        mockClassifyFamilyUpgrade.mockResolvedValue(notApplicable())
        mockReadLockfileVersions.mockReturnValue([])
    })

    it('可批处理单元聚合：同包多告警合为一个单元，返回声明版本与目标版本', async () => {
        const dir = makeProject({ 'left-pad': '^1.2.0', 'right-pad': '~2.0.0' })
        const plan = await planManifestUpgradeBatch(makeCtx(dir), {
            alerts: [makeAlert('left-pad', '1.3.0', 1), makeAlert('left-pad', '1.3.0', 2), makeAlert('right-pad', '2.0.5', 3)],
        })

        expect(plan.excluded).toHaveLength(0)
        expect(plan.eligibleUnits.map((unit) => unit.packageName)).toEqual(['left-pad', 'right-pad'])
        const left = plan.eligibleUnits.find((unit) => unit.packageName === 'left-pad')
        expect(left).toMatchObject({ manifestDir: '.', targetVersion: '1.3.0', fromVersion: '1.2.0' })
        expect(left?.alerts).toHaveLength(2)
    })

    it('家族成员被排除（classify 非 not-applicable）', async () => {
        const dir = makeProject({ vitest: '^3.2.4' })
        mockClassifyFamilyUpgrade.mockResolvedValue({ status: 'blocked', plan: {}, familyId: 'vitest' })

        const plan = await planManifestUpgradeBatch(makeCtx(dir), { alerts: [makeAlert('vitest', '3.3.0')] })

        expect(plan.eligibleUnits).toHaveLength(0)
        expect(plan.excluded).toEqual([expect.objectContaining({ reason: 'family-lockstep' })])
    })

    it('间接依赖被排除（不在 manifest 依赖声明中）', async () => {
        const dir = makeProject({ 'left-pad': '^1.0.0' })

        const plan = await planManifestUpgradeBatch(makeCtx(dir), { alerts: [makeAlert('transitive-pkg', '2.0.0')] })

        expect(plan.excluded).toEqual([expect.objectContaining({ reason: 'not-direct-dependency' })])
        // 判定顺序：家族分类（只读）先于 manifest 依赖预筛，故此处 classify 已被调用
        expect(mockClassifyFamilyUpgrade).toHaveBeenCalledTimes(1)
    })

    it('major 变更被排除（声明与目标主版本不同）', async () => {
        const dir = makeProject({ 'left-pad': '^1.0.0' })

        const plan = await planManifestUpgradeBatch(makeCtx(dir), { alerts: [makeAlert('left-pad', '2.0.0')] })

        expect(plan.excluded).toEqual([expect.objectContaining({ reason: 'major' })])
    })

    it('保护名单命中被排除', async () => {
        const dir = makeProject({ 'left-pad': '^1.0.0' })
        const ctx = makeCtx(dir, { overrideProtect: { 'o/r': ['left-pad'] } })

        const plan = await planManifestUpgradeBatch(ctx, { alerts: [makeAlert('left-pad', '1.1.0')] })

        expect(plan.excluded).toEqual([expect.objectContaining({ reason: 'override-protected' })])
    })

    it('已回退包被排除', async () => {
        const dir = makeProject({ 'left-pad': '^1.0.0' })

        const plan = await planManifestUpgradeBatch(makeCtx(dir), {
            alerts: [makeAlert('left-pad', '1.1.0')],
            revertedPackageNames: new Set(['left-pad']),
        })

        expect(plan.excluded).toEqual([expect.objectContaining({ reason: 'reverted' })])
    })

    it('dry-run 粗筛不通过（isBatchEligible 返回 false）', async () => {
        const dir = makeProject({ 'left-pad': '^1.0.0' })
        const ctx = makeCtx(dir, { dryRun: true })

        const plan = await planManifestUpgradeBatch(ctx, { alerts: [makeAlert('left-pad', '1.1.0')] })

        expect(plan.excluded).toEqual([expect.objectContaining({ reason: 'not-batch-eligible' })])
    })

    it('非 semver 协议声明被排除（workspace: / catalog:，writer precheck 会整批放弃）', async () => {
        const dir = makeProject({ 'left-pad': 'catalog:', 'right-pad': 'workspace:*' })

        const plan = await planManifestUpgradeBatch(makeCtx(dir), {
            alerts: [makeAlert('left-pad', '2.0.0'), makeAlert('right-pad', '9.0.0')],
        })

        expect(plan.eligibleUnits).toHaveLength(0)
        expect(plan.excluded.map((item) => item.reason)).toEqual(['non-semver-declaration', 'non-semver-declaration'])
    })

    it('同包多告警目标不一致时取最高目标版本', async () => {
        const dir = makeProject({ 'left-pad': '^1.0.0' })

        const plan = await planManifestUpgradeBatch(makeCtx(dir), {
            alerts: [makeAlert('left-pad', '1.3.0', 1), makeAlert('left-pad', '1.9.0', 2)],
        })

        expect(plan.eligibleUnits).toHaveLength(1)
        expect(plan.eligibleUnits[0]).toMatchObject({ packageName: 'left-pad', targetVersion: '1.9.0' })
    })

    it('classify 抛错收敛为不入批（family-lockstep-error），不冒泡', async () => {
        const dir = makeProject({ 'left-pad': '^1.0.0' })
        mockClassifyFamilyUpgrade.mockRejectedValue(new Error('registry down'))

        const plan = await planManifestUpgradeBatch(makeCtx(dir), { alerts: [makeAlert('left-pad', '1.1.0')] })

        expect(plan.eligibleUnits).toHaveLength(0)
        expect(plan.excluded).toEqual([expect.objectContaining({ reason: 'family-lockstep-error' })])
    })

    it('已收敛（全部实例 ≥ 目标）不入批：reason already-converged', async () => {
        const dir = makeProject({ 'left-pad': '^1.2.0' })
        mockReadLockfileVersions.mockReturnValue(['1.5.0'])

        const plan = await planManifestUpgradeBatch(makeCtx(dir), { alerts: [makeAlert('left-pad', '1.2.0')] })

        expect(plan.eligibleUnits).toHaveLength(0)
        expect(plan.excluded).toEqual([expect.objectContaining({ reason: 'already-converged' })])
    })

    it('混合实例（部分低实例出区间）不入批：reason mixed-instance', async () => {
        const dir = makeProject({ 'left-pad': '^2.0.0' })
        mockReadLockfileVersions.mockReturnValue(['1.7.0', '1.9.0', '2.1.0'])
        const advisory = { ...makeAlert('left-pad', '2.0.0'), vulnerableRange: '>=1.9.0 <2.0.0' } as unknown as NormalizedSecurityAlert

        const plan = await planManifestUpgradeBatch(makeCtx(dir), { alerts: [advisory] })

        expect(plan.eligibleUnits).toHaveLength(0)
        expect(plan.excluded).toEqual([expect.objectContaining({ reason: 'mixed-instance' })])
    })

    it('低实例全部出区间（收敛场景）不入批：reason already-converged', async () => {
        const dir = makeProject({ 'left-pad': '^2.0.0' })
        mockReadLockfileVersions.mockReturnValue(['1.6.0', '2.1.0'])
        const advisory = { ...makeAlert('left-pad', '2.0.0'), vulnerableRange: '>=1.0.0 <1.5.0' } as unknown as NormalizedSecurityAlert

        const plan = await planManifestUpgradeBatch(makeCtx(dir), { alerts: [advisory] })

        expect(plan.eligibleUnits).toHaveLength(0)
        expect(plan.excluded).toEqual([expect.objectContaining({ reason: 'already-converged' })])
    })

    it('最高实例低于目标（正常升级）仍可入批（守卫不误伤）', async () => {
        const dir = makeProject({ 'left-pad': '^1.0.0' })
        mockReadLockfileVersions.mockReturnValue(['1.0.0'])

        const plan = await planManifestUpgradeBatch(makeCtx(dir), { alerts: [makeAlert('left-pad', '1.3.0')] })

        expect(plan.eligibleUnits).toHaveLength(1)
        expect(plan.excluded).toHaveLength(0)
    })

    it('低实例全部在受影响区间 → reason cross-major（计划器层归因）', async () => {
        const dir = makeProject({ 'left-pad': '^2.0.0' })
        mockReadLockfileVersions.mockReturnValue(['1.9.0', '2.1.0'])
        const advisory = { ...makeAlert('left-pad', '2.0.0'), vulnerableRange: '>=1.0.0 <2.0.0' } as unknown as NormalizedSecurityAlert

        const plan = await planManifestUpgradeBatch(makeCtx(dir), { alerts: [advisory] })

        expect(plan.excluded).toEqual([expect.objectContaining({ reason: 'cross-major' })])
    })

    it('安全守卫先于 major 判定：跨 major 但已收敛 → already-converged（而非 major）', async () => {
        const dir = makeProject({ 'left-pad': '^1.0.0' })
        mockReadLockfileVersions.mockReturnValue(['2.5.0'])

        const plan = await planManifestUpgradeBatch(makeCtx(dir), { alerts: [makeAlert('left-pad', '2.0.0')] })

        expect(plan.excluded).toEqual([expect.objectContaining({ reason: 'already-converged' })])
    })

    it('空输入直接返回空计划（不读 manifest、不调 classify）', async () => {
        const plan = await planManifestUpgradeBatch(makeCtx('/nonexistent'), { alerts: [] })

        expect(plan).toEqual({ eligibleUnits: [], excluded: [] })
        expect(mockClassifyFamilyUpgrade).not.toHaveBeenCalled()
    })

    it('不写盘、不改计数：只读 package.json，ctx 的 summary / allErrors 保持不变', async () => {
        const dir = makeProject({ 'left-pad': '^1.0.0' })
        const ctx = makeCtx(dir)

        await planManifestUpgradeBatch(ctx, { alerts: [makeAlert('left-pad', '1.1.0')] })

        expect((ctx as unknown as { allErrors: unknown[] }).allErrors).toHaveLength(0)
        expect((ctx as unknown as { summary: { alertsSkipped: number } }).summary.alertsSkipped).toBe(0)
    })
})
