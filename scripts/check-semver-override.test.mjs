/**
 * 防回归：semver 7.x 安全补丁 override 与锁文件收敛。
 *
 * 背景：GHSA-rfgr-cjwv-66j6 / CVE-2026-137201（medium，范围解析 ReDoS）修复版本为
 * 5.7.3 / 6.3.2 / 7.8.6；唯一命中实例是 dev 链 @intlify/eslint-plugin-vue-i18n 的 semver@7.8.5。
 * 口径见 docs/design/governance/2026-12-20-m85-parallel-verification.md §3。
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import semver from 'semver'
import { parse } from 'yaml'
import { describe, expect, it } from 'vitest'

const REPO_ROOT = join(import.meta.dirname, '..')
const ADVISORY_ID = 'GHSA-rfgr-cjwv-66j6'
const workspace = parse(readFileSync(join(REPO_ROOT, 'pnpm-workspace.yaml'), 'utf8'))
const lockfile = parse(readFileSync(join(REPO_ROOT, 'pnpm-lock.yaml'), 'utf8'))
const exemptions = JSON.parse(readFileSync(join(REPO_ROOT, '.github/release-security-exemptions.json'), 'utf8'))

/** 判定 semver 版本是否已包含 GHSA-rfgr-cjwv-66j6 修复（5.7.3 / 6.3.2 / 7.8.6 起）。 */
function isPatchedSemver(version) {
    const major = semver.major(version)
    if (major === 5) {
        return semver.gte(version, '5.7.3')
    }
    if (major === 6) {
        return semver.gte(version, '6.3.2')
    }
    if (major === 7) {
        return semver.gte(version, '7.8.6')
    }
    return major > 7
}

describe('semver 7.x 安全补丁 override', () => {
    it('pnpm-workspace overrides 只钉 semver 7.x 补丁线，不跨 major 覆盖', () => {
        const range = workspace.overrides?.['semver@7']
        expect(range).toBeTypeOf('string')
        expect(semver.satisfies('7.8.6', range)).toBe(true)
        expect(semver.satisfies('7.8.5', range)).toBe(false)
        expect(workspace.overrides?.semver).toBeUndefined()
        expect(lockfile.overrides?.['semver@7']).toBe(range)
    })

    it('未通过 audit.ignore 或发布豁免台账豁免该 advisory', () => {
        expect(workspace.audit?.ignore ?? []).not.toContain(ADVISORY_ID)
        const exemptionIds = (exemptions.exemptions ?? []).map((entry) => entry.id)
        expect(exemptionIds).not.toContain(ADVISORY_ID)
    })

    it('锁文件不再保留 semver@7.8.5，全部 semver 实例均为已修复版本', () => {
        expect(lockfile.packages?.['semver@7.8.5']).toBeUndefined()
        expect(lockfile.packages?.['semver@6.3.2']).toBeDefined()
        expect(lockfile.packages?.['semver@7.8.6']).toBeDefined()
        const semverPackageKeys = Object.keys(lockfile.packages ?? {}).filter((key) => key.startsWith('semver@'))
        for (const key of semverPackageKeys) {
            const version = key.slice('semver@'.length).split('(')[0]
            expect(isPatchedSemver(version), `${key} 未达到 GHSA-rfgr-cjwv-66j6 修复版本`).toBe(true)
        }
    })

    it('锁文件中 i18n eslint 插件解析到 semver@7.8.6', () => {
        const pluginEntries = Object.entries(lockfile.snapshots ?? {}).filter(([key]) =>
            key.startsWith('@intlify/eslint-plugin-vue-i18n@'),
        )
        expect(pluginEntries.length).toBeGreaterThan(0)
        const pluginDependencies = pluginEntries.map(([, snapshot]) => snapshot.dependencies?.semver)
        expect(pluginDependencies.every((version) => version === '7.8.6')).toBe(true)
    })
})
