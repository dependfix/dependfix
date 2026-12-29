import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { evaluateRepoV1Waivers } from './repo-v1'
import { gateAlertKey, type GateAlert } from './types'

const WAIVER = {
    id: 'domutils-mitigated-2026-12',
    ecosystem: 'npm',
    package: 'domutils',
    advisory: { ghsa: 'GHSA-42h4-gpjh-8xhf', cve: 'CVE-2026-145165' },
    scope: 'runtime',
    manifestPath: 'pnpm-lock.yaml',
    installedVersion: '3.2.2',
    category: 'mitigated',
    reason: 'upstream has no patched release and vulnerable path is not reachable',
    compensatingControls: ['only trusted templates are parsed'],
    owner: 'CaoMeiYouRen',
    ticket: 'https://github.com/dependfix/dependfix/blob/master/docs/design/governance/example.md',
    approvedBy: 'CaoMeiYouRen',
    approvedAt: '2026-12-01',
    reviewBy: '2027-01-20',
    expiresAt: '2027-05-01',
}

function writeWaivers(workDir: string, waivers: unknown[]): void {
    mkdirSync(join(workDir, '.github'), { recursive: true })
    writeFileSync(join(workDir, '.github', 'dependfix-waivers.json'), JSON.stringify({ schemaVersion: 1, waivers }))
}

function alert(overrides: Partial<GateAlert> = {}): GateAlert {
    return {
        source: 'dependabot',
        alertNumber: 1,
        state: 'open',
        severity: 'high',
        id: 'GHSA-42h4-gpjh-8xhf',
        advisoryId: 'GHSA-42h4-gpjh-8xhf',
        cveIds: ['CVE-2026-145165'],
        packageName: 'domutils',
        packageEcosystem: 'npm',
        manifestPath: 'pnpm-lock.yaml',
        scope: 'runtime',
        installedVersion: '3.2.2',
        ...overrides,
    }
}

describe('evaluateRepoV1Waivers', () => {
    let workDir: string
    beforeEach(() => {
        workDir = mkdtempSync(join(tmpdir(), 'dependfix-gate-repov1-'))
    })
    afterEach(() => {
        rmSync(workDir, { recursive: true, force: true })
    })

    it('matches open high alerts and computes review-due/health counts', () => {
        writeWaivers(workDir, [WAIVER, { ...WAIVER, id: 'same-alert-second', reviewBy: '2026-12-20' }])
        const target = alert()
        const result = evaluateRepoV1Waivers({
            workDir,
            repository: 'owner/repo',
            alerts: [target],
            today: new Date('2026-12-29T00:00:00.000Z'),
        })
        expect(result.waiver.source).toBe('repo-v1')
        expect(result.waiver.validEntries).toBe(2)
        expect(result.invalidFiles).toBe(0)
        expect(result.invalidEntries).toBe(0)
        expect(result.matched.get(gateAlertKey(target))).toMatchObject({
            waiverId: 'domutils-mitigated-2026-12',
            category: 'mitigated',
            reviewDue: true,
        })
        expect(result.duplicateMatches).toBe(1)
        expect(result.reviewDueEntries).toBe(2)
        expect(result.unusedEntries).toBe(0)
        expect(result.expiredEntries).toBe(0)
    })

    it('enforces dismissed false-positive and open non-false-positive binding', () => {
        writeWaivers(workDir, [WAIVER])
        const dismissed = alert({ alertNumber: 2, state: 'dismissed' })
        const result = evaluateRepoV1Waivers({ workDir, repository: 'owner/repo', alerts: [dismissed] })
        expect(result.matched.size).toBe(0)
        expect(result.unusedEntries).toBe(1)

        const falsePositive = { ...WAIVER, id: 'dismissed-fp', category: 'false-positive' }
        writeWaivers(workDir, [falsePositive])
        const dismissedMatched = evaluateRepoV1Waivers({ workDir, repository: 'owner/repo', alerts: [dismissed] })
        expect(dismissedMatched.matched.size).toBe(1)
        expect(dismissedMatched.matched.get(gateAlertKey(dismissed))?.waiverId).toBe('dismissed-fp')

        const open = alert({ alertNumber: 3, state: 'open' })
        const openNotMatched = evaluateRepoV1Waivers({ workDir, repository: 'owner/repo', alerts: [open] })
        expect(openNotMatched.matched.size).toBe(0)
    })

    it('counts expired entries and reExposed alerts without waiving', () => {
        writeWaivers(workDir, [{ ...WAIVER, approvedAt: '2026-12-01', reviewBy: '2026-12-20', expiresAt: '2026-12-28' }])
        const target = alert()
        const result = evaluateRepoV1Waivers({
            workDir,
            repository: 'owner/repo',
            alerts: [target],
            today: new Date('2026-12-29T00:00:00.000Z'),
        })
        expect(result.expiredEntries).toBe(1)
        expect(result.reExposedAlerts).toBe(1)
        expect(result.matched.size).toBe(0)
        expect(result.unusedEntries).toBe(0)
    })

    it('fails closed on invalid file and marks invalid entries without waiving', () => {
        mkdirSync(join(workDir, '.github'), { recursive: true })
        writeFileSync(join(workDir, '.github', 'dependfix-waivers.json'), '{broken')
        const invalidFile = evaluateRepoV1Waivers({ workDir, repository: 'owner/repo', alerts: [alert()] })
        expect(invalidFile.invalidFiles).toBe(1)
        expect(invalidFile.errors.length).toBeGreaterThan(0)
        expect(invalidFile.warnings).toEqual([])
        expect(invalidFile.matched.size).toBe(0)

        const second = mkdtempSync(join(tmpdir(), 'dependfix-gate-repov1-invalid-'))
        try {
            writeWaivers(second, [{ ...WAIVER, scope: 'unknown' }])
            const invalidEntry = evaluateRepoV1Waivers({ workDir: second, repository: 'owner/repo', alerts: [alert()] })
            expect(invalidEntry.invalidFiles).toBe(0)
            expect(invalidEntry.invalidEntries).toBe(1)
            expect(invalidEntry.matched.size).toBe(0)
            expect(invalidEntry.warnings.join(' ')).toContain('invalid')
        } finally {
            rmSync(second, { recursive: true, force: true })
        }
    })

    it('treats missing file as zero waivers and rejects mismatched scope/ecosystem', () => {
        const missing = evaluateRepoV1Waivers({ workDir, repository: 'owner/repo', alerts: [alert()] })
        expect(missing.waiver.present).toBe(false)
        expect(missing.invalidFiles).toBe(0)
        expect(missing.waiver.validEntries).toBe(0)

        writeWaivers(workDir, [WAIVER])
        const wrongScope = evaluateRepoV1Waivers({
            workDir,
            repository: 'owner/repo',
            alerts: [alert({ scope: 'development' })],
        })
        expect(wrongScope.matched.size).toBe(0)
        const wrongEcosystem = evaluateRepoV1Waivers({
            workDir,
            repository: 'owner/repo',
            alerts: [alert({ packageEcosystem: 'pypi' })],
        })
        expect(wrongEcosystem.matched.size).toBe(0)
    })
})
