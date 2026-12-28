// result-assembly.ts：从 app/helpers.ts 拆出的"结果汇总"段落。
// 控制 app/helpers.ts 行数（max-lines 800），保持向后兼容：原 helpers.ts 通过
// re-export 透出以下函数，内部消费者无需调整 import。
import {
    buildAlertOutcomes,
    buildVerificationTimeoutRecord,
    isAlertFixedByActions,
    summarizeSkippedByPackage,
    type RunReportConfig,
    type RunResult,
    type AiUsageAggregate,
    type SupplyChainWarning,
    type VerificationsSkippedByReason,
    type VerificationTimeoutRecord,
    type Logger,
} from '@dependfix/core'
import type { AiUsage } from '../ai/usage'
import { isRepoVerificationBlocked } from '../runners/verification-gate'
import { getEnvHardeningSnapshot } from '../runners/env-hardening'
import { buildWaiverReport } from '../waivers'
import type { AppContext } from './helpers'

// ---------------------------------------------------------------------------
// Result assembly
// ---------------------------------------------------------------------------

/**
 * 汇总所有动作到 summary（alertsSkipped / alertsConverged 已在 repo-fix 修复管线中累加）。
 *
 * `environmentalFailures` 取 `ENVIRONMENT_ERROR` 审计条目数：该类别是环境性失败的单一审计事实
 * （lockfile-repair 与合批 / 多版本 / 成员 / 常规分组 / 跨线安装路径均落此类别），避免同时按 action
 * 标记计数造成同一事件双计（lockfile-repair 失败会同时产生 action.environmentalFailure 与一条
 * ENVIRONMENT_ERROR）。
 * 带 `environmentalFailure` 标记的动作不归因本次运行：不计入 `alertsFixed` / `alertsFailed`
 * （升级链路四条消费点见 docs/design/modules/dependency-fixer-records.md §12.16）。
 */
export function computeSummary(
    ctx: Pick<AppContext, 'allActions' | 'allAlerts' | 'allErrors' | 'alertsDisabled' | 'repoResults' | 'summary'> & {
        deliverySkips?: AppContext['deliverySkips']
    },
): void {
    const { allActions, allAlerts, allErrors, alertsDisabled, repoResults, summary } = ctx

    let fixed = 0
    let failed = 0
    let lockfileRepairs = 0
    let verificationsPassed = 0
    let verificationsFailed = 0

    for (const action of allActions) {
        // noOp（如 code-scanning 修复时文件已合规）不计入 fixed/failed（口径与 repoResults 一致）
        if (action.noOp) {
            continue
        }
        // AI 辅助动作（ai-patch 修复 / ai-suggestion 建议）是过程证据，不计入 fixed/failed——
        // 告警结果由主动作（major-upgrade 等）代表，避免同告警重复计数
        if (action.strategy === 'ai-patch' || action.strategy === 'ai-suggestion') {
            continue
        }
        // override 生命周期清理不是告警修复动作：不把删除冗余 override 计入 alertsFixed / alertsFailed
        if (action.strategy === 'override-lifecycle') {
            continue
        }
        // 环境性安装失败（不归因）：既不计 failed（alertsFailed），也不计 fixed——
        // 与出口码 `hasFailures` 的非归因谓词同源，计数单列在 `environmentalFailures`
        if (action.environmentalFailure) {
            continue
        }
        if (action.type === 'dependency-upgrade' || action.type === 'code-scanning-fix') {
            if (action.success) {
                fixed++
            } else {
                failed++
            }
        }
        if (action.type === 'lockfile-repair' && action.success) {
            lockfileRepairs++
        }
        if (action.type === 'verification') {
            if (action.success) {
                verificationsPassed++
            } else {
                verificationsFailed++
            }
        }
    }

    const fixable = allAlerts.filter((a) => a.fixable).length

    // 用 repoResults 而非 config.repositories：pnpm-audit + 无 remote 时
    // config.repositories 为空但实际处理了 1 个 local 仓库（报告可审计性）
    summary.repositoriesScanned = repoResults.length
    summary.alertsFound = allAlerts.length
    summary.alertsFixable = fixable
    summary.alertsFixed = fixed
    // 告警级未修复数：同包多告警可能共用一个成功 action，不能用 alertsFixed（action 数）做减法
    const fixedAlertCount = allAlerts.filter((alert) => isAlertFixedByActions(alert, allActions)).length
    summary.alertsUnfixed = Math.max(0, allAlerts.length - fixedAlertCount - summary.alertsConverged)
    summary.alertsFailed = failed
    // 环境性失败可见性（不归因）：按审计条目计数，与 exitCode / alertsFailed 保持独立口径。
    summary.environmentalFailures = allErrors.filter((error) => error.category === 'ENVIRONMENT_ERROR').length
    // 方案 A：未启用 ≠ 失败，单列计数（不计入 alertsFailed / errors）。
    // 按仓库去重（而非源级记录数）：同仓库多源未启用只计 1 次，与表头「(repos)」口径一致
    summary.reposWithAlertsDisabled = new Set(
        alertsDisabled
            .filter((r) => r.status === undefined || r.status === 'disabled')
            .map((r) => r.repository),
    ).size
    summary.lockfileRepairs = lockfileRepairs
    summary.verificationsPassed = verificationsPassed
    summary.verificationsFailed = verificationsFailed
    // 验证命令超时次数（按命令实例计；environment-limited，不构成既有失败豁免证据）
    summary.verificationTimeouts = ctx.allActions.filter((action) => (
        action.type === 'verification' && action.timedOut === true
    )).length
    // 主动跳过验证（预算 / 0 写入）：按仓库计数 + 按原因分组；不交付、不回滚，供报告 / 平台披露
    const skippedByReason: VerificationsSkippedByReason = {}
    for (const result of repoResults) {
        const reason = result.verificationSkipped
        if (!reason) {
            continue
        }
        skippedByReason[reason] = (skippedByReason[reason] ?? 0) + 1
    }
    summary.verificationsSkipped = Object.values(skippedByReason).reduce((sum, count) => sum + (count ?? 0), 0)
    summary.verificationSkippedByReason = skippedByReason
    // 修复前基线链被短路的命令数（按命令计）：未采样 ≠ 通过，平台详情据此披露
    summary.baselineSkippedCommands = repoResults.reduce(
        (sum, result) => sum + (result.baselineSkippedCommands?.length ?? 0),
        0,
    )
    // 命令级 OOM（非运行级 cgroup OOM）：按命令计数 + 去重命令名（上限 10，随 summary 快照披露）。
    // 命令级 OOM 不改变运行失败率：失败率看运行终态与 verificationBlocking，不看该计数。
    const oomActions = ctx.allActions.filter((action) => action.oomKilled === true)
    summary.commandOomKills = oomActions.length
    const oomCommands = [...new Set(oomActions.map((action) => action.target))].slice(0, 10)
    if (oomCommands.length > 0) {
        summary.commandOomCommands = oomCommands
    } else {
        delete summary.commandOomCommands
    }
    // 交付跳过（基线红）：按去重后的仓库集计数；载体计数按 run 级记录派生（幂等，可重复调用）
    const deliverySkips = ctx.deliverySkips ?? []
    summary.deliverySkipped = new Set(deliverySkips.flatMap((record) => record.repositories)).size
    summary.deliverySkipIssues = deliverySkips.filter((record) => record.carrier.issue?.created === true).length
    summary.deliverySkipDraftPrs = deliverySkips.filter((record) => Boolean(record.carrier.draftPr)).length
    // PR 交付计数器由编排层在事件点累加（此处不重置，避免 computeSummary 多次调用清零）：
    // prsOpened / prsSkippedByFingerprint / prsClosedAfterFailure / checksTimedOut
}

/**
 * 计算运行级环境硬化增量（当前快照 − 运行起点基线）。
 *
 * 只记计数、不记键名；增量为 0（或基线缺省）时返回 `undefined`，报告与运行详情据此不渲染该段。
 * 并发运行共享进程级计数器：增量是**下界近似**（另一次运行同时过滤会被计入本次），
 * 生产默认并发 1，该边界写入 `executor-process-isolation.md §8.7`。
 */
function resolveEnvHardeningDelta(
    baseline?: { filteredKeys: number, filteredCommands: number },
): { filteredKeys: number, filteredCommands: number } | undefined {
    if (!baseline) {
        return undefined
    }
    const snapshot = getEnvHardeningSnapshot()
    const filteredKeys = Math.max(0, (snapshot?.filteredKeys ?? 0) - baseline.filteredKeys)
    const filteredCommands = Math.max(0, (snapshot?.filteredCommands ?? 0) - baseline.filteredCommands)
    if (filteredKeys === 0 && filteredCommands === 0) {
        return undefined
    }
    return { filteredKeys, filteredCommands }
}

export function buildRunResult(
    ctx: Pick<AppContext, 'config' | 'runId' | 'startedAt' | 'finishedAt' | 'summary' | 'repoResults' | 'allAlerts' | 'allActions' | 'allErrors' | 'alertsDisabled' | 'ciAlignment' | 'attemptTracking' | 'prCheckWatch' | 'alertOutcomes' | 'deliverySkips' | 'delivery' | 'envHardeningBaseline' | 'waiverResults'>,
    aiUsage?: AiUsageAggregate, supplyChainWarnings?: SupplyChainWarning[],
): RunResult {
    const reportConfig: RunReportConfig = {
        mode: ctx.config.mode,
        severityThreshold: ctx.config.severityThreshold,
        repositories: ctx.config.repositories,
        dryRun: ctx.config.dryRun,
        createPullRequest: ctx.config.createPullRequest,
        maxAlertsPerRepository: ctx.config.maxAlertsPerRepository,
        alertSource: ctx.config.alertSource,
        codeScanningEnabled: ctx.config.codeScanningEnabled,
        codeQualityEnabled: ctx.config.codeQualityEnabled,
        ...(ctx.config.waiverMode && ctx.config.waiverMode !== 'off' ? { waiverMode: ctx.config.waiverMode } : {}),
    }

    const alertOutcomes = buildAlertOutcomes(ctx.allAlerts, ctx.allActions, ctx.alertOutcomes)
    // 验证超时披露记录：按命令实例逐条（最多 10 条），与 summary.verificationTimeouts 同源
    const verificationTimeouts: VerificationTimeoutRecord[] = ctx.allActions
        .filter((action) => action.type === 'verification' && action.timedOut === true)
        .slice(0, 10)
        .map((action) => buildVerificationTimeoutRecord({
            repository: action.repository,
            command: action.target,
            durationMs: action.durationMs,
            timeoutMs: action.timeoutMs,
        }))
    // 运行级环境硬化计数（只记个数）：取「当前快照 − 运行起点基线」的增量，避免同进程内
    // 前一次运行（或并发运行）的计数串入本次。基线缺省（测试直接构造 ctx）⇒ 不披露。
    const envHardening = resolveEnvHardeningDelta(ctx.envHardeningBaseline)
    if (envHardening) {
        ctx.summary.envFilteredKeys = envHardening.filteredKeys
    } else {
        delete ctx.summary.envFilteredKeys
    }

    if (ctx.config.waiverMode === 'report') {
        ctx.summary.waiverMode = 'report'
    }
    const waiverReport = ctx.config.waiverMode === 'report' && ctx.waiverResults && ctx.waiverResults.length > 0
        ? buildWaiverReport('report', ctx.waiverResults)
        : undefined

    return {
        runId: ctx.runId,
        startedAt: ctx.startedAt,
        finishedAt: ctx.finishedAt,
        config: reportConfig,
        summary: ctx.summary,
        repositories: ctx.repoResults,
        alerts: ctx.allAlerts,
        actions: ctx.allActions,
        errors: ctx.allErrors,
        aiUsage: aiUsage && aiUsage.calls > 0 ? aiUsage : undefined,
        verificationTimeouts: verificationTimeouts.length > 0 ? verificationTimeouts : undefined,
        supplyChainWarnings: supplyChainWarnings && supplyChainWarnings.length > 0 ? supplyChainWarnings : undefined,
        alertsDisabled: ctx.alertsDisabled.length > 0 ? ctx.alertsDisabled : undefined,
        ciAlignment: ctx.ciAlignment && ctx.ciAlignment.length > 0 ? ctx.ciAlignment : undefined,
        attemptTracking: ctx.attemptTracking && ctx.attemptTracking.length > 0 ? ctx.attemptTracking : undefined,
        alertOutcomes: alertOutcomes.length > 0 ? alertOutcomes : undefined,
        prCheckWatch: ctx.prCheckWatch && ctx.prCheckWatch.attempts.length > 0 ? ctx.prCheckWatch : undefined,
        deliverySkips: ctx.deliverySkips && ctx.deliverySkips.length > 0 ? ctx.deliverySkips : undefined,
        delivery: ctx.delivery,
        envHardening,
        ...(waiverReport ? { waiverReport } : {}),
    }
}

/**
 * 聚合一次 AI 研判消耗到 run 级累计。
 * - 单次未调用（usage 为 undefined）幂等返回原累计
 * - 成本合并：任一侧 undefined 时结果 undefined（模型无单价 → 不做误导性估算）
 */
export function mergeAiUsage(
    aggregate: AiUsageAggregate | undefined,
    usage: AiUsage | undefined,
): AiUsageAggregate | undefined {
    if (!usage || usage.calls === 0) {
        return aggregate
    }
    const next: AiUsageAggregate = {
        calls: (aggregate?.calls ?? 0) + usage.calls,
        inputTokens: (aggregate?.inputTokens ?? 0) + usage.inputTokens,
        outputTokens: (aggregate?.outputTokens ?? 0) + usage.outputTokens,
        totalTokens: (aggregate?.totalTokens ?? 0) + usage.totalTokens,
    }
    // 成本合并语义：
    // - 首次聚合（aggregate 为空）→ 直接采用本次成本（含 undefined）
    // - 两侧均有单价 → 相加
    // - 已有累计成本而本次无单价（或反之）→ 整体 undefined（同模型单价一致，
    //   混合只会由异常配置产生，保守不估算，避免误导）
    if (aggregate === undefined) {
        next.estimatedCostUsd = usage.estimatedCostUsd
    } else if (aggregate.estimatedCostUsd === undefined || usage.estimatedCostUsd === undefined) {
        next.estimatedCostUsd = undefined
    } else {
        next.estimatedCostUsd = aggregate.estimatedCostUsd + usage.estimatedCostUsd
    }
    return next
}

/**
 * "跳过类"审计条目 category 白名单：这些是预期内、**不归因本次运行**的行为，不应影响 exit code。
 *
 * - `OVERRIDE_PROTECTED`：保护名单命中，主动跳过 override 写入
 * - `SCRIPT_NOT_FOUND`：无对应 `package.json#scripts`，跳过该验证命令
 * - `PRE_EXISTING_FAILURE`：修复前即红的既有基线失败（`verificationBlocking === false`），
 *   目标仓库本就如此，不归因本次改动（口径见 [isRepoVerificationBlocked] 与
 *   [docs/design/modules/dependency-fixer-records.md 既有失败基线]）
 * - `ENVIRONMENT_ERROR`：环境性安装失败（信号终止 / 超时 / 无 stderr 诊断），
 *   无法归因目标仓库（与既有失败基线同族口径；对应 action 的 `environmentalFailure` 标记）
 * - `ROLLBACK_GRANULARITY_DEGRADED`：单元级回滚不可用，显式降级整仓回滚（审计性，不归因失败）
 */
const SKIPPED_AUDIT_CATEGORIES = new Set<string>([
    'OVERRIDE_PROTECTED', // 保护名单命中，主动跳过 override 写入
    'SCRIPT_NOT_FOUND', // 无 test 脚本，跳过 pnpm test 验证
    'PRE_EXISTING_FAILURE', // 既有基线失败（本次改动前即为红），不归因本次运行
    'ENVIRONMENT_ERROR', // 环境性安装失败（无法归因目标仓库），不归因本次运行
    'ROLLBACK_GRANULARITY_DEGRADED', // 单元回滚不可用，显式降级为整仓回滚（审计性，不归因失败）
    'BUDGET_EXHAUSTED', // 运行预算不足，主动跳过未开始的工作（不归因目标仓库）
    'INSTALL_BASELINE_RETRY', // 锁文件修复成功后重试一次升级链（审计留痕，不归因失败）
])

/**
 * 计算退出码：
 * - 0: 全部仓库处理成功（无 failed actions、无 non-skipped errors）
 * - 1: 部分仓库失败
 * - 2: 全部仓库失败（或无仓库被成功处理）
 *
 * 语义注记：AI 辅助动作（ai-patch）失败计入 exit code（fail-safe——AI 修复失败
 * 说明 breaking change 未解决，应报红提醒人工），但不计入 summary.alertsFailed
 * （告警结果由主动作代表；见 computeSummary 的 ai 辅助动作排除规则）。
 *
 * "跳过类"审计条目（OVERRIDE_PROTECTED / SCRIPT_NOT_FOUND）不计入 hasErrors，
 * 避免有意跳过导致 CI 常态非零退出。
 */
export function computeExitCode(
    ctx: Pick<AppContext, 'config' | 'allErrors' | 'allActions' | 'repoResults'>,
): number {
    const { config, allErrors, allActions, repoResults } = ctx
    const nonSkippedErrors = allErrors.filter((e) => !SKIPPED_AUDIT_CATEGORIES.has(e.category ?? ''))
    const hasErrors = nonSkippedErrors.length > 0
    // 既有失败（`preExisting`，仅验证 action 携带）与环境性安装失败（`environmentalFailure`，
    // lockfile-repair 与升级链路各消费点携带）均不归因本次运行，不计入失败动作——否则「仅既有失败 /
    // 环境性失败且无告警/修复产出」的运行仍会被判 exit 2（平台 `engine_exit_2` 误标 failed）
    const hasFailures = allActions.some((a) => !a.success && !a.preExisting && !a.environmentalFailure)
    // 保守判定：dry-run 下成功仓库的 verificationPassed 为 undefined、alertsCount 可能为 0，
    // 与失败仓库并存时会被判为"无成功"（返回 2 而非 1）——fail-safe 方向可接受
    //
    // 归因口径：只有「本次改动引入的验证失败」（`verificationBlocking === true`）才让该仓库不算成功；
    // **既有基线失败**（`verificationBlocking === false` 且 `verificationPassed === false`）不归因本次
    // 改动，不得据此判该仓库失败——与交付门禁 [findVerificationFailedRepos] 同源
    // （原实现直接用原始口径 `verificationPassed !== false`，会把「仅既有失败」的仓库判为失败 → exit 2 →
    //  平台 `engine_exit_2` 误标整次运行为失败）
    const hasRepoSuccess = repoResults.length > 0
        && repoResults.some((r) => !isRepoVerificationBlocked(r)
            && (r.alertsCount > 0 || r.fixed > 0 || r.verificationPassed === true))
    const hasCleanupSuccess = config.mode === 'cleanup-branches' // 该模式不填充 repoResults，以成功 branch-cleanup 判定
        && allActions.some((a) => a.success && a.type === 'branch-cleanup')
    const hasSuccess = hasRepoSuccess || hasCleanupSuccess

    if (!hasErrors && !hasFailures) {
        return 0
    }

    if (hasSuccess) {
        return 1
    }

    return 2
}

// ---------------------------------------------------------------------------
// Run-level conclusion
// ---------------------------------------------------------------------------

/** 结论行里最多列出的包数（超出折叠为计数，避免单行日志过长）。 */
const SKIPPED_PACKAGE_LOG_LIMIT = 8

/**
 * 运行级收官结论：把「被拦截的告警」按包收敛成一行，供日志输出。
 *
 * 只描述告警处置构成，不改变 `verificationSkipped='no-write'` 的语义（后者只说「未验证」）。
 * 无 skipped 记录时返回 `undefined`（不输出空结论行）。
 */
export function formatSkippedByPackageSummary(
    result: Pick<RunResult, 'alerts' | 'alertOutcomes'> & { summary?: RunResult['summary'] },
): string | undefined {
    const rows = summarizeSkippedByPackage(result.alerts, result.alertOutcomes)
    if (rows.length === 0) {
        // 链级跳过（例如基线安装失败后整条依赖链跳过）不会产生 skipped 结果：
        // 用未修复计数兜底，避免运行级结论只剩「本次无写入」。
        const unfixed = result.summary?.alertsUnfixed ?? 0
        return unfixed > 0 ? `[summary] ${unfixed} alert(s) not fixed — no skipped outcome recorded` : undefined
    }
    const total = rows.reduce((sum, row) => sum + row.count, 0)
    const shown = rows.slice(0, SKIPPED_PACKAGE_LOG_LIMIT).map((row) => {
        const target = row.highestTarget ? `→${row.highestTarget}` : ''
        const reasons = row.reasons.length > 0 ? ` (${row.reasons.join(', ')})` : ''
        return `${row.repository}:${row.packageName}${target} ×${row.count}${reasons}`
    })
    const hidden = rows.length - shown.length
    return `[summary] ${total} alert(s) blocked across ${rows.length} package group(s): `
        + `${shown.join(' · ')}${hidden > 0 ? ` · +${hidden} more` : ''}`
}

/** 输出运行级收官结论：有被拦告警时先给出按包构成（「0 写入」只是未验证原因）。 */
export function logSkippedByPackageSummary(
    logger: Pick<Logger, 'info'>,
    result: Pick<RunResult, 'alerts' | 'alertOutcomes'> & { summary?: RunResult['summary'] },
): void {
    const line = formatSkippedByPackageSummary(result)
    if (line) {
        logger.info(line)
    }
}
