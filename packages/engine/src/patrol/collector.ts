import { randomUUID } from 'node:crypto'
import type { FetchGateAlertsResult } from '../gate/fetch'
import type { GateAlert, GateSourceStatus } from '../gate/types'
import {
    alertFingerprint,
    alertIdempotencyKey,
    evaluateAlertPolicy,
    evaluateSourceFailurePolicy,
    patrolConfigDigest,
    sourceFailureFingerprint,
    sourceFailureIdempotencyKey,
} from './policy'
import { selectCandidateRepositories } from './repos'
import type { PatrolStore } from './store'
import {
    emptyPatrolRepoWaiverResult,
    patrolAlertKey,
    type PatrolObservedAlertMatch,
    type PatrolRepoWaiverResult,
    type PatrolWaivedAlertMatch,
} from './waivers'
import {
    emptyPatrolCounts,
    type PatrolChangeKind,
    type PatrolConfig,
    type PatrolDispatchSuggestion,
    type PatrolExcludedCounts,
    type PatrolMapping,
    type PatrolPolicyDecision,
    type PatrolRepoDescriptor,
    type PatrolRunCounts,
    type PatrolRunReport,
    type PatrolRunStatus,
    type PatrolSelectedRepo,
    type PatrolShadowItem,
    type PatrolSource,
    type PatrolSourceFailure,
} from './types'

export interface PatrolFetchAlertsOptions {
    codeScanningEnabled: boolean
}

export interface PatrolCollectorDeps {
    token: string
    listRepositories: (config: PatrolConfig, token: string) => Promise<PatrolRepoDescriptor[]>
    fetchAlerts: (repo: string, options: PatrolFetchAlertsOptions) => Promise<FetchGateAlertsResult>
    /** 仓库豁免评估（只读；缺省不加载豁免，fail-closed 视为无豁免）。 */
    loadWaivers?: (repo: string, alerts: readonly GateAlert[]) => Promise<PatrolRepoWaiverResult>
    now?: () => Date
    runId?: string
}

interface CollectContext {
    runId: string
    config: PatrolConfig
    contextRef: string
    store: PatrolStore
    now: () => Date
    deps: PatrolCollectorDeps
    counts: PatrolRunCounts
    items: PatrolShadowItem[]
    sourceFailures: PatrolSourceFailure[]
}

export async function runPatrolShadow(
    config: PatrolConfig,
    store: PatrolStore,
    deps: PatrolCollectorDeps,
): Promise<PatrolRunReport> {
    const now = deps.now ?? (() => new Date())
    const startedAt = now().toISOString()
    const runId = deps.runId ?? `patrol-${startedAt.replace(/[^0-9TZ]/g, '')}-${randomUUID().slice(0, 8)}`
    const configDigest = patrolConfigDigest(config)
    store.recordRunStart(runId, startedAt, configDigest)

    const counts = emptyPatrolCounts()
    let excluded: PatrolExcludedCounts = { archived: 0, old: 0, fork: 0, disabled: 0, notAllowed: 0 }
    const items: PatrolShadowItem[] = []
    const sourceFailures: PatrolSourceFailure[] = []
    const errors: string[] = []

    let repos: PatrolRepoDescriptor[]
    try {
        repos = await deps.listRepositories(config, deps.token)
    } catch (error) {
        const detail = redactSecret(error instanceof Error ? error.message : String(error), deps.token)
        errors.push(detail)
        const finishedAt = now().toISOString()
        const report = buildReport({
            runId,
            startedAt,
            finishedAt,
            status: 'failed',
            configDigest,
            config,
            counts,
            excluded,
            items,
            sourceFailures,
            errors,
        })
        store.recordRunFinish(runId, finishedAt, report.status, summaryOf(report))
        return report
    }

    counts.reposListed = repos.length
    const selection = selectCandidateRepositories(repos, {
        now: new Date(startedAt),
        maxAgeDays: config.maxAgeDays,
        includeForks: config.includeForks,
        includeDisabled: config.includeDisabled,
        ...(config.repos ? { repos: config.repos } : {}),
    })
    excluded = selection.excluded
    counts.reposSelected = selection.selected.length
    counts.reposExcluded = excluded.archived + excluded.old + excluded.fork + excluded.disabled + excluded.notAllowed
    counts.publicSelected = selection.selected.filter((repo) => repo.visibility === 'public').length
    counts.privateSelected = counts.reposSelected - counts.publicSelected

    const ctx: CollectContext = {
        runId,
        config,
        contextRef: `file:patrol/run/${runId}.json`,
        store,
        now,
        deps,
        counts,
        items,
        sourceFailures,
    }

    for (const repo of selection.selected) {
        await collectRepository(ctx, repo)
    }

    items.sort(compareItems)
    counts.shadowItems = items.length
    counts.needsMapping = items.filter((item) => item.mapping.needsMapping).length
    annotateSupersededByWaiver(store, runId, items, now().toISOString())
    const status: PatrolRunStatus = sourceFailures.length > 0 || errors.length > 0 ? 'partial' : 'ok'
    const finishedAt = now().toISOString()
    const report = buildReport({
        runId,
        startedAt,
        finishedAt,
        status,
        configDigest,
        config,
        counts,
        excluded,
        items,
        sourceFailures,
        errors,
    })
    store.recordRunFinish(runId, finishedAt, status, summaryOf(report))
    return report
}

async function collectRepository(ctx: CollectContext, repo: PatrolSelectedRepo): Promise<void> {
    const { config, deps, store, runId } = ctx
    const nowIso = ctx.now().toISOString()
    const expectedSources: PatrolSource[] = repo.scope === 'alerts' ? ['dependabot', 'code-scanning'] : ['dependabot']
    const mapping = resolveProjectMapping(config, repo.fullName)

    let result: FetchGateAlertsResult
    try {
        result = await deps.fetchAlerts(repo.fullName, {
            codeScanningEnabled: repo.scope === 'alerts',
        })
    } catch (error) {
        const detail = redactSecret(error instanceof Error ? error.message : String(error), deps.token)
        const statuses: GateSourceStatus[] = expectedSources.map((source) => ({
            name: source,
            kind: 'failure',
            state: 'collector-error',
            detail,
        }))
        store.upsertRepoSnapshot({
            runId,
            repo: repo.fullName,
            ownerType: repo.ownerType,
            visibility: repo.visibility,
            scope: repo.scope,
            updatedAt: repo.updatedAt,
            pushedAt: repo.pushedAt,
            sourceStatuses: statuses,
            counts: { error: true },
        })
        for (const source of expectedSources) {
            addSourceFailure(ctx, { repo, mapping, source, state: 'collector-error', detail, nowIso })
        }
        return
    }

    const statusesByName = new Map(result.sources.map((status) => [status.name, status]))
    const snapshotStatuses: GateSourceStatus[] = result.sources.map((status) => sanitizeStatus(status, deps.token))
    const okSources = new Set<PatrolSource>()

    for (const source of expectedSources) {
        const status = statusesByName.get(source)
        if (status?.kind === 'ok') {
            okSources.add(source)
            continue
        }
        const state = status?.state ?? 'missing-source-status'
        const detail = redactSecret(status?.detail ?? `missing status for expected source ${source}`, deps.token)
        if (!status) {
            snapshotStatuses.push({ name: source, kind: 'failure', state, detail })
        }
        addSourceFailure(ctx, { repo, mapping, source, state, detail, nowIso })
    }

    const collectedAlerts: GateAlert[] = []
    for (const source of expectedSources) {
        if (!okSources.has(source)) {
            continue
        }
        collectedAlerts.push(...result.alerts.filter((alert) => alert.source === source))
    }
    const waivers = await loadRepoWaivers(ctx, repo.fullName, collectedAlerts, nowIso)

    const sourceCounts: Record<string, number> = {}
    for (const source of expectedSources) {
        if (!okSources.has(source)) {
            continue
        }
        const alerts = result.alerts.filter((alert) => alert.source === source)
        sourceCounts[source] = alerts.length
        processAlerts(ctx, { repo, mapping, source, alerts, nowIso, waivers })
    }

    store.upsertRepoSnapshot({
        runId,
        repo: repo.fullName,
        ownerType: repo.ownerType,
        visibility: repo.visibility,
        scope: repo.scope,
        updatedAt: repo.updatedAt,
        pushedAt: repo.pushedAt,
        sourceStatuses: snapshotStatuses,
        counts: sourceCounts,
    })
}

async function loadRepoWaivers(
    ctx: CollectContext,
    repo: string,
    alerts: readonly GateAlert[],
    nowIso: string,
): Promise<PatrolRepoWaiverResult> {
    if (!ctx.deps.loadWaivers) {
        return emptyPatrolRepoWaiverResult()
    }
    let result: PatrolRepoWaiverResult
    try {
        result = await ctx.deps.loadWaivers(repo, alerts)
    } catch (error: unknown) {
        const detail = redactSecret(error instanceof Error ? error.message : String(error), ctx.deps.token)
        result = {
            ...emptyPatrolRepoWaiverResult(),
            warnings: [`waiver evaluation failed: ${detail}`],
        }
    }
    const warnings = result.warnings.map((warning) => redactSecret(warning, ctx.deps.token))
    result = { ...result, warnings }
    ctx.store.addAuditEvent(ctx.runId, 'waiver_evaluated', {
        repo,
        file: result.file,
        waived: result.waived.size,
        observed: result.observed.size,
        warnings: warnings.slice(0, 10),
    }, nowIso)
    return result
}

function processAlerts(ctx: CollectContext, input: {
    repo: PatrolSelectedRepo
    mapping: PatrolMapping
    source: PatrolSource
    alerts: GateAlert[]
    nowIso: string
    waivers: PatrolRepoWaiverResult
}): void {
    const { repo, mapping, source, alerts, nowIso, waivers } = input
    const { store, runId, contextRef } = ctx
    const currentNumbers: number[] = []

    for (const alert of alerts) {
        currentNumbers.push(alert.alertNumber)
        if (alert.state === 'open') {
            ctx.counts.alertsOpen += 1
        } else {
            ctx.counts.alertsDismissed += 1
        }
        const fingerprint = alertFingerprint(repo.fullName, alert)
        const existing = store.getObservation(repo.fullName, source, alert.alertNumber)
        const change = diffChange(existing?.present ?? false, existing?.fingerprint, fingerprint)
        if (change === 'new') {
            ctx.counts.newAlerts += 1
        } else if (change === 'changed') {
            ctx.counts.changedAlerts += 1
        } else {
            ctx.counts.unchangedAlerts += 1
        }
        store.upsertObservation({
            repo: repo.fullName,
            source,
            alertNumber: alert.alertNumber,
            alertId: alert.id,
            fingerprint,
            severity: alert.severity,
            state: alert.state,
            present: true,
            changeKind: change,
            firstSeenAt: existing?.firstSeenAt ?? nowIso,
            lastSeenAt: nowIso,
            firstSeenRunId: existing?.firstSeenRunId ?? runId,
            lastSeenRunId: runId,
        })

        const alertKey = patrolAlertKey(alert)
        const waiverMatch = waivers.waived.get(alertKey)
        const observeMatch = waiverMatch ? undefined : waivers.observed.get(alertKey)
        let decision: PatrolPolicyDecision
        if (waiverMatch) {
            decision = waivedDecision(waiverMatch)
        } else if (observeMatch) {
            decision = observedDecision(observeMatch)
        } else {
            decision = evaluateAlertPolicy(alert)
        }
        if (decision.blocking) {
            ctx.counts.blockingAlerts += 1
        }
        if (decision.disposition === 'waived') {
            ctx.counts.waivedAlerts += 1
        } else if (decision.disposition === 'observed') {
            ctx.counts.observedAlerts += 1
        }
        if (decision.disposition === 'record-only') {
            continue
        }
        const idempotencyKey = alertIdempotencyKey(repo.fullName, source, fingerprint)
        const waiverFields = waiverMatch
            ? {
                waiverId: waiverMatch.waiverId,
                waiverCategory: waiverMatch.category,
                waiverExpiresAt: waiverMatch.expiresAt,
                waiverFile: waiverMatch.file,
            }
            : {}
        const dispatch = decision.dispatchable
            ? buildDispatchSuggestion({
                contextRef,
                mapping,
                repo: repo.fullName,
                source,
                alertNumber: alert.alertNumber,
                severity: alert.severity,
                disposition: decision.disposition,
                decision,
                idempotencyKey,
            })
            : null
        ctx.items.push({
            kind: 'alert',
            idempotencyKey,
            repo: repo.fullName,
            ownerType: repo.ownerType,
            visibility: repo.visibility,
            scope: repo.scope,
            source,
            alertNumber: alert.alertNumber,
            alertId: alert.id,
            ...(alert.advisoryId ? { advisoryId: alert.advisoryId } : {}),
            ...(alert.packageName ? { packageName: alert.packageName } : {}),
            ...(ruleOrPackage(alert) ? { ruleOrPackage: ruleOrPackage(alert) } : {}),
            ...(alert.installedVersion ? { installedVersion: alert.installedVersion } : {}),
            ...(alert.patchedVersionAvailable !== undefined
                ? { patchedVersionAvailable: alert.patchedVersionAvailable }
                : {}),
            ...(alert.manifestPath ? { manifestPath: alert.manifestPath } : {}),
            ...(alert.locationPath ? { locationPath: alert.locationPath } : {}),
            fingerprint,
            severity: alert.severity,
            state: alert.state,
            change,
            disposition: decision.disposition,
            blocking: decision.blocking,
            needsHuman: needsHuman(decision.disposition),
            urgent: decision.urgent,
            priority: decision.priority,
            importance: decision.importance,
            maxAttempts: decision.maxAttempts,
            waiverAllowed: decision.waiverAllowed,
            waiverReviewDays: decision.waiverReviewDays,
            ...waiverFields,
            ...(observeMatch ? { observedBasis: [...observeMatch.basis] } : {}),
            reason: decision.reason,
            mapping,
            dispatch,
        })
        if (dispatch) {
            store.upsertDispatchRecord({
                idempotencyKey,
                repo: repo.fullName,
                source,
                alertNumber: alert.alertNumber,
                project: mapping.project,
                visibility: repo.visibility,
                disposition: decision.disposition,
                priority: decision.priority,
                urgent: decision.urgent,
                importance: decision.importance,
                maxAttempts: decision.maxAttempts,
                priorityReason: dispatch.priority_reason,
                changeKind: change,
                status: mapping.project ? 'shadow_suggested' : 'needs_mapping',
                payload: dispatch,
                createdAt: nowIso,
                updatedAt: nowIso,
                lastSeenRunId: runId,
            })
            if (change !== 'unchanged') {
                store.addAuditEvent(runId, 'dispatch_suggested', {
                    idempotencyKey,
                    repo: repo.fullName,
                    source,
                    alertNumber: alert.alertNumber,
                    disposition: decision.disposition,
                    change,
                }, nowIso)
            }
        }
    }

    const closed = store.markMissingObservationsClosed(runId, repo.fullName, source, currentNumbers, nowIso)
    if (closed > 0) {
        ctx.counts.closedAlerts += closed
        store.addAuditEvent(runId, 'alerts_closed', { repo: repo.fullName, source, closed }, nowIso)
    }
}

function addSourceFailure(ctx: CollectContext, input: {
    repo: PatrolSelectedRepo
    mapping: PatrolMapping
    source: PatrolSource
    state: string
    detail: string
    nowIso: string
}): void {
    const { repo, mapping, source, state, detail, nowIso } = input
    const fingerprint = sourceFailureFingerprint(repo.fullName, source, state)
    const idempotencyKey = sourceFailureIdempotencyKey(repo.fullName, source, state)
    const decision = evaluateSourceFailurePolicy(source, state)
    ctx.sourceFailures.push({ repo: repo.fullName, visibility: repo.visibility, source, state, detail })
    ctx.counts.sourceFailures += 1
    ctx.items.push({
        kind: 'source-failure',
        idempotencyKey,
        repo: repo.fullName,
        ownerType: repo.ownerType,
        visibility: repo.visibility,
        scope: repo.scope,
        source,
        fingerprint,
        severity: 'unknown',
        change: 'source-failure',
        disposition: decision.disposition,
        blocking: decision.blocking,
        needsHuman: true,
        urgent: decision.urgent,
        priority: decision.priority,
        importance: decision.importance,
        maxAttempts: decision.maxAttempts,
        waiverAllowed: decision.waiverAllowed,
        waiverReviewDays: decision.waiverReviewDays,
        reason: decision.reason,
        mapping,
        dispatch: null,
    })
    ctx.store.addAuditEvent(ctx.runId, 'source_failure', {
        repo: repo.fullName,
        source,
        state,
        detail,
    }, nowIso)
}

function waivedDecision(match: PatrolWaivedAlertMatch): PatrolPolicyDecision {
    return {
        disposition: 'waived',
        blocking: false,
        urgent: false,
        priority: 0,
        importance: 0,
        maxAttempts: 0,
        waiverAllowed: false,
        waiverReviewDays: null,
        dispatchable: false,
        reason: `waived by ${match.file}: ${match.waiverId} (${match.category}, expiresAt=${match.expiresAt})`,
    }
}

function observedDecision(match: PatrolObservedAlertMatch): PatrolPolicyDecision {
    return {
        disposition: 'observed',
        blocking: false,
        urgent: false,
        priority: 0,
        importance: 0,
        maxAttempts: 0,
        waiverAllowed: false,
        waiverReviewDays: null,
        dispatchable: false,
        reason: match.reason,
    }
}

/**
 * 对历史已派发记录做只读审计标注：当一条 dispatched 记录的告警集合已全部处于
 * 本轮 waived / observed 状态时，记录 `dispatch_superseded_by_waiver` 审计事件；
 * 不修改既有 dispatch_records 行。
 */
function annotateSupersededByWaiver(
    store: PatrolStore,
    runId: string,
    items: readonly PatrolShadowItem[],
    at: string,
): void {
    const inactiveKeys = new Set(items
        .filter((item) => item.disposition === 'waived' || item.disposition === 'observed')
        .map((item) => item.idempotencyKey))
    if (inactiveKeys.size === 0) {
        return
    }
    const alreadyAnnotated = new Set<string>()
    for (const event of store.listAuditEvents()) {
        if (event.eventType !== 'dispatch_superseded_by_waiver') {
            continue
        }
        const detail = event.detail as { idempotencyKey?: unknown } | null
        if (detail && typeof detail.idempotencyKey === 'string') {
            alreadyAnnotated.add(detail.idempotencyKey)
        }
    }
    for (const record of store.listDispatchRecords()) {
        if (record.status !== 'dispatched' || alreadyAnnotated.has(record.idempotencyKey)) {
            continue
        }
        const alertKeys = dispatchedAlertKeys(record)
        if (alertKeys.length === 0 || !alertKeys.every((key) => inactiveKeys.has(key))) {
            continue
        }
        alreadyAnnotated.add(record.idempotencyKey)
        store.addAuditEvent(runId, 'dispatch_superseded_by_waiver', {
            idempotencyKey: record.idempotencyKey,
            repo: record.repo,
            project: record.project,
            alertCount: alertKeys.length,
            alertKeys,
        }, at)
    }
}

function dispatchedAlertKeys(record: {
    idempotencyKey: string
    payload: unknown
}): string[] {
    const payload = record.payload
    if (payload && typeof payload === 'object') {
        const aggregate = (payload as { aggregate?: unknown }).aggregate
        if (aggregate && typeof aggregate === 'object') {
            const keys = (aggregate as { alertKeys?: unknown }).alertKeys
            if (Array.isArray(keys)) {
                return keys.filter((key): key is string => typeof key === 'string')
            }
        }
    }
    return record.idempotencyKey.startsWith('patrol:batch:') ? [] : [record.idempotencyKey]
}

function diffChange(present: boolean, existingFingerprint: string | undefined, fingerprint: string): PatrolChangeKind {
    if (!present || !existingFingerprint) {
        return 'new'
    }
    return existingFingerprint === fingerprint ? 'unchanged' : 'changed'
}

function needsHuman(disposition: PatrolPolicyDecision['disposition']): boolean {
    return disposition === 'needs-review' || disposition === 'waiver-candidate'
}

function ruleOrPackage(alert: GateAlert): string | undefined {
    return alert.source === 'dependabot' ? (alert.packageName ?? alert.id) : (alert.ruleId ?? alert.id)
}

export function resolveProjectMapping(config: PatrolConfig, repoFullName: string): PatrolMapping {
    const repoName = repoFullName.split('/')[1] ?? repoFullName
    const wantedFull = repoFullName.toLowerCase()
    const wantedName = repoName.toLowerCase()
    for (const [key, value] of Object.entries(config.projects)) {
        if (key.toLowerCase() === wantedFull && value.trim()) {
            return { project: value.trim(), needsMapping: false }
        }
    }
    const bareMatches = Object.entries(config.projects).filter(([key, value]) =>
        !key.includes('/') && key.toLowerCase() === wantedName && Boolean(value.trim()))
    if (bareMatches.length === 1) {
        return { project: bareMatches[0][1].trim(), needsMapping: false }
    }
    const known = config.knownProjects.find((candidate) => candidate.toLowerCase() === wantedName)
    if (known) {
        return { project: known, needsMapping: false }
    }
    return { project: null, needsMapping: true }
}

function buildDispatchSuggestion(input: {
    contextRef: string
    mapping: PatrolMapping
    repo: string
    source: PatrolSource
    alertNumber: number
    severity: GateAlert['severity']
    disposition: PatrolPolicyDecision['disposition']
    decision: PatrolPolicyDecision
    idempotencyKey: string
}): PatrolDispatchSuggestion {
    const priorityReason = `patrol:${input.disposition}:${input.severity} ${input.source} on ${input.repo}#${input.alertNumber}; ${input.decision.reason}`.slice(0, 500)
    return {
        project: input.mapping.project,
        objective: `按 dependfix 规则处置 ${input.repo} 的 ${input.source} 告警 #${input.alertNumber}（${input.severity}，${input.disposition}）并给出可核验 report`,
        acceptance: acceptanceFor(input.disposition),
        context_ref: input.contextRef,
        priority: input.decision.priority,
        urgent: input.decision.urgent,
        importance: input.decision.importance,
        priority_reason: priorityReason,
        idempotency_key: input.idempotencyKey,
        max_attempts: input.decision.maxAttempts,
        deadline_minutes: 0,
    }
}

function acceptanceFor(disposition: PatrolPolicyDecision['disposition']): string[] {
    switch (disposition) {
        case 'fix-immediate':
            return [
                '核实告警并执行真实修复（Critical 禁止任何 waiver）',
                '运行所需质量门并保留证据',
                '通过 report 回执修复结果或 needs_human 原因',
            ]
        case 'fix-queued':
            return [
                '核实告警并优先修复，不得在有修复方案时登记 waiver',
                '运行所需质量门并保留证据',
                '通过 report 回执修复结果或 needs_human 原因',
            ]
        case 'fix-optional':
            return [
                '评估可行修复；可修复则提交修复，否则记录原因',
                '不阻塞交付；通过 report 记录结论',
            ]
        case 'waiver-candidate':
            return [
                '核实上游确实没有可用修复版本并附证据',
                '仅提交临时 waiver 候选（60 天复核期，须人工确认，不得自动续期）',
                '通过 report 记录复核到期与维护人',
            ]
        case 'needs-review':
            return [
                '核对告警状态与证据，必要时转人工决策',
                '不得静默忽略或对 Critical 使用 waiver',
                '通过 report 记录结论',
            ]
        default:
            return ['核对告警并按 dependfix 规则记录结论']
    }
}

function sanitizeStatus(status: GateSourceStatus, token: string): GateSourceStatus {
    return {
        ...status,
        detail: redactSecret(status.detail, token),
    }
}

function redactSecret(text: string, secret: string): string {
    if (!secret) {
        return text
    }
    return text.split(secret).join('[redacted]')
}

function compareItems(a: PatrolShadowItem, b: PatrolShadowItem): number {
    return Number(b.urgent) - Number(a.urgent)
        || b.importance - a.importance
        || a.repo.localeCompare(b.repo)
        || a.source.localeCompare(b.source)
        || (a.alertNumber ?? 0) - (b.alertNumber ?? 0)
}

function buildReport(input: {
    runId: string
    startedAt: string
    finishedAt: string
    status: PatrolRunStatus
    configDigest: string
    config: PatrolConfig
    counts: PatrolRunCounts
    excluded: PatrolExcludedCounts
    items: PatrolShadowItem[]
    sourceFailures: PatrolSourceFailure[]
    errors: string[]
}): PatrolRunReport {
    const {
        runId,
        startedAt,
        finishedAt,
        status,
        configDigest,
        config,
        counts,
        excluded,
        items,
        sourceFailures,
        errors,
    } = input
    return {
        schemaVersion: 1,
        runId,
        startedAt,
        finishedAt,
        status,
        configDigest,
        owners: config.owners,
        counts,
        excluded,
        items,
        sourceFailures,
        errors,
    }
}

function summaryOf(report: PatrolRunReport): unknown {
    return {
        status: report.status,
        counts: report.counts,
        excluded: report.excluded,
        errors: report.errors,
        sourceFailures: report.sourceFailures.length,
    }
}

