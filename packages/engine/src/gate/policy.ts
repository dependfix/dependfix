import { evaluateTestOnlyObserve } from './observe'
import {
    emptySeverityCounts,
    gateAlertKey,
    MAX_REPORT_ALERTS_PER_SECTION,
    type GateAlert,
    type GateAlertRecord,
    type GateCounts,
    type GateDecision,
    type GateFailOn,
    type GateProfile,
    type GateReleaseAuthorizationRecord,
    type GateReportV1,
    type GateSeverityCounts,
    type GateSourceStatus,
    type GateWaiverEvaluation,
} from './types'

const BLOCKING_SEVERITIES: ReadonlySet<string> = new Set(['critical', 'high'])

export interface GatePolicyInput {
    profile: GateProfile
    failOn: GateFailOn
    repository: string
    generatedAt: string
    toolVersion: string
    commit?: string
    codeScanningEnabled?: boolean
    alerts: readonly GateAlert[]
    sources: readonly GateSourceStatus[]
    waiver: GateWaiverEvaluation
    baselineKeys?: ReadonlySet<string>
    releaseAuthorization?: GateReleaseAuthorizationRecord
    /** 调用方收集的额外 fail-closed 错误（如 baseline 读取 / 格式失败） */
    policyErrors?: readonly string[]
}

export interface GatePolicyResult {
    report: GateReportV1
    exitCode: 0 | 1
}

/**
 * 纯策略判定：不访问网络 / 文件系统，仅依据已归一化告警、数据源状态与豁免评估得出
 * decision / exitCode / counts / 列表。退出码 2 的调用/配置错误在 CLI 层处理，不进入报告。
 */
export function evaluateGatePolicy(input: GatePolicyInput): GatePolicyResult {
    const { profile, failOn, alerts, sources, waiver } = input
    const errors = [
        ...(input.policyErrors ?? []),
        ...waiver.errors,
        ...sources.filter((source) => source.kind === 'failure').map((source) => `source ${source.name} failed: ${source.state} (${source.detail})`),
    ]
    const warnings = [...waiver.warnings]
    if (waiver.invalidFiles > 0 && waiver.errors.length === 0) {
        errors.push(`waiver file invalid (invalidWaiverFiles=${waiver.invalidFiles})`)
    }
    if (waiver.invalidEntries > 0) {
        if (profile === 'release') {
            errors.push(`waiver entries invalid (invalidWaiverEntries=${waiver.invalidEntries})`)
        } else {
            warnings.push(`waiver entries invalid and ignored (invalidWaiverEntries=${waiver.invalidEntries})`)
        }
    }
    if (waiver.expiredEntries > 0) {
        warnings.push(`expired waiver entries: ${waiver.expiredEntries}`)
    }
    if (waiver.unusedEntries > 0) {
        warnings.push(`unused waiver entries: ${waiver.unusedEntries}`)
    }
    if (waiver.reviewDueEntries > 0) {
        warnings.push(`waiver entries due for review: ${waiver.reviewDueEntries}`)
    }
    if (waiver.duplicateMatches > 0) {
        warnings.push(`duplicate waiver matches: ${waiver.duplicateMatches}`)
    }
    for (const source of sources) {
        if (source.kind === 'skipped' && source.name === 'code-scanning') {
            warnings.push('code-scanning source skipped')
        }
    }

    const severityCounts: GateSeverityCounts = emptySeverityCounts()
    let openAlertsRaw = 0
    let dismissedAlertsRaw = 0
    let unknownSeverityAlerts = 0
    let observedAlerts = 0
    let observedOutOfScope = 0
    let inScopeAlerts = 0
    let alertsWaived = 0
    let unwaivedCount = 0
    let unwaivedCriticalCount = 0
    const blocking: GateAlertRecord[] = []
    const waived: GateAlertRecord[] = []
    const reviewDue: GateAlertRecord[] = []
    const observed: GateAlertRecord[] = []
    const nonBlocking: GateAlertRecord[] = []
    let truncated = false

    const pushLimited = (target: GateAlertRecord[], record: GateAlertRecord): void => {
        if (target.length < MAX_REPORT_ALERTS_PER_SECTION) {
            target.push(record)
        } else {
            truncated = true
        }
    }

    for (const alert of alerts) {
        severityCounts[alert.severity] += 1
        if (alert.state === 'open') {
            openAlertsRaw += 1
        } else {
            dismissedAlertsRaw += 1
        }
        const key = gateAlertKey(alert)
        const record = toAlertRecord(alert)
        if (alert.severity === 'unknown') {
            unknownSeverityAlerts += 1
            pushLimited(nonBlocking, record)
            continue
        }
        // Critical 永不豁免、不可 observe（即使位于测试路径 / dismissed / 旧台账标记也必须阻断）
        if (alert.severity === 'critical') {
            inScopeAlerts += 1
            unwaivedCount += 1
            unwaivedCriticalCount += 1
            pushLimited(blocking, record)
            continue
        }
        // 固定内置 test-only observe（范围外观察，非豁免）：仅 Code Scanning 已知非 critical；不改变告警状态、不占豁免统计
        const observeMatch = evaluateTestOnlyObserve(alert)
        // legacy observe 兼容回退：仅 Code Scanning high（momei 旧门禁已由内置规则覆盖；保留额外观测兼容）
        const legacyObserved = alert.source === 'code-scanning' && alert.severity === 'high' && waiver.observed.has(key)
        if (observeMatch || legacyObserved) {
            observedAlerts += 1
            if (observeMatch) {
                observedOutOfScope += 1
            }
            const observedRecord: GateAlertRecord = {
                ...record,
                observed: true,
                observedBasis: observeMatch ? [...observeMatch.basis] : ['legacy-observe'],
                observedReason: observeMatch ? observeMatch.reason : 'legacy observe（非豁免）',
            }
            pushLimited(observed, observedRecord)
            continue
        }
        if (!BLOCKING_SEVERITIES.has(alert.severity)) {
            pushLimited(nonBlocking, record)
            continue
        }
        inScopeAlerts += 1
        const match = waiver.matched.get(key)
        if (alert.severity === 'high' && match) {
            alertsWaived += 1
            const waivedRecord: GateAlertRecord = {
                ...record,
                waiverId: match.waiverId,
                ...(match.category ? { category: match.category } : {}),
                ...(match.expiresAt ? { expiresAt: match.expiresAt } : {}),
            }
            pushLimited(waived, waivedRecord)
            if (match.reviewDue) {
                pushLimited(reviewDue, waivedRecord)
            }
            continue
        }
        unwaivedCount += 1
        pushLimited(blocking, record)
    }

    if (unknownSeverityAlerts > 0) {
        errors.push(`unknown severity alerts: ${unknownSeverityAlerts}`)
    }

    const effectiveUnfixed = unwaivedCount
    const unwaivedCritical = unwaivedCriticalCount
    let alertsBlocking: number
    if (profile === 'release') {
        alertsBlocking = effectiveUnfixed
    } else if (failOn === 'none') {
        alertsBlocking = 0
    } else if (failOn === 'high') {
        alertsBlocking = effectiveUnfixed
    } else {
        alertsBlocking = unwaivedCritical
    }

    let decision: GateDecision
    if (errors.length > 0) {
        decision = 'error'
    } else if (profile === 'release') {
        decision = effectiveUnfixed > 0 ? 'block' : 'pass'
    } else if (failOn === 'high' && effectiveUnfixed > 0) {
        decision = 'block'
    } else if (failOn === 'critical' && unwaivedCritical > 0) {
        decision = 'block'
    } else if (effectiveUnfixed > 0 || waiver.invalidEntries > 0) {
        decision = 'report'
    } else {
        decision = 'pass'
    }
    const exitCode: 0 | 1 = decision === 'block' || decision === 'error' ? 1 : 0

    let newAlerts: number | undefined
    if (input.baselineKeys) {
        newAlerts = alerts.filter((alert) => !input.baselineKeys?.has(gateAlertKey(alert))).length
    }

    const counts: GateCounts = {
        openAlertsRaw,
        dismissedAlertsRaw,
        inScopeAlerts,
        alertsFound: inScopeAlerts,
        alertsWaived,
        effectiveUnfixed,
        alertsBlocking,
        expiredWaiverEntries: waiver.expiredEntries,
        reExposedAlerts: waiver.reExposedAlerts,
        invalidWaiverFiles: waiver.invalidFiles,
        invalidWaiverEntries: waiver.invalidEntries,
        duplicateWaiverMatches: waiver.duplicateMatches,
        unusedWaiverEntries: waiver.unusedEntries,
        reviewDueEntries: waiver.reviewDueEntries,
        ...(waiver.waiver.digest ? { waiverFileDigest: waiver.waiver.digest } : {}),
        ...(newAlerts !== undefined ? { newAlerts } : {}),
        ...(observedAlerts > 0 ? { observedAlerts } : {}),
        ...(observedOutOfScope > 0 ? { observedOutOfScope } : {}),
    }

    const summaryText = `[gate] ${input.repository} profile=${profile} decision=${decision} exit=${exitCode} critical=${severityCounts.critical} high=${severityCounts.high} waived=${alertsWaived} unfixed=${effectiveUnfixed} observed=${observedAlerts} observedOutOfScope=${observedOutOfScope}`

    const report: GateReportV1 = {
        reportVersion: 1,
        toolVersion: input.toolVersion,
        profile,
        repository: input.repository,
        generatedAt: input.generatedAt,
        ...(input.commit ? { commit: input.commit } : {}),
        ...(input.releaseAuthorization ? { releaseAuthorization: input.releaseAuthorization } : {}),
        decision,
        exitCode,
        failOn,
        codeScanningEnabled: input.codeScanningEnabled ?? true,
        summaryText,
        sources: [...sources],
        counts,
        alertsBySeverity: severityCounts,
        alerts: { blocking, waived, reviewDue, observed, nonBlocking, truncated },
        waiver: {
            ...waiver.waiver,
            paths: [...waiver.waiver.paths],
            files: waiver.waiver.files.map((file) => ({ ...file, ...(file.errors ? { errors: [...file.errors] } : {}) })),
            errors: [...waiver.waiver.errors],
            warnings: [...waiver.waiver.warnings],
        },
        errors,
        warnings,
    }
    return { report, exitCode }
}

function toAlertRecord(alert: GateAlert): GateAlertRecord {
    return {
        source: alert.source,
        id: alert.id,
        alertNumber: alert.alertNumber,
        state: alert.state,
        severity: alert.severity,
        ...(alert.packageName ? { packageName: alert.packageName } : {}),
        ...(alert.advisoryId ? { advisoryId: alert.advisoryId } : {}),
        ...(alert.ruleId ? { ruleId: alert.ruleId } : {}),
        ...(alert.locationPath ? { locationPath: alert.locationPath } : {}),
        ...(alert.url ? { url: alert.url } : {}),
    }
}
