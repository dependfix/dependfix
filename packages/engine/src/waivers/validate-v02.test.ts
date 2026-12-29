import { describe, expect, it } from 'vitest'
import { validateRepoV1V2Entries, validateRepoV1V2Entry } from './validate-v02'

const BASE = {
    source: 'code-scanning',
    id: 'codeql-rule-example',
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

const BASE_DEPENDABOT = {
    source: 'dependabot',
    id: 'domutils-mitigated-2026-12',
    ecosystem: 'npm',
    package: 'domutils',
    advisory: { ghsa: 'GHSA-42h4-gpjh-8xhf' },
    scope: 'runtime',
    category: 'mitigated',
    reason: 'vulnerable path is not reachable; trusted templates only',
    compensatingControls: ['only trusted templates are parsed'],
    owner: 'security-team',
    ticket: 'docs/design/governance/example.md',
    approvedBy: 'maintainer',
    approvedAt: '2026-12-29',
    reviewBy: '2027-02-01',
    expiresAt: '2027-05-31',
}

describe('validateRepoV1V2Entry', () => {
    it('accepts Code Scanning entries including caomei-auth #20 / momei #43 shapes', () => {
        expect(validateRepoV1V2Entry(BASE, 0).entry).toMatchObject({
            source: 'code-scanning',
            ruleId: 'js/insufficient-password-hash',
            location: 'server/utils/oauth-client-view.ts',
            alertNumber: 20,
            category: 'false-positive',
        })
        const momei = {
            ...BASE,
            id: 'momei-43-false-positive',
            ruleId: 'js/bad-tag-filter',
            location: 'scripts/docs/check-doc-markers.mjs',
            alertNumber: 43,
            reason: 'read-only documentation lint regex, not a filter or output sink; HTML5 comment close handled',
            ticket: 'docs/design/governance/2026-11-03-release-security-gate-dismissed-fail-closed.md',
            approvedAt: '2026-12-29',
            reviewBy: '2027-05-15',
            expiresAt: '2027-05-15',
        }
        expect(validateRepoV1V2Entry(momei, 0).entry).toMatchObject({
            source: 'code-scanning',
            ruleId: 'js/bad-tag-filter',
            location: 'scripts/docs/check-doc-markers.mjs',
        })
        expect(validateRepoV1V2Entry({ ...BASE, alertNumber: undefined }, 0).reasons).toEqual([])
    })

    it('accepts Dependabot v0.2 entries with source and rejects missing/other source', () => {
        expect(validateRepoV1V2Entry(BASE_DEPENDABOT, 0).entry).toMatchObject({ source: 'dependabot', package: 'domutils' })
        expect(validateRepoV1V2Entry(BASE_DEPENDABOT, 0).entry).toMatchObject({ source: 'dependabot' })
        expect(validateRepoV1V2Entry({ ...BASE_DEPENDABOT, source: undefined }, 0).reasons).toContain('source must be dependabot or code-scanning')
        expect(validateRepoV1V2Entry({ ...BASE_DEPENDABOT, source: 'pnpm-audit' }, 0).reasons[0]).toContain('source must be dependabot or code-scanning')
        expect(validateRepoV1V2Entry({ ...BASE_DEPENDABOT, ruleId: 'js/x' }, 0).reasons).toContain('unknown field')
    })

    it.each([
        ['unknown field', { ...BASE, extra: true }, 'unknown field'],
        ['missing ruleId', { ...BASE, ruleId: undefined }, 'missing ruleId'],
        ['missing location', { ...BASE, location: undefined }, 'missing location'],
        ['location traversal', { ...BASE, location: 'src/../secret.ts' }, 'invalid location'],
        ['location absolute', { ...BASE, location: '/etc/passwd' }, 'invalid location'],
        ['location wildcard', { ...BASE, location: 'src/*.ts' }, 'invalid string field'],
        ['ruleId wildcard', { ...BASE, ruleId: 'js/*' }, 'invalid string field'],
        ['forbidden dependabot field', { ...BASE, package: 'domutils' }, 'unknown field'],
        ['invalid category', { ...BASE, category: 'maybe' }, 'invalid category'],
        ['mitigated requires controls', { ...BASE, category: 'mitigated' }, 'mitigated/hard-fix waiver requires compensatingControls'],
        ['hard-fix requires controls', { ...BASE, category: 'hard-fix' }, 'mitigated/hard-fix waiver requires compensatingControls'],
        ['alertNumber non-integer', { ...BASE, alertNumber: 1.5 }, 'alertNumber must be a positive integer'],
        ['alertNumber zero', { ...BASE, alertNumber: 0 }, 'alertNumber must be a positive integer'],
        ['bad date', { ...BASE, expiresAt: '2027-02-30' }, 'invalid or non-calendar date'],
        ['over 180 days', { ...BASE, approvedAt: '2026-01-01', reviewBy: '2027-05-31', expiresAt: '2027-05-31' }, 'expiresAt exceeds 180 days'],
        ['missing ticket', { ...BASE, ticket: undefined }, 'missing ticket'],
        ['placeholder ticket', { ...BASE, ticket: 'docs/TBD.md' }, 'invalid or placeholder ticket'],
        ['secret in reason', { ...BASE, reason: 'ghp_abcdefghijklmnopqrstuvwxyz0123456789 is not allowed here' }, 'secret-like text detected'],
        ['reason too short', { ...BASE, reason: 'short' }, 'invalid reason'],
        ['reason too long', { ...BASE, reason: 'x'.repeat(501) }, 'invalid reason'],
        ['prototype key', JSON.parse(`{"source":"code-scanning","id":"x","__proto__":{"polluted":true}}`), 'forbidden prototype key'],
        ['alertNumber string', { ...BASE, alertNumber: '20' }, 'alertNumber must be a positive integer'],
        ['forbidden dependabot advisory field', { ...BASE, advisory: { ghsa: 'GHSA-42h4-gpjh-8xhf' } }, 'unknown field'],
        ['root risk key value', { ...BASE, id: 'constructor' }, 'id forbidden value'],
    ])('rejects %s', (_name, raw, expected) => {
        const result = validateRepoV1V2Entry(raw, 0)
        expect(result.entry).toBeUndefined()
        expect(result.reasons.join(' ')).toContain(expected)
    })

    it('rejects duplicate ids across mixed sources and allows same rule at different locations', () => {
        const second = { ...BASE, id: 'second', location: 'src/other.ts' }
        const duplicate = validateRepoV1V2Entries([BASE, second])
        expect(duplicate.entries).toHaveLength(2)
        expect(duplicate.invalidDetails).toEqual([])

        const dup = validateRepoV1V2Entries([BASE, { ...second, id: BASE.id }])
        expect(dup.entries).toHaveLength(0)
        expect(dup.invalidDetails.every((item) => item.reasons.includes('duplicate id'))).toBe(true)

        const mixed = validateRepoV1V2Entries([BASE, BASE_DEPENDABOT])
        expect(mixed.entries.map((entry) => entry.source).sort()).toEqual(['code-scanning', 'dependabot'])
    })
})
