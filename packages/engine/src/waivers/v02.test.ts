import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { NormalizedSecurityAlert } from '@dependfix/core'
import { buildWaiverReport, evaluateWaivers, readWaiverFile } from './index'

const NOW = new Date('2026-12-30T12:00:00.000Z')

const CS_DISMISSED_FP = {
    source: 'code-scanning',
    id: 'cs-dismissed-fp',
    ruleId: 'js/bad-tag-filter',
    location: 'scripts/docs/a.mjs',
    category: 'false-positive',
    reason: 'read-only documentation lint regex, not a filter or output sink',
    owner: 'security-team',
    ticket: 'docs/design/governance/example.md',
    approvedBy: 'maintainer',
    approvedAt: '2026-12-29',
    reviewBy: '2027-05-31',
    expiresAt: '2027-05-31',
}

const CS_OPEN_HARDFIX = {
    ...CS_DISMISSED_FP,
    id: 'cs-open-hardfix',
    category: 'hard-fix',
    reason: 'manual review gate fixes the value before it reaches the sink',
    compensatingControls: ['manual review gate'],
    location: 'src/b.mjs',
}

const DEPENDABOT_WAIVER = {
    source: 'dependabot',
    id: 'domutils-mitigated',
    ecosystem: 'npm',
    package: 'domutils',
    advisory: { ghsa: 'GHSA-42h4-gpjh-8xhf' },
    scope: 'runtime',
    category: 'mitigated',
    reason: 'vulnerable path is not reachable in production',
    compensatingControls: ['trusted templates only'],
    owner: 'security-team',
    ticket: 'docs/design/governance/example.md',
    approvedBy: 'maintainer',
    approvedAt: '2026-12-01',
    reviewBy: '2027-01-20',
    expiresAt: '2027-05-01',
}

function makeAlert(overrides: Partial<NormalizedSecurityAlert> = {}): NormalizedSecurityAlert {
    return {
        id: 1,
        source: 'code-scanning',
        repository: 'owner/repo',
        defaultBranch: 'main',
        severity: 'high',
        packageEcosystem: 'code-scanning',
        packageName: 'Bad tag filter',
        manifestPath: 'src/b.mjs',
        locationPath: 'src/b.mjs',
        ruleId: 'js/bad-tag-filter',
        summary: 'x',
        htmlUrl: 'https://github.com/owner/repo/security/code-scanning/1',
        state: 'open',
        fixable: false,
        fixStrategy: null,
        recommendedVersion: '',
        upstreamId: 'code-scanning:1',
        ...overrides,
    }
}

function makeDependabot(overrides: Partial<NormalizedSecurityAlert> = {}): NormalizedSecurityAlert {
    return {
        id: 10,
        source: 'dependabot',
        repository: 'owner/repo',
        defaultBranch: 'main',
        severity: 'high',
        packageEcosystem: 'npm',
        packageName: 'domutils',
        manifestPath: 'pnpm-lock.yaml',
        ruleId: 'GHSA-42h4-gpjh-8xhf',
        summary: 'domutils',
        htmlUrl: 'https://github.com/owner/repo/security/dependabot/10',
        state: 'open',
        fixable: false,
        fixStrategy: null,
        recommendedVersion: '',
        ghsaId: 'GHSA-42h4-gpjh-8xhf',
        scope: 'runtime',
        upstreamId: 'dependabot:10',
        ...overrides,
    }
}

function writeFile(workDir: string, content: unknown): void {
    mkdirSync(join(workDir, '.github'), { recursive: true })
    writeFileSync(join(workDir, '.github', 'dependfix-waivers.json'), JSON.stringify(content))
}

describe('app waiver v0.2 evaluation', () => {
    let workDir: string
    beforeEach(() => {
        workDir = mkdtempSync(join(tmpdir(), 'dependfix-waivers-v02-'))
    })
    afterEach(() => {
        rmSync(workDir, { recursive: true, force: true })
    })

    it('matches Code Scanning with open/dismissed binding, Dependabot, and test-only observe without waiving', () => {
        writeFile(workDir, { schemaVersion: 2, waivers: [CS_DISMISSED_FP, CS_OPEN_HARDFIX, DEPENDABOT_WAIVER] })
        const { record, entries } = readWaiverFile(workDir, 'owner/repo')
        const csDismissedFp = makeAlert({ id: 1, state: 'dismissed', locationPath: 'scripts/docs/a.mjs', manifestPath: 'scripts/docs/a.mjs' })
        const csOpenHardFix = makeAlert({ id: 2, locationPath: 'src/b.mjs', manifestPath: 'src/b.mjs' })
        const csObserved = makeAlert({ id: 3, locationPath: 'tests/a.test.ts', manifestPath: 'tests/a.test.ts', classifications: ['test'] })
        const csCriticalTest = makeAlert({ id: 4, severity: 'critical', locationPath: 'tests/critical.ts', manifestPath: 'tests/critical.ts' })
        const dependabot = makeDependabot()
        const alerts = [csDismissedFp, csOpenHardFix, csObserved, csCriticalTest, dependabot]
        const result = evaluateWaivers({
            file: { record, entries },
            rawAlerts: alerts,
            inScopeAlerts: alerts,
            waiverAlerts: alerts,
            now: NOW,
        })
        expect(result.counts.openAlertsRaw).toBe(4)
        expect(result.counts.dismissedAlertsRaw).toBe(1)
        expect(result.counts.alertsWaived).toBe(3)
        expect(result.counts.observedOutOfScope).toBe(1)
        expect(result.counts.observedAlerts).toBe(1)
        expect(result.matches.map((match) => match.waiverId).sort()).toEqual(['cs-dismissed-fp', 'cs-open-hardfix', 'domutils-mitigated'])
        expect(result.matches.find((match) => match.waiverId === 'domutils-mitigated')?.reviewDue).toBe(true)
        expect(result.matches.find((match) => match.waiverId === 'cs-open-hardfix')?.reviewDue).toBe(false)
        expect(result.observed).toHaveLength(1)
        expect(result.observed[0]).toMatchObject({ alertId: 3, observedBasis: ['tests-prefix', 'test-filename', 'classification-test'] })
        expect(result.counts.unusedWaiverEntries).toBe(0)
    })

    it('fail-closes open/dismissed category mismatch and critical never waived', () => {
        writeFile(workDir, { schemaVersion: 2, waivers: [CS_DISMISSED_FP, CS_OPEN_HARDFIX] })
        const { record, entries } = readWaiverFile(workDir, 'owner/repo')
        const openAtFpLocation = makeAlert({ id: 1, state: 'open', locationPath: 'scripts/docs/a.mjs', manifestPath: 'scripts/docs/a.mjs' })
        const dismissedAtHardFixLocation = makeAlert({ id: 2, state: 'dismissed', locationPath: 'src/b.mjs', manifestPath: 'src/b.mjs' })
        const criticalOpen = makeAlert({ id: 3, severity: 'critical', locationPath: 'src/b.mjs', manifestPath: 'src/b.mjs' })
        const alerts = [openAtFpLocation, dismissedAtHardFixLocation, criticalOpen]
        const result = evaluateWaivers({ file: { record, entries }, rawAlerts: alerts, inScopeAlerts: alerts, waiverAlerts: alerts, now: NOW })
        expect(result.counts.alertsWaived).toBe(0)
        expect(result.counts.unusedWaiverEntries).toBe(2)
        expect(result.matches).toEqual([])
    })

    it('fails closed when a v0.2 alert omits explicit state', () => {
        writeFile(workDir, { schemaVersion: 2, waivers: [DEPENDABOT_WAIVER] })
        const { record, entries } = readWaiverFile(workDir, 'owner/repo')
        const noState = makeDependabot({ state: undefined })
        const result = evaluateWaivers({ file: { record, entries }, rawAlerts: [noState], inScopeAlerts: [noState], waiverAlerts: [noState], now: NOW })
        expect(result.counts.alertsWaived).toBe(0)
        expect(result.counts.unusedWaiverEntries).toBe(1)
    })

    it('keeps schemaVersion 1 Dependabot-only and builds observed records into WaiverReport', () => {
        writeFile(workDir, {
            schemaVersion: 1,
            waivers: [{
                id: 'err-cs-in-v1',
                ecosystem: 'npm',
                package: 'domutils',
                advisory: { ghsa: 'GHSA-42h4-gpjh-8xhf' },
                scope: 'runtime',
                category: 'mitigated',
                reason: 'v1 must only accept dependabot fields',
                compensatingControls: ['guard'],
                owner: 'security-team',
                ticket: 'docs/design/governance/example.md',
                approvedBy: 'maintainer',
                approvedAt: '2026-12-01',
                reviewBy: '2027-01-20',
                expiresAt: '2027-05-01',
                source: 'code-scanning',
                ruleId: 'js/bad-tag-filter',
                location: 'scripts/docs/a.mjs',
            }],
        })
        const { record, entries } = readWaiverFile(workDir, 'owner/repo')
        expect(record.invalidEntries).toBe(1)
        expect(entries).toEqual([])
        const observedAlert = makeAlert({ id: 7, locationPath: 'tests/a.ts', manifestPath: 'tests/a.ts' })
        const result = evaluateWaivers({
            file: { record, entries },
            rawAlerts: [observedAlert],
            inScopeAlerts: [observedAlert],
            waiverAlerts: [observedAlert],
            now: NOW,
        })
        const report = buildWaiverReport('report', [result])
        expect(report.matches).toEqual([])
        expect(report.observed).toHaveLength(1)
        expect(report.observed?.[0]).toMatchObject({ alertId: 7, observedBasis: ['tests-prefix'] })
    })
})
