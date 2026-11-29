import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
    checkCharBudgets,
    checkSectionBudgets,
    countChars,
    expectedQuadrant,
    extractPhaseNumber,
    extractSection,
    formatReport,
    hasBatchNarrative,
    hasBlockingFindings,
    measureRuleTable,
    parseArchiveIndex,
    parseBudgetTables,
    parseDensityBand,
    parseFreshnessDays,
    resolveBudgetTargets,
    validateArchiveGovernance,
    validateArchiveIndex,
    validateBacklogCandidates,
    validatePhaseProgressTable,
    ARCHIVE_FILENAME_LEGACY,
} from './check-doc-governance.mjs'

const BUDGET_FIXTURE = `# 文档治理

### 4.2 字符与密度预算

| 文档 | 主约束 | 健康字符 | 阻断字符 | 密度上限（字符/非空行） | 说明 |
|:--|:--:|:--:|:--:|:--:|:--|
| \`docs/standards/*.md\` | 字符 | 24,000 | 30,000 | 220 | 规范 |
| \`docs/plan/todo-archive.md\` | 两者 | 8,000 | 12,000 | — | 索引 |

**规则条数预算**：

| 文件 | 章节 | 健康条数 | 阻断条数 | 单条最大字符 |
|:--|:--|:--:|:--:|:--:|
| \`docs/standards/development.md\` | 工程实践规则 | 24 | 32 | 260 |

## 5. 下一节
`

function makeRepo(files) {
    const root = mkdtempSync(join(tmpdir(), 'doc-governance-'))
    for (const [path, content] of Object.entries(files)) {
        const full = join(root, path)
        mkdirSync(join(full, '..'), { recursive: true })
        writeFileSync(full, content)
    }
    return root
}

describe('parseBudgetTables', () => {
    it('解析字符与规则条数预算', () => {
        const { charBudgets, sectionBudgets } = parseBudgetTables(BUDGET_FIXTURE)
        expect(charBudgets).toHaveLength(2)
        expect(charBudgets[0]).toMatchObject({ pattern: 'docs/standards/*.md', healthy: 24000, block: 30000, primary: '字符', density: { max: 220 } })
        expect(charBudgets[1]).toMatchObject({ pattern: 'docs/plan/todo-archive.md', primary: '两者', density: null })
        expect(sectionBudgets[0]).toMatchObject({
            file: 'docs/standards/development.md',
            section: '工程实践规则',
            healthy: 24,
            block: 32,
            maxEntryChars: 260,
        })
    })

    it('缺少预算标题时抛错', () => {
        expect(() => parseBudgetTables('# 空')).toThrow('未找到预算标题')
    })
})

describe('resolveBudgetTargets', () => {
    const files = ['docs/standards/a.md', 'docs/standards/b.md', 'docs/plan/todo.md']
    it('glob 匹配', () => {
        expect(resolveBudgetTargets('docs/standards/*.md', files)).toEqual(['docs/standards/a.md', 'docs/standards/b.md'])
    })
    it('精确路径只匹配自身', () => {
        expect(resolveBudgetTargets('docs/plan/todo.md', files)).toEqual(['docs/plan/todo.md'])
    })
})

describe('parseFreshnessDays', () => {
    it('从 §4.4 文案解析天数', () => {
        expect(parseFreshnessDays('最近一次实质修改超过 **180 天**时输出 warning')).toBe(180)
    })

    it('缺少阈值抛错', () => {
        expect(() => parseFreshnessDays('无阈值')).toThrow('未找到 freshness 阈值')
    })
})

describe('parseDensityBand', () => {
    it('解析上限、列表与空值', () => {
        expect(parseDensityBand('220')).toEqual({ max: 220 })
        expect(parseDensityBand('1,200')).toEqual({ max: 1200 })
        expect(parseDensityBand('80-200')).toEqual({ max: 200 })
        expect(parseDensityBand('—')).toBeNull()
        expect(parseDensityBand('')).toBeNull()
        expect(parseDensityBand(null)).toBeNull()
    })
})

describe('parseBudgetTables 列顺序', () => {
    it('按表头名取值，列顺序调整后仍正确', () => {
        const shuffled = `### 4.2 字符与密度预算

| 说明 | 密度上限（字符/非空行） | 阻断字符 | 健康字符 | 主约束 | 文档 |
|:--|:--:|:--:|:--:|:--:|:--|
| 规范 | 220 | 30,000 | 24,000 | 字符 | \`docs/standards/*.md\` |

**规则条数预算**：

| 文件 | 章节 | 健康条数 | 阻断条数 | 单条最大字符 |
|:--|:--|:--:|:--:|:--:|
| \`docs/standards/development.md\` | 工程实践规则 | 24 | 32 | 260 |
`
        const { charBudgets } = parseBudgetTables(shuffled)
        expect(charBudgets[0]).toMatchObject({
            pattern: 'docs/standards/*.md',
            primary: '字符',
            healthy: 24000,
            block: 30000,
            density: { max: 220 },
        })
    })

    it('主约束取值非法时抛错', () => {
        const invalid = `### 4.2 字符与密度预算

| 文档 | 主约束 | 健康字符 | 阻断字符 | 密度上限（字符/非空行） | 说明 |
|:--|:--:|:--:|:--:|:--:|:--|
| \`docs/standards/*.md\` | 体积 | 24,000 | 30,000 | 220 | 规范 |

**规则条数预算**：

| 文件 | 章节 | 健康条数 | 阻断条数 | 单条最大字符 |
|:--|:--|:--:|:--:|:--:|
| \`docs/standards/development.md\` | 工程实践规则 | 24 | 32 | 260 |
`
        expect(() => parseBudgetTables(invalid)).toThrow('主约束')
    })
})

describe('parseBudgetTables 向后兼容', () => {
    it('缺主约束/密度列时按默认值兜底', () => {
        const legacy = `### 4.2 字符与密度预算

| 文档 | 健康字符 | 阻断字符 | 说明 |
|:--|:--:|:--:|:--|
| \`docs/standards/*.md\` | 24,000 | 30,000 | 规范 |

**规则条数预算**：

| 文件 | 章节 | 健康条数 | 阻断条数 | 单条最大字符 |
|:--|:--|:--:|:--:|:--:|
| \`docs/standards/development.md\` | 工程实践规则 | 24 | 32 | 260 |
`
        const { charBudgets } = parseBudgetTables(legacy)
        expect(charBudgets[0]).toMatchObject({ primary: '两者', density: null })
    })
})

describe('checkCharBudgets', () => {
    it('区分 healthy / warning / block / missing', () => {
        const root = makeRepo({ 'docs/standards/a.md': 'x'.repeat(120) })
        const budgets = [
            { pattern: 'docs/standards/*.md', healthy: 200, block: 300 },
            { pattern: 'docs/standards/*.md', healthy: 100, block: 300 },
            { pattern: 'docs/standards/*.md', healthy: 50, block: 100 },
            { pattern: 'docs/plan/missing.md', healthy: 10, block: 20 },
        ]
        const results = checkCharBudgets(root, budgets, ['docs/standards/a.md'])
        expect(results.map((r) => r.verdict)).toEqual(['healthy', 'warning', 'block', 'missing-row-target'])
    })

    it('密度等于上限不告警（严格大于）', () => {
        const root = makeRepo({ 'docs/standards/a.md': 'x'.repeat(200) })
        const [result] = checkCharBudgets(
            root,
            [{ pattern: 'docs/standards/*.md', healthy: 1000, block: 2000, primary: '字符', density: { max: 200 } }],
            ['docs/standards/a.md'],
        )
        expect(result).toMatchObject({ nonEmptyLines: 1, ratio: 200, densityVerdict: null })
    })

    it('密度超上限只出 high，不影响 block 判定', () => {
        // 1 个非空行 + 300 字符 → 密度 300；字符本身低于阻断线
        const root = makeRepo({ 'docs/standards/a.md': 'x'.repeat(300) })
        const [dense] = checkCharBudgets(
            root,
            [{ pattern: 'docs/standards/*.md', healthy: 1000, block: 2000, primary: '字符', density: { max: 200 } }],
            ['docs/standards/a.md'],
        )
        expect(dense).toMatchObject({ verdict: 'healthy', nonEmptyLines: 1, ratio: 300, densityVerdict: 'high' })
        const [normal] = checkCharBudgets(
            root,
            [{ pattern: 'docs/standards/*.md', healthy: 1000, block: 2000, primary: '字符', density: { max: 400 } }],
            ['docs/standards/a.md'],
        )
        expect(normal.densityVerdict).toBeNull()
    })
})

describe('hasBlockingFindings', () => {
    const base = {
        charResults: [],
        sectionResults: [],
        archiveResult: { errors: [] },
        governanceErrors: [],
        freshness: [],
    }
    it('无阻断项返回 false', () => {
        expect(hasBlockingFindings(base)).toBe(false)
    })
    it('字符超阻断 / 归档错误均返回 true', () => {
        expect(hasBlockingFindings({ ...base, charResults: [{ verdict: 'block' }] })).toBe(true)
        expect(hasBlockingFindings({ ...base, archiveResult: { errors: ['x'] } })).toBe(true)
        expect(hasBlockingFindings({ ...base, governanceErrors: ['x'] })).toBe(true)
    })
})

describe('countChars', () => {
    it('按 UTF-16 长度计量', () => {
        expect(countChars('abc中文')).toBe(5)
    })
})

describe('extractSection + measureRuleTable', () => {
    const markdown = `## 5. TypeScript

### 5.1 工程实践规则

| ID | 规则 | 触发改动 | 执行 |
|:--|:--|:--|:--|
| 5.1.1 | 规则甲 | 触发甲 | L2 |
| 5.1.2 | 规则乙 | 触发乙 | L1 |

## 6. 下一节
`
    it('定位章节并计量规则表', () => {
        const section = extractSection(markdown, '5.1 工程实践规则')
        expect(section).not.toBeNull()
        const measured = measureRuleTable(section.content)
        expect(measured.count).toBe(2)
        expect(measured.maxEntryChars).toBe(3)
    })

    it('章节缺失返回 null', () => {
        expect(extractSection(markdown, '不存在')).toBeNull()
    })
})

describe('checkSectionBudgets', () => {
    it('超健康线判 warning，超阻断线判 block', () => {
        const root = makeRepo({
            'docs/standards/development.md': `### 5.1 工程实践规则

| ID | 规则 |
|:--|:--|
| 5.1.1 | 甲 |
| 5.1.2 | 乙 |
| 5.1.3 | 丙 |
`,
        })
        const warning = checkSectionBudgets(root, [{
            file: 'docs/standards/development.md',
            section: '工程实践规则',
            healthy: 2,
            block: 4,
            maxEntryChars: 10,
        }])
        expect(warning[0].verdict).toBe('warning')
        expect(warning[0].count).toBe(3)

        const block = checkSectionBudgets(root, [{
            file: 'docs/standards/development.md',
            section: '工程实践规则',
            healthy: 1,
            block: 2,
            maxEntryChars: 10,
        }])
        expect(block[0].verdict).toBe('block')
    })

    it('文件或章节缺失判 error', () => {
        const root = makeRepo({ 'docs/standards/development.md': '# 空\n' })
        const results = checkSectionBudgets(root, [{
            file: 'docs/standards/development.md',
            section: '工程实践规则',
            healthy: 1,
            block: 2,
            maxEntryChars: 10,
        }])
        expect(results[0].verdict).toBe('missing-section')
    })
})

describe('extractPhaseNumber', () => {
    it.each([
        ['todo-archive-phases-m48.md', 48],
        ['todo-archive-phases-m0-m1.md', 1],
        ['todo-archive-phases-m2-m55.md', 5.5],
        ['todo-archive-phases-m6-m7-t711.md', 7.5],
        ['todo-archive-phases-m10-c53-c59c61.md', 10],
        ['todo-archive-phases-m39-m40.md', 40],
    ])('%s → M%s', (file, expected) => {
        expect(extractPhaseNumber(file)).toBe(expected)
    })

    it('无阶段号返回 null', () => {
        expect(extractPhaseNumber('readme.md')).toBeNull()
    })
})

describe('parseArchiveIndex', () => {
    it('解析索引行与链接', () => {
        const markdown = `## 阶段索引

| 阶段 | 主题 | 归档文件 | 归档日期 |
|:--|:--|:--|:--|
| M48 | 对外 PR 交付闭环 | [M48](archive/todo-archive-phases-m48.md) | 2026-10-25 |
| M47 | 交付判定可信 | [M47](archive/todo-archive-phases-m47.md#m47) | 2026-10-24 |
`
        const { rows, errors } = parseArchiveIndex(markdown)
        expect(errors).toHaveLength(0)
        expect(rows).toHaveLength(2)
        expect(rows[0]).toMatchObject({ phase: 'M48', file: 'archive/todo-archive-phases-m48.md' })
    })

    it('缺少索引章节报错', () => {
        const { errors } = parseArchiveIndex('# 空')
        expect(errors).toContain('未找到「阶段索引」章节')
    })
})

describe('validateArchiveIndex', () => {
    const files = {
        'docs/plan/archive/todo-archive-phases-m48.md': '## M48: 甲\n',
        'docs/plan/archive/todo-archive-phases-m47.md': '## M47: 乙\n',
    }
    const reader = (path) => files[path] ?? ''

    it('正确索引通过', () => {
        const markdown = `## 阶段索引

| 阶段 | 主题 | 归档文件 | 归档日期 |
|:--|:--|:--|:--|
| M48 | 甲 | [M48](archive/todo-archive-phases-m48.md) | 2026-10-25 |
| M47 | 乙 | [M47](archive/todo-archive-phases-m47.md) | 2026-10-24 |
`
        const result = validateArchiveIndex(markdown, ['todo-archive-phases-m48.md', 'todo-archive-phases-m47.md'], reader)
        expect(result.errors).toEqual([])
    })

    it('顺序错误、重复、缺失、正文标题均报错', () => {
        const markdown = `## 阶段索引

| 阶段 | 主题 | 归档文件 | 归档日期 |
|:--|:--|:--|:--|
| M47 | 乙 | [M47](archive/todo-archive-phases-m47.md) | 2026-10-24 |
| M48 | 甲 | [M48](archive/todo-archive-phases-m48.md) | 2026-10-25 |
| M48 | 甲 | [M48](archive/todo-archive-phases-m48.md) | 2026-10-25 |

## M46: 旧正文

- **2026-10-25 M48 归档**：批次流水账
`
        const result = validateArchiveIndex(markdown, ['todo-archive-phases-m48.md', 'todo-archive-phases-m47.md', 'todo-archive-phases-m46.md'], reader)
        expect(result.errors).toEqual(expect.arrayContaining([
            expect.stringContaining('索引顺序错误'),
            expect.stringContaining('归档分片重复索引'),
            expect.stringContaining('归档分片未登记到索引：todo-archive-phases-m46.md'),
            expect.stringContaining('出现阶段正文标题'),
            expect.stringContaining('批次流水账'),
        ]))
    })
})

describe('validateArchiveIndex 无标题分片', () => {
    it('分片存在但无阶段标题时报错', () => {
        const markdown = `## 阶段索引

| 阶段 | 主题 | 归档文件 | 归档日期 |
|:--|:--|:--|:--|
| M48 | 甲 | [M48](archive/todo-archive-phases-m48.md) | 2026-10-25 |
`
        const result = validateArchiveIndex(markdown, ['todo-archive-phases-m48.md'], () => '# 空分片\n')
        expect(result.errors).toContain('归档分片缺少阶段正文标题：todo-archive-phases-m48.md')
    })
})

describe('归档分片命名式', () => {
    it('不符合命名式且不在遗留白名单时报错', () => {
        const markdown = `## 阶段索引

| 阶段 | 主题 | 归档文件 | 归档日期 |
|:--|:--|:--|:--|
| M48 | 甲 | [M48](archive/todo-archive-phases-m48-extra.md) | 2026-10-25 |
`
        const result = validateArchiveIndex(markdown, ['todo-archive-phases-m48-extra.md'], () => '## M48: 甲\n')
        expect(result.errors.some((error) => error.includes('不符合命名式'))).toBe(true)
    })

    it('遗留白名单名（含任务号段）不报命名错', () => {
        const markdown = `## 阶段索引

| 阶段 | 主题 | 归档文件 | 归档日期 |
|:--|:--|:--|:--|
| M7 | 甲 | [M7](archive/todo-archive-phases-m6-m7-t711.md) | 2026-10-25 |
`
        const result = validateArchiveIndex(markdown, ['todo-archive-phases-m6-m7-t711.md'], () => '## M7: 甲\n')
        expect(result.errors).toEqual([])
    })
})

describe('validatePhaseProgressTable', () => {
    it('行集合与正文条目一致时通过', () => {
        const markdown = `## 当前阶段

### 进度总览

| 大条目 | 小条目 | 状态 | 提交 | 审计 | 容量 |
|:--|:--|:--|:--|:--|:--|
| M64.1 甲 | — | ✅ | — | — | 1 commit |
| M64.2 乙 | — | 🚧 | — | — | 1 commit |

### M64.1 甲
### M64.2 乙
`
        const result = validatePhaseProgressTable(markdown)
        expect(result.errors).toEqual([])
        expect(result.rowCount).toBe(2)
    })

    it('缺表 / 行数不一致 / 孤儿行时报错', () => {
        expect(validatePhaseProgressTable('## 当前阶段\n\n### M64.1 甲\n').errors).toContain('当前阶段缺少 6 列进度表（大条目 / 小条目 / 状态 / 提交 / 审计 / 容量）')
        const markdown = `## 当前阶段

### 进度总览

| 大条目 | 小条目 | 状态 | 提交 | 审计 | 容量 |
|:--|:--|:--|:--|:--|:--|
| M64.1 甲 | — | ✅ | — | — | 1 commit |
| M64.9 幽灵 | — | ✅ | — | — | 1 commit |

### M64.1 甲
### M64.2 乙
`
        const result = validatePhaseProgressTable(markdown)
        expect(result.errors).toEqual(expect.arrayContaining([
            '进度表缺少条目行：M64.2',
            '进度表存在无正文的条目行：M64.9',
        ]))
    })

    it('无活跃阶段时 no-op', () => {
        const result = validatePhaseProgressTable('## 当前阶段\n\n无活跃阶段\n')
        expect(result.errors).toEqual([])
        expect(result.noop).toBe(true)
    })

    it('小写编号 / 重复行 / 无编号行 / 表格不在当前阶段均报错', () => {
        expect(validatePhaseProgressTable('## 当前阶段\n\n### m64.1 甲\n').errors).toContain('条目编号必须大写（`### M<x>.<y>`）')
        const duplicate = `## 当前阶段

### 进度总览

| 大条目 | 小条目 | 状态 | 提交 | 审计 | 容量 |
|:--|:--|:--|:--|:--|:--|
| M64.1 甲 | — | ✅ | — | — | 1 |
| M64.1 甲 | — | ✅ | — | — | 1 |

### M64.1 甲
`
        expect(validatePhaseProgressTable(duplicate).errors).toEqual(expect.arrayContaining([
            expect.stringContaining('进度表存在重复条目行'),
        ]))
        const noId = `## 当前阶段

### 进度总览

| 大条目 | 小条目 | 状态 | 提交 | 审计 | 容量 |
|:--|:--|:--|:--|:--|:--|
| 合计 | — | ✅ | — | — | 1 |

### M64.1 甲
`
        expect(validatePhaseProgressTable(noId).errors.some((error) => error.includes('缺少合法条目编号'))).toBe(true)
        const wrongSection = `## 已完成

### 进度总览

| 大条目 | 小条目 | 状态 | 提交 | 审计 | 容量 |
|:--|:--|:--|:--|:--|:--|
| M64.1 甲 | — | ✅ | — | — | 1 |

## 当前阶段
### M64.1 甲
`
        expect(validatePhaseProgressTable(wrongSection).errors).toContain('当前阶段缺少 6 列进度表（大条目 / 小条目 / 状态 / 提交 / 审计 / 容量）')
    })

    it('字母后缀子阶段与小条目（####）不破坏行集合', () => {
        const markdown = `## 当前阶段

### 进度总览

| 大条目 | 小条目 | 状态 | 提交 | 审计 | 容量 |
|:--|:--|:--|:--|:--|:--|
| M25.2a 甲 | — | ✅ | — | — | 1 |

### M25.2a 甲
#### M25.2a.1 子项
`
        expect(validatePhaseProgressTable(markdown).errors).toEqual([])
    })

    it('小条目用 ### 或大写后缀报错；缺失当前阶段段报错', () => {
        expect(validatePhaseProgressTable('## 当前阶段\n\n### M64.1.1 子项\n').errors).toContain('小条目必须使用 `#### M<x>.<y>.<z>` 标题（`###` 仅用于大条目）')
        expect(validatePhaseProgressTable('## 当前阶段\n\n### M25.2A 甲\n').errors).toContain('子阶段后缀必须小写（如 `M25.2a`）')
        expect(validatePhaseProgressTable('### M64.1 甲\n').errors).toContain('未找到「## 当前阶段」章节（进度表必须位于该段）')
    })

    it('骨架化 todo（无当前阶段段且无条目）no-op；段改名 + 小写条目仍报错', () => {
        expect(validatePhaseProgressTable('# todo\n\n## 文档位置速查\n\n| a | b |\n')).toMatchObject({ errors: [], noop: true })
        expect(validatePhaseProgressTable('## 本阶段\n\n### m65.1 甲\n').errors).toContain('未找到「## 当前阶段」章节（进度表必须位于该段）')
    })

    it('归档命名遗留白名单锁定为 3 项', () => {
        expect(ARCHIVE_FILENAME_LEGACY.size).toBe(3)
    })
})

describe('hasBatchNarrative', () => {
    it('识别 bullet / 表格行 / 日期段落三种形态', () => {
        expect(hasBatchNarrative('- **2026-10-25 M48 归档**：流水账')).toBe(true)
        expect(hasBatchNarrative('| 2026-10-25 | M48 归档 |')).toBe(true)
        expect(hasBatchNarrative('2026-10-25 归档批次记录')).toBe(true)
        expect(hasBatchNarrative('## 阶段索引\n\n| M48 | 主题 |')).toBe(false)
    })
})

describe('validateArchiveGovernance', () => {
    it('拒绝索引内的阶段正文并检查日志指针', () => {
        expect(validateArchiveGovernance('## M48: 正文\n')).toEqual(expect.arrayContaining([
            expect.stringContaining('出现阶段正文标题'),
            expect.stringContaining('未指向 archive-log.md'),
        ]))
        expect(validateArchiveGovernance('## 4. 基线\n\n- **2026-10-25 M48 归档**：流水账\n\narchive-log.md\n')).toEqual(expect.arrayContaining([
            expect.stringContaining('批次流水账'),
        ]))
        expect(validateArchiveGovernance('批次日志见 archive-log.md\n')).toEqual([])
    })
})

const BACKLOG_CANDIDATE_FIXTURE = `# Backlog

### 候选评估中（待评估）

- **甲候选（重要 5 / 紧急 5 / 建议：立即）** —— 生产故障。
- **乙候选（重要 4 / 紧急 2 / 建议：计划——受外部账号阻塞）** —— 等账号。
- **丙候选（重要 2 / 紧急 5 / 建议：补位）** —— 有时间窗。
- **丁候选（历史边界；重要 2 / 紧急 1 / 建议：暂缓）** —— 观察。

### 待上收候选

- **无标签也不该报错**
`

describe('validateBacklogCandidates', () => {
    it('合规候选全部通过并给出计数', () => {
        const result = validateBacklogCandidates(BACKLOG_CANDIDATE_FIXTURE)
        expect(result.errors).toEqual([])
        expect(result).toMatchObject({ candidateCount: 4, labeledCount: 4, nonCompliantCount: 0 })
    })

    it('缺标签的候选按行号报错', () => {
        const markdown = '### 候选评估中\n\n- **无标签候选** —— 说明\n'
        const result = validateBacklogCandidates(markdown)
        expect(result.errors).toEqual([
            'docs/plan/backlog.md:3: 候选缺少双轴评分标签（重要 N / 紧急 N / 建议：象限）',
        ])
        expect(result).toMatchObject({ candidateCount: 1, labeledCount: 0, nonCompliantCount: 1 })
    })

    it('轴值越界单独报错（不误报为缺标签）', () => {
        const result = validateBacklogCandidates('### 候选评估中\n\n- **甲（重要 7 / 紧急 5 / 建议：立即）**\n')
        expect(result.errors).toEqual([
            'docs/plan/backlog.md:3: 候选轴值越界（重要 7 / 紧急 5，两轴允许 1-5 整数）',
        ])
        expect(result).toMatchObject({ labeledCount: 1, nonCompliantCount: 1 })
    })

    it('标签形态不符（半角冒号）给出形态提示', () => {
        const result = validateBacklogCandidates('### 候选评估中\n\n- **甲（重要 5 / 紧急 5 / 建议: 立即）**\n')
        expect(result.errors[0]).toContain('标签形态不符')
        expect(result.errors[0]).toContain('——')
    })

    it('非法象限取值报错', () => {
        const result = validateBacklogCandidates('### 候选评估中\n\n- **甲（重要 5 / 紧急 5 / 建议：立刻）**\n')
        expect(result.errors[0]).toContain('非法')
        expect(result.errors[0]).toContain('立刻')
    })

    it('象限与两轴不自洽报错', () => {
        const result = validateBacklogCandidates('### 候选评估中\n\n- **甲（重要 5 / 紧急 5 / 建议：暂缓）**\n')
        expect(result.errors).toEqual([
            'docs/plan/backlog.md:3: 候选象限与两轴不自洽（重要 5 / 紧急 5 应为「立即」，实为「暂缓」）',
        ])
    })

    it('只检查候选评估段，段外候选行不受约束；缺段报错', () => {
        expect(validateBacklogCandidates(BACKLOG_CANDIDATE_FIXTURE).errors).toEqual([])
        expect(validateBacklogCandidates('# Backlog\n\n### 其它段\n\n- **无标签**\n').errors[0]).toContain('未找到候选段')
    })

    it('段内未知三级子标题 fail-closed，已知兄弟段正常结束', () => {
        const drifted = '### 候选评估中\n\n### 子分组\n\n- **无标签**\n'
        expect(validateBacklogCandidates(drifted).errors[0]).toContain('未知三级标题')
        const known = '### 候选评估中\n\n- **甲（重要 5 / 紧急 5 / 建议：立即）**\n\n### 待上收候选\n\n- **无标签**\n'
        expect(validateBacklogCandidates(known).errors).toEqual([])
    })

    it('概览声明的「本区 N 项」与实际候选行数不一致时报错', () => {
        const markdown = '### 候选评估中\n\n> 本区 **9 项**\n\n- **甲（重要 5 / 紧急 5 / 建议：立即）**\n'
        expect(validateBacklogCandidates(markdown).errors[0]).toContain('概览声明「本区 9 项」与实际候选行数（1）不一致')
    })

    it('象限推导与规范 §2.5 一致', () => {
        expect(expectedQuadrant(5, 5)).toBe('立即')
        expect(expectedQuadrant(4, 3)).toBe('计划')
        expect(expectedQuadrant(3, 4)).toBe('补位')
        expect(expectedQuadrant(3, 3)).toBe('暂缓')
    })
})

describe('候选池标签的阻断链路', () => {
    const base = {
        charResults: [],
        sectionResults: [],
        archiveResult: { errors: [], rowCount: 0 },
        governanceErrors: [],
        freshness: [],
    }

    it('candidateResult.errors 非空即阻断，空则放行', () => {
        expect(hasBlockingFindings({ ...base, candidateResult: { errors: ['x'], candidateCount: 1, labeledCount: 0, nonCompliantCount: 1 } })).toBe(true)
        expect(hasBlockingFindings({ ...base, candidateResult: { errors: [], candidateCount: 1, labeledCount: 1, nonCompliantCount: 0 } })).toBe(false)
        // 兼容旧调用方：无 candidateResult 字段时不阻断
        expect(hasBlockingFindings(base)).toBe(false)
    })

    it('formatReport 输出候选错误与计数行', () => {
        const text = formatReport({
            ...base,
            candidateResult: { errors: ['docs/plan/backlog.md:3: 候选缺少双轴评分标签'], candidateCount: 9, labeledCount: 8, nonCompliantCount: 1 },
        })
        expect(text).toContain('[check-doc-governance] error: docs/plan/backlog.md:3')
        expect(text).toContain('候选池双轴标签 8/9 条（其中 1 条不合规）')
    })
})
