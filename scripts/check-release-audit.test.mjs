/**
 * check-release-audit 测试：UI 改动分流、台账命中、无 tag 放行与台账非法阻断。
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { classifyUiChanges, collectReleaseAudit, evaluateReleaseAudit, isUiFile } from './check-release-audit.mjs'

const roots = []

function makeRoot() {
    const root = mkdtempSync(join(tmpdir(), 'release-audit-'))
    roots.push(root)
    return root
}

function write(root, path, content) {
    const file = join(root, path)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, content)
}

function ledgerMarkdown(rows) {
    return `| 日期 | 范围 | 深度 | 结论 | blocker | 证据 | 备注 |\n|:--|:--|:--|:--|:--:|:--|:--|\n${rows.join('\n')}\n`
}

afterEach(() => {
    while (roots.length > 0) {
        rmSync(roots.pop(), { recursive: true, force: true })
    }
})

describe('UI 改动分流', () => {
    it('命中 app / visual / public，不命中 package.json', () => {
        expect(isUiFile('apps/platform/app/pages/index.vue')).toBe(true)
        expect(isUiFile('apps/platform/tests/visual/baselines/a.png')).toBe(true)
        expect(isUiFile('apps/platform/public/logo.svg')).toBe(true)
        expect(isUiFile('apps/platform/package.json')).toBe(false)
        expect(isUiFile('packages/core/src/index.ts')).toBe(false)
    })

    it('过滤并去空白', () => {
        expect(classifyUiChanges([' apps/platform/app/a.vue ', 'packages/core/src/a.ts', ''])).toEqual([
            'apps/platform/app/a.vue',
        ])
    })
})

describe('evaluateReleaseAudit', () => {
    const pass = { date: '2026-12-05', scope: 'ui', result: 'pass', blockers: 0 }

    it('无 UI 改动 → 放行', () => {
        const result = evaluateReleaseAudit({ changedFiles: ['packages/core/src/a.ts'], tagDate: '2026-12-01', entries: [] })
        expect(result).toMatchObject({ ok: true, reason: 'no-ui-change' })
    })

    it('有 UI 改动但无记录 → 阻断', () => {
        const result = evaluateReleaseAudit({
            changedFiles: ['apps/platform/app/a.vue'],
            tagDate: '2026-12-01',
            entries: [],
        })
        expect(result.ok).toBe(false)
        expect(result.reason).toBe('missing')
        expect(result.message).toContain('自 2026-12-01 起有 UI 改动')
    })

    it('记录早于 tag 日期 → 视为缺失', () => {
        const result = evaluateReleaseAudit({
            changedFiles: ['apps/platform/app/a.vue'],
            tagDate: '2026-12-06',
            entries: [pass],
        })
        expect(result.ok).toBe(false)
        expect(result.reason).toBe('missing')
    })

    it('记录为 reject 或 blocker > 0 → 阻断', () => {
        const rejected = { date: '2026-12-05', scope: 'both', result: 'reject', blockers: 1 }
        const result = evaluateReleaseAudit({
            changedFiles: ['apps/platform/app/a.vue'],
            tagDate: '2026-12-01',
            entries: [rejected],
        })
        expect(result.ok).toBe(false)
        expect(result.reason).toBe('blocked')
        expect(result.message).toContain('blocker=1')
    })

    it('记录 pass 且 blocker=0 → 放行', () => {
        const result = evaluateReleaseAudit({
            changedFiles: ['apps/platform/app/a.vue'],
            tagDate: '2026-12-01',
            entries: [pass],
        })
        expect(result).toMatchObject({ ok: true, reason: 'recorded' })
        expect(result.entry).toBe(pass)
    })
})

describe('collectReleaseAudit', () => {
    it('无 tag → 放行并 warning', () => {
        const root = makeRoot()
        const result = collectReleaseAudit({ root, base: null, tagDate: null, files: null })
        // 未注入 tag 且调用真实 git：临时目录不是 git 仓库 → 无 tag
        expect(result.ok).toBe(true)
        expect(result.reason).toBe('no-tag')
        expect(result.warnings[0]).toContain('跳过 UI 审计门禁')
    })

    it('注入 tag/tagDate/files → 命中台账放行', () => {
        const root = makeRoot()
        write(root, 'docs/design/governance/audit-ledger.md', ledgerMarkdown([
            '| 2026-12-05 | ui | standard | pass | 0 | [设计](./design.md) | ok |',
        ]))
        const result = collectReleaseAudit({
            root,
            base: 'v1.2.0',
            tagDate: '2026-12-01',
            files: ['apps/platform/app/a.vue'],
        })
        expect(result.ok).toBe(true)
        expect(result.reason).toBe('recorded')
    })

    it('台账非法 → 阻断', () => {
        const root = makeRoot()
        write(root, 'docs/design/governance/audit-ledger.md', '# 无表头\n')
        const result = collectReleaseAudit({
            root,
            base: 'v1.2.0',
            tagDate: '2026-12-01',
            files: ['apps/platform/app/a.vue'],
        })
        expect(result.ok).toBe(false)
        expect(result.reason).toBe('ledger-invalid')
        expect(result.errors[0]).toContain('缺少固定表头')
    })
})
