import { describe, expect, it } from 'vitest'
import type { GateAlert } from '../gate/types'
import {
    alertFingerprint,
    alertIdempotencyKey,
    evaluateAlertPolicy,
    evaluateSourceFailurePolicy,
    patrolConfigDigest,
    sourceFailureIdempotencyKey,
} from './policy'
import type { PatrolConfig } from './types'

function alert(overrides: Partial<GateAlert> = {}): GateAlert {
    return {
        source: 'dependabot',
        alertNumber: 1,
        state: 'open',
        severity: 'high',
        id: 'GHSA-test',
        packageName: 'demo-pkg',
        patchedVersionAvailable: true,
        ...overrides,
    }
}

const config: PatrolConfig = {
    owners: [{ login: 'CaoMeiYouRen', type: 'user' }],
    maxAgeDays: 365,
    includeForks: false,
    includeDisabled: false,
    knownProjects: ['dependfix', 'momei'],
    projects: {},
}

describe('patrol policy', () => {
    it('requires immediate repair for open critical alerts and forbids waivers', () => {
        const decision = evaluateAlertPolicy(alert({ severity: 'critical', patchedVersionAvailable: true }))
        expect(decision).toMatchObject({
            disposition: 'fix-immediate',
            blocking: true,
            urgent: true,
            importance: 10,
            priority: 0,
            maxAttempts: 2,
            waiverAllowed: false,
            waiverReviewDays: null,
            dispatchable: true,
        })
    })

    it('only allows a 60-day waiver candidate for high alerts with no patch available', () => {
        const noPatch = evaluateAlertPolicy(alert({ severity: 'high', patchedVersionAvailable: false }))
        expect(noPatch).toMatchObject({
            disposition: 'waiver-candidate',
            blocking: true,
            waiverAllowed: true,
            waiverReviewDays: 60,
            dispatchable: true,
        })

        const patched = evaluateAlertPolicy(alert({ severity: 'high', patchedVersionAvailable: true }))
        expect(patched).toMatchObject({
            disposition: 'fix-queued',
            blocking: true,
            waiverAllowed: false,
            waiverReviewDays: null,
        })

        const codeScanning = evaluateAlertPolicy(alert({
            source: 'code-scanning',
            severity: 'high',
            patchedVersionAvailable: undefined,
            id: 'js/rule',
            ruleId: 'js/rule',
        }))
        expect(codeScanning).toMatchObject({ disposition: 'fix-queued', waiverAllowed: false })
    })

    it('keeps medium/low non-blocking and unknown/severity failures out of silent ignore', () => {
        expect(evaluateAlertPolicy(alert({ severity: 'medium' }))).toMatchObject({
            disposition: 'fix-optional',
            blocking: false,
            waiverAllowed: false,
            importance: 4,
            maxAttempts: 1,
        })
        expect(evaluateAlertPolicy(alert({ severity: 'low' }))).toMatchObject({
            disposition: 'fix-optional',
            blocking: false,
            importance: 2,
        })
        expect(evaluateAlertPolicy(alert({ severity: 'unknown' }))).toMatchObject({
            disposition: 'needs-review',
            blocking: true,
            waiverAllowed: false,
        })
        expect(evaluateAlertPolicy(alert({ state: 'dismissed', severity: 'critical' }))).toMatchObject({
            disposition: 'needs-review',
            blocking: true,
            waiverAllowed: false,
        })
        expect(evaluateAlertPolicy(alert({ state: 'dismissed', severity: 'high' }))).toMatchObject({
            disposition: 'needs-review',
            blocking: true,
            waiverAllowed: false,
        })
        expect(evaluateAlertPolicy(alert({ state: 'dismissed', severity: 'medium' }))).toMatchObject({
            disposition: 'record-only',
            dispatchable: false,
        })
        expect(evaluateSourceFailurePolicy('dependabot', 'http-403')).toMatchObject({
            disposition: 'source-failure',
            blocking: true,
            waiverAllowed: false,
            dispatchable: false,
        })
    })

    it('builds stable fingerprints, bounded idempotency keys and config digest', () => {
        const first = alertFingerprint('CaoMeiYouRen/demo', alert())
        const second = alertFingerprint('CaoMeiYouRen/demo', alert())
        const changed = alertFingerprint('CaoMeiYouRen/demo', alert({ severity: 'critical' }))
        expect(first).toBe(second)
        expect(changed).not.toBe(first)

        const key = alertIdempotencyKey('CaoMeiYouRen/demo', 'dependabot', first)
        expect(key.startsWith('patrol:CaoMeiYouRen/demo:dependabot:')).toBe(true)
        expect(key.length).toBeLessThanOrEqual(200)
        const failureKey = sourceFailureIdempotencyKey('CaoMeiYouRen/demo', 'code-scanning', 'http-403 / weird')
        expect(failureKey).toBe('patrol:CaoMeiYouRen/demo:code-scanning:source-failure:http-403---weird')

        expect(patrolConfigDigest(config)).toBe(patrolConfigDigest({ ...config, projects: {} }))
        expect(patrolConfigDigest(config)).not.toBe(patrolConfigDigest({ ...config, maxAgeDays: 30 }))
        expect(patrolConfigDigest(config)).not.toBe(patrolConfigDigest({
            ...config,
            repos: ['CaoMeiYouRen/demo', 'CaoMeiYouRen/other'],
        }))
        expect(patrolConfigDigest({ ...config, repos: ['B/repo', 'A/repo'] }))
            .toBe(patrolConfigDigest({ ...config, repos: ['a/repo', 'b/repo'] }))
    })
})
