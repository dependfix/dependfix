import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import type { Octokit } from '@octokit/rest'
import {
    buildPrTitle,
    closeSupersededPRs,
    collectAttemptMarkers,
    computeFixAndPrPlan,
    computeFixFingerprint,
    createGitHubClient,
    createPullRequest,
    deliverSkipIssue,
    DEPENDFIX_FIXED_BRANCH,
    fetchDefaultBranch,
    findDependfixOpenPR,
    generatePRBody,
    GIT_PUSH_HOOKS_ISOLATION_ARGS,
    GIT_PUSH_SIGNING_ISOLATION_ARGS,
    isDependfixBranch,
    sanitizeCommandEnv,
    updatePullRequest,
    type DependfixOpenPR,
} from '@dependfix/engine'
import { fromPat } from '@dependfix/engine/auth'
import type { Logger, RunResult } from '@dependfix/core'

const execFileAsync = promisify(execFile)

/**
 * 平台侧 fix-and-pr 交付决策（纯函数，可单测）。
 *
 * 引擎职责：本地修复 + commit（在容器内完成，由 ContainerExecutor 走 `mode: 'fix' + commit: true` 触发）。
 * 平台职责：复用引擎的 dedup/supersede 决策 + 带凭据 push + 创建 PR + 关闭被替代的旧 PR。
 *
 * 与引擎自带的 fix-and-pr 模式（[packages/engine/src/app/index.ts:475 executeFixAndPrMode]）逻辑等价，
 * 但平台侧多了「凭据链安全」保证：push 通过 `git -c http.extraheader=...` 注入 token，不写入 .git/config，
 * 避免 pr_creation_failed 时 workDir 保留 24h 期间 token 明文落盘。
 *
 * 返回的 plan 用于驱动后续 IO：
 * - action='skip'：平台不动作；runUrl 指向同指纹已存在的 PR；status 走 `completed`（幂等交付）
 * - action='update'：固定分支 PR 已存在但内容变化 → push 固定分支后原地更新标题与正文
 * - action='create'：平台按 plan.branchName / plan.supersedePRs 推进 push + create + close
 *
 * 错误码语义（与状态机契约对齐）：
 * - 推 push 前查询 open PR 失败（GitHub API 4xx/5xx/网络）→ 降级为「假设无 open PR」，继续 create 路径
 *   （GitHub createPullRequest 在 head 已存在 open PR 时会返回 422，兜底归为 pr_creation_failed 状态）
 * - 失败回退：仅记录 warn，不阻断——避免单次 API 调用失败阻塞整个交付
 */
export async function planFixAndPrDelivery(
    octokit: Octokit,
    owner: string,
    repo: string,
    result: RunResult,
    logger?: Pick<Logger, 'warn' | 'info' | 'error'>,
): Promise<FixAndPrDeliveryPlan> {
    const fingerprint = computeFixFingerprint(result.actions)

    let existingPRs: DependfixOpenPR[] = []
    try {
        existingPRs = await findDependfixOpenPR(octokit, owner, repo)
    } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        logger?.warn?.(`[platform-delivery] findDependfixOpenPR 失败：${message}；降级为无 open PR 继续 create 路径（GitHub 422 兜底）`)
    }

    const plan = computeFixAndPrPlan(existingPRs, fingerprint)
    return {
        fingerprint,
        branchName: DEPENDFIX_FIXED_BRANCH,
        action: plan.action,
        sameContentPR: plan.sameContentPR,
        updatePR: plan.updatePR,
        supersedePRs: plan.supersedePRs,
    }
}

/**
 * 为基线红（`issue` 档）补齐 issue 载体。
 *
 * 引擎在 `fix + commit` 路径只记录 `skip` 档（不知道平台配置），平台在运行后按同一
 * 「仓库集 + 失败命令集」指纹复用 `deliverSkipIssue`：同指纹不重复、关闭后不重开。
 * 复用引擎判据而不是平台自算，避免两侧指纹算法漂移。
 */
export async function attachBaselineRedIssueCarriers(params: {
    octokit: Octokit
    result: RunResult
    logger?: Pick<Logger, 'info' | 'warn'>
}): Promise<number> {
    const { octokit, result, logger } = params
    const records = (result.deliverySkips ?? []).filter((record) => record.carrier.mode === 'skip')
    let created = 0
    for (const record of records) {
        const issueRepo = record.repositories[0]
        if (!issueRepo) {
            continue
        }
        const [owner, repo] = issueRepo.split('/')
        if (!owner || !repo) {
            continue
        }
        const carrier = await deliverSkipIssue({
            target: {
                logger: logger ?? noopLogger(),
                runId: result.runId,
                deliverySkips: [],
            },
            octokit,
            owner,
            repo,
            repositories: record.repositories,
            failingCommands: record.failingCommands,
        })
        // 载体创建失败时保留原始 skip 记录（避免 mode=issue 却无链接，报告文案错位）
        if (carrier.carrier.issue) {
            record.carrier = carrier.carrier
            if (carrier.carrier.issue.created) {
                created += 1
            }
        }
    }
    if (created > 0) {
        result.summary.deliverySkipIssues = (result.summary.deliverySkipIssues ?? 0) + created
    }
    return created
}

/**
 * 平台是否需要接管交付（双路径守卫）。
 *
 * 引擎自包含执行（沙箱）在进程内完成 push / PR 后把结果写入 `RunResult.delivery`；
 * 此时平台不得再次 push 或创建 PR。容器路径引擎只写 `{ deliveredBy: 'platform', status: 'none' }`，
 * 守卫放行。缺省（存量结果 / report-only）按容器路径处理。
 */
export function shouldPlatformDeliver(result: Pick<RunResult, 'delivery'>): boolean {
    const delivery = result.delivery
    if (!delivery) {
        return true
    }
    return !(delivery.status !== 'none' || delivery.deliveredBy === 'engine')
}

/** 平台交付决策结果。 */
export interface FixAndPrDeliveryPlan {
    /** 内容指纹（8 位 hex） */
    fingerprint: string
    /** 修复分支名（固定单线 `dependfix/auto-fix`） */
    branchName: string
    /** skip = 同指纹 PR 已存在；update = 固定分支 PR 原地更新；create = 需要新建 */
    action: 'skip' | 'update' | 'create'
    /** action='skip' 时命中的同内容 PR */
    sameContentPR?: DependfixOpenPR
    /** action='update' 时需要原地更新的固定分支 PR */
    updatePR?: DependfixOpenPR
    /** 内容不同、需要关闭的旧 PR 列表 */
    supersedePRs: DependfixOpenPR[]
}

/**
 * 平台交付结果。
 * - runUrl：必填；skip 时为同内容 PR URL，create 成功时为新 PR URL
 * - prNumber：create 成功时为新 PR 编号（无 PR 时为 undefined）
 * - skipped：true 表示幂等跳过（同内容 PR 已存在）
 */
export interface PlatformDeliveryResult {
    runUrl: string
    prNumber?: number
    skipped: boolean
    /** 固定分支 PR 原地更新（非新建）；仅 update 路径为 true */
    updated?: boolean
}

/**
 * 带细粒度错误码的交付失败（与 ContainerExecutor.execute() 的 error.code 对齐）。
 *
 * 设计要点：用一个 Error 子类携带 `code` + `branchPushed` 状态，避免调用方靠字符串匹配
 * 区分"push 失败 vs PR 创建失败 vs supersede 失败"。
 */
export class PlatformDeliveryError extends Error {
    readonly code:
        | 'push_failed'
        | 'push_failed_non_fast_forward'
        | 'push_failed_auth'
        | 'push_failed_network'
        | 'pr_creation_failed'
        | 'supersede_failed'

    readonly branchPushed: boolean

    constructor(code: PlatformDeliveryError['code'], message: string, branchPushed: boolean) {
        super(message)
        this.name = 'PlatformDeliveryError'
        this.code = code
        this.branchPushed = branchPushed
    }
}

/** git 推送失败的粗分类（用于失败分类落 stage / kind 与重试入口判定）。 */
export type PushFailureKind = 'non-fast-forward' | 'auth' | 'network' | 'unknown'

/**
 * 按 git stderr / 错误文本粗分类推送失败。
 *
 * 只做**关键短语白名单**匹配（不做模糊正则猜测），未命中一律 `unknown`，避免把仓库自身问题
 * 误标成可重试的网络失败。判定优先级固定为 non-FF → auth → network：
 * - non-fast-forward：远端拒绝非快进更新（同名分支有其他提交 / force-with-lease 过期 / 受保护）
 * - auth：凭据缺失或被拒（token 过期、权限不足、终端提示被禁用）
 * - network：DNS / 连接被重置或超时 / TLS 握手 / HTTP 5xx 等瞬态故障（可重试）
 * 5xx 只认 HTTP 语境（`HTTP 5xx` / `returned error: 5xx`），避免把分支名 / 端口里的三位数误判。
 */
export function classifyPushFailure(raw: string): PushFailureKind {
    const text = raw.toLowerCase()
    if (/non-fast-forward|fetch first|failed to push some refs|\[rejected\]/.test(text)) {
        return 'non-fast-forward'
    }
    if (/authentication failed|could not read username|terminal prompts disabled|permission denied \(publickey\)|invalid username or password|\b401\b|\b403\b/.test(text)) {
        return 'auth'
    }
    if (/could not resolve host|failed to connect|connection reset|connection timed out|connection refused|operation timed out|network is unreachable|remote end hung up|tls handshake|ssl certificate|ssl_error|gnutls_handshake|early eof|rpc failed|http 5\d\d|returned error: 5\d\d/.test(text)) {
        return 'network'
    }
    return 'unknown'
}

/** 分类 → 结构化错误码（unknown 保持既有 `push_failed`，分类口径见 run-failure-taxonomy）。 */
const pushFailureCode = (
    kind: PushFailureKind,
): Extract<PlatformDeliveryError['code'], 'push_failed' | 'push_failed_non_fast_forward' | 'push_failed_auth' | 'push_failed_network'> => {
    switch (kind) {
        case 'non-fast-forward': return 'push_failed_non_fast_forward'
        case 'auth': return 'push_failed_auth'
        case 'network': return 'push_failed_network'
        default: return 'push_failed'
    }
}

/**
 * 解析远程同名分支当前 tip（无分支 / 查询失败返回 undefined）。
 *
 * 平台 clone 为 `--depth 1 --branch <default>`，不包含 dependfix 分支的 remote-tracking
 * ref，因此 `--force-with-lease` 不能依赖隐式期望值，必须先 `ls-remote` 取 sha。
 * 查询失败按「无同名分支」处理：后续普通 push 会给出真实错误（认证 / 网络）。
 */
async function resolveRemoteBranchTip(
    branchName: string,
    workDir: string,
    authHeader: string,
): Promise<string | undefined> {
    try {
        const { stdout } = await execFileAsync(
            'git',
            ['-c', authHeader, 'ls-remote', 'origin', `refs/heads/${branchName}`],
            { cwd: workDir, timeout: 60_000, env: sanitizeCommandEnv(process.env).env },
        )
        return stdout.trim().split(/\s+/u)[0] || undefined
    } catch {
        return undefined
    }
}

/**
 * 推送修复分支到远程 origin（平台带凭据版）。
 *
 * 与 [container-executor.pushFixBranch] 等价实现——本文件保留独立版本，便于 planFixAndPrDelivery + deliverFixAndPr
 * 形成自包含的交付单元（不依赖 container-executor 的私有函数），单测可直接 import。
 *
 * 凭据走 `http.extraheader`（base64 basic auth），不进 URL（argv 内凭据由 `sanitizeString` 脱敏，
 * 防止 execFile 错误回显泄露 token）。
 * 签名隔离：同 push 侧策略（`GIT_PUSH_SIGNING_ISOLATION_ARGS`，见 engine 的 git-isolation.ts）——
 * 避免宿主 `push.gpgSign=true` 让 push 带 `--signed` 而在服务端不支持时失败。
 * hooks 隔离：同 push 侧策略（`GIT_PUSH_HOOKS_ISOLATION_ARGS`）——`push --no-verify` 跳过被修复
 * 仓库的 `pre-push`（口径见 docs/standards/git.md §3.8）。
 *
 * **同名分支残留**：修复分支固定为 `dependfix/auto-fix`（legacy 为 `dependfix/auto-fix-<fingerprint>`）。上一轮 PR
 * 被关闭但分支未删除时，新 commit 与远端 tip 是兄弟节点，普通 push 会 non-fast-forward
 * 失败并永久卡住交付。因分支由 dependfix 独占且内容等价，这里在
 * **仅限 `isDependfixBranch` 命中的自有分支**时用 `--force-with-lease`（期望值取 ls-remote 实测 tip）覆盖；
 * 默认分支 / 非自有分支维持非快进语义。此处置不改变本项目对 origin 的推送禁令
 * （[GitHub 协作规范 §4](../../../../../docs/standards/github-collaboration.md#_4-推送授权)）。
 *
 * 失败抛 PlatformDeliveryError：按 git 文本细分为 `push_failed_non_fast_forward` / `push_failed_auth` /
 * `push_failed_network`，未命中保持 `push_failed`（unknown）。
 */
export async function pushFixBranchWithCredential(
    branchName: string,
    workDir: string,
    token: string,
    logger?: Pick<Logger, 'info'>,
): Promise<void> {
    const basic = Buffer.from(`x-access-token:${token}`).toString('base64')
    const authHeader = `http.extraheader=Authorization: basic ${basic}`
    let leaseArg: string | undefined
    if (isDependfixBranch(branchName)) {
        const remoteTip = await resolveRemoteBranchTip(branchName, workDir, authHeader)
        if (remoteTip) {
            leaseArg = `--force-with-lease=refs/heads/${branchName}:${remoteTip}`
            logger?.info(`[platform-delivery] force-with-lease ${branchName} (expected remote tip ${remoteTip})`)
        }
    }
    const args = [
        ...GIT_PUSH_SIGNING_ISOLATION_ARGS,
        '-c', authHeader,
        'push',
        ...GIT_PUSH_HOOKS_ISOLATION_ARGS,
        ...(leaseArg ? [leaseArg] : []),
        'origin', branchName,
    ]
    try {
        const { stderr } = await execFileAsync('git', args, {
            cwd: workDir,
            timeout: 60_000,
            env: sanitizeCommandEnv(process.env).env,
        })
        if (stderr && !/^To /m.test(stderr)) {
            throw new Error(stderr.trim())
        }
    } catch (err) {
        const raw = err instanceof Error ? err.message : String(err)
        throw new PlatformDeliveryError(pushFailureCode(classifyPushFailure(raw)), `推送修复分支失败：${raw}`, false)
    }
}

/**
 * 平台侧完整交付：plan → push → create PR → close supersede。
 *
 * 输入前置：调用方已确认 `hasNewCommit(workDir)` 为 true（引擎在 `fix + commit:true` 模式下有 commit 产生）。
 * 该函数假定 workDir 在一个已 commit 的修复分支上；`branchName` 由调用方从 plan 取，与 workDir 当前分支一致。
 *
 * 失败语义：
 * - push_failed：分支未推到远程 → 状态机 failed
 * - pr_creation_failed：分支已推但 PR 创建失败 → 状态机 dispatched（runUrl 兜底为 branch URL）
 * - supersede_failed：仅关旧 PR 失败，**不影响主交付**（已记入 logger.error + result.errors，runUrl 仍为新 PR URL）
 */
export async function deliverFixAndPr(
    ctx: DeliverContext,
): Promise<PlatformDeliveryResult> {
    const { owner, repo, branchName, token, workDir, result, plan, octokit: octokitFromCtx, draft } = ctx
    const logger = ctx.logger
    const log = (level: 'info' | 'warn' | 'error', msg: string) => logger?.[level]?.(msg)

    const closeSuperseded = async () => {
        if (plan.supersedePRs.length === 0) {
            return
        }
        try {
            await closeSupersededPRs(
                { logger: ctx.logger ?? noopLogger(), allErrors: [], keepBranchRef: branchName },
                octokitFromCtx,
                owner,
                repo,
                plan.supersedePRs,
            )
        } catch (err) {
            const message = err instanceof Error ? err.message : String(err)
            log('warn', `[platform-delivery] 关 supersede PR 失败（不影响主交付）：${message}`)
        }
    }

    // 1. Skip 路径：同内容 PR 已存在 → 幂等返回（仍需关闭并存的异指纹旧 PR，保持单线）
    if (plan.action === 'skip' && plan.sameContentPR) {
        log('info', `[platform-delivery] 同内容 PR #${plan.sameContentPR.number} 已存在，跳过创建（fingerprints match: ${plan.fingerprint}）`)
        await closeSuperseded()
        return {
            runUrl: plan.sameContentPR.htmlUrl,
            prNumber: plan.sameContentPR.number,
            skipped: true,
        }
    }

    // 2. Push 修复分支
    await pushFixBranchWithCredential(branchName, workDir, token, logger)

    // 3. Create or update PR（固定分支单线：同内容 skip，异内容原地 update）
    let pr: { htmlUrl: string, number: number }
    const updatingPR = plan.action === 'update' ? plan.updatePR : undefined
    try {
        const title = buildPrTitle(result.summary, result.actions)
        // supersedePRs 数字用于 PR body 注明（与引擎 generatePRBody 行为对齐）
        const supersededNumbers = plan.supersedePRs.map((p) => p.number)
        // 同告警尝试标记：仅实际执行的告警写入（跳过 / 未执行不写，口径与引擎一致）
        const attemptMarkers = collectAttemptMarkers(result.attemptTracking ?? [], result.actions)
        const body = generatePRBody(result, supersededNumbers, attemptMarkers, plan.fingerprint)
        if (updatingPR) {
            pr = await updatePullRequest({
                octokit: octokitFromCtx,
                owner,
                repo,
                pullNumber: updatingPR.number,
                title,
                body,
            })
            log('info', `[platform-delivery] PR updated in place: #${pr.number} ${pr.htmlUrl}`)
        } else {
            const baseBranch = await fetchDefaultBranch(octokitFromCtx, owner, repo)
            pr = await createPullRequest({
                octokit: octokitFromCtx,
                owner,
                repo,
                headBranch: branchName,
                baseBranch,
                title,
                body,
                ...(draft ? { draft: true } : {}),
            })
            log('info', `[platform-delivery] PR created: ${pr.htmlUrl}${draft ? ' (draft)' : ''}`)
        }
    } catch (err) {
        const raw = err instanceof Error ? err.message : String(err)
        const actionLabel = updatingPR ? '更新' : '创建'
        throw new PlatformDeliveryError('pr_creation_failed', `${actionLabel} PR 失败：${raw}`, true)
    }

    // 4. Close supersede PRs (best-effort：失败仅 warn，不影响主交付 runUrl)
    await closeSuperseded()

    return {
        runUrl: pr.htmlUrl,
        prNumber: pr.number,
        skipped: false,
        ...(updatingPR ? { updated: true } : {}),
    }
}

export interface DeliverContext {
    owner: string
    repo: string
    branchName: string
    token: string
    workDir: string
    result: RunResult
    plan: FixAndPrDeliveryPlan
    octokit: Octokit
    /** 基线红（`draft` 档）创建草稿 PR；缺省为普通 PR */
    draft?: boolean
    /** AppContext 兼容的 logger；undefined 时使用 noop（不阻断测试与 silent 模式） */
    logger?: Logger
}

function noopLogger(): Logger {
    return {
        debug() { /* no-op for tests / silent mode */ },
        info() { /* no-op for tests / silent mode */ },
        warn() { /* no-op for tests / silent mode */ },
        error() { /* no-op for tests / silent mode */ },
    }
}

/**
 * 创建 GitHub 客户端（平台专用，retry 策略与 createPrForFix 一致）。
 * 单独导出便于 deliverFixAndPr 单测时可注入 mock octokit。
 */
export function createPlatformOctokit(token: string): Octokit {
    return createGitHubClient({
        auth: fromPat(token, { retry: { maxRetries: 3, maxBackoffMs: 30_000 } }),
    })
}
