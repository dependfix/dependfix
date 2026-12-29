import { describe, expect, it } from 'vitest'
import { resolveGateTokens } from './tokens'

describe('resolveGateTokens', () => {
    it('prefers DEPENDFIX_ALERTS_TOKEN then legacy dependabot token names', () => {
        expect(resolveGateTokens({
            DEPENDFIX_ALERTS_TOKEN: 'primary',
            GH_PAT: 'legacy-gh-pat',
            DEPENDFIX_GITHUB_TOKEN: 'legacy-dependfix',
            GITHUB_TOKEN: 'github',
        })).toMatchObject({
            dependabot: 'primary',
            dependabotSource: 'DEPENDFIX_ALERTS_TOKEN',
        })

        expect(resolveGateTokens({ GH_PAT: 'pat' })).toMatchObject({ dependabot: 'pat', dependabotSource: 'GH_PAT' })
        expect(resolveGateTokens({ DEPENDFIX_GITHUB_TOKEN: 'df' })).toMatchObject({ dependabot: 'df', dependabotSource: 'DEPENDFIX_GITHUB_TOKEN' })
        expect(resolveGateTokens({ GITHUB_TOKEN: 'gh' })).toMatchObject({ dependabot: 'gh', dependabotSource: 'GITHUB_TOKEN' })
    })

    it('ignores blank values and follows existing code scanning priority', () => {
        expect(resolveGateTokens({
            DEPENDFIX_ALERTS_TOKEN: '   ',
            ALERTS_TOKEN: 'alerts',
            CODE_SCANNING_TOKEN: 'cs',
            SECURITY_ALERTS_TOKEN: 'shared',
            GH_PAT: 'pat',
        })).toMatchObject({
            dependabot: 'alerts',
            dependabotSource: 'ALERTS_TOKEN',
            codeScanning: 'cs',
            codeScanningSource: 'CODE_SCANNING_TOKEN',
        })

        expect(resolveGateTokens({
            GITHUB_ACTIONS: 'true',
            GITHUB_TOKEN: 'actions-token',
            GH_PAT: 'pat',
        })).toMatchObject({
            codeScanning: 'actions-token',
            codeScanningSource: 'GITHUB_TOKEN',
        })
        expect(resolveGateTokens({ GH_TOKEN: 'gh-token' })).toMatchObject({
            codeScanning: 'gh-token',
            codeScanningSource: 'GH_TOKEN',
        })
    })

    it('returns empty strings when no token is set', () => {
        const result = resolveGateTokens({})
        expect(result).toEqual({ dependabot: '', codeScanning: '' })
    })
})
