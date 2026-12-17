import type { Octokit } from '@octokit/rest'

/** 自动修复固定分支名（每仓一条；固定单线交付） */
export const DEPENDFIX_FIXED_BRANCH = 'dependfix/auto-fix'

/** 旧自动修复分支前缀（legacy `dependfix/auto-fix-<8hex>`；保留用于兼容识别/指纹提取） */
export const DEPENDFIX_BRANCH_PREFIX = 'dependfix/auto-fix-'

const LEGACY_DEPENDFIX_BRANCH_PATTERN = /^dependfix\/auto-fix-[0-9a-f]{8}$/

/**
 * 自有修复分支精确谓词：固定分支或合法 legacy 指纹分支（不以裸 startsWith 匹配
 * `dependfix/auto-fix-custom` 等非自有分支）。
 */
export const isDependfixBranch = (branchName: string): boolean =>
    branchName === DEPENDFIX_FIXED_BRANCH || LEGACY_DEPENDFIX_BRANCH_PATTERN.test(branchName)


/**
 * 从 legacy 分支名提取内容指纹（`dependfix/auto-fix-{fp8}` → `{fp8}`）。
 * 固定分支返回 null（其指纹只读 PR 正文标记）；格式不合法同样返回 null。
 */
export function extractFingerprintFromBranch(branchName: string): string | null {
    if (!branchName.startsWith(DEPENDFIX_BRANCH_PREFIX)) {
        return null
    }
    const fingerprint = branchName.slice(DEPENDFIX_BRANCH_PREFIX.length)
    return /^[0-9a-f]{8}$/.test(fingerprint) ? fingerprint : null
}

/** dependfix 自动修复 PR 的公开信息（用于查重/取代判定） */
export interface DependfixOpenPR {
    /** PR 编号 */
    number: number
    /** PR HTML URL */
    htmlUrl: string
    /** PR head 分支名 */
    headRef: string
    /** 正文指纹标记解析结果（固定分支）；legacy 分支为后缀指纹；解析失败为 null */
    fingerprint?: string | null
}

/** PR 创建 / 更新结果 */
export interface PullRequestResult {
    /** PR 编号 */
    number: number
    /** PR HTML URL */
    htmlUrl: string
    /** PR head 提交 SHA（check 回环用它精确查询；响应缺省时 undefined） */
    headSha?: string
}

/** fix-and-pr 去重决策结果 */
export interface FixAndPrPlan {
    /** skip = 已有同内容 PR；update = 固定分支 PR 原地更新；create = 需要新建 PR */
    action: 'skip' | 'update' | 'create'
    /** action=skip 时命中的同内容 PR */
    sameContentPR?: DependfixOpenPR
    /** action=update 时需要原地更新的固定分支 PR */
    updatePR?: DependfixOpenPR
    /** 内容不同、需要关闭（supersede）的旧 PR 列表 */
    supersedePRs: DependfixOpenPR[]
}

/** 解析 open PR 指纹：固定分支取正文标记；legacy 分支优先取分支后缀（显式 null 仍回退后缀） */
const resolveOpenPrFingerprint = (pr: DependfixOpenPR): string | null => {
    if (pr.headRef === DEPENDFIX_FIXED_BRANCH) {
        return pr.fingerprint ?? null
    }
    return extractFingerprintFromBranch(pr.headRef) ?? pr.fingerprint ?? null
}

/**
 * 计算 fix-and-pr 去重决策（固定分支单线）：
 * - 存在固定分支 open PR：同指纹 → skip；异指纹 / 缺失 → update（原地更新，不关闭该 PR）
 * - 无固定分支 PR 但存在同指纹 legacy PR → skip（兼容旧分支）
 * - 否则 → create（关闭全部其他 open PR）
 */
export function computeFixAndPrPlan(existingPRs: DependfixOpenPR[], fingerprint: string): FixAndPrPlan {
    const fixedPR = existingPRs.find((pr) => pr.headRef === DEPENDFIX_FIXED_BRANCH)
    if (fixedPR) {
        const others = existingPRs.filter((pr) => pr !== fixedPR)
        if (resolveOpenPrFingerprint(fixedPR) === fingerprint) {
            return { action: 'skip', sameContentPR: fixedPR, supersedePRs: others }
        }
        return { action: 'update', updatePR: fixedPR, supersedePRs: others }
    }

    const sameContentPR = existingPRs.find((pr) => resolveOpenPrFingerprint(pr) === fingerprint)
    if (sameContentPR) {
        return {
            action: 'skip',
            sameContentPR,
            supersedePRs: existingPRs.filter((pr) => pr !== sameContentPR),
        }
    }

    return { action: 'create', supersedePRs: existingPRs }
}

/**
 * 原地更新 Pull Request 标题与正文（固定分支单线 `update` 决策用）。
 * 内容提交已由固定分支 push 承载，PR head 自动跟随同名分支。
 */
export async function updatePullRequest(params: {
    octokit: Octokit
    owner: string
    repo: string
    pullNumber: number
    title: string
    body: string
}): Promise<PullRequestResult> {
    const { octokit, owner, repo, pullNumber, title, body } = params
    const { data } = await octokit.rest.pulls.update({
        owner,
        repo,
        pull_number: pullNumber,
        title,
        body,
    })
    return {
        number: data.number,
        htmlUrl: data.html_url,
        headSha: (data as { head?: { sha?: string } }).head?.sha ?? undefined,
    }
}
