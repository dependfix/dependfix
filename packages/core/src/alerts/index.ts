export type AlertSource = 'dependabot' | 'code-scanning' | 'code-quality' | 'pnpm-audit'

export const ALERT_SEVERITIES = ['critical', 'high', 'medium', 'low', 'unknown'] as const

export type AlertSeverity = (typeof ALERT_SEVERITIES)[number]

/** GitHub 告警状态（Dependabot / Code Scanning 共享） */
export type AlertState = 'open' | 'dismissed' | 'fixed' | 'auto_dismissed'

export type FixStrategy = 'upgrade' | 'lock' | 'wait-upstream' | 'manual' | 'override'

/** Code Scanning 规则分类（A=自动修复白名单 / B=建议修复 / C=仅报告） */
export type AlertClass = 'auto-fixable' | 'suggested' | 'report-only'

/** Dependabot 报告中的依赖类型 */
export type DependencyType = 'direct' | 'transitive'

/** 依赖作用域（Dependabot `dependency.scope` 归一化值；其他源可缺失） */
export type DependencyScope = 'runtime' | 'development'

export interface NormalizedSecurityAlert {
    id: number
    source: AlertSource
    repository: string
    defaultBranch: string
    severity: AlertSeverity
    packageEcosystem: string
    packageName: string
    manifestPath: string
    /** Code Scanning 告警位置（与 manifestPath 同值；显式字段便于 waivers 匹配与报告披露） */
    locationPath?: string
    ruleId: string
    summary: string
    htmlUrl: string
    /** 上游告警状态（fetcher 填充；历史 / 手工对象缺省按 open 兼容） */
    state?: AlertState
    /** GitHub dismissed_reason（dismissed 状态时填充） */
    dismissedReason?: string
    /** Code Scanning most_recent_instance.classifications（test-only observe 判定依据） */
    classifications?: string[]
    fixable: boolean
    fixStrategy: FixStrategy | null
    recommendedVersion: string
    /**
     * advisory 受影响版本区间（如 `>= 4.0.0, < 4.17.21`；pnpm-audit 源 legacy `vulnerable_versions` /
     * modern `via[].range`）。
     *
     * 用于「混合实例」判定：最高实例已达标时，低于目标的旧实例是否仍**实际受影响**。
     * 缺失（数据源未提供 / 解析失败）时按「保守视为受影响」处理，不得据此放宽跳过。
     */
    vulnerableRange?: string
    /** 依赖类型：`'direct'`（直接依赖）或 `'transitive'`（间接依赖），缺少数据时为 `undefined` */
    dependencyType?: DependencyType
    /**
     * 依赖作用域（Dependabot `dependency.scope`）。
     * 只有数据源明确给出 `runtime` / `development` 时填写；缺失或未知不猜测，供需 scope 的豁免匹配 fail-closed。
     */
    scope?: DependencyScope
    /**
     * 精确的已安装/声明版本（Dependabot `dependency.version_requirement` 且仅当值为精确版本）。
     * 范围 / 通配表达式不写入，豁免匹配不得据此猜测。
     */
    installedVersion?: string
    /**
     * Code Scanning 规则分类（A/B/C）；Dependabot / pnpm-audit 源无此概念，缺省为空。
     * 分类结果用于报告可见性与修复路由。
     */
    alertClass?: AlertClass
    /**
     * Code Scanning 告警起始行（most_recent_instance.location.start_line）；
     * 报告建议区块展示位置（文件:行）。
     */
    startLine?: number
    /** Code Scanning 告警结束行 */
    endLine?: number
    /**
     * Code Scanning 修复建议方向（rule-classifier.suggestionFor 生成，cli 侧填充）；
     * 报告/PR body 建议区块展示。
     */
    suggestion?: string
    /**
     * 上游告警唯一 ID。
     * 平台 ScanResult 用此作为去重键（unique index `(repositoryId, upstreamId)`）。
     * 格式：`${source}:${identifier}`，详见 [`./upstream-id.ts`](./upstream-id.ts)。
     * - dependabot / code-scanning / code-quality：`${source}:${alertNumber|findingNumber}`
     * - pnpm-audit：`${source}:${packageName-sha256Prefix}:${advisoryId-sha256Prefix}`
     */
    upstreamId: string
    /**
     * GitHub Security Advisory ID。
     * - dependabot：`security_advisory.ghsa_id`
     * - pnpm-audit：`advisory.github_advisory_id`（GitHub Advisory Database 收录时）
     * - code-scanning / code-quality：无此概念（缺省 undefined）
     */
    ghsaId?: string
    /**
     * CVE ID 列表。
     * - dependabot：从 `security_advisory.identifiers[]` 提取 type === 'CVE' 列表
     * - pnpm-audit：从 `advisory.cves[]` 字符串数组
     * - code-scanning / code-quality：无此概念（缺省空数组）
     */
    cveIds?: string[]
    /**
     * 依赖链路径列表（pnpm-audit `advisories[].findings[].paths[]` 解析）。
     *
     * 每项为一条完整依赖链（`>` 分隔，从 workspace root 到 vulnerable package），
     * 如 `docs>vitepress>@vitejs/plugin-vue>vite`。扁平数组，多 finding 多 path
     * 统一展开去重。
     * - pnpm-audit：`findings[].paths[]` 合并去重
     * - dependabot / code-scanning / code-quality：无此概念（缺省 undefined）
     *
     * 用途：路径级 pnpm overrides（`parent>child`）写入依据 + 报告依赖链展示。
     */
    dependencyPath?: string[]
}

/**
 * 上游告警 ID 规范化。
 * 见 [./upstream-id.ts](./upstream-id.ts)。
 */
export { normalizeUpstreamId } from './upstream-id'

export const SEVERITY_MAP = {
    dependabot: {
        critical: 'critical' as const,
        high: 'high' as const,
        medium: 'medium' as const,
        low: 'low' as const,
    },
    'code-scanning': {
        error: 'high' as const,
        warning: 'medium' as const,
        note: 'low' as const,
    },
    'pnpm-audit': {
        critical: 'critical' as const,
        high: 'high' as const,
        error: 'high' as const,
        moderate: 'medium' as const,
        medium: 'medium' as const,
        warning: 'medium' as const,
        low: 'low' as const,
        info: 'low' as const,
        note: 'low' as const,
    },
} as const

/**
 * pnpm audit severity 归一化（对齐 security-alert-remediator 的 SEVERITY_RANK 口径）。
 * 未识别值 → 'unknown'（不抛异常，报告模型有 unknown 位）。
 */
export function normalizeAuditSeverity(value: string | null | undefined): AlertSeverity {
    const normalized = (value ?? '').trim().toLowerCase()
    if (!normalized) {
        return 'unknown'
    }
    return (SEVERITY_MAP['pnpm-audit'] as Record<string, AlertSeverity>)[normalized] ?? 'unknown'
}

export function mapCodeScanningSeverity(
    ruleSeverity: 'error' | 'warning' | 'note' | 'none',
): AlertSeverity {
    if (ruleSeverity === 'none') {
        return 'unknown'
    }
    return SEVERITY_MAP['code-scanning'][ruleSeverity]
}

export function isFixable(alert: Pick<NormalizedSecurityAlert, 'fixable' | 'fixStrategy'>): boolean {
    return alert.fixable && alert.fixStrategy !== null
}

export function createNormalizedAlert(input: NormalizedSecurityAlert): NormalizedSecurityAlert {
    return input
}

// Backward-compatible simplified reference, kept for lightweight filter/chaining contexts
export interface AlertReference {
    id: number
    source: AlertSource
    repository: string
    severity: AlertSeverity
}
