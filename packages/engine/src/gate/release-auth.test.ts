import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { validateReleaseAuthorizationMetadata } from './release-auth'

const BASE = {
    authorizedBy: 'maintainer',
    authorizedAt: '2026-12-29',
    authorizationRef: 'docs/design/governance/example.md',
    auditRecord: 'docs/design/governance/audit.md',
}

const TODAY = new Date('2026-12-29T00:00:00.000Z')

describe('validateReleaseAuthorizationMetadata', () => {
    it('accepts complete approval and audit metadata', () => {
        const result = validateReleaseAuthorizationMetadata(BASE, { today: TODAY })
        expect(result.reasons).toEqual([])
        expect(result.authorization).toEqual(BASE)
    })

    it('verifies local authorization and audit doc references exist in workDir', () => {
        const workDir = mkdtempSync(join(tmpdir(), 'dependfix-release-auth-'))
        try {
            mkdirSync(join(workDir, 'docs', 'design', 'governance'), { recursive: true })
            expect(validateReleaseAuthorizationMetadata(BASE, { today: TODAY, workDir }).reasons.join(' ')).toContain('file not found')
            writeFileSync(join(workDir, 'docs', 'design', 'governance', 'example.md'), '# approval\n')
            writeFileSync(join(workDir, 'docs', 'design', 'governance', 'audit.md'), '# audit\n')
            expect(validateReleaseAuthorizationMetadata(BASE, { today: TODAY, workDir }).authorization).toEqual(BASE)
            expect(validateReleaseAuthorizationMetadata({ ...BASE, authorizationRef: 'docs/design/governance/example.md#approval' }, { today: TODAY, workDir }).authorization?.authorizationRef).toBe('docs/design/governance/example.md#approval')
            expect(validateReleaseAuthorizationMetadata(BASE, { today: TODAY, workDir: '' }).reasons.join(' ')).toContain('workDir')
        } finally {
            rmSync(workDir, { recursive: true, force: true })
        }
    })

    it.each([
        ['missing object', undefined, /must be an object/],
        ['missing authorizedBy', { ...BASE, authorizedBy: undefined }, /missing authorizedBy|invalid authorizedBy/],
        ['missing authorizationRef', { ...BASE, authorizationRef: undefined }, /missing authorizationRef/],
        ['missing auditRecord', { ...BASE, auditRecord: undefined }, /missing auditRecord/],
        ['invalid date', { ...BASE, authorizedAt: '2026-02-30' }, /invalid authorizedAt/],
        ['future date', { ...BASE, authorizedAt: '2026-12-30' }, /not be in the future/],
        ['placeholder authorizationRef', { ...BASE, authorizationRef: 'docs/TBD.md' }, /placeholder/],
        ['placeholder auditRecord', { ...BASE, auditRecord: 'docs/TBD.md' }, /placeholder/],
        ['unknown field', { ...BASE, note: 'extra' }, /unknown field/],
        ['secret in authorizedBy', { ...BASE, authorizedBy: 'ghp_abcdefghijklmnopqrstuvwxyz0123456789' }, /secret-like/],
        ['placeholder authorizedBy', { ...BASE, authorizedBy: 'TBD' }, /placeholder/],
    ])('rejects %s', (_name, input, pattern) => {
        const result = validateReleaseAuthorizationMetadata(input, { today: TODAY })
        expect(result.authorization).toBeUndefined()
        expect(result.reasons.join(' ')).toMatch(pattern)
    })
})
