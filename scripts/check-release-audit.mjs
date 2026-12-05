/**
 * check-release-audit：发布前 UI 审计门禁（口径见 `docs/standards/audit.md` §5）。
 *
 * 只在「自上一个 v* tag 起命中 UI 改动」时要求证据：
 * - UI 面：`apps/platform/app/**`、`apps/platform/tests/visual/**`、`apps/platform/public/**`；
 * - 证据：`docs/design/governance/audit-ledger.md` 中日期不早于该 tag 的最新 `ui` / `both` 记录；
 * - 记录必须 `结论=pass` 且 `blocker=0`，否则阻断。
 *
 * 无 UI 改动、无历史 tag 或 git 状态不可解析时放行并输出 warning（不得据此声称已审计）。
 * 设计原则：纯函数 + CLI 入口守卫；CI 与本地共用同一命令。
 *
 * 用法：
 *   pnpm run check:release-audit
 *   node scripts/check-release-audit.mjs --base=v1.2.0 --files=a.md,b.md --json
 */
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { getCliArgs, isDirectExecution } from './shared/cli.mjs'
import { AUDIT_LEDGER_REL, latestAuditEntry, readAuditLedger } from './shared/audit-ledger.mjs'

const REPO_ROOT = join(fileURLToPath(import.meta.url), '..', '..')
export const UI_PATHS = ['apps/platform/app/', 'apps/platform/tests/visual/', 'apps/platform/public/']

/** 是否为 UI 改动文件。 */
export function isUiFile(file) {
    return UI_PATHS.some((prefix) => file.startsWith(prefix))
}

/** 过滤 UI 改动文件。 */
export function classifyUiChanges(files) {
    return files.map((file) => file.trim()).filter(Boolean).filter(isUiFile)
}

function git(args, cwd) {
    const output = execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
    return typeof output === 'string' ? output.trim() : null
}

/** 最近可达的 v* tag；无 tag / git 不可用时返回 null。 */
export function resolveLastReleaseTag({ cwd = REPO_ROOT } = {}) {
    try {
        return git(['describe', '--tags', '--abbrev=0', '--match', 'v*'], cwd) || null
    } catch {
        return null
    }
}

/** tag 的提交日期（YYYY-MM-DD）。 */
export function resolveTagDate(tag, { cwd = REPO_ROOT } = {}) {
    try {
        return git(['log', '-1', '--format=%cs', tag], cwd) || null
    } catch {
        return null
    }
}

/** tag 之后的改动文件；git 不可用时返回 null。 */
export function listChangedFiles(tag, { cwd = REPO_ROOT } = {}) {
    try {
        const output = git(['diff', '--name-only', `${tag}..HEAD`], cwd)
        return output === null ? null : output.split(/\r?\n/).filter(Boolean)
    } catch {
        return null
    }
}

/**
 * 纯判定：给定 UI 改动与台账，返回放行 / 阻断结论。
 * @param {{ changedFiles: string[], tagDate: string, entries: Array }} input
 */
export function evaluateReleaseAudit({ changedFiles, tagDate, entries }) {
    const uiFiles = classifyUiChanges(changedFiles)
    if (uiFiles.length === 0) {
        return { ok: true, reason: 'no-ui-change', uiFiles }
    }
    const entry = latestAuditEntry(entries, { scope: 'ui', since: tagDate })
    if (!entry) {
        return {
            ok: false,
            reason: 'missing',
            uiFiles,
            message: `自 ${tagDate} 起有 UI 改动，但台账没有对应的 UI 审计记录`,
        }
    }
    if (entry.result !== 'pass' || entry.blockers > 0) {
        return {
            ok: false,
            reason: 'blocked',
            uiFiles,
            entry,
            message: `最新 UI 审计记录为 ${entry.result}（blocker=${entry.blockers}，${entry.date}），不得发版`,
        }
    }
    return { ok: true, reason: 'recorded', uiFiles, entry }
}

/** 采集 git + 台账并给出结论；测试可注入 tag / tagDate / files。 */
export function collectReleaseAudit({ root = REPO_ROOT, base = null, tagDate = null, files = null, cwd = root } = {}) {
    const warnings = []
    const tag = base ?? resolveLastReleaseTag({ cwd })
    if (!tag) {
        return { ok: true, reason: 'no-tag', warnings: ['未找到 v* tag，跳过 UI 审计门禁'], uiFiles: [] }
    }
    const resolvedTagDate = tagDate ?? resolveTagDate(tag, { cwd })
    if (!resolvedTagDate) {
        return { ok: true, reason: 'no-tag-date', tag, warnings: [`无法解析 ${tag} 的提交日期，跳过 UI 审计门禁`], uiFiles: [] }
    }
    const changedFiles = files ?? listChangedFiles(tag, { cwd })
    if (changedFiles === null) {
        return { ok: true, reason: 'git-unavailable', tag, warnings: ['无法读取 git diff，跳过 UI 审计门禁'], uiFiles: [] }
    }
    const ledger = readAuditLedger(root)
    if (ledger.errors.length > 0) {
        return {
            ok: false,
            reason: 'ledger-invalid',
            tag,
            tagDate: resolvedTagDate,
            changedFiles,
            warnings,
            errors: ledger.errors.map((message) => `${AUDIT_LEDGER_REL}: ${message}`),
        }
    }
    const verdict = evaluateReleaseAudit({
        changedFiles,
        tagDate: resolvedTagDate,
        entries: ledger.entries,
    })
    return { ...verdict, tag, tagDate: resolvedTagDate, changedFiles, warnings }
}

function parseArgs(argv) {
    const options = { base: null, files: null, json: false }
    for (const arg of getCliArgs(argv)) {
        if (arg === '--json') {
            options.json = true
        } else if (arg.startsWith('--base=')) {
            options.base = arg.slice('--base='.length)
        } else if (arg.startsWith('--files=')) {
            options.files = arg.slice('--files='.length).split(',').map((file) => file.trim()).filter(Boolean)
        } else {
            throw new Error(`未知参数：${arg}`)
        }
    }
    return options
}

export function main(argv = process.argv.slice(2)) {
    if (argv.includes('--help') || argv.includes('-h')) {
        console.log('用法: node scripts/check-release-audit.mjs [--base=<tag>] [--files=a,b] [--json]')
        return 0
    }
    let options
    try {
        options = parseArgs(argv)
    } catch (failure) {
        console.error(`[release-audit] ${failure.message}`)
        return 2
    }
    const result = collectReleaseAudit({ root: REPO_ROOT, base: options.base, files: options.files })
    if (options.json) {
        console.log(JSON.stringify(result, null, 2))
    } else {
        for (const warning of result.warnings ?? []) {
            console.warn(`[release-audit] 警告：${warning}`)
        }
        if (result.ok) {
            let detail = result.reason
            if (result.reason === 'no-ui-change') {
                detail = '无 UI 改动'
            } else if (result.reason === 'recorded') {
                detail = `命中 ${result.entry.date} 的 UI 审计记录`
            }
            console.log(`[release-audit] OK：${detail}（tag ${result.tag ?? '—'}）`)
        } else {
            console.error(`[release-audit] ${result.message}`)
            if (result.reason === 'missing') {
                console.error(
                    `[release-audit] 请先完成 UI 审计并登记 ${AUDIT_LEDGER_REL}（日期不早于 ${result.tagDate}，结论 pass、blocker=0）`,
                )
            }
            if (result.errors) {
                for (const error of result.errors) {
                    console.error(`  - ${error}`)
                }
            }
            if (result.uiFiles?.length > 0) {
                console.error(`[release-audit] UI 改动文件（${result.uiFiles.length}）:`)
                for (const file of result.uiFiles.slice(0, 20)) {
                    console.error(`  - ${file}`)
                }
                if (result.uiFiles.length > 20) {
                    console.error(`  - …另有 ${result.uiFiles.length - 20} 个`)
                }
            }
        }
    }
    return result.ok ? 0 : 1
}

if (isDirectExecution(import.meta.url)) {
    process.exit(main())
}
