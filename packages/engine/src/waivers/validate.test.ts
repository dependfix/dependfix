import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readWaiverFile } from './index'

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
    ticket: 'https://github.com/CaoMeiYouRen/dependfix/blob/master/docs/design/governance/example.md',
    approvedBy: 'CaoMeiYouRen',
    approvedAt: '2026-12-01',
    reviewBy: '2027-01-20',
    expiresAt: '2027-05-01',
}

function writeWaiverFile(workDir: string, content: unknown): void {
    mkdirSync(join(workDir, '.github'), { recursive: true })
    writeFileSync(join(workDir, '.github', 'dependfix-waivers.json'), JSON.stringify(content, null, 2))
}

function wrap(entries: unknown[]): unknown {
    return { schemaVersion: 1, waivers: entries }
}

describe('validateWaiverEntry via readWaiverFile', () => {
    let workDir: string
    beforeEach(() => {
        workDir = mkdtempSync(join(tmpdir(), 'dependfix-waivers-validate-'))
    })
    afterEach(() => {
        rmSync(workDir, { recursive: true, force: true })
    })

    it.each([
        ['missing id', { ...VALID_WAIVER, id: undefined }],
        ['unknown field', { ...VALID_WAIVER, severity: 'high' }],
        ['wildcard package', { ...VALID_WAIVER, package: '@scope/*' }],
        ['package traversal', { ...VALID_WAIVER, manifestPath: '../package.json' }],
        ['bad scope', { ...VALID_WAIVER, scope: 'optional' }],
        ['runtime missing controls', { ...VALID_WAIVER, compensatingControls: undefined }],
        ['placeholder ticket', { ...VALID_WAIVER, ticket: 'https://example.com/TBD' }],
        ['relative ticket traversal', { ...VALID_WAIVER, ticket: 'docs/../secret.md' }],
        ['non-calendar date', { ...VALID_WAIVER, approvedAt: '2026-02-31' }],
        ['expiresAt before approvedAt', { ...VALID_WAIVER, expiresAt: '2026-11-01' }],
        ['reviewBy after expiresAt', { ...VALID_WAIVER, reviewBy: '2027-06-01' }],
        ['over 180 days', { ...VALID_WAIVER, expiresAt: '2027-07-01' }],
        ['reason over 500 chars', { ...VALID_WAIVER, reason: 'a'.repeat(501) }],
        ['reason html tags', { ...VALID_WAIVER, reason: '<script>alert(1)</script>' }],
        ['secret in reason', { ...VALID_WAIVER, reason: 'token: ghp_abcdefghijklmnopqrstuvwxyz0123' }],
        ['bad advisory', { ...VALID_WAIVER, advisory: { ghsa: 'GHSA-bad' } }],
        ['non-exact installedVersion', { ...VALID_WAIVER, installedVersion: '1.2.x' }],
        ['dist-tag installedVersion', { ...VALID_WAIVER, installedVersion: 'latest' }],
        ['no advisory', { ...VALID_WAIVER, advisory: {} }],
    ])('marks invalid entry for %s', (_name, entry) => {
        writeWaiverFile(workDir, wrap([entry]))
        const { record, entries } = readWaiverFile(workDir, 'owner/repo')
        expect(record.status).toBe('valid')
        expect(record.invalidEntries).toBe(1)
        expect(entries).toEqual([])
    })

    it('invalidates all duplicate id entries', () => {
        writeWaiverFile(workDir, wrap([VALID_WAIVER, { ...VALID_WAIVER, package: 'other' }]))
        const { record, entries } = readWaiverFile(workDir)
        expect(record.invalidEntries).toBe(2)
        expect(entries).toEqual([])
        expect(record.invalidEntryDetails?.flatMap((item) => item.reasons)).toContain('duplicate id')
    })

})
