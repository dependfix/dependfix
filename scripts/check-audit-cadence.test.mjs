/**
 * check-audit-cadence 测试：策略字段、周期、降级、台账对齐与逾期。
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { checkAuditCadence, evaluateAuditPolicy, parseAuditPolicy } from './check-audit-cadence.mjs'

const roots = []

function makeRoot() {
    const root = mkdtempSync(join(tmpdir(), 'audit-cadence-'))
    roots.push(root)
    return root
}

function write(root, path, content) {
    const file = join(root, path)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, content)
}

function policyMarkdown(overrides = {}) {
    const values = {
        tier: 'important',
        externalExposure: 'public-web',
        securityCadence: 'weekly',
        uiCadence: 'weekly + release',
        lastAudit: '2026-12-05',
        nextAudit: '2026-12-12',
        confirmedBy: 'owner',
        confirmedAt: '2026-12-05',
        evidencePath: 'docs/design/governance/audit-ledger.md',
        ...overrides,
    }
    const rows = Object.entries(values)
        .filter(([, value]) => value !== null && value !== undefined)
        .map(([key, value]) => `| ${key} | ${value} |`)
    return `## 审计策略\n\n| 项 | 值 |\n| :--- | :--- |\n${rows.join('\n')}\n`
}

function ledgerMarkdown(rows = ['| 2026-12-05 | security | quick | pass | 0 | [设计](./design.md) | ok |']) {
    return `# 审计台账\n\n| 日期 | 范围 | 深度 | 结论 | blocker | 证据 | 备注 |\n|:--|:--|:--|:--|:--:|:--|:--|\n${rows.join('\n')}\n`
}

afterEach(() => {
    while (roots.length > 0) {
        rmSync(roots.pop(), { recursive: true, force: true })
    }
})

describe('parseAuditPolicy', () => {
    it('解析两列表', () => {
        const { values, errors } = parseAuditPolicy(policyMarkdown())
        expect(errors).toEqual([])
        expect(values.tier).toBe('important')
        expect(values.evidencePath).toBe('docs/design/governance/audit-ledger.md')
    })

    it('缺少章节 → 报错', () => {
        expect(parseAuditPolicy('# 无\n').errors[0]).toContain('缺少「## 审计策略」')
    })
})

describe('evaluateAuditPolicy', () => {
    it('important + 每周 → 通过', () => {
        const { values } = parseAuditPolicy(policyMarkdown())
        expect(evaluateAuditPolicy({ values, today: '2026-12-05' })).toEqual([])
    })

    it('缺少字段 → 报错', () => {
        const { values } = parseAuditPolicy(policyMarkdown({ confirmedBy: '' }))
        expect(evaluateAuditPolicy({ values, today: '2026-12-05' })).toContain('缺少字段 confirmedBy')
    })

    it('important 配 monthly → 报错', () => {
        const { values } = parseAuditPolicy(policyMarkdown({ securityCadence: 'monthly' }))
        const errors = evaluateAuditPolicy({ values, today: '2026-12-05' })
        expect(errors).toContain('tier=important 时 securityCadence 必须为 weekly')
    })

    it('逾期 → 报错', () => {
        const { values } = parseAuditPolicy(policyMarkdown())
        expect(evaluateAuditPolicy({ values, today: '2026-12-13' })).toContain(
            '审计已逾期：nextAudit=2026-12-12，today=2026-12-13',
        )
    })

    it('normal + 外部暴露缺降级字段 → 报错', () => {
        const { values } = parseAuditPolicy(policyMarkdown({ tier: 'normal', securityCadence: 'monthly' }))
        const errors = evaluateAuditPolicy({ values, today: '2026-12-05' })
        expect(errors).toContain('externalExposure=public-web 降为 normal 时必须提供 downgradeApprovedBy')
    })

    it('evidencePath 缺失 → 报错', () => {
        const { values } = parseAuditPolicy(policyMarkdown())
        expect(evaluateAuditPolicy({ values, evidenceExists: false, today: '2026-12-05' })).toContain(
            'evidencePath 不存在：docs/design/governance/audit-ledger.md',
        )
    })
})

describe('checkAuditCadence', () => {
    it('策略与台账对齐 → 通过', () => {
        const root = makeRoot()
        write(root, 'AGENTS.md', policyMarkdown())
        write(root, 'docs/design/governance/audit-ledger.md', ledgerMarkdown())
        expect(checkAuditCadence({ root, today: '2026-12-05' }).errors).toEqual([])
    })

    it('lastAudit 无台账记录 → 报错', () => {
        const root = makeRoot()
        write(root, 'AGENTS.md', policyMarkdown())
        write(
            root,
            'docs/design/governance/audit-ledger.md',
            ledgerMarkdown(['| 2026-12-04 | ui | deep | pass | 0 | [设计](./design.md) | ok |']),
        )
        const errors = checkAuditCadence({ root, today: '2026-12-05' }).errors
        expect(errors.join('\n')).toContain('lastAudit=2026-12-05 在台账中没有记录')
    })

    it('台账最新日期与 lastAudit 不一致 → 报错', () => {
        const root = makeRoot()
        write(root, 'AGENTS.md', policyMarkdown({ lastAudit: '2026-12-04', nextAudit: '2026-12-11' }))
        write(root, 'docs/design/governance/audit-ledger.md', ledgerMarkdown())
        const errors = checkAuditCadence({ root, today: '2026-12-05' }).errors
        expect(errors.join('\n')).toContain('台账最新记录日期 2026-12-05 与 lastAudit=2026-12-04 不一致')
    })

    it('台账缺失 → 报错', () => {
        const root = makeRoot()
        write(root, 'AGENTS.md', policyMarkdown())
        const errors = checkAuditCadence({ root, today: '2026-12-05' }).errors
        expect(errors.join('\n')).toContain('台账不存在或不可读')
    })
})
