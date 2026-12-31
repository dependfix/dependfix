/**
 * 防回归：P0 HIGH js-yaml / ws 安全补丁 override 与锁文件收敛（2026-12-31）。
 *
 * 背景：
 * - js-yaml GHSA-2xrw-5p2q-h55j / CVE-2026-162278（high）：3.x <3.15.3、4.x <4.3.3；
 *   本仓 4.x 链钉 4.3.3，保留 5.6.1（5.x 不受该公告影响，避免 4→5 破坏 CJS default）。
 * - ws GHSA-rx28-c24h-x234 / CVE-2026-162253、GHSA-w7p6-25gg-jppr / CVE-2026-162252（high）
 *   8.x <8.23.2；同日新增 GHSA-25qv-j4h4-x525 / GHSA-8862-65x6-997w（high）需 8.23.4。
 * 口径见 artifacts/security-patrol/2026-12-31-p0-js-yaml-ws-triage.md（本机忽略）与
 * docs/design/governance/2026-12-31-unified-security-patrol-phase1.md 所在治理体系。
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import semver from 'semver'
import { parse } from 'yaml'
import { describe, expect, it } from 'vitest'

const REPO_ROOT = join(import.meta.dirname, '..')
const ADVISORY_IDS = [
    'GHSA-2xrw-5p2q-h55j',
    'GHSA-rx28-c24h-x234',
    'GHSA-w7p6-25gg-jppr',
    'GHSA-25qv-j4h4-x525',
    'GHSA-8862-65x6-997w',
]
const workspace = parse(readFileSync(join(REPO_ROOT, 'pnpm-workspace.yaml'), 'utf8'))
const lockfile = parse(readFileSync(join(REPO_ROOT, 'pnpm-lock.yaml'), 'utf8'))
const exemptions = JSON.parse(readFileSync(join(REPO_ROOT, '.github/release-security-exemptions.json'), 'utf8'))

function baseVersion(version) {
    return String(version).split('(')[0]
}

function isPatchedJsYaml(version) {
    const v = baseVersion(version)
    const major = semver.major(v)
    if (major === 3) {
        return semver.gte(v, '3.15.3')
    }
    if (major === 4) {
        return semver.gte(v, '4.3.3')
    }
    if (major >= 5) {
        return semver.gte(v, '5.6.1')
    }
    return false
}

function isPatchedWs(version) {
    const v = baseVersion(version)
    const major = semver.major(v)
    if (major === 8) {
        return semver.gte(v, '8.23.4')
    }
    return major > 8
}

describe('js-yaml / ws P0 安全补丁 override', () => {
    it('pnpm-workspace overrides 钉住 js-yaml 4.x/3.x 与 ws 修复线且不改 5.x', () => {
        const jsYaml4 = workspace.overrides?.['js-yaml@4']
        const jsYaml3 = workspace.overrides?.['js-yaml@3']
        const ws = workspace.overrides?.ws
        expect(jsYaml4).toBeTypeOf('string')
        expect(jsYaml3).toBeTypeOf('string')
        expect(ws).toBeTypeOf('string')
        expect(semver.satisfies('4.3.3', jsYaml4)).toBe(true)
        expect(semver.satisfies('4.3.2', jsYaml4)).toBe(false)
        expect(semver.satisfies('3.15.3', jsYaml3)).toBe(true)
        expect(semver.satisfies('3.15.2', jsYaml3)).toBe(false)
        expect(semver.satisfies('8.23.4', ws)).toBe(true)
        expect(semver.satisfies('8.23.3', ws)).toBe(false)
        expect(semver.satisfies('8.23.2', ws)).toBe(false)
        expect(workspace.overrides?.['js-yaml']).toBeUndefined()
        expect(lockfile.overrides?.['js-yaml@4']).toBe(jsYaml4)
        expect(lockfile.overrides?.['js-yaml@3']).toBe(jsYaml3)
        expect(lockfile.overrides?.ws).toBe(ws)
    })

    it('未通过 audit.ignore 或发布豁免台账豁免这些 advisory', () => {
        const ignoreEntries = workspace.audit?.ignore ?? []
        for (const id of ADVISORY_IDS) {
            expect(ignoreEntries).not.toContain(id)
        }
        const exemptionIds = (exemptions.exemptions ?? []).map((entry) => entry.id)
        for (const id of ADVISORY_IDS) {
            expect(exemptionIds).not.toContain(id)
        }
    })

    it('锁文件全部 js-yaml / ws 实例与依赖引用均达到修复版本', () => {
        expect(lockfile.packages?.['js-yaml@4.3.3']).toBeDefined()
        expect(lockfile.packages?.['js-yaml@4.3.2']).toBeUndefined()
        expect(lockfile.packages?.['js-yaml@5.6.1']).toBeDefined()
        expect(lockfile.packages?.['ws@8.23.4']).toBeDefined()
        expect(lockfile.packages?.['ws@8.23.1']).toBeUndefined()

        const jsYamlKeys = Object.keys(lockfile.packages ?? {}).filter((key) => key.startsWith('js-yaml@'))
        expect(jsYamlKeys.length).toBeGreaterThan(0)
        for (const key of jsYamlKeys) {
            const version = key.slice('js-yaml@'.length)
            expect(isPatchedJsYaml(version), `${key} 未达到安全修复线`).toBe(true)
        }
        const wsKeys = Object.keys(lockfile.packages ?? {}).filter((key) => key.startsWith('ws@'))
        expect(wsKeys.length).toBeGreaterThan(0)
        for (const key of wsKeys) {
            const version = key.slice('ws@'.length)
            expect(isPatchedWs(version), `${key} 未达到安全修复线`).toBe(true)
        }

        for (const [key, snapshot] of Object.entries(lockfile.snapshots ?? {})) {
            for (const section of ['dependencies', 'optionalDependencies']) {
                const deps = snapshot?.[section] ?? {}
                if (deps['js-yaml'] !== undefined) {
                    expect(isPatchedJsYaml(deps['js-yaml']), `${key} -> js-yaml ${deps['js-yaml']}`).toBe(true)
                }
                if (deps.ws !== undefined) {
                    expect(isPatchedWs(deps.ws), `${key} -> ws ${deps.ws}`).toBe(true)
                }
            }
        }
    })
})
