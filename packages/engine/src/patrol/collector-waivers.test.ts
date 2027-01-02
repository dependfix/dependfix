import { describe, expect, it, vi } from 'vitest'
import type { GateAlert, GateSourceStatus } from '../gate/types'
import { runPatrolShadow, type PatrolCollectorDeps } from './collector'
import { dispatchPatrolItems } from './dispatch'
import { PatrolStore } from './store'
import type { PatrolConfig, PatrolRepoDescriptor } from './types'
import {
    evaluatePatrolRepoWaivers,
    LEGACY_EXEMPTIONS_RELATIVE_PATH,
    type PatrolWaiverReader,
} from './waivers'

const NOW = new Date('2027-01-02T04:00:00.000Z')
const TOKEN = 'fixture-secret-token'
const CAOMEI_TAR_ALERTS = [
    388, 393, 394, 395, 396, 397, 398, 399, 400, 402, 403, 404, 405,
    407, 408, 409, 410, 411, 418, 419, 420,
]
const CAOMEI_ALL_ALERTS = [20, ...CAOMEI_TAR_ALERTS, 425, 431, 432]

function ghsaFor(n: number): string {
    return `GHSA-${String(n).padStart(4, '0')}-aaaa-bbbb`
}

const config: PatrolConfig = {
    owners: [{ login: 'CaoMeiYouRen', type: 'user' }],
    maxAgeDays: 365,
    includeForks: false,
    includeDisabled: false,
    knownProjects: ['caomei-auth', 'momei'],
    projects: {
        'CaoMeiYouRen/caomei-auth': 'caomei-auth',
        'CaoMeiYouRen/momei': 'momei',
    },
}

function repo(fullName: string): PatrolRepoDescriptor {
    return {
        fullName,
        ownerType: 'user',
        visibility: 'public',
        archived: false,
        disabled: false,
        fork: false,
        updatedAt: '2026-12-20T00:00:00Z',
        pushedAt: '2026-12-25T00:00:00Z',
    }
}

function readerFromFiles(files: Record<string, string | Buffer>): PatrolWaiverReader {
    return async (path) => {
        const content = files[path]
        if (content === undefined) {
            return { status: 'missing' }
        }
        return { status: 'ok', bytes: Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8') }
    }
}

function legacyCaomeiExemptions(overrides: { expiresAt?: string } = {}): Record<string, unknown> {
    return {
        version: 1,
        exemptions: [
            {
                source: 'code-scanning',
                alertNumber: 20,
                ruleId: 'js/insufficient-password-hash',
                path: 'server/utils/oauth-client-view.ts',
                category: 'false-positive',
                reason: 'manual dismiss false positive',
                tracking: 'docs/design/governance/2026-11-05-codeql-20-review.md',
                expiresAt: '2027-05-31',
            },
            ...CAOMEI_TAR_ALERTS.map((alertNumber) => ({
                source: 'dependabot',
                alertNumber,
                ghsaId: ghsaFor(alertNumber),
                package: 'tar',
                category: 'no-fix',
                reason: 'no compatible upstream fix',
                tracking: 'docs/design/governance/2026-12-07-tar-exemption-review.md',
                expiresAt: overrides.expiresAt ?? '2027-03-31',
            })),
            {
                source: 'dependabot',
                alertNumber: 425,
                ghsaId: 'GHSA-wp8c-jm64-5g84',
                package: 'parse5',
                category: 'hard-fix',
                reason: 'CJS chain blocked',
                tracking: 'docs/design/governance/2026-12-22-dependency-security-fix.md',
                expiresAt: overrides.expiresAt ?? '2027-03-31',
            },
            {
                source: 'dependabot',
                alertNumber: 431,
                ghsaId: 'GHSA-42h4-gpjh-8xhf',
                package: 'domutils',
                category: 'hard-fix',
                reason: 'cheerio incompatible',
                tracking: 'docs/design/governance/2026-12-30-domutils.md',
                expiresAt: overrides.expiresAt ?? '2027-03-31',
            },
            {
                source: 'dependabot',
                alertNumber: 432,
                ghsaId: 'GHSA-67qx-9g9r-35qr',
                package: 'domutils',
                category: 'hard-fix',
                reason: 'cheerio incompatible',
                tracking: 'docs/design/governance/2026-12-30-domutils.md',
                expiresAt: overrides.expiresAt ?? '2027-03-31',
            },
        ],
    }
}

function caomeiAlerts(): GateAlert[] {
    return CAOMEI_ALL_ALERTS.map((alertNumber): GateAlert => {
        if (alertNumber === 20) {
            return {
                source: 'code-scanning',
                alertNumber: 20,
                state: 'dismissed',
                severity: 'high',
                id: 'js/insufficient-password-hash',
                ruleId: 'js/insufficient-password-hash',
                locationPath: 'server/utils/oauth-client-view.ts',
                dismissedReason: 'false positive',
            }
        }
        const isDomutils = alertNumber === 431 || alertNumber === 432
        const isParse5 = alertNumber === 425
        let advisoryId = ghsaFor(alertNumber)
        if (isDomutils) {
            advisoryId = alertNumber === 431 ? 'GHSA-42h4-gpjh-8xhf' : 'GHSA-67qx-9g9r-35qr'
        }
        let packageName = 'tar'
        if (isDomutils) {
            packageName = 'domutils'
        } else if (isParse5) {
            packageName = 'parse5'
        }
        let installedVersion = '7.4.0'
        if (isDomutils) {
            installedVersion = '3.2.2'
        } else if (isParse5) {
            installedVersion = '7.3.0'
        }
        return {
            source: 'dependabot',
            alertNumber,
            state: 'open',
            severity: 'high',
            id: `GHSA-${alertNumber}`,
            advisoryId,
            packageName,
            packageEcosystem: 'npm',
            manifestPath: 'pnpm-lock.yaml',
            scope: 'runtime',
            installedVersion,
            patchedVersionAvailable: true,
        }
    })
}

function momeiWaiverFile(overrides: { expiresAt?: string } = {}): Record<string, unknown> {
    const expiresAt = overrides.expiresAt ?? '2027-03-31'
    return {
        schemaVersion: 2,
        waivers: [
            {
                source: 'dependabot',
                id: 'momei-allow-ghsa-42h4-gpjh-8xhf-domutils',
                ecosystem: 'npm',
                package: 'domutils',
                advisory: { ghsa: 'GHSA-42h4-gpjh-8xhf', cve: 'CVE-2026-145165' },
                scope: 'runtime',
                manifestPath: 'pnpm-lock.yaml',
                installedVersion: '3.2.2',
                category: 'mitigated',
                reason: 'parent chain incompatible with domutils 4.x',
                compensatingControls: ['4.x chain override to 4.1.2'],
                owner: 'CaoMeiYouRen',
                ticket: 'docs/design/governance/2026-12-23-domutils-allowlist-exception.md',
                approvedBy: 'CaoMeiYouRen',
                approvedAt: '2026-12-30',
                reviewBy: '2027-03-31',
                expiresAt,
            },
            {
                source: 'dependabot',
                id: 'momei-allow-ghsa-67qx-9g9r-35qr-domutils',
                ecosystem: 'npm',
                package: 'domutils',
                advisory: { ghsa: 'GHSA-67qx-9g9r-35qr', cve: 'CVE-2026-145164' },
                scope: 'runtime',
                manifestPath: 'pnpm-lock.yaml',
                installedVersion: '3.2.2',
                category: 'mitigated',
                reason: 'getFeed path not reachable',
                compensatingControls: ['getFeed not called'],
                owner: 'CaoMeiYouRen',
                ticket: 'docs/design/governance/2026-12-23-domutils-allowlist-exception.md',
                approvedBy: 'CaoMeiYouRen',
                approvedAt: '2026-12-30',
                reviewBy: '2027-03-31',
                expiresAt,
            },
            {
                source: 'code-scanning',
                id: 'momei-exc-43',
                ruleId: 'js/bad-tag-filter',
                location: 'scripts/docs/check-doc-markers.mjs',
                alertNumber: 43,
                category: 'false-positive',
                reason: 'doc lint detector not an HTML filter',
                owner: 'CaoMeiYouRen',
                ticket: 'docs/design/governance/2026-11-03-release-security-gate-dismissed-fail-closed.md',
                approvedBy: 'CaoMeiYouRen',
                approvedAt: '2026-12-30',
                reviewBy: '2027-05-15',
                expiresAt: '2027-05-15',
            },
        ],
    }
}

function momeiAlerts(): GateAlert[] {
    const domutils = (alertNumber: number, ghsa: string): GateAlert => ({
        source: 'dependabot',
        alertNumber,
        state: 'open',
        severity: 'high',
        id: ghsa,
        advisoryId: ghsa,
        packageName: 'domutils',
        packageEcosystem: 'npm',
        manifestPath: 'pnpm-lock.yaml',
        scope: 'runtime',
        installedVersion: '3.2.2',
        patchedVersionAvailable: true,
    })
    const dismissedTestAlert = (alertNumber: number): GateAlert => ({
        source: 'code-scanning',
        alertNumber,
        state: 'dismissed',
        severity: 'high',
        id: 'js/incomplete-multi-character-sanitization',
        ruleId: 'js/incomplete-multi-character-sanitization',
        locationPath: 'tests/modules/ui-library-guard-helpers.ts',
        classifications: ['test'],
        dismissedReason: 'used in tests',
    })
    return [
        domutils(319, 'GHSA-42h4-gpjh-8xhf'),
        domutils(320, 'GHSA-67qx-9g9r-35qr'),
        {
            source: 'code-scanning',
            alertNumber: 43,
            state: 'dismissed',
            severity: 'high',
            id: 'js/bad-tag-filter',
            ruleId: 'js/bad-tag-filter',
            locationPath: 'scripts/docs/check-doc-markers.mjs',
            classifications: ['documentation'],
            dismissedReason: 'false positive',
        },
        dismissedTestAlert(39),
        dismissedTestAlert(40),
        dismissedTestAlert(41),
        dismissedTestAlert(42),
        {
            source: 'dependabot',
            alertNumber: 500,
            state: 'open',
            severity: 'high',
            id: 'GHSA-unwaived',
            advisoryId: 'GHSA-unwaived',
            packageName: 'tar',
            packageEcosystem: 'npm',
            manifestPath: 'pnpm-lock.yaml',
            scope: 'runtime',
            installedVersion: '7.4.0',
            patchedVersionAvailable: true,
        },
    ]
}

const okSources: GateSourceStatus[] = [
    { name: 'dependabot', kind: 'ok', state: 'ok', detail: 'ok' },
    { name: 'code-scanning', kind: 'ok', state: 'ok', detail: 'ok' },
]

function collectorDeps(
    repoName: string,
    alerts: GateAlert[],
    loadWaivers?: PatrolCollectorDeps['loadWaivers'],
): PatrolCollectorDeps {
    return {
        token: TOKEN,
        runId: 'run-1',
        now: () => NOW,
        listRepositories: async () => [repo(repoName)],
        fetchAlerts: async () => ({ alerts, sources: okSources }),
        ...(loadWaivers ? { loadWaivers } : {}),
    }
}

describe('patrol collector waiver integration', () => {
    it('does not dispatch caomei-auth 25 legacy-exempted alerts and records waived counts/audit', async () => {
        const store = new PatrolStore(':memory:')
        const reader = readerFromFiles({
            [LEGACY_EXEMPTIONS_RELATIVE_PATH]: JSON.stringify(legacyCaomeiExemptions()),
        })
        const report = await runPatrolShadow(config, store, collectorDeps(
            'CaoMeiYouRen/caomei-auth',
            caomeiAlerts(),
            (repoName, alerts) => evaluatePatrolRepoWaivers({ repo: repoName, alerts, reader, now: NOW }),
        ))
        expect(report.counts).toMatchObject({
            alertsOpen: 24,
            alertsDismissed: 1,
            shadowItems: 25,
            blockingAlerts: 0,
            waivedAlerts: 25,
            observedAlerts: 0,
        })
        expect(report.items.every((item) => item.disposition === 'waived')).toBe(true)
        expect(report.items.every((item) => item.blocking === false && item.dispatch === null)).toBe(true)
        expect(report.items.every((item) => item.waiverId && item.waiverCategory && item.waiverExpiresAt)).toBe(true)
        expect(store.listAuditEvents('run-1').map((event) => event.eventType))
            .toEqual(expect.arrayContaining(['waiver_evaluated']))

        const fetchImpl = vi.fn()
        const dispatchSummary = await dispatchPatrolItems(report, store, {
            gatewayUrl: 'http://127.0.0.1:4318',
            token: TOKEN,
            fetchImpl: fetchImpl as unknown as typeof fetch,
            now: () => new Date(NOW),
        })
        expect(dispatchSummary).toMatchObject({ considered: 0, dispatched: 0, wouldDispatch: 0, failed: 0 })
        expect(fetchImpl).not.toHaveBeenCalled()
        store.close()
    })

    it('restores blocking dispatch when exemptions expire and only dispatches unexempted alerts', async () => {
        const store = new PatrolStore(':memory:')
        const reader = readerFromFiles({
            [LEGACY_EXEMPTIONS_RELATIVE_PATH]: JSON.stringify(legacyCaomeiExemptions({ expiresAt: '2026-12-31' })),
        })
        const report = await runPatrolShadow(config, store, collectorDeps(
            'CaoMeiYouRen/caomei-auth',
            caomeiAlerts(),
            (repoName, alerts) => evaluatePatrolRepoWaivers({ repo: repoName, alerts, reader, now: NOW }),
        ))
        expect(report.counts).toMatchObject({ blockingAlerts: 24, waivedAlerts: 1, observedAlerts: 0 })
        const blockingRefs = report.items
            .filter((item) => item.blocking)
            .map((item) => `${item.source}#${item.alertNumber}`)
        expect(blockingRefs).toHaveLength(24)
        expect(blockingRefs).not.toContain('code-scanning#20')

        const bodies: Array<Record<string, unknown>> = []
        const dispatchSummary = await dispatchPatrolItems(report, store, {
            gatewayUrl: 'http://127.0.0.1:4318',
            token: TOKEN,
            fetchImpl: (async (_url: string | URL | Request, init?: RequestInit) => {
                bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>)
                return new Response(JSON.stringify({
                    ok: true, task_id: 'tsk_expired', status: 'dispatched', replayed: false,
                }), { status: 200 })
            }) as typeof fetch,
            now: () => new Date(NOW),
        })
        expect(dispatchSummary).toMatchObject({ considered: 24, dispatched: 1 })
        expect(bodies).toHaveLength(1)
        expect(String(bodies[0]?.objective)).toContain('本轮 24 条阻塞级告警')
        expect(String(bodies[0]?.objective)).not.toContain('#20 ')
        store.close()
    })

    it('fails closed when waiver loading throws and still dispatches blocking alerts', async () => {
        const store = new PatrolStore(':memory:')
        const alerts: GateAlert[] = [{
            source: 'dependabot',
            alertNumber: 431,
            state: 'open',
            severity: 'high',
            id: 'GHSA-42h4-gpjh-8xhf',
            advisoryId: 'GHSA-42h4-gpjh-8xhf',
            packageName: 'domutils',
            packageEcosystem: 'npm',
            manifestPath: 'pnpm-lock.yaml',
            scope: 'runtime',
            installedVersion: '3.2.2',
            patchedVersionAvailable: true,
        }]
        const report = await runPatrolShadow(config, store, collectorDeps(
            'CaoMeiYouRen/caomei-auth',
            alerts,
            async () => { throw new Error('remote waiver read exploded') },
        ))
        expect(report.counts).toMatchObject({ blockingAlerts: 1, waivedAlerts: 0 })
        expect(report.items[0]).toMatchObject({ disposition: 'fix-queued', blocking: true })
        const audit = store.listAuditEvents('run-1')
        expect(audit.map((event) => event.eventType)).toEqual(expect.arrayContaining(['waiver_evaluated']))
        expect(JSON.stringify(audit)).toContain('remote waiver read exploded')
        store.close()
    })

    it('keeps momei v0.2 mitigated/false-positive/observe non-blocking while dispatching unwaived alerts', async () => {
        const store = new PatrolStore(':memory:')
        const reader = readerFromFiles({
            '.github/dependfix-waivers.json': JSON.stringify(momeiWaiverFile()),
        })
        const report = await runPatrolShadow(config, store, collectorDeps(
            'CaoMeiYouRen/momei',
            momeiAlerts(),
            (repoName, alerts) => evaluatePatrolRepoWaivers({ repo: repoName, alerts, reader, now: NOW }),
        ))
        expect(report.counts).toMatchObject({
            waivedAlerts: 3,
            observedAlerts: 4,
            blockingAlerts: 1,
        })
        const waivedRefs = report.items.filter((item) => item.disposition === 'waived')
            .map((item) => `${item.source}#${item.alertNumber}`).sort()
        expect(waivedRefs).toEqual(['code-scanning#43', 'dependabot#319', 'dependabot#320'])
        const observedRefs = report.items.filter((item) => item.disposition === 'observed')
            .map((item) => `${item.source}#${item.alertNumber}`).sort()
        expect(observedRefs).toEqual(['code-scanning#39', 'code-scanning#40', 'code-scanning#41', 'code-scanning#42'])
        const blockingRefs = report.items.filter((item) => item.blocking)
            .map((item) => `${item.source}#${item.alertNumber}`)
        expect(blockingRefs).toEqual(['dependabot#500'])

        const bodies: Array<Record<string, unknown>> = []
        const summary = await dispatchPatrolItems(report, store, {
            gatewayUrl: 'http://127.0.0.1:4318',
            token: TOKEN,
            fetchImpl: (async (_url: string | URL | Request, init?: RequestInit) => {
                bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>)
                return new Response(JSON.stringify({
                    ok: true, task_id: 'tsk_momei', status: 'dispatched', replayed: false,
                }), { status: 200 })
            }) as typeof fetch,
            now: () => new Date(NOW),
        })
        expect(summary).toMatchObject({ considered: 1, dispatched: 1 })
        expect(bodies).toHaveLength(1)
        expect(String(bodies[0]?.objective)).toContain('#500')
        expect(String(bodies[0]?.objective)).not.toContain('#319')
        expect(String(bodies[0]?.objective)).not.toContain('#43')
        store.close()
    })

    it('annotates historical dispatched records superseded by waiver without modifying them', async () => {
        const store = new PatrolStore(':memory:')
        const reader = readerFromFiles({
            [LEGACY_EXEMPTIONS_RELATIVE_PATH]: JSON.stringify(legacyCaomeiExemptions()),
        })
        // 预置历史 batch dispatched 记录（25 条告警现在都已豁免）
        const alerts = caomeiAlerts()
        const reportBefore = await runPatrolShadow(config, store, collectorDeps(
            'CaoMeiYouRen/caomei-auth', alerts,
        ))
        expect(reportBefore.counts.blockingAlerts).toBe(25)
        const historicalKeys = reportBefore.items.map((item) => item.idempotencyKey)
        const batchKey = 'patrol:batch:caomei-auth:historical'
        store.upsertDispatchRecord({
            idempotencyKey: batchKey,
            repo: 'CaoMeiYouRen/caomei-auth',
            source: 'dependabot',
            alertNumber: null,
            project: 'caomei-auth',
            visibility: 'public',
            disposition: 'fix-queued',
            priority: 0,
            urgent: false,
            importance: 7,
            maxAttempts: 2,
            priorityReason: 'historical batch',
            changeKind: 'new',
            status: 'dispatched',
            payload: { aggregate: { alertKeys: historicalKeys } },
            createdAt: '2027-01-01T04:00:00.000Z',
            updatedAt: '2027-01-01T04:00:00.000Z',
            lastSeenRunId: 'run-historical',
        })
        const storedBefore = store.getDispatchRecord(batchKey)
        expect(storedBefore).toMatchObject({ status: 'dispatched', updatedAt: '2027-01-01T04:00:00.000Z' })

        // 下一轮告警豁免生效
        const runId = 'run-waived'
        const reportAfter = await runPatrolShadow(config, store, {
            ...collectorDeps(
                'CaoMeiYouRen/caomei-auth',
                alerts,
                (repoName, repoAlerts) => evaluatePatrolRepoWaivers({ repo: repoName, alerts: repoAlerts, reader, now: NOW }),
            ),
            runId,
        })
        expect(reportAfter.counts).toMatchObject({ blockingAlerts: 0, waivedAlerts: 25 })
        const auditEvents = store.listAuditEvents(runId)
        const superseded = auditEvents.filter((event) => event.eventType === 'dispatch_superseded_by_waiver')
        expect(superseded).toHaveLength(1)
        expect(superseded[0]?.detail).toMatchObject({
            idempotencyKey: batchKey,
            repo: 'CaoMeiYouRen/caomei-auth',
            alertCount: 25,
        })
        // 既有 dispatch 记录保持原样（未被修改为 waived/superseded 状态）
        expect(store.getDispatchRecord(batchKey)).toEqual(storedBefore)
        store.close()
    })

    it('records waiver_evaluated for every repo when loader runs and redacts tokens in warnings', async () => {
        const store = new PatrolStore(':memory:')
        const report = await runPatrolShadow(config, store, collectorDeps(
            'CaoMeiYouRen/caomei-auth',
            caomeiAlerts().slice(0, 1),
            async () => ({
                waived: new Map(),
                observed: new Map(),
                file: { kind: 'none', path: null, status: 'missing', validEntries: 0, invalidEntries: 0 },
                warnings: [`remote read failed with token ${TOKEN}`],
            }),
        ))
        expect(report.counts.blockingAlerts).toBe(1)
        const events = store.listAuditEvents('run-1')
        expect(events.map((event) => event.eventType)).toEqual(expect.arrayContaining(['waiver_evaluated']))
        expect(JSON.stringify(events)).not.toContain(TOKEN)
        expect(JSON.stringify(events)).toContain('[redacted]')
        store.close()
    })
})
