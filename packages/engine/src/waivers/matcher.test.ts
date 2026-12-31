import { describe, expect, it } from 'vitest'
import { evaluateRepoV1Entries, type WaiverAlertView } from './matcher'
import type { RepoV1WaiverEntry } from './validate-v02'

function dependabotEntry(overrides: Partial<Extract<RepoV1WaiverEntry, { source: 'dependabot' }>> = {}): RepoV1WaiverEntry {
    return {
        source: 'dependabot',
        id: 'domutils-waiver',
        ecosystem: 'npm',
        package: 'domutils',
        advisory: { ghsa: 'GHSA-42h4-gpjh-8xhf', cve: 'CVE-2026-145165' },
        scope: 'runtime',
        manifestPath: 'pnpm-lock.yaml',
        installedVersion: '3.2.2',
        category: 'no-fix',
        reason: 'domutils compatibility exemption',
        compensatingControls: ['worker heap limit and timeout'],
        owner: 'owner',
        ticket: 'docs/design/governance/example.md',
        approvedBy: 'owner',
        approvedAt: '2026-12-30',
        reviewBy: '2027-01-30',
        expiresAt: '2027-03-31',
        ...overrides,
    }
}

function dependabotAlert(overrides: Partial<WaiverAlertView> = {}): WaiverAlertView {
    return {
        key: 'dependabot:319',
        source: 'dependabot',
        state: 'open',
        severity: 'high',
        packageEcosystem: 'npm',
        packageName: 'domutils',
        manifestPath: 'pnpm-lock.yaml',
        scope: 'runtime',
        installedVersion: '3.2.2',
        ghsaId: 'GHSA-42h4-gpjh-8xhf',
        cveIds: ['CVE-2026-145165'],
        fixable: false,
        recommendedVersion: '',
        ...overrides,
    }
}

const TODAY = new Date('2026-12-31T00:00:00.000Z')

describe('evaluateRepoV1Entries fix availability and categories', () => {
    it('matches no-fix only when no patched version is available and re-exposes once a patch exists', () => {
        const noPatch = evaluateRepoV1Entries({
            entries: [dependabotEntry()],
            alerts: [dependabotAlert({ fixable: false })],
            today: TODAY,
        })
        expect(noPatch.matched.size).toBe(1)
        expect(noPatch.reExposedAlerts).toBe(0)

        const patched = evaluateRepoV1Entries({
            entries: [dependabotEntry()],
            alerts: [dependabotAlert({ fixable: true, recommendedVersion: '4.1.0' })],
            today: TODAY,
        })
        expect(patched.matched.size).toBe(0)
        expect(patched.reExposedAlerts).toBe(1)
        expect(patched.unusedEntries).toBe(1)
    })

    it('keeps mitigated and accepted-risk valid when a patch exists, including release mode', () => {
        for (const category of ['mitigated', 'accepted-risk'] as const) {
            const entry = dependabotEntry({ category })
            const alert = dependabotAlert({ fixable: true, recommendedVersion: '4.1.0' })
            const preview = evaluateRepoV1Entries({ entries: [entry], alerts: [alert], today: TODAY })
            expect(preview.matched.size).toBe(1)
            expect(preview.matched.get(alert.key)?.category).toBe(category)
            const release = evaluateRepoV1Entries({ entries: [entry], alerts: [alert], today: TODAY, mode: 'release' })
            expect(release.matched.size).toBe(1)
            expect(release.matched.get(alert.key)?.category).toBe(category)
        }
        const releaseNoFixPatched = evaluateRepoV1Entries({
            entries: [dependabotEntry({ category: 'no-fix' })],
            alerts: [dependabotAlert({ fixable: true, recommendedVersion: '4.1.0' })],
            today: TODAY,
            mode: 'release',
        })
        expect(releaseNoFixPatched.matched.size).toBe(0)
        expect(releaseNoFixPatched.reExposedAlerts).toBe(1)
    })

    it('requires exact installedVersion match and does not match 2.8.0 config against a 3.2.2 alert', () => {
        const mismatch = evaluateRepoV1Entries({
            entries: [dependabotEntry({ category: 'mitigated', installedVersion: '2.8.0' })],
            alerts: [dependabotAlert({ installedVersion: '3.2.2', fixable: true })],
            today: TODAY,
        })
        expect(mismatch.matched.size).toBe(0)
        expect(mismatch.unusedEntries).toBe(1)

        const fixedConfig = evaluateRepoV1Entries({
            entries: [dependabotEntry({ category: 'mitigated', installedVersion: '3.2.2' })],
            alerts: [dependabotAlert({ installedVersion: '3.2.2', fixable: true })],
            today: TODAY,
        })
        expect(fixedConfig.matched.size).toBe(1)
    })
})
