import { escapeMarkdownCell } from './markdown'
import type {
    GateAlertRecord,
    GateCounts,
    GateDecision,
    GateLegacyFormat,
    GateProfile,
    GateReleaseAuthorizationRecord,
    GateReportV1,
    GateWaiverSource,
} from './types'

export type GateReconcileClassification =
    | 'equivalent-waived'
    | 'waived-metadata-different'
    | 'equivalent-blocking'
    | 'equivalent-observed'
    | 'equivalent-non-blocking'
    | 'missing-in-repo-v1'
    | 'false-pass-in-repo-v1'
    | 'stricter-in-repo-v1'
    | 'looser-in-repo-v1'
    | 'missing-alert-in-repo-v1'
    | 'extra-alert-in-repo-v1'

export interface GateReconcileAlertSide {
    section: 'waived' | 'blocking' | 'observed' | 'nonBlocking'
    observedReason?: string
    waiverId?: string
    category?: string
    expiresAt?: string
    reviewDue?: boolean
}

export interface GateReconcileAlertDiff {
    key: string
    source: GateAlertRecord['source']
    alertNumber?: number
    id?: string
    severity?: string
    state?: string
    ruleId?: string
    locationPath?: string
    legacy: GateReconcileAlertSide | null
    repoV1: GateReconcileAlertSide | null
    classification: GateReconcileClassification
    explanation: string
}

export interface GateReconcileMetric {
    metric: string
    legacy: number | string
    repoV1: number | string
    equal: boolean
}

export interface GateReconcileSide {
    decision: GateDecision
    exitCode: GateReportV1['exitCode']
    waiverSource: GateWaiverSource
    legacyFormat?: GateLegacyFormat
    path: string
    digest?: string
    errors: string[]
    warnings: string[]
    counts: GateCounts
}

export interface GateReconcileSummary {
    alertsCompared: number
    equivalentAlerts: number
    decisionDifferences: number
    metadataDifferences: number
    missingInRepoV1: number
    falsePassInRepoV1: number
    stricterInRepoV1: number
    looserInRepoV1: number
    equivalentObserved: number
    missingAlertInRepoV1: number
    extraAlertInRepoV1: number
    truncated: boolean
    equivalentDecision: boolean
}

export interface GateReconcileReport {
    reconcileVersion: 1
    repository: string
    generatedAt: string
    profile: GateProfile
    legacy: GateReconcileSide
    repoV1: GateReconcileSide
    summary: GateReconcileSummary
    releaseAuthorization?: GateReleaseAuthorizationRecord
    metrics: GateReconcileMetric[]
    alerts: GateReconcileAlertDiff[]
    diagnostics: string[]
}

interface CollectedAlert {
    record: GateAlertRecord
    section: GateReconcileAlertSide['section']
    reviewDue: boolean
}

function collect(report: GateReportV1): Map<string, CollectedAlert> {
    const map = new Map<string, CollectedAlert>()
    const reviewDueKeys = new Set<string>()
    for (const record of report.alerts.reviewDue) {
        reviewDueKeys.add(alertKey(record))
    }
    const add = (records: GateAlertRecord[], section: GateReconcileAlertSide['section']): void => {
        for (const record of records) {
            const key = alertKey(record)
            if (!map.has(key)) {
                map.set(key, { record, section, reviewDue: reviewDueKeys.has(key) })
            }
        }
    }
    add(report.alerts.waived, 'waived')
    add(report.alerts.blocking, 'blocking')
    add(report.alerts.observed, 'observed')
    add(report.alerts.nonBlocking, 'nonBlocking')
    return map
}

function alertKey(record: GateAlertRecord): string {
    return record.alertNumber !== undefined ? `${record.source}:${record.alertNumber}` : `${record.source}:id:${record.id}`
}

function toSide(collected: CollectedAlert): GateReconcileAlertSide {
    return {
        section: collected.section,
        ...(collected.record.waiverId ? { waiverId: collected.record.waiverId } : {}),
        ...(collected.record.category ? { category: collected.record.category } : {}),
        ...(collected.record.expiresAt ? { expiresAt: collected.record.expiresAt } : {}),
        ...(collected.record.observedReason ? { observedReason: collected.record.observedReason } : {}),
        reviewDue: collected.reviewDue,
    }
}

/** 纯只读对账：比较同一告警快照下 legacy-release 与 repo-v1 的逐条放行 / 阻断 / observe 结果。 */
export function reconcileGateReports(
    legacy: GateReportV1,
    repoV1: GateReportV1,
    options: { generatedAt?: string } = {},
): GateReconcileReport {
    if (legacy.repository !== repoV1.repository) {
        throw new Error(`reconcile requires same repository (legacy=${legacy.repository}, repoV1=${repoV1.repository})`)
    }
    const legacyAlerts = collect(legacy)
    const repoAlerts = collect(repoV1)
    const keys = [...new Set([...legacyAlerts.keys(), ...repoAlerts.keys()])].sort(compareAlertKeys)
    const alerts: GateReconcileAlertDiff[] = []
    for (const key of keys) {
        const left = legacyAlerts.get(key) ?? null
        const right = repoAlerts.get(key) ?? null
        const leftSide = left ? toSide(left) : null
        const rightSide = right ? toSide(right) : null
        const classification = classify(leftSide, rightSide)
        const sample = left?.record ?? right!.record
        alerts.push({
            key,
            source: sample.source,
            ...(sample.alertNumber !== undefined ? { alertNumber: sample.alertNumber } : {}),
            ...(sample.id ? { id: sample.id } : {}),
            severity: sample.severity,
            ...(sample.state ? { state: sample.state } : {}),
            ...(sample.ruleId ? { ruleId: sample.ruleId } : {}),
            ...(sample.locationPath ? { locationPath: sample.locationPath } : {}),
            legacy: leftSide,
            repoV1: rightSide,
            classification,
            explanation: explain(classification, leftSide, rightSide),
        })
    }
    const count = (classification: GateReconcileClassification): number =>
        alerts.filter((item) => item.classification === classification).length
    const missingInRepoV1 = count('missing-in-repo-v1')
    const falsePassInRepoV1 = count('false-pass-in-repo-v1')
    const stricterInRepoV1 = count('stricter-in-repo-v1')
    const looserInRepoV1 = count('looser-in-repo-v1')
    const missingAlertInRepoV1 = count('missing-alert-in-repo-v1')
    const extraAlertInRepoV1 = count('extra-alert-in-repo-v1')
    const metadataDifferences = count('waived-metadata-different')
    const equivalentObserved = count('equivalent-observed')
    const decisionDifferences = missingInRepoV1 + falsePassInRepoV1 + stricterInRepoV1 + looserInRepoV1
        + missingAlertInRepoV1 + extraAlertInRepoV1
    const equivalentAlerts = alerts.filter((item) => item.classification.startsWith('equivalent-')).length
    const metrics = buildMetrics(legacy, repoV1)
    const truncated = legacy.alerts.truncated || repoV1.alerts.truncated
    const errorsEquivalent = legacy.errors.length === repoV1.errors.length
        && legacy.errors.every((error, index) => error === repoV1.errors[index])
    const decisionEquivalent = decisionDifferences === 0
        && legacy.decision === repoV1.decision
        && legacy.exitCode === repoV1.exitCode
        && errorsEquivalent
        && !truncated
    const diagnostics: string[] = []
    if (legacy.profile !== repoV1.profile) {
        diagnostics.push(`profile 不同：legacy=${legacy.profile}，repoV1=${repoV1.profile}`)
    }
    if (truncated) {
        diagnostics.push('至少一侧告警列表被截断（每段上限 200 条），逐条对账仅覆盖报告列出的告警；计数对照仍为全量，不能判定决策等价')
    }
    if (legacy.decision !== repoV1.decision || legacy.exitCode !== repoV1.exitCode) {
        diagnostics.push(`决策不同：legacy=${legacy.decision}/exit ${legacy.exitCode}，repoV1=${repoV1.decision}/exit ${repoV1.exitCode}`)
    }
    if (!errorsEquivalent) {
        diagnostics.push('两侧 errors 不一致（error/pass 或错误明细差异），不能判定决策等价')
    }
    for (const metric of metrics) {
        if (!metric.equal) {
            diagnostics.push(`${metric.metric} 不一致：legacy=${metric.legacy}，repoV1=${metric.repoV1}`)
        }
    }
    for (const side of [legacy, repoV1]) {
        for (const error of side.errors) {
            diagnostics.push(`${side === legacy ? 'legacy' : 'repoV1'} error：${error}`)
        }
        for (const warning of side.warnings) {
            diagnostics.push(`${side === legacy ? 'legacy' : 'repoV1'} warning：${warning}`)
        }
    }
    return {
        reconcileVersion: 1,
        repository: legacy.repository,
        generatedAt: options.generatedAt ?? legacy.generatedAt,
        profile: legacy.profile,
        ...(repoV1.releaseAuthorization ? { releaseAuthorization: repoV1.releaseAuthorization } : {}),
        legacy: toSideSummary(legacy),
        repoV1: toSideSummary(repoV1),
        summary: {
            alertsCompared: alerts.length,
            equivalentAlerts,
            decisionDifferences,
            metadataDifferences,
            missingInRepoV1,
            falsePassInRepoV1,
            stricterInRepoV1,
            looserInRepoV1,
            equivalentObserved,
            missingAlertInRepoV1,
            extraAlertInRepoV1,
            truncated,
            equivalentDecision: decisionEquivalent,
        },
        metrics,
        alerts,
        diagnostics,
    }
}

function toSideSummary(report: GateReportV1): GateReconcileSide {
    return {
        decision: report.decision,
        exitCode: report.exitCode,
        waiverSource: report.waiver.source,
        ...(report.waiver.legacyFormat ? { legacyFormat: report.waiver.legacyFormat } : {}),
        path: report.waiver.path,
        ...(report.waiver.digest ? { digest: report.waiver.digest } : {}),
        errors: [...report.errors],
        warnings: [...report.warnings],
        counts: { ...report.counts },
    }
}

function classify(legacy: GateReconcileAlertSide | null, repoV1: GateReconcileAlertSide | null): GateReconcileClassification {
    if (!legacy && repoV1) {
        return 'extra-alert-in-repo-v1'
    }
    if (legacy && !repoV1) {
        return 'missing-alert-in-repo-v1'
    }
    if (!legacy || !repoV1) {
        return 'missing-alert-in-repo-v1'
    }
    if (legacy.section === 'observed' && repoV1.section === 'observed') {
        return 'equivalent-observed'
    }
    if (legacy.section === 'observed') {
        if (repoV1.section === 'waived') {
            return 'false-pass-in-repo-v1'
        }
        return repoV1.section === 'blocking' ? 'stricter-in-repo-v1' : 'equivalent-observed'
    }
    if (repoV1.section === 'observed') {
        if (legacy.section === 'waived') {
            return 'looser-in-repo-v1'
        }
        return legacy.section === 'blocking' ? 'looser-in-repo-v1' : 'equivalent-observed'
    }
    if (legacy.section === 'waived' && repoV1.section === 'waived') {
        const same = legacy.waiverId === repoV1.waiverId
            && legacy.category === repoV1.category
            && legacy.expiresAt === repoV1.expiresAt
            && legacy.reviewDue === repoV1.reviewDue
        return same ? 'equivalent-waived' : 'waived-metadata-different'
    }
    if (legacy.section === 'waived') {
        return repoV1.section === 'blocking' ? 'missing-in-repo-v1' : 'looser-in-repo-v1'
    }
    if (legacy.section === 'blocking') {
        if (repoV1.section === 'waived') {
            return 'false-pass-in-repo-v1'
        }
        return repoV1.section === 'nonBlocking' ? 'looser-in-repo-v1' : 'equivalent-blocking'
    }
    // legacy nonBlocking
    if (repoV1.section === 'waived') {
        return 'false-pass-in-repo-v1'
    }
    if (repoV1.section === 'blocking') {
        return 'stricter-in-repo-v1'
    }
    return 'equivalent-non-blocking'
}

function explain(
    classification: GateReconcileClassification,
    legacy: GateReconcileAlertSide | null,
    repoV1: GateReconcileAlertSide | null,
): string {
    const describe = (side: GateReconcileAlertSide | null): string => {
        if (!side) {
            return '缺失'
        }
        if (side.section === 'waived') {
            return `放行（waiver=${side.waiverId ?? '—'}，category=${side.category ?? '—'}，expires=${side.expiresAt ?? '—'}${side.reviewDue ? '，复审到期' : ''}）`
        }
        if (side.section === 'blocking') {
            return '阻断'
        }
        if (side.section === 'observed') {
            return `范围外 observe（非豁免${side.observedReason ? `：${side.observedReason}` : ''}）`
        }
        return '非阻断/observe'
    }
    const pair = `legacy=${describe(legacy)}；repo-v1=${describe(repoV1)}`
    switch (classification) {
        case 'equivalent-waived':
            return `双方放行且豁免元数据一致：${pair}`
        case 'waived-metadata-different':
            return `双方均放行但豁免元数据不同：${pair}`
        case 'equivalent-blocking':
            return `双方均阻断：${pair}`
        case 'equivalent-observed':
            return `双方均为范围外 observe（test-only，非豁免/不计入豁免统计）：${pair}`
        case 'equivalent-non-blocking':
            return `双方均非阻断：${pair}`
        case 'missing-in-repo-v1':
            return `漏豁免/回归：旧台账已放行但 repo-v1 未放行（需补迁移条目或解释差异）：${pair}`
        case 'false-pass-in-repo-v1':
            return `误放行风险：旧门禁阻断/非阻断但 repo-v1 放行：${pair}`
        case 'stricter-in-repo-v1':
            return `repo-v1 更严格：旧门禁为 observe/非阻断而 repo-v1 阻断（迁移差异需 owner 确认）：${pair}`
        case 'looser-in-repo-v1':
            return `repo-v1 更宽松：旧门禁为放行/阻断而 repo-v1 非阻断（需核对是否误放行）：${pair}`
        case 'missing-alert-in-repo-v1':
            return `repo-v1 报告缺少该告警（采集/快照差异）：${pair}`
        case 'extra-alert-in-repo-v1':
            return `repo-v1 报告多出该告警（采集/快照差异）：${pair}`
    }
}

function buildMetrics(legacy: GateReportV1, repoV1: GateReportV1): GateReconcileMetric[] {
    const pairs: Array<[string, number | string, number | string]> = [
        ['decision', legacy.decision, repoV1.decision],
        ['exitCode', legacy.exitCode, repoV1.exitCode],
        ['openAlertsRaw', legacy.counts.openAlertsRaw, repoV1.counts.openAlertsRaw],
        ['dismissedAlertsRaw', legacy.counts.dismissedAlertsRaw, repoV1.counts.dismissedAlertsRaw],
        ['inScopeAlerts', legacy.counts.inScopeAlerts, repoV1.counts.inScopeAlerts],
        ['alertsWaived', legacy.counts.alertsWaived, repoV1.counts.alertsWaived],
        ['effectiveUnfixed', legacy.counts.effectiveUnfixed, repoV1.counts.effectiveUnfixed],
        ['alertsBlocking', legacy.counts.alertsBlocking, repoV1.counts.alertsBlocking],
        ['observedAlerts', legacy.counts.observedAlerts ?? 0, repoV1.counts.observedAlerts ?? 0],
        ['observedOutOfScope', legacy.counts.observedOutOfScope ?? 0, repoV1.counts.observedOutOfScope ?? 0],
        ['expiredWaiverEntries', legacy.counts.expiredWaiverEntries, repoV1.counts.expiredWaiverEntries],
        ['reExposedAlerts', legacy.counts.reExposedAlerts, repoV1.counts.reExposedAlerts],
        ['invalidWaiverFiles', legacy.counts.invalidWaiverFiles, repoV1.counts.invalidWaiverFiles],
        ['invalidWaiverEntries', legacy.counts.invalidWaiverEntries, repoV1.counts.invalidWaiverEntries],
        ['duplicateWaiverMatches', legacy.counts.duplicateWaiverMatches, repoV1.counts.duplicateWaiverMatches],
        ['unusedWaiverEntries', legacy.counts.unusedWaiverEntries, repoV1.counts.unusedWaiverEntries],
        ['reviewDueEntries', legacy.counts.reviewDueEntries, repoV1.counts.reviewDueEntries],
        ['waiverValidEntries', legacy.waiver.validEntries, repoV1.waiver.validEntries],
    ]
    return pairs.map(([metric, left, right]) => ({
        metric,
        legacy: left,
        repoV1: right,
        equal: left === right,
    }))
}

function compareAlertKeys(a: string, b: string): number {
    const [aSource, aNumber] = a.split(':')
    const [bSource, bNumber] = b.split(':')
    if (aSource !== bSource) {
        return aSource! < bSource! ? -1 : 1
    }
    const aNum = Number(aNumber)
    const bNum = Number(bNumber)
    if (Number.isFinite(aNum) && Number.isFinite(bNum)) {
        return aNum - bNum
    }
    if (a === b) {
        return 0
    }
    return a < b ? -1 : 1
}

/** 渲染对账 Markdown（使用与 gate 报告一致的转义；不输出 token / 原始 API 响应）。 */
export function renderGateReconcileMarkdown(report: GateReconcileReport): string {
    const lines: string[] = []
    const summary = report.summary
    lines.push(`# dependfix gate 等价双跑对账报告：${escapeMarkdownCell(report.repository, 200)}`)
    lines.push('')
    lines.push(`- Profile：${escapeMarkdownCell(report.profile)}；对账时间：${escapeMarkdownCell(report.generatedAt, 64)}`)
    lines.push(`- 旧来源：${escapeMarkdownCell(report.legacy.waiverSource)}${report.legacy.legacyFormat ? `（${escapeMarkdownCell(report.legacy.legacyFormat)}）` : ''}；路径：${escapeMarkdownCell(report.legacy.path)}`)
    lines.push(`- repo-v1：路径：${escapeMarkdownCell(report.repoV1.path)}${report.repoV1.digest ? `；digest：${escapeMarkdownCell(report.repoV1.digest, 80)}` : ''}`)
    lines.push(`- 决策：legacy=**${escapeMarkdownCell(report.legacy.decision)}**（exit ${report.legacy.exitCode}）；repo-v1=**${escapeMarkdownCell(report.repoV1.decision)}**（exit ${report.repoV1.exitCode}）；决策等价：**${summary.equivalentDecision ? '是' : '否'}**${summary.truncated ? '（告警列表截断，按 fail-closed 判定不等价）' : ''}`)
    if (report.releaseAuthorization) {
        const auth = report.releaseAuthorization
        lines.push(`- 受控 release repo-v1 授权：${escapeMarkdownCell(auth.authorizedBy)}（${escapeMarkdownCell(auth.authorizedAt, 32)}）；授权依据：${escapeMarkdownCell(auth.authorizationRef, 240)}；审计记录：${escapeMarkdownCell(auth.auditRecord, 240)}`)
    }
    lines.push(`- 告警对账：共 ${summary.alertsCompared}；等价 ${summary.equivalentAlerts}（其中 observed 等价 ${summary.equivalentObserved}）；决策差异 ${summary.decisionDifferences}（漏豁免 ${summary.missingInRepoV1} / 误放行 ${summary.falsePassInRepoV1} / 更严格 ${summary.stricterInRepoV1} / 更宽松 ${summary.looserInRepoV1} / 告警缺失 ${summary.missingAlertInRepoV1} / 告警多出 ${summary.extraAlertInRepoV1}）；豁免元数据差异 ${summary.metadataDifferences}`)
    lines.push('')

    lines.push('## 指标对照')
    lines.push('| 指标 | legacy | repo-v1 | 一致 |')
    lines.push('| :-- | :-- | :-- | :-- |')
    for (const metric of report.metrics) {
        lines.push(`| ${escapeMarkdownCell(metric.metric)} | ${escapeMarkdownCell(metric.legacy, 80)} | ${escapeMarkdownCell(metric.repoV1, 80)} | ${metric.equal ? '是' : '否'} |`)
    }
    lines.push('')

    lines.push('## 逐条告警差异')
    const differences = report.alerts.filter((item) => !item.classification.startsWith('equivalent-'))
    if (differences.length === 0) {
        lines.push('无差异（全部告警等价）。')
    } else {
        lines.push('| 来源 | 告警编号 | 规则/标识 | 位置 | 分类 | 解释 |')
        lines.push('| :-- | :-- | :-- | :-- | :-- | :-- |')
        for (const item of differences) {
            lines.push(`| ${escapeMarkdownCell(item.source)} | ${item.alertNumber ?? '—'} | ${escapeMarkdownCell(item.ruleId ?? item.id ?? '—')} | ${escapeMarkdownCell(item.locationPath ?? '—')} | ${escapeMarkdownCell(item.classification)} | ${escapeMarkdownCell(item.explanation, 500)} |`)
        }
    }
    lines.push('')

    lines.push('## 诊断与差异原因')
    if (report.diagnostics.length === 0) {
        lines.push('无。')
    } else {
        for (const diagnostic of report.diagnostics) {
            lines.push(`- ${escapeMarkdownCell(diagnostic, 400)}`)
        }
    }
    lines.push('')
    lines.push('> 说明：本报告只读生成，不修改任何仓库台账、不调用写 API；对账差异需由 owner 逐条确认后才能进行迁移。')
    lines.push('')
    return lines.join('\n')
}
