/**
 * check-audit-cadence 测试：策略字段、周期、降级、台账推导与逾期。
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { addCadence, checkAuditCadence, evaluateAuditPolicy, main, parseAuditPolicy } from './check-audit-cadence.mjs'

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
        expect(evaluateAuditPolicy({ values })).toEqual([])
    })

    it('缺少字段 → 报错', () => {
        const { values } = parseAuditPolicy(policyMarkdown({ confirmedBy: '' }))
        expect(evaluateAuditPolicy({ values })).toContain('缺少字段 confirmedBy')
    })

    it('important 配 monthly → 报错', () => {
        const { values } = parseAuditPolicy(policyMarkdown({ securityCadence: 'monthly' }))
        expect(evaluateAuditPolicy({ values })).toContain('tier=important 时 securityCadence 必须为 weekly')
    })

    it('normal + 外部暴露缺降级字段 → 报错', () => {
        const { values } = parseAuditPolicy(policyMarkdown({ tier: 'normal', securityCadence: 'monthly' }))
        expect(evaluateAuditPolicy({ values })).toContain(
            'externalExposure=public-web 降为 normal 时必须提供 downgradeApprovedBy',
        )
    })

    it('evidencePath 缺失 → 报错', () => {
        const { values } = parseAuditPolicy(policyMarkdown())
        expect(evaluateAuditPolicy({ values, evidenceExists: false })).toContain(
            'evidencePath 不存在：docs/design/governance/audit-ledger.md',
        )
    })

    it('confirmedAt 日历非法 → 报错', () => {
        const { values } = parseAuditPolicy(policyMarkdown({ confirmedAt: '2026-13-01' }))
        expect(evaluateAuditPolicy({ values })).toContain('confirmedAt 不是有效 YYYY-MM-DD：2026-13-01')
    })
})

describe('main CLI', () => {
    it('--today 日历非法 → exit 2', () => {
        expect(main(['--today=2026-13-01'])).toBe(2)
    })
})

describe('addCadence', () => {
    it('weekly 加 7 天', () => {
        expect(addCadence('2026-12-11', 'weekly')).toBe('2026-12-18')
    })

    it('weekly 跨年', () => {
        expect(addCadence('2026-12-30', 'weekly')).toBe('2027-01-06')
    })

    it('日历非法日期 → null', () => {
        expect(addCadence('2026-13-01', 'weekly')).toBeNull()
    })

    it('monthly 月末收敛', () => {
        expect(addCadence('2026-01-31', 'monthly')).toBe('2026-02-28')
    })

    it('monthly 跨年', () => {
        expect(addCadence('2026-12-15', 'monthly')).toBe('2027-01-15')
    })

    it('非法周期 → null', () => {
        expect(addCadence('2026-12-11', 'yearly')).toBeNull()
    })
})

describe('checkAuditCadence', () => {
    it('策略与台账就位 → 通过并推导 nextAudit', () => {
        const root = makeRoot()
        write(root, 'AGENTS.md', policyMarkdown())
        write(root, 'docs/design/governance/audit-ledger.md', ledgerMarkdown())
        const result = checkAuditCadence({ root, today: '2026-12-05' })
        expect(result.errors).toEqual([])
        expect(result.state).toEqual({ lastAudit: '2026-12-05', nextAudit: '2026-12-12' })
    })

    it('台账没有记录行 → 报错', () => {
        const root = makeRoot()
        write(root, 'AGENTS.md', policyMarkdown())
        write(root, 'docs/design/governance/audit-ledger.md', ledgerMarkdown([]))
        const errors = checkAuditCadence({ root, today: '2026-12-05' }).errors
        expect(errors.join('\n')).toContain('台账没有记录行')
    })

    it('nextAudit 逾期 → 报错', () => {
        const root = makeRoot()
        write(root, 'AGENTS.md', policyMarkdown())
        write(root, 'docs/design/governance/audit-ledger.md', ledgerMarkdown())
        const errors = checkAuditCadence({ root, today: '2026-12-13' }).errors
        expect(errors.join('\n')).toContain('审计已逾期：nextAudit=2026-12-12，today=2026-12-13')
        // 逾期错误应指向台账（不是 AGENTS.md），避免维护者找错文件
        expect(errors.join('\n')).toContain('audit-ledger.md: 审计已逾期')
    })

    it('monthly 周期按自然月推导', () => {
        const root = makeRoot()
        write(root, 'AGENTS.md', policyMarkdown({
            tier: 'normal',
            externalExposure: 'none',
            securityCadence: 'monthly',
            uiCadence: 'monthly',
        }))
        write(root, 'docs/design/governance/audit-ledger.md', ledgerMarkdown([
            '| 2026-01-31 | security | quick | pass | 0 | [设计](./design.md) | ok |',
        ]))
        const result = checkAuditCadence({ root, today: '2026-02-27' })
        expect(result.errors).toEqual([])
        expect(result.state.nextAudit).toBe('2026-02-28')
    })

    it('台账日期日历非法 → 报错', () => {
        const root = makeRoot()
        write(root, 'AGENTS.md', policyMarkdown())
        write(root, 'docs/design/governance/audit-ledger.md', ledgerMarkdown([
            '| 2026-13-01 | ui | quick | pass | 0 | [设计](./design.md) | ok |',
        ]))
        const errors = checkAuditCadence({ root, today: '2026-12-05' }).errors
        expect(errors.join('\n')).toContain('日期不是有效 YYYY-MM-DD')
    })

    it('台账最新日期晚于 today → 报错', () => {
        const root = makeRoot()
        write(root, 'AGENTS.md', policyMarkdown())
        write(root, 'docs/design/governance/audit-ledger.md', ledgerMarkdown([
            '| 2027-06-01 | ui | quick | pass | 0 | [设计](./design.md) | ok |',
        ]))
        const errors = checkAuditCadence({ root, today: '2026-12-11' }).errors
        expect(errors.join('\n')).toContain('台账最新记录日期 2027-06-01 晚于 today=2026-12-11')
    })

    it('台账缺失 → 报错', () => {
        const root = makeRoot()
        write(root, 'AGENTS.md', policyMarkdown())
        const errors = checkAuditCadence({ root, today: '2026-12-05' }).errors
        expect(errors.join('\n')).toContain('台账不存在或不可读')
    })
})
