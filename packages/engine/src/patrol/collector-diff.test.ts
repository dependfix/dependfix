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

describe('runPatrolShadow diffs and failures', () => {
    it('keeps idempotency keys stable and closes disappeared alerts without new dispatch keys', async () => {
        const store = new PatrolStore(':memory:')
        let mode: 'initial' | 'unchanged' | 'removed' = 'initial'
        const listRepositories = async () => [repo('CaoMeiYouRen/demo-public')]
        const fetchAlerts: PatrolCollectorDeps['fetchAlerts'] = async () => {
            if (mode === 'removed') {
                return { alerts: [], sources: sources(true) }
            }
            return {
                alerts: [depAlert(1, { severity: 'critical' })],
                sources: sources(true),
            }
        }

        const round = (runId: string, at: string) => runPatrolShadow(config, store, deps({
            runId,
            now: () => new Date(at),
            listRepositories,
            fetchAlerts,
        }))

        const first = await round('run-1', '2026-12-31T00:00:00.000Z')
        const firstKey = first.items[0]?.idempotencyKey
        expect(first.counts.newAlerts).toBe(1)
        expect(store.listDispatchRecords()).toHaveLength(1)

        const second = await round('run-2', '2026-12-31T01:00:00.000Z')
        expect(second.items[0]).toMatchObject({ change: 'unchanged', idempotencyKey: firstKey })
        expect(second.counts).toMatchObject({ newAlerts: 0, changedAlerts: 0, unchangedAlerts: 1, closedAlerts: 0 })
        expect(store.listDispatchRecords()).toEqual([
            expect.objectContaining({ idempotencyKey: firstKey, lastSeenRunId: 'run-2', changeKind: 'unchanged' }),
        ])
        expect(store.listAuditEvents('run-2').map((event) => event.eventType)).toEqual([
            'run_started',
            'run_finished',
        ])

        mode = 'removed'
        const third = await round('run-3', '2026-12-31T02:00:00.000Z')
        expect(third.counts).toMatchObject({ closedAlerts: 1, shadowItems: 0 })
        expect(store.getObservation('CaoMeiYouRen/demo-public', 'dependabot', 1)).toMatchObject({
            present: false,
            changeKind: 'closed',
        })
        expect(store.listDispatchRecords()).toHaveLength(1)
        expect(store.listAuditEvents('run-3').map((event) => event.eventType))
            .toEqual(expect.arrayContaining(['alerts_closed']))
        store.close()
    })

    it('records partial source failures without closing prior alerts and redacts secrets', async () => {
        const store = new PatrolStore(':memory:')
        let fail = false
        const listRepositories = async () => [repo('CaoMeiYouRen/demo-public')]
        const fetchAlerts: PatrolCollectorDeps['fetchAlerts'] = async () => {
            if (fail) {
                return {
                    alerts: [],
                    sources: [
                        { name: 'dependabot', kind: 'failure', state: 'http-403', detail: `HTTP 403 ${TOKEN}` },
                        { name: 'code-scanning', kind: 'ok', state: 'ok', detail: 'ok' },
                    ],
                }
            }
            return { alerts: [depAlert(1)], sources: sources(true) }
        }
        await runPatrolShadow(config, store, deps({ runId: 'run-1', listRepositories, fetchAlerts }))

        fail = true
        const report = await runPatrolShadow(config, store, deps({
            runId: 'run-2',
            now: () => new Date('2026-12-31T01:00:00.000Z'),
            listRepositories,
            fetchAlerts,
        }))
        expect(report.status).toBe('partial')
        expect(report.counts.sourceFailures).toBe(1)
        expect(report.sourceFailures[0]).toMatchObject({
            repo: 'CaoMeiYouRen/demo-public',
            source: 'dependabot',
            state: 'http-403',
        })
        expect(report.items).toEqual([
            expect.objectContaining({
                kind: 'source-failure',
                disposition: 'source-failure',
                blocking: true,
                needsHuman: true,
                waiverAllowed: false,
                severity: 'unknown',
                dispatch: null,
            }),
        ])
        expect(store.getObservation('CaoMeiYouRen/demo-public', 'dependabot', 1)).toMatchObject({ present: true })
        expect(JSON.stringify(report)).not.toContain(TOKEN)
        expect(store.listAuditEvents('run-2').map((event) => event.eventType))
            .toEqual(expect.arrayContaining(['source_failure']))
        store.close()
    })

    it('fails closed with a failed run when repository listing fails', async () => {
        const store = new PatrolStore(':memory:')
        const report = await runPatrolShadow(config, store, deps({
            runId: 'run-failed',
            listRepositories: async () => {
                throw new Error(`cannot list repositories with ${TOKEN}`)
            },
        }))
        expect(report).toMatchObject({
            status: 'failed',
            counts: { reposListed: 0, reposSelected: 0, shadowItems: 0 },
            items: [],
            sourceFailures: [],
        })
        expect(report.errors[0]).toContain('[redacted]')
        expect(JSON.stringify(report)).not.toContain(TOKEN)
        expect(store.getRun('run-failed')).toMatchObject({ status: 'failed' })
        store.close()
    })
})
