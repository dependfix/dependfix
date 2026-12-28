import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { NormalizedSecurityAlert } from '@dependfix/core'
import { evaluateWaivers, readWaiverFile } from './index'

const NOW = new Date('2026-12-28T12:00:00.000Z')
const VALID_WAIVER = {
    id: 'domutils-mitigated-2026-12',
    ecosystem: 'npm',
    package: 'domutils',
    advisory: { ghsa: 'GHSA-42h4-gpjh-8xhf', cve: 'CVE-2026-145165' },
    scope: 'runtime',
    manifestPath: 'pnpm-lock.yaml',
    installedVersion: '3.2.2',
    category: 'mitigated',
    reason: 'upstream has no patched release and the vulnerable path is not reachable in production',
    compensatingControls: ['only trusted templates are parsed'],
    owner: 'CaoMeiYouRen',
    ticket: 'https://github.com/dependfix/dependfix/blob/master/docs/design/governance/example.md',
    approvedBy: 'CaoMeiYouRen',
    approvedAt: '2026-12-01',
    reviewBy: '2027-01-20',
    expiresAt: '2027-05-01',
}

function makeAlert(overrides: Partial<NormalizedSecurityAlert> = {}): NormalizedSecurityAlert {
    return {
        id: 101,
        source: 'dependabot',
        repository: 'owner/repo',
        defaultBranch: 'main',
        severity: 'high',
        packageEcosystem: 'npm',
        packageName: 'domutils',
        manifestPath: 'pnpm-lock.yaml',
        ruleId: 'GHSA-42h4-gpjh-8xhf',
        summary: 'domutils vulnerability',
        htmlUrl: 'https://github.com/owner/repo/security/dependabot/101',
        fixable: false,
        fixStrategy: null,
        recommendedVersion: '',
        ghsaId: 'GHSA-42h4-gpjh-8xhf',
        cveIds: ['CVE-2026-145165'],
        scope: 'runtime',
        installedVersion: '3.2.2',
        upstreamId: 'dependabot:101',
        ...overrides,
    }
}

function writeWaiverFile(workDir: string, content: unknown): void {
    mkdirSync(join(workDir, '.github'), { recursive: true })
    writeFileSync(join(workDir, '.github', 'dependfix-waivers.json'), JSON.stringify(content, null, 2))
}

function wrap(entries: unknown[]): unknown {
    return { schemaVersion: 1, waivers: entries }
}

describe('evaluateWaivers', () => {
    let workDir: string
    beforeEach(() => {
        workDir = mkdtempSync(join(tmpdir(), 'dependfix-waivers-eval-'))
    })
    afterEach(() => {
        rmSync(workDir, { recursive: true, force: true })
    })

    it('matches only high Dependabot alerts with exact ecosystem/package/scope/advisory/optional fields', () => {
        writeWaiverFile(workDir, wrap([VALID_WAIVER]))
        const { record, entries } = readWaiverFile(workDir, 'owner/repo')
        const alert = makeAlert()
        const result = evaluateWaivers({
            file: { record, entries },
            rawAlerts: [alert, makeAlert({ id: 102, severity: 'critical' }), makeAlert({ id: 103, severity: 'medium' })],
            inScopeAlerts: [alert, makeAlert({ id: 102, severity: 'critical' }), makeAlert({ id: 103, severity: 'medium' })],
            now: NOW,
        })
        expect(result.counts.openAlertsRaw).toBe(3)
        expect(result.counts.inScopeAlerts).toBe(3)
        expect(result.counts.alertsWaived).toBe(1)
        expect(result.counts.alertsWaivedBySeverity).toEqual({ high: 1 })
        expect(result.counts.duplicateWaiverMatches).toBe(0)
        expect(result.counts.unusedWaiverEntries).toBe(0)
        expect(result.counts.reviewDueEntries).toBe(1)
        expect(result.matches).toHaveLength(1)
        expect(result.matches[0]).toMatchObject({ alertId: 101, waiverId: VALID_WAIVER.id })
    })

    it('fail-closes missing/range installedVersion, missing scope, manifest mismatch and non-dependabot sources', () => {
        writeWaiverFile(workDir, wrap([VALID_WAIVER]))
        const { record, entries } = readWaiverFile(workDir, 'owner/repo')
        const alerts = [
            makeAlert({ id: 201, installedVersion: undefined }),
            makeAlert({ id: 202, installedVersion: '^3.0.0' }),
            makeAlert({ id: 203, scope: undefined }),
            makeAlert({ id: 204, scope: 'development' }),
            makeAlert({ id: 205, manifestPath: 'package.json' }),
            makeAlert({ id: 206, source: 'pnpm-audit' }),
            makeAlert({ id: 207, source: 'code-scanning' }),
            makeAlert({ id: 208, ghsaId: undefined, cveIds: [] }),
        ]
        const result = evaluateWaivers({ file: { record, entries }, rawAlerts: alerts, inScopeAlerts: alerts, now: NOW })
        expect(result.counts.alertsWaived).toBe(0)
        expect(result.counts.unusedWaiverEntries).toBe(1)
    })

    it('applies advisory intersection rules and duplicate matches', () => {
        const waiverCveOnly = { ...VALID_WAIVER, id: 'domutils-cve-only', advisory: { cve: 'CVE-2026-145165' } }
        writeWaiverFile(workDir, wrap([VALID_WAIVER, waiverCveOnly]))
        const { record, entries } = readWaiverFile(workDir, 'owner/repo')
        const alert = makeAlert()
        const result = evaluateWaivers({ file: { record, entries }, rawAlerts: [alert], inScopeAlerts: [alert], now: NOW })
        expect(result.counts.alertsWaived).toBe(1)
        expect(result.counts.duplicateWaiverMatches).toBe(1)
        expect(result.matches).toHaveLength(2)
        expect(result.matches[0]?.waiverId).toBe('domutils-cve-only')

        const cveMismatch = makeAlert({ id: 301, cveIds: ['CVE-2099-0001'] })
        const mismatchResult = evaluateWaivers({
            file: { record, entries },
            rawAlerts: [cveMismatch],
            inScopeAlerts: [cveMismatch],
            now: NOW,
        })
        expect(mismatchResult.counts.alertsWaived).toBe(0)
    })

    it('never matches dependencyPath entries in v0.1', () => {
        writeWaiverFile(workDir, wrap([{ ...VALID_WAIVER, id: 'with-path', dependencyPath: ['root>domutils'] }]))
        const { record, entries } = readWaiverFile(workDir, 'owner/repo')
        expect(record.invalidEntries).toBe(0)
        const result = evaluateWaivers({ file: { record, entries }, rawAlerts: [makeAlert()], inScopeAlerts: [makeAlert()], now: NOW })
        expect(result.counts.alertsWaived).toBe(0)
        expect(result.counts.unusedWaiverEntries).toBe(1)
    })

    it('handles expired entries, reExposedAlerts and reviewDueEntries', () => {
        const expired = { ...VALID_WAIVER, id: 'expired', reviewBy: '2026-12-20', expiresAt: '2026-12-27' }
        const active = { ...VALID_WAIVER, id: 'active', package: 'never-hit' }
        writeWaiverFile(workDir, wrap([expired, active]))
        const { record, entries } = readWaiverFile(workDir, 'owner/repo')
        const alert = makeAlert()
        const result = evaluateWaivers({ file: { record, entries }, rawAlerts: [alert], inScopeAlerts: [alert], now: NOW })
        expect(result.counts.expiredWaiverEntries).toBe(1)
        expect(result.counts.reExposedAlerts).toBe(1)
        expect(result.counts.alertsWaived).toBe(0)
        expect(result.counts.reviewDueEntries).toBe(1)
        expect(result.counts.unusedWaiverEntries).toBe(1)
    })

    it('includes reviewBy due within 30 days (including overdue) and excludes expired from review due', () => {
        const due = { ...VALID_WAIVER, id: 'due', reviewBy: '2027-01-27' }
        const notDue = { ...VALID_WAIVER, id: 'not-due', reviewBy: '2027-01-28' }
        const expired = { ...VALID_WAIVER, id: 'expired-due', reviewBy: '2026-12-20', expiresAt: '2026-12-27' }
        writeWaiverFile(workDir, wrap([due, notDue, expired]))
        const { record, entries } = readWaiverFile(workDir, 'owner/repo')
        const result = evaluateWaivers({ file: { record, entries }, rawAlerts: [], inScopeAlerts: [], now: NOW })
        expect(result.counts.reviewDueEntries).toBe(1)
        expect(result.counts.expiredWaiverEntries).toBe(1)
    })

    it('filters by repository when file record has repository', () => {
        writeWaiverFile(workDir, wrap([VALID_WAIVER]))
        const { record, entries } = readWaiverFile(workDir, 'owner/repo')
        const other = makeAlert({ repository: 'other/repo' })
        const result = evaluateWaivers({ file: { record, entries }, rawAlerts: [other], inScopeAlerts: [other], now: NOW })
        expect(result.counts.openAlertsRaw).toBe(0)
        expect(result.counts.alertsWaived).toBe(0)
        expect(result.counts.unusedWaiverEntries).toBe(1)
    })
})
