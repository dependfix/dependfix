import type { AlertSeverity, AlertState, AlertSource, DependencyScope, WaiverCategory } from '@dependfix/core'
import type { RepoV1WaiverEntry } from './validate-v02'

const REVIEW_DUE_DAYS = 30

/** gate / app 共享的告警匹配视图（字段不足时按 fail-closed 不匹配） */
export interface WaiverAlertView {
    key: string
    source: AlertSource
    state?: AlertState
    severity: AlertSeverity
    packageEcosystem?: string
    packageName?: string
    manifestPath?: string
    scope?: DependencyScope
    installedVersion?: string
    ghsaId?: string
    cveIds?: string[]
    ruleId?: string
    locationPath?: string
    classifications?: string[]
    /** Dependabot 告警是否有可用修复版本（NormalizedSecurityAlert.fixable / GateAlert.patchedVersionAvailable） */
    fixable?: boolean
    patchedVersionAvailable?: boolean
    recommendedVersion?: string
}

export interface WaiverEntryMatchInfo {
    waiverId: string
    category: WaiverCategory
    expiresAt: string
    reviewDue: boolean
    source: RepoV1WaiverEntry['source']
}

export interface RepoV1MatchEvaluation {
    /** alertKey -> 主匹配（排序后首条；重复命中数量单独计入 duplicateMatches） */
    matched: Map<string, WaiverEntryMatchInfo>
    /** alertKey -> 全部有效命中条目（按 specificity 排序，供 app 明细输出） */
    matchedEntriesByKey: Map<string, RepoV1WaiverEntry[]>
    duplicateMatches: number
    expiredEntries: number
    reviewDueEntries: number
    unusedEntries: number
    reExposedAlerts: number
}

/**
 * 共享 repo-v1 匹配核心（schemaVersion 1/2 统一语义）：
 * - 仅 high 可匹配，critical 永不匹配；
 * - open 仅接受非 false-positive；release 显式白名单 no-fix / hard-fix / mitigated / accepted-risk；
 * - no-fix 仅在没有已发布修复版本时有效（出现补丁即不匹配并计入 reExposed）；dismissed 仅接受 false-positive；
 * - Code Scanning 按 ruleId + location 精确匹配；Dependabot 按 ecosystem/package/scope/advisory 精确匹配；
 * - 过期条目失效并统计 reExposed；reviewDue / unused / duplicate 与历史口径一致。
 */
export function evaluateRepoV1Entries(params: {
    entries: readonly RepoV1WaiverEntry[]
    alerts: readonly WaiverAlertView[]
    today?: Date
    mode?: 'preview' | 'release'
    /** v0.2 文件要求告警显式携带 state（缺失按 fail-closed 不匹配；v0.1 / gate 兼容缺省关闭） */
    requireExplicitState?: boolean
}): RepoV1MatchEvaluation {
    const today = utcDateString(params.today ?? new Date())
    const mode = params.mode ?? 'preview'
    const activeEntries: RepoV1WaiverEntry[] = []
    const expiredEntries: RepoV1WaiverEntry[] = []
    for (const entry of params.entries) {
        if (entry.expiresAt < today) {
            expiredEntries.push(entry)
        } else {
            activeEntries.push(entry)
        }
    }
    const reviewThreshold = addDaysUtc(today, REVIEW_DUE_DAYS)
    const reviewDueEntries = activeEntries.filter((entry) => entry.reviewBy <= reviewThreshold).length
    const matched = new Map<string, WaiverEntryMatchInfo>()
    const matchedEntriesByKey = new Map<string, RepoV1WaiverEntry[]>()
    const usedIds = new Set<string>()
    let duplicateMatches = 0
    let reExposedAlerts = 0

    for (const alert of params.alerts) {
        if (alert.severity !== 'high') {
            continue
        }
        const activeMatches = activeEntries
            .filter((entry) => stateCategoryMatches(alert.state, entry, mode, params.requireExplicitState) && entryMatchesAlert(alert, entry))
            .sort(compareEntrySpecificity)
        if (activeMatches.length > 0) {
            const primary = activeMatches[0]!
            matched.set(alert.key, {
                waiverId: primary.id,
                category: primary.category,
                expiresAt: primary.expiresAt,
                reviewDue: primary.reviewBy <= reviewThreshold,
                source: primary.source,
            })
            matchedEntriesByKey.set(alert.key, activeMatches)
            if (activeMatches.length > 1) {
                duplicateMatches += 1
            }
            for (const entry of activeMatches) {
                usedIds.add(entry.id)
            }
            continue
        }
        if (expiredEntries.some((entry) => stateCategoryMatches(alert.state, entry, mode, params.requireExplicitState) && entryMatchesAlert(alert, entry, { ignoreNoFixAvailability: true }))) {
            reExposedAlerts += 1
        } else if (activeEntries.some((entry) => entry.category === 'no-fix'
            && stateCategoryMatches(alert.state, entry, mode, params.requireExplicitState)
            && entryMatchesAlert(alert, entry, { ignoreNoFixAvailability: true }))) {
            // no-fix 条目因出现可用补丁而失效：告警重新暴露，条目自然落 unused
            reExposedAlerts += 1
        }
    }

    return {
        matched,
        matchedEntriesByKey,
        duplicateMatches,
        expiredEntries: expiredEntries.length,
        reviewDueEntries,
        unusedEntries: activeEntries.filter((entry) => !usedIds.has(entry.id)).length,
        reExposedAlerts,
    }
}

function stateCategoryMatches(
    state: AlertState | undefined,
    entry: RepoV1WaiverEntry,
    mode: 'preview' | 'release',
    requireExplicitState = false,
): boolean {
    if (state === undefined && requireExplicitState) {
        return false
    }
    // 历史手工告警对象不含 state；按 open 兼容（fetcher 输出始终携带显式 state）
    const effectiveState = state ?? 'open'
    if (effectiveState === 'dismissed') {
        return entry.category === 'false-positive'
    }
    if (effectiveState !== 'open') {
        return false
    }
    if (mode === 'release') {
        return entry.category === 'no-fix'
            || entry.category === 'hard-fix'
            || entry.category === 'mitigated'
            || entry.category === 'accepted-risk'
    }
    return entry.category !== 'false-positive'
}

function entryMatchesAlert(
    alert: WaiverAlertView,
    entry: RepoV1WaiverEntry,
    options: { ignoreNoFixAvailability?: boolean } = {},
): boolean {
    if (alert.severity !== 'high' || alert.source !== entry.source) {
        return false
    }
    if (entry.source === 'code-scanning') {
        return codeScanningEntryMatches(alert, entry)
    }
    if (entry.category === 'no-fix' && !options.ignoreNoFixAvailability) {
        // no-fix 仅在下游确认无已发布修复版本时有效；未知或已有补丁一律 fail-closed 不匹配。
        if (dependabotFixAvailable(alert) !== false) {
            return false
        }
    }
    return dependabotEntryMatches(alert, entry)
}

function dependabotFixAvailable(alert: WaiverAlertView): boolean | undefined {
    if (alert.fixable !== undefined) {
        return alert.fixable
    }
    if (alert.patchedVersionAvailable !== undefined) {
        return alert.patchedVersionAvailable
    }
    if (typeof alert.recommendedVersion === 'string' && alert.recommendedVersion.trim() !== '') {
        return true
    }
    return undefined
}

function codeScanningEntryMatches(alert: WaiverAlertView, entry: Extract<RepoV1WaiverEntry, { source: 'code-scanning' }>): boolean {
    if (!alert.ruleId || !alert.locationPath) {
        return false
    }
    return entry.ruleId === alert.ruleId && entry.location === alert.locationPath
}

function dependabotEntryMatches(alert: WaiverAlertView, entry: Extract<RepoV1WaiverEntry, { source: 'dependabot' }>): boolean {
    if (alert.source !== 'dependabot') {
        return false
    }
    // v0.1 无同时具备 scope 与依赖链的数据源：保留字段恒不命中（fail-closed）
    if (entry.dependencyPath && entry.dependencyPath.length > 0) {
        return false
    }
    if ((alert.packageEcosystem ?? '') !== entry.ecosystem || alert.packageName !== entry.package) {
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

function advisoryMatches(alert: WaiverAlertView, advisory: Extract<RepoV1WaiverEntry, { source: 'dependabot' }>['advisory']): boolean {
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

function compareEntrySpecificity(a: RepoV1WaiverEntry, b: RepoV1WaiverEntry): number {
    const score = (entry: RepoV1WaiverEntry): number => {
        if (entry.source === 'code-scanning') {
            return 3
        }
        return (entry.manifestPath !== undefined ? 1 : 0)
            + (entry.installedVersion !== undefined ? 1 : 0)
            + ((entry.advisory.ghsa || entry.advisory.cve) ? 1 : 0)
    }
    const diff = score(b) - score(a)
    if (diff !== 0) {
        return diff
    }
    if (a.id === b.id) {
        return 0
    }
    return a.id < b.id ? -1 : 1
}

function utcDateString(date: Date): string {
    return date.toISOString().slice(0, 10)
}

function addDaysUtc(date: string, days: number): string {
    const timestamp = Date.parse(`${date}T00:00:00.000Z`)
    return new Date(timestamp + days * 86_400_000).toISOString().slice(0, 10)
}
