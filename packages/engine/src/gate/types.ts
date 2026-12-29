/** dependfix gate（只读安全门禁）公共类型与报告契约（reportVersion: 1）。 */

export const GATE_PROFILES = ['release', 'daily', 'weekly', 'phase-close'] as const
export type GateProfile = (typeof GATE_PROFILES)[number]

export const GATE_WAIVER_SOURCES = ['none', 'legacy-release', 'repo-v1'] as const
export type GateWaiverSource = (typeof GATE_WAIVER_SOURCES)[number]

/** legacy-release 固定白名单：只接受已知单仓旧台账格式，不接受自由路径。 */
export const GATE_LEGACY_FORMATS = ['dependfix-release', 'momei-dual'] as const
export type GateLegacyFormat = (typeof GATE_LEGACY_FORMATS)[number]

export const GATE_FAIL_ON_VALUES = ['none', 'critical', 'high'] as const
export type GateFailOn = (typeof GATE_FAIL_ON_VALUES)[number]

/** 单段告警列表在 JSON / Markdown 报告中的展示上限（计数不受影响）。 */
export const MAX_REPORT_ALERTS_PER_SECTION = 200

export type GateDecision = 'pass' | 'report' | 'block' | 'error'
export type GateSeverity = 'critical' | 'high' | 'medium' | 'low' | 'unknown'
export type GateSourceName = 'dependabot' | 'code-scanning'
export type GateAlertState = 'open' | 'dismissed'
export type GateSourceKind = 'ok' | 'failure' | 'skipped'
export type GateObserveBasis = 'tests-prefix' | 'test-filename' | 'spec-filename' | 'classification-test' | 'legacy-observe'

export interface GateTokens {
    dependabot: string
    codeScanning: string
    /** 命中的环境变量名（仅用于本地诊断，不进入报告） */
    dependabotSource?: string
    codeScanningSource?: string
}

/**
 * 归一化后的只读告警（来自 GitHub Dependabot / Code Scanning alerts API）。
 * 该结构同时承载 legacy-release 回放所需的旧门禁字段（alertNumber / advisoryId / ruleId / location / dismissedReason 等）。
 */
export interface GateAlert {
    source: GateSourceName
    alertNumber: number
    state: GateAlertState
    severity: GateSeverity
    /** 展示与旧门禁匹配所用的标识：Dependabot 取 GHSA/CVE/编号；Code Scanning 取 ruleId/编号 */
    id: string
    advisoryId?: string
    cveIds?: string[]
    packageName?: string
    packageEcosystem?: string
    manifestPath?: string
    scope?: 'runtime' | 'development'
    installedVersion?: string
    patchedVersionAvailable?: boolean
    ruleId?: string
    locationPath?: string
    classifications?: string[]
    dismissedReason?: string
    url?: string
    summary?: string
}

export interface GateSourceStatus {
    name: GateSourceName
    kind: GateSourceKind
    state: string
    detail: string
    pages?: number
    requests?: number
}

export type GateWaiverFileStatus = 'missing' | 'valid' | 'invalid'

export interface GateWaiverFileInfo {
    path: string
    status: GateWaiverFileStatus
    digest?: string
    errors?: string[]
}

export interface GateWaiverSummary {
    source: GateWaiverSource
    legacyFormat?: GateLegacyFormat
    /** none 时为 `none`；其余为固定相对路径（多个以 ` + ` 连接） */
    path: string
    paths: string[]
    present: boolean
    digest?: string
    validEntries: number
    invalidEntries: number
    files: GateWaiverFileInfo[]
    errors: string[]
    warnings: string[]
}

export interface GateWaiverMatchInfo {
    waiverId: string
    category?: string
    expiresAt?: string
    reviewDue?: boolean
}

/** 豁免评估（none / legacy-release / repo-v1 预览）的统一结果。 */
export interface GateWaiverEvaluation {
    waiver: GateWaiverSummary
    /** alertKey -> 主匹配信息（重复命中的数量单独计入 duplicateMatches） */
    matched: Map<string, GateWaiverMatchInfo>
    /** 旧门禁语义下显式 observe 的告警（如 momei 测试路径 dismissed code scanning）：不计阻断 */
    observed: Set<string>
    invalidFiles: number
    invalidEntries: number
    expiredEntries: number
    reExposedAlerts: number
    duplicateMatches: number
    unusedEntries: number
    reviewDueEntries: number
    errors: string[]
    warnings: string[]
}

export interface GateSeverityCounts {
    critical: number
    high: number
    medium: number
    low: number
    unknown: number
}

export interface GateCounts {
    openAlertsRaw: number
    dismissedAlertsRaw: number
    inScopeAlerts: number
    alertsFound: number
    alertsWaived: number
    effectiveUnfixed: number
    alertsBlocking: number
    expiredWaiverEntries: number
    reExposedAlerts: number
    invalidWaiverFiles: number
    invalidWaiverEntries: number
    duplicateWaiverMatches: number
    unusedWaiverEntries: number
    reviewDueEntries: number
    waiverFileDigest?: string
    newAlerts?: number
    /** 所有 observe 告警数（兼容既有字段；含内置 test-only observe） */
    observedAlerts?: number
    /** 固定内置 test-only observe（范围外观察）告警数；非豁免 */
    observedOutOfScope?: number
}

export interface GateAlertRecord {
    source: GateSourceName
    id: string
    alertNumber?: number
    state?: GateAlertState
    severity: GateSeverity
    packageName?: string
    advisoryId?: string
    ruleId?: string
    locationPath?: string
    url?: string
    waiverId?: string
    category?: string
    expiresAt?: string
    observed?: true
    observedBasis?: GateObserveBasis[]
    observedReason?: string
}

export interface GateAlertsSection {
    blocking: GateAlertRecord[]
    waived: GateAlertRecord[]
    reviewDue: GateAlertRecord[]
    observed: GateAlertRecord[]
    nonBlocking: GateAlertRecord[]
    truncated: boolean
}

export interface GateReleaseAuthorizationMetadata {
    authorizedBy: string
    authorizedAt: string
    authorizationRef: string
    auditRecord: string
}

export interface GateReleaseAuthorizationRecord extends GateReleaseAuthorizationMetadata {
    enabled: true
    waiverSource: 'repo-v1'
}

export interface GateReportV1 {
    reportVersion: 1
    toolVersion: string
    profile: GateProfile
    repository: string
    generatedAt: string
    commit?: string
    releaseAuthorization?: GateReleaseAuthorizationRecord
    decision: GateDecision
    exitCode: 0 | 1 | 2
    failOn: GateFailOn
    codeScanningEnabled: boolean
    summaryText: string
    sources: GateSourceStatus[]
    counts: GateCounts
    alertsBySeverity: GateSeverityCounts
    alerts: GateAlertsSection
    waiver: GateWaiverSummary
    errors: string[]
    warnings: string[]
}

export function gateAlertKey(alert: Pick<GateAlert, 'source' | 'alertNumber'>): string {
    return `${alert.source}:${alert.alertNumber}`
}

export function emptySeverityCounts(): GateSeverityCounts {
    return { critical: 0, high: 0, medium: 0, low: 0, unknown: 0 }
}

export function createEmptyWaiverEvaluation(source: GateWaiverSource, legacyFormat?: GateLegacyFormat): GateWaiverEvaluation {
    const waiver: GateWaiverSummary = {
        source,
        ...(legacyFormat ? { legacyFormat } : {}),
        path: 'none',
        paths: [],
        present: false,
        validEntries: 0,
        invalidEntries: 0,
        files: [],
        errors: [],
        warnings: [],
    }
    return {
        waiver,
        matched: new Map(),
        observed: new Set(),
        invalidFiles: 0,
        invalidEntries: 0,
        expiredEntries: 0,
        reExposedAlerts: 0,
        duplicateMatches: 0,
        unusedEntries: 0,
        reviewDueEntries: 0,
        errors: [],
        warnings: [],
    }
}
