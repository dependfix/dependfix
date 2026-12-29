import { describe, expect, it } from 'vitest'
import { evaluateGatePolicy } from './policy'
import {
    createEmptyWaiverEvaluation,
    gateAlertKey,
    type GateAlert,
    type GateSourceStatus,
    type GateWaiverEvaluation,
} from './types'

function alert(overrides: Partial<GateAlert> = {}): GateAlert {
    return {
        source: 'dependabot',
        alertNumber: 1,
        state: 'open',
        severity: 'high',
        id: 'GHSA-aaaa-bbbb-cccc',
        advisoryId: 'GHSA-aaaa-bbbb-cccc',
        packageName: 'domutils',
        ...overrides,
    }
}

const OK_SOURCES: GateSourceStatus[] = [
    { name: 'dependabot', kind: 'ok', state: 'ok', detail: 'ok', pages: 2, requests: 2 },
    { name: 'code-scanning', kind: 'ok', state: 'ok', detail: 'ok', pages: 2, requests: 2 },
]

function base(overrides: Partial<Parameters<typeof evaluateGatePolicy>[0]> = {}) {
    return {
        profile: 'release' as const,
        failOn: 'none' as const,
        repository: 'owner/repo',
        generatedAt: '2026-12-29T00:00:00.000Z',
        toolVersion: '2.1.0',
        alerts: [alert()],
        sources: OK_SOURCES,
        waiver: createEmptyWaiverEvaluation('none'),
        ...overrides,
    }
}

function withMatch(evaluation: GateWaiverEvaluation, target: GateAlert, match: { waiverId: string, category?: string, reviewDue?: boolean }): GateWaiverEvaluation {
    evaluation.matched.set(gateAlertKey(target), match)
    evaluation.waiver.present = true
    return evaluation
}

describe('evaluateGatePolicy', () => {
    it('blocks unwaived high on release and reports on daily with exit 0', () => {
        const release = evaluateGatePolicy(base())
        expect(release.exitCode).toBe(1)
        expect(release.report.decision).toBe('block')
        expect(release.report.counts.effectiveUnfixed).toBe(1)
        expect(release.report.counts.alertsBlocking).toBe(1)
        expect(release.report.alerts.blocking).toHaveLength(1)

        const daily = evaluateGatePolicy(base({ profile: 'daily' }))
        expect(daily.exitCode).toBe(0)
        expect(daily.report.decision).toBe('report')
        expect(daily.report.counts.effectiveUnfixed).toBe(1)
        expect(daily.report.counts.alertsBlocking).toBe(0)
    })

    it('applies --fail-on only to non-release profiles and critical never waived', () => {
        const critical = alert({ alertNumber: 2, severity: 'critical', id: 'GHSA-critical' })
        const evaluation = withMatch(createEmptyWaiverEvaluation('legacy-release'), critical, { waiverId: 'cannot-match-critical' })
        const failHigh = evaluateGatePolicy(base({ profile: 'weekly', failOn: 'high', alerts: [critical], waiver: evaluation }))
        expect(failHigh.exitCode).toBe(1)
        expect(failHigh.report.decision).toBe('block')
        expect(failHigh.report.counts.alertsWaived).toBe(0)
        expect(failHigh.report.alerts.blocking[0]?.severity).toBe('critical')

        const failCritical = evaluateGatePolicy(base({ profile: 'weekly', failOn: 'critical', alerts: [alert(), critical] }))
        expect(failCritical.exitCode).toBe(1)
        expect(failCritical.report.counts.alertsBlocking).toBe(1)

        const failCriticalOnlyHigh = evaluateGatePolicy(base({ profile: 'weekly', failOn: 'critical', alerts: [alert()] }))
        expect(failCriticalOnlyHigh.exitCode).toBe(0)
        expect(failCriticalOnlyHigh.report.decision).toBe('report')
    })

    it('treats high waiver matches as waived and counts review due subset', () => {
        const target = alert()
        const evaluation = withMatch(createEmptyWaiverEvaluation('repo-v1'), target, {
            waiverId: 'w-1',
            category: 'mitigated',
            reviewDue: true,
        })
        const result = evaluateGatePolicy(base({ alerts: [target], waiver: evaluation }))
        expect(result.exitCode).toBe(0)
        expect(result.report.decision).toBe('pass')
        expect(result.report.counts.alertsWaived).toBe(1)
        expect(result.report.counts.effectiveUnfixed).toBe(0)
        expect(result.report.alerts.waived[0]).toMatchObject({ waiverId: 'w-1', category: 'mitigated' })
        expect(result.report.alerts.reviewDue).toHaveLength(1)
    })

    it('fails closed on source failure, unknown severity, invalid waiver file and release invalid entries', () => {
        const sourceFailure = evaluateGatePolicy(base({
            sources: [{ name: 'dependabot', kind: 'failure', state: 'http-403', detail: 'forbidden' }],
        }))
        expect(sourceFailure.exitCode).toBe(1)
        expect(sourceFailure.report.decision).toBe('error')
        expect(sourceFailure.report.errors.join(' ')).toContain('dependabot')

        const unknown = evaluateGatePolicy(base({ alerts: [alert({ severity: 'unknown' })] }))
        expect(unknown.exitCode).toBe(1)
        expect(unknown.report.decision).toBe('error')

        const invalidFile = createEmptyWaiverEvaluation('repo-v1')
        invalidFile.invalidFiles = 1
        invalidFile.errors.push('waiver file invalid')
        const invalidFileResult = evaluateGatePolicy(base({ profile: 'daily', waiver: invalidFile }))
        expect(invalidFileResult.exitCode).toBe(1)
        expect(invalidFileResult.report.decision).toBe('error')

        const invalidEntry = createEmptyWaiverEvaluation('repo-v1')
        invalidEntry.invalidEntries = 1
        const releaseInvalid = evaluateGatePolicy(base({ alerts: [], waiver: invalidEntry }))
        expect(releaseInvalid.exitCode).toBe(1)
        expect(releaseInvalid.report.decision).toBe('error')

        const dailyInvalid = evaluateGatePolicy(base({ profile: 'daily', alerts: [], waiver: invalidEntry }))
        expect(dailyInvalid.exitCode).toBe(0)
        expect(dailyInvalid.report.decision).toBe('report')
        expect(dailyInvalid.report.errors).toEqual([])
    })

    it('excludes legacy-observed alerts from in-scope and effective unfixed counts', () => {
        const observed = alert({ source: 'code-scanning', alertNumber: 43, state: 'dismissed', id: 'js/bad-tag-filter', ruleId: 'js/bad-tag-filter' })
        const evaluation = createEmptyWaiverEvaluation('legacy-release', 'momei-dual')
        evaluation.observed.add(gateAlertKey(observed))
        const result = evaluateGatePolicy(base({ alerts: [observed], waiver: evaluation }))
        expect(result.exitCode).toBe(0)
        expect(result.report.counts.inScopeAlerts).toBe(0)
        expect(result.report.counts.observedAlerts).toBe(1)
        expect(result.report.counts.observedOutOfScope).toBeUndefined()
        expect(result.report.alerts.observed).toHaveLength(1)
        expect(result.report.alerts.observed[0]).toMatchObject({ observed: true, observedBasis: ['legacy-observe'] })
        expect(result.report.alerts.nonBlocking).toHaveLength(0)
    })

    it('classifies momei #39-#42 style test-only Code Scanning alerts as out-of-scope observe, not waivers', () => {
        const alerts = [
            alert({ source: 'code-scanning', alertNumber: 39, state: 'dismissed', id: 'js/incomplete-multi-character-sanitization', ruleId: 'js/incomplete-multi-character-sanitization', locationPath: 'tests/modules/ui-library-guard-helpers.ts' }),
            alert({ source: 'code-scanning', alertNumber: 40, state: 'dismissed', id: 'js/bad-tag-filter', ruleId: 'js/bad-tag-filter', locationPath: 'src/modules/ui-library-guard-helpers.test.ts' }),
            alert({ source: 'code-scanning', alertNumber: 41, state: 'open', id: 'js/incomplete-multi-character-sanitization', ruleId: 'js/incomplete-multi-character-sanitization', locationPath: 'src/utils/parser.spec.ts' }),
            alert({ source: 'code-scanning', alertNumber: 42, state: 'open', id: 'js/bad-tag-filter', ruleId: 'js/bad-tag-filter', locationPath: 'src/helpers.ts', classifications: ['test'] }),
        ]
        const result = evaluateGatePolicy(base({ alerts }))
        expect(result.report.decision).toBe('pass')
        expect(result.exitCode).toBe(0)
        expect(result.report.counts.inScopeAlerts).toBe(0)
        expect(result.report.counts.alertsWaived).toBe(0)
        expect(result.report.counts.effectiveUnfixed).toBe(0)
        expect(result.report.counts.alertsBlocking).toBe(0)
        expect(result.report.counts.observedAlerts).toBe(4)
        expect(result.report.counts.observedOutOfScope).toBe(4)
        expect(result.report.alerts.waived).toHaveLength(0)
        expect(result.report.alerts.blocking).toHaveLength(0)
        expect(result.report.alerts.nonBlocking).toHaveLength(0)
        expect(result.report.alerts.observed).toHaveLength(4)
        expect(result.report.alerts.observed.map((item) => item.alertNumber)).toEqual([39, 40, 41, 42])
        expect(result.report.alerts.observed[0]).toMatchObject({
            source: 'code-scanning',
            ruleId: 'js/incomplete-multi-character-sanitization',
            locationPath: 'tests/modules/ui-library-guard-helpers.ts',
            observed: true,
            observedBasis: ['tests-prefix'],
        })
        for (const item of result.report.alerts.observed) {
            expect(item.observed).toBe(true)
            expect(item.observedReason).toContain('test-only observe')
            expect(item.waiverId).toBeUndefined()
        }
        expect(result.report.waiver.validEntries).toBe(0)
        expect(result.report.summaryText).toContain('observedOutOfScope=4')
    })

    it('observes known non-critical test-only medium alerts separately while keeping critical unobservable', () => {
        const medium = alert({ source: 'code-scanning', alertNumber: 50, state: 'open', severity: 'medium', id: 'js/medium', ruleId: 'js/medium', locationPath: 'tests/medium.ts', classifications: ['tests'] })
        const criticalOpen = alert({ source: 'code-scanning', alertNumber: 51, state: 'open', severity: 'critical', id: 'js/critical-open', ruleId: 'js/critical-open', locationPath: 'tests/critical.test.ts', classifications: ['test'] })
        const criticalDismissed = alert({ source: 'code-scanning', alertNumber: 52, state: 'dismissed', severity: 'critical', id: 'js/critical-dismissed', ruleId: 'js/critical-dismissed', locationPath: 'src/critical.spec.ts', classifications: ['tests'] })
        const evaluation = createEmptyWaiverEvaluation('legacy-release', 'momei-dual')
        evaluation.observed.add(gateAlertKey(criticalDismissed))
        const result = evaluateGatePolicy(base({ alerts: [medium, criticalOpen, criticalDismissed], waiver: evaluation }))
        expect(result.report.decision).toBe('block')
        expect(result.exitCode).toBe(1)
        expect(result.report.counts.observedOutOfScope).toBe(1)
        expect(result.report.counts.observedAlerts).toBe(1)
        expect(result.report.counts.alertsBlocking).toBe(2)
        expect(result.report.alerts.observed.map((item) => item.alertNumber)).toEqual([50])
        expect(result.report.alerts.observed[0]).toMatchObject({ observedBasis: ['tests-prefix', 'classification-test'] })
        expect(result.report.alerts.blocking.map((item) => item.alertNumber).sort()).toEqual([51, 52])
    })

    it('does not observe non-test High, unknown severity or Dependabot alerts (fail-closed)', () => {
        const nonTestHigh = alert({ source: 'code-scanning', alertNumber: 60, id: 'js/non-test', ruleId: 'js/non-test', locationPath: 'src/non-test.ts' })
        const unknown = alert({ source: 'code-scanning', alertNumber: 61, severity: 'unknown', id: 'js/unknown', ruleId: 'js/unknown', locationPath: 'tests/unknown.test.ts', classifications: ['test'] })
        const dependabot = alert({ source: 'dependabot', alertNumber: 62, locationPath: 'tests/foo.test.ts', classifications: ['test'] })
        const result = evaluateGatePolicy(base({ alerts: [nonTestHigh] }))
        expect(result.report.decision).toBe('block')
        expect(result.report.counts.observedAlerts).toBeUndefined()
        expect(result.report.counts.observedOutOfScope).toBeUndefined()
        expect(result.report.alerts.observed).toHaveLength(0)
        expect(result.report.alerts.blocking).toHaveLength(1)

        const unknownResult = evaluateGatePolicy(base({ alerts: [unknown], profile: 'daily' }))
        expect(unknownResult.report.decision).toBe('error')
        expect(unknownResult.exitCode).toBe(1)
        expect(unknownResult.report.errors.join(' ')).toContain('unknown severity')
        expect(unknownResult.report.counts.observedOutOfScope).toBeUndefined()
        expect(unknownResult.report.alerts.observed).toHaveLength(0)

        const dependabotResult = evaluateGatePolicy(base({ alerts: [dependabot] }))
        expect(dependabotResult.report.decision).toBe('block')
        expect(dependabotResult.report.counts.observedOutOfScope).toBeUndefined()
        expect(dependabotResult.report.alerts.observed).toHaveLength(0)
    })

    it('computes baseline new alert count and preserves reportVersion contract', () => {
        const first = alert({ alertNumber: 10 })
        const second = alert({ alertNumber: 11 })
        const result = evaluateGatePolicy(base({
            profile: 'daily',
            alerts: [first, second],
            baselineKeys: new Set([gateAlertKey(first)]),
        }))
        expect(result.report.reportVersion).toBe(1)
        expect(result.report.counts.newAlerts).toBe(1)
        expect(result.report.failOn).toBe('none')
    })

    it('never lets observed bypass critical and counts blockers beyond the 200-item report cap', () => {
        const critical = alert({ alertNumber: 999, severity: 'critical', id: 'GHSA-critical' })
        const evaluation = createEmptyWaiverEvaluation('legacy-release', 'momei-dual')
        evaluation.observed.add(gateAlertKey(critical))
        const criticalObserved = evaluateGatePolicy(base({ alerts: [critical], waiver: evaluation }))
        expect(criticalObserved.report.decision).toBe('block')
        expect(criticalObserved.exitCode).toBe(1)
        expect(criticalObserved.report.counts.observedAlerts).toBeUndefined()

        const manyHigh = Array.from({ length: 205 }, (_, index) => alert({ alertNumber: index + 1, id: `GHSA-high-${index}` }))
        const capped = evaluateGatePolicy(base({
            profile: 'weekly',
            failOn: 'critical',
            alerts: [...manyHigh, critical],
        }))
        expect(capped.exitCode).toBe(1)
        expect(capped.report.decision).toBe('block')
        expect(capped.report.counts.alertsBlocking).toBe(1)
        expect(capped.report.counts.effectiveUnfixed).toBe(206)
        expect(capped.report.alerts.truncated).toBe(true)
        expect(capped.report.alerts.blocking).toHaveLength(200)
    })

    it('aligns invalid-entry report decision for --fail-on high and keeps fail-on none alertsBlocking at zero', () => {
        const invalidEntry = createEmptyWaiverEvaluation('repo-v1')
        invalidEntry.invalidEntries = 1
        const weeklyHigh = evaluateGatePolicy(base({ profile: 'weekly', failOn: 'high', alerts: [], waiver: invalidEntry }))
        expect(weeklyHigh.report.decision).toBe('report')
        expect(weeklyHigh.exitCode).toBe(0)

        const critical = alert({ alertNumber: 3, severity: 'critical', id: 'GHSA-critical' })
        const dailyCritical = evaluateGatePolicy(base({ profile: 'daily', failOn: 'none', alerts: [critical] }))
        expect(dailyCritical.report.decision).toBe('report')
        expect(dailyCritical.exitCode).toBe(0)
        expect(dailyCritical.report.counts.alertsBlocking).toBe(0)
        expect(dailyCritical.report.counts.effectiveUnfixed).toBe(1)
    })
})
