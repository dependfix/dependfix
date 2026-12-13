import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import {
    PATHS,
    checkContractFreeze,
    diffKeys,
    diffTableColumns,
    extractActionInputs,
    extractCliArgs,
    extractConfigProps,
    extractEntityColumns,
    extractEnvVars,
    extractFencedList,
    extractQuickStartFlags,
    extractReportFields,
    extractRuntimeModes,
    hasTableHeading,
    parseTableColumnLines,
    resolveCliTableSources,
    toSnakeCase,
} from './check-contract-freeze.mjs'

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '../..')
const SCRIPT = join(repoRoot, 'scripts/docs/check-contract-freeze.mjs')

// 子进程用例会跑完整抽取链（读若干源文件 + 解析）；CI 并发 + coverage 插桩下实测超过
// vitest 默认 5s 上限（run 41212333855 因此判红），单独放宽避免把慢环境误判成门禁失败。
const SPAWN_TEST_TIMEOUT = 60_000

const tempDirs = []

afterEach(() => {
    while (tempDirs.length > 0) {
        rmSync(tempDirs.pop(), { recursive: true, force: true })
    }
})

function makeTempRoot() {
    const root = mkdtempSync(join(tmpdir(), 'contract-freeze-'))
    tempDirs.push(root)
    return root
}

/** 把真实仓库的契约事实源复制到临时根，供「清单 → 差异 → 退出码」端到端标定。 */
function copyRealSources(...mutators) {
    const root = makeTempRoot()
    const entries = [
        PATHS.argsDef,
        PATHS.engineConfig,
        PATHS.reportTypes,
        PATHS.action,
        PATHS.entitiesDir,
        ...packageSrcDirs(),
        PATHS.cliTableZh,
        PATHS.cliTableFallbackZh,
        PATHS.quickStartEn,
        PATHS.contractDoc,
    ]
    for (const rel of entries) {
        const source = join(repoRoot, rel)
        if (!existsSync(source)) {
            continue
        }
        const target = join(root, rel)
        mkdirSync(dirname(target), { recursive: true })
        cpSync(source, target, { recursive: true })
    }
    for (const mutate of mutators) {
        mutate(root)
    }
    return root
}

/** 真实仓库里各 npm 包的 `src` 目录（相对路径）。 */
function packageSrcDirs() {
    return readdirSync(join(repoRoot, PATHS.packagesSrc))
        .filter((entry) => existsSync(join(repoRoot, PATHS.packagesSrc, entry, 'src')))
        .map((entry) => join(PATHS.packagesSrc, entry, 'src'))
}

/** 改写临时根里的某个文本文件（相对路径）。 */
function editFile(rel, transform) {
    return (root) => {
        const target = join(root, rel)
        writeFileSync(target, transform(readFileSync(target, 'utf8')))
    }
}

describe('toSnakeCase', () => {
    it('与平台 SnakeCaseNamingStrategy 同口径（大小写边界插下划线）', () => {
        expect(toSnakeCase('organizationId')).toBe('organization_id')
        expect(toSnakeCase('ghsaId')).toBe('ghsa_id')
        expect(toSnakeCase('cveIds')).toBe('cve_ids')
        expect(toSnakeCase('prNumber')).toBe('pr_number')
        expect(toSnakeCase('lastUsedAt')).toBe('last_used_at')
    })

    it('大写连写不拆（与平台策略一致，避免契约按另一套换算）', () => {
        expect(toSnakeCase('URLPath')).toBe('urlpath')
    })

    it('连字符 / 空白 / 点归一为下划线', () => {
        expect(toSnakeCase('a-b c.d')).toBe('a_b_c_d')
    })
})

describe('extractFencedList', () => {
    const doc = [
        '### 甲',
        '',
        '```text',
        'a',
        'b',
        '```',
        '',
        '### 乙',
        '',
        '```text',
        '',
        '```',
        '',
        '### 丙',
        '',
        '无清单',
    ].join('\n')

    it('取标题后的第一个 fenced 清单（按行）', () => {
        expect(extractFencedList(doc, '甲')).toEqual(['a', 'b'])
    })

    it('空清单 / 无清单均 fail-closed 返回 null', () => {
        expect(extractFencedList(doc, '乙')).toBeNull()
        expect(extractFencedList(doc, '丙')).toBeNull()
    })

    it('标题不存在返回 null（标题改名即门禁失效，不能静默通过）', () => {
        expect(extractFencedList(doc, '丁')).toBeNull()
    })

    it('代码块内的同名标题不算标题', () => {
        const content = ['```md', '### 甲', '```', '### 甲', '', '```text', 'x', '```'].join('\n')
        expect(extractFencedList(content, '甲')).toEqual(['x'])
    })

    it('标题后先出现别的标题才出现代码块时视为缺失', () => {
        const content = ['### 甲', '', '### 乙', '', '```text', 'x', '```'].join('\n')
        expect(extractFencedList(content, '甲')).toBeNull()
    })
})

describe('parseTableColumnLines', () => {
    it('解析 `表: 列, 列` 行', () => {
        const tables = parseTableColumnLines(['repository: id, owner', 'user: id,email'])
        expect([...tables.keys()]).toEqual(['repository', 'user'])
        expect(tables.get('user')).toEqual(['id', 'email'])
    })

    it('缺冒号的行直接跳过（格式错误由差异比对暴露）', () => {
        expect(parseTableColumnLines(['nonsense']).size).toBe(0)
    })
})

describe('diffKeys / diffTableColumns', () => {
    it('两个方向的差异都报告，且排序稳定', () => {
        expect(diffKeys(['a', 'b', 'c'], ['b', 'c', 'd'])).toEqual({ missing: ['a'], extra: ['d'] })
        expect(diffKeys(['a'], ['a'])).toEqual({ missing: [], extra: [] })
    })

    it('表级增删与列级增删分别报告', () => {
        const expected = new Map([['a', ['id', 'x']], ['b', ['id']]])
        const declared = new Map([['a', ['id', 'y']], ['c', ['id']]])
        expect(diffTableColumns(expected, declared)).toEqual([
            '缺少表: b',
            '清单多出未存在的表: c',
            'a: 缺少列 x',
            'a: 清单多出列 y',
        ])
    })
})

describe('事实源抽取（真实仓库）', () => {
    it('CLI 参数取自 argsDef（含位置参数 mode 与 AI 参数）', () => {
        const keys = extractCliArgs(repoRoot)
        expect(keys).toContain('mode')
        expect(keys).toContain('ai-api-key')
        expect(keys.length).toBeGreaterThanOrEqual(40)
    })

    it('运行模式取自 RUNTIME_MODES', () => {
        expect(extractRuntimeModes(repoRoot)).toEqual(['report-only', 'fix', 'fix-and-pr', 'cleanup-branches'])
    })

    it('Action inputs 取自 action.yml#inputs', () => {
        const keys = extractActionInputs(repoRoot)
        expect(keys).toContain('dependabot-alerts-token')
        expect(keys).toContain('on-baseline-red')
    })

    it('RuntimeConfig 属性按接口成员抽取', () => {
        const keys = extractConfigProps(repoRoot)
        expect(keys).toContain('severityThreshold')
        expect(keys).toContain('deadlineAt')
    })

    it('env 键只认代码字面量（注释示例名与常量名不进契约）', () => {
        const keys = extractEnvVars(repoRoot)
        expect(keys).toContain('DEPENDFIX_AI_API_KEY')
        // 经 `${ENV_PREFIX}NAME` 拼接的键必须由 readEnv 实参补回来
        expect(keys).toContain('DEPENDFIX_MODE')
        // MCP 包读取的变量也在冻结面内
        expect(keys).toContain('DEPENDFIX_MCP_REPORT_DIR')
        // 只出现在 JSDoc「刻意不提供」说明里的名字不是环境变量
        expect(keys).not.toContain('DEPENDFIX_ALLOW_MAJOR_UPGRADE')
        // 仓库内同前缀的常量不是环境变量
        expect(keys).not.toContain('DEPENDFIX_BRANCH_PREFIX')
        expect(keys).not.toContain('DEPENDFIX_CONFIG_PATH')
    })

    it('报告字段按接口成员抽取', () => {
        expect(extractReportFields(repoRoot, 'RunResult')).toContain('prCheckWatch')
        expect(extractReportFields(repoRoot, 'RepositoryResult')).toContain('verificationSkipped')
    })

    it('实体表列含继承列与外键列，且不含关联属性本身', () => {
        const tables = extractEntityColumns(repoRoot)
        expect(tables.size).toBeGreaterThanOrEqual(15)
        const repository = tables.get('repository')
        for (const column of ['id', 'created_at', 'updated_at', 'organization_id', 'default_branch']) {
            expect(repository).toContain(column)
        }
        // `organization` 是关联属性，不是列
        expect(repository).not.toContain('organization')
        // 关联列与同名外键属性列不重复登记
        expect(repository.filter((column) => column === 'organization_id')).toHaveLength(1)
    })

    it('CLI 参数表键位与 argsDef 同集合（新任务页优先、迁移前回退 quick-start）', () => {
        const args = extractCliArgs(repoRoot)
        const sources = resolveCliTableSources(repoRoot)
        expect(sources.length).toBeGreaterThan(0)
        for (const source of sources) {
            const zh = extractQuickStartFlags(source.content, source.heading)
            expect({ path: source.path, ...diffKeys(args, zh) }).toEqual({ path: source.path, missing: [], extra: [] })
        }
    })
})

/** 取某 H2 小节正文（含标题，到下一个 H2 为止）；缺失返回 undefined。 */
function extractSection(content, heading) {
    const lines = content.split('\n')
    const start = lines.findIndex((line) => line.trim() === `## ${heading}`)
    if (start < 0) {
        return undefined
    }
    const next = lines.findIndex((line, idx) => idx > start && /^## /.test(line))
    return lines.slice(start, next < 0 ? lines.length : next).join('\n')
}

describe('CLI 参数表双路径（迁移前旧表 / 迁移后新表）', () => {
    const sectionOf = (root) => extractSection(readFileSync(join(root, PATHS.cliTableFallbackZh), 'utf8'), PATHS.cliTableHeadingZh)

    it('旧态：只有 quick-start 表时通过，且来源标记为 fallback', () => {
        const root = copyRealSources((target) => rmSync(join(target, PATHS.cliTableZh), { force: true }))
        const result = checkContractFreeze(root)
        const zh = result.quickStart.filter((entry) => entry.id.startsWith('cli-table-zh'))
        expect(zh.map((entry) => entry.id)).toEqual(['cli-table-zh-fallback'])
        expect({ missing: zh[0].missing, extra: zh[0].extra, error: zh[0].error }).toEqual({ missing: [], extra: [], error: undefined })
    }, SPAWN_TEST_TIMEOUT)

    it('新态：只有新任务页表时通过（quick-start 已无该小节）', () => {
        const root = copyRealSources((target) => {
            const section = extractSection(readFileSync(join(target, PATHS.cliTableFallbackZh), 'utf8'), PATHS.cliTableHeadingZh)
            writeFileSync(join(target, PATHS.cliTableZh), `# CLI\n\n${section}\n`)
            editFile(PATHS.cliTableFallbackZh, (doc) => doc.replace(section, ''))(target)
        })
        const result = checkContractFreeze(root)
        const zh = result.quickStart.filter((entry) => entry.id.startsWith('cli-table-zh'))
        expect(zh.map((entry) => entry.id)).toEqual(['cli-table-zh'])
        expect({ missing: zh[0].missing, extra: zh[0].extra, error: zh[0].error }).toEqual({ missing: [], extra: [], error: undefined })
    }, SPAWN_TEST_TIMEOUT)

    it('双态：两张表同时存在时逐张比对且均通过', () => {
        const root = copyRealSources((target) => {
            const section = extractSection(readFileSync(join(target, PATHS.cliTableFallbackZh), 'utf8'), PATHS.cliTableHeadingZh)
            writeFileSync(join(target, PATHS.cliTableZh), `# CLI\n\n${section}\n`)
        })
        const result = checkContractFreeze(root)
        const zh = result.quickStart.filter((entry) => entry.id.startsWith('cli-table-zh'))
        expect(zh.map((entry) => entry.id)).toEqual(['cli-table-zh', 'cli-table-zh-fallback'])
        for (const entry of zh) {
            expect({ id: entry.id, missing: entry.missing, extra: entry.extra, error: entry.error })
                .toEqual({ id: entry.id, missing: [], extra: [], error: undefined })
        }
    }, SPAWN_TEST_TIMEOUT)

    it('缺态：两张表都不存在时失败（双路径都缺不得静默通过）', () => {
        const root = copyRealSources((target) => {
            rmSync(join(target, PATHS.cliTableZh), { force: true })
            const section = extractSection(readFileSync(join(target, PATHS.cliTableFallbackZh), 'utf8'), PATHS.cliTableHeadingZh)
            editFile(PATHS.cliTableFallbackZh, (doc) => doc.replace(section, ''))(target)
        })
        const result = checkContractFreeze(root)
        const failed = result.quickStart.filter((entry) => entry.error)
        expect(failed).toHaveLength(1)
        expect(failed[0].error).toContain('双路径均未找到')

        const run = spawnSync(process.execPath, [SCRIPT, `--root=${root}`], { encoding: 'utf8' })
        expect(run.status).toBe(1)
        expect(run.stderr).toContain('双路径均未找到')
    }, SPAWN_TEST_TIMEOUT)

    it('标题在但表格为空 → fail-closed（区分标题缺失与空表）', () => {
        const root = copyRealSources((target) => {
            rmSync(join(target, PATHS.cliTableZh), { force: true })
            editFile(PATHS.cliTableFallbackZh, (doc) => doc.replace(/\n\| 参数 \| 别名[\s\S]*?(?=\n### )/, '\n'))(target)
        })
        expect(hasTableHeading(readFileSync(join(root, PATHS.cliTableFallbackZh), 'utf8'), PATHS.cliTableHeadingZh)).toBe(true)
        const result = checkContractFreeze(root)
        const failed = result.quickStart.filter((entry) => entry.error)
        expect(failed[0].error).toContain('表格为空')
    }, SPAWN_TEST_TIMEOUT)
})

describe('checkContractFreeze', () => {
    it('真实仓库清单与代码零差异（清单漂移即失败）', () => {
        const result = checkContractFreeze(repoRoot)
        for (const list of result.lists) {
            expect(list.error).toBeUndefined()
            expect({ id: list.id, missing: list.missing, extra: list.extra })
                .toEqual({ id: list.id, missing: [], extra: [] })
        }
        for (const entry of result.quickStart) {
            expect(entry.error).toBeUndefined()
            expect({ id: entry.id, missing: entry.missing, extra: entry.extra })
                .toEqual({ id: entry.id, missing: [], extra: [] })
        }
        expect(result.tables).toEqual([])
        expect(result.unsupported).toEqual([])
    }, SPAWN_TEST_TIMEOUT)

    it('清单缺键位 → 报告缺失（负例）', () => {
        const root = copyRealSources(editFile(PATHS.contractDoc, (doc) => doc.replace('ai-api-key\n', '')))
        const result = checkContractFreeze(root)
        const cli = result.lists.find((list) => list.id === 'cli-args')
        expect(cli.missing).toEqual(['ai-api-key'])
        expect(cli.extra).toEqual([])
    }, SPAWN_TEST_TIMEOUT)

    it('清单多出键位 → 报告多余（负例）', () => {
        const root = copyRealSources(editFile(PATHS.contractDoc, (doc) => doc.replace('```text\nmode\n', '```text\nphantom-flag\nmode\n')))
        const result = checkContractFreeze(root)
        const cli = result.lists.find((list) => list.id === 'cli-args')
        expect(cli.missing).toEqual([])
        expect(cli.extra).toEqual(['phantom-flag'])
    }, SPAWN_TEST_TIMEOUT)

    it('小节标题改名 → fail-closed（不是静默通过）', () => {
        const root = copyRealSources(editFile(PATHS.contractDoc, (doc) => doc.replace('### RunResult 字段', '### RunResult 字段（改名）')))
        const result = checkContractFreeze(root)
        const runResult = result.lists.find((list) => list.id === 'report-run-result')
        expect(runResult.error).toContain('未找到小节')
    }, SPAWN_TEST_TIMEOUT)

    it('CLI 子进程：差异存在时 exit 1 并给出明细', { timeout: SPAWN_TEST_TIMEOUT }, () => {
        const root = copyRealSources(editFile(PATHS.contractDoc, (doc) => doc.replace('ai-api-key\n', '')))
        const run = spawnSync(process.execPath, [SCRIPT, `--root=${root}`], { encoding: 'utf8' })
        expect(run.status).toBe(1)
        expect(run.stderr).toContain('清单缺少键位（代码已有）: ai-api-key')
    })

    it('CLI 子进程：quick-start 表格缺参数同样 exit 1（导出仅看 lists 的变异会被击杀）', { timeout: SPAWN_TEST_TIMEOUT }, () => {
        const root = copyRealSources(editFile(PATHS.cliTableFallbackZh, (doc) => doc.replace('| `--ai-trigger` |', '| `--ai-trigger-renamed` |')))
        const run = spawnSync(process.execPath, [SCRIPT, `--root=${root}`], { encoding: 'utf8' })
        expect(run.status).toBe(1)
        expect(run.stderr).toContain('表格缺少参数（argsDef 已有）: ai-trigger')
    })

    it('CLI 子进程：DB 清单缺列同样 exit 1', { timeout: SPAWN_TEST_TIMEOUT }, () => {
        const root = copyRealSources(editFile(PATHS.contractDoc, (doc) => doc.replace(
            'repository: id, created_at, updated_at, organization_id,',
            'repository: id, created_at, updated_at,',
        )))
        const run = spawnSync(process.execPath, [SCRIPT, `--root=${root}`], { encoding: 'utf8' })
        expect(run.status).toBe(1)
        expect(run.stderr).toContain('repository: 缺少列 organization_id')
    })

    it('CLI 子进程：出现抽取器未覆盖的写法同样 exit 1', { timeout: SPAWN_TEST_TIMEOUT }, () => {
        const root = copyRealSources((target) => {
            const file = join(target, PATHS.engineConfig)
            writeFileSync(file, `${readFileSync(file, 'utf8')}\nconst { DEPENDFIX_PROBE } = process.env\n`)
        })
        const result = checkContractFreeze(root)
        expect(result.unsupported.join('\n')).toContain('env 解构不可抽取')
        const run = spawnSync(process.execPath, [SCRIPT, `--root=${root}`], { encoding: 'utf8' })
        expect(run.status).toBe(1)
        expect(run.stderr).toContain('extractor-coverage')
    })

    it('抽取器未覆盖：@Column(() => 类型) 嵌入列 fail-closed 且行号精确', () => {
        const target = join(PATHS.entitiesDir, 'repository.ts')
        const root = copyRealSources(editFile(target, (src) => src.concat(
            '\nexport class Probe {\n    id!: string\n}\n\nexport class EmbeddedHolder {\n    @Column(() => Probe)\n    probe!: Probe\n}\n',
        )))
        const injected = readFileSync(join(root, target), 'utf8')
        const expectedLine = injected.split('\n').findIndex((line) => line.includes('@Column(() => Probe)')) + 1

        const result = checkContractFreeze(root)
        const hit = result.unsupported.find((problem) => problem.includes('@Column(() => 类型)'))
        expect(hit).toContain(`repository.ts:${expectedLine}: `)
    })

    it('抽取器未覆盖：env 解构与非常量 readEnv 实参均 fail-closed 且带行号', () => {
        const root = copyRealSources(editFile(PATHS.engineConfig, (src) => `${src}\nconst { DEPENDFIX_PROBE } = process.env\nconst probeName = 'DEPENDFIX_DYNAMIC'\nreadEnv(process.env, probeName)\n`))
        const result = checkContractFreeze(root)
        const injected = readFileSync(join(root, PATHS.engineConfig), 'utf8')
        const lineOfText = (needle) => injected.split('\n').findIndex((line) => line.includes(needle)) + 1

        const destructuring = result.unsupported.find((problem) => problem.includes('env 解构不可抽取'))
        const dynamicReadEnv = result.unsupported.find((problem) => problem.includes('readEnv 的第二参数不是字面量'))
        expect(destructuring).toContain(`:${lineOfText('const { DEPENDFIX_PROBE } = process.env')}: `)
        expect(dynamicReadEnv).toContain(`:${lineOfText('readEnv(process.env, probeName)')}: `)
    })

    it('CLI 子进程：真实仓库 exit 0 且输出逐类 OK', { timeout: SPAWN_TEST_TIMEOUT }, () => {
        const run = spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8' })
        expect(run.status).toBe(0)
        expect(run.stdout).toContain('[check-contract-freeze] OK: db-tables')
    })
})
