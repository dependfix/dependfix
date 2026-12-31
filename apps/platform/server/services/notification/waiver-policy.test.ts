import { describe, expect, it } from 'vitest'
import {
    parseRunWaiverMode,
    shouldExcludeWaivedForRunSummary,
    shouldExcludeWaivedFromNotifications,
} from './waiver-policy'

describe('notification waiver policy', () => {
    it('parses waiverMode from run summary and ignores old/invalid values', () => {
        expect(parseRunWaiverMode(JSON.stringify({ waiverMode: 'report' }))).toBe('report')
        expect(parseRunWaiverMode(JSON.stringify({ waiverMode: 'enforce' }))).toBe('enforce')
        expect(parseRunWaiverMode(JSON.stringify({ waiverMode: 'off' }))).toBe('off')
        expect(parseRunWaiverMode(JSON.stringify({ waiverMode: 'bogus' }))).toBeUndefined()
        expect(parseRunWaiverMode('{"waiverMode":"report"')).toBeUndefined()
        expect(parseRunWaiverMode(null)).toBeUndefined()
    })

    it('suppresses waived rows in explicit report/enforce modes and fail-closes off/unknown', () => {
        expect(shouldExcludeWaivedFromNotifications('off')).toBe(false)
        expect(shouldExcludeWaivedFromNotifications('report')).toBe(true)
        expect(shouldExcludeWaivedFromNotifications(undefined)).toBe(false)
        expect(shouldExcludeWaivedFromNotifications('bogus')).toBe(false)
        expect(shouldExcludeWaivedFromNotifications('enforce')).toBe(true)
        expect(shouldExcludeWaivedForRunSummary(JSON.stringify({ waiverMode: 'report' }))).toBe(true)
        expect(shouldExcludeWaivedForRunSummary(JSON.stringify({ waiverMode: 'enforce' }))).toBe(true)
        expect(shouldExcludeWaivedForRunSummary(JSON.stringify({ waiverMode: 'off' }))).toBe(false)
        expect(shouldExcludeWaivedForRunSummary(null)).toBe(false)
    })
})
