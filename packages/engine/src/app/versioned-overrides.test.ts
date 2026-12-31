// versioned-overrides.test.ts — hasMultipleMajorVersions / buildVersionedOverrides（多版本共存 → 版本化 overrides）。
// 拆分自 app/helpers.test.ts（原 1031 行超 max-lines 1000）。
import { rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildVersionedOverrides, hasMultipleMajorVersions } from './helpers'

// ---------------------------------------------------------------------------
// hasMultipleMajorVersions / buildVersionedOverrides（多版本共存 → 版本化 overrides）
// ---------------------------------------------------------------------------

describe('hasMultipleMajorVersions', () => {
    it('returns true when lockfile has multiple major versions of the package', () => {
        const lockfilePath = join(tmpdir(), 'vite-lock.yaml')
        writeFileSync(lockfilePath, [
            'lockfileVersion: \'9.0\'',
            '',
            '  vite@5.4.14:',
            '    resolution: {integrity: sha512-old}',
            '',
            '  vite@8.2.0:',
            '    resolution: {integrity: sha512-new}',
            '',
        ].join('\n'))

        expect(hasMultipleMajorVersions(lockfilePath, 'vite')).toBe(true)

        rmSync(lockfilePath, { force: true })
    })

    it('returns false for single version or same-major coexistence', () => {
        const lockfilePath = join(tmpdir(), 'fast-uri-lock.yaml')
        writeFileSync(lockfilePath, [
            'lockfileVersion: \'9.0\'',
            '',
            '  fast-uri@3.1.0:',
            '    resolution: {integrity: sha512-a}',
            '',
            '  fast-uri@3.1.5:',
            '    resolution: {integrity: sha512-b}',
            '',
        ].join('\n'))

        expect(hasMultipleMajorVersions(lockfilePath, 'fast-uri')).toBe(false)

        rmSync(lockfilePath, { force: true })
    })

    it('returns false when lockfile missing', () => {
        expect(hasMultipleMajorVersions(join(tmpdir(), 'missing.yaml'), 'vite')).toBe(false)
    })
})

describe('buildVersionedOverrides', () => {
    const lockfilePath = join(tmpdir(), 'vite-lock.yaml')

    const alert = (packageName: string, recommendedVersion: string, overrides: Partial<Record<string, unknown>> = {}) => ({
        id: 1,
        source: 'dependabot' as const,
        repository: 'owner/repo',
        defaultBranch: 'main',
        severity: 'high' as const,
        packageEcosystem: 'npm' as const,
        packageName,
        manifestPath: 'pnpm-lock.yaml',
        ruleId: 'GHSA-xxx',
        summary: 'test',
        htmlUrl: '',
        fixable: true,
        fixStrategy: 'upgrade' as const,
        recommendedVersion,
        upstreamId: 'dependabot:1',
        ...overrides,
    })

    beforeEach(() => {
        writeFileSync(lockfilePath, [
            'lockfileVersion: \'9.0\'',
            '',
            '  vite@5.4.14:',
            '    resolution: {integrity: sha512-old}',
            '',
            '  vite@8.2.0:',
            '    resolution: {integrity: sha512-new}',
            '',
        ].join('\n'))
    })

    afterEach(() => {
        rmSync(lockfilePath, { force: true })
    })

    /** 单 major 共存 fixture（fast-uri@3.1.0 + 3.1.5，同 major 多小版本场景） */
    const writeFastUriLockfile = (): void => {
        writeFileSync(lockfilePath, [
            'lockfileVersion: \'9.0\'',
            '',
            '  fast-uri@3.1.0:',
            '    resolution: {integrity: sha512-a}',
            '',
            '  fast-uri@3.1.5:',
            '    resolution: {integrity: sha512-b}',
            '',
        ].join('\n'))
    }

    it('低于目标但已不在 advisory 受影响区间的实例不生成覆盖（混合实例）', () => {
        // vite@5.4.14 低于目标 5.4.21，但区间只覆盖 5.0.x → 不受影响，不写覆盖
        const overrides = buildVersionedOverrides(lockfilePath, [
            alert('vite', '5.4.21', { vulnerableRange: '>= 5.0.0, < 5.1.0' }),
        ])
        expect(overrides).toEqual({})
    })

    it('低于目标且仍在受影响区间 → 生成覆盖；同包另一条仍受影响的告警不被连带跳过', () => {
        const affected = buildVersionedOverrides(lockfilePath, [
            alert('vite', '5.4.21', { vulnerableRange: '>= 5.0.0, < 5.4.21' }),
        ])
        expect(affected).toEqual({ 'vite@5': '^5.4.21' })

        // 同包两条 advisory：一条区间不覆盖 5.x、一条覆盖 → 并集命中，仍须修复
        const union = buildVersionedOverrides(lockfilePath, [
            alert('vite', '5.4.21', { id: 1, vulnerableRange: '>= 5.0.0, < 5.1.0' }),
            alert('vite', '5.4.21', { id: 2, vulnerableRange: '>= 5.4.0, < 5.4.21' }),
        ])
        expect(union).toEqual({ 'vite@5': '^5.4.21' })
    })

    it('uses major-version key and covers the whole line (body-parser@1 style)', () => {
        const overrides = buildVersionedOverrides(lockfilePath, [alert('vite', '5.4.21')])
        // vite@5.4.14 < 5.4.21 → `vite@5` 大版本 key 覆盖整条 5.x 线；8.2.0 无推荐不覆盖
        expect(overrides).toEqual({ 'vite@5': '^5.4.21' })
    })

    it('groups multiple alerts by major and takes highest target per line (vite 5.x + 8.x alerts)', () => {
        // 多 GHSA：5.x 线推荐最高 5.4.21，8.x 线推荐最高 8.2.1（模拟 run 31028234123）
        const overrides = buildVersionedOverrides(lockfilePath, [
            alert('vite', '5.4.15'),
            alert('vite', '5.4.21'),
            alert('vite', '8.2.1'),
        ])
        expect(overrides).toEqual({
            'vite@5': '^5.4.21',
            'vite@8': '^8.2.1',
        })
    })

    it('uses plain key for same-major multi-version coexistence (fast-uri@3.1.0 + 3.1.5)', () => {
        writeFastUriLockfile()
        const overrides = buildVersionedOverrides(lockfilePath, [alert('fast-uri', '3.1.5')])
        // 单 major（仅 3.x 共存）用无版本号 key，避免 `fast-uri@3` 与既有无版本号条目分裂
        expect(overrides).toEqual({ 'fast-uri': '^3.1.5' })
    })

    it('generates path-level override (parent>child) from dependencyPath', () => {
        // 单 major 场景：lockfile vite@2.0.0，推荐 2.0.5 → 顶层 key = vite
        writeFileSync(lockfilePath, 'lockfileVersion: \'9.0\'\n\n  vite@2.0.0:\n    resolution: {integrity: sha512-x}')
        const alerts = [
            alert('vite', '2.0.5', { dependencyPath: ['docs>vitepress>@vitejs/plugin-vue>vite'] }),
        ]
        const result = buildVersionedOverrides(lockfilePath, alerts, {})
        // 顶层兜底 + 路径级补丁：顶层 key 覆盖整条线，路径级 key 精确覆盖
        expect(result['vite']).toBe('^2.0.5')
        expect(result['@vitejs/plugin-vue>vite']).toBe('^2.0.5')
    })

    it('generates multiple path-level overrides from multiple dependencyPath entries', () => {
        writeFileSync(lockfilePath, 'lockfileVersion: \'9.0\'\n\n  vite@2.0.0:\n    resolution: {integrity: sha512-x}')
        const alerts = [
            alert('vite', '2.0.5', {
                dependencyPath: [
                    'docs>vitepress>@vitejs/plugin-vue>vite',
                    'docs>vitepress>vite',
                ],
            }),
        ]
        const result = buildVersionedOverrides(lockfilePath, alerts, {})
        expect(result['@vitejs/plugin-vue>vite']).toBe('^2.0.5')
        expect(result['vitepress>vite']).toBe('^2.0.5')
    })

    it('takes max across multiple alerts sharing same pathKey (order-independent)', () => {
        writeFileSync(lockfilePath, 'lockfileVersion: \'9.0\'\n\n  vite@2.0.0:\n    resolution: {integrity: sha512-x}')
        // 两个告警共享同一 pathKey `b>vite`，推荐版本不同 → 取 max
        const alerts = [
            alert('vite', '1.0.0', { dependencyPath: ['a>b>vite'] }),
            alert('vite', '2.0.5', { dependencyPath: ['a>b>vite'] }),
        ]
        const result = buildVersionedOverrides(lockfilePath, alerts, {})
        expect(result['b>vite']).toBe('^2.0.5')
    })

    it('takes max across multiple alerts sharing same pathKey (reverse order)', () => {
        writeFileSync(lockfilePath, 'lockfileVersion: \'9.0\'\n\n  vite@2.0.0:\n    resolution: {integrity: sha512-x}')
        // 反向顺序：先高后低 → 仍取 max
        const alerts = [
            alert('vite', '2.0.5', { dependencyPath: ['a>b>vite'] }),
            alert('vite', '1.0.0', { dependencyPath: ['a>b>vite'] }),
        ]
        const result = buildVersionedOverrides(lockfilePath, alerts, {})
        expect(result['b>vite']).toBe('^2.0.5')
    })

    it('takes max between existing path-level override and recommended', () => {
        writeFileSync(lockfilePath, 'lockfileVersion: \'9.0\'\n\n  vite@2.0.0:\n    resolution: {integrity: sha512-x}')
        const alerts = [
            alert('vite', '2.0.5', { dependencyPath: ['a>b>vite'] }),
        ]
        const existing = { 'b>vite': '^1.0.0' }
        const result = buildVersionedOverrides(lockfilePath, alerts, existing)
        // 推荐 2.0.5 > 已有 1.0.0 → 覆盖
        expect(result['b>vite']).toBe('^2.0.5')
    })

    it('keeps existing path-level override when it is higher than recommended', () => {
        writeFileSync(lockfilePath, 'lockfileVersion: \'9.0\'\n\n  vite@2.0.0:\n    resolution: {integrity: sha512-x}')
        const alerts = [
            alert('vite', '1.0.0', { dependencyPath: ['a>b>vite'] }),
        ]
        const existing = { 'b>vite': '^2.0.0' }
        const result = buildVersionedOverrides(lockfilePath, alerts, existing)
        // 已有 2.0.0 >= 推荐 1.0.0 → 不写入
        expect(result['b>vite']).toBeUndefined()
    })

    it('generates both top-level and path-level overrides (orthogonal)', () => {
        writeFileSync(lockfilePath, 'lockfileVersion: \'9.0\'\n\n  vite@2.0.0:\n    resolution: {integrity: sha512-x}')
        const alerts = [
            alert('vite', '2.0.5', { dependencyPath: ['a>b>vite'] }),
        ]
        const existing = { vite: '^1.0.0' }
        const result = buildVersionedOverrides(lockfilePath, alerts, existing)
        // 顶层兜底：已有 1.0.0 < 推荐 2.0.5 → 覆盖
        expect(result['vite']).toBe('^2.0.5')
        // 路径级补丁：正交生成
        expect(result['b>vite']).toBe('^2.0.5')
    })

    it('keeps top-level override when existing is higher, still generates path-level', () => {
        writeFileSync(lockfilePath, 'lockfileVersion: \'9.0\'\n\n  vite@2.0.0:\n    resolution: {integrity: sha512-x}')
        const alerts = [
            alert('vite', '2.0.5', { dependencyPath: ['a>b>vite'] }),
        ]
        const existing = { vite: '^3.0.0' }
        const result = buildVersionedOverrides(lockfilePath, alerts, existing)
        // 顶层已有 3.0.0 >= 推荐 2.0.5 → 不覆盖
        expect(result['vite']).toBeUndefined()
        // 路径级仍生成（正交）
        expect(result['b>vite']).toBe('^2.0.5')
    })

    it('locks current behavior: path-level key is major-agnostic (multi-major scenario)', () => {
        // 多 major 共存：vite@5 + vite@8；告警分别针对不同 major 线
        writeFileSync(lockfilePath, [
            'lockfileVersion: \'9.0\'',
            '',
            '  vite@5.4.14:',
            '    resolution: {integrity: sha512-old}',
            '',
            '  vite@8.2.0:',
            '    resolution: {integrity: sha512-new}',
        ].join('\n'))
        const alerts = [
            alert('vite', '5.4.21', { dependencyPath: ['a>b>vite'] }),
            alert('vite', '8.2.1', { dependencyPath: ['a>b>vite'] }),
        ]
        const result = buildVersionedOverrides(lockfilePath, alerts, {})
        // 当前行为：路径级 key 无 major 限定，取 max（8.2.1 > 5.4.21）→ 8.2.1
        // 已知限制：可能把低 major 线目标抬到高 major 线版本（跨线强制风险）
        expect(result['b>vite']).toBe('^8.2.1')
        // 顶层版本化 key 仍按 major 分线保护
        expect(result['vite@5']).toBe('^5.4.21')
        expect(result['vite@8']).toBe('^8.2.1')
    })

    it('skips path-level override when dependencyPath has fewer than 2 segments', () => {
        writeFileSync(lockfilePath, 'lockfileVersion: \'9.0\'\n\n  vite@2.0.0:\n    resolution: {integrity: sha512-x}')
        const alerts = [
            alert('vite', '2.0.5', { dependencyPath: ['vite'] }),
        ]
        const result = buildVersionedOverrides(lockfilePath, alerts, {})
        // 单段路径无法形成 parent>child → 不生成路径级 key（顶层 key vite 仍存在）
        expect(result['vite']).toBe('^2.0.5')
        // 无任何 parent>child 格式的 key
        const pathKeys = Object.keys(result).filter((k) => k.includes('>'))
        expect(pathKeys).toHaveLength(0)
    })

    it('merges existing plain override to max for single-major package', () => {
        writeFastUriLockfile()
        const overrides = buildVersionedOverrides(
            lockfilePath,
            [alert('fast-uri', '3.1.5')],
            { 'fast-uri': '^3.1.3' },
        )
        // 已有无版本号 ^3.1.3 < 推荐 3.1.5 → 升级目标取 max
        expect(overrides).toEqual({ 'fast-uri': '^3.1.5' })
    })

    it('keeps existing plain override untouched when already >= target', () => {
        writeFastUriLockfile()
        const overrides = buildVersionedOverrides(
            lockfilePath,
            [alert('fast-uri', '3.1.5')],
            { 'fast-uri': '^3.1.8' },
        )
        // 已有 ^3.1.8 已 >= 推荐 → 无需写入
        expect(overrides).toEqual({})
    })

    it('merges existing versioned override to max for multi-major package', () => {
        const overrides = buildVersionedOverrides(lockfilePath, [alert('vite', '5.4.21')], { 'vite@5': '^5.4.15' })
        // 多 major（5.x + 8.x）→ 版本化 key，目标与已有条目取 max；无关包条目不参与
        expect(overrides).toEqual({ 'vite@5': '^5.4.21' })
        const compat = buildVersionedOverrides(lockfilePath, [alert('vite', '5.4.21')], { 'brace-expansion': '^2.0.3' })
        expect(compat).toEqual({ 'vite@5': '^5.4.21' })
    })

    it('reuses existing versioned key when single-major package has legacy @major entry', () => {
        writeFastUriLockfile()
        const overrides = buildVersionedOverrides(lockfilePath, [alert('fast-uri', '3.1.5')], { 'fast-uri@3': '^3.1.3' })
        // 单 major 已有历史 @major 条目 → 沿用版本化 key（避免无版本号新条目被精确 key 截获），目标取 max
        expect(overrides).toEqual({ 'fast-uri@3': '^3.1.5' })
    })

    it('returns empty when target is higher than all instances (already safe)', () => {
        const overrides = buildVersionedOverrides(lockfilePath, [alert('vite', '5.4.10')])
        expect(overrides).toEqual({})
    })

    it('returns empty when recommendedVersion missing', () => {
        const noTarget = alert('vite', '5.4.21', { recommendedVersion: undefined })
        expect(buildVersionedOverrides(lockfilePath, [noTarget])).toEqual({})
    })

    it('returns empty when no alerts provided', () => {
        expect(buildVersionedOverrides(lockfilePath, [])).toEqual({})
    })

    // -----------------------------------------------------------------------
    // 已有 override key 写法归一化（nuxt-latest-template#298 复盘）
    // 已有 `brace-expansion@^1` 时不得再新增语义等价的 `brace-expansion@1`
    // -----------------------------------------------------------------------
    it('reuses existing caret-major key instead of adding bare-major duplicate (PR #298)', () => {
        writeFileSync(lockfilePath, [
            'lockfileVersion: \'9.0\'',
            '',
            '  brace-expansion@1.1.12:',
            '    resolution: {integrity: sha512-a}',
            '',
            '  brace-expansion@2.0.3:',
            '    resolution: {integrity: sha512-b}',
            '',
            '  brace-expansion@5.0.1:',
            '    resolution: {integrity: sha512-c}',
            '',
        ].join('\n'))
        const existing = {
            'brace-expansion@^1': '^1.1.16',
            'brace-expansion@^5': '^5.0.8',
        }
        const result = buildVersionedOverrides(lockfilePath, [
            alert('brace-expansion', '1.1.21'),
            alert('brace-expansion', '2.1.7'),
            alert('brace-expansion', '5.0.12'),
        ], existing)

        // 语义等价的 `@^1` / `@1` 只保留一种写法：沿用已有 `@^1`，不新增 `@1`
        expect(result).toEqual({
            'brace-expansion@^1': '^1.1.21',
            'brace-expansion@2': '^2.1.7',
            'brace-expansion@^5': '^5.0.12',
        })
        expect(result['brace-expansion@1']).toBeUndefined()
        expect(result['brace-expansion@5']).toBeUndefined()
    })

    it('keeps existing caret-major override untouched when already >= target', () => {
        writeFileSync(lockfilePath, [
            'lockfileVersion: \'9.0\'',
            '',
            '  brace-expansion@1.1.12:',
            '    resolution: {integrity: sha512-a}',
            '',
            '  brace-expansion@2.0.3:',
            '    resolution: {integrity: sha512-b}',
            '',
        ].join('\n'))
        const result = buildVersionedOverrides(lockfilePath, [
            alert('brace-expansion', '1.1.21'),
        ], { 'brace-expansion@^1': '^1.1.21' })

        expect(result['brace-expansion@^1']).toBeUndefined()
        expect(result['brace-expansion@1']).toBeUndefined()
    })

    it('reuses existing bare-major key when writing versioned override', () => {
        writeFileSync(lockfilePath, [
            'lockfileVersion: \'9.0\'',
            '',
            '  brace-expansion@1.1.12:',
            '    resolution: {integrity: sha512-a}',
            '',
            '  brace-expansion@2.0.3:',
            '    resolution: {integrity: sha512-b}',
            '',
        ].join('\n'))
        const result = buildVersionedOverrides(lockfilePath, [
            alert('brace-expansion', '1.1.21'),
        ], { 'brace-expansion@1': '^1.1.16' })

        expect(result).toEqual({ 'brace-expansion@1': '^1.1.21' })
        expect(result['brace-expansion@^1']).toBeUndefined()
    })

    it('raises parent-scoped override keys for the same package when still below target', () => {
        // 2026-11-01 cmyr-skills-agents undici 实证：已有 `parent>undici` 规则优先于通用键，
        // 只改通用键时 pnpm 不重新解析 → 实例不变（生效校验随后误判未生效）。
        writeFileSync(lockfilePath, [
            'lockfileVersion: \'9.0\'',
            '',
            '  undici@7.28.0:',
            '    resolution: {integrity: sha512-a}',
            '',
        ].join('\n'))
        const result = buildVersionedOverrides(lockfilePath, [alert('undici', '7.30.1')], {
            '@actions/http-client>undici': '^7.28.0',
            '@semantic-release/github>undici': '^7.28.0',
            // 已达标 → 不改写
            'other-parent>undici': '^7.31.0',
            // 其它包 → 不触碰
            '@actions/http-client>fast-uri': '^3.0.1',
        })

        expect(result.undici).toBe('^7.30.1')
        expect(result['@actions/http-client>undici']).toBe('^7.30.1')
        expect(result['@semantic-release/github>undici']).toBe('^7.30.1')
        expect(result['other-parent>undici']).toBeUndefined()
        expect(result['@actions/http-client>fast-uri']).toBeUndefined()
    })

    it('leaves parent-scoped keys untouched when no vulnerable instance requires a write', () => {
        // 实例已达标 → 本次无写入，父级键不应被无意义改写
        writeFileSync(lockfilePath, [
            'lockfileVersion: \'9.0\'',
            '',
            '  undici@7.30.1:',
            '    resolution: {integrity: sha512-a}',
            '',
        ].join('\n'))
        const result = buildVersionedOverrides(lockfilePath, [alert('undici', '7.30.1')], {
            '@actions/http-client>undici': '^7.28.0',
        })

        expect(result).toEqual({})
    })

    it('does not rewrite parent-scoped keys across major lines without a matching target', () => {
        // 只有 7 线告警目标；6 线 scoped 键不得被提升到 7（未授权的跨 major 改写）
        writeFileSync(lockfilePath, [
            'lockfileVersion: \'9.0\'',
            '',
            '  undici@6.19.0:',
            '    resolution: {integrity: sha512-a}',
            '',
            '  undici@7.28.0:',
            '    resolution: {integrity: sha512-b}',
            '',
        ].join('\n'))
        const result = buildVersionedOverrides(lockfilePath, [alert('undici', '7.30.1')], {
            '@actions/http-client>undici@6': '^6.19.0',
            '@semantic-release/github>undici': '^6.19.0',
        })

        // 7 线通用 key 正常写入；两个父级键（selector 6 / 当前值 6.x）均无 6 线目标 → 保持原样
        expect(result['undici@7']).toBe('^7.30.1')
        expect(result['@actions/http-client>undici@6']).toBeUndefined()
        expect(result['@semantic-release/github>undici']).toBeUndefined()
    })

    it('raises cross-major selector override whose replacement value is below target', () => {
        // push-all-in-cloud 2026-12-30 实证：`minimatch@10: 11.0.15` 把请求 10 的依赖钉在
        // 11.0.15，只新增 `minimatch@11: ^11.0.25` 覆盖不到这些实例 → 生效校验失败并整仓回滚。
        writeFileSync(lockfilePath, [
            'lockfileVersion: \'9.0\'',
            '',
            '  minimatch@11.0.15:',
            '    resolution: {integrity: sha512-a}',
            '',
            '  minimatch@3.1.5:',
            '    resolution: {integrity: sha512-b}',
            '',
        ].join('\n'))
        const result = buildVersionedOverrides(lockfilePath, [
            alert('minimatch', '11.0.25'),
        ], {
            'minimatch@^3': '^3.1.5',
            'minimatch@10': '11.0.15',
        })
        expect(result['minimatch@10']).toBe('^11.0.25')
        expect(result['minimatch@11']).toBe('^11.0.25')
        expect(result['minimatch@^3']).toBeUndefined()
    })

    it('raises every existing selector override that resolves to the vulnerable line', () => {
        // rss-impact-server 2026-12-30 实证：@9/@10/@11 三条 selector 均指向 11.x，仅提 @11
        // 会让请求 9 / 10 的实例留在 11.0.10 → 生效校验失败并整仓回滚。
        writeFileSync(lockfilePath, [
            'lockfileVersion: \'9.0\'',
            '',
            '  minimatch@11.0.10:',
            '    resolution: {integrity: sha512-a}',
            '',
            '  minimatch@3.1.4:',
            '    resolution: {integrity: sha512-b}',
            '',
        ].join('\n'))
        const result = buildVersionedOverrides(lockfilePath, [
            alert('minimatch', '11.0.25'),
        ], {
            'minimatch@3': '3.1.4',
            'minimatch@9': '^11.0.10',
            'minimatch@10': '^11.0.10',
            'minimatch@11': '^11.0.10',
        })
        expect(result).toEqual({
            'minimatch@9': '^11.0.25',
            'minimatch@10': '^11.0.25',
            'minimatch@11': '^11.0.25',
        })
    })
})
