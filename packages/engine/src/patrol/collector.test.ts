import { describe, expect, it } from 'vitest'
import type { GateAlert, GateSourceStatus } from '../gate/types'
import { runPatrolShadow, type PatrolCollectorDeps } from './collector'
import { PatrolStore } from './store'
import type { PatrolConfig, PatrolRepoDescriptor } from './types'

const TOKEN = 'fixture-secret-token'
const NOW = '2026-12-31T00:00:00.000Z'

const config: PatrolConfig = {
    owners: [{ login: 'CaoMeiYouRen', type: 'user' }],
    maxAgeDays: 365,
    includeForks: false,
    includeDisabled: false,
    knownProjects: ['caomei-auth', 'dependfix'],
    projects: { 'CaoMeiYouRen/demo-public': 'caomei-auth' },
}

function repo(fullName: string, overrides: Partial<PatrolRepoDescriptor> = {}): PatrolRepoDescriptor {
    return {
        fullName,
        ownerType: 'user',
        visibility: 'public',
        archived: false,
        disabled: false,
        fork: false,
        updatedAt: '2026-12-20T00:00:00Z',
        pushedAt: '2026-12-25T00:00:00Z',
        ...overrides,
    }
}

function depAlert(alertNumber: number, overrides: Partial<GateAlert> = {}): GateAlert {
    return {
        source: 'dependabot',
        alertNumber,
        state: 'open',
        severity: 'high',
        id: `GHSA-${alertNumber}`,
        packageName: `pkg-${alertNumber}`,
        patchedVersionAvailable: true,
        ...overrides,
    }
}

function sources(codeScanningEnabled: boolean): GateSourceStatus[] {
    return [
        { name: 'dependabot', kind: 'ok', state: 'ok', detail: 'ok' },
        codeScanningEnabled
            ? { name: 'code-scanning', kind: 'ok', state: 'ok', detail: 'ok' }
            : { name: 'code-scanning', kind: 'skipped', state: 'disabled', detail: 'disabled' },
    ]
}

function deps(overrides: Partial<PatrolCollectorDeps>): PatrolCollectorDeps {
    return {
        token: TOKEN,
        now: () => new Date(NOW),
        listRepositories: async () => [repo('CaoMeiYouRen/demo-public')],
        fetchAlerts: async () => ({ alerts: [], sources: sources(true) }),
        ...overrides,
    }
}

describe('runPatrolShadow', () => {
    it('selects candidates, collects both sources safely, maps projects and writes shadow suggestions', async () => {
        const store = new PatrolStore(':memory:')
        const calls: Array<{ repo: string, codeScanningEnabled: boolean }> = []
        const repos = [
            repo('CaoMeiYouRen/demo-public'),
            repo('CaoMeiYouRen/private-fixture', { visibility: 'private' }),
            repo('CaoMeiYouRen/archived-demo', { archived: true }),
            repo('CaoMeiYouRen/old-demo', { updatedAt: '2024-01-01T00:00:00Z', pushedAt: null }),
            repo('CaoMeiYouRen/fork-demo', { fork: true }),
            repo('CaoMeiYouRen/disabled-demo', { disabled: true }),
        ]
        const fetchAlerts: PatrolCollectorDeps['fetchAlerts'] = async (name, options) => {
            calls.push({ repo: name, codeScanningEnabled: options.codeScanningEnabled })
            if (name === 'CaoMeiYouRen/demo-public') {
                return {
                    alerts: [
                        depAlert(1, { severity: 'critical', packageName: 'critical-pkg' }),
                        depAlert(2, { severity: 'high', patchedVersionAvailable: false, packageName: 'no-patch-pkg' }),
                        depAlert(3, { severity: 'medium', packageName: 'medium-pkg' }),
                        depAlert(4, { severity: 'low', state: 'dismissed', packageName: 'dismissed-pkg' }),
                        {
                            source: 'code-scanning',
                            alertNumber: 10,
                            state: 'open',
                            severity: 'high',
                            id: 'js/rule',
                            ruleId: 'js/rule',
                            locationPath: 'src/a.ts',
                        },
                    ],
                    sources: sources(true),
                }
            }
            if (name === 'CaoMeiYouRen/private-fixture') {
                return {
                    alerts: [depAlert(1, { severity: 'low', packageName: 'private-pkg' })],
                    sources: sources(false),
                }
            }
            return { alerts: [], sources: sources(true) }
        }

        const report = await runPatrolShadow(config, store, deps({
            runId: 'run-1',
            listRepositories: async () => repos,
            fetchAlerts,
        }))

        expect(report.status).toBe('ok')
        expect(report.counts).toMatchObject({
            reposListed: 6,
            reposSelected: 2,
            reposExcluded: 4,
            publicSelected: 1,
            privateSelected: 1,
            alertsOpen: 5,
            alertsDismissed: 1,
            newAlerts: 6,
            changedAlerts: 0,
            unchangedAlerts: 0,
            closedAlerts: 0,
            sourceFailures: 0,
            shadowItems: 5,
            needsMapping: 1,
        })
        expect(report.excluded).toEqual({ archived: 1, old: 1, fork: 1, disabled: 1, notAllowed: 0 })
        expect(calls).toEqual([
            { repo: 'CaoMeiYouRen/demo-public', codeScanningEnabled: true },
            { repo: 'CaoMeiYouRen/private-fixture', codeScanningEnabled: false },
        ])

        const critical = report.items.find((item) => item.repo === 'CaoMeiYouRen/demo-public' && item.alertNumber === 1)
        expect(critical).toMatchObject({
            disposition: 'fix-immediate',
            blocking: true,
            urgent: true,
            priority: 0,
            importance: 10,
            maxAttempts: 2,
            waiverAllowed: false,
            waiverReviewDays: null,
            needsHuman: false,
            mapping: { project: 'caomei-auth', needsMapping: false },
            dispatch: {
                project: 'caomei-auth',
                priority: 0,
                urgent: true,
                importance: 10,
                max_attempts: 2,
                deadline_minutes: 0,
                context_ref: 'file:patrol/run/run-1.json',
            },
        })
        expect(critical?.dispatch?.idempotency_key).toBe(critical?.idempotencyKey)
        expect(critical?.idempotencyKey.startsWith('patrol:CaoMeiYouRen/demo-public:dependabot:')).toBe(true)

        const noPatch = report.items.find((item) => item.alertNumber === 2)
        expect(noPatch).toMatchObject({
            disposition: 'waiver-candidate',
            waiverAllowed: true,
            waiverReviewDays: 60,
            needsHuman: true,
            blocking: true,
        })

        const codeScanning = report.items.find((item) => item.source === 'code-scanning')
        expect(codeScanning).toMatchObject({
            disposition: 'fix-queued',
            waiverAllowed: false,
            waiverReviewDays: null,
            ruleOrPackage: 'js/rule',
        })

        const privateItem = report.items.find((item) => item.repo === 'CaoMeiYouRen/private-fixture')
        expect(privateItem).toMatchObject({
            scope: 'dependabot-only',
            disposition: 'fix-optional',
            blocking: false,
            mapping: { project: null, needsMapping: true },
            dispatch: { project: null, priority: 0, importance: 2, max_attempts: 1 },
        })
        expect(report.items.some((item) => item.alertNumber === 4)).toBe(false)

        const dispatches = store.listDispatchRecords()
        expect(dispatches).toHaveLength(5)
        expect(dispatches.find((row) => row.repo === 'CaoMeiYouRen/private-fixture')).toMatchObject({
            project: null,
            status: 'needs_mapping',
        })
        expect(store.listObservations()).toHaveLength(6)
        expect(store.getRun('run-1')).toMatchObject({ status: 'ok' })
        expect(store.listAuditEvents('run-1').map((event) => event.eventType))
            .toEqual(expect.arrayContaining(['run_started', 'dispatch_suggested', 'run_finished']))

        expect(JSON.stringify(report)).not.toContain(TOKEN)
        expect(JSON.stringify(dispatches)).not.toContain(TOKEN)
        store.close()
    })
})
