import { describe, expect, it } from 'vitest'
import {
    waiverBasisLabel,
    waiverDetailsText,
    waiverDispositionLabel,
    waiverDispositionTone,
    waiverObservedBasisText,
} from './waiver-view'

const t = (key: string): string => key

describe('waiver-view', () => {
    it('maps disposition tone and labels', () => {
        expect(waiverDispositionTone('waived')).toBe('success')
        expect(waiverDispositionTone('observed')).toBe('primary')
        expect(waiverDispositionTone('none')).toBe('neutral')
        expect(waiverDispositionLabel('waived', t)).toBe('common.disposition.waived')
        expect(waiverDispositionLabel('observed', t)).toBe('common.disposition.observed')
        expect(waiverDispositionLabel(undefined, t)).toBe('common.disposition.none')
    })

    it('maps observe basis labels and formats details', () => {
        expect(waiverBasisLabel('tests-prefix', t)).toBe('common.observeBasis.testsPrefix')
        expect(waiverBasisLabel('classification-test', t)).toBe('common.observeBasis.classificationTest')
        expect(waiverBasisLabel('unknown', t)).toBe('unknown')
        expect(waiverObservedBasisText({ observedBasis: ['tests-prefix', 'test-filename'] }, t))
            .toContain('common.observeBasis.testFilename')
        expect(waiverDetailsText({
            disposition: 'waived',
            waiverId: 'w-1',
            waiverCategory: 'mitigated',
            waiverExpiresAt: '2027-05-01',
            waiverReviewDue: true,
        }, t)).toContain('w-1')
        expect(waiverDetailsText({
            disposition: 'observed',
            observedBasis: ['tests-prefix'],
            observedReason: 'test-only observe',
        }, t)).toContain('test-only observe')
    })
})
