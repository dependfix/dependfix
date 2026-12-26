import { scanModeOptions } from './scan-options'

type Translator = (key: string, params?: Record<string, string | number>) => string

export const shortRunId = (id: string) => id.slice(0, 8)

/** 从 PR URL 提取编号（历史 run 可能只有 runUrl、无 prNumber）。 */
export const prNumberFromUrl = (url: string | null | undefined): number | null => {
    const match = url?.match(/\/pull\/(\d+)(?:$|[/?#])/)
    return match?.[1] ? Number(match[1]) : null
}

/**
 * 构建期未注入 / 存量行的统一哨兵。
 * 权威值在 `server/utils/build-info.ts#UNKNOWN_BUILD_VALUE`（同一字符串，跨 client/server 边界复制），
 * 等值由 `server/api/runs/[id].get.test.ts` 断言（同 `EXPORT_RUNS_LIMIT` 镜像模式）。
 */
export const BUILD_UNKNOWN_VALUE = 'unknown'

export interface BuildLabelView {
    label: string
    /** 两侧都不可读（未注入 / 存量行）时为 true，UI 据此走 muted 降级而不是错误态 */
    unknown: boolean
}

/**
 * 构建版本回执展示：`<version> · <短 commit>`。
 *
 * - 新 run 未注入构建期版本时两列写 `unknown`，存量行为 `null` → 统一显示「未知」（降级，不是错误态）
 * - 只有一侧可读时只显示该侧，不拼 `unknown`
 */
export const formatBuildLabel = (
    version: string | null | undefined,
    commit: string | null | undefined,
    unknownLabel: string,
): BuildLabelView => {
    const knownVersion = version && version !== BUILD_UNKNOWN_VALUE ? version : ''
    const knownCommit = commit && commit !== BUILD_UNKNOWN_VALUE ? commit.slice(0, 8) : ''
    const unknown = knownVersion === '' && knownCommit === ''
    return {
        label: unknown ? unknownLabel : [knownVersion, knownCommit].filter(Boolean).join(' · '),
        unknown,
    }
}

/** 读取任意计数：正数原样返回；0 / 负数 / 非数字 / 缺失一律降级为 0（旧 summaryJson 兼容）。 */
const countValue = (value: unknown) =>
    typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0

export const summaryNumber = (summary: Record<string, unknown> | null, key: string) =>
    countValue(summary?.[key])

const nestedCounts = (value: unknown): Record<string, unknown> =>
    value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}

/** 跳过原因展示顺序；与 `packages/core/src/report/types.ts#SKIP_REASONS` 同序。 */
export const SKIP_REASON_ORDER = [
    'subdirectory-manifest',
    'cross-major',
    'not-fixable',
    'no-patch',
    'override-protected',
    'repeated-failure',
    'peer-only',
    'mixed-instance',
    'transitive-only',
    'install-baseline-failed',
] as const

/**
 * 跳过原因 → i18n 键（静态表；未知原因返回 `undefined`，由调用方回落「其他 / 未分类」）。
 *
 * 单一事实源：组件与单测共用，避免键名在两处漂移。
 */
export const SKIP_REASON_I18N_KEYS: Record<string, string> = {
    'subdirectory-manifest': 'runs.breakdown.reason.subdirectoryManifest',
    'cross-major': 'runs.breakdown.reason.crossMajor',
    'mixed-instance': 'runs.breakdown.reason.mixedInstance',
    'transitive-only': 'runs.breakdown.reason.transitiveOnly',
    'not-fixable': 'runs.breakdown.reason.notFixable',
    'no-patch': 'runs.breakdown.reason.noPatch',
    'override-protected': 'runs.breakdown.reason.overrideProtected',
    'repeated-failure': 'runs.breakdown.reason.repeatedFailure',
    'peer-only': 'runs.breakdown.reason.peerOnly',
    'install-baseline-failed': 'runs.breakdown.reason.installBaselineFailed',
}

/** 跳过原因的 i18n 键（未知原因 `undefined`）。 */
export const skipReasonI18nKey = (reason: string): string | undefined => SKIP_REASON_I18N_KEYS[reason]

/** 严重级别展示顺序；与 `packages/core/src/alerts/index.ts#ALERT_SEVERITIES` 同序。 */
export const SEVERITY_DISPLAY_ORDER = ['critical', 'high', 'medium', 'low', 'unknown'] as const

export interface BreakdownRow {
    key: string
    count: number
}

/**
 * 交付跳过（基线红）的仓库数（`summary.deliverySkipped`）。
 *
 * >0 表示「有修复产出但没有交付」：列表 / 详情据此展示「交付跳过」标签，
 * 避免把「无 PR」误读为「扫描无告警」。口径见
 * [pr-delivery-closure.md §16](../../../../docs/design/governance/pr-delivery-closure-history.md#_16-m51-4-基线红-安装失败的交付降级-2026-10-30)。
 */
export const deliverySkipped = (summary: Record<string, unknown> | null) => summaryNumber(summary, 'deliverySkipped')

/** 本次运行新建的交付降级 issue 数（`issue` 档）。 */
export const deliverySkipIssues = (summary: Record<string, unknown> | null) => summaryNumber(summary, 'deliverySkipIssues')

/** 本次运行创建的草稿 PR 数（`draft` 档）。 */
export const deliverySkipDraftPrs = (summary: Record<string, unknown> | null) => summaryNumber(summary, 'deliverySkipDraftPrs')

/** 基线红载体链接（issue / 草稿 PR；旧 summaryJson 缺字段时为空数组）。 */
export interface DeliverySkipCarrierRow {
    kind: 'issue' | 'draft-pr'
    number: number
    url: string
    repositories: string[]
}

export const deliverySkipCarriers = (summary: Record<string, unknown> | null): DeliverySkipCarrierRow[] => {
    const value = summary?.deliverySkipCarriers
    if (!Array.isArray(value)) {
        return []
    }
    return value.flatMap((item) => {
        if (!item || typeof item !== 'object') {
            return []
        }
        const record = item as Record<string, unknown>
        let kind: DeliverySkipCarrierRow['kind'] | null = null
        if (record.kind === 'issue') {
            kind = 'issue'
        } else if (record.kind === 'draft-pr') {
            kind = 'draft-pr'
        }
        const number = typeof record.number === 'number' && Number.isFinite(record.number) ? record.number : 0
        const url = typeof record.url === 'string' ? record.url : ''
        // 仅允许 https 链接（summary 来自运行结果快照，避免 javascript: 等协议进入 href）
        if (!kind || number <= 0 || !url.startsWith('https://')) {
            return []
        }
        const repositories = Array.isArray(record.repositories)
            ? record.repositories.filter((repo): repo is string => typeof repo === 'string' && repo.length > 0)
            : []
        return [{ kind, number, url, repositories }]
    })
}

/**
 * 命令级 OOM 次数（`summary.commandOomKills`；与运行级 `oomKilled` 分层）。
 *
 * >0 表示验证 / 安装命令被 OOM 杀死——运行终态仍可能是 `completed`，不得读成运行级 OOM；
 * 命令级 OOM 不改变运行失败率（失败率看运行终态与 `verificationBlocking`）。
 */
export const commandOomKills = (summary: Record<string, unknown> | null) => summaryNumber(summary, 'commandOomKills')

/** 命令级 OOM 的命令名（去重、最多 10 条；缺失 / 脏数据返回空数组）。 */
export const commandOomCommands = (summary: Record<string, unknown> | null): string[] => {
    const value = summary?.commandOomCommands
    if (!Array.isArray(value)) {
        return []
    }
    // 展示侧同样去重 + 截断（summary 由引擎写入，读取方不假设其已归一）
    return [...new Set(value.filter((item): item is string => typeof item === 'string' && item.length > 0))].slice(0, 10)
}

/** 验证被跳过的仓库数（预算不足 / 0 写入；不交付、不回滚）。 */
export const verificationsSkipped = (summary: Record<string, unknown> | null) => summaryNumber(summary, 'verificationsSkipped')

/**
 * 修复前基线链被短路的**命令数**（`summary.baselineSkippedCommands`）。
 *
 * >0 表示安装命令已判红 → 后续命令没有基线读数：未采样 ≠ 通过，也不等于「已确认既有失败」，
 * 详情必须按「未采样」披露（口径见 docs/design/modules/dependency-fixer-records.md §12.9）。
 */
export const baselineSkippedCommands = (summary: Record<string, unknown> | null) => summaryNumber(summary, 'baselineSkippedCommands')

/** 验证跳过原因展示顺序；与 `packages/core/src/report/types.ts#VERIFICATION_SKIP_REASONS` 同序。 */
export const VERIFICATION_SKIP_REASON_ORDER = ['budget', 'no-write'] as const

/** 验证跳过原因文案（静态 i18n 键；未知值原样返回）。 */
export const verificationSkipReasonLabel = (reason: string, t: Translator): string => {
    switch (reason) {
        case 'budget':
            return t('runs.verificationSkipReason.budget')
        case 'no-write':
            return t('runs.verificationSkipReason.noWrite')
        default:
            return reason
    }
}

/** 按原因展开验证跳过计数（旧 summaryJson 缺分组字段时返回空数组，由总数兜底）。 */
export const verificationSkipBreakdown = (summary: Record<string, unknown> | null): BreakdownRow[] => {
    const grouped = nestedCounts(summary?.verificationSkippedByReason)
    return VERIFICATION_SKIP_REASON_ORDER
        .map((key) => ({ key, count: countValue(grouped[key]) }))
        .filter((row) => row.count > 0)
}

/** 验证跳过对交付的影响文案（与 core 的 `formatVerificationSkipImpact` 同口径；未知值返回空串）。 */
export const verificationSkipImpactLabel = (reason: string, t: Translator): string => {
    switch (reason) {
        case 'budget':
            return t('runs.verificationSkipImpact.blocked')
        case 'no-write':
            return t('runs.verificationSkipImpact.noContent')
        default:
            return ''
    }
}

/**
 * 验证跳过原因摘要（tooltip 文案）：`预算不足: 1（阻断交付）· 本次无写入: 2（无交付内容）`。
 *
 * 附交付影响后，「修了 N 条、交付 0 条」可直接在运行详情解释；与报告 `Delivery impact` 列同源。
 * 无分组数据时为空串。
 */
export const verificationSkipSummary = (
    summary: Record<string, unknown> | null,
    t: Translator,
): string => verificationSkipBreakdown(summary)
    .map((row) => {
        const impact = verificationSkipImpactLabel(row.key, t)
        return impact
            ? t('runs.verificationSkipSummaryItem', {
                reason: verificationSkipReasonLabel(row.key, t),
                count: row.count,
                impact,
            })
            : `${verificationSkipReasonLabel(row.key, t)}: ${row.count}`
    })
    .join(' · ')

/** 本次运行拦截的非白名单外联数（`summary.networkViolations`）。 */
export const networkViolations = (summary: Record<string, unknown> | null) => summaryNumber(summary, 'networkViolations')

/** 本次运行记录的外联审计条数（`summary.networkAudited`，含白名单命中）。 */
export const networkAudited = (summary: Record<string, unknown> | null) => summaryNumber(summary, 'networkAudited')

/** 本次运行从执行子进程环境中过滤掉的平台密钥类变量个数（`summary.envFilteredKeys`）。 */
export const envFilteredKeys = (summary: Record<string, unknown> | null) => summaryNumber(summary, 'envFilteredKeys')

/** 审计代理注入状态（`summary.networkAuditInjection`；旧 summary 缺字段时为空串）。 */
export const networkAuditInjection = (summary: Record<string, unknown> | null): string => {
    const value = summary?.networkAuditInjection
    return typeof value === 'string' ? value : ''
}

/** 落库的最小化外联目标（最多 20 条；旧 summaryJson 缺该字段时为空）。 */
export const networkViolationTargets = (summary: Record<string, unknown> | null) => {
    const value = summary?.networkViolationTargets
    if (!Array.isArray(value)) {
        return [] as { source: string, method: string, target: string }[]
    }
    return value.flatMap((item) => {
        if (!item || typeof item !== 'object') {
            return []
        }
        const record = item as Record<string, unknown>
        const target = typeof record.target === 'string' ? record.target : ''
        if (!target) {
            return []
        }
        return [{
            source: typeof record.source === 'string' ? record.source : 'proxy',
            method: typeof record.method === 'string' ? record.method : 'GET',
            target,
        }]
    })
}

/**
 * 外联审计提示文本（tooltip）：`已审计 N 条 · proxy GET evil.example.com · …`。
 * 无违规目标时只给审计条数（allowlist 命中摘要）；两者都没有时为空串。
 */
export const networkViolationSummary = (
    summary: Record<string, unknown> | null,
    t?: Translator,
): string => {
    const audited = networkAudited(summary)
    const targets = networkViolationTargets(summary)
        .map((entry) => `${entry.source} ${entry.method} ${entry.target}`)
        .join(' · ')
    if (!audited && !targets) {
        return ''
    }
    let auditedText = ''
    if (audited) {
        auditedText = t ? t('runs.networkAudited', { count: audited }) : `audited ${audited}`
    }
    return [auditedText, targets].filter(Boolean).join(' · ')
}

/** 自包含交付记录（`summary.delivery`；旧 summaryJson 缺该字段时为 undefined）。 */
export const runDelivery = (summary: Record<string, unknown> | null) => {
    const value = summary?.delivery
    if (!value || typeof value !== 'object') {
        return undefined
    }
    const record = value as Record<string, unknown>
    const status = typeof record.status === 'string' ? record.status : ''
    const deliveredBy = typeof record.deliveredBy === 'string' ? record.deliveredBy : ''
    if (!status || !deliveredBy) {
        return undefined
    }
    return {
        status,
        deliveredBy,
        branch: typeof record.branch === 'string' ? record.branch : undefined,
        commitSha: typeof record.commitSha === 'string' ? record.commitSha : undefined,
    }
}

/** 跳过总数（`summary.alertsSkipped`）。 */
export const skippedTotal = (summary: Record<string, unknown> | null) => summaryNumber(summary, 'alertsSkipped')

/** 截断总数（`summary.alertsTruncated`）。 */
export const truncatedTotal = (summary: Record<string, unknown> | null) => summaryNumber(summary, 'alertsTruncated')

/**
 * 按原因展开跳过计数；旧 summaryJson 缺 `alertsSkippedByReason` 时回退为单行 `other`，
 * 展示层用 `total - sum(known)` 补齐，保证总数不丢。
 */
export const skippedBreakdown = (summary: Record<string, unknown> | null): BreakdownRow[] => {
    const grouped = nestedCounts(summary?.alertsSkippedByReason)
    const rows: BreakdownRow[] = SKIP_REASON_ORDER
        .map((key) => ({ key, count: countValue(grouped[key]) }))
        .filter((row) => row.count > 0)
    const other = Math.max(0, skippedTotal(summary) - rows.reduce((sum, row) => sum + row.count, 0))
    if (other > 0) {
        rows.push({ key: 'other', count: other })
    }
    return rows
}

/** 按严重级别展开截断计数；旧 summaryJson 缺分组字段时回退为单行 `other`。 */
export const truncatedBreakdown = (summary: Record<string, unknown> | null): BreakdownRow[] => {
    const grouped = nestedCounts(summary?.alertsTruncatedBySeverity)
    const rows: BreakdownRow[] = SEVERITY_DISPLAY_ORDER
        .map((key) => ({ key, count: countValue(grouped[key]) }))
        .filter((row) => row.count > 0)
    const other = Math.max(0, truncatedTotal(summary) - rows.reduce((sum, row) => sum + row.count, 0))
    if (other > 0) {
        rows.push({ key: 'other', count: other })
    }
    return rows
}

/** 发现总数 = 已评估 + 截断，用于「未修复 / 总数」披露。 */
export const totalDiscoveredAlerts = (summary: Record<string, unknown> | null) =>
    alertsFound(summary) + truncatedTotal(summary)

export const alertsFound = (summary: Record<string, unknown> | null) => summaryNumber(summary, 'alertsFound')

/**
 * 未修复告警数：优先读 `summary.alertsUnfixed`（告警级 canonical）；
 * 旧 summary 缺 `alertsUnfixed` 字段时回退 `found − alertsFixed − alertsConverged`（action 级近似，下限 0）。
 *
 * 归因原则与 [platform-notification.md §7.1](../../../docs/design/governance/platform-notification.md#71-高危与未修复口径)
 * 一致（本函数读运行期 summary 快照，后续 supersede 不回溯）：`converged`（本地已满足、无需升级）不计入未修复；`failed` / `skipped` / 不可自动修复
 * 都属于「本次未修复」，在 UI 中可见但不改变 exit code / 运行状态。
 *
 * 截断告警不在此口径内（引擎只把 `limited` 写入 `alertsFound`），由 `truncatedBreakdown`
 * 单独披露；`totalDiscoveredAlerts` 把截断计入总数用于「未修复 / 总数」展示。
 */
export const unfixedAlerts = (summary: Record<string, unknown> | null) => {
    // 优先读告警级 canonical 字段；旧 summaryJson 缺失时回退 action 级近似公式
    const canonical = summary?.alertsUnfixed
    if (typeof canonical === 'number' && Number.isFinite(canonical)) {
        return Math.max(0, canonical)
    }
    return Math.max(0, alertsFound(summary) - summaryNumber(summary, 'alertsFixed') - summaryNumber(summary, 'alertsConverged'))
}

interface RunOutcomeView {
    status: string
    summary?: Record<string, unknown> | null
    error?: { code?: string | null } | null
    environmentalFailureCount?: number | null
}

/** 字节数 → 人类可读（UI；null / 非法值显示 —，不伪造成 0 B）。 */
export const formatBytes = (bytes: number | null | undefined): string => {
    if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) {
        return '—'
    }
    if (bytes < 1024) {
        return `${bytes} B`
    }
    const units = ['KiB', 'MiB', 'GiB', 'TiB', 'PiB']
    let value = bytes / 1024
    let unitIndex = 0
    while (value >= 1024 && unitIndex < units.length - 1) {
        value /= 1024
        unitIndex++
    }
    return `${value.toFixed(1)} ${units[unitIndex]}`
}

/**
 * 环境性失败事件数：优先读落库列（新数据），回退 summary 快照（旧数据 / 测试）。
 * 两处都缺失 → 0；该口径不归因目标仓库，UI 只提示「可见」。
 */
export const environmentalFailureCount = (run: RunOutcomeView) => {
    const persisted = run.environmentalFailureCount
    if (typeof persisted === 'number' && Number.isFinite(persisted)) {
        return Math.max(0, persisted)
    }
    return summaryNumber(run.summary ?? null, 'environmentalFailures')
}

/**
 * 运行是否「结果缺失」（不能展示告警数 / 已修复数）。
 *
 * - `failed` / `completed` / `degraded` 但无 `summaryJson`（如执行超时、编排失败）
 * - 或明确 `execution_timeout`（即使意外带了半截 summary，也按缺失展示，避免「0 告警」误导）
 *
 * `pending` / `running` / `dispatched` 属于「尚未就绪」，不是缺失，返回 false。
 */
export const isRunResultMissing = (run: RunOutcomeView) => {
    if (run.status === 'pending' || run.status === 'running' || run.status === 'dispatched') {
        return false
    }
    return run.summary === null || run.summary === undefined || run.error?.code === 'execution_timeout'
}

/**
 * 运行模式标签：复用 `scan-options` 的选项单一事实源（标签口径漂移防护）。
 * 未知模式（历史数据 / 未来枚举扩展）原样返回，故用 `find` + 兜底。
 */
export const runModeLabel = (mode: string, t: Translator) =>
    scanModeOptions(t).find((option) => option.value === mode)?.label ?? mode

/** 孤儿运行证据所需的最小切片（与详情 DTO 结构兼容） */
export interface RunLogEvidenceView {
    status: string
    logs?: unknown[] | null
    error?: { code?: string | null, noExecutionLogs?: boolean | null } | null
}

/**
 * 「孤儿运行且没有执行日志」——以落库证据 `errorJson.noExecutionLogs` 为唯一事实源。
 *
 * - stale cleanup 只在 **running** 孤儿零日志时写 `true`；`pending` 孤儿（从未开始执行）与
 *   `github-action`（执行器不采集日志）恒写 `false`，因此不会把「从未开始」误报为「进程被杀」。
 * - 旧行（本字段上线前）不命中，宁可少提示也不误报。
 * - `logsJson` 只在执行器收尾落库：零日志只能说明「未走完收尾即被终止」，不能定位被杀时点
 *   （启动阶段被杀与运行中段被杀都无法区分），文案不得超出该范围。
 */
export const isOrphanRunWithoutLogs = (run: RunLogEvidenceView) =>
    run.status === 'failed'
    && run.error?.code === 'orphan_run'
    && run.error?.noExecutionLogs === true
    && (run.logs?.length ?? 0) === 0

export const runExecutorLabel = (executorKind: string, t: Translator) => {
    switch (executorKind) {
        case 'github-action':
            return t('repos.githubAction')
        case 'sandbox':
            return t('repos.sandboxContainer')
        default:
            return t('repos.platformContainer')
    }
}

/**
 * 失败阶段下拉选项顺序（与 `server/services/run-failure-classify.ts` 的 `RUN_FAILURE_STAGES` 同序；
 * 分类口径单一事实源在服务端，前端仅复制枚举词汇用于筛选控件）。
 */
export const RUN_FAILURE_STAGE_OPTIONS = [
    'source',
    'clone',
    'install',
    'fix',
    'verify',
    'deliver',
    'runtime',
    'cleanup',
    'unknown',
] as const

/** 处置建议下拉选项顺序（同上） */
export const RUN_FAILURE_KIND_OPTIONS = ['transient', 'deterministic', 'unknown'] as const

/**
 * 批量日志导出的**全量导出**运行数上限（前端镜像，仅用于预判「导出全部筛选结果」是否可用）。
 *
 * 权威值在服务端 `server/api/runs/logs-export.get.ts` 的 `MAX_EXPORT_RUNS`（超限 413 兜底）；
 * 前端镜像只决定菜单项的可点状态与文案，两类漂移后果均为「提示与 413 不一致」而不会放行越权导出。
 * 两侧等值由 `server/api/runs/runs-logs.test.ts` 的断言锁定。
 */
export const EXPORT_RUNS_LIMIT = 100

/** 导出范围菜单项（纯渲染数据；`command` 由页面注入，便于单测覆盖两档文案与禁用态） */
export interface ExportScopeItem {
    label: string
    disabled: boolean
}

/**
 * 「导出全部筛选结果」菜单项（SplitButton 二级入口）。
 *
 * 主按钮已覆盖「当前页」，菜单只承载全量一档：命中数 > `EXPORT_RUNS_LIMIT` 时禁用并标注原因
 * （超限点按只会拿到 413，禁用可免去一次必然失败的操作）。
 */
export const buildExportScopeItems = (total: number, t: Translator): ExportScopeItem[] => {
    const overLimit = total > EXPORT_RUNS_LIMIT
    return [
        {
            label: overLimit
                ? t('scans.runList.exportAllLogsOverLimit', { total, limit: EXPORT_RUNS_LIMIT })
                : t('scans.runList.exportAllLogs', { total }),
            disabled: overLimit,
        },
    ]
}

/** 失败阶段 i18n 标签（null → null；未知阶段原样返回） */
export const failureStageLabel = (stage: string | null | undefined, t: Translator): string | null => {
    if (!stage) {
        return null
    }
    return ({
        source: t('runs.failureStage.source'),
        clone: t('runs.failureStage.clone'),
        install: t('runs.failureStage.install'),
        fix: t('runs.failureStage.fix'),
        verify: t('runs.failureStage.verify'),
        deliver: t('runs.failureStage.deliver'),
        runtime: t('runs.failureStage.runtime'),
        cleanup: t('runs.failureStage.cleanup'),
        unknown: t('runs.failureStage.unknown'),
    } as Record<string, string>)[stage] ?? stage
}

/** 处置建议 i18n 标签（null → null；未知值原样返回） */
export const failureKindLabel = (kind: string | null | undefined, t: Translator): string | null => {
    if (!kind) {
        return null
    }
    return ({
        transient: t('runs.failureKind.transient'),
        deterministic: t('runs.failureKind.deterministic'),
        unknown: t('runs.failureKind.unknown'),
    } as Record<string, string>)[kind] ?? kind
}

export const formatRunDuration = (
    startedAt: string | null,
    finishedAt: string | null,
    t: Translator,
) => {
    if (!startedAt || !finishedAt) {
        return '—'
    }
    const started = new Date(startedAt).getTime()
    const finished = new Date(finishedAt).getTime()
    if (!Number.isFinite(started) || !Number.isFinite(finished) || finished < started) {
        return '—'
    }
    const seconds = (finished - started) / 1000
    const formattedSeconds = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(seconds)
    return t('alerts.runDurationSeconds', { seconds: formattedSeconds })
}

/** 单条验证超时披露（`summary.verificationTimeoutRecords`）。 */
export interface VerificationTimeoutView {
    repository: string
    command: string
    durationMs: number
    timeoutMs: number | null
    gapMs: number | null
}

/** 运行级执行超时披露（`summary.executionTimeout`；合成快照）。 */
export interface ExecutionTimeoutView {
    limitMs: number | null
    durationMs: number | null
    gapMs: number | null
    command: string | null
    commandTimeoutMs: number | null
    phase: string | null
}

const nonNegativeNumber = (value: unknown): number | null =>
    typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null

const nonEmptyString = (value: unknown): string | null =>
    typeof value === 'string' && value.trim().length > 0 ? value : null

/** 验证命令超时次数（`summary.verificationTimeouts`；旧 summary 缺失 → 0）。 */
export const verificationTimeouts = (summary: Record<string, unknown> | null) =>
    summaryNumber(summary, 'verificationTimeouts')

/** 验证超时逐条记录（`summary.verificationTimeoutRecords`，最多 10 条；脏数据忽略）。 */
export const verificationTimeoutRecords = (
    summary: Record<string, unknown> | null,
): VerificationTimeoutView[] => {
    const raw = summary?.verificationTimeoutRecords
    if (!Array.isArray(raw)) {
        return []
    }
    return raw
        .filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
        .flatMap((record) => {
            const repository = nonEmptyString(record.repository)
            const command = nonEmptyString(record.command)
            const durationMs = nonNegativeNumber(record.durationMs)
            if (!repository || !command || durationMs === null) {
                return []
            }
            const timeoutMs = nonNegativeNumber(record.timeoutMs)
            const gapRaw = nonNegativeNumber(record.gapMs)
            return [{
                repository,
                command,
                durationMs,
                timeoutMs,
                gapMs: gapRaw ?? (timeoutMs !== null ? Math.max(0, durationMs - timeoutMs) : null),
            }]
        })
        .slice(0, 10)
}

/**
 * 运行级执行超时披露（`summary.executionTimeout`；旧 run 无该字段 → null）。
 *
 * 只接受 `code === 'execution_timeout'` 的对象；缺字段 / 脏数据逐项降级为 null
 * （UI 显示「未记录」而不是编造数值）。
 */
export const executionTimeoutDisclosure = (
    summary: Record<string, unknown> | null,
): ExecutionTimeoutView | null => {
    const raw = summary?.executionTimeout
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return null
    }
    const record = raw as Record<string, unknown>
    if (record.code !== 'execution_timeout') {
        return null
    }
    return {
        limitMs: nonNegativeNumber(record.limitMs),
        durationMs: nonNegativeNumber(record.durationMs),
        gapMs: nonNegativeNumber(record.gapMs),
        command: nonEmptyString(record.command),
        commandTimeoutMs: nonNegativeNumber(record.commandTimeoutMs),
        phase: nonEmptyString(record.phase),
    }
}
