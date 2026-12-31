import type {
    AlertsTruncatedBySeverity,
    NormalizedSecurityAlert,
    ObserveBasis,
    WaiverFileRecord,
    WaiverMatchRecord,
    WaiverObservedRecord,
    WaiverReport,
} from '@dependfix/core'
import type { RepoV1WaiverEntry } from './validate-v02'
import type { WaiverFileReadResult } from './read'
import { evaluateRepoV1Entries, type WaiverAlertView } from './matcher'
import { evaluateTestOnlyObserve, type TestOnlyObserveMatch } from './observe'

export interface WaiverEvaluationCounts {
    openAlertsRaw: number
    dismissedAlertsRaw: number
    inScopeAlerts: number
    alertsWaived: number
    alertsWaivedBySeverity?: AlertsTruncatedBySeverity
    /** 范围外 observe 告警数（test-only observe，非豁免） */
    observedAlerts: number
    observedOutOfScope: number
    expiredWaiverEntries: number
    reExposedAlerts: number
    invalidWaiverFiles: number
    invalidWaiverEntries: number
    duplicateWaiverMatches: number
    unusedWaiverEntries: number
    reviewDueEntries: number
}

export interface WaiverEvaluationResult {
    /** 更新过 expired/reviewDue 的文件记录（可直接并入 WaiverReport.files） */
    record: WaiverFileRecord
    counts: WaiverEvaluationCounts
    matches: WaiverMatchRecord[]
    observed: WaiverObservedRecord[]
}

/**
 * 评估单个仓库的豁免文件与告警（report 模式只统计 / 标注，不剔除告警）。
 *
 * v0.1 / v0.2 共用 engine/waivers 匹配核心：
 * - schemaVersion 1 保持 Dependabot-only 语义；
 * - schemaVersion 2 支持 Dependabot + Code Scanning（ruleId + location 精确匹配）与 open/dismissed category 绑定；
 * - test-only observe（固定内置，非豁免）单独计数 / 出明细，critical / unknown 永不 observe；
 * - 仅 high 可命中有效豁免；过期条目失效；命中过期条目的告警记 reExposedAlerts。
 */
export function evaluateWaivers(params: {
    file: WaiverFileReadResult
    rawAlerts: readonly NormalizedSecurityAlert[]
    inScopeAlerts: readonly NormalizedSecurityAlert[]
    /** waiver 评估专用 open+dismissed 只读快照；缺省回退 rawAlerts（兼容 v0.1 调用） */
    waiverAlerts?: readonly NormalizedSecurityAlert[]
    now?: Date
}): WaiverEvaluationResult {
    const { file, rawAlerts, inScopeAlerts } = params
    const now = params.now ?? new Date()
    const repository = file.record.repository
    const snapshot = params.waiverAlerts ?? rawAlerts
    const snapshotForRepo = repository ? snapshot.filter((alert) => alert.repository === repository) : snapshot
    const scopeForRepo = repository ? inScopeAlerts.filter((alert) => alert.repository === repository) : inScopeAlerts
    const views = snapshotForRepo.map(toWaiverAlertView)
    const viewsByKey = new Map(views.map((view) => [view.key, view]))
    const alertsByKey = new Map(snapshotForRepo.map((alert) => [toWaiverAlertView(alert).key, alert]))

    const today = utcDateString(now)
    const reviewThreshold = addDays(today, 30)
    const matchResult = evaluateRepoV1Entries({
        entries: file.entries,
        alerts: views,
        today: now,
        mode: 'preview',
        requireExplicitState: file.record.schemaVersion === 2,
    })
    const record: WaiverFileRecord = {
        ...file.record,
        expiredEntries: matchResult.expiredEntries,
        reviewDueEntries: matchResult.reviewDueEntries,
    }

    const observed: WaiverObservedRecord[] = []
    const observedKeys = new Set<string>()
    for (const view of views) {
        const match = evaluateTestOnlyObserve(view)
        if (!match) {
            continue
        }
        observedKeys.add(view.key)
        const alert = alertsByKey.get(view.key)
        observed.push(toObservedRecord(alert, view, match))
    }

    // inScope 口径：沿用调用方阈值过滤后的 inScopeAlerts；补充 v0.2 dismissed critical/high（排除 observe 命中）
    // 并剔除观察命中的告警，使 v0.2 计数与 gate policy 的 in-scope / observe 分流一致。
    const inScopeKeys = new Set(scopeForRepo.map((alert) => toWaiverAlertView(alert).key))
    for (const alert of snapshotForRepo) {
        if (alert.state !== 'dismissed') {
            continue
        }
        if (alert.severity !== 'critical' && alert.severity !== 'high') {
            continue
        }
        const key = toWaiverAlertView(alert).key
        if (!observedKeys.has(key)) {
            inScopeKeys.add(key)
        }
    }
    for (const key of observedKeys) {
        inScopeKeys.delete(key)
    }

    let alertsWaived = 0
    const bySeverity: AlertsTruncatedBySeverity = {}
    for (const key of matchResult.matched.keys()) {
        if (observedKeys.has(key)) {
            continue
        }
        const view = viewsByKey.get(key)
        if (view?.severity !== 'high') {
            continue
        }
        alertsWaived += 1
        bySeverity.high = (bySeverity.high ?? 0) + 1
    }

    const matches: WaiverMatchRecord[] = []
    for (const view of views) {
        if (observedKeys.has(view.key)) {
            continue
        }
        const matchedEntries = matchResult.matchedEntriesByKey.get(view.key)
        if (!matchedEntries) {
            continue
        }
        const alert = alertsByKey.get(view.key)
        for (const entry of matchedEntries) {
            matches.push(toMatchRecord(alert, view, entry, entry.reviewBy <= reviewThreshold))
        }
    }

    const openAlertsRaw = snapshotForRepo.filter((alert) => (alert.state ?? 'open') === 'open').length
    const dismissedAlertsRaw = snapshotForRepo.filter((alert) => alert.state === 'dismissed').length
    const counts: WaiverEvaluationCounts = {
        openAlertsRaw,
        dismissedAlertsRaw,
        inScopeAlerts: inScopeKeys.size,
        alertsWaived,
        alertsWaivedBySeverity: bySeverity,
        observedAlerts: observed.length,
        observedOutOfScope: observed.length,
        expiredWaiverEntries: matchResult.expiredEntries,
        reExposedAlerts: matchResult.reExposedAlerts,
        invalidWaiverFiles: record.status === 'invalid' ? 1 : 0,
        invalidWaiverEntries: record.invalidEntries,
        duplicateWaiverMatches: matchResult.duplicateMatches,
        unusedWaiverEntries: matchResult.unusedEntries,
        reviewDueEntries: matchResult.reviewDueEntries,
    }
    return { record, counts, matches, observed }
}

/** 将单仓评估结果组装为 report 结构（供 RunResult.waiverReport） */
export function buildWaiverReport(mode: 'report' | 'enforce', results: readonly WaiverEvaluationResult[]): WaiverReport {
    const observed = results.flatMap((result) => result.observed)
    return {
        mode,
        files: results.map((result) => result.record),
        matches: results.flatMap((result) => result.matches),
        ...(observed.length > 0 ? { observed } : {}),
    }
}

function toWaiverAlertView(alert: NormalizedSecurityAlert): WaiverAlertView {
    const locationPath = alert.locationPath ?? (alert.source === 'code-scanning' ? alert.manifestPath : undefined)
    return {
        key: `${alert.source}:${alert.id}`,
        source: alert.source,
        state: alert.state,
        severity: alert.severity,
        packageEcosystem: alert.packageEcosystem,
        packageName: alert.packageName,
        manifestPath: alert.manifestPath,
        scope: alert.scope,
        installedVersion: alert.installedVersion,
        ghsaId: alert.ghsaId,
        cveIds: alert.cveIds,
        fixable: alert.fixable,
        recommendedVersion: alert.recommendedVersion,
        ruleId: alert.ruleId,
        locationPath: locationPath || undefined,
        classifications: alert.classifications,
    }
}

function toMatchRecord(
    alert: NormalizedSecurityAlert | undefined,
    view: WaiverAlertView,
    entry: RepoV1WaiverEntry,
    reviewDue: boolean,
): WaiverMatchRecord {
    const matchedBy = entry.source === 'code-scanning'
        ? ['source', 'ruleId', 'location']
        : ['ecosystem', 'package', 'scope', 'advisory']
    if (entry.source === 'dependabot') {
        if (entry.manifestPath !== undefined) {
            matchedBy.push('manifestPath')
        }
        if (entry.installedVersion !== undefined) {
            matchedBy.push('installedVersion')
        }
    }
    return {
        repository: alert?.repository ?? '',
        alertId: alert?.id ?? 0,
        source: view.source,
        state: alert?.state ?? view.state ?? 'open',
        packageName: alert?.packageName ?? view.packageName ?? '',
        packageEcosystem: alert?.packageEcosystem ?? view.packageEcosystem ?? '',
        ...(view.ruleId ? { ruleId: view.ruleId } : {}),
        ...(view.locationPath ? { locationPath: view.locationPath } : {}),
        waiverId: entry.id,
        category: entry.category,
        owner: entry.owner,
        ticket: entry.ticket,
        expiresAt: entry.expiresAt,
        reviewDue,
        matchedBy,
    }
}

function utcDateString(date: Date): string {
    return date.toISOString().slice(0, 10)
}

function addDays(date: string, days: number): string {
    const timestamp = Date.parse(`${date}T00:00:00.000Z`)
    return new Date(timestamp + days * 86_400_000).toISOString().slice(0, 10)
}

function toObservedRecord(
    alert: NormalizedSecurityAlert | undefined,
    view: WaiverAlertView,
    match: TestOnlyObserveMatch,
): WaiverObservedRecord {
    return {
        repository: alert?.repository ?? '',
        alertId: alert?.id ?? 0,
        source: view.source,
        ...(alert?.state ? { state: alert.state } : {}),
        severity: view.severity,
        packageName: view.packageName ?? '',
        ...(view.ruleId ? { ruleId: view.ruleId } : {}),
        ...(view.locationPath ? { locationPath: view.locationPath } : {}),
        observedBasis: [...match.basis] as ObserveBasis[],
        observedReason: match.reason,
    }
}
