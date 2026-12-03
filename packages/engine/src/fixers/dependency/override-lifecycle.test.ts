import { describe, expect, it } from 'vitest'
import {
    analyzeOverrideLifecycle,
    parseLockfileIndex,
    parseOverrideKey,
    selectorMajor,
} from './override-lifecycle'

const lockfile = [
    'lockfileVersion: \'9.0\'',
    '',
    'packages:',
    '',
    '  \'left-pad@1.0.0\':',
    '    resolution: {integrity: sha512-a}',
    '',
    '  \'left-pad@1.2.0\':',
    '    resolution: {integrity: sha512-b}',
    '',
    '  \'other-lib@2.1.0\':',
    '    resolution: {integrity: sha512-c}',
    '',
    '  \'parent-a@1.0.0\':',
    '    resolution: {integrity: sha512-d}',
    '',
    'snapshots:',
    '',
    '  \'parent-a@1.0.0\':',
    '    dependencies:',
    '      child-x: 1.0.0',
    '',
].join('\n')

const workspace = [
    'packages:',
    '  - packages/*',
    'overrides:',
    '  left-pad: ^1.1.0',
    '  left-pad@2: ^2.0.0',
    '  other-lib: ^2.0.0',
    '  absent-lib: ^3.0.0',
    '  parent-a>child-x: ^1.0.0',
    '  parent-a>old-child: ^1.0.0',
    '  "@nuxt/kit": ^4.0.0',
    '  vite: ^7.0.0',
    '  exact-pin: 1.2.3',
    '',
].join('\n')

describe('parseOverrideKey / selectorMajor', () => {
    it('splits direct and path keys', () => {
        expect(parseOverrideKey('left-pad@2')).toEqual({ kind: 'direct', packageName: 'left-pad', selector: '2' })
        expect(parseOverrideKey('@nuxt/kit')).toEqual({ kind: 'direct', packageName: '@nuxt/kit' })
        expect(parseOverrideKey('parent>child')).toEqual({ kind: 'path', packageName: 'parent', child: 'child' })
    })

    it('extracts selector major from common forms', () => {
        expect(selectorMajor('3')).toBe(3)
        expect(selectorMajor('^1')).toBe(1)
        expect(selectorMajor('~2.1')).toBe(2)
        expect(selectorMajor('>=4.0.0')).toBe(4)
        expect(selectorMajor('latest')).toBe(-1)
    })
})

describe('parseLockfileIndex', () => {
    it('collects versions and parent dependency edges', () => {
        const result = parseLockfileIndex(lockfile)
        expect(result.ok).toBe(true)
        if (!result.ok) {
            return
        }
        expect(result.index.versions.get('left-pad')).toEqual(['1.0.0', '1.2.0'])
        expect(result.index.parentDependencies.get('parent-a')?.has('child-x')).toBe(true)
    })

    it('rejects unparsable lockfiles', () => {
        expect(parseLockfileIndex('a: [').ok).toBe(false)
        expect(parseLockfileIndex('lockfileVersion: 9').ok).toBe(false)
    })
})

describe('analyzeOverrideLifecycle', () => {
    it('classifies removable and kept entries from lockfile', () => {
        const report = analyzeOverrideLifecycle({ workspaceRaw: workspace, lockfileRaw: lockfile })
        expect(report.ok).toBe(true)
        const byKey = new Map(report.entries.map((entry) => [entry.key, entry]))

        // major 线已无实例 / 包已退出 → 候选
        expect(byKey.get('left-pad@2')?.status).toBe('removable')
        expect(byKey.get('absent-lib')?.status).toBe('removable')
        // 父级不再依赖 → 候选
        expect(byKey.get('parent-a>old-child')?.status).toBe('removable')
        // 全部实例已满足范围 → 候选
        expect(byKey.get('other-lib')?.status).toBe('removable')

        // 仍有低于范围的实例 / 父级仍依赖 → 保留
        expect(byKey.get('left-pad')?.status).toBe('kept')
        expect(byKey.get('parent-a>child-x')?.status).toBe('kept')
        expect(byKey.get('left-pad')?.reason).toContain('1.0.0')
    })

    it('never treats functional pins or exact pins as removable (negative assertions)', () => {
        const report = analyzeOverrideLifecycle({
            workspaceRaw: workspace,
            lockfileRaw: lockfile,
            functionalPins: ['custom-func'],
        })
        const byKey = new Map(report.entries.map((entry) => [entry.key, entry]))
        expect(byKey.get('@nuxt/kit')?.status).toBe('kept')
        expect(byKey.get('@nuxt/kit')?.reason).toContain('功能性 pin')
        expect(byKey.get('vite')?.status).toBe('kept')
        expect(byKey.get('vite')?.reason).toContain('功能性 pin')
        expect(byKey.get('exact-pin')?.status).toBe('kept')
        expect(byKey.get('exact-pin')?.reason).toContain('精确版本 pin')
    })

    it('returns no candidates when the feature input is unparsable', () => {
        const broken = analyzeOverrideLifecycle({ workspaceRaw: 'overrides: [', lockfileRaw: lockfile })
        expect(broken.ok).toBe(false)
        expect(broken.entries).toHaveLength(0)
        expect(broken.removable).toHaveLength(0)

        const brokenLock = analyzeOverrideLifecycle({ workspaceRaw: workspace, lockfileRaw: 'a: [' })
        expect(brokenLock.ok).toBe(false)
        expect(brokenLock.removable).toHaveLength(0)
    })

    it('keeps non-semver ranges instead of guessing', () => {
        const report = analyzeOverrideLifecycle({
            workspaceRaw: 'overrides:\n  left-pad: workspace:*\n',
            lockfileRaw: lockfile,
        })
        expect(report.entries[0]?.status).toBe('kept')
        expect(report.entries[0]?.reason).toContain('非标准 semver')
    })
})
