import type { DependencyScope } from '../alerts'

/** 告警豁免模式（阶段 0 仅实现 off / report；enforce 留后续阶段） */
export type WaiverMode = 'off' | 'report' | 'enforce'

export type WaiverCategory = 'false-positive' | 'no-fix' | 'mitigated' | 'hard-fix' | 'accepted-risk'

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
    packageName: string
    packageEcosystem: string
    waiverId: string
    category: WaiverCategory
    owner: string
    ticket: string
    expiresAt: string
    matchedBy: string[]
}

export interface WaiverReport {
    mode: 'report' | 'enforce'
    files: WaiverFileRecord[]
    matches: WaiverMatchRecord[]
}
