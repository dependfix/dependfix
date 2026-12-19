import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { evaluateRange, evaluateStaged, isDisclosureFile, main } from './check-breaking-review-gate.mjs'

const validBreakingMessage = `feat(core)!: 移除旧接口

- 旧接口已删除，调用方改用新接口

Breaking-Review: owner 2026-11-25 approved
BREAKING CHANGE: 旧接口已移除，调用方需迁移到新接口`

const tempDirs = []

const makeRepo = () => {
    const dir = mkdtempSync(join(tmpdir(), 'breaking-review-gate-'))
    tempDirs.push(dir)
    execFileSync('git', ['init', '-q'], { cwd: dir })
    execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: dir })
    execFileSync('git', ['config', 'user.name', 'Test'], { cwd: dir })
    execFileSync('git', ['config', 'commit.gpgsign', 'false'], { cwd: dir })
    return dir
}

const writeFiles = (dir, files = {}) => {
    for (const [relative, content] of Object.entries(files)) {
        const full = join(dir, relative)
        mkdirSync(dirname(full), { recursive: true })
        writeFileSync(full, content, 'utf8')
    }
}

const commitFiles = (dir, message, files = {}) => {
    writeFiles(dir, files)
    execFileSync('git', ['add', '-A'], { cwd: dir })
    execFileSync('git', ['commit', '-q', '--allow-empty', '-m', message], { cwd: dir })
    return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: dir, encoding: 'utf8' }).trim()
}

const stageFiles = (dir, files = {}) => {
    writeFiles(dir, files)
    execFileSync('git', ['add', '-A'], { cwd: dir })
}

afterEach(() => {
    while (tempDirs.length > 0) {
        rmSync(tempDirs.pop(), { recursive: true, force: true })
    }
    vi.restoreAllMocks()
})

describe('isDisclosureFile', () => {
    it('识别 docs/guide / CHANGELOG / README 披露文档', () => {
        expect(isDisclosureFile('docs/guide/release-records.md')).toBe(true)
        expect(isDisclosureFile('docs/guide/migration-2.0.md')).toBe(true)
        expect(isDisclosureFile('docs/i18n/en-US/guide/migration-2.0.md')).toBe(true)
        expect(isDisclosureFile('CHANGELOG.md')).toBe(true)
        expect(isDisclosureFile('packages/engine/CHANGELOG.md')).toBe(true)
        expect(isDisclosureFile('README.en-US.md')).toBe(true)
    })

    it('普通源码 / 测试 / 数据库迁移源码 / 规划文档不算披露文档', () => {
        expect(isDisclosureFile('packages/core/src/index.ts')).toBe(false)
        expect(isDisclosureFile('packages/core/src/index.test.ts')).toBe(false)
        expect(isDisclosureFile('apps/platform/server/database/migrations/001-init.ts')).toBe(false)
        expect(isDisclosureFile('docs/plan/backlog.md')).toBe(false)
    })
})

describe('evaluateRange / main', () => {
    it('普通提交范围通过且不误报', () => {
        const dir = makeRepo()
        const base = commitFiles(dir, 'chore: 初始提交', { 'README.md': '# demo\n' })
        commitFiles(dir, 'feat(core): 普通功能', { 'packages/core/src/a.ts': 'export const a = 1\n' })

        const result = evaluateRange(`${base}..HEAD`, dir)
        expect(result.commits).toEqual([])
        expect(result.blockers).toEqual([])
        const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined)
        expect(main(['--range', `${base}..HEAD`], { cwd: dir })).toBe(0)
        expect(logSpy).toHaveBeenCalledWith(expect.stringContaining('未发现破坏性提交'))
    })

    it('header ! 破坏性提交 + 合规记录 + 披露文档通过', () => {
        const dir = makeRepo()
        const base = commitFiles(dir, 'chore: 初始提交')
        const breaking = commitFiles(dir, validBreakingMessage, {
            'packages/core/src/a.ts': 'export const a = 2\n',
            'docs/guide/migration-2.0.md': '# 迁移\n',
        })

        const result = evaluateRange(`${base}..HEAD`, dir)
        expect(result.commits).toHaveLength(1)
        expect(result.commits[0].hash).toBe(breaking)
        expect(result.commits[0].errors).toEqual([])
        expect(result.disclosureFiles).toEqual(['docs/guide/migration-2.0.md'])
        expect(result.blockers).toEqual([])
        const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined)
        expect(main(['--range', `${base}..HEAD`], { cwd: dir })).toBe(0)
        expect(logSpy).toHaveBeenCalledWith(expect.stringContaining('Review Gate: Pass'))
    })

    it('footer-only BREAKING CHANGE 破坏性提交同样进入审查并通过', () => {
        const dir = makeRepo()
        const base = commitFiles(dir, 'chore: 初始提交')
        const message = 'fix(core): 调整接口\n\nBreaking-Review: owner 2026-11-25 approved\nBREAKING CHANGE: 旧接口已移除'
        commitFiles(dir, message, {
            'packages/core/src/a.ts': 'export const a = 3\n',
            'CHANGELOG.md': '# changes\n',
        })

        const result = evaluateRange(`${base}..HEAD`, dir)
        expect(result.commits).toHaveLength(1)
        expect(result.commits[0].errors).toEqual([])
        expect(result.blockers).toEqual([])
    })

    it('缺少 Breaking-Review 记录是 blocker', () => {
        const dir = makeRepo()
        const base = commitFiles(dir, 'chore: 初始提交')
        const bad = commitFiles(dir, 'feat(core)!: 缺少记录\n\nBREAKING CHANGE: 旧接口已移除', {
            'packages/core/src/a.ts': 'export const a = 4\n',
            'docs/guide/migration-2.0.md': '# 迁移\n',
        })

        const result = evaluateRange(`${base}..HEAD`, dir)
        expect(result.commits).toHaveLength(1)
        expect(result.blockers.join('\n')).toContain(`${bad}: 缺少 \`Breaking-Review:\``)
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined)
        expect(main(['--range', `${base}..HEAD`], { cwd: dir })).toBe(1)
        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('Review Gate: Reject'))
    })

    it('记录合规但缺少迁移/发布说明文档改动是 blocker', () => {
        const dir = makeRepo()
        const base = commitFiles(dir, 'chore: 初始提交')
        commitFiles(dir, validBreakingMessage, {
            'packages/core/src/a.ts': 'export const a = 5\n',
        })

        const result = evaluateRange(`${base}..HEAD`, dir)
        expect(result.commits).toHaveLength(1)
        expect(result.disclosureFiles).toEqual([])
        expect(result.blockers.join('\n')).toContain('破坏性提交未同时包含迁移 / 发布说明 / 兼容性披露文档改动')
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined)
        expect(main(['--range', `${base}..HEAD`], { cwd: dir })).toBe(1)
        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('破坏性提交未同时包含'))
    })

    it('范围内无关 docs/plan 或数据库迁移源码不能替代同提交披露文档', () => {
        const dir = makeRepo()
        const base = commitFiles(dir, 'chore: 初始提交')
        const breaking = commitFiles(dir, validBreakingMessage, {
            'packages/core/src/a.ts': 'export const a = 5\n',
        })
        commitFiles(dir, 'docs(plan): 更新计划', { 'docs/plan/backlog.md': '# 计划\n' })
        commitFiles(dir, 'feat(platform): 数据库迁移', { 'apps/platform/server/database/migrations/001-init.ts': 'export const up = () => undefined\n' })

        const result = evaluateRange(`${base}..HEAD`, dir)
        expect(result.commits).toHaveLength(1)
        expect(result.commits[0].hash).toBe(breaking)
        expect(result.disclosureFiles).toEqual([])
        expect(result.blockers.join('\n')).toContain('破坏性提交未同时包含迁移 / 发布说明 / 兼容性披露文档改动')
    })

    it('approved-with-migration 缺少 Migration 路径被记录校验拦截', () => {
        const dir = makeRepo()
        const base = commitFiles(dir, 'chore: 初始提交')
        const message = validBreakingMessage.replace('approved', 'approved-with-migration')
        commitFiles(dir, message, {
            'packages/core/src/a.ts': 'export const a = 6\n',
            'docs/guide/migration-2.0.md': '# 迁移\n',
        })

        const result = evaluateRange(`${base}..HEAD`, dir)
        expect(result.commits[0].errors.join('\n')).toContain('`Migration:` 迁移路径')
        expect(result.blockers).not.toEqual([])
    })

    it('连字符 BREAKING-CHANGE 不被当作标准 footer（按缺 footer 处理）', () => {
        const dir = makeRepo()
        const base = commitFiles(dir, 'chore: 初始提交')
        const message = validBreakingMessage.replace('BREAKING CHANGE:', 'BREAKING-CHANGE:')
        commitFiles(dir, message, {
            'packages/core/src/a.ts': 'export const a = 7\n',
            'docs/guide/migration-2.0.md': '# 迁移\n',
        })

        const result = evaluateRange(`${base}..HEAD`, dir)
        expect(result.commits).toHaveLength(1)
        expect(result.blockers.join('\n')).toContain('缺少标准 `BREAKING CHANGE:` footer')
    })

    it('提交前 --staged 模式核对拟定消息与暂存披露文档', () => {
        const dir = makeRepo()
        commitFiles(dir, 'chore: 初始提交')
        stageFiles(dir, {
            'packages/core/src/a.ts': 'export const a = 8\n',
            'docs/guide/migration-2.0.md': '# 迁移\n',
        })
        const messageFile = join(dir, 'proposed-message.txt')
        writeFileSync(messageFile, validBreakingMessage, 'utf8')
        const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined)

        expect(main(['--staged', '--message-file', messageFile], { cwd: dir })).toBe(0)
        expect(logSpy).toHaveBeenCalledWith(expect.stringContaining('Review Gate: Pass'))

        const staged = evaluateStaged(validBreakingMessage, dir)
        expect(staged.commits).toHaveLength(1)
        expect(staged.commits[0].hash).toBe('staged')
        expect(staged.commits[0].disclosureFiles).toEqual(['docs/guide/migration-2.0.md'])
    })

    it('提交前 --staged 模式缺少披露文档是 blocker，普通消息通过', () => {
        const dir = makeRepo()
        commitFiles(dir, 'chore: 初始提交')
        stageFiles(dir, { 'packages/core/src/a.ts': 'export const a = 9\n' })
        const messageFile = join(dir, 'proposed-message.txt')
        writeFileSync(messageFile, validBreakingMessage, 'utf8')
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined)

        expect(main(['--staged', '--message-file', messageFile], { cwd: dir })).toBe(1)
        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('破坏性提交未同时包含'))

        writeFileSync(messageFile, 'feat(core): 普通提交\n', 'utf8')
        vi.spyOn(console, 'log').mockImplementation(() => undefined)
        expect(main(['--staged', '--message-file', messageFile], { cwd: dir })).toBe(0)
    })

    it('提交前 --staged 模式缺 message-file 或与 --range 同用返回 2', () => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined)
        expect(main(['--staged'])).toBe(2)
        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('--message-file'))
        expect(main(['--staged', '--range', 'HEAD~1..HEAD', '--message-file', 'x'])).toBe(2)
    })

    it('CLI 参数缺失 / 非法范围返回 2，--help 返回 0', () => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined)
        expect(main([])).toBe(2)
        expect(main(['--range', '-1..HEAD'])).toBe(2)
        expect(main(['--range', 'garbage..HEAD'], { cwd: tmpdir() })).toBe(2)
        expect(errorSpy).toHaveBeenCalled()

        const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined)
        expect(main(['--help'])).toBe(0)
        expect(logSpy.mock.calls.flat().join('\n')).toContain('--range')
    })

    it('强推后完整 SHA 起点不可解析时跳过并告警而非失败', () => {
        const dir = makeRepo()
        commitFiles(dir, 'chore: 初始提交')
        const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined)
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined)
        expect(main(['--range', `${'0'.repeat(40)}..HEAD`], { cwd: dir })).toBe(0)
        const output = [...logSpy.mock.calls, ...warnSpy.mock.calls].flat().join('\n')
        expect(output).toContain('跳过')
        expect(errorSpy).not.toHaveBeenCalled()
    })
})
