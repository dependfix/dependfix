import { mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PatrolStore } from './store'

describe('PatrolStore', () => {
    it('creates a 0600 sqlite state file and persists snapshots, observations, dispatch and audit', () => {
        const dir = mkdtempSync(join(tmpdir(), 'patrol-store-'))
        const dbPath = join(dir, 'nested', 'patrol.sqlite')
        try {
            const store = new PatrolStore(dbPath)
            expect(statSync(dbPath).mode & 0o777).toBe(0o600)
            store.recordRunStart('run-1', '2026-12-31T00:00:00.000Z', 'digest-1')
            store.upsertRepoSnapshot({
                runId: 'run-1',
                repo: 'CaoMeiYouRen/quote\'repo',
                ownerType: 'user',
                visibility: 'public',
                scope: 'alerts',
                updatedAt: '2026-12-20T00:00:00Z',
                pushedAt: null,
                sourceStatuses: [{ name: 'dependabot', kind: 'ok', state: 'ok', detail: 'ok' }],
                counts: { dependabot: 1 },
            })
            store.upsertObservation({
                repo: 'CaoMeiYouRen/quote\'repo',
                source: 'dependabot',
                alertNumber: 7,
                alertId: 'GHSA-1',
                fingerprint: 'fp-1',
                severity: 'high',
                state: 'open',
                present: true,
                changeKind: 'new',
                firstSeenAt: '2026-12-31T00:00:00.000Z',
                lastSeenAt: '2026-12-31T00:00:00.000Z',
                firstSeenRunId: 'run-1',
                lastSeenRunId: 'run-1',
            })
            store.upsertDispatchRecord({
                idempotencyKey: 'patrol:key:1',
                repo: 'CaoMeiYouRen/quote\'repo',
                source: 'dependabot',
                alertNumber: 7,
                project: null,
                visibility: 'public',
                disposition: 'fix-queued',
                priority: 0,
                urgent: false,
                importance: 7,
                maxAttempts: 2,
                priorityReason: 'patrol:high',
                changeKind: 'new',
                status: 'needs_mapping',
                payload: { idempotency_key: 'patrol:key:1' },
                createdAt: '2026-12-31T00:00:00.000Z',
                updatedAt: '2026-12-31T00:00:00.000Z',
                lastSeenRunId: 'run-1',
            })
            store.recordRunFinish('run-1', '2026-12-31T00:01:00.000Z', 'ok', { status: 'ok' })
            store.close()

            const reopened = new PatrolStore(dbPath)
            expect(reopened.getObservation('CaoMeiYouRen/quote\'repo', 'dependabot', 7)).toMatchObject({
                fingerprint: 'fp-1',
                present: true,
                firstSeenRunId: 'run-1',
            })
            expect(reopened.listRepoSnapshots('run-1')).toHaveLength(1)
            expect(reopened.listDispatchRecords()).toEqual([
                expect.objectContaining({
                    idempotencyKey: 'patrol:key:1',
                    urgent: false,
                    status: 'needs_mapping',
                    payload: { idempotency_key: 'patrol:key:1' },
                }),
            ])
            expect(reopened.getRun('run-1')).toMatchObject({
                status: 'ok',
                finishedAt: '2026-12-31T00:01:00.000Z',
                summary: { status: 'ok' },
            })
            expect(reopened.listAuditEvents('run-1').map((event) => event.eventType)).toEqual([
                'run_started',
                'run_finished',
            ])
            reopened.close()
        } finally {
            rmSync(dir, { recursive: true, force: true })
        }
    })

    it('closes only missing observations and keeps present/current alerts untouched', () => {
        const store = new PatrolStore(':memory:')
        const base = {
            repo: 'CaoMeiYouRen/demo',
            source: 'dependabot' as const,
            alertId: 'id',
            severity: 'high' as const,
            state: 'open' as const,
            present: true,
            changeKind: 'new',
            firstSeenAt: '2026-12-31T00:00:00.000Z',
            lastSeenAt: '2026-12-31T00:00:00.000Z',
            firstSeenRunId: 'run-1',
            lastSeenRunId: 'run-1',
        }
        store.upsertObservation({ ...base, alertNumber: 1, fingerprint: 'fp-1' })
        store.upsertObservation({ ...base, alertNumber: 2, fingerprint: 'fp-2' })
        const closed = store.markMissingObservationsClosed('run-2', 'CaoMeiYouRen/demo', 'dependabot', [2], '2026-12-31T01:00:00.000Z')
        expect(closed).toBe(1)
        expect(store.getObservation('CaoMeiYouRen/demo', 'dependabot', 1)).toMatchObject({
            present: false,
            changeKind: 'closed',
            lastSeenRunId: 'run-2',
        })
        expect(store.getObservation('CaoMeiYouRen/demo', 'dependabot', 2)).toMatchObject({ present: true })
        store.close()
    })
})
