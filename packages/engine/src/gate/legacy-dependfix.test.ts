import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { evaluateDependfixRelease } from './legacy-dependfix'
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

function writeLedger(workDir: string, value: unknown): void {
    mkdirSync(join(workDir, '.github'), { recursive: true })
    writeFileSync(join(workDir, '.github', 'release-security-exemptions.json'), JSON.stringify(value))
}

function ledgerEntry(overrides: Record<string, unknown> = {}): Record<string, unknown> {
    return {
        source: 'dependabot',
        id: 'GHSA-42h4-gpjh-8xhf',
        severity: 'high',
        category: 'no-fix',
        target: 'domutils',
        path: 'apps/x > domutils',
        reason: 'no patched release available',
        review: 'remove after upstream patch',
        tracking: 'docs/plan/backlog.md',
        approvedBy: 'maintainer',
        ...overrides,
    }
}

describe('evaluateDependfixRelease', () => {
    let workDir: string
    beforeEach(() => {
        workDir = mkdtempSync(join(tmpdir(), 'dependfix-gate-legacy-df-'))
    })
    afterEach(() => {
        rmSync(workDir, { recursive: true, force: true })
    })

    it('replays exemptions with state/category binding and Code Scanning location', () => {
        writeLedger(workDir, {
            exemptions: [
                ledgerEntry(),
                ledgerEntry({ id: 'js/bad-tag-filter', source: 'code-scanning', category: 'false-positive', location: 'a.mjs', target: 'js/bad-tag-filter', review: 'remove after rule changes' }),
            ],
        })
        const openHigh = alert()
        const dismissedHigh = alert({ alertNumber: 2, id: 'GHSA-other', advisoryId: 'GHSA-other', state: 'dismissed' })
        const dismissedCs = alert({
            alertNumber: 43,
            source: 'code-scanning',
            state: 'dismissed',
            id: 'js/bad-tag-filter',
            ruleId: 'js/bad-tag-filter',
            locationPath: 'a.mjs',
            advisoryId: undefined,
            packageName: undefined,
        })
        const wrongLocation = { ...dismissedCs, alertNumber: 44, locationPath: 'other.mjs' }
        const result = evaluateDependfixRelease(workDir, [openHigh, dismissedHigh, dismissedCs, wrongLocation])
        expect(result.errors).toEqual([])
        expect(result.waiver.validEntries).toBe(2)
        expect(result.waiver.digest).toMatch(/^[a-f0-9]{64}$/)
        expect(result.matched.get(gateAlertKey(openHigh))).toMatchObject({ waiverId: 'GHSA-42h4-gpjh-8xhf', category: 'no-fix' })
        expect(result.matched.get(gateAlertKey(dismissedCs))).toMatchObject({ waiverId: 'js/bad-tag-filter', category: 'false-positive' })
        expect(result.matched.has(gateAlertKey(dismissedHigh))).toBe(false)
        expect(result.matched.has(gateAlertKey(wrongLocation))).toBe(false)
    })

    it('matches old gate strictness for padded source/category/location and state-category binding', () => {
        writeLedger(workDir, {
            exemptions: [
                ledgerEntry({ source: ' dependabot ' }),
            ],
        })
        const paddedSource = evaluateDependfixRelease(workDir, [alert()])
        expect(paddedSource.invalidFiles).toBe(1)
        expect(paddedSource.matched.size).toBe(0)

        writeLedger(workDir, {
            exemptions: [
                ledgerEntry({ category: ' no-fix ' }),
            ],
        })
        const paddedCategory = evaluateDependfixRelease(workDir, [alert()])
        expect(paddedCategory.invalidFiles).toBe(1)

        writeLedger(workDir, {
            exemptions: [
                ledgerEntry({ source: 'code-scanning', id: 'js/x', category: 'false-positive', target: 'js/x', location: ' a.mjs ' }),
            ],
        })
        const csPadded = alert({ alertNumber: 5, source: 'code-scanning', state: 'dismissed', id: 'js/x', ruleId: 'js/x', locationPath: 'a.mjs', advisoryId: undefined, packageName: undefined })
        const csResult = evaluateDependfixRelease(workDir, [csPadded])
        expect(csResult.errors).toEqual([])
        expect(csResult.matched.size).toBe(0)

        writeLedger(workDir, {
            exemptions: [
                ledgerEntry({ category: 'false-positive', id: 'GHSA-open-fp', advisoryId: 'GHSA-open-fp' }),
                ledgerEntry({ category: 'no-fix', id: 'GHSA-dismissed-nofix', advisoryId: 'GHSA-dismissed-nofix' }),
            ],
        })
        const openFp = alert({ alertNumber: 6, id: 'GHSA-open-fp', advisoryId: 'GHSA-open-fp', state: 'open' })
        const dismissedNoFix = alert({ alertNumber: 7, id: 'GHSA-dismissed-nofix', advisoryId: 'GHSA-dismissed-nofix', state: 'dismissed' })
        const binding = evaluateDependfixRelease(workDir, [openFp, dismissedNoFix])
        expect(binding.matched.size).toBe(0)
    })

    it('rejects malformed JSON variants (BOM, duplicate keys)', () => {
        mkdirSync(join(workDir, '.github'), { recursive: true })
        writeFileSync(join(workDir, '.github', 'release-security-exemptions.json'), '\uFEFF{"exemptions":[]}')
        expect(evaluateDependfixRelease(workDir, [alert()]).invalidFiles).toBe(1)
        writeFileSync(join(workDir, '.github', 'release-security-exemptions.json'), '{"exemptions":[],"exemptions":[]}')
        expect(evaluateDependfixRelease(workDir, [alert()]).invalidFiles).toBe(1)
    })

    it('fails closed on missing/invalid/duplicate ledger and symlinked file', () => {
        const missing = evaluateDependfixRelease(workDir, [alert()])
        expect(missing.invalidFiles).toBe(1)
        expect(missing.errors.join(' ')).toContain('missing')

        writeLedger(workDir, { exemptions: [ledgerEntry()] })
        const linked = mkdtempSync(join(tmpdir(), 'dependfix-gate-legacy-df-link-'))
        try {
            mkdirSync(join(linked, '.github'))
            symlinkSync(join(workDir, '.github', 'release-security-exemptions.json'), join(linked, '.github', 'release-security-exemptions.json'))
            const result = evaluateDependfixRelease(linked, [alert()])
            expect(result.invalidFiles).toBe(1)
            expect(result.matched.size).toBe(0)
        } finally {
            rmSync(linked, { recursive: true, force: true })
        }

        writeLedger(workDir, {
            exemptions: [
                ledgerEntry({ severity: 'critical' }),
                ledgerEntry(),
                ledgerEntry(),
            ],
        })
        const invalid = evaluateDependfixRelease(workDir, [alert()])
        expect(invalid.invalidFiles).toBe(1)
        expect(invalid.errors.join(' ')).toContain('critical')
        expect(invalid.errors.join(' ')).toContain('duplicates')
        expect(invalid.matched.size).toBe(0)
    })
})
