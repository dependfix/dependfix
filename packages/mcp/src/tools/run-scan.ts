import { DependfixApp, DEFAULT_RUNTIME_CONFIG, type RuntimeConfig } from '@dependfix/engine'
import { isValidRepoIdentifier } from '@dependfix/core'
import { localProfileError } from '../platform'
import { createIsolatedWorkspace, type IsolatedWorkspace } from '../workdir'
import { requireToken, toToolError } from './errors'

/** `run_scan` 返回结构（RunResult 对齐 + 向后兼容）
 *
 * 字段对齐 `RunResult` 接口（packages/core/src/report/types.ts）：
 * - 8 字段保留（向后兼容——老客户端忽略未知字段）：
 *   ok / exitCode / runId / summary / repositories / errors
 * - 5 字段新增（RunResult 对齐）：
 *   startedAt / finishedAt / config / alerts / actions
 *
 * 2 字段可选（按 --ai 开启 + 供应链信号决定；不在 RunScanResult 必填）：
 *   aiUsage? / supplyChainWarnings?（暂不映射——避免 RunScanResult 类型膨胀）
 */
export type RunScanResult =
    | {
        ok: true
        exitCode: number
        runId: string
        summary: import('@dependfix/core').RunSummary
        repositories: Array<Record<string, unknown>>
        errors: Array<Record<string, unknown>>
        /** RunResult.startedAt：ISO 8601 字符串 */
        startedAt: string
        /** RunResult.finishedAt：ISO 8601 字符串 */
        finishedAt: string
        /** RunResult.config：本次运行配置快照（RuntimeConfig） */
        config: import('@dependfix/core').RunReportConfig
        /** RunResult.alerts：所有仓库合并归一化告警 */
        alerts: Array<import('@dependfix/core').NormalizedSecurityAlert>
        /** RunResult.actions：所有仓库合并的修复动作 */
        actions: Array<import('@dependfix/core').FixAction>
    }
    | { ok: false, error: string }

/**
 * `run_scan`：对目标仓库执行 dependfix 扫描并修复。
 * 凭据从 GITHUB_TOKEN 环境变量读取；report-only 无需 clone，
 * fix / fix-and-pr 在隔离临时目录浅克隆目标仓库后执行，结束后（含失败）清理。
 */
export const runScan = async (input: {
    repo: string
    mode: 'report-only' | 'fix' | 'fix-and-pr'
    severity: string
    code_scanning?: boolean
    max_alerts?: number
    max_concurrency?: number
    dry_run?: boolean
    allow_major_upgrade?: boolean
    ai_enabled?: boolean
    ai_provider?: 'openai-compatible' | 'anthropic'
    ai_model?: string
    ai_trigger?: 'failure' | 'major' | 'both'
}): Promise<RunScanResult> => {
    const profileError = localProfileError()
    if (profileError) {
        return { ok: false, error: profileError }
    }
    const token = requireToken()
    if (typeof token !== 'string') {
        return token
    }

    // repo 格式校验复用 core（与 CLI 同源）
    if (!isValidRepoIdentifier(input.repo)) {
        return { ok: false, error: `repo 格式非法（预期 owner/repo，收到 ${input.repo}）` }
    }
    const [owner, repo] = input.repo.split('/')

    // 展开 cli 默认配置（maxAlerts/maxConcurrency/maxRetries/maxBackoff/alertSource/ai 默认等
    // 与 CLI 单一事实源对齐，避免手写默认值漂移），仅覆盖 tool 参数可控制字段。
    const defaultAi = DEFAULT_RUNTIME_CONFIG.ai
    const config: RuntimeConfig = {
        ...DEFAULT_RUNTIME_CONFIG,
        mode: input.mode,
        severityThreshold: input.severity as 'critical' | 'high' | 'medium' | 'all',
        repositories: [`${owner}/${repo}`],
        // dry-run 显式参数优先，缺省按 mode 推断（report-only 即只读）
        dryRun: input.dry_run ?? (input.mode === 'report-only'),
        createPullRequest: input.mode === 'fix-and-pr',
        commit: input.mode === 'fix',
        cleanupBranches: false,
        cleanupBranchesAuto: false,
        githubToken: token,
        codeScanningEnabled: input.code_scanning ?? DEFAULT_RUNTIME_CONFIG.codeScanningEnabled,
        allowMajorUpgrade: input.allow_major_upgrade ?? DEFAULT_RUNTIME_CONFIG.allowMajorUpgrade,
        maxAlertsPerRepository: input.max_alerts ?? DEFAULT_RUNTIME_CONFIG.maxAlertsPerRepository,
        maxConcurrency: input.max_concurrency ?? DEFAULT_RUNTIME_CONFIG.maxConcurrency,
        // AI 研判：展开 cli 默认（provider/model/baseUrl/trigger 与 CLI 对齐），
        // 仅覆盖开关与显式参数；apiKey 只从 env 读取（DEPENDFIX_AI_API_KEY），
        // 禁止经 tool 参数传入（防客户端日志泄露）。
        // defaultAi 收窄：默认配置缺失时视为未开启（与类型声明一致，运行时恒有值）
        ai: input.ai_enabled && defaultAi
            ? {
                ...defaultAi,
                enabled: true,
                provider: input.ai_provider ?? defaultAi.provider,
                model: input.ai_model ?? defaultAi.model,
                trigger: input.ai_trigger ?? defaultAi.trigger,
                apiKey: process.env.DEPENDFIX_AI_API_KEY,
            }
            : undefined,
    }

    let workspace: IsolatedWorkspace | undefined
    try {
        if (input.mode !== 'report-only') {
            workspace = await createIsolatedWorkspace(input.repo, token)
        }
        const app = new DependfixApp({
            config,
            workDir: workspace?.workDir ?? process.cwd(),
            reportOutputDir: process.env.DEPENDFIX_MCP_REPORT_DIR ?? './dependfix-reports',
        })
        const { result, exitCode } = await app.run()

        return {
            ok: true,
            exitCode,
            runId: result.runId,
            summary: result.summary,
            repositories: result.repositories.map((r) => ({
                repository: r.repository,
                alertsCount: r.alertsCount,
                fixable: r.fixable,
                fixed: r.fixed,
                failed: r.failed,
                lockfileRepaired: r.lockfileRepaired,
                verificationPassed: r.verificationPassed ?? undefined,
                verificationBlocking: r.verificationBlocking ?? undefined,
                verificationSkipped: r.verificationSkipped ?? undefined,
                durationMs: r.durationMs,
            })),
            errors: result.errors.map((e) => ({
                repository: e.repository,
                stage: e.stage,
                category: e.category,
                message: e.message,
            })),
            startedAt: result.startedAt,
            finishedAt: result.finishedAt,
            config: result.config,
            alerts: result.alerts,
            actions: result.actions,
        }
    } catch (error) {
        return toToolError(error)
    } finally {
        if (workspace) {
            await workspace.cleanup().catch(() => undefined)
        }
    }
}
