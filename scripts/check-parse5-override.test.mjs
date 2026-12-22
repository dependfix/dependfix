/**
 * 防回归：parse5 high 安全告警（GHSA-wp8c-jm64-5g84 / CVE-2026-133245）override 与畸形输入保护。
 *
 * 背景：parse5 >=7.0.0 <8.1.1 在 Preprocessor#_processSurrogate 对连续低代理项抛出未捕获
 * RangeError（DoS）；本仓唯一命中链为 dev 链 @intlify/eslint-plugin-vue-i18n@4.5.1 → parse5@7.1.2，
 * 修复版本 8.1.1 为 ESM-only（本仓 Node 基线 >=22.24 支持 require(esm)）。
 * 口径见 docs/design/governance/2026-12-22-parse5-security-override.md。
 */
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import semver from 'semver'
import { parse } from 'yaml'
import { describe, expect, it } from 'vitest'

const REPO_ROOT = join(import.meta.dirname, '..')
const ADVISORY_ID = 'GHSA-wp8c-jm64-5g84'
const workspace = parse(readFileSync(join(REPO_ROOT, 'pnpm-workspace.yaml'), 'utf8'))
const lockfile = parse(readFileSync(join(REPO_ROOT, 'pnpm-lock.yaml'), 'utf8'))
const exemptions = JSON.parse(readFileSync(join(REPO_ROOT, '.github/release-security-exemptions.json'), 'utf8'))
const require = createRequire(import.meta.url)

describe('parse5 high 安全告警修复', () => {
    it('pnpm-workspace overrides 将 parse5 提升到修复版本 ^8.1.1', () => {
        const range = workspace.overrides?.parse5
        expect(range).toBeTypeOf('string')
        expect(semver.satisfies('8.1.1', range)).toBe(true)
        expect(semver.satisfies('8.1.0', range)).toBe(false)
        expect(semver.satisfies('7.1.2', range)).toBe(false)
        expect(lockfile.overrides?.parse5).toBe(range)
    })

    it('未通过 audit.ignore 或发布豁免台账豁免该 advisory', () => {
        const ignoreEntries = workspace.audit?.ignore ?? []
        expect(ignoreEntries).not.toContain(ADVISORY_ID)
        expect(ignoreEntries.some((entry) => String(entry).includes('parse5'))).toBe(false)
        const exemptionIds = (exemptions.exemptions ?? []).map((entry) => entry.id)
        expect(exemptionIds).not.toContain(ADVISORY_ID)
    })

    it('锁文件移除 parse5@7.1.2 且全部 parse5 实例均 >=8.1.1', () => {
        expect(lockfile.packages?.['parse5@7.1.2']).toBeUndefined()
        expect(lockfile.packages?.['parse5@8.1.1']).toBeDefined()
        const parse5PackageKeys = Object.keys(lockfile.packages ?? {}).filter((key) => key.startsWith('parse5@'))
        expect(parse5PackageKeys.length).toBeGreaterThan(0)
        for (const key of parse5PackageKeys) {
            const version = key.slice('parse5@'.length).split('(')[0]
            expect(semver.gte(version, '8.1.1'), `${key} 未达到 GHSA-wp8c-jm64-5g84 修复版本`).toBe(true)
        }
        const pluginEntries = Object.entries(lockfile.snapshots ?? {}).filter(([key]) =>
            key.startsWith('@intlify/eslint-plugin-vue-i18n@'),
        )
        expect(pluginEntries.length).toBeGreaterThan(0)
        expect(pluginEntries.map(([, snapshot]) => snapshot.dependencies?.parse5).every((v) => v === '8.1.1')).toBe(true)
    })

    it('dev 链插件在 CJS 下可加载 parse5 8.1.1，且畸形 surrogate / 不完整 HTML 不崩溃不超时', () => {
        const pluginPath = require.resolve('@intlify/eslint-plugin-vue-i18n')
        const pluginRequire = createRequire(pluginPath)
        const parse5 = pluginRequire('parse5')
        const plugin = require('@intlify/eslint-plugin-vue-i18n')
        expect(plugin.rules['no-html-messages']).toBeTruthy()
        expect(typeof parse5.parseFragment).toBe('function')

        const valid = parse5.parseFragment('<p>hi</p>', { sourceCodeLocationInfo: true })
        const first = valid.childNodes[0]
        expect(first.tagName).toBe('p')
        expect(first.sourceCodeLocation?.startOffset).toBe(0)

        const malformedInputs = [
            '\uDC00\uDC00',
            '\uDC00'.repeat(1024),
            '<p>\uDC00\uDC00</p>',
            '<div><span',
            '<'.repeat(2000),
        ]
        for (const input of malformedInputs) {
            const started = performance.now()
            expect(() => parse5.parseFragment(input, { sourceCodeLocationInfo: true })).not.toThrow()
            expect(performance.now() - started).toBeLessThan(1000)
        }
    })
})
