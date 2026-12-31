import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
    defaultPatrolConfig,
    loadPatrolConfig,
    resolvePatrolToken,
} from './config'

const tempDirs: string[] = []

function tempConfig(content: string): string {
    const dir = mkdtempSync(join(tmpdir(), 'patrol-config-'))
    tempDirs.push(dir)
    const path = join(dir, 'patrol.json')
    writeFileSync(path, content)
    return path
}

afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
        rmSync(dir, { recursive: true, force: true })
    }
})

describe('patrol config', () => {
    it('uses defaults when default config is absent and validates overrides', () => {
        expect(defaultPatrolConfig()).toMatchObject({
            maxAgeDays: 365,
            includeForks: false,
            includeDisabled: false,
            projects: {},
        })
        expect(defaultPatrolConfig().owners).toEqual([
            { login: 'CaoMeiYouRen', type: 'user' },
            { login: 'dependfix', type: 'org' },
        ])

        const configPath = tempConfig(JSON.stringify({
            owners: [{ login: 'CaoMeiYouRen', type: 'user' }],
            maxAgeDays: 180,
            includeForks: true,
            knownProjects: ['dependfix'],
            projects: { 'CaoMeiYouRen/demo-public': 'dependfix' },
            repos: ['CaoMeiYouRen/demo-public', 'caomeiyouren/DEMO-public'],
            dispatch: {
                gatewayUrl: 'http://127.0.0.1:4318',
                timeoutMs: 5000,
                includeNonBlocking: false,
            },
        }))
        expect(loadPatrolConfig(configPath)).toMatchObject({
            maxAgeDays: 180,
            includeForks: true,
            includeDisabled: false,
            knownProjects: ['dependfix'],
            projects: { 'CaoMeiYouRen/demo-public': 'dependfix' },
            repos: ['CaoMeiYouRen/demo-public'],
            dispatch: {
                gatewayUrl: 'http://127.0.0.1:4318',
                timeoutMs: 5000,
                includeNonBlocking: false,
            },
        })
        expect(() => loadPatrolConfig(join(configPath, '..', 'missing.json'), { required: true }))
            .toThrow('patrol config file not found')
    })

    it('rejects malformed config without echoing config contents', () => {
        const secretName = 'CaoMeiYouRen/do-not-echo-private-name'
        const bad = tempConfig(JSON.stringify({
            owners: [{ login: secretName, type: 'invalid-type' }],
        }))
        expect(() => loadPatrolConfig(bad)).toThrow('invalid patrol config schema')
        try {
            loadPatrolConfig(bad)
        } catch (error) {
            expect(String(error)).not.toContain(secretName)
        }
        expect(() => loadPatrolConfig(tempConfig('{not-json'))).toThrow('invalid patrol config JSON')
        expect(() => loadPatrolConfig(tempConfig(JSON.stringify({
            repos: ['not-a-full-name'],
        })))).toThrow('invalid patrol config schema')
        expect(() => loadPatrolConfig(tempConfig(JSON.stringify({
            repos: [],
        })))).toThrow('invalid patrol config schema')
        expect(() => loadPatrolConfig(tempConfig(JSON.stringify({
            dispatch: { gatewayUrl: 'not-a-url' },
        })))).toThrow('invalid patrol config schema')
        expect(() => loadPatrolConfig(tempConfig(JSON.stringify({
            dispatch: { gatewayUrl: 'https://example.com:4318' },
        })))).toThrow('invalid patrol config schema')
        expect(() => loadPatrolConfig(tempConfig(JSON.stringify({
            dispatch: { gatewayUrl: 'http://user:pass@127.0.0.1:4318' },
        })))).toThrow('invalid patrol config schema')
    })

    it('resolves one read-only token from existing env order then gh fallback', () => {
        expect(resolvePatrolToken({
            GH_PAT: 'gh-pat-token',
            GITHUB_TOKEN: 'github-token',
        }, { ghToken: () => 'gh-cli-token' })).toEqual({
            token: 'gh-pat-token',
            source: 'GH_PAT',
        })
        expect(resolvePatrolToken({ CODE_SCANNING_TOKEN: 'cs-token' }, { ghToken: () => null })).toEqual({
            token: 'cs-token',
            source: 'CODE_SCANNING_TOKEN',
        })
        expect(resolvePatrolToken({}, { ghToken: () => 'gh-cli-token' })).toEqual({
            token: 'gh-cli-token',
            source: 'gh-auth-token',
        })
        expect(resolvePatrolToken({ GH_PAT: '   ' }, { ghToken: () => null })).toEqual({
            token: '',
            source: 'none',
        })
    })
})
