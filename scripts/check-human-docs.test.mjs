import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import {
    FIRST_COMMAND_MAX_LINE,
    GUIDE_SCAN_ALLOWLIST,
    SCAN_DIRS,
    SCAN_FILES,
    checkFile,
    checkHumanDocs,
    checkQuickStartBudget,
    collectScanFiles,
    firstExecutableCommandLine,
    proseLines,
} from './check-human-docs.mjs'

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..')
const SCRIPT = join(repoRoot, 'scripts/check-human-docs.mjs')

const tempDirs = []
afterEach(() => {
    while (tempDirs.length > 0) {
        rmSync(tempDirs.pop(), { recursive: true, force: true })
    }
})

function makeTempRoot() {
    const root = mkdtempSync(join(tmpdir(), 'human-docs-'))
    tempDirs.push(root)
    return root
}

function writeFixture(root, rel, content) {
    const target = join(root, rel)
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, content)
}

const THRESHOLD_FIXTURE = [
    '# 文档规范',
    '',
    '## 3. 文档行数阈值',
    '',
    '| 文档类型 | 健康窗口 | warning 触发 | 强制分片 |',
    '|------|:-------:|:-----------:|:-------:|',
    '| `docs/guide/*.md`（使用指南） | <= 500 行 | 501-800 | > 800 行 |',
    '| `docs/guide/quick-start.md`（快速开始预算） | <= 100 行 | 101-120 | > 120 行 |',
    '',
    '## 4. 事实源层次',
    '',
].join('\n')

/** 生成指定行数的 quick-start 夹具；可执行命令放在 `commandLine`（1 起）。 */
function quickStartFixture(lineCount, commandLine = 10) {
    const lines = new Array(lineCount).fill('填充段落。')
    const block = ['## 最短成功路径', '', '```bash', 'npx dependfix report-only', '```']
    const start = commandLine - 4
    if (start < 0) {
        throw new Error('commandLine must be >= 4')
    }
    for (let i = 0; i < block.length; i += 1) {
        lines[start + i] = block[i]
    }
    return `${lines.join('\n')}\n`
}

describe('proseLines', () => {
    it('剥离 frontmatter / fenced code / inline code / 链接目标 / URL / HTML 注释', () => {
        const content = [
            '---',
            'title: M80 首页',
            '---',
            '正文 M80 出现',
            '',
            '```bash',
            'echo M81',
            '```',
            '',
            '行内 `AC1` 不算，链接 [文字](https://example.com/M82) 不算，裸链接 https://x.test/T405 不算',
            '<!-- 注释里的 M83 / 收口 不算 -->',
        ].join('\n')
        const lines = proseLines(content)
        const text = lines.join('\n')
        expect(text).toContain('正文 M80 出现')
        expect(text).not.toContain('M81')
        expect(text).not.toContain('AC1')
        expect(text).not.toContain('M82')
        expect(text).not.toContain('T405')
        expect(text).not.toContain('M83')
        expect(text).not.toContain('收口')
        expect(text).not.toContain('title:')
    })
})

describe('checkFile', () => {
    it('命中阶段 / 验收 / 任务编号与黑话', () => {
        const content = '本阶段 M80.2 收敛 AC3，参考 T405；这次收口需要闭环。\n'
        const { findings } = checkFile('docs/index.md', content)
        const terms = findings.map((finding) => finding.term)
        expect(terms).toContain('M80.2')
        expect(terms).toContain('AC3')
        expect(terms).toContain('T405')
        expect(terms).toContain('收口')
        expect(terms).toContain('闭环')
        expect(findings.every((finding) => finding.line === 1)).toBe(true)
    })

    it('代码与行内代码内的编号不算命中', () => {
        const content = ['```bash', 'echo M80', '```', '用 `AC1` 表示验收。', ''].join('\n')
        expect(checkFile('docs/index.md', content).findings).toEqual([])
    })

    it('允许清单命中后不再报，并记录已使用', () => {
        const allowlist = [{ file: 'docs/index.md', term: '原子', reason: '化学语境，非内部术语' }]
        const { findings, usedAllowlist } = checkFile('docs/index.md', '这里讲的是原子结构。\n', allowlist)
        expect(findings).toEqual([])
        expect([...usedAllowlist]).toEqual(['docs/index.md:原子'])
    })

    it('有技术语境的词不进阻断面', () => {
        const { findings } = checkFile('docs/index.md', '发布门禁、验收标准、对齐边界、落地实现、回归测试。\n')
        expect(findings).toEqual([])
    })
})

describe('firstExecutableCommandLine', () => {
    it('取首个 bash 代码块的第一条非注释行', () => {
        const content = ['# 标题', '', '```yaml', 'name: x', '```', '', '```bash', '# 注释', '', 'npx dependfix', '```'].join('\n')
        expect(firstExecutableCommandLine(content)).toBe(10)
    })

    it('没有可执行示例时返回 null', () => {
        expect(firstExecutableCommandLine(['# 标题', '', '```yaml', 'a: b', '```'].join('\n'))).toBeNull()
    })
})

describe('checkQuickStartBudget', () => {
    it('预算内且命令靠前时通过', () => {
        const root = makeTempRoot()
        writeFixture(root, 'docs/standards/documentation.md', THRESHOLD_FIXTURE)
        writeFixture(root, 'docs/guide/quick-start.md', quickStartFixture(90, 10))
        const budget = checkQuickStartBudget(root)
        expect(budget.problems).toEqual([])
        expect(budget.lines).toBe(90)
        expect(budget.limit).toBe(100)
        expect(budget.split).toBe(120)
        expect(budget.firstCommandLine).toBe(10)
    })

    it('101 到 120 行带判失败（check-doc-size 只报 warning）', () => {
        const root = makeTempRoot()
        writeFixture(root, 'docs/standards/documentation.md', THRESHOLD_FIXTURE)
        writeFixture(root, 'docs/guide/quick-start.md', quickStartFixture(110, 10))
        const budget = checkQuickStartBudget(root)
        expect(budget.problems.join(' ')).toContain('超出预算')
    })

    it('超过强制分片阈值同样判失败', () => {
        const root = makeTempRoot()
        writeFixture(root, 'docs/standards/documentation.md', THRESHOLD_FIXTURE)
        writeFixture(root, 'docs/guide/quick-start.md', quickStartFixture(130, 10))
        const budget = checkQuickStartBudget(root)
        expect(budget.problems.join(' ')).toContain('超出强制分片阈值')
    })

    it('首个命令超出行数上限判失败', () => {
        const root = makeTempRoot()
        writeFixture(root, 'docs/standards/documentation.md', THRESHOLD_FIXTURE)
        writeFixture(root, 'docs/guide/quick-start.md', quickStartFixture(90, FIRST_COMMAND_MAX_LINE + 2))
        const budget = checkQuickStartBudget(root)
        expect(budget.problems.join(' ')).toContain(`超出前 ${FIRST_COMMAND_MAX_LINE} 行要求`)
    })

    it('阈值表缺少 quick-start 专行时失败（不硬编码兜底）', () => {
        const root = makeTempRoot()
        writeFixture(root, 'docs/standards/documentation.md', THRESHOLD_FIXTURE.replace(/^\| `docs\/guide\/quick-start.*$/m, ''))
        writeFixture(root, 'docs/guide/quick-start.md', quickStartFixture(90, 10))
        const budget = checkQuickStartBudget(root)
        expect(budget.problems.join(' ')).toContain('缺少 docs/guide/quick-start.md 专行')
    })
})

describe('checkHumanDocs（仓库真实页面）', () => {
    it('人类文档页面零命中且允许清单健康', () => {
        const result = checkHumanDocs(repoRoot)
        expect(result.scanned).toEqual(collectScanFiles(repoRoot))
        expect(result.scanned).toEqual(expect.arrayContaining(SCAN_FILES))
        expect(result.scanned).toContain('docs/guide/report-only.md')
        expect(result.scanned).toContain('docs/reference/configuration.md')
        expect(result.scanned).toContain('docs/troubleshooting/deployment.md')
        expect(result.scanned.length).toBeGreaterThan(SCAN_FILES.length)
        expect(result.findings).toEqual([])
        expect(result.allowlistProblems).toEqual([])
        expect(result.budget.problems).toEqual([])
    })

    it('docs/guide 全部页面均登记在扫描允许清单中', () => {
        const actual = readdirSync(join(repoRoot, 'docs/guide'))
            .filter((name) => name.endsWith('.md'))
            .map((name) => `docs/guide/${name}`)
            .sort()
        expect([...GUIDE_SCAN_ALLOWLIST].sort()).toEqual(actual)
    })

    it('CLI 负例：页面出现阶段编号时 exit 1 并给出位置', () => {
        const root = makeTempRoot()
        writeFixture(root, 'docs/standards/documentation.md', THRESHOLD_FIXTURE)
        writeFixture(root, 'docs/guide/quick-start.md', quickStartFixture(90, 10))
        writeFixture(root, 'docs/index.md', '# 首页\n\n本阶段 M80 的入口。\n')
        const run = spawnSync(process.execPath, [SCRIPT, `--root=${root}`], { encoding: 'utf8' })
        expect(run.status).toBe(1)
        expect(run.stdout).toContain('docs/index.md:3')
        expect(run.stdout).toContain('用户文档不得出现阶段编号')
    })
})

/** 生成包含全部扫描目标的最小干净仓库夹具；`overrides` 覆盖指定页面内容。 */
function makeCleanRepo(overrides = {}) {
    const root = makeTempRoot()
    writeFixture(root, 'docs/standards/documentation.md', THRESHOLD_FIXTURE)
    writeFixture(root, 'docs/guide/quick-start.md', quickStartFixture(90, 10))
    for (const rel of [...SCAN_FILES, ...GUIDE_SCAN_ALLOWLIST]) {
        if (rel === 'docs/guide/quick-start.md') {
            continue
        }
        writeFixture(root, rel, '# 页面\n')
    }
    for (const dir of SCAN_DIRS) {
        writeFixture(root, `${dir}/index.md`, '# 目录\n')
    }
    for (const [rel, content] of Object.entries(overrides)) {
        writeFixture(root, rel, content)
    }
    return root
}

describe('checkHumanDocs 扩面（guide 允许清单 + reference / troubleshooting 目录）', () => {
    it('干净夹具通过且 scanned 包含扩面目录与 guide 允许清单', () => {
        const root = makeCleanRepo()
        const result = checkHumanDocs(root)
        expect(result.findings).toEqual([])
        expect(result.scanned).toContain('docs/reference/index.md')
        expect(result.scanned).toContain('docs/troubleshooting/index.md')
        expect(result.scanned).toContain('docs/guide/release.md')
    })

    it('reference 与 troubleshooting 子目录页面命中编号 / 黑话时报告', () => {
        const root = makeCleanRepo({
            'docs/reference/extra.md': '# 参考\n\n本阶段 M80 说明。\n',
            'docs/troubleshooting/nested/flow.md': '# 排障\n\n修复后完成闭环。\n',
        })
        const result = checkHumanDocs(root)
        expect(result.scanned).toContain('docs/reference/extra.md')
        expect(result.scanned).toContain('docs/troubleshooting/nested/flow.md')
        expect(result.findings).toEqual(expect.arrayContaining([
            expect.objectContaining({ file: 'docs/reference/extra.md', term: 'M80', kind: '阶段编号' }),
            expect.objectContaining({ file: 'docs/troubleshooting/nested/flow.md', term: '闭环', kind: '内部术语' }),
        ]))
    })

    it('guide 允许清单页面命中时报告', () => {
        const root = makeCleanRepo({
            'docs/guide/release.md': '# 发布指南\n\n本阶段 T405 与 AC3。\n',
        })
        const result = checkHumanDocs(root)
        expect(result.findings).toEqual(expect.arrayContaining([
            expect.objectContaining({ file: 'docs/guide/release.md', term: 'T405', kind: '任务编号' }),
            expect.objectContaining({ file: 'docs/guide/release.md', term: 'AC3', kind: '验收编号' }),
        ]))
    })

    it('允许清单页面缺页与扫描目录缺失均判缺页', () => {
        const root = makeCleanRepo()
        rmSync(join(root, 'docs/guide/report-only.md'))
        const result = checkHumanDocs(root)
        expect(result.findings.some((finding) => finding.message.includes('待扫描页面缺失: docs/guide/report-only.md'))).toBe(true)

        const minimal = makeTempRoot()
        writeFixture(minimal, 'docs/standards/documentation.md', THRESHOLD_FIXTURE)
        writeFixture(minimal, 'docs/guide/quick-start.md', quickStartFixture(90, 10))
        const minimalResult = checkHumanDocs(minimal)
        expect(minimalResult.findings.some((finding) => finding.message.includes('扫描目录缺失: docs/troubleshooting'))).toBe(true)
    })

    it('允许清单四态：命中通过、未命中无豁免报 finding、未命中报问题、理由过短报问题', () => {
        const root = makeCleanRepo({ 'docs/index.md': '# 首页\n\n原子结构示例。\n' })
        const noAllowlist = checkHumanDocs(root)
        expect(noAllowlist.findings).toEqual(expect.arrayContaining([
            expect.objectContaining({ file: 'docs/index.md', term: '原子', kind: '内部术语' }),
        ]))
        const matched = checkHumanDocs(root, {
            allowlist: [{ file: 'docs/index.md', term: '原子', reason: '化学语境说明' }],
        })
        expect(matched.findings.filter((finding) => finding.term === '原子')).toEqual([])
        expect(matched.allowlistProblems).toEqual([])

        const unused = checkHumanDocs(root, {
            allowlist: [{ file: 'docs/guide/cli.md', term: '门禁', reason: '技术语境说明' }],
        })
        expect(unused.allowlistProblems.some((problem) => problem.includes('允许清单未被命中'))).toBe(true)

        const tooShort = checkHumanDocs(root, {
            allowlist: [{ file: 'docs/index.md', term: '原子', reason: '短' }],
        })
        expect(tooShort.allowlistProblems.some((problem) => problem.includes('允许清单缺少理由'))).toBe(true)
    })
})
