import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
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
    ticket: 'https://github.com/dependfix/dependfix/blob/master/docs/design/governance/example.md',
    approvedBy: 'CaoMeiYouRen',
    approvedAt: '2026-12-01',
    reviewBy: '2027-01-20',
    expiresAt: '2027-05-01',
}


function writeWaiverFile(workDir: string, content: unknown): void {
    mkdirSync(join(workDir, '.github'), { recursive: true })
    writeFileSync(
        join(workDir, '.github', 'dependfix-waivers.json'),
        typeof content === 'string' || Buffer.isBuffer(content) ? content : JSON.stringify(content, null, 2),
    )
}

function wrap(entries: unknown[]): unknown {
    return { schemaVersion: 1, waivers: entries }
}

describe('dependfix waivers v0.1 (read-only report)', () => {
    let workDir: string
    beforeEach(() => {
        workDir = mkdtempSync(join(tmpdir(), 'dependfix-waivers-'))
    })
    afterEach(() => {
        rmSync(workDir, { recursive: true, force: true })
    })
    it('reads a valid file, returns digest and ignores unknown root keys with warning', () => {
        writeWaiverFile(workDir, { schemaVersion: 1, waivers: [VALID_WAIVER], extra: true })
        const { record, entries } = readWaiverFile(workDir, 'owner/repo')
        expect(record.status).toBe('valid')
        expect(record.digest).toMatch(/^[a-f0-9]{64}$/)
        expect(entries).toHaveLength(1)
        expect(entries[0]?.id).toBe(VALID_WAIVER.id)
        expect(record.warnings?.[0]).toContain('unknown top-level keys')
    })
    it('treats missing file as no waivers', () => {
        const { record, entries } = readWaiverFile(workDir, 'owner/repo')
        expect(record.status).toBe('missing')
        expect(record.digest).toBeUndefined()
        expect(entries).toEqual([])
    })
    it.each([
        ['invalid JSON', '{"schemaVersion":1,'],
        ['duplicate JSON keys', '{"schemaVersion":1,"waivers":[],"schemaVersion":1}'],
        ['BOM', '\uFEFF{"schemaVersion":1,"waivers":[]}'],
        ['wrong schemaVersion', JSON.stringify({ schemaVersion: 3, waivers: [] })],
        ['waivers not array', JSON.stringify({ schemaVersion: 1, waivers: {} })],
        ['root prototype key', '{"__proto__":{"x":1},"schemaVersion":1,"waivers":[]}'],
    ])('invalidates whole file on %s', (_name, content) => {
        writeWaiverFile(workDir, content)
        const { record, entries } = readWaiverFile(workDir, 'owner/repo')
        expect(record.status).toBe('invalid')
        expect(entries).toEqual([])
        expect(record.warnings?.length).toBeGreaterThan(0)
    })
    it('accepts schemaVersion 2 mixed Dependabot / Code Scanning entries and records schemaVersion', () => {
        const csEntry = {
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
        writeWaiverFile(workDir, { schemaVersion: 2, waivers: [{ ...VALID_WAIVER, source: 'dependabot' }, csEntry] })
        const { record, entries } = readWaiverFile(workDir, 'owner/repo')
        expect(record.status).toBe('valid')
        expect(record.schemaVersion).toBe(2)
        expect(record.validEntries).toBe(2)
        expect(entries.map((entry) => entry.source).sort()).toEqual(['code-scanning', 'dependabot'])
    })
    it('rejects symlinked waiver file and symlinked .github directory', () => {
        const outside = join(workDir, 'outside.json')
        writeFileSync(outside, JSON.stringify(wrap([VALID_WAIVER])))
        mkdirSync(join(workDir, '.github'))
        symlinkSync(outside, join(workDir, '.github', 'dependfix-waivers.json'))
        expect(readWaiverFile(workDir).record.status).toBe('invalid')

        const second = mkdtempSync(join(tmpdir(), 'dependfix-waivers-link-'))
        try {
            symlinkSync(join(workDir, '.github'), join(second, '.github'))
            expect(readWaiverFile(second).record.status).toBe('invalid')
        } finally {
            rmSync(second, { recursive: true, force: true })
        }
    })
    it('rejects too many waivers (>200)', () => {
        writeWaiverFile(workDir, wrap(Array.from({ length: 201 }, (_, i) => ({ ...VALID_WAIVER, id: `id-${i}` }))))
        const { record } = readWaiverFile(workDir)
        expect(record.status).toBe('invalid')
        expect(record.warnings?.join(' ')).toContain('200')
    })
    it('fails closed on invalid UTF-8, over-size file, escaped duplicate keys and deep JSON nesting', () => {
        writeWaiverFile(workDir, Buffer.from([0x7B, 0xFF, 0x7D]))
        expect(readWaiverFile(workDir).record.status).toBe('invalid')

        const overSize = join(workDir, '.github', 'dependfix-waivers.json')
        writeFileSync(overSize, 'x'.repeat(256 * 1024 + 1))
        expect(readWaiverFile(workDir).record.status).toBe('invalid')
        expect(readWaiverFile(workDir).record.digest).toBeUndefined()

        writeFileSync(overSize, '{"schemaVersion":1,"wa\\u0069vers":[],"waivers":[]}')
        expect(readWaiverFile(workDir).record.status).toBe('invalid')

        writeFileSync(overSize, '['.repeat(60000) + ']'.repeat(60000))
        expect(() => readWaiverFile(workDir)).not.toThrow()
        expect(readWaiverFile(workDir).record.status).toBe('invalid')
    })

})
