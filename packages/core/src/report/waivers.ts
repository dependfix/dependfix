import type { AlertSource, AlertState, DependencyScope } from '../alerts'

/** 告警豁免模式（阶段 0 仅实现 off / report；enforce 留后续阶段） */
export type WaiverMode = 'off' | 'report' | 'enforce'

export type WaiverCategory = 'false-positive' | 'no-fix' | 'mitigated' | 'hard-fix' | 'accepted-risk'

/** test-only observe（范围外观察，非豁免）判定依据 */
export type ObserveBasis = 'tests-prefix' | 'test-filename' | 'spec-filename' | 'classification-test' | 'legacy-observe'

export interface WaiverAdvisory {
    ghsa?: string
    cve?: string
}

/** `.github/dependfix-waivers.json` v0.1 通过 schema / 策略校验的条目 */
export interface WaiverEntry {
    id: string
    ecosystem: string
    package: string
    advisory: WaiverAdvisory
    scope: DependencyScope
    manifestPath?: string
    installedVersion?: string
    dependencyPath?: string[]
    category: WaiverCategory
    reason: string
    compensatingControls?: string[]
    owner: string
    ticket: string
    approvedBy: string
    approvedAt: string
    reviewBy: string
    expiresAt: string
}

export type WaiverFileStatus = 'missing' | 'valid' | 'invalid'

export interface WaiverInvalidEntry {
    index: number
    reasons: string[]
}

/** 单个仓库豁免文件读取 / 校验结果（file-level fail-closed） */
export interface WaiverFileRecord {
    repository?: string
    /** 文件 schemaVersion（1=Dependabot-only v0.1；2=v0.2 Dependabot + Code Scanning） */
    schemaVersion?: 1 | 2
    path: string
    status: WaiverFileStatus
    /** 可读且 ≤256 KiB 时的原始字节 SHA-256；缺失 / 不可读 / 超限为空 */
    digest?: string
    /** schema / 策略有效条目数（含已过期） */
    validEntries: number
    /** 条目级无效数（schema / 策略 / 重复 id / 未知键 / 风险键） */
    invalidEntries: number
    expiredEntries: number
    reviewDueEntries: number
    invalidEntryDetails?: WaiverInvalidEntry[]
    warnings?: string[]
}

/** report / enforce 模式下命中有效未过期豁免的告警记录（用于报告明细） */
export interface WaiverMatchRecord {
    repository: string
    alertId: number
    /** 告警来源（v0.2 Code Scanning / Dependabot） */
    source?: AlertSource
    /** 告警状态（open / dismissed；历史手工数据可缺省） */
    state?: AlertState
    packageName: string
    packageEcosystem: string
    /** Code Scanning 规则 id（Dependabot 可缺省） */
    ruleId?: string
    /** Code Scanning 位置（Dependabot 可缺省） */
    locationPath?: string
    waiverId: string
    category: WaiverCategory
    owner: string
    ticket: string
    expiresAt: string
    /** 是否进入 30 天复审提醒窗口（report / enforce 明细展示用） */
    reviewDue?: boolean
    matchedBy: string[]
}

/** 范围外 observe（test-only，非豁免；仅 Code Scanning 非 critical）明细 */
export interface WaiverObservedRecord {
    repository: string
    alertId: number
    source: AlertSource
    state?: AlertState
    severity: string
    packageName: string
    ruleId?: string
    locationPath?: string
    observedBasis: ObserveBasis[]
    observedReason: string
}

export interface WaiverReport {
    mode: 'report' | 'enforce'
    files: WaiverFileRecord[]
    matches: WaiverMatchRecord[]
    /** 范围外 observe 明细（additive；v0.1 / 无 observe 时缺省或为空） */
    observed?: WaiverObservedRecord[]
}
