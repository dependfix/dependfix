import { createHash } from 'node:crypto'
import type { Octokit } from '@octokit/rest'
import {
    type FixAction,
    type Logger,
    type RunResult,
    collectCodeScanningSuggestions,
    collectFamilySummaries,
    countUnfixedAlerts,
    formatSeverity,
    formatSkipReason,
    isAlertFixedByActions,
    skippedBreakdown,
    truncatedBreakdown,
    formatCiAlignmentSection,
} from '@dependfix/core'
import { GIT_PUSH_HOOKS_ISOLATION_ARGS, GIT_PUSH_SIGNING_ISOLATION_ARGS } from './git-isolation'
import { commitStaged, stageScopedChanges, type StageAndCommitOptions, type StageAndCommitResult } from './commit-scope'
import { buildDraftDeliveryNotice } from './delivery-issue'
import { formatAttemptMarker, type AttemptMarker } from './fix-fingerprint'
import { branchExists, ensureGitConfig, PAT_DEFAULT_COMMIT_AUTHOR } from './git-config'
import { buildGitCredentialEnv, runGit, runGitOrThrow, type GitCredential } from './git-run'
import { escapeTableCell } from './markdown-table'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface CreatePullRequestParams {
    /** 已认证的 Octokit 实例 */
    octokit: Octokit
    /** 仓库 owner */
    owner: string
    /** 仓库名 */
    repo: string
    /** 修复分支名 */
    headBranch: string
    /** 目标分支（默认 master/main，从 API 获取） */
    baseBranch: string
    /** PR 标题 */
    title: string
    /** PR 内容（Markdown） */
    body: string
    /**
     * 创建为草稿 PR（基线红的交付降级 `draft` 档使用）。
     *
     * 草稿态让目标仓库 CI 仍会按既有失败为红，但不会触发人工 review 队列；
     * 缺省 / `false` 时请求体不带 `draft`，与既有行为逐字一致。
     */
    draft?: boolean
}

export interface PullRequestResult {
    /** PR 编号 */
    number: number
    /** PR HTML URL */
    htmlUrl: string
    /** PR head 提交 SHA（check 回环用它精确查询；响应缺省时 undefined） */
    headSha?: string
}

export interface FixBranchResult {
    /** 分支名 */
    branchName: string
    /** 是否为新创建 */
    created: boolean
}

/** dependfix 自动修复 PR 的公开信息（用于查重/取代判定） */
export interface DependfixOpenPR {
    /** PR 编号 */
    number: number
    /** PR HTML URL */
    htmlUrl: string
    /** PR head 分支名 */
    headRef: string
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** 自动修复分支统一前缀（分支名 = 前缀 + 内容指纹 8 位） */
export const DEPENDFIX_BRANCH_PREFIX = 'dependfix/auto-fix-'

// ---------------------------------------------------------------------------
// Fingerprint
// ---------------------------------------------------------------------------

/**
 * 计算修复内容指纹（sha256 前 8 位）。
 *
 * 指纹基于**结构化修复结果**而非 git diff：
 * - 成功升级集：`pkg@toVersion@manifest`（排序拼接；manifest 区分根升级与
 *   成员升级——成员级修复后，同包根/成员升级是不同修复内容，
 *   若指纹不含 manifest 维度，根升级 PR 会错误 skip 后续成员升级）
 * - 修复失败集：失败包名@manifest（排序拼接）
 * - lockfile 修复状态（成功/失败）
 *
 * 同告警集 → 同修复结果 → 同指纹 → 幂等跳过；
 * 内容变化（升级集/失败集/锁文件修复变化）→ 指纹变化 → 关旧开新。
 * 不用 diff hash 是因为 pnpm 版本等非确定性因素会使锁文件内容漂移，
 * 导致"告警没变但指纹变"。
 */
export function computeFixFingerprint(actions: FixAction[]): string {
    // 排除 PR 记录 action（target 为 "PR #N"）与 AI 建议类 noOp（建议非真实升级，计入指纹会
    // 造成"开关切换/建议交替"时指纹漂移与关旧开新噪音；口径与 isPackageUpgradeAction 一致）
    const isUpgrade = (a: FixAction): boolean => a.type === 'dependency-upgrade'
        && !!a.target
        && !a.target.startsWith('PR #')
        && !a.noOp

    const upgrades = actions
        .filter((a) => isUpgrade(a) && a.success && a.toVersion)
        .map((a) => `${a.target}@${a.toVersion}@${a.filePath ?? 'root'}`)
        .sort()

    const failures = actions
        .filter((a) => isUpgrade(a) && !a.success)
        .map((a) => `${a.target}@${a.filePath ?? 'root'}`)
        .sort()

    const repairs = actions
        .filter((a) => a.type === 'lockfile-repair')
        .map((a) => `${a.target}:${a.success}`)
        .sort()

    // code-scanning 模板修复：target(ruleId)+success+diff（diff 含文件路径，内容变化 → 指纹变化）
    const codeScanningFixes = actions
        .filter((a) => a.type === 'code-scanning-fix')
        .map((a) => `${a.target}:${a.success}:${a.diff ?? ''}`)
        .sort()

    const payload = JSON.stringify([upgrades, failures, repairs, codeScanningFixes])
    return createHash('sha256').update(payload).digest('hex').slice(0, 8)
}

/**
 * 从分支名提取内容指纹（`dependfix/auto-fix-{fp8}` → `{fp8}`）。
 * 指纹格式为 8 位 hex；分支名不含 `-` 后的内容、前缀不匹配或格式不合法时返回 null
 * （如旧版 runId 分支，会被 supersede）。
 */
export function extractFingerprintFromBranch(branchName: string): string | null {
    if (!branchName.startsWith(DEPENDFIX_BRANCH_PREFIX)) {
        return null
    }
    const fingerprint = branchName.slice(DEPENDFIX_BRANCH_PREFIX.length)
    return /^[0-9a-f]{8}$/.test(fingerprint) ? fingerprint : null
}

/** fix-and-pr 去重决策结果 */
export interface FixAndPrPlan {
    /** skip = 已有同内容 PR，不重复提交；create = 需要新建 PR */
    action: 'skip' | 'create'
    /** action=skip 时命中的同内容 PR */
    sameContentPR?: DependfixOpenPR
    /** 内容不同、需要关闭（supersede）的旧 PR 列表 */
    supersedePRs: DependfixOpenPR[]
}

/**
 * 计算 fix-and-pr 去重决策：
 * - 存在同指纹 open PR → skip（仅需关闭其余异指纹 PR）
 * - 否则 → create（关闭全部旧 PR，先建新后关旧由调用方保证）
 */
export function computeFixAndPrPlan(existingPRs: DependfixOpenPR[], fingerprint: string): FixAndPrPlan {
    const sameContentPR = existingPRs.find(
        (pr) => extractFingerprintFromBranch(pr.headRef) === fingerprint,
    )

    if (sameContentPR) {
        return {
            action: 'skip',
            sameContentPR,
            supersedePRs: existingPRs.filter((pr) => pr !== sameContentPR),
        }
    }

    return { action: 'create', supersedePRs: existingPRs }
}

// ---------------------------------------------------------------------------
// Git Operations
// ---------------------------------------------------------------------------

/**
 * 在工作目录创建修复分支。
 *
 * - 分支名由调用方传入（分支名为 `dependfix/auto-fix-{内容指纹}`，不再依赖 runId）
 * - 如果分支已存在（如重跑），切换到该分支
 *
 * @returns 分支名和是否为新创建
 */
export async function createFixBranch(branchName: string, workDir: string): Promise<FixBranchResult> {
    const exists = await branchExists(branchName, workDir)
    if (exists) {
        await runGitOrThrow(['checkout', branchName], { cwd: workDir, what: `checkout fix branch ${branchName}` })
        return { branchName, created: false }
    }

    await runGitOrThrow(['checkout', '-b', branchName], { cwd: workDir, what: `create fix branch ${branchName}` })
    return { branchName, created: true }
}

/**
 * 暂存修复相关文件并提交。
 *
 * 提交集合由 [stageScopedChanges] 判定（固定白名单 ∪ fixer 声明路径，生成物剔除）：
 * 未声明的已跟踪改动抛 `UNEXPECTED_CHANGES`，空集合抛 `NO_CHANGES`——不再通配暂存，
 * 避免把目标仓库的生成物与用户未提交改动带进 PR。author / 签名 / hooks 三条隔离见
 * [commitStaged] 与 ./git-isolation.ts。
 *
 * @param author - 可选 commit author；不传时使用 PAT 默认值（GitHub App 路径传动态 author）
 * @throws {CommitScopeError} 提交集合含未声明改动 / 非法声明路径 / 为空 / 运行前预存改动冲突
 * @see [M48.4 提交面白名单 §7](../../../../docs/design/governance/pr-delivery-closure.md#7-m484-提交面白名单与-yaml-定点编辑)
 */
export async function stageAndCommit(
    message: string,
    workDir: string,
    author?: { name: string, email: string },
    options: StageAndCommitOptions = {},
): Promise<StageAndCommitResult> {
    await ensureGitConfig(workDir, author)
    const staging = await stageScopedChanges(workDir, options.declaredPaths ?? [], {
        preExistingPaths: options.preExistingPaths ?? [],
        snapshotUnknown: options.snapshotUnknown === true,
    })
    await commitStaged(message, workDir, author ?? PAT_DEFAULT_COMMIT_AUTHOR)
    return staging
}

/** 解析远程同名分支当前 tip（无分支 / 查询失败返回 undefined）。 */
async function resolveRemoteBranchTip(
    branchName: string,
    workDir: string,
    credential?: GitCredential,
): Promise<string | undefined> {
    const result = await runGit(
        ['ls-remote', 'origin', `refs/heads/${branchName}`],
        { cwd: workDir, ...(credential ? { env: buildGitCredentialEnv(credential) } : {}) },
    )
    if (!result.started || result.code !== 0) {
        return undefined
    }
    return result.stdout.trim().split(/\s+/u)[0] || undefined
}

/**
 * 推送分支到 origin。
 *
 * 隔离（单一事实源见 ./git-isolation.ts）：
 * - **签名**：显式传 `-c push.gpgSign=false`，避免宿主 `push.gpgSign=true` 让 push 带上
 *   `--signed`（服务端不支持时直接 `the receiving end does not support --signed push` 失败）
 * - **hooks**：`push --no-verify` 跳过被修复仓库的 `pre-push`（隔离环境无 `npx` / 目标仓库
 *   `node_modules` 不完整时该 hook 会以非 0 退出，把交付链打断为 `push_failed`）
 *
 * **同名分支残留**：`dependfix/auto-fix-<fingerprint>` 由 dependfix 独占；上一轮 PR 关闭后
 * 分支未删时，新 commit 与远端 tip 是兄弟节点，普通 push 会 non-fast-forward 永久失败。
 * 仅对 `dependfix/auto-fix-` 前缀用 `--force-with-lease`（期望值取 ls-remote 实测 tip）覆盖；默认分支 /
 * 非自有分支维持非快进语义。此处不改变本项目对 origin 的推送禁令
 * （[GitHub 协作规范 §4](../../../../docs/standards/github-collaboration.md#_4-推送授权)）。
 */
export async function pushBranch(
    branchName: string,
    workDir: string,
    logger?: Pick<Logger, 'info'>,
    credential?: GitCredential,
): Promise<void> {
    let leaseArg: string | undefined
    if (branchName.startsWith(DEPENDFIX_BRANCH_PREFIX)) {
        const remoteTip = await resolveRemoteBranchTip(branchName, workDir, credential)
        if (remoteTip) {
            leaseArg = `--force-with-lease=refs/heads/${branchName}:${remoteTip}`
            logger?.info(`[push] force-with-lease ${branchName} (expected remote tip ${remoteTip})`)
        }
    }
    await runGitOrThrow([
        ...GIT_PUSH_SIGNING_ISOLATION_ARGS,
        'push',
        ...GIT_PUSH_HOOKS_ISOLATION_ARGS,
        ...(leaseArg ? [leaseArg] : []),
        'origin',
        branchName,
    ], { cwd: workDir, what: `push branch ${branchName}`, ...(credential ? { env: buildGitCredentialEnv(credential) } : {}) })
}

// ---------------------------------------------------------------------------
// GitHub API
// ---------------------------------------------------------------------------

/**
 * 查找目标仓库中所有 open 状态的 dependfix 自动修复 PR。
 *
 * GitHub 的 `pulls.list` 的 `head` 参数不支持通配符，因此拉取 open PR 列表后
 * 按 head 分支前缀 `dependfix/auto-fix-` 过滤。假设 PR 数量不多（单页 100 足够），
 * 未来 PR 数量增大时可引入 label 索引（backlog 已登记演进项）。
 */
export async function findDependfixOpenPR(
    octokit: Octokit,
    owner: string,
    repo: string,
): Promise<DependfixOpenPR[]> {
    const { data } = await octokit.rest.pulls.list({
        owner,
        repo,
        state: 'open',
        per_page: 100,
    })

    return data
        .filter((pr) => pr.head.ref.startsWith(DEPENDFIX_BRANCH_PREFIX))
        .map((pr) => ({
            number: pr.number,
            htmlUrl: pr.html_url,
            headRef: pr.head.ref,
        }))
}

/**
 * 关闭 Pull Request（用于 supersede 旧 PR）。
 */
export async function closePullRequest(
    octokit: Octokit,
    owner: string,
    repo: string,
    pullNumber: number,
): Promise<void> {
    await octokit.rest.pulls.update({
        owner,
        repo,
        pull_number: pullNumber,
        state: 'closed',
    })
}

/**
 * 在 Pull Request 上添加评论。
 *
 * 使用 `issues.createComment` 端点（GitHub PR 评论复用 issue comment API），
 * 需要 token 具备 `issues: write` 权限（比 `pull-requests: write` 宽）。
 *
 * 用于在新 PR 上评论指向被取代的旧 PR，避免用户手动排查重复 PR。
 */
export async function commentOnPullRequest(
    octokit: Octokit,
    owner: string,
    repo: string,
    pullNumber: number,
    body: string,
): Promise<void> {
    await octokit.rest.issues.createComment({
        owner,
        repo,
        issue_number: pullNumber,
        body,
    })
}

/**
 * 在 Pull Request 上添加 label。
 *
 * 使用 `issues.addLabels` 端点（GitHub PR label 复用 issue label API），
 * 需要 token 具备 `issues: write` 权限。
 *
 * 用于标记重复 PR（如 `duplicate` label），便于用户过滤和管理。
 */
export async function addLabelToPullRequest(
    octokit: Octokit,
    owner: string,
    repo: string,
    pullNumber: number,
    labels: string[],
): Promise<void> {
    await octokit.rest.issues.addLabels({
        owner,
        repo,
        issue_number: pullNumber,
        labels,
    })
}

/**
 * 通过 GitHub API 创建 Pull Request（`draft: true` 创建草稿 PR：基线红的交付降级档）。
 */
export async function createPullRequest(params: CreatePullRequestParams): Promise<PullRequestResult> {
    const { octokit, owner, repo, headBranch, baseBranch, title, body, draft } = params

    const { data } = await octokit.rest.pulls.create({
        owner,
        repo,
        title,
        body,
        head: headBranch,
        base: baseBranch,
        // 缺省不带该字段（既有请求体逐字不变）；`draft` 档显式置 true
        ...(draft ? { draft: true } : {}),
    })

    return {
        number: data.number,
        htmlUrl: data.html_url,
        headSha: data.head?.sha ?? undefined,
    }
}

// ---------------------------------------------------------------------------
// Branch cleanup API
// ---------------------------------------------------------------------------

/** 分支清理状态（用于 cleanup-branches 清单分类） */
export interface DependfixBranchStatus {
    /** 分支名 */
    branch: string
    /** 关联 PR 编号（无 PR 记录时为 null） */
    prNumber: number | null
    /** PR 是否已合并 */
    merged: boolean
    /** PR 是否已关闭（含合并） */
    closed: boolean
}

/**
 * 列出远端所有 `dependfix/` 前缀分支（git.listMatchingRefs 精确前缀匹配）。
 */
export async function listDependfixBranches(
    octokit: Octokit,
    owner: string,
    repo: string,
): Promise<string[]> {
    const { data } = await octokit.rest.git.listMatchingRefs({
        owner,
        repo,
        ref: 'heads/dependfix',
        per_page: 100,
    })

    return data
        .map((ref) => ref.ref.replace(/^refs\/heads\//, ''))
        .filter((name) => name.startsWith('dependfix/'))
}

/**
 * 查询分支对应的最近 PR 状态（pulls.list head 精确匹配，按最近更新取 1 条）。
 */
export async function getBranchPrStatus(
    octokit: Octokit,
    owner: string,
    repo: string,
    branch: string,
): Promise<DependfixBranchStatus> {
    const { data } = await octokit.rest.pulls.list({
        owner,
        repo,
        head: `${owner}:${branch}`,
        state: 'all',
        sort: 'updated',
        direction: 'desc',
        per_page: 1,
    })

    const pr = data[0]
    if (!pr) {
        return { branch, prNumber: null, merged: false, closed: false }
    }

    // pulls.list 摘要不含 `merged` 字段，用 `state=closed + merged_at 非空` 判定已合并
    return {
        branch,
        prNumber: pr.number,
        merged: pr.state === 'closed' && pr.merged_at !== null,
        closed: pr.state === 'closed',
    }
}

/**
 * 删除远端分支（git ref delete）。失败（分支保护、不存在）由调用方捕获处理。
 */
export async function deleteRemoteBranch(
    octokit: Octokit,
    owner: string,
    repo: string,
    branch: string,
): Promise<void> {
    await octokit.rest.git.deleteRef({
        owner,
        repo,
        ref: `heads/${branch}`,
    })
}

/**
 * 判定交互确认回答是否为"是"（y/yes，大小写不敏感；空输入默认拒绝）。
 */
export function isConfirmAnswer(answer: string): boolean {
    return /^y(es)?$/i.test(answer.trim())
}

// ---------------------------------------------------------------------------
// Report Helpers
// ---------------------------------------------------------------------------

/** 判定 action 是否代表真实的包升级（排除 skip 路径的 `PR #N` 伪 action 与 AI 建议类 noOp，口径与 computeFixFingerprint 一致） */
function isPackageUpgradeAction(action: FixAction): boolean {
    return action.type === 'dependency-upgrade'
        && typeof action.target === 'string'
        && !/^PR #\d+/.test(action.target)
        && !action.noOp
}

/**
 * 依赖升级 action 的聚合键（仓库 + 包名 + 目标 manifest；跨仓库同包不合并；
 * 同包根升级与成员升级各自成行，避免成员 filePath 丢失）。
 */
function upgradeKey(action: FixAction): string {
    return `${action.repository}\u0000${action.target}\u0000${action.filePath ?? ''}`
}

/** 按 (仓库, 包名) 聚合依赖升级 action。 */
interface AggregatedUpgrade {
    repository: string
    packageName: string
    fromVersion?: string
    toVersion?: string
    isMajor: boolean
    strategy?: string
    error?: string
    /** 成员级升级目标 manifest（相对路径，如 `packages/web/package.json`）；根升级缺省 */
    filePath?: string
    /** 家族标识（仅按家族规则写盘的动作携带；成员 / 跳过成员由 Family Lockstep 段统一展示） */
    familyId?: string
}

function aggregateUpgradeActions(
    actions: FixAction[],
    predicate: (a: FixAction) => boolean,
): AggregatedUpgrade[] {
    const byKey = new Map<string, AggregatedUpgrade>()

    for (const action of actions) {
        if (!isPackageUpgradeAction(action) || !predicate(action)) {
            continue
        }
        const key = upgradeKey(action)
        const current = byKey.get(key)
        if (!current) {
            byKey.set(key, {
                repository: action.repository,
                packageName: action.target,
                fromVersion: action.fromVersion,
                toVersion: action.toVersion,
                isMajor: action.isMajor === true,
                strategy: action.strategy,
                error: action.error,
                filePath: action.filePath,
                ...(action.family ? { familyId: action.family.id } : {}),
            })
            continue
        }
        // 同包多条 action（同包多告警 / 重试路径）合并：
        // from 取首个非空起点（版本化 override 早期动作可能无旧值），to 取最新的终点，
        // 任一 major 即标 ⚠️，strategy 优先 override
        if (!current.fromVersion && action.fromVersion) {
            current.fromVersion = action.fromVersion
        }
        current.toVersion = action.toVersion ?? current.toVersion
        current.isMajor = current.isMajor || action.isMajor === true
        current.strategy = action.strategy === 'override' ? action.strategy : current.strategy
        if (action.error) {
            current.error = action.error
        }
        if (action.family && !current.familyId) {
            current.familyId = action.family.id
        }
    }

    return [...byKey.values()]
}

/** GitHub PR body 上限（64KB 保守取 60KB，为 UTF-8 多字节字符与尾部内容留余量） */
const MAX_PR_BODY_BYTES = 60 * 1024

/**
 * 从 RunResult 生成 PR body（Markdown）。
 *
 * 升级/失败列表按 (仓库, 包名) 聚合：同一包多次出现合并为一行
 * （from 取最早起点、to 取最新终点），避免一个包出现多次。
 *
 * body 超出 GitHub 64KB 上限时从**尾部**逐行截断（保留头部摘要与升级明细，
 * 明细表在尾部被截断），并附加截断说明——避免大仓库 PR 创建 422。
 *
 * @param supersededNumbers 被本 PR 取代并已关闭的旧 PR 编号列表（用于 Supersedes 声明）
 * @param attemptMarkers 同告警尝试标记（HTML 注释；必须置于正文头部——正文超 64KB 时从尾部截断，尾置标记会丢失）
 */
export function generatePRBody(
    result: RunResult,
    supersededNumbers?: number[],
    attemptMarkers?: readonly AttemptMarker[],
): string {
    const { summary, actions, errors } = result
    const unfixed = countUnfixedAlerts(summary)
    const skippedRows = skippedBreakdown(summary)
    const truncatedRows = truncatedBreakdown(summary)

    const lines: string[] = []
    if (attemptMarkers && attemptMarkers.length > 0) {
        lines.push(...attemptMarkers.map((marker) => formatAttemptMarker(marker)), '')
    }

    lines.push(
        '## 🔒 Dependfix Auto Fix',
        '',
        `**Run ID**: \`${result.runId}\``,
        `**Mode**: ${result.config.mode}`,
        `**Time**: ${result.startedAt}`,
        '',
    )

    // 基线红：草稿交付说明（放在最前，避免被读成「CI 会绿」；非草稿档返回空数组）
    lines.push(...buildDraftDeliveryNotice(result))

    lines.push(
        '### 📊 Summary',
        '',
        '| Metric | Value |',
        '|--------|-------|',
        `| Repositories scanned | ${summary.repositoriesScanned} |`,
        `| Alerts found | ${summary.alertsFound} |`,
        `| Alerts fixable | ${summary.alertsFixable} |`,
        `| Dependencies upgraded | ${summary.alertsFixed} |`,
        `| Upgrades failed | ${summary.alertsFailed} |`,
        `| Skipped | ${summary.alertsSkipped} |`,
        `| Converged (already >= target) | ${summary.alertsConverged} |`,
        `| Truncated (max alerts/repo) | ${summary.alertsTruncated} |`,
        `| Unfixed alerts | ${unfixed} |`,
        `| Lockfile repairs | ${summary.lockfileRepairs} |`,
        `| Verifications passed | ${summary.verificationsPassed} |`,
        `| Verifications failed | ${summary.verificationsFailed} |`,
        `| Verifications skipped | ${summary.verificationsSkipped} |`,
        '',
    )

    // Not Fixed / Skipped（分组披露：避免「部分修复」被读成「全部修复」）
    if (unfixed > 0 || skippedRows.length > 0 || truncatedRows.length > 0) {
        const skippedTotal = skippedRows.reduce((sum, row) => sum + row.count, 0)
        const failedResidual = Math.max(0, unfixed - skippedTotal)
        lines.push('### ⏭️ Not Fixed / Skipped', '')
        lines.push(
            `> **${unfixed} / ${summary.alertsFound}** evaluated alerts remain unfixed; **${summary.alertsTruncated}** truncated before analysis (not evaluated).`,
            '',
            '| Category | Count |',
            '|----------|-------|',
        )
        for (const row of truncatedRows) {
            lines.push(`| Truncated: ${formatSeverity(row.key)} | ${row.count} |`)
        }
        for (const row of skippedRows) {
            lines.push(`| Skipped: ${formatSkipReason(row.key)} | ${row.count} |`)
        }
        if (failedResidual > 0) {
            lines.push(`| Failed / other not fixed | ${failedResidual} |`)
        }
        lines.push('')
    }

    // Supply Chain Warnings（路径 A 投毒合入前人工确认依据：升级包带脚本且被批准）
    const supplyChainWarnings = result.supplyChainWarnings ?? []
    if (supplyChainWarnings.length > 0) {
        lines.push(
            '### ⚠️ Supply Chain Warnings',
            '',
            '> 以下升级的包带 lifecycle scripts 且已被仓库 `allowBuilds` 批准——安装时脚本将真实执行。合入本 PR 前请人工确认。',
            '',
            '| Package | Version | Scripts | Repository |',
            '|---------|---------|---------|------------|',
        )
        for (const w of supplyChainWarnings) {
            lines.push(`| \`${escapeTableCell(w.packageName)}\` | \`${escapeTableCell(w.version)}\` | ${w.scriptTypes.map((t) => `\`${escapeTableCell(t)}\``).join(', ')} | ${escapeTableCell(w.repository)} |`)
        }
        lines.push('')
    }

    // Upgraded dependencies（按包聚合，每包一行）
    const upgrades = aggregateUpgradeActions(actions, (a) => a.success)
    const hasFamilyColumn = upgrades.some((u) => u.familyId !== undefined)
    if (upgrades.length > 0) {
        const multiRepo = new Set(upgrades.map((u) => u.repository)).size > 1
        lines.push('### 📦 Upgraded Dependencies', '')
        const headers = multiRepo
            ? ['Repository', 'Package', 'From', 'To', 'Strategy', 'Major']
            : ['Package', 'From', 'To', 'Strategy', 'Major']
        if (hasFamilyColumn) {
            headers.push('Family')
        }
        lines.push(`| ${headers.join(' | ')} |`)
        lines.push(`|${headers.map(() => '---').join('|')}|`)
        for (const u of upgrades) {
            const major = u.isMajor ? '⚠️ Yes' : 'No'
            let strategy = 'direct'
            if (u.strategy === 'override') {
                strategy = 'pnpm overrides'
            } else if (u.strategy === 'major-upgrade') {
                strategy = 'major-upgrade'
            } else if (u.strategy === 'member-upgrade') {
                strategy = 'member upgrade'
            } else if (u.strategy === 'family-lockstep') {
                strategy = 'family lockstep'
            } else if (u.strategy === 'versioned-override') {
                strategy = 'pnpm overrides (versioned)'
            }
            const packageCell = u.filePath ? `\`${u.packageName}\` (${u.filePath})` : `\`${u.packageName}\``
            const cells = multiRepo
                ? [u.repository, packageCell, u.fromVersion || '—', u.toVersion || '—', strategy, major]
                : [packageCell, u.fromVersion || '—', u.toVersion || '—', strategy, major]
            if (hasFamilyColumn) {
                cells.push(u.familyId ? `\`${escapeTableCell(u.familyId)}\`` : '—')
            }
            lines.push(`| ${cells.join(' | ')} |`)
        }
        lines.push('')
    }

    // Family Lockstep（家族锁步：成员清单在改动摘要中显式列出，无隐藏标记）
    const familySummaries = collectFamilySummaries(actions)
    if (familySummaries.length > 0) {
        const multiRepo = new Set(familySummaries.map((familySummary) => familySummary.repository)).size > 1
        lines.push('### 🧩 Family Lockstep', '')
        lines.push('> 同一次修复内同一生态成员保持同一条版本线；未写盘成员列在 Skipped 中。', '')
        const headers = multiRepo
            ? ['Repository', 'Family', 'Members', 'Skipped']
            : ['Family', 'Members', 'Skipped']
        lines.push(`| ${headers.join(' | ')} |`)
        lines.push(`|${headers.map(() => '---').join('|')}|`)
        for (const familySummary of familySummaries) {
            const members = familySummary.members.map((member) => `\`${escapeTableCell(member)}\``).join(', ')
            const skipped = familySummary.skipped.length > 0
                ? familySummary.skipped.map((member) => `\`${escapeTableCell(member)}\``).join(', ')
                : '—'
            const cells = multiRepo
                ? [escapeTableCell(familySummary.repository), `\`${escapeTableCell(familySummary.family)}\``, members, skipped]
                : [`\`${escapeTableCell(familySummary.family)}\``, members, skipped]
            lines.push(`| ${cells.join(' | ')} |`)
        }
        lines.push('')
    }

    // Fixed Alerts（告警级明细：GHSA/规则 + 包 + 严重级 + 修复版本）
    // 依赖升级：按**版本满足**精确判定（isAlertFixedByActions）——同包多 GHSA 推荐版本
    // 各异时，仅推荐版本被实际升级目标满足的告警计入（2026-08-06 复盘 PR #28：
    // 5.x 实例推荐 6.4.3 只升到 5.4.21 的跨线告警不再误标 fixed）；
    // Code Scanning：repo/ruleId@filePath（success && !noOp）
    const fixedAlerts = result.alerts.filter((alert) => isAlertFixedByActions(alert, actions))
    if (fixedAlerts.length > 0) {
        const multiRepo = new Set(fixedAlerts.map((a) => a.repository)).size > 1
        lines.push('### ✅ Fixed Alerts', '')
        const headers = multiRepo
            ? ['Repository', 'Package', 'Rule/Advisory', 'Severity', 'Fixed']
            : ['Package', 'Rule/Advisory', 'Severity', 'Fixed']
        lines.push(`| ${headers.join(' | ')} |`)
        lines.push(`|${headers.map(() => '---').join('|')}|`)
        for (const alert of fixedAlerts) {
            // 依赖升级 → 推荐修复版本；Code Scanning → ruleId 本身
            const fixedTo = alert.source === 'code-scanning' ? 'template applied' : (alert.recommendedVersion ?? '—')
            const cells = multiRepo
                ? [alert.repository, `\`${alert.packageName}\``, `\`${escapeTableCell(alert.ruleId)}\``, alert.severity.toUpperCase(), fixedTo]
                : [`\`${alert.packageName}\``, `\`${escapeTableCell(alert.ruleId)}\``, alert.severity.toUpperCase(), fixedTo]
            lines.push(`| ${cells.join(' | ')} |`)
        }
        lines.push('')
    }

    // Failed upgrades（按包聚合，附目标版本与失败原因）
    const failures = aggregateUpgradeActions(actions, (a) => !a.success)
    if (failures.length > 0) {
        const multiRepo = new Set(failures.map((f) => f.repository)).size > 1
        lines.push('### ⚠️ Failed Upgrades', '')
        const headers = multiRepo
            ? ['Repository', 'Package', 'Target', 'Error']
            : ['Package', 'Target', 'Error']
        lines.push(`| ${headers.join(' | ')} |`)
        lines.push(`|${headers.map(() => '---').join('|')}|`)
        for (const f of failures) {
            const target = f.toVersion || '—'
            const error = escapeTableCell(f.error ?? 'unknown error')
            const packageCell = f.filePath ? `\`${f.packageName}\` (${f.filePath})` : `\`${f.packageName}\``
            const cells = multiRepo
                ? [f.repository, packageCell, target, error]
                : [packageCell, target, error]
            lines.push(`| ${cells.join(' | ')} |`)
        }
        lines.push('')
    }

    // Verification
    const verifications = actions.filter((a) => a.type === 'verification')
    if (verifications.length > 0) {
        lines.push('### ✅ Verification', '')
        for (const v of verifications) {
            const icon = v.success ? '✅' : '❌'
            lines.push(`- ${icon} \`${v.target}\` ${v.error ? `(${v.error})` : ''}`)
        }
        lines.push('')
    }

    // CI 口径（验证链 vs 目标仓库 CI 的可识别命令类别；固定 ≤5 行，只披露口径不承诺结果）
    const ciAlignment = result.ciAlignment ?? []
    if (ciAlignment.length > 0) {
        const ciLines = formatCiAlignmentSection(ciAlignment, 5)
        if (ciLines.length > 0) {
            lines.push('### 🔎 CI 口径', '', ...ciLines, '')
        }
    }

    // Code Scanning 建议（无法自动修复的问题不静默丢失）
    const suggestions = collectCodeScanningSuggestions(result, result.config.mode)
    if (suggestions.length > 0) {
        const multiRepo = new Set(suggestions.map((s) => s.repository)).size > 1
        lines.push('### 🧰 Code Scanning Suggestions', '')
        const headers = multiRepo
            ? ['Repository', 'Rule', 'Location', 'Reason', 'Suggestion']
            : ['Rule', 'Location', 'Reason', 'Suggestion']
        lines.push(`| ${headers.join(' | ')} |`)
        lines.push(`|${headers.map(() => '---').join('|')}|`)
        for (const s of suggestions) {
            const cells = multiRepo
                ? [s.repository, `\`${escapeTableCell(s.ruleId)}\``, `\`${escapeTableCell(s.location)}\``, escapeTableCell(s.reason), escapeTableCell(s.suggestion)]
                : [`\`${escapeTableCell(s.ruleId)}\``, `\`${escapeTableCell(s.location)}\``, escapeTableCell(s.reason), escapeTableCell(s.suggestion)]
            lines.push(`| ${cells.join(' | ')} |`)
        }
        lines.push('')
    }

    // Errors
    if (errors.length > 0) {
        lines.push('### 🚨 Errors', '')
        for (const e of errors) {
            lines.push(`- **${e.stage}**: ${e.message}`)
        }
        lines.push('')
    }

    lines.push('---', '', '*This PR was automatically created by [dependfix](https://github.com/dependfix/dependfix).*')

    if (supersededNumbers && supersededNumbers.length > 0) {
        lines.push('', `> **Supersedes**: ${supersededNumbers.map((n) => `#${n}`).join(', ')}（内容已更新，将取代旧 PR）`)
    }

    return truncatePRBody(lines)
}

function truncatePRBody(lines: string[]): string {
    const body = lines.join('\n')
    if (Buffer.byteLength(body, 'utf-8') <= MAX_PR_BODY_BYTES) {
        return body
    }

    const truncationNote = '\n\n> ⚠️ **Body truncated**（超出 GitHub 64KB 上限）— 完整明细见本次运行报告 artifact。\n'
    const kept: string[] = []
    let bytes = Buffer.byteLength(truncationNote, 'utf-8')
    for (const line of lines) {
        const lineBytes = Buffer.byteLength(`${line}\n`, 'utf-8')
        if (bytes + lineBytes > MAX_PR_BODY_BYTES) {
            break
        }
        kept.push(line)
        bytes += lineBytes
    }
    return `${kept.join('\n')}${truncationNote}`
}
