import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { evaluateRepoV1Waivers } from './repo-v1'
import { evaluateGatePolicy } from './policy'
import { gateAlertKey, type GateAlert } from './types'

const DEPENDABOT_ENTRY = {
    source: 'dependabot',
    id: 'domutils-mitigated-2026-12',
    ecosystem: 'npm',
    package: 'domutils',
    advisory: { ghsa: 'GHSA-42h4-gpjh-8xhf' },
    scope: 'runtime',
    manifestPath: 'pnpm-lock.yaml',
    installedVersion: '3.2.2',
    category: 'mitigated',
    reason: 'vulnerable path is not reachable; trusted templates only',
    compensatingControls: ['only trusted templates are parsed'],
    owner: 'security-team',
    ticket: 'docs/design/governance/example.md',
    approvedBy: 'maintainer',
    approvedAt: '2026-12-01',
    reviewBy: '2027-01-20',
    expiresAt: '2027-05-01',
}

const CAOMEI_20 = {
    source: 'code-scanning',
    id: 'caomei-auth-20-false-positive',
    ruleId: 'js/insufficient-password-hash',
    location: 'server/utils/oauth-client-view.ts',
    alertNumber: 20,
    category: 'false-positive',
    reason: 'hash target is a CSPRNG client secret, not a low-entropy human password; no output sink risk',
    owner: 'security-team',
    ticket: 'docs/design/governance/2026-11-05-codeql-20-review.md',
    approvedBy: 'maintainer',
    approvedAt: '2026-12-29',
    reviewBy: '2027-05-31',
    expiresAt: '2027-05-31',
}

const MOMEI_43 = {
    source: 'code-scanning',
    id: 'momei-43-false-positive',
    ruleId: 'js/bad-tag-filter',
    location: 'scripts/docs/check-doc-markers.mjs',
    alertNumber: 43,
    category: 'false-positive',
    reason: 'read-only documentation lint regex, not a filter or output sink; HTML5 comment close handled',
    owner: 'security-team',
    ticket: 'docs/design/governance/2026-11-03-release-security-gate-dismissed-fail-closed.md',
    approvedBy: 'maintainer',
    approvedAt: '2026-12-29',
    reviewBy: '2027-05-15',
    expiresAt: '2027-05-15',
}

function writeFile(workDir: string, value: unknown): void {
    mkdirSync(join(workDir, '.github'), { recursive: true })
    writeFileSync(join(workDir, '.github', 'dependfix-waivers.json'), JSON.stringify(value))
}

function alert(overrides: Partial<GateAlert> = {}): GateAlert {
    return {
        source: 'dependabot',
        alertNumber: 1,
        state: 'open',
        severity: 'high',
        id: 'GHSA-42h4-gpjh-8xhf',
        advisoryId: 'GHSA-42h4-gpjh-8xhf',
        packageName: 'domutils',
        packageEcosystem: 'npm',
        manifestPath: 'pnpm-lock.yaml',
        scope: 'runtime',
        installedVersion: '3.2.2',
        ...overrides,
    }
}

function csAlert(overrides: Partial<GateAlert> = {}): GateAlert {
    return {
        source: 'code-scanning',
        alertNumber: 20,
        state: 'dismissed',
        severity: 'high',
        id: 'js/insufficient-password-hash',
        ruleId: 'js/insufficient-password-hash',
        locationPath: 'server/utils/oauth-client-view.ts',
        ...overrides,
    }
}

describe('repo-v1 v0.2 Code Scanning runtime', () => {
    let workDir: string
    beforeEach(() => {
        workDir = mkdtempSync(join(tmpdir(), 'dependfix-v02-runtime-'))
    })
    afterEach(() => {
        rmSync(workDir, { recursive: true, force: true })
    })

    it('matches caomei-auth #20 and momei #43 fixtures with rule/location binding', () => {
        writeFile(workDir, { schemaVersion: 2, waivers: [CAOMEI_20, MOMEI_43, DEPENDABOT_ENTRY] })
        const c20 = csAlert()
        const c43 = csAlert({
            alertNumber: 43,
            id: 'js/bad-tag-filter',
            ruleId: 'js/bad-tag-filter',
            locationPath: 'scripts/docs/check-doc-markers.mjs',
        })
        const otherLocation = csAlert({ alertNumber: 21, locationPath: 'server/utils/other.ts' })
        const dependabot = alert()
        const result = evaluateRepoV1Waivers({
            workDir,
            repository: 'owner/repo',
            alerts: [c20, c43, otherLocation, dependabot],
            today: new Date('2026-12-29T00:00:00.000Z'),
        })
        expect(result.errors).toEqual([])
        expect(result.waiver.validEntries).toBe(3)
        expect(result.matched.get(gateAlertKey(c20))?.waiverId).toBe('caomei-auth-20-false-positive')
        expect(result.matched.get(gateAlertKey(c43))?.waiverId).toBe('momei-43-false-positive')
        expect(result.matched.has(gateAlertKey(otherLocation))).toBe(false)
        expect(result.matched.get(gateAlertKey(dependabot))?.waiverId).toBe('domutils-mitigated-2026-12')
        expect(result.unusedEntries).toBe(0)
    })

    it('enforces open/dismissed category binding, critical never matched, and exact location', () => {
        writeFile(workDir, {
            schemaVersion: 2,
            waivers: [
                { ...CAOMEI_20, id: 'cs-open-hardfix', category: 'hard-fix', compensatingControls: ['manual review'], alertNumber: undefined },
                { ...CAOMEI_20, id: 'cs-expired', approvedAt: '2026-11-01', reviewBy: '2026-12-27', expiresAt: '2026-12-27' },
            ],
        })
        const openCs = csAlert({ alertNumber: 30, state: 'open' })
        const dismissedCs = csAlert({ alertNumber: 31, state: 'dismissed' })
        const criticalCs = csAlert({ alertNumber: 32, state: 'open', severity: 'critical' })
        const result = evaluateRepoV1Waivers({
            workDir,
            repository: 'owner/repo',
            alerts: [openCs, dismissedCs, criticalCs],
            today: new Date('2026-12-29T00:00:00.000Z'),
        })
        expect(result.matched.get(gateAlertKey(openCs))?.waiverId).toBe('cs-open-hardfix')
        expect(result.matched.has(gateAlertKey(dismissedCs))).toBe(false)
        expect(result.matched.has(gateAlertKey(criticalCs))).toBe(false)
        expect(result.expiredEntries).toBe(1)
        expect(result.reExposedAlerts).toBe(1)
        expect(result.matched.get(gateAlertKey(openCs))?.category).toBe('hard-fix')
    })

    it('separates same rule at different locations and counts duplicate matches', () => {
        writeFile(workDir, {
            schemaVersion: 2,
            waivers: [
                { ...MOMEI_43, id: 'loc-a', location: 'scripts/docs/a.mjs' },
                { ...MOMEI_43, id: 'loc-b', location: 'scripts/docs/b.mjs' },
                { ...MOMEI_43, id: 'loc-a-dup', location: 'scripts/docs/a.mjs' },
            ],
        })
        const a = csAlert({ alertNumber: 40, ruleId: 'js/bad-tag-filter', locationPath: 'scripts/docs/a.mjs' })
        const b = csAlert({ alertNumber: 41, ruleId: 'js/bad-tag-filter', locationPath: 'scripts/docs/b.mjs' })
        const result = evaluateRepoV1Waivers({
            workDir,
            repository: 'owner/repo',
            alerts: [a, b],
            today: new Date('2026-12-29T00:00:00.000Z'),
        })
        expect(result.matched.get(gateAlertKey(a))?.waiverId).toBe('loc-a')
        expect(result.matched.get(gateAlertKey(b))?.waiverId).toBe('loc-b')
        expect(result.duplicateMatches).toBe(1)
    })

    it('allows mitigated and accepted-risk open categories in release mode while rejecting false-positive', () => {
        writeFile(workDir, { schemaVersion: 2, waivers: [DEPENDABOT_ENTRY] })
        const target = alert()
        const preview = evaluateRepoV1Waivers({ workDir, repository: 'owner/repo', alerts: [target], today: new Date('2026-12-29T00:00:00.000Z') })
        const releaseMode = evaluateRepoV1Waivers({ workDir, repository: 'owner/repo', alerts: [target], today: new Date('2026-12-29T00:00:00.000Z'), mode: 'release' })
        expect(preview.matched.get(gateAlertKey(target))?.waiverId).toBe('domutils-mitigated-2026-12')
        expect(releaseMode.matched.get(gateAlertKey(target))?.waiverId).toBe('domutils-mitigated-2026-12')

        writeFile(workDir, {
            schemaVersion: 2,
            waivers: [{ ...CAOMEI_20, id: 'cs-open-no-fix', category: 'no-fix', alertNumber: undefined, reason: 'upstream has no fix version available for this rule at this location' }],
        })
        const openCs = csAlert({ alertNumber: 31, state: 'open' })
        const releaseNoFix = evaluateRepoV1Waivers({ workDir, repository: 'owner/repo', alerts: [openCs], today: new Date('2026-12-29T00:00:00.000Z'), mode: 'release' })
        expect(releaseNoFix.matched.get(gateAlertKey(openCs))?.waiverId).toBe('cs-open-no-fix')
    })

    it('integrates v0.2 Code Scanning waivers into policy counts and fails closed on invalid entries', () => {
        writeFile(workDir, { schemaVersion: 2, waivers: [CAOMEI_20, { ...MOMEI_43, id: 'invalid-entry', ruleId: 'bad/*' }] })
        const c20 = csAlert()
        const result = evaluateRepoV1Waivers({
            workDir,
            repository: 'owner/repo',
            alerts: [c20],
            today: new Date('2026-12-29T00:00:00.000Z'),
        })
        expect(result.invalidFiles).toBe(0)
        expect(result.invalidEntries).toBe(1)
        expect(result.matched.get(gateAlertKey(c20))?.waiverId).toBe('caomei-auth-20-false-positive')
        const policy = evaluateGatePolicy({
            profile: 'release',
            failOn: 'none',
            repository: 'owner/repo',
            generatedAt: '2026-12-29T00:00:00.000Z',
            toolVersion: '2.1.0',
            alerts: [c20],
            sources: [
                { name: 'dependabot', kind: 'ok', state: 'ok', detail: 'ok' },
                { name: 'code-scanning', kind: 'ok', state: 'ok', detail: 'ok' },
            ],
            waiver: result,
        })
        expect(policy.exitCode).toBe(1)
        expect(policy.report.decision).toBe('error')
        expect(policy.report.warnings.join(' ')).toContain('invalid')
    })

    it('keeps schemaVersion 1 Dependabot-only and refuses Code Scanning fields there', () => {
        writeFile(workDir, {
            schemaVersion: 1,
            waivers: [{
                id: CAOMEI_20.id,
                ecosystem: 'npm',
                package: 'domutils',
                advisory: { ghsa: 'GHSA-42h4-gpjh-8xhf' },
                scope: 'runtime',
                category: 'mitigated',
                reason: 'schema v1 must not accept code scanning fields at all',
                compensatingControls: ['trusted input only'],
                owner: 'security-team',
                ticket: 'docs/design/governance/example.md',
                approvedBy: 'maintainer',
                approvedAt: '2026-12-01',
                reviewBy: '2027-01-20',
                expiresAt: '2027-05-01',
                source: 'code-scanning',
                ruleId: 'js/bad-tag-filter',
                location: 'scripts/docs/check-doc-markers.mjs',
            }],
        })
        const v1 = evaluateRepoV1Waivers({ workDir, repository: 'owner/repo', alerts: [csAlert()], today: new Date('2026-12-29T00:00:00.000Z') })
        expect(v1.invalidEntries).toBe(1)
        expect(v1.matched.size).toBe(0)
    })

    it('release mode allows mitigated and accepted-risk open high waivers but rejects false-positive for open alerts', () => {
        for (const category of ['mitigated', 'accepted-risk'] as const) {
            writeFile(workDir, {
                schemaVersion: 2,
                waivers: [
                    { ...DEPENDABOT_ENTRY, id: `cs-${category}`, category, compensatingControls: ['guard'] },
                    { ...CAOMEI_20, id: 'cs-code-mitigated', category, compensatingControls: ['guard'] },
                ],
            })
            const target = alert()
            const cs = csAlert({ alertNumber: 40, state: 'open' })
            const result = evaluateRepoV1Waivers({
                workDir,
                repository: 'owner/repo',
                alerts: [target, cs],
                today: new Date('2026-12-29T00:00:00.000Z'),
                mode: 'release',
            })
            expect(result.matched.size).toBe(2)
            expect(result.waiver.validEntries).toBe(2)
        }
        writeFile(workDir, {
            schemaVersion: 2,
            waivers: [{ ...CAOMEI_20, category: 'false-positive', alertNumber: 40 }],
        })
        const openFalsePositive = csAlert({ alertNumber: 40, state: 'open' })
        const blocked = evaluateRepoV1Waivers({
            workDir,
            repository: 'owner/repo',
            alerts: [openFalsePositive],
            today: new Date('2026-12-29T00:00:00.000Z'),
            mode: 'release',
        })
        expect(blocked.matched.size).toBe(0)
    })

    it('fails closed on file-level v2 errors (invalid JSON root / prototype key)', () => {
        writeFile(workDir, { schemaVersion: 2, waivers: [] })
        mkdirSync(join(workDir, '.github'), { recursive: true })
        writeFileSync(join(workDir, '.github', 'dependfix-waivers.json'), '{"schemaVersion":2,"waivers":[],"__proto__":{"polluted":true}}')
        const result = evaluateRepoV1Waivers({ workDir, repository: 'owner/repo', alerts: [], today: new Date('2026-12-29T00:00:00.000Z') })
        expect(result.invalidFiles).toBe(1)
        expect(result.errors.join(' ')).toContain('prototype')
    })

    it('rejects unsupported schemaVersion and keeps digest for valid v2 files', () => {
        writeFile(workDir, { schemaVersion: 3, waivers: [] })
        const invalid = evaluateRepoV1Waivers({ workDir, repository: 'owner/repo', alerts: [] })
        expect(invalid.invalidFiles).toBe(1)
        expect(invalid.errors.join(' ')).toContain('schemaVersion')

        writeFile(workDir, { schemaVersion: 2, waivers: [CAOMEI_20] })
        const valid = evaluateRepoV1Waivers({ workDir, repository: 'owner/repo', alerts: [] })
        expect(valid.waiver.digest).toMatch(/^[a-f0-9]{64}$/)
        expect(valid.unusedEntries).toBe(1)
    })
})
