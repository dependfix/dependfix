import { describe, expect, it } from 'vitest'
import { dispatchPatrolItems, resolveDispatchToken, stripTrailingSlashes } from './dispatch'
import { PatrolStore } from './store'
import type { PatrolRunReport, PatrolShadowItem } from './types'

const TOKEN = 'dispatch-secret-token'
const NOW = '2026-12-31T03:00:00.000Z'

function item(overrides: Partial<PatrolShadowItem> = {}): PatrolShadowItem {
    const idempotencyKey = overrides.idempotencyKey ?? 'patrol:CaoMeiYouRen/momei:dependabot:abc123'
    return {
        kind: 'alert',
        idempotencyKey,
        repo: 'CaoMeiYouRen/momei',
        ownerType: 'user',
        visibility: 'public',
        scope: 'alerts',
        source: 'dependabot',
        alertNumber: 7,
        alertId: 'GHSA-1',
        ruleOrPackage: 'demo-pkg',
        fingerprint: 'f'.repeat(64),
        severity: 'critical',
        state: 'open',
        change: 'new',
        disposition: 'fix-immediate',
        blocking: true,
        needsHuman: false,
        urgent: true,
        priority: 0,
        importance: 10,
        maxAttempts: 2,
        waiverAllowed: false,
        waiverReviewDays: null,
        reason: 'critical open alert must be fixed immediately; waivers are forbidden',
        mapping: { project: 'momei', needsMapping: false },
        dispatch: {
            project: 'momei',
            objective: 'Fix critical open alert in CaoMeiYouRen/momei',
            acceptance: ['tests pass'],
            context_ref: 'file:patrol/run/run-1.json',
            priority: 0,
            urgent: true,
            importance: 10,
            priority_reason: 'patrol critical',
            idempotency_key: idempotencyKey,
            max_attempts: 2,
            deadline_minutes: 0,
        },
        ...overrides,
    }
}

function report(items: PatrolShadowItem[]): PatrolRunReport {
    return {
        schemaVersion: 1,
        runId: 'run-1',
        startedAt: NOW,
        finishedAt: NOW,
        status: 'ok',
        configDigest: 'digest',
        owners: [{ login: 'CaoMeiYouRen', type: 'user' }],
        counts: {
            reposListed: 1,
            reposSelected: 1,
            reposExcluded: 0,
            publicSelected: 1,
            privateSelected: 0,
            alertsOpen: items.length,
            alertsDismissed: 0,
            newAlerts: items.length,
            changedAlerts: 0,
            unchangedAlerts: 0,
            closedAlerts: 0,
            sourceFailures: 0,
            shadowItems: items.length,
            needsMapping: 0,
        },
        excluded: { archived: 0, old: 0, fork: 0, disabled: 0, notAllowed: 0 },
        items,
        sourceFailures: [],
        errors: [],
    }
}

function record(store: PatrolStore, entry: PatrolShadowItem): void {
    if (!entry.dispatch) {
        return
    }
    store.upsertDispatchRecord({
        idempotencyKey: entry.idempotencyKey,
        repo: entry.repo,
        source: entry.source,
        alertNumber: entry.alertNumber ?? null,
        project: entry.dispatch.project,
        visibility: entry.visibility,
        disposition: entry.disposition,
        priority: entry.dispatch.priority,
        urgent: entry.dispatch.urgent,
        importance: entry.dispatch.importance,
        maxAttempts: entry.dispatch.max_attempts,
        priorityReason: entry.dispatch.priority_reason,
        changeKind: entry.change,
        status: entry.dispatch.project ? 'shadow_suggested' : 'needs_mapping',
        payload: entry.dispatch,
        createdAt: NOW,
        updatedAt: NOW,
        lastSeenRunId: 'run-1',
    })
}

describe('patrol dispatch wiring', () => {
    it('dispatches blocking mapped alerts once with a stable idempotency key and audit trail', async () => {
        const store = new PatrolStore(':memory:')
        const critical = item()
        const unmapped = item({
            idempotencyKey: 'patrol:CaoMeiYouRen/private-fixture:dependabot:def456',
            repo: 'CaoMeiYouRen/private-fixture',
            mapping: { project: null, needsMapping: true },
            dispatch: {
                ...item().dispatch!,
                project: null,
                idempotency_key: 'patrol:CaoMeiYouRen/private-fixture:dependabot:def456',
            },
        })
        const medium = item({
            idempotencyKey: 'patrol:CaoMeiYouRen/momei:dependabot:ghi789',
            alertNumber: 8,
            severity: 'medium',
            blocking: false,
            urgent: false,
            importance: 4,
            disposition: 'fix-optional',
            dispatch: {
                ...item().dispatch!,
                idempotency_key: 'patrol:CaoMeiYouRen/momei:dependabot:ghi789',
                urgent: false,
                importance: 4,
                priority_reason: 'patrol medium',
                max_attempts: 1,
            },
        })
        const entries = [critical, unmapped, medium]
        entries.forEach((entry) => record(store, entry))
        const calls: Array<{ url: string, init: RequestInit }> = []
        const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
            calls.push({ url: String(url), init: init ?? {} })
            return new Response(JSON.stringify({
                ok: true,
                task_id: 'tsk_dispatch_1',
                status: 'dispatched',
                replayed: false,
            }), { status: 200, headers: { 'content-type': 'application/json' } })
        }) as typeof fetch

        const summary = await dispatchPatrolItems(report(entries), store, {
            gatewayUrl: 'http://127.0.0.1:4318/',
            token: TOKEN,
            allowedProjects: ['caomei-auth', 'momei'],
            fetchImpl,
            now: () => new Date(NOW),
        })

        expect(summary).toEqual({
            considered: 1,
            dispatched: 1,
            replayed: 0,
            wouldDispatch: 0,
            alreadyDispatched: 0,
            skippedUnmapped: 1,
            skippedNonBlocking: 1,
            failed: 0,
            dryRun: false,
        })
        expect(calls).toHaveLength(1)
        expect(calls[0]?.url).toBe('http://127.0.0.1:4318/api/v1/dispatch')
        expect(calls[0]?.init.method).toBe('POST')
        expect((calls[0]?.init.headers as Record<string, string>).authorization).toBe(`Bearer ${TOKEN}`)
        const body = JSON.parse(String(calls[0]?.init.body)) as Record<string, unknown>
        expect(body).toMatchObject({
            project: 'momei',
            idempotency_key: critical.idempotencyKey,
            urgent: true,
            importance: 10,
            max_attempts: 2,
            context_ref: 'file:patrol/run/run-1.json',
        })
        expect(body.deadline_minutes).toBeUndefined()
        expect(store.getDispatchRecord(critical.idempotencyKey)).toMatchObject({ status: 'dispatched' })
        expect(store.listAuditEvents('run-1').map((event) => event.eventType)).toEqual(['dispatch_sent'])
        const audit = store.listAuditEvents('run-1')[0]?.detail as Record<string, unknown>
        expect(audit).toMatchObject({ idempotencyKey: critical.idempotencyKey, taskId: 'tsk_dispatch_1' })

        // 模拟下一轮 collector 对同一 idempotencyKey 的 upsert：已派发状态必须保留。
        record(store, critical)
        expect(store.getDispatchRecord(critical.idempotencyKey)).toMatchObject({
            status: 'dispatched',
            project: 'momei',
        })
        const second = await dispatchPatrolItems(report(entries), store, {
            gatewayUrl: 'http://127.0.0.1:4318',
            token: TOKEN,
            allowedProjects: ['caomei-auth', 'momei'],
            fetchImpl,
            now: () => new Date(NOW),
        })
        expect(second.alreadyDispatched).toBe(1)
        expect(second.dispatched).toBe(0)
        expect(calls).toHaveLength(1)
        store.close()
    })

    it('supports dispatch dry-run without HTTP writes', async () => {
        const store = new PatrolStore(':memory:')
        const critical = item()
        record(store, critical)
        let called = false
        const summary = await dispatchPatrolItems(report([critical]), store, {
            gatewayUrl: 'http://127.0.0.1:4318',
            token: TOKEN,
            dryRun: true,
            fetchImpl: (async () => {
                called = true
                return new Response('{}')
            }) as typeof fetch,
        })
        expect(summary).toMatchObject({ considered: 1, wouldDispatch: 1, dispatched: 0, failed: 0, dryRun: true })
        expect(called).toBe(false)
        expect(store.getDispatchRecord(critical.idempotencyKey)).toMatchObject({ status: 'shadow_suggested' })
        store.close()
    })

    it('records dispatch_failed and redacts tokens when the gateway rejects a dispatch', async () => {
        const store = new PatrolStore(':memory:')
        const critical = item()
        record(store, critical)
        const summary = await dispatchPatrolItems(report([critical]), store, {
            gatewayUrl: 'http://127.0.0.1:4318',
            token: TOKEN,
            fetchImpl: (async () => new Response(JSON.stringify({
                ok: false,
                error: { code: 'forbidden', message: `bad token ${TOKEN}` },
            }), { status: 403 })) as typeof fetch,
            now: () => new Date(NOW),
        })
        expect(summary.failed).toBe(1)
        expect(summary.dispatched).toBe(0)
        expect(store.getDispatchRecord(critical.idempotencyKey)).toMatchObject({ status: 'dispatch_failed' })
        const events = store.listAuditEvents('run-1')
        expect(events.map((event) => event.eventType)).toEqual(['dispatch_failed'])
        expect(JSON.stringify(events)).not.toContain(TOKEN)
        store.close()
    })

    it('resolves dispatch tokens from local-super-agent env names', () => {
        expect(resolveDispatchToken({})).toBeUndefined()
        expect(resolveDispatchToken({ GATEWAY_SUPERVISOR_TOKEN: 'supervisor' })).toBe('supervisor')
        expect(resolveDispatchToken({ GATEWAY_TOKEN: 'admin', GATEWAY_SUPERVISOR_TOKEN: 'supervisor' })).toBe('supervisor')
        expect(resolveDispatchToken({
            LOCAL_SUPER_AGENT_TOKEN: 'local',
            GATEWAY_SUPERVISOR_TOKEN: 'supervisor',
        })).toBe('local')
    })

    it('normalizes large trailing-slash gateway URLs without polynomial backtracking', async () => {
        const store = new PatrolStore(':memory:')
        const critical = item()
        record(store, critical)
        const calledUrls: string[] = []
        const fetchImpl = (async (url: string | URL | Request) => {
            calledUrls.push(String(url))
            return new Response(JSON.stringify({
                ok: true,
                task_id: 'tsk_slash_1',
                status: 'dispatched',
                replayed: false,
            }), { status: 200, headers: { 'content-type': 'application/json' } })
        }) as typeof fetch
        const trailingSlashes = '/'.repeat(100_000)
        const started = performance.now()
        const summary = await dispatchPatrolItems(report([critical]), store, {
            gatewayUrl: `http://127.0.0.1:4318${trailingSlashes}`,
            token: TOKEN,
            fetchImpl,
            now: () => new Date(NOW),
        })
        const elapsedMs = performance.now() - started

        expect(summary.dispatched).toBe(1)
        expect(calledUrls).toEqual(['http://127.0.0.1:4318/api/v1/dispatch'])
        expect(elapsedMs).toBeLessThan(1000)
        expect(stripTrailingSlashes('http://127.0.0.1:4318///')).toBe('http://127.0.0.1:4318')
        expect(stripTrailingSlashes('///')).toBe('')
        expect(stripTrailingSlashes('http://127.0.0.1:4318/path')).toBe('http://127.0.0.1:4318/path')

        // 攻击性输入：长斜杠串后接非斜杠字符，旧正则会反复尝试匹配末尾。
        const attack = `http://127.0.0.1:4318${'/'.repeat(100_000)}x`
        const attackStarted = performance.now()
        expect(stripTrailingSlashes(attack)).toBe(attack)
        expect(performance.now() - attackStarted).toBeLessThan(1000)
        store.close()
    })

    it('skips dispatch when the mapped project is not in the allowed project list', async () => {
        const store = new PatrolStore(':memory:')
        const critical = item()
        record(store, critical)
        let called = 0
        const summary = await dispatchPatrolItems(report([critical]), store, {
            gatewayUrl: 'http://127.0.0.1:4318',
            token: TOKEN,
            allowedProjects: ['caomei-auth'],
            fetchImpl: (async () => {
                called += 1
                return new Response('{}')
            }) as typeof fetch,
        })
        expect(summary.skippedUnmapped).toBe(1)
        expect(summary.considered).toBe(0)
        expect(called).toBe(0)
        expect(store.getDispatchRecord(critical.idempotencyKey)).toMatchObject({ status: 'shadow_suggested' })
        store.close()
    })
})
