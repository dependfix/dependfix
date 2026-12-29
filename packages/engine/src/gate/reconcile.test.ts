import { describe, expect, it } from 'vitest'
import { evaluateGatePolicy } from './policy'
import { reconcileGateReports, renderGateReconcileMarkdown } from './reconcile'
import {
    createEmptyWaiverEvaluation,
    gateAlertKey,
    type GateAlert,
    type GateProfile,
    type GateReportV1,
    type GateWaiverEvaluation,
    type GateWaiverSource,
} from './types'

const SOURCES = [
    { name: 'dependabot' as const, kind: 'ok' as const, state: 'ok', detail: 'ok' },
    { name: 'code-scanning' as const, kind: 'ok' as const, state: 'ok', detail: 'ok' },
]

function alert(overrides: Partial<GateAlert> = {}): GateAlert {
    return {
        source: 'dependabot',
        alertNumber: 1,
        state: 'open',
        severity: 'high',
        id: 'GHSA-42h4-gpjh-8xhf',
        advisoryId: 'GHSA-42h4-gpjh-8xhf',
        packageName: 'domutils',
        packageEcosystem: 'npm',
        scope: 'runtime',
        installedVersion: '3.2.2',
        ...overrides,
    }
}

function makeReport(input: {
    profile?: GateProfile
    alerts: GateAlert[]
    waiverSource: GateWaiverSource
    matched?: Array<{ alert: GateAlert, waiverId: string, category?: string, expiresAt?: string }>
    observed?: GateAlert[]
}): GateReportV1 {
    const evaluation: GateWaiverEvaluation = createEmptyWaiverEvaluation(input.waiverSource, input.waiverSource === 'legacy-release' ? 'momei-dual' : undefined)
    for (const item of input.matched ?? []) {
        evaluation.matched.set(gateAlertKey(item.alert), {
            waiverId: item.waiverId,
            ...(item.category ? { category: item.category } : {}),
            ...(item.expiresAt ? { expiresAt: item.expiresAt } : {}),
        })
        evaluation.waiver.present = true
    }
    for (const item of input.observed ?? []) {
        evaluation.observed.add(gateAlertKey(item))
    }
    return evaluateGatePolicy({
        profile: input.profile ?? 'release',
        failOn: 'none',
        repository: 'owner/repo',
        generatedAt: '2026-12-29T00:00:00.000Z',
        toolVersion: '2.1.0',
        alerts: input.alerts,
        sources: SOURCES,
        waiver: evaluation,
    }).report
}

describe('reconcileGateReports', () => {
    it('classifies equivalent, missing, stricter and metadata-different alerts', () => {
        const waivedBoth = alert({ alertNumber: 1 })
        const missing = alert({ source: 'code-scanning', alertNumber: 2, state: 'dismissed', id: 'js/bad-tag-filter', ruleId: 'js/bad-tag-filter', locationPath: 'scripts/docs/check-doc-markers.mjs' })
        const observed = alert({ source: 'code-scanning', alertNumber: 3, state: 'dismissed', id: 'js/x', ruleId: 'js/x', locationPath: 'src/legacy-only.ts' })
        const metadata = alert({ alertNumber: 4 })
        const blockingBoth = alert({ alertNumber: 5 })
        const alerts = [waivedBoth, missing, observed, metadata, blockingBoth]
        const legacy = makeReport({
            alerts,
            waiverSource: 'legacy-release',
            matched: [
                { alert: waivedBoth, waiverId: 'legacy-1', category: 'no-fix', expiresAt: '2027-05-01' },
                { alert: missing, waiverId: 'legacy-2', category: 'false-positive', expiresAt: '2027-05-15' },
                { alert: metadata, waiverId: 'legacy-4', category: 'no-fix', expiresAt: '2027-05-01' },
            ],
            observed: [observed],
        })
        const repoV1 = makeReport({
            alerts,
            waiverSource: 'repo-v1',
            matched: [
                { alert: waivedBoth, waiverId: 'legacy-1', category: 'no-fix', expiresAt: '2027-05-01' },
                { alert: metadata, waiverId: 'repo-4', category: 'no-fix', expiresAt: '2027-05-01' },
            ],
        })
        const result = reconcileGateReports(legacy, repoV1)
        expect(result.summary).toMatchObject({
            alertsCompared: 5,
            equivalentAlerts: 2,
            missingInRepoV1: 1,
            stricterInRepoV1: 1,
            metadataDifferences: 1,
            falsePassInRepoV1: 0,
            equivalentDecision: false,
        })
        const byKey = new Map(result.alerts.map((item) => [item.key, item]))
        expect(byKey.get('dependabot:1')?.classification).toBe('equivalent-waived')
        expect(byKey.get('code-scanning:2')?.classification).toBe('missing-in-repo-v1')
        expect(byKey.get('code-scanning:2')?.explanation).toContain('漏豁免')
        expect(byKey.get('code-scanning:3')?.classification).toBe('stricter-in-repo-v1')
        expect(byKey.get('dependabot:4')?.classification).toBe('waived-metadata-different')
        expect(byKey.get('dependabot:5')?.classification).toBe('equivalent-blocking')
        const markdown = renderGateReconcileMarkdown(result)
        expect(markdown).toContain('等价双跑对账报告')
        expect(markdown).toContain('漏豁免/回归')
        expect(markdown).toContain('repo-v1 更严格')
    })

    it('classifies false-pass, missing/extra alerts and renders markdown', () => {
        const falsePass = alert({ alertNumber: 10 })
        const bothBlocking = alert({ alertNumber: 11 })
        const legacyOnly = alert({ alertNumber: 12 })
        const repoOnly = alert({ alertNumber: 13 })
        const legacy = makeReport({
            alerts: [falsePass, bothBlocking, legacyOnly],
            waiverSource: 'legacy-release',
        })
        const repoV1 = makeReport({
            alerts: [falsePass, bothBlocking, repoOnly],
            waiverSource: 'repo-v1',
            matched: [
                { alert: falsePass, waiverId: 'repo-false-pass', category: 'no-fix', expiresAt: '2027-05-01' },
            ],
        })
        const result = reconcileGateReports(legacy, repoV1)
        expect(result.summary).toMatchObject({
            falsePassInRepoV1: 1,
            looserInRepoV1: 0,
            missingAlertInRepoV1: 1,
            extraAlertInRepoV1: 1,
            equivalentDecision: false,
        })
        const markdown = renderGateReconcileMarkdown(result)
        expect(markdown).toContain('等价双跑对账报告')
        expect(markdown).toContain('误放行')
        expect(markdown).toContain('repo-v1 报告缺少该告警')
        expect(markdown).toContain('repo-v1 报告多出该告警')
        expect(markdown).not.toContain('token')
    })

    it('does not mark decision equivalent when decisions or errors differ', () => {
        const legacy = makeReport({ alerts: [], waiverSource: 'legacy-release' })
        const repoError: GateReportV1 = {
            ...makeReport({ alerts: [], waiverSource: 'repo-v1' }),
            decision: 'error',
            exitCode: 1,
            errors: ['waiver file invalid'],
        }
        const result = reconcileGateReports(legacy, repoError)
        expect(result.summary.equivalentDecision).toBe(false)
        expect(result.diagnostics.join(' ')).toContain('决策不同')
        expect(result.diagnostics.join(' ')).toContain('errors 不一致')
        expect(renderGateReconcileMarkdown(result)).toContain('决策等价：**否**')
    })

    it('fails closed when alert lists are truncated and records release authorization', () => {
        const legacy = makeReport({ alerts: [alert({ alertNumber: 1 })], waiverSource: 'legacy-release' })
        const repoV1 = {
            ...makeReport({ alerts: [alert({ alertNumber: 1 })], waiverSource: 'repo-v1' }),
            alerts: { ...makeReport({ alerts: [alert({ alertNumber: 1 })], waiverSource: 'repo-v1' }).alerts, truncated: true },
            releaseAuthorization: {
                enabled: true as const,
                waiverSource: 'repo-v1' as const,
                authorizedBy: 'maintainer',
                authorizedAt: '2026-12-29',
                authorizationRef: 'docs/design/governance/example.md',
                auditRecord: 'docs/design/governance/audit.md',
            },
        }
        const result = reconcileGateReports(legacy, repoV1)
        expect(result.summary.truncated).toBe(true)
        expect(result.summary.equivalentDecision).toBe(false)
        expect(result.releaseAuthorization?.authorizedBy).toBe('maintainer')
        expect(renderGateReconcileMarkdown(result)).toContain('受控 release repo-v1 授权')
    })

    it('classifies test-only observe equivalently across legacy and repo-v1 reports', () => {
        const alerts = [39, 40, 41, 42].map((number) => alert({
            source: 'code-scanning',
            alertNumber: number,
            state: number <= 40 ? 'dismissed' : 'open',
            id: `js/rule-${number}`,
            ruleId: `js/rule-${number}`,
            locationPath: ({
                '39': 'tests/modules/ui-library-guard-helpers.ts',
                '40': 'tests/modules/ui-library-guard-helpers.ts',
                '41': 'tests/ui.spec.ts',
                '42': 'src/helper.ts',
            } as Record<number, string>)[number]!,
            ...(number === 42 ? { classifications: ['test'] } : {}),
        }))
        const legacy = makeReport({ alerts, waiverSource: 'legacy-release' })
        const repoV1 = makeReport({ alerts, waiverSource: 'repo-v1' })
        const result = reconcileGateReports(legacy, repoV1)
        expect(result.summary).toMatchObject({
            alertsCompared: 4,
            equivalentAlerts: 4,
            equivalentObserved: 4,
            decisionDifferences: 0,
            stricterInRepoV1: 0,
            equivalentDecision: true,
        })
        expect(result.alerts.every((item) => item.classification === 'equivalent-observed')).toBe(true)
        expect(result.alerts[0]?.explanation).toContain('范围外 observe')
        expect(renderGateReconcileMarkdown(result)).toContain('observed 等价 4')
    })

    it('throws on repository mismatch', () => {
        const legacy = makeReport({ alerts: [], waiverSource: 'legacy-release' })
        const repoV1 = { ...makeReport({ alerts: [], waiverSource: 'repo-v1' }), repository: 'other/repo' }
        expect(() => reconcileGateReports(legacy, repoV1)).toThrow('same repository')
    })
})
