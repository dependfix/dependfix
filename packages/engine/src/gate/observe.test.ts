import { describe, expect, it } from 'vitest'
import { evaluateTestOnlyObserve, isTestOnlyCodeScanningLocation } from './observe'
import type { GateAlert, GateObserveBasis } from './types'

function cs(overrides: Partial<GateAlert> = {}): GateAlert {
    return {
        source: 'code-scanning',
        alertNumber: 1,
        state: 'open',
        severity: 'high',
        id: 'js/example',
        ruleId: 'js/example',
        locationPath: 'src/example.ts',
        ...overrides,
    }
}

const OBSERVE_CASES: Array<[string, Partial<GateAlert>, GateObserveBasis[]]> = [
    ['tests/ prefix', { locationPath: 'tests/modules/a.ts' }, ['tests-prefix']],
    ['case-insensitive TESTS/ prefix', { locationPath: '  TESTS/modules/a.ts ' }, ['tests-prefix']],
    ['.test. filename', { locationPath: 'src/utils/a.test.ts' }, ['test-filename']],
    ['.spec. filename', { locationPath: 'src/utils/a.spec.mts' }, ['spec-filename']],
    ['classification test', { locationPath: 'src/utils/a.ts', classifications: ['test'] }, ['classification-test']],
    ['classification TESTS', { locationPath: 'src/utils/a.ts', classifications: ['TESTS'] }, ['classification-test']],
    ['multiple bases', { locationPath: 'tests/utils/a.test.ts', classifications: ['test'] }, ['tests-prefix', 'test-filename', 'classification-test']],
    ['missing path with classification', { locationPath: undefined, classifications: ['test'] }, ['classification-test']],
    ['dismissed high', { state: 'dismissed', locationPath: 'tests/a.ts' }, ['tests-prefix']],
    ['open medium', { severity: 'medium', locationPath: 'tests/a.ts' }, ['tests-prefix']],
    ['dismissed low', { severity: 'low', state: 'dismissed', locationPath: 'src/a.spec.ts' }, ['spec-filename']],
]

const NON_OBSERVE_CASES: Array<[string, Partial<GateAlert>]> = [
    ['critical open test path', { severity: 'critical', locationPath: 'tests/a.test.ts', classifications: ['test'] }],
    ['critical dismissed test path', { severity: 'critical', state: 'dismissed', locationPath: 'src/a.spec.ts' }],
    ['unknown severity test path', { severity: 'unknown', locationPath: 'tests/a.test.ts', classifications: ['test'] }],
    ['non-test high', { locationPath: 'src/example.ts' }],
    ['non-test with test-like substring not matching infix', { locationPath: 'src/test/example.ts' }],
    ['missing path and classification', { locationPath: undefined }],
    ['Dependabot source', { source: 'dependabot', locationPath: 'tests/a.test.ts', classifications: ['test'] }],
]

describe('evaluateTestOnlyObserve', () => {
    it.each(OBSERVE_CASES)('observes %s', (_label, overrides, expectedBasis) => {
        const match = evaluateTestOnlyObserve(cs(overrides))
        expect(match?.basis).toEqual(expectedBasis)
        expect(match?.reason).toContain('test-only observe')
        expect(match?.reason).toContain('非豁免')
    })

    it.each(NON_OBSERVE_CASES)('does not observe %s (fail-closed)', (_label, overrides) => {
        expect(evaluateTestOnlyObserve(cs(overrides))).toBeNull()
    })

    it('checks location path helper for migration skip detection', () => {
        expect(isTestOnlyCodeScanningLocation('tests/a.ts')).toBe(true)
        expect(isTestOnlyCodeScanningLocation('src/a.test.ts')).toBe(true)
        expect(isTestOnlyCodeScanningLocation('src/a.spec.ts')).toBe(true)
        expect(isTestOnlyCodeScanningLocation('src/test/a.ts')).toBe(false)
        expect(isTestOnlyCodeScanningLocation(undefined)).toBe(false)
    })
})
