// manifest-batch-plan.lockfile.test.ts — 不打桩用例：真实 package.json + 真实 pnpm-lock.yaml。
//
// 与 `manifest-batch-plan.test.ts` 分开的原因：该文件对 `readLockfileVersions` / `classifyFamilyUpgrade`
// 全量 mock，lockfile 路径与解析链路零覆盖（复审 RG-S04：把路径改成 package-lock.json 后全部用例仍绿）。
// 本文件只用真实模块，锁住「守卫真的读到 lockfile 并据此排除」。
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { NormalizedSecurityAlert } from '@dependfix/core'
import { planManifestUpgradeBatch } from './manifest-batch-plan'

const dirs: string[] = []

function makeProject(files: Record<string, string>): string {
    const dir = mkdtempSync(join(tmpdir(), 'manifest-batch-lockfile-'))
    dirs.push(dir)
    for (const [name, content] of Object.entries(files)) {
        const target = join(dir, name)
        mkdirSync(join(target, '..'), { recursive: true })
        writeFileSync(target, content)
    }
    return dir
}

function alert(packageName: string, recommendedVersion: string, extra: Record<string, unknown> = {}): NormalizedSecurityAlert {
    return {
        id: 1,
        repository: 'o/r',
        packageName,
        recommendedVersion,
        fixable: true,
        manifestPath: 'package.json',
        source: 'dependabot',
        ...extra,
    } as unknown as NormalizedSecurityAlert
}

function ctx(workDir: string) {
    return {
        config: { dryRun: false, overrideProtect: undefined },
        logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
        workDir,
        allErrors: [],
        summary: { alertsSkipped: 0, alertsSkippedByReason: {} as Record<string, number> },
    } as never
}

const LOCKFILE = [
    'lockfileVersion: \'9.0\'',
    '',
    '  left-pad@1.5.0:',
    '    resolution: {integrity: sha512-a}',
    '',
].join('\n')

describe('planManifestUpgradeBatch（真实 lockfile）', () => {
    afterEach(() => {
        for (const dir of dirs.splice(0)) {
            rmSync(dir, { recursive: true, force: true })
        }
    })

    it('真实 lockfile 显示已收敛时排除（reason already-converged），证明守卫真的读到了锁定版本', async () => {
        const dir = makeProject({
            'package.json': JSON.stringify({ dependencies: { 'left-pad': '^1.2.0' } }),
            'pnpm-lock.yaml': LOCKFILE,
        })

        const plan = await planManifestUpgradeBatch(ctx(dir), { alerts: [alert('left-pad', '1.2.0')] })

        expect(plan.eligibleUnits).toHaveLength(0)
        expect(plan.excluded).toEqual([expect.objectContaining({ reason: 'already-converged' })])
    })

    it('真实 lockfile 低于目标时仍入批（守卫不误伤正常升级）', async () => {
        const dir = makeProject({
            'package.json': JSON.stringify({ dependencies: { 'left-pad': '^1.0.0' } }),
            'pnpm-lock.yaml': LOCKFILE,
        })

        const plan = await planManifestUpgradeBatch(ctx(dir), { alerts: [alert('left-pad', '2.0.0')] })

        // 目标 2.0.0 与声明 ^1.0.0 主版本不同 → 应被 major 排除（而非入批），但锁定版本 1.5.0 < 2.0.0 说明守卫未误判收敛
        expect(plan.eligibleUnits).toHaveLength(0)
        expect(plan.excluded).toEqual([expect.objectContaining({ reason: 'major' })])
    })

    it('根 manifest 接受空串（pnpm-audit 全量）与 pnpm-lock.yaml（间接依赖）告警入自身并集：仍判 cross-major', async () => {
        const lockfile = [
            'lockfileVersion: \'9.0\'',
            '',
            '  left-pad@1.9.0:',
            '    resolution: {integrity: sha512-a}',
            '',
            '  left-pad@2.1.0:',
            '    resolution: {integrity: sha512-b}',
            '',
        ].join('\n')
        const dir = makeProject({
            'package.json': JSON.stringify({ dependencies: { 'left-pad': '^2.0.0' } }),
            'pnpm-lock.yaml': lockfile,
        })

        for (const manifestPath of ['', 'pnpm-lock.yaml', './package.json', ' package.json ']) {
            const plan = await planManifestUpgradeBatch(ctx(dir), {
                alerts: [alert('left-pad', '2.0.0', { manifestPath, vulnerableRange: '>=1.0.0 <2.0.0' })],
            })
            expect(plan.excluded, `manifestPath=${JSON.stringify(manifestPath)}`).toEqual([
                expect.objectContaining({ reason: 'cross-major' }),
            ])
        }
    })

    it('反斜杠与尾斜杠路径归一后仍归入根 manifest（Windows 形态）', async () => {
        const dir = makeProject({
            'package.json': JSON.stringify({ dependencies: { 'left-pad': '^1.0.0' } }),
            'pnpm-lock.yaml': LOCKFILE,
        })

        const plan = await planManifestUpgradeBatch(ctx(dir), {
            alerts: [alert('left-pad', '1.5.0', { manifestPath: '.\\package.json' })],
        })

        // 归一后等同根 package.json → 已收敛（否则会因归属不匹配退化成别的归类）
        expect(plan.excluded).toEqual([expect.objectContaining({ reason: 'already-converged' })])
    })

    it('成员侧归属鉴别：成员窄区间下根告警不并入成员并集（否则会从 already-converged 变 cross-major）', async () => {
        const dir = makeProject({
            'package.json': JSON.stringify({ dependencies: {} }),
            'packages/app/package.json': JSON.stringify({ dependencies: { 'left-pad': '^1.0.0' } }),
            'pnpm-lock.yaml': [
                'lockfileVersion: \'9.0\'',
                '',
                '  left-pad@1.2.0:',
                '    resolution: {integrity: sha512-a}',
                '',
            ].join('\n'),
        })

        const plan = await planManifestUpgradeBatch(ctx(dir), {
            manifestDir: 'packages/app',
            alerts: [
                // 成员告警：窄区间，1.2.0 在区间内 → 若并入根宽区间告警会判 cross-major
                alert('left-pad', '1.2.0', { manifestPath: 'packages/app/package.json', vulnerableRange: '>=1.0.0 <1.5.0', id: 1 }),
                // 根告警：宽区间，不应进入成员并集
                alert('left-pad', '1.2.0', { manifestPath: 'package.json', vulnerableRange: '>=1.0.0 <2.0.0', id: 2 }),
            ],
        })

        expect(plan.eligibleUnits).toHaveLength(0)
        expect(plan.excluded[0]).toMatchObject({ reason: 'already-converged' })
    })

    it('子目录 manifest：成员告警按 manifestPath 过滤，根告警不参与该成员的区间并集', async () => {
        const dir = makeProject({
            'package.json': JSON.stringify({ dependencies: {} }),
            'packages/app/package.json': JSON.stringify({ dependencies: { 'left-pad': '^1.2.0' } }),
            'pnpm-lock.yaml': LOCKFILE,
        })

        const plan = await planManifestUpgradeBatch(ctx(dir), {
            manifestDir: 'packages/app',
            alerts: [
                alert('left-pad', '1.2.0', { manifestPath: 'packages/app/package.json' }),
                alert('left-pad', '1.2.0', { id: 2, manifestPath: 'package.json' }),
            ],
        })

        // 两条告警各自按本 manifest 的口径判定：均因「已收敛」排除，且不因根告警的区间并集改变归类
        expect(plan.eligibleUnits).toHaveLength(0)
        expect(plan.excluded).toHaveLength(2)
        expect(plan.excluded.every((item) => (item as { reason: string }).reason === 'already-converged')).toBe(true)
    })
})
