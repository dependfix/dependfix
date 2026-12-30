import { describe, expect, it } from 'vitest'
import { resolvePlatformWaiverConfig } from './platform-waiver-config'

describe('resolvePlatformWaiverConfig', () => {
    it('defaults to off and Code Scanning disabled', () => {
        expect(resolvePlatformWaiverConfig({})).toEqual({ waiverMode: 'off', codeScanningEnabled: false })
    })

    it('accepts explicit report and Code Scanning opt-in env', () => {
        expect(resolvePlatformWaiverConfig({
            DEPENDFIX_PLATFORM_WAIVER_MODE: 'report',
            DEPENDFIX_PLATFORM_CODE_SCANNING: 'true',
        })).toEqual({ waiverMode: 'report', codeScanningEnabled: true })
    })

    it('supports engine-style env aliases and case/whitespace normalization', () => {
        expect(resolvePlatformWaiverConfig({
            DEPENDFIX_WAIVER_MODE: ' REPORT ',
            DEPENDFIX_CODE_SCANNING: '1',
        })).toEqual({ waiverMode: 'report', codeScanningEnabled: true })
    })

    it('fail-closes enforce and unknown waiver mode to off with diagnostic marker', () => {
        expect(resolvePlatformWaiverConfig({ DEPENDFIX_PLATFORM_WAIVER_MODE: 'enforce' })).toEqual({
            waiverMode: 'off',
            codeScanningEnabled: false,
            invalidWaiverMode: 'enforce',
        })
        expect(resolvePlatformWaiverConfig({ DEPENDFIX_WAIVER_MODE: 'typo' })).toMatchObject({
            waiverMode: 'off',
            invalidWaiverMode: 'typo',
        })
    })

    it('platform-specific variables win over engine aliases', () => {
        expect(resolvePlatformWaiverConfig({
            DEPENDFIX_PLATFORM_WAIVER_MODE: 'off',
            DEPENDFIX_WAIVER_MODE: 'report',
            DEPENDFIX_PLATFORM_CODE_SCANNING: 'false',
            DEPENDFIX_CODE_SCANNING: 'true',
        })).toEqual({ waiverMode: 'off', codeScanningEnabled: false })
    })
})
