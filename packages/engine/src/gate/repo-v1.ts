import type { WaiverAdvisory, WaiverEntry } from '@dependfix/core'
import { WAIVER_FILE_RELATIVE_PATH } from '../waivers/read'
import type { CodeScanningWaiverEntry, RepoV1WaiverEntry } from '../waivers/validate-v02'
import { gateAlertKey, type GateAlert, type GateWaiverEvaluation } from './types'
import { readRepoV1File } from './repo-v1-file'

const REVIEW_DUE_DAYS = 30

/**
 * repo-v1 豁免评估：读取 `.github/dependfix-waivers.json`（schemaVersion 1 或 2）并按 gate 语义匹配。
 * - schemaVersion 1：仅 Dependabot 条目（阶段 0 兼容）；
 * - schemaVersion 2：v0.2 混合条目；Code Scanning 按 ruleId + location 精确匹配（同 rule 不同文件独立登记）；
 * - 仅 high 可匹配，critical 永不匹配；open 只接受非 false-positive，dismissed 只接受 false-positive；
 * - release 受控模式额外收紧 open category 为 §5.9 子集（no-fix / hard-fix）；
 * - 过期条目失效并统计 reExposed；reviewDue / unused / duplicate 与 v0.1 口径一致。
 */
export function evaluateRepoV1Waivers(params: {
    workDir: string
    repository: string
    alerts: readonly GateAlert[]
    today?: Date
    mode?: 'preview' | 'release'
}): GateWaiverEvaluation {
    const today = utcDateString(params.today ?? new Date())
    const mode = params.mode ?? 'preview'
    const { record, entries } = readRepoV1File(params.workDir, params.repository)
    const matched = new Map<string, { waiverId: string, category: string, expiresAt: string, reviewDue: boolean }>()
    const warnings: string[] = []
    const errors: string[] = []
    const evaluation: GateWaiverEvaluation = {
        waiver: {
            source: 'repo-v1',
            path: WAIVER_FILE_RELATIVE_PATH,
            paths: [WAIVER_FILE_RELATIVE_PATH],
            present: record.status !== 'missing',
            ...(record.digest ? { digest: record.digest } : {}),
            validEntries: entries.length,
            invalidEntries: record.invalidEntries,
            files: [{
                path: WAIVER_FILE_RELATIVE_PATH,
                status: record.status,
                ...(record.digest ? { digest: record.digest } : {}),
                ...(record.warnings?.length ? { errors: [...record.warnings] } : {}),
            }],
            errors: [],
            warnings: [],
        },
        matched,
        observed: new Set(),
        invalidFiles: record.status === 'invalid' ? 1 : 0,
        invalidEntries: record.invalidEntries,
        expiredEntries: 0,
        reExposedAlerts: 0,
        duplicateMatches: 0,
        unusedEntries: 0,
        reviewDueEntries: 0,
        errors,
        warnings,
    }
    if (record.status === 'invalid') {
        errors.push(...(record.warnings?.length ? record.warnings : ['invalid waiver file']))
        evaluation.waiver.errors = [...errors]
        evaluation.waiver.warnings = []
        return evaluation
    }
    if (record.status === 'missing') {
        evaluation.waiver.present = false
        return evaluation
    }
    warnings.push(...(record.warnings ?? []))

    const activeEntries: RepoV1WaiverEntry[] = []
    const expiredEntries: RepoV1WaiverEntry[] = []
    for (const entry of entries) {
        if (entry.expiresAt < today) {
            expiredEntries.push(entry)
        } else {
            activeEntries.push(entry)
        }
    }
    evaluation.expiredEntries = expiredEntries.length
    const reviewThreshold = addDaysUtc(today, REVIEW_DUE_DAYS)
    evaluation.reviewDueEntries = activeEntries.filter((entry) => entry.reviewBy <= reviewThreshold).length

    const usedIds = new Set<string>()
    for (const alert of params.alerts) {
        if (alert.severity !== 'high') {
            continue
        }
        const activeMatches = activeEntries
            .filter((entry) => stateCategoryMatches(alert, entry, mode) && entryMatchesAlert(alert, entry))
            .sort(compareEntrySpecificity)
        if (activeMatches.length > 0) {
            const primary = activeMatches[0]!
            matched.set(gateAlertKey(alert), {
                waiverId: primary.id,
                category: primary.category,
                expiresAt: primary.expiresAt,
                reviewDue: primary.reviewBy <= reviewThreshold,
            })
            if (activeMatches.length > 1) {
                evaluation.duplicateMatches += 1
            }
            for (const entry of activeMatches) {
                usedIds.add(entry.id)
            }
            continue
        }
        if (expiredEntries.some((entry) => stateCategoryMatches(alert, entry, mode) && entryMatchesAlert(alert, entry))) {
            evaluation.reExposedAlerts += 1
        }
    }
    evaluation.unusedEntries = activeEntries.filter((entry) => !usedIds.has(entry.id)).length
    evaluation.waiver.warnings = [...warnings]
    return evaluation
}

function stateCategoryMatches(alert: GateAlert, entry: RepoV1WaiverEntry, mode: 'preview' | 'release'): boolean {
    if (alert.state === 'dismissed') {
        return entry.category === 'false-positive'
    }
    if (mode === 'release') {
        return entry.category === 'no-fix' || entry.category === 'hard-fix'
    }
    return entry.category !== 'false-positive'
}

function entryMatchesAlert(alert: GateAlert, entry: RepoV1WaiverEntry): boolean {
    if (alert.severity !== 'high' || alert.source !== entry.source) {
        return false
    }
    if (entry.source === 'code-scanning') {
        return codeScanningEntryMatches(alert, entry)
    }
    return dependabotEntryMatches(alert, entry)
}

function codeScanningEntryMatches(alert: GateAlert, entry: CodeScanningWaiverEntry): boolean {
    if (!alert.ruleId || !alert.locationPath) {
        return false
    }
    return entry.ruleId === alert.ruleId && entry.location === alert.locationPath
}

function dependabotEntryMatches(alert: GateAlert, entry: WaiverEntry): boolean {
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

function advisoryMatches(alert: GateAlert, advisory: WaiverAdvisory): boolean {
    const alertGhsa = alert.advisoryId?.toUpperCase()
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

