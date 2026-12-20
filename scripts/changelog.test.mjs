import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { cleanupUnreleasedSections, computeDependencyChanges, computeUnreleasedSection, compareSemverDesc, createPublishedProbe, findPrevTag, mergeUnreleased, renderBaselineSection, renderDependencySection, versionLt } from './changelog.mjs'

describe('模块导入副作用', () => {
    it('导入本模块不触发生成 / 写盘（CLI 入口由 isDirectExecution 守卫）', async () => {
        const log = vi.spyOn(console, 'log').mockImplementation(() => {})
        vi.resetModules()
        try {
            const mod = await import('./changelog.mjs')
            expect(typeof mod.main).toBe('function')
            // 生成流程若在导入期执行，会逐目标打印 generated / updated / unchanged
            expect(log).not.toHaveBeenCalled()
        } finally {
            log.mockRestore()
        }
    }, 60_000)
})

describe('createPublishedProbe', () => {
    it('非 npm 发布包（如 apps/platform）不采信 registry：返回 null 以保留历史段', async () => {
        const probe = vi.fn(async () => false)
        const isPublished = createPublishedProbe({ npmPublishable: false, probe })

        // registry 上不存在该包 → 查询恒为 false；若采信会把浅克隆（无 tag）下的全部历史段当残留删除
        expect(await isPublished('@dependfix/platform', '0.4.0')).toBeNull()
        expect(probe).not.toHaveBeenCalled()
    })

    it('npm 发布包透传 registry 查询结果', async () => {
        const probe = vi.fn(async () => false)
        const isPublished = createPublishedProbe({ npmPublishable: true, probe })

        expect(await isPublished('dependfix', '0.6.0')).toBe(false)
        expect(probe).toHaveBeenCalledWith('dependfix', '0.6.0')
    })
})

describe('renderBaselineSection', () => {
    it('渲染运行时基线段（供无包内 commit 的版本提升通过 changelog 校验）', () => {
        const section = renderBaselineSection({
            version: '0.3.0',
            prevVersion: '0.2.0',
            prefix: '@dependfix/skills@',
            repo: 'dependfix/dependfix',
            headDate: '2026-10-28',
        })
        expect(section).toContain('# [0.3.0](https://github.com/dependfix/dependfix/compare/@dependfix/skills@0.2.0...@dependfix/skills@0.3.0) (2026-10-28)')
        expect(section).toContain('### ⚙️ 运行时基线更新')
        expect(section).toContain('无包内功能变更')
    })

    it('patch 段沿用 ## 标题（与既有分段惯例一致）', () => {
        const section = renderBaselineSection({
            version: '0.3.1',
            prevVersion: '0.3.0',
            prefix: '@dependfix/skills@',
            repo: 'dependfix/dependfix',
            headDate: '2026-10-28',
        })
        expect(section.startsWith('## [0.3.1]')).toBe(true)
    })
})

describe('versionLt', () => {
    it('compares numeric segments (0.9.0 < 0.10.0)', () => {
        expect(versionLt('0.9.0', '0.10.0')).toBe(true)
        expect(versionLt('0.3.0', '0.3.1')).toBe(true)
        expect(versionLt('0.3.1', '0.3.0')).toBe(false)
        expect(versionLt('0.3.1', '0.3.1')).toBe(false)
    })
})

// 样例：头部 + 当前版本段（0.3.1）+ 残留段（0.3.0）+ 已发布段（0.2.0，有 tag）
const sample = [
    '# dependfix',
    '',
    '## [0.3.1](https://github.com/dependfix/dependfix/compare/dependfix@0.2.0...dependfix@0.3.1) (2026-08-12)',
    '',
    '### ✨ 新功能',
    '',
    '* **mcp:** 实施能力补充 ([62a655e](https://github.com/dependfix/dependfix/commit/62a655e))',
    '',
    '# [0.3.0](https://github.com/dependfix/dependfix/compare/dependfix@0.2.0...dependfix@0.3.0) (2026-08-12)',
    '',
    '### ✨ 新功能',
    '',
    '* **mcp:** 实施能力补充 ([62a655e](https://github.com/dependfix/dependfix/commit/62a655e))',
    '',
    '# [0.2.0](https://github.com/dependfix/dependfix/compare/dependfix@0.1.0...dependfix@0.2.0) (2026-08-07)',
    '',
    '### ✨ 新功能',
    '',
    '* 多版本共存分别 overrides 修复链路 ([89d8c50](https://github.com/dependfix/dependfix/commit/89d8c50))',
    '',
].join('\n')

const baseDeps = {
    version: '0.3.1',
    prefix: 'dependfix@',
    pkgName: 'dependfix',
    hasTag: (tagName) => tagName === 'dependfix@0.2.0',
    isPublished: async () => false,
}

describe('cleanupUnreleasedSections', () => {
    it('removes unreleased residue sections below current version', async () => {
        const isPublished = vi.fn(async () => false)
        const out = await cleanupUnreleasedSections(sample, { ...baseDeps, isPublished })
        expect(out).not.toContain('[0.3.0](')
        expect(out).toContain('## [0.3.1](')
        expect(out).toContain('# [0.2.0](')
        // 0.3.0 查过 npm；0.2.0 因本地 tag 短路不查
        expect(isPublished).toHaveBeenCalledWith('dependfix', '0.3.0')
        expect(isPublished).toHaveBeenCalledTimes(1)
    })

    it('浅克隆（无 tag）下的非 npm 发布包：历史段全部保留（不判为残留）', async () => {
        // 复现 CI 场景：actions/checkout 默认不带 tag + @dependfix/platform 不发 npm
        const out = await cleanupUnreleasedSections(sample, {
            version: '0.5.0',
            prefix: '@dependfix/platform@',
            pkgName: '@dependfix/platform',
            hasTag: () => false,
            isPublished: createPublishedProbe({ npmPublishable: false, probe: async () => false }),
        })

        expect(out).toBe(sample)
    })

    it('keeps section when npm already published (manual publish without tag)', async () => {
        const out = await cleanupUnreleasedSections(sample, {
            ...baseDeps,
            isPublished: async (pkg, ver) => ver === '0.3.0',
        })
        expect(out).toContain('[0.3.0](')
        expect(out).toContain('[0.2.0](')
    })

    it('keeps sections conservatively on registry query failure', async () => {
        const out = await cleanupUnreleasedSections(sample, { ...baseDeps, isPublished: async () => null })
        expect(out).toBe(sample)
    })

    it('returns same reference when nothing to clean', async () => {
        const out = await cleanupUnreleasedSections(sample, {
            ...baseDeps,
            hasTag: (t) => t === 'dependfix@0.2.0' || t === 'dependfix@0.3.0',
        })
        expect(out).toBe(sample)
    })

    it('normalizes blank lines and file tail after removal', async () => {
        const out = await cleanupUnreleasedSections(sample, baseDeps)
        expect(out).not.toMatch(/\n{3,}/)
        expect(out.endsWith('\n')).toBe(true)
    })

    it('compresses excess blank lines around removed sections (strong assertion)', async () => {
        // 残留段前后各插入两个空行（\n\n\n\n），删除后应压缩为段间单个空行
        const padded = sample.replace('# [0.3.0](', '\n\n\n# [0.3.0](').replace(/\n# \[0\.2\.0\]\(/, '\n\n\n# [0.2.0](')
        expect(padded).toMatch(/\n{4,}/)
        const out = await cleanupUnreleasedSections(padded, baseDeps)
        expect(out).not.toMatch(/\n{3,}/)
        expect(out).toContain('([62a655e](https://github.com/dependfix/dependfix/commit/62a655e))\n\n# [0.2.0](')
    })

    it('returns same reference when file has no version sections', async () => {
        const noSections = '# dependfix\n\n一些说明文字\n'
        const out = await cleanupUnreleasedSections(noSections, baseDeps)
        expect(out).toBe(noSections)
    })

    it('removes residue section at file head and keeps title formatting', async () => {
        // 头部标题后直接是残留段（0.3.0），删除后标题与当前段之间格式正常
        const headResidue = `# dependfix\n\n# [0.3.0](https://github.com/dependfix/dependfix/compare/dependfix@0.2.0...dependfix@0.3.0) (2026-08-12)\n\n### ✨ 新功能\n\n* 旧条目 ([0000000](https://github.com/dependfix/dependfix/commit/0000000))\n`
        const out = await cleanupUnreleasedSections(headResidue, baseDeps)
        // 全部段删除后文件尾空白收敛为单个换行（与 mergeUnreleased 同款口径）
        expect(out).toBe('# dependfix\n')
        expect(out).not.toMatch(/\n{3,}/)
    })

    it('removes multiple residue sections at once', async () => {
        const out = await cleanupUnreleasedSections(sample, {
            ...baseDeps,
            hasTag: (t) => t === 'dependfix@0.1.0',
        })
        expect(out).not.toContain('[0.3.0](')
        expect(out).not.toContain('[0.2.0](')
        expect(out).toContain('## [0.3.1](')
        expect(out).not.toMatch(/\n{3,}/)
    })
})

describe('mergeUnreleased', () => {
    const unreleased = '## [0.2.1](https://github.com/dependfix/dependfix/compare/dependfix@0.2.0...dependfix@0.2.1) (2026-08-12)\n\n### ✨ 新功能\n\n* **cli:** 新条目 ([abc1234](https://github.com/dependfix/dependfix/commit/abc1234))\n'
    const oldSection = '# [0.2.1](https://github.com/dependfix/dependfix/compare/dependfix@0.2.0...dependfix@0.2.1) (2026-08-10)\n\n### ✨ 新功能\n\n* **cli:** 旧条目 ([def5678](https://github.com/dependfix/dependfix/commit/def5678))\n'
    const historySection = '# [0.2.0](https://github.com/dependfix/dependfix/compare/dependfix@0.1.0...dependfix@0.2.0) (2026-08-09)\n\n### ✨ 新功能\n\n* **cli:** 历史条目 ([feed001](https://github.com/dependfix/dependfix/commit/feed001))\n'

    it('appends after title when file has no version sections', () => {
        const existing = '# dependfix\n\n'
        const out = mergeUnreleased(existing, '0.2.1', unreleased)
        expect(out).toBe(`# dependfix\n\n${unreleased}`)
    })

    it('replaces the top same-version section keeping later history', () => {
        const existing = `# dependfix\n\n${oldSection}\n${historySection}`
        const out = mergeUnreleased(existing, '0.2.1', unreleased)
        expect(out).toContain(unreleased)
        expect(out).not.toContain('旧条目')
        expect(out).toContain('历史条目')
        // 新段 + 历史段完整保留
        expect(out).toBe(`# dependfix\n\n${unreleased}\n${historySection}`)
    })

    it('replaces to end of file when top section is the only section', () => {
        const existing = `# dependfix\n\n${oldSection}`
        const out = mergeUnreleased(existing, '0.2.1', unreleased)
        expect(out).toBe(`# dependfix\n\n${unreleased}\n`)
    })

    it('inserts before the first version section when top version differs', () => {
        const existing = `# dependfix\n\n${historySection}`
        const out = mergeUnreleased(existing, '0.2.1', unreleased)
        expect(out).toBe(`# dependfix\n\n${unreleased}\n${historySection}`)
    })
})

describe('compareSemverDesc', () => {
    it('returns positive when a < b (a is "later" in descending order semantics)', () => {
        expect(compareSemverDesc('0.1.0', '0.2.0')).toBe(1)
        expect(compareSemverDesc('0.2.1', '0.3.0')).toBe(1)
    })
    it('returns negative when a > b', () => {
        expect(compareSemverDesc('0.2.0', '0.1.0')).toBe(-1)
        expect(compareSemverDesc('0.10.0', '0.9.0')).toBe(-1)
    })
    it('returns zero when equal', () => {
        expect(compareSemverDesc('0.3.2', '0.3.2')).toBe(0)
    })
})

describe('findPrevTag', () => {
    const prefix = '@dependfix/mcp@'
    it('returns the largest tag under prefix excluding currentVersion', () => {
        const tags = ['@dependfix/mcp@0.1.0', '@dependfix/mcp@0.1.2', '@dependfix/mcp@0.1.1']
        expect(findPrevTag(prefix, '0.1.3', () => tags)).toBe('@dependfix/mcp@0.1.2')
    })
    it('skips non-prefix tags', () => {
        const tags = ['other@0.9.9', '@dependfix/mcp@0.1.2', '@dependfix/core@0.3.0']
        expect(findPrevTag(prefix, '0.1.3', () => tags)).toBe('@dependfix/mcp@0.1.2')
    })
    it('skips non-semver suffixes', () => {
        const tags = ['@dependfix/mcp@latest', '@dependfix/mcp@0.1.2']
        expect(findPrevTag(prefix, '0.1.3', () => tags)).toBe('@dependfix/mcp@0.1.2')
    })
    it('returns null when no historical tag exists', () => {
        expect(findPrevTag(prefix, '0.1.0', () => [`${prefix}0.1.0`])).toBe(null)
        expect(findPrevTag(prefix, '0.1.0', () => [])).toBe(null)
    })
    it('handles tag list out of order correctly', () => {
        const tags = ['@dependfix/mcp@0.3.2', '@dependfix/mcp@0.1.0', '@dependfix/mcp@0.2.0', '@dependfix/mcp@0.3.1']
        expect(findPrevTag(prefix, '0.3.3', () => tags)).toBe('@dependfix/mcp@0.3.2')
    })
})

describe('computeDependencyChanges', () => {
    const wsCur = '@dependfix/core'
    const wsEng = '@dependfix/engine'

    it('returns single change when one workspace dep version differs', () => {
        const cur = { [wsCur]: 'workspace:*', [wsEng]: 'workspace:*' }
        const prev = { [wsCur]: 'workspace:*', [wsEng]: 'workspace:*' }
        const curV = { [wsCur]: '0.3.0', [wsEng]: '0.2.0' }
        const prevV = { [wsCur]: '0.2.1', [wsEng]: '0.2.0' }
        expect(computeDependencyChanges(cur, prev, curV, prevV)).toEqual([{ name: wsCur, from: '0.2.1', to: '0.3.0' }])
    })

    it('returns multiple changes sorted by name (Set iteration order)', () => {
        const cur = { [wsCur]: 'workspace:*', [wsEng]: 'workspace:*' }
        const prev = { [wsCur]: 'workspace:*', [wsEng]: 'workspace:*' }
        const curV = { [wsCur]: '0.3.0', [wsEng]: '0.2.0' }
        const prevV = { [wsCur]: '0.2.1', [wsEng]: '0.1.3' }
        const changes = computeDependencyChanges(cur, prev, curV, prevV)
        expect(changes).toHaveLength(2)
        expect(changes).toContainEqual({ name: wsCur, from: '0.2.1', to: '0.3.0' })
        expect(changes).toContainEqual({ name: wsEng, from: '0.1.3', to: '0.2.0' })
    })

    it('returns empty when all workspace dep versions are unchanged', () => {
        const cur = { [wsCur]: 'workspace:*' }
        const prev = { [wsCur]: 'workspace:*' }
        const curV = { [wsCur]: '0.2.1' }
        const prevV = { [wsCur]: '0.2.1' }
        expect(computeDependencyChanges(cur, prev, curV, prevV)).toEqual([])
    })

    it('skips non-workspace dependencies (external range unchanged case)', () => {
        const cur = { zod: '^4.4.3' }
        const prev = { zod: '^4.4.3' }
        expect(computeDependencyChanges(cur, prev, {}, {})).toEqual([])
    })

    it('skips when current or prev version missing (non-publishable workspace pkg)', () => {
        const cur = { [wsCur]: 'workspace:*' }
        const prev = { [wsCur]: 'workspace:*' }
        // curV 缺失（不是 PUBLISHABLE 包）：静默跳过
        expect(computeDependencyChanges(cur, prev, {}, { [wsCur]: '0.2.1' })).toEqual([])
        // prevV 缺失（首次发布）：也跳过，避免误报
        expect(computeDependencyChanges(cur, prev, { [wsCur]: '0.3.0' }, {})).toEqual([])
    })

    it('treats newly-added workspace deps as no change (single-side declared)', () => {
        const cur = { [wsCur]: 'workspace:*' }
        const prev = {}
        const curV = { [wsCur]: '0.3.0' }
        const prevV = {}
        expect(computeDependencyChanges(cur, prev, curV, prevV)).toEqual([])
    })

    it('treats removed workspace deps as no change (single-side declared)', () => {
        const cur = {}
        const prev = { [wsCur]: 'workspace:*' }
        const curV = {}
        const prevV = { [wsCur]: '0.2.1' }
        expect(computeDependencyChanges(cur, prev, curV, prevV)).toEqual([])
    })

    it('handles undefined inputs gracefully (no crash)', () => {
        expect(computeDependencyChanges(undefined, undefined, undefined, undefined)).toEqual([])
        expect(computeDependencyChanges({}, {}, {}, {})).toEqual([])
    })
})

describe('renderDependencySection', () => {
    it('returns empty string when changes is empty (preserves rerun idempotency)', () => {
        expect(renderDependencySection({
            version: '0.3.3',
            prevVersion: '0.3.2',
            prefix: 'dependfix@',
            repo: 'dependfix/dependfix',
            headDate: '2026-08-25',
            changes: [],
        })).toBe('')
    })

    it('renders complete section with header and bullet list', () => {
        const out = renderDependencySection({
            version: '0.3.3',
            prevVersion: '0.3.2',
            prefix: 'dependfix@',
            repo: 'dependfix/dependfix',
            headDate: '2026-08-25',
            changes: [{ name: '@dependfix/core', from: '0.2.1', to: '0.3.0' }],
        })
        // 标题格式与 cmyr-config patch 段对齐（verify-changelog 的 sectionRegex 同款可识别）
        expect(out).toMatch(/^## \[0\.3\.3\]\(https:\/\/github\.com\/dependfix\/dependfix\/compare\/dependfix@0\.3\.2\.\.\.dependfix@0\.3\.3\) \(2026-08-25\)/)
        expect(out).toContain('### ⚙️ 依赖更新')
        expect(out).toContain('* bump `@dependfix/core` to 0.3.0 (was 0.2.1)')
        expect(out.endsWith('\n')).toBe(true)
    })

    it('renders multiple changes in single section', () => {
        const out = renderDependencySection({
            version: '0.1.3',
            prevVersion: '0.1.2',
            prefix: '@dependfix/mcp@',
            repo: 'dependfix/dependfix',
            headDate: '2026-08-25',
            changes: [
                { name: '@dependfix/core', from: '0.2.1', to: '0.3.0' },
                { name: '@dependfix/engine', from: '0.1.3', to: '0.2.0' },
            ],
        })
        const bullets = out.split('\n').filter((l) => l.startsWith('* '))
        expect(bullets).toHaveLength(2)
        expect(bullets[0]).toContain('`@dependfix/core`')
        expect(bullets[1]).toContain('`@dependfix/engine`')
    })

    it('produces a section that verifyChangelog can detect', () => {
        // 端到端契约：renderDependencySection 输出能被 verify-changelog 识别
        const out = renderDependencySection({
            version: '0.3.3',
            prevVersion: '0.3.2',
            prefix: 'dependfix@',
            repo: 'dependfix/dependfix',
            headDate: '2026-08-25',
            changes: [{ name: '@dependfix/core', from: '0.2.1', to: '0.3.0' }],
        })
        // 直接复用 sectionRegex 的识别口径（verify-changelog 通过 extractSection 同款正则）
        expect(out).toMatch(/^#{1,2} \[?0\.3\.3\]?(?:\([^)]*\))?\s/m)
    })
})

describe('破坏性提交解析（feat! / refactor(scope)!）', () => {
    it('`feat!:` 与 `refactor(scope)!:` 进入类型分组并生成 BREAKING CHANGES 段', async () => {
        const git = (cwd, args) => execFileSync('git', ['-c', 'commit.gpgsign=false', '-c', 'tag.gpgSign=false', ...args], { cwd, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim()
        const root = mkdtempSync(join(tmpdir(), 'dependfix-breaking-'))
        try {
            git(root, ['init', '-q'])
            git(root, ['config', 'user.email', 'fixture@example.com'])
            git(root, ['config', 'user.name', 'fixture'])
            writeFileSync(join(root, 'package.json'), `${JSON.stringify({ name: 'fixture', version: '1.1.0', changelog: { language: 'zh' } }, null, 2)}\n`)
            writeFileSync(join(root, 'src.txt'), 'one\n')
            git(root, ['add', '.'])
            git(root, ['commit', '-q', '-m', 'feat: first feature'])
            git(root, ['tag', 'v1.0.0'])
            writeFileSync(join(root, 'src.txt'), 'two\n')
            git(root, ['add', '.'])
            git(root, ['commit', '-q', '-m', 'feat!: remove old api'])
            writeFileSync(join(root, 'src.txt'), 'three\n')
            git(root, ['add', '.'])
            git(root, ['commit', '-q', '-m', 'refactor(core)!: reshape internals'])

            const out = await computeUnreleasedSection(
                { file: 'CHANGELOG.md', title: 'fixture', commits: {}, tags: { prefix: 'v' }, pkg: 'package.json', npmPublishable: true },
                { version: '1.1.0', currentPkgJson: { version: '1.1.0' }, repo: 'fixture/fixture', headDate: '2026-12-20', root },
            )

            expect(out).toContain('### ✨ 新功能')
            expect(out).toContain('### 📦 代码重构')
            expect(out).toContain('### 💥 BREAKING CHANGES')
            expect(out).toContain('remove old api')
            expect(out).toContain('**core:** reshape internals')
        } finally {
            rmSync(root, { recursive: true, force: true })
        }
    }, 60_000)
})
