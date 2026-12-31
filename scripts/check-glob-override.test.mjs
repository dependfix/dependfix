/**
 * 防回归：glob moderate 安全补丁 override 与锁文件收敛（2026-12-31）。
 *
 * 背景：GHSA-ph72-6qx5-m2gq（moderate，includeChildMatches:false ignore 模式未转义目录名）
 * 影响 glob >=10.4.0 <=15.0.4，patched >=15.0.5；本仓 prod 路径含 @sentry/nuxt >
 * @sentry/bundler-plugins > glob 的 pnpm audit moderate 门禁。
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import semver from 'semver'
import { parse } from 'yaml'
import { describe, expect, it } from 'vitest'

const REPO_ROOT = join(import.meta.dirname, '..')
const ADVISORY_ID = 'GHSA-ph72-6qx5-m2gq'
const workspace = parse(readFileSync(join(REPO_ROOT, 'pnpm-workspace.yaml'), 'utf8'))
const lockfile = parse(readFileSync(join(REPO_ROOT, 'pnpm-lock.yaml'), 'utf8'))
const exemptions = JSON.parse(readFileSync(join(REPO_ROOT, '.github/release-security-exemptions.json'), 'utf8'))

describe('glob moderate 安全补丁 override', () => {
    it('pnpm-workspace overrides 将 glob 抬到修复线 ^15.0.5', () => {
        const range = workspace.overrides?.glob
        expect(range).toBeTypeOf('string')
        expect(semver.satisfies('15.0.5', range)).toBe(true)
        expect(semver.satisfies('15.0.4', range)).toBe(false)
        expect(semver.satisfies('14.0.6', range)).toBe(false)
        expect(lockfile.overrides?.glob).toBe(range)
    })

    it('未通过 audit.ignore 或发布豁免台账豁免该 advisory', () => {
        expect(workspace.audit?.ignore ?? []).not.toContain(ADVISORY_ID)
        const exemptionIds = (exemptions.exemptions ?? []).map((entry) => entry.id)
        expect(exemptionIds).not.toContain(ADVISORY_ID)
    })

    it('锁文件全部 glob 实例与依赖引用均 >=15.0.5', () => {
        expect(lockfile.packages?.['glob@14.0.6']).toBeUndefined()
        expect(lockfile.packages?.['glob@14.0.9']).toBeUndefined()
        const globKeys = Object.keys(lockfile.packages ?? {}).filter((key) => key.startsWith('glob@'))
        expect(globKeys.length).toBeGreaterThan(0)
        for (const key of globKeys) {
            const version = key.slice('glob@'.length).split('(')[0]
            expect(semver.gte(version, '15.0.5'), `${key} 未达到 GHSA-ph72-6qx5-m2gq 修复版本`).toBe(true)
        }
        for (const [key, snapshot] of Object.entries(lockfile.snapshots ?? {})) {
            for (const section of ['dependencies', 'optionalDependencies']) {
                const deps = snapshot?.[section] ?? {}
                if (deps.glob !== undefined) {
                    expect(semver.gte(String(deps.glob).split('(')[0], '15.0.5'), `${key} -> glob ${deps.glob}`).toBe(true)
                }
            }
        }
    })
})
