import type { Octokit } from '@octokit/rest'
import { toErrorMessage, type AlertsDisabledRecord, type FixError, type Logger, type NormalizedSecurityAlert } from '@dependfix/core'
import { fetchPnpmAuditAlerts } from '../alerts'
import type { RuntimeConfig } from '../config'
import { fromPat } from '../auth'
import {
    createGitHubClient,
    discoverRepositories,
    fetchCodeQualityFindings,
    fetchCodeScanningAlerts,
    fetchDependabotAlerts,
    filterExplicitRepositories,
    mergeRepositories,
    probeAlertStatus,
    type RepoPolicy,
} from '../github'
import { resolveAlertRepositories, type AppContext } from './helpers'
import {
    alertSourceLabel,
    alertsDisabledHint,
    alertsFetchTokenHint,
    isAlertsDisabledError,
} from './token-hints'

/** fetchRepoAlerts 所需的最小上下文切片（AppContext 满足此结构）。 */
export interface FetchAlertsDeps {
    config: RuntimeConfig
    workDir: string
    logger: Logger
    allErrors: FixError[]
    /** alerts 功能未启用记录（方案 A：未启用 ≠ 失败，不计入 allErrors） */
    alertsDisabled: AlertsDisabledRecord[]
}

/**
 * 告警数据源统一入口：
 * - `github-dependabot`：Octokit 拉取 Dependabot alerts（alertsToken 优先）；
 *   `codeScanningEnabled` 时**并行**拉取 Code Scanning alerts（互不覆盖、互不回退）；
 *   `codeQualityEnabled` 时**并行**拉取 Code Quality findings（与 Code Scanning 同源独立开启）。
 *   三个 GitHub 源完全独立（可单独开启任意组合）。
 * - `pnpm-audit`：本地 `pnpm audit --json` 回退（无 token；repository 已由 resolveAlertRepositories 解析）
 *
 * per-source 错误隔离：并行源任一失败 → 记录该源 FETCH_FAILED 错误
 * （退出码保持非 0）并保留成功源数据继续处理；**无任何成功源且存在失败源**才抛错
 * （调用方 catch 记录仓库失败，保持 hint 语义）。未启用源（ALERTS_DISABLED）既不计成功
 * 也不计失败，但若其余源全部失败则判定仓库失败（避免以 0 告警冒充扫描成功）。
 */
export async function fetchRepoAlerts(deps: FetchAlertsDeps, repo: string): Promise<NormalizedSecurityAlert[]> {
    const { config, workDir } = deps
    if (config.alertSource === 'pnpm-audit') {
        return fetchPnpmAuditAlerts({ workDir, repository: repo })
    }
    const alertsClient = createAlertsClientFromConfig(config)
    const tokenConfigured = Boolean((config.alertsToken || config.githubToken || '').trim())
    const [owner, name] = repo.split('/')

    const [dependabotResult, codeScanningResult, codeQualityResult] = await Promise.allSettled([
        fetchDependabotAlerts(alertsClient, { owner, repo: name }),
        config.codeScanningEnabled
            ? fetchCodeScanningAlerts(alertsClient, { owner, repo: name })
            : Promise.resolve([] as NormalizedSecurityAlert[]),
        config.codeQualityEnabled
            ? fetchCodeQualityFindings(alertsClient, { owner, repo: name })
            : Promise.resolve([] as NormalizedSecurityAlert[]),
    ])

    const alerts: NormalizedSecurityAlert[] = []
    const failedSources: string[] = []
    let successfulSources = 0

    if (dependabotResult.status === 'fulfilled') {
        alerts.push(...dependabotResult.value)
        successfulSources++
    } else if (!await recordAlertSourceError(deps, repo, 'dependabot', dependabotResult.reason, { client: alertsClient, tokenConfigured })) {
        // 未启用 / 状态无法确认（不再写成定论）不算失败源；真实失败才推入
        failedSources.push('dependabot')
    }

    if (config.codeScanningEnabled) {
        if (codeScanningResult.status === 'fulfilled') {
            alerts.push(...codeScanningResult.value)
            successfulSources++
            deps.logger.info(`Fetched ${codeScanningResult.value.length} code scanning alerts for ${repo}`)
        } else if (!await recordAlertSourceError(deps, repo, 'code-scanning', codeScanningResult.reason, { client: alertsClient, tokenConfigured })) {
            failedSources.push('code-scanning')
        }
    }

    if (config.codeQualityEnabled) {
        if (codeQualityResult.status === 'fulfilled') {
            alerts.push(...codeQualityResult.value)
            successfulSources++
            deps.logger.info(`Fetched ${codeQualityResult.value.length} code quality findings for ${repo}`)
        } else if (!await recordAlertSourceError(deps, repo, 'code-quality', codeQualityResult.reason, { client: alertsClient, tokenConfigured })) {
            failedSources.push('code-quality')
        }
    }

    // 无任何成功源且存在失败源 → 抛第一个失败（调用方 catch 保持仓库失败语义 + token hint）。
    // 未启用源不计失败，但若其余启用源全失败，仓库仍应按失败处理（避免以 0 告警冒充扫描成功）。
    if (failedSources.length > 0 && successfulSources === 0) {
        let firstReason: unknown
        if (dependabotResult.status === 'rejected') {
            firstReason = dependabotResult.reason
        } else if (codeScanningResult.status === 'rejected') {
            firstReason = codeScanningResult.reason
        } else if (codeQualityResult.status === 'rejected') {
            firstReason = codeQualityResult.reason
        } else {
            firstReason = new Error(`failed to fetch alerts for ${repo}`)
        }
        throw firstReason
    }

    return alerts
}

/**
 * 拉取 waiver 评估所需的 open+dismissed 只读快照（仅 waiverMode=report 且 github-dependabot 源）。
 *
 * - 默认 / off：直接返回 openAlerts 副本，不触发任何额外 API 请求（行为不变）；
 * - report：在 openAlerts 之外补充 Dependabot dismissed，以及显式 opt-in Code Scanning 时的 dismissed；
 * - 失败按既有 per-source 语义隔离（记录错误 / 未启用状态），不污染修复用 open 告警集，也不改写 openAlerts；
 * - Code Scanning 默认关闭；只有 config.codeScanningEnabled=true 才拉取（需要 token security-events: read）。
 */
export async function fetchWaiverAlertSnapshot(
    deps: FetchAlertsDeps,
    repo: string,
    openAlerts: readonly NormalizedSecurityAlert[],
): Promise<NormalizedSecurityAlert[]> {
    const { config } = deps
    if (config.waiverMode !== 'report' || config.alertSource !== 'github-dependabot') {
        return [...openAlerts]
    }
    const alertsClient = createAlertsClientFromConfig(config)
    const tokenConfigured = Boolean((config.alertsToken || config.githubToken || '').trim())
    const [owner, name] = repo.split('/')
    const [dependabotDismissed, codeScanningDismissed] = await Promise.allSettled([
        fetchDependabotAlerts(alertsClient, { owner, repo: name, state: 'dismissed' }),
        config.codeScanningEnabled
            ? fetchCodeScanningAlerts(alertsClient, { owner, repo: name, state: 'dismissed' })
            : Promise.resolve([] as NormalizedSecurityAlert[]),
    ])
    const dismissed: NormalizedSecurityAlert[] = []
    if (dependabotDismissed.status === 'fulfilled') {
        dismissed.push(...dependabotDismissed.value)
    } else {
        await recordAlertSourceError(deps, repo, 'dependabot', dependabotDismissed.reason, { client: alertsClient, tokenConfigured })
    }
    if (config.codeScanningEnabled) {
        if (codeScanningDismissed.status === 'fulfilled') {
            dismissed.push(...codeScanningDismissed.value)
        } else {
            await recordAlertSourceError(deps, repo, 'code-scanning', codeScanningDismissed.reason, { client: alertsClient, tokenConfigured })
        }
    }
    const byKey = new Map<string, NormalizedSecurityAlert>()
    for (const alert of openAlerts) {
        byKey.set(`${alert.source}:${alert.id}`, alert)
    }
    for (const alert of dismissed) {
        const key = `${alert.source}:${alert.id}`
        if (!byKey.has(key)) {
            byKey.set(key, alert)
        }
    }
    return [...byKey.values()]
}

/**
 * 拉取 Dependabot alerts 使用的 client（双 token 设计）：
 * 优先使用 `alertsToken`（最小权限：仅 Dependabot alerts: read），
 * 缺省回退主 token（本地完整 PAT 场景）。
 * 背景详见 阶段归档（已知缺口 G2，见 docs/plan/archive/index.md）。
 */
function createAlertsClientFromConfig(config: RuntimeConfig): Octokit {
    return createGitHubClient({
        auth: fromPat(config.alertsToken || config.githubToken, {
            // 429 / rate limit 指数退避重试（0 可关闭；退避上限可配）
            retry: {
                maxRetries: config.maxRetries,
                maxBackoffMs: config.maxBackoffMs,
            },
        }),
    })
}

/**
 * 该仓库是否已记录「带 `source` 的 `FETCH_FAILED`」（per-source 信号）。
 *
 * 供仓库级 catch 去重：全部启用源失败时 `fetchRepoAlerts` 已逐源记录错误，
 * 再追加无 `source` 的仓库级同类信号会造成重复（日志汇总还会把它归入 unknown 分组）。
 */
export function hasSourceScopedFetchFailure(errors: readonly FixError[], repo: string): boolean {
    return errors.some(
        (error) => error.repository === repo
            && error.stage === 'fetch'
            && error.category === 'FETCH_FAILED'
            && Boolean(error.source),
    )
}

/**
 * 记录单个告警源的拉取结果（不中断另一源的处理）。
 *
 * `ALERTS_DISABLED` 不再直接写成「未开启」定论：对 Dependabot 403 以只读
 * `GET /repos/{owner}/{repo}/vulnerability-alerts` 复核并记录 status /
 * probedAt / probeSource；未配置 token / 权限 / 端点错误分别归类，
 * 未知或历史记录不伪装成「未开启」。不计入 allErrors / 不触发 exitCode 非 0。
 *
 * @returns `true` = 非失败状态（已登记状态记录）；`false` = 真实失败
 */
async function recordAlertSourceError(
    deps: FetchAlertsDeps,
    repo: string,
    source: string,
    error: unknown,
    context: { client: Octokit, tokenConfigured: boolean },
): Promise<boolean> {
    if (isAlertsDisabledError(error)) {
        const message = toErrorMessage(error)
        const [owner, name] = repo.split('/')
        const probe = await probeAlertStatus({
            client: context.client,
            owner: owner ?? '',
            repo: name ?? '',
            source,
            tokenConfigured: context.tokenConfigured,
        })
        deps.alertsDisabled.push({
            repository: repo,
            source,
            message,
            status: probe.status,
            probedAt: probe.probedAt,
            probeSource: probe.probeSource,
        })
        if (probe.status === 'disabled') {
            const hint = alertsDisabledHint(source)
            const inferred = probe.probeSource === 'github-403-message' ? '；403 文案推断（无独立只读探测端点）' : ''
            deps.logger.warn(`${alertSourceLabel(source)} disabled for ${repo} (probedAt=${probe.probedAt}, probeSource=${probe.probeSource}${inferred}): ${message} — ${hint}`)
        } else {
            const guidance: Record<string, string> = {
                enabled: '探测显示已开启，不按未开启处理；原 403 可能为 token 权限或 API 行为差异，请核对 token 权限后重试',
                'permission-denied': '探测端点返回 401/403，无法确认真实启用状态（非「未开启」定论）；请检查 token 是否具备 security_events / Dependabot alerts: read 权限',
                'not-configured': '未配置告警 token，无法探测启用状态（非「未开启」定论）',
                unknown: '探测失败或返回未知结果，无法确认真实启用状态（非「未开启」定论）',
            }
            deps.logger.warn(
                `${alertSourceLabel(source)} status=${probe.status} for ${repo} `
                + `(probedAt=${probe.probedAt}, probeSource=${probe.probeSource}); initial 403: ${message} — ${guidance[probe.status] ?? guidance.unknown}`,
            )
        }
        return true
    }

    const message = toErrorMessage(error)
    const hint = alertsFetchTokenHint(error)
    deps.logger.error(`Failed to fetch ${source} alerts for ${repo}: ${message}${hint ? ` — ${hint}` : ''}`)
    deps.allErrors.push({
        repository: repo,
        stage: 'fetch',
        category: 'FETCH_FAILED',
        source,
        message: hint ? `${message}（${hint}）` : message,
    })
    return false
}

/**
 * 获取仓库的默认分支。
 * pnpm-audit 模式 client 为 null → 返回 ''（报告显示 local）。
 * 失败时返回 `'unknown'`（不阻塞主流程）。
 */
export async function fetchDefaultBranch(client: Octokit | null, owner: string, repo: string): Promise<string> {
    if (!client) {
        return ''
    }
    try {
        const { data } = await client.rest.repos.get({ owner, repo })
        return data.default_branch
    } catch {
        return 'unknown'
    }
}

/**
 * 解析本次运行要处理的仓库清单（owner 自动发现 + 显式列表合并）。
 *
 * - 配置了 `--owner` 且 client 可用：自动发现 → 与显式 `repositories` 合并去重
 *   （显式优先：显式列表保持原顺序在前，发现结果按仓库名排序仅补充未出现项）
 * - 发现失败（token 权限、网络等全局性问题）：记录 DISCOVERY_FAILED 错误，
 *   回退处理显式列表（显式优先语义，不静默丢弃显式仓库）
 * - 未配置 `--owner`：沿用现有 resolveAlertRepositories 语义
 */
export async function resolveRepositoriesForRun(
    client: Octokit | null,
    ctx: Pick<AppContext, 'config' | 'workDir' | 'logger' | 'allErrors'>,
): Promise<string[]> {
    const { owner } = ctx.config
    // 名单策略：include 仅作用于发现结果；exclude 对显式 + 发现均生效；
    // topicsExclude 仅作用于发现结果（显式列表无 topics 元数据）
    const policy: RepoPolicy = {
        include: ctx.config.repoInclude,
        exclude: ctx.config.repoExclude,
        topicsExclude: ctx.config.repoTopicsExclude,
        overrideProtect: ctx.config.overrideProtect,
    }

    if (!client || !owner || owner.length === 0) {
        // 无 owner 发现：显式列表仍受 exclude 约束（语义）
        return filterExplicitRepositories(policy, resolveAlertRepositories(ctx))
    }

    try {
        const discovered = await discoverRepositories({
            client,
            owners: owner,
            topics: ctx.config.repoTopics,
            // 策略在发现探测前应用（被排除仓库不触达 contents API）
            policy,
            maxRepos: ctx.config.maxRepos,
        })
        // 显式列表：仅 exclude 约束（include 不适用于显式，显式优先）
        const explicitFiltered = filterExplicitRepositories(policy, ctx.config.repositories)
        const merged = mergeRepositories(
            explicitFiltered,
            discovered.map((r) => r.fullName),
        )
        ctx.logger.info(
            `[discovery] owner(s) ${owner.join(', ')}: discovered ${discovered.length} repo(s), ${merged.length} total after policy/merge`,
        )
        return merged
    } catch (error: unknown) {
        const message = toErrorMessage(error)
        ctx.logger.error(`[discovery] owner discovery failed: ${message}`)
        ctx.allErrors.push({
            repository: '*',
            stage: 'report',
            category: 'DISCOVERY_FAILED',
            message,
        })
        // 发现失败不阻塞显式列表（显式优先语义；显式列表仍受 exclude 约束）
        return filterExplicitRepositories(policy, ctx.config.repositories)
    }
}

/** 告警截断提示（report/fix 共用；code-scanning 开启时附加排序说明）。 */
export function truncatedWarning(config: RuntimeConfig, truncatedCount: number): string {
    const base = `[alerts] ${truncatedCount} alert(s) truncated (max ${config.maxAlertsPerRepository} per repository) — consider --max-alerts-per-repository`
    return config.codeScanningEnabled
        ? `${base}; code-scanning alerts rank after fixable dependabot alerts`
        : base
}
