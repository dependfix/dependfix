/**
 * 审计台账解析测试：固定表头、取值校验、最新记录选择。
 */
import { describe, expect, it } from 'vitest'
import { isSecurityScope, isUiScope, latestAuditEntry, parseAuditLedger } from './audit-ledger.mjs'

const HEADER = `
| 日期 | 范围 | 深度 | 结论 | blocker | 证据 | 备注 |
|:--|:--|:--|:--|:--:|:--|:--|
`

describe('parseAuditLedger', () => {
    it('解析合法台账', () => {
        const { entries, errors } = parseAuditLedger(`${HEADER}| 2026-12-04 | ui | deep | reject | 4 | [M74](./m74.md) | 首轮 |\n`)
        expect(errors).toEqual([])
        expect(entries).toHaveLength(1)
        expect(entries[0]).toMatchObject({ date: '2026-12-04', scope: 'ui', depth: 'deep', result: 'reject', blockers: 4 })
    })

    it('缺表头 → 报错', () => {
        const { entries, errors } = parseAuditLedger('| 日期 | 范围 |\n|:--|:--|\n| 2026-12-04 | ui |\n')
        expect(entries).toEqual([])
        expect(errors[0]).toContain('缺少固定表头')
    })

    it('取值非法 → 逐项报错', () => {
        const { errors } = parseAuditLedger(
            `${HEADER}| 2026/12/04 | mixed | tiny | ok | -1 |  |  |\n`,
        )
        const messages = errors.join('\n')
        expect(messages).toContain('日期不是有效 YYYY-MM-DD')
        expect(messages).toContain('范围非法')
        expect(messages).toContain('深度非法')
        expect(messages).toContain('结论非法')
        expect(messages).toContain('blocker 不是非负整数')
        expect(messages).toContain('缺少证据指针')
    })

    it('日历非法日期 → 报错', () => {
        const { errors } = parseAuditLedger(`${HEADER}| 2026-13-01 | ui | quick | pass | 0 | [设计](./design.md) | ok |\n`)
        expect(errors.join('\n')).toContain('日期不是有效 YYYY-MM-DD')
    })

    it('无记录行 → 报错', () => {
        expect(parseAuditLedger(HEADER).errors).toContain('台账没有记录行')
    })

    it('表后遇到非表格文本即停止解析', () => {
        const { entries, errors } = parseAuditLedger(`${HEADER}| 2026-12-04 | ui | deep | pass | 0 | [M74](./m74.md) | ok |\n\n## 维护规则\n`)
        expect(errors).toEqual([])
        expect(entries).toHaveLength(1)
    })
})

describe('latestAuditEntry', () => {
    const entries = [
        { date: '2026-12-04', scope: 'ui', result: 'reject' },
        { date: '2026-12-05', scope: 'both', result: 'pass' },
        { date: '2026-12-03', scope: 'security', result: 'pass' },
    ]

    it('按范围过滤并取最新日期', () => {
        expect(latestAuditEntry(entries, { scope: 'ui' })?.date).toBe('2026-12-05')
        expect(latestAuditEntry(entries, { scope: 'security' })?.date).toBe('2026-12-05')
    })

    it('since 过滤早于起始日期的记录', () => {
        expect(latestAuditEntry(entries, { scope: 'ui', since: '2026-12-05' })?.date).toBe('2026-12-05')
        expect(latestAuditEntry(entries, { scope: 'ui', since: '2026-12-06' })).toBeNull()
    })

    it('范围判定', () => {
        expect(isUiScope('both')).toBe(true)
        expect(isUiScope('security')).toBe(false)
        expect(isSecurityScope('both')).toBe(true)
    })
})
