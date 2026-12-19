#!/usr/bin/env node
/**
 * Review Gate 破坏性提交审查机检（code-reviewer / Code Auditor 共用）。
 *
 * 规则见 docs/standards/git.md §3.9 与 code-quality-checklist「破坏性变更审查（必查项）」：
 * - 范围内命中破坏性标记（主题 `!` 或 footer `BREAKING CHANGE:` / `BREAKING-CHANGE:`）的提交，
 *   必须通过 check-breaking-commit 的记录校验（Breaking-Review 位置/格式/Migration）；
 * - 每个破坏性提交必须同时包含迁移 / 发布说明 / 兼容性披露文档改动（docs/guide、CHANGELOG、
 *   README），供人工核对真实影响与版本/迁移/发布说明；
 * - 提交前 A 阶段用 `--staged --message-file <拟定消息文件>` 核对暂存区与拟定消息；
 *   已提交范围 / CI 用 `--range <base..head>`；
 * - 任一缺失即 blocker（退出码 1）；无破坏性提交直接通过；参数 / 环境错误退出码 2。
 *
 * 用法：
 *   node scripts/check-breaking-review-gate.mjs --range <base..head>
 *   node scripts/check-breaking-review-gate.mjs --staged --message-file <path>
 *   node scripts/check-breaking-review-gate.mjs --help
 */

import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { hasBreakingMarker, inspectMessage, isUnreachableRangeStart } from './check-breaking-commit.mjs'

const DISCLOSURE_PATTERNS = [
    /^docs\/guide\/.+\.md$/i,
    /^docs\/i18n\/[^/]+\/guide\/.+\.md$/i,
    /(^|\/)CHANGELOG\.md$/i,
    /(^|\/)README(?:[.-][^/]*)?\.md$/i,
]

const USAGE = `破坏性提交 Review Gate 审查（docs/standards/git.md §3.9）

用法：
  node scripts/check-breaking-review-gate.mjs --range <base..head>                 # 已提交范围 / CI
  node scripts/check-breaking-review-gate.mjs --staged --message-file <path>       # 提交前 A 阶段
  node scripts/check-breaking-review-gate.mjs --help

退出码：0 = 通过；1 = 存在 blocker；2 = 参数 / 环境错误。
`

/** 是否为迁移 / 发布说明 / 兼容性披露文档路径。 */
export function isDisclosureFile(file) {
    return DISCLOSURE_PATTERNS.some((pattern) => pattern.test(file))
}

function git(args, cwd) {
    return execFileSync('git', args, {
        cwd,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
    }).trim()
}

/** 收集范围内非 merge 提交的 hash。 */
function listCommits(range, cwd) {
    return git(['log', '--no-merges', '--format=%H', range], cwd)
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
}

function messageOf(hash, cwd) {
    return git(['show', '-s', '--format=%B', hash], cwd)
}

function filesOf(hash, cwd) {
    return git(['show', '--pretty=format:', '--name-only', hash], cwd)
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
}

/**
 * 单个破坏性提交的审查结果（记录校验 + 同提交披露文档）。
 *
 * @param {{ hash: string, subject: string, changedFiles: string[], message: string }} input
 */
function buildBreakingCommitResult({ hash, subject, changedFiles, message }) {
    const errors = inspectMessage(message)
    const disclosureFiles = changedFiles.filter(isDisclosureFile)
    const blockers = errors.map((error) => `${hash}: ${error}`)
    if (disclosureFiles.length === 0) {
        blockers.push(`${hash}: 破坏性提交未同时包含迁移 / 发布说明 / 兼容性披露文档改动（docs/guide、CHANGELOG、README）`)
    }
    return {
        hash,
        subject,
        changedFiles,
        disclosureFiles,
        errors,
        blockers,
    }
}

/**
 * 审查 git 提交范围中的破坏性提交与披露文档证据（已提交 / CI 模式）。
 *
 * @param {string} range git rev 范围
 * @param {string} [cwd] 仓库目录（测试注入）
 * @returns {{ commits: { hash: string, subject: string, changedFiles: string[], disclosureFiles: string[], errors: string[], blockers: string[] }[], disclosureFiles: string[], blockers: string[] }}
 */
export function evaluateRange(range, cwd = process.cwd()) {
    const commits = []
    for (const hash of listCommits(range, cwd)) {
        const message = messageOf(hash, cwd)
        if (!hasBreakingMarker(message)) {
            continue
        }
        const changedFiles = filesOf(hash, cwd)
        const subject = message.split('\n')[0]?.trim() ?? ''
        commits.push(buildBreakingCommitResult({ hash, subject, changedFiles, message }))
    }
    const disclosureFiles = [...new Set(commits.flatMap((commit) => commit.disclosureFiles))]
    const blockers = commits.flatMap((commit) => commit.blockers)
    return { commits, disclosureFiles, blockers }
}

/**
 * 审查提交前暂存区与拟定提交消息（A 阶段模式）。
 *
 * @param {string} message 拟定提交消息
 * @param {string} [cwd] 仓库目录（测试注入）
 * @returns {{ commits: { hash: string, subject: string, changedFiles: string[], disclosureFiles: string[], errors: string[], blockers: string[] }[], disclosureFiles: string[], blockers: string[] }}
 */
export function evaluateStaged(message, cwd = process.cwd()) {
    if (!hasBreakingMarker(message)) {
        return { commits: [], disclosureFiles: [], blockers: [] }
    }
    const stagedFiles = git(['diff', '--cached', '--name-only'], cwd)
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
    const subject = message.replace(/\r\n/g, '\n').split('\n')[0]?.trim() ?? ''
    const commit = buildBreakingCommitResult({ hash: 'staged', subject, changedFiles: stagedFiles, message })
    return {
        commits: [commit],
        disclosureFiles: commit.disclosureFiles,
        blockers: commit.blockers,
    }
}

/**
 * 输出审查结果并返回退出码。
 *
 * @param {{ commits: { hash: string, subject: string, changedFiles: string[], disclosureFiles: string[], errors: string[], blockers: string[] }[], disclosureFiles: string[], blockers: string[] }} result
 * @returns {number}
 */
export function reportResult(result) {
    if (result.commits.length === 0) {
        console.log('[breaking-review-gate] 未发现破坏性提交，Review Gate 机检通过')
        return 0
    }
    console.log(`[breaking-review-gate] 发现 ${result.commits.length} 个破坏性提交：`)
    for (const commit of result.commits) {
        console.log(`- ${commit.hash} ${commit.subject}`)
        if (commit.changedFiles.length > 0) {
            console.log(`  改动文件：${commit.changedFiles.join('、')}`)
        }
        if (commit.disclosureFiles.length > 0) {
            console.log(`  披露文档：${commit.disclosureFiles.join('、')}`)
        }
    }
    if (result.blockers.length > 0) {
        for (const blocker of result.blockers) {
            console.error(`[breaking-review-gate] blocker: ${blocker}`)
        }
        console.error('[breaking-review-gate] Review Gate: Reject（修复记录或补齐迁移/发布说明后重跑）')
        return 1
    }
    console.log('[breaking-review-gate] Review Gate: Pass（机检通过；人工仍须核对变更真实影响与版本/迁移/发布说明）')
    return 0
}

/**
 * CLI 入口（可测试）。
 *
 * @param {string[]} argv 参数（不含 node 与脚本路径）
 * @param {{ cwd?: string }} [options]
 * @returns {number} 退出码
 */
export function main(argv = process.argv.slice(2), options = {}) {
    if (argv.includes('--help') || argv.includes('-h')) {
        console.log(USAGE)
        return 0
    }
    const staged = argv.includes('--staged')
    const range = valueOf(argv, '--range')
    const messageFile = valueOf(argv, '--message-file')
    if (staged && range) {
        console.error('[breaking-review-gate] --staged 与 --range 不能同时使用')
        return 2
    }
    if (staged) {
        if (!messageFile) {
            console.error('[breaking-review-gate] 提交前模式需提供 --message-file <拟定提交消息文件>')
            console.error(USAGE)
            return 2
        }
        let message
        try {
            message = readFileSync(messageFile, 'utf8')
        } catch (error) {
            console.error(`[breaking-review-gate] 无法读取提交消息文件：${error instanceof Error ? error.message : String(error)}`)
            return 2
        }
        let result
        try {
            result = evaluateStaged(message, options.cwd)
        } catch (error) {
            console.error(`[breaking-review-gate] 无法审查暂存区：${error instanceof Error ? error.message : String(error)}`)
            return 2
        }
        return reportResult(result)
    }
    if (!range) {
        console.error(USAGE)
        return 2
    }
    if (range.startsWith('-')) {
        console.error(`[breaking-review-gate] 非法范围：${range}`)
        return 2
    }
    let result
    try {
        result = evaluateRange(range, options.cwd)
    } catch (error) {
        let unreachable = false
        try {
            unreachable = isUnreachableRangeStart(range, options.cwd)
        } catch {
            // 判定本身不可执行（git 缺失 / 目录不存在）时保持 fail-closed
            unreachable = false
        }
        if (unreachable) {
            const message = `[breaking-review-gate] 范围 ${range} 的起点（完整 SHA）在本地不可解析（强推 / 未 fetch），本轮跳过审查`
            if (process.env.GITHUB_ACTIONS === 'true') {
                console.log(`::warning::${message}`)
            } else {
                console.warn(message)
            }
            return 0
        }
        console.error(`[breaking-review-gate] 无法审查范围 ${range}：${error instanceof Error ? error.message : String(error)}`)
        return 2
    }
    return reportResult(result)
}

function valueOf(argv, flag) {
    const index = argv.indexOf(flag)
    if (index === -1) {
        return ''
    }
    return argv[index + 1] ?? ''
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    process.exit(main())
}
