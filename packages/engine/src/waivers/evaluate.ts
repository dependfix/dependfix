import type {
    AlertsTruncatedBySeverity,
    NormalizedSecurityAlert,
    WaiverEntry,
    WaiverFileRecord,
    WaiverMatchRecord,
    WaiverReport,
} from '@dependfix/core'
import type { WaiverFileReadResult } from './read'

const REVIEW_DUE_DAYS = 30

export interface WaiverEvaluationCounts {
    openAlertsRaw: number
    inScopeAlerts: number
    alertsWaived: number
    alertsWaivedBySeverity?: AlertsTruncatedBySeverity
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
}

/**
 * 评估单个仓库的豁免文件与告警（report 模式只统计 / 标注，不剔除告警）。
 *
 * - 仅 `severity === 'high'` 且 `source === 'dependabot'` 的告警可命中（Critical 永不匹配）。
 * - 过期条目失效；命中过期条目的告警记 `reExposedAlerts`（若同时命中有效条目则不算）。
 * - 同告警命中多条有效条目全部保留明细，`duplicateWaiverMatches` 按告警计数。
 */
export function evaluateWaivers(params: {
    file: WaiverFileReadResult
    rawAlerts: readonly NormalizedSecurityAlert[]
    inScopeAlerts: readonly NormalizedSecurityAlert[]
    now?: Date
}): WaiverEvaluationResult {
    const { file, rawAlerts, inScopeAlerts } = params
    const now = params.now ?? new Date()
    const today = utcDateString(now)
    const repository = file.record.repository
    const rawForRepo = repository ? rawAlerts.filter((alert) => alert.repository === repository) : rawAlerts
    const scopeForRepo = repository ? inScopeAlerts.filter((alert) => alert.repository === repository) : inScopeAlerts

    const activeEntries: WaiverEntry[] = []
    const expiredEntries: WaiverEntry[] = []
    for (const entry of file.entries) {
        if (entry.expiresAt < today) {
            expiredEntries.push(entry)
        } else {
            activeEntries.push(entry)
        }
    }
    file.record.expiredEntries = expiredEntries.length
    file.record.reviewDueEntries = activeEntries.filter((entry) => entry.reviewBy <= addDays(today, REVIEW_DUE_DAYS)).length

    const matches: WaiverMatchRecord[] = []
    const usedWaiverIds = new Set<string>()
    let alertsWaived = 0
    let duplicateWaiverMatches = 0
    let reExposedAlerts = 0
    const bySeverity: AlertsTruncatedBySeverity = {}

    for (const alert of scopeForRepo) {
        if (alert.source !== 'dependabot' || alert.severity !== 'high') {
            continue
        }
        const activeMatches = activeEntries
            .filter((entry) => matchesEntry(alert, entry))
            .sort(compareEntrySpecificity)
        const expiredMatches = expiredEntries.filter((entry) => matchesEntry(alert, entry))
        if (activeMatches.length > 0) {
            alertsWaived++
            bySeverity.high = (bySeverity.high ?? 0) + 1
            if (activeMatches.length > 1) {
                duplicateWaiverMatches++
            }
            for (const entry of activeMatches) {
                usedWaiverIds.add(entry.id)
                matches.push(toMatchRecord(alert, entry))
            }
        } else if (expiredMatches.length > 0) {
            reExposedAlerts++
        }
    }

    const unused = activeEntries.filter((entry) => !usedWaiverIds.has(entry.id)).length
    const counts: WaiverEvaluationCounts = {
        openAlertsRaw: rawForRepo.length,
        inScopeAlerts: scopeForRepo.length,
        alertsWaived,
        alertsWaivedBySeverity: bySeverity,
        expiredWaiverEntries: expiredEntries.length,
        reExposedAlerts,
        invalidWaiverFiles: file.record.status === 'invalid' ? 1 : 0,
        invalidWaiverEntries: file.record.invalidEntries,
        duplicateWaiverMatches,
        unusedWaiverEntries: unused,
        reviewDueEntries: file.record.reviewDueEntries,
    }
    return { record: { ...file.record }, counts, matches }
}

/** 将单仓评估结果组装为 report 结构（供 RunResult.waiverReport） */
export function buildWaiverReport(mode: 'report' | 'enforce', results: readonly WaiverEvaluationResult[]): WaiverReport {
    return {
        mode,
        files: results.map((result) => result.record),
        matches: results.flatMap((result) => result.matches),
    }
}

function matchesEntry(alert: NormalizedSecurityAlert, entry: WaiverEntry): boolean {
    if (alert.source !== 'dependabot' || alert.severity !== 'high') {
        return false
    }
    // v0.1 无同时具备 scope 与依赖链的数据源：保留字段恒不命中（fail-closed）
    if (entry.dependencyPath && entry.dependencyPath.length > 0) {
        return false
    }
    if (alert.packageEcosystem !== entry.ecosystem || alert.packageName !== entry.package) {
        return false
    }
    if (alert.scope !== entry.scope) {
        return false
    }
    if (entry.manifestPath !== undefined && alert.manifestPath !== entry.manifestPath) {
        return false
    }
    if (entry.installedVersion !== undefined && alert.installedVersion !== entry.installedVersion) {
        return false
    }
    return advisoryMatches(alert, entry.advisory)
}

function advisoryMatches(alert: NormalizedSecurityAlert, advisory: WaiverEntry['advisory']): boolean {
    const alertGhsa = alert.ghsaId?.toUpperCase()
    const alertCves = (alert.cveIds ?? []).map((id) => id.toUpperCase()).filter(Boolean)
    let matched = false
    if (advisory.ghsa) {
        if (alertGhsa) {
            if (alertGhsa !== advisory.ghsa.toUpperCase()) {
                return false
            }
            matched = true
        }
    }
    if (advisory.cve) {
        if (alertCves.length > 0) {
            if (!alertCves.includes(advisory.cve.toUpperCase())) {
                return false
            }
            matched = true
        }
    }
    return matched
}

function compareEntrySpecificity(a: WaiverEntry, b: WaiverEntry): number {
    const score = (entry: WaiverEntry): number =>
        (entry.manifestPath !== undefined ? 1 : 0)
        + (entry.installedVersion !== undefined ? 1 : 0)
        + ((entry.advisory.ghsa || entry.advisory.cve) ? 1 : 0)
    const diff = score(b) - score(a)
    if (diff !== 0) {
        return diff
    }
    if (a.id === b.id) {
        return 0
    }
    return a.id < b.id ? -1 : 1
}

function toMatchRecord(alert: NormalizedSecurityAlert, entry: WaiverEntry): WaiverMatchRecord {
    const matchedBy = ['ecosystem', 'package', 'scope', 'advisory']
    if (entry.manifestPath !== undefined) {
        matchedBy.push('manifestPath')
    }
    if (entry.installedVersion !== undefined) {
        matchedBy.push('installedVersion')
    }
    return {
        repository: alert.repository,
        alertId: alert.id,
        packageName: alert.packageName,
        packageEcosystem: alert.packageEcosystem,
        waiverId: entry.id,
        category: entry.category,
        owner: entry.owner,
        ticket: entry.ticket,
        expiresAt: entry.expiresAt,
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
