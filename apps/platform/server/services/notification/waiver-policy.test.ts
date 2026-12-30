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

    it('keeps report/off notifications unchanged and reserves enforce exclusion', () => {
        expect(shouldExcludeWaivedFromNotifications('off')).toBe(false)
        expect(shouldExcludeWaivedFromNotifications('report')).toBe(false)
        expect(shouldExcludeWaivedFromNotifications(undefined)).toBe(false)
        expect(shouldExcludeWaivedFromNotifications('enforce')).toBe(true)
        expect(shouldExcludeWaivedForRunSummary(JSON.stringify({ waiverMode: 'report' }))).toBe(false)
        expect(shouldExcludeWaivedForRunSummary(JSON.stringify({ waiverMode: 'enforce' }))).toBe(true)
    })
})
