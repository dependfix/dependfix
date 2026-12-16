/**
 * check-human-docs.mjs —— 人类文档平面的页面合同机检（`pnpm run check:human-docs`）。
 *
 * 背景：人类文档（首页 / README / 任务页）混入阶段编号与内部术语后，新读者读不懂；
 * quick-start 长期承担四种职责、行数失控。规则与扫描面见
 * [人类可读文档分层设计 §6](../docs/design/governance/human-readable-docs.md#_6-机检与预算)
 * 与 [M82 设计稿 §3.5 / D5](../docs/design/governance/docs-readability-and-support-m82.md#_3-5-编号--术语清理与扫描面m8242--m8244)（P0 扫描面已按 D5 扩面）：
 * - 扫描面：既有 8 篇 P0 页 + `docs/guide` 显式允许清单（全部用户面向指南 + 新增任务页）
 *   + `docs/reference/**` + `docs/troubleshooting/**`（目录递归）；
 * - **只扫正文散文**（剥离 frontmatter / fenced code / inline code /
 *   URL / 链接目标 / HTML 注释后再匹配）；
 * - 编号（`M` / `AC` / `T`）与 6 个无歧义黑话零命中；`门禁` / `验收` / `对齐` / `落地` /
 *   `回归` 有技术语境，不进阻断面；
 * - quick-start 行数预算与首个可执行命令行位置读取 `documentation.md §3` 的专行
 *   （复用 `check-doc-size.mjs` 的 `parseThresholdTable`，不硬编码数字）。
 *
 * 用法：
 *   node scripts/check-human-docs.mjs             # 全量检查
 *   node scripts/check-human-docs.mjs --json      # 机读
 *   node scripts/check-human-docs.mjs --root=<dir>  # 自测用：改读指定根
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { countLines, parseThresholdTable } from './check-doc-size.mjs'
import { fenceMask } from './docs/md-scan.mjs'
import { getCliArgs, isDirectExecution } from './shared/cli.mjs'

/** P0 人类文档（设计稿 §6.1）。新增 P0 页时同批登记。 */
export const SCAN_FILES = [
    'README.md',
    'docs/index.md',
    'docs/reference/index.md',
    'docs/guide/quick-start.md',
    'docs/guide/cli.md',
    'docs/guide/github-action.md',
    'docs/guide/platform.md',
    'docs/guide/sandbox.md',
]

/** docs/guide 显式扫描允许清单：新增 guide 页时同批登记（单测校验集合完整）。 */
export const GUIDE_SCAN_ALLOWLIST = [
    'docs/guide/ai-development.md',
    'docs/guide/api-v1.md',
    'docs/guide/auto-merge.md',
    'docs/guide/cli.md',
    'docs/guide/configuration.md',
    'docs/guide/contract-freeze.md',
    'docs/guide/deployment.md',
    'docs/guide/fix-and-pr.md',
    'docs/guide/github-action.md',
    'docs/guide/platform.md',
    'docs/guide/quick-start.md',
    'docs/guide/real-env-matrix.md',
    'docs/guide/release-1.0.md',
    'docs/guide/release-records.md',
    'docs/guide/release.md',
    'docs/guide/report-only.md',
    'docs/guide/sandbox.md',
    'docs/guide/tech-stack.md',
    'docs/guide/token-configuration.md',
]

/** 递归扫描的文档目录（reference / troubleshooting）。 */
export const SCAN_DIRS = ['docs/reference', 'docs/troubleshooting']

/** 阈值文档与 quick-start 专行（唯一权威声明）。 */
export const THRESHOLD_DOC = 'docs/standards/documentation.md'
export const QUICK_START_PATH = 'docs/guide/quick-start.md'
/** 首个可执行命令的最大行号（决策见 docs/design/governance/human-readable-docs.md §7）。 */
export const FIRST_COMMAND_MAX_LINE = 20
/** 可执行示例的代码块语言。 */
export const COMMAND_LANGS = new Set(['bash', 'sh', 'shell', 'console'])

/** 编号规则：阶段编号 / 验收编号 / 任务编号。 */
export const NUMBER_RULES = [
    { kind: '阶段编号', re: /\bM\d{1,3}(?:\.\d+)*\b/g },
    { kind: '验收编号', re: /\bAC\d+\b/g },
    { kind: '任务编号', re: /\bT\d{3,}\b/g },
]

/** 黑话：六个无歧义词（有其他技术语境的不进阻断面）。 */
export const JARGON_TERMS = ['收口', '闭环', '事实源', '原子', '挂接', '消费方']

/**
 * 允许清单：确属页面语境需要的命中。每条必须写明理由且**必须被命中**（未命中即失败，
 * 防止长期沉淀）；命中时按 warning 输出，不静默。
 * @type {Array<{ file: string, term: string, reason: string }>}
 */
export const HUMAN_DOCS_ALLOWLIST = []

/** 剥离 HTML 注释（保留换行，避免行号偏移）。 */
function stripHtmlComments(content) {
    return content.replace(/<!--[\s\S]*?-->/g, (comment) => comment.replace(/[^\n]/g, ' '))
}

/** 取 frontmatter 结束行号（0 起）；无 frontmatter 返回 -1。 */
function frontmatterEnd(lines) {
    if (lines[0]?.trim() !== '---') {
        return -1
    }
    const end = lines.findIndex((line, idx) => idx > 0 && line.trim() === '---')
    return end > 0 ? end : -1
}

/**
 * 摘出正文散文行：跳过 frontmatter 与 fenced code，剥 inline code / 链接目标 / URL / HTML 标签。
 * @param {string} content 文件原文
 * @returns {string[]} 与原文等长的行数组，非散文行为空串
 */
export function proseLines(content) {
    const lines = stripHtmlComments(content).split(/\r?\n/)
    const mask = fenceMask(lines)
    const fmEnd = frontmatterEnd(lines)
    return lines.map((line, idx) => {
        if (mask[idx] || idx <= fmEnd) {
            return ''
        }
        return line
            .replace(/`[^`]*`/g, ' ')
            .replace(/\]\([^)]*\)/g, ']')
            .replace(/https?:\/\/\S+/g, ' ')
            .replace(/<[^>]+>/g, ' ')
    })
}

/**
 * 扫描单页（散文编号 / 黑话 + 允许清单）。
 * @returns {{ findings: Array<{ file: string, line: number, column: number, kind: string, term: string, message: string }>, usedAllowlist: Set<string> }}
 */
export function checkFile(rel, content, allowlist = HUMAN_DOCS_ALLOWLIST) {
    const findings = []
    const usedAllowlist = new Set()
    const lines = proseLines(content)
    for (let idx = 0; idx < lines.length; idx += 1) {
        const line = lines[idx]
        if (line.trim().length === 0) {
            continue
        }
        for (const rule of NUMBER_RULES) {
            for (const match of line.matchAll(rule.re)) {
                const allowed = allowlist.find((entry) => entry.file === rel && entry.term === match[0])
                if (allowed) {
                    usedAllowlist.add(`${rel}:${allowed.term}`)
                    continue
                }
                findings.push({
                    file: rel,
                    line: idx + 1,
                    column: match.index + 1,
                    kind: rule.kind,
                    term: match[0],
                    message: `用户文档不得出现${rule.kind}「${match[0]}」（版本历史进发布记录，任务编号留在治理文档）`,
                })
            }
        }
        for (const term of JARGON_TERMS) {
            let from = 0
            while (from <= line.length) {
                const hit = line.indexOf(term, from)
                if (hit < 0) {
                    break
                }
                const allowed = allowlist.find((entry) => entry.file === rel && entry.term === term)
                if (allowed) {
                    usedAllowlist.add(`${rel}:${allowed.term}`)
                } else {
                    findings.push({
                        file: rel,
                        line: idx + 1,
                        column: hit + 1,
                        kind: '内部术语',
                        term,
                        message: `用户文档不得出现内部术语「${term}」（改用读者能直接理解的表述）`,
                    })
                }
                from = hit + term.length
            }
        }
    }
    return { findings, usedAllowlist }
}

/**
 * 找首个可执行命令的行号（1 起）：首个 bash / sh / shell / console 代码块内
 * 第一条非空、非注释行。找不到返回 null。
 */
export function firstExecutableCommandLine(content) {
    const lines = content.split(/\r?\n/)
    for (let idx = 0; idx < lines.length; idx += 1) {
        const open = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(lines[idx])
        if (!open) {
            continue
        }
        const marker = open[1]
        const lang = open[2].trim().split(/\s+/)[0]?.toLowerCase() ?? ''
        let end = idx + 1
        while (end < lines.length) {
            const close = /^ {0,3}(`{3,}|~{3,})\s*$/.exec(lines[end])
            if (close && close[1][0] === marker[0] && close[1].length >= marker.length) {
                break
            }
            end += 1
        }
        if (!COMMAND_LANGS.has(lang)) {
            idx = end
            continue
        }
        for (let line = idx + 1; line < end; line += 1) {
            const text = lines[line].trim()
            if (text.length > 0 && !text.startsWith('#')) {
                return line + 1
            }
        }
        idx = end
    }
    return null
}

/**
 * quick-start 预算：行数与首个命令位置，阈值读取 `documentation.md §3` 专行。
 * @returns {{ lines: number | null, limit: number | null, split: number | null, firstCommandLine: number | null, problems: string[] }}
 */
export function checkQuickStartBudget(repoRoot) {
    const problems = []
    const thresholdPath = join(repoRoot, THRESHOLD_DOC)
    if (!existsSync(thresholdPath)) {
        return { lines: null, limit: null, split: null, firstCommandLine: null, problems: [`阈值文档缺失: ${THRESHOLD_DOC}`] }
    }
    let row
    try {
        const rows = parseThresholdTable(readFileSync(thresholdPath, 'utf8'))
        row = rows.find((entry) => entry.doc === QUICK_START_PATH)
    } catch (error) {
        return { lines: null, limit: null, split: null, firstCommandLine: null, problems: [`阈值表解析失败: ${error.message}`] }
    }
    if (!row || row.warning === null || row.split === null) {
        return { lines: null, limit: null, split: null, firstCommandLine: null, problems: [`阈值表缺少 ${QUICK_START_PATH} 专行（${THRESHOLD_DOC} §3）`] }
    }
    const quickStartPath = join(repoRoot, QUICK_START_PATH)
    if (!existsSync(quickStartPath)) {
        return { lines: null, limit: row.warning, split: row.split, firstCommandLine: null, problems: [`页面缺失: ${QUICK_START_PATH}`] }
    }
    const content = readFileSync(quickStartPath, 'utf8')
    const lines = countLines(repoRoot, QUICK_START_PATH)
    if (lines > row.split) {
        problems.push(`${QUICK_START_PATH}: 第 ${lines} 行，超出强制分片阈值（> ${row.split} 行）；拆分而非压缩排版`)
    } else if (lines > row.warning) {
        problems.push(`${QUICK_START_PATH}: 第 ${lines} 行，超出预算（${row.warning + 1}-${row.split} 行带）；压回 ${row.warning} 行以内`)
    }
    const firstCommandLine = firstExecutableCommandLine(content)
    if (firstCommandLine === null) {
        problems.push(`${QUICK_START_PATH}: 未找到可执行示例（需至少一个 bash / sh / shell / console 代码块）`)
    } else if (firstCommandLine > FIRST_COMMAND_MAX_LINE) {
        problems.push(`${QUICK_START_PATH}: 首个可执行命令在第 ${firstCommandLine} 行，超出前 ${FIRST_COMMAND_MAX_LINE} 行要求`)
    }
    return { lines, limit: row.warning, split: row.split, firstCommandLine, problems }
}

/** 递归收集指定目录下的 md 文件（相对仓库根，posix 分隔符）；目录不存在返回 null。 */
export function collectMarkdownUnder(repoRoot, relDir) {
    const absDir = join(repoRoot, relDir)
    if (!existsSync(absDir)) {
        return null
    }
    const out = []
    const walk = (dir) => {
        for (const entry of readdirSync(dir, { withFileTypes: true })) {
            const abs = join(dir, entry.name)
            if (entry.isDirectory()) {
                walk(abs)
            } else if (entry.isFile() && entry.name.endsWith('.md')) {
                out.push(relative(repoRoot, abs).split(sep).join('/'))
            }
        }
    }
    walk(absDir)
    return out.sort()
}

/** 汇总全部扫描文件：既有 P0 页 + docs/guide 允许清单 + reference / troubleshooting 目录。 */
export function collectScanFiles(repoRoot) {
    const files = new Set([...SCAN_FILES, ...GUIDE_SCAN_ALLOWLIST])
    for (const dir of SCAN_DIRS) {
        for (const rel of collectMarkdownUnder(repoRoot, dir) ?? []) {
            files.add(rel)
        }
    }
    return [...files]
}

/** 全量检查。 */
export function checkHumanDocs(repoRoot, { allowlist = HUMAN_DOCS_ALLOWLIST } = {}) {
    const findings = []
    const usedAllowlist = new Set()
    const scanned = []
    const targets = collectScanFiles(repoRoot)
    for (const dir of SCAN_DIRS) {
        if (!existsSync(join(repoRoot, dir))) {
            findings.push({ file: dir, line: 0, column: 0, kind: '缺页', term: dir, message: `扫描目录缺失: ${dir}` })
        }
    }
    for (const rel of targets) {
        const abs = join(repoRoot, rel)
        if (!existsSync(abs)) {
            findings.push({ file: rel, line: 0, column: 0, kind: '缺页', term: rel, message: `待扫描页面缺失: ${rel}` })
            continue
        }
        scanned.push(rel)
        const result = checkFile(rel, readFileSync(abs, 'utf8'), allowlist)
        findings.push(...result.findings)
        for (const key of result.usedAllowlist) {
            usedAllowlist.add(key)
        }
    }
    const allowlistProblems = []
    for (const entry of allowlist) {
        if (!entry.reason || entry.reason.trim().length < 4) {
            allowlistProblems.push(`允许清单缺少理由: ${entry.file}:${entry.term}`)
        }
        if (!usedAllowlist.has(`${entry.file}:${entry.term}`)) {
            allowlistProblems.push(`允许清单未被命中（命中已消失，应删除）: ${entry.file}:${entry.term}`)
        }
    }
    const budget = checkQuickStartBudget(repoRoot)
    findings.push(...budget.problems.map((message) => ({ file: QUICK_START_PATH, line: 0, column: 0, kind: '预算', term: '', message })))
    return { findings, allowlistProblems, scanned, budget }
}

/** 人读格式化。 */
export function formatReport(result) {
    const lines = []
    for (const finding of result.findings) {
        const location = finding.line > 0 ? `${finding.file}:${finding.line}:${finding.column}` : null
        lines.push(location ? `[check-human-docs] ${location}: ${finding.message}` : `[check-human-docs] ${finding.message}`)
    }
    for (const problem of result.allowlistProblems) {
        lines.push(`[check-human-docs] 允许清单问题: ${problem}`)
    }
    const budget = result.budget
    lines.push(
        `[check-human-docs] 扫描 ${result.scanned.length} 个页面；快速开始 ${budget.lines ?? '?'} 行`
        + `（预算 ≤${budget.limit ?? '?'}，分片 >${budget.split ?? '?'}）；首个命令第 ${budget.firstCommandLine ?? '?'} 行`,
    )
    lines.push(result.findings.length === 0 && result.allowlistProblems.length === 0
        ? '[check-human-docs] OK'
        : `[check-human-docs] FAIL: ${result.findings.length + result.allowlistProblems.length} 处问题`)
    return lines.join('\n')
}

/* v8 ignore start -- CLI 入口守卫：进程级副作用不可在单测内触发 */
if (isDirectExecution(import.meta.url)) {
    const args = getCliArgs()
    const rootArg = args.find((arg) => arg.startsWith('--root='))
    const repoRoot = rootArg ? resolve(rootArg.slice('--root='.length)) : resolve(dirname(fileURLToPath(import.meta.url)), '..')
    const result = checkHumanDocs(repoRoot)
    if (args.includes('--json')) {
        console.log(JSON.stringify(result, null, 2))
    } else {
        console.log(formatReport(result))
    }
    process.exitCode = result.findings.length === 0 && result.allowlistProblems.length === 0 ? 0 : 1
}
/* v8 ignore stop */
