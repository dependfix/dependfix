import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { evaluateMomeiDual } from './legacy-momei'
import { evaluateGatePolicy } from './policy'
import { gateAlertKey, type GateAlert } from './types'

function alert(overrides: Partial<GateAlert> = {}): GateAlert {
    return {
        source: 'dependabot',
        alertNumber: 1,
        state: 'open',
        severity: 'high',
        id: 'GHSA-42h4-gpjh-8xhf',
        advisoryId: 'GHSA-42h4-gpjh-8xhf',
        packageName: 'domutils',
        ...overrides,
    }
}

function writeJson(workDir: string, relativePath: string, value: unknown): void {
    const target = join(workDir, relativePath)
    mkdirSync(join(target, '..'), { recursive: true })
    writeFileSync(target, JSON.stringify(value))
}

function allowlistEntry(overrides: Record<string, unknown> = {}): Record<string, unknown> {
    return {
        advisoryId: 'GHSA-42h4-gpjh-8xhf',
        packageName: 'domutils',
        severity: 'high',
        reason: 'upstream has no patched release for this locked chain',
        source: 'https://github.com/advisories/GHSA-42h4-gpjh-8xhf',
        temporaryException: 'remove when upstream releases compatible patch',
        approvedPaths: ['.>@cao-mei-you-ren/postlight_parser>cheerio>domutils'],
        reviewBy: '2027-03-31',
        ...overrides,
    }
}

function exceptionEntry(overrides: Record<string, unknown> = {}): Record<string, unknown> {
    return {
        id: '43',
        source: 'code-scanning',
        severity: 'high',
        category: 'false-positive',
        target: 'js/bad-tag-filter',
        location: 'scripts/docs/check-doc-markers.mjs',
        reason: '原 dismiss 原因：false positive（该正则仅做只读文档 lint）',
        review: '有效至 2027-05-15；规则不再报告后移除',
        expiresAt: '2027-05-15',
        tracking: 'docs/design/governance/review.md',
        ...overrides,
    }
}

describe('evaluateMomeiDual', () => {
    let workDir: string
    beforeEach(() => {
        workDir = mkdtempSync(join(tmpdir(), 'dependfix-gate-legacy-momei-'))
    })
    afterEach(() => {
        rmSync(workDir, { recursive: true, force: true })
    })

    it('replays allowlist, dismissed false-positive, test-only observe and defer-only exceptions', () => {
        writeJson(workDir, '.github/security/dependency-risk-allowlist.json', {
            version: 1,
            entries: [
                allowlistEntry(),
                allowlistEntry({ advisoryId: 'GHSA-67qx-9g9r-35qr', packageName: 'domutils', reviewBy: '2027-01-10' }),
                allowlistEntry({ advisoryId: 'GHSA-low', packageName: 'deepmerge', severity: 'low' }),
            ],
        })
        writeJson(workDir, '.github/security/security-alert-exceptions.json', {
            version: 2,
            entries: [
                exceptionEntry(),
                exceptionEntry({ id: '99', source: 'dependabot', target: 'extract-zip', category: 'no-fix', location: undefined, reason: 'no fix', review: 'review when upstream patches', expiresAt: '2027-01-10', tracking: 'docs/review.md' }),
                exceptionEntry({ id: '100', source: 'dependabot', target: 'extract-zip', category: 'no-fix', location: undefined, reason: 'no fix', review: 'review when upstream patches', expiresAt: '2027-01-10', tracking: 'docs/review.md' }),
            ],
        })
        const openDomutils = alert({ alertNumber: 319, patchedVersionAvailable: true })
        const openDomutils2 = alert({ alertNumber: 320, advisoryId: 'GHSA-67qx-9g9r-35qr', id: 'GHSA-67qx-9g9r-35qr', patchedVersionAvailable: false })
        const dismissedCs = {
            ...alert({ alertNumber: 43 }),
            source: 'code-scanning' as const,
            state: 'dismissed' as const,
            id: 'js/bad-tag-filter',
            ruleId: 'js/bad-tag-filter',
            locationPath: 'scripts/docs/check-doc-markers.mjs',
            dismissedReason: 'false positive',
            advisoryId: undefined,
            packageName: undefined,
        }
        const observedTestCs = { ...dismissedCs, alertNumber: 42, locationPath: 'tests/modules/ui-library-guard-helpers.ts' }
        const deferred = alert({ alertNumber: 99, id: 'GHSA-deferred', advisoryId: 'GHSA-deferred', packageName: 'extract-zip', patchedVersionAvailable: false })
        const immediate = alert({ alertNumber: 100, id: 'GHSA-immediate', advisoryId: 'GHSA-immediate', packageName: 'extract-zip', patchedVersionAvailable: true })
        const target = [openDomutils, openDomutils2, dismissedCs, observedTestCs, deferred, immediate]
        const result = evaluateMomeiDual(workDir, target, '2026-12-29')
        expect(result.errors).toEqual([])
        expect(result.waiver.validEntries).toBe(6)
        expect(result.waiver.digest).toMatch(/^[a-f0-9]{64}$/)
        expect(result.matched.get(gateAlertKey(openDomutils))?.waiverId).toBe('momei-allowlist:GHSA-42h4-gpjh-8xhf:domutils')
        expect(result.matched.get(gateAlertKey(openDomutils2))?.waiverId).toBe('momei-allowlist:GHSA-67qx-9g9r-35qr:domutils')
        expect(result.matched.get(gateAlertKey(dismissedCs))?.waiverId).toBe('momei-exception:code-scanning:43')
        expect(result.matched.get(gateAlertKey(deferred))?.category).toBe('no-fix')
        expect(result.matched.has(gateAlertKey(immediate))).toBe(false)
        expect(result.observed.has(gateAlertKey(observedTestCs))).toBe(true)
        expect(result.reviewDueEntries).toBeGreaterThan(0)
        expect(result.unusedEntries).toBeGreaterThan(0)

        const policy = evaluateGatePolicy({
            profile: 'release',
            failOn: 'none',
            repository: 'CaoMeiYouRen/momei',
            generatedAt: '2026-12-29T00:00:00.000Z',
            toolVersion: '2.1.0',
            alerts: target,
            sources: [
                { name: 'dependabot', kind: 'ok', state: 'ok', detail: 'ok' },
                { name: 'code-scanning', kind: 'ok', state: 'ok', detail: 'ok' },
            ],
            waiver: result,
        })
        expect(policy.exitCode).toBe(1)
        expect(policy.report.decision).toBe('block')
        expect(policy.report.alerts.blocking.map((item) => item.alertNumber)).toEqual([100])
    })

    it('fails closed on invalid momei ledgers and validates allowlist fields', () => {
        writeJson(workDir, '.github/security/dependency-risk-allowlist.json', {
            version: 1,
            entries: [allowlistEntry({ approvedPaths: [] })],
        })
        writeJson(workDir, '.github/security/security-alert-exceptions.json', { version: 2, entries: [exceptionEntry()] })
        const invalid = evaluateMomeiDual(workDir, [alert()], '2026-12-29')
        expect(invalid.invalidFiles).toBe(1)
        expect(invalid.errors.join(' ')).toContain('approvedPaths')
        expect(invalid.matched.size).toBe(0)

        const second = mkdtempSync(join(tmpdir(), 'dependfix-gate-legacy-momei-missing-'))
        try {
            writeJson(second, '.github/security/dependency-risk-allowlist.json', { version: 1, entries: [allowlistEntry()] })
            const missing = evaluateMomeiDual(second, [alert()], '2026-12-29')
            expect(missing.invalidFiles).toBe(1)
            expect(missing.errors.join(' ')).toContain('security-alert-exceptions.json')
        } finally {
            rmSync(second, { recursive: true, force: true })
        }
    })
})
