import { describe, expect, it } from 'vitest'
import { escapeMarkdownCell, renderGateMarkdown } from './markdown'
import { createEmptyWaiverEvaluation, type GateReportV1 } from './types'
import { evaluateGatePolicy } from './policy'

function baseReport(): GateReportV1 {
    const evaluation = createEmptyWaiverEvaluation('none')
    return evaluateGatePolicy({
        profile: 'release',
        failOn: 'none',
        repository: 'owner/repo',
        generatedAt: '2026-12-29T00:00:00.000Z',
        toolVersion: '2.1.0',
        alerts: [{
            source: 'dependabot',
            alertNumber: 7,
            state: 'open',
            severity: 'high',
            id: 'GHSA-aaaa-bbbb-cccc',
            advisoryId: 'GHSA-aaaa-bbbb-cccc',
            packageName: 'domutils',
        }],
        sources: [{ name: 'dependabot', kind: 'ok', state: 'ok', detail: 'ok' }],
        waiver: evaluation,
    }).report
}

describe('renderGateMarkdown', () => {
    it('renders decision, counts, alerts and scope note', () => {
        const md = renderGateMarkdown(baseReport())
        expect(md).toContain('# dependfix gate 报告：owner/repo')
        expect(md).toContain('**block**')
        expect(md).toContain('GHSA-aaaa-bbbb-cccc')
        expect(md).toContain('阻断 / 未豁免告警（blocking）（1）')
        expect(md).toContain('只读生成')
        expect(md).toContain('legacy-release')
    })

    it('escapes markdown and strips control characters without raw HTML', () => {
        expect(escapeMarkdownCell('<script>alert(1)</script>|a\nb\u0000')).toBe('&lt;script&gt;alert\\(1\\)&lt;/script&gt;\\|a b')
        const report = baseReport()
        report.repository = 'evil|repo'
        report.alerts.blocking[0] = { ...report.alerts.blocking[0]!, packageName: '<img src=x>' }
        const md = renderGateMarkdown(report)
        expect(md).not.toContain('<img src=x>')
        expect(md).toContain('&lt;img src=x&gt;')
        expect(md).toContain('evil\\|repo')
    })

    it('neutralizes clickable links, autolinks, backticks and backslash-pipe table breaks', () => {
        const escaped = escapeMarkdownCell('[click](https://evil.example) https://evil.example www.evil.example `tick` a\\|b @user')
        expect(escaped).toBe('\\[click\\]\\(https:\\/\\/evil.example\\) https:\\/\\/evil.example www\\.evil.example \\`tick\\` a\\\\\\|b \\@user')
        expect(escaped).not.toMatch(/(?<!\\)\[click\]/)
        expect(escaped).not.toContain('](https://')
        expect(escaped).not.toContain('https://')

        const report = baseReport()
        report.alerts.blocking[0] = { ...report.alerts.blocking[0]!, packageName: '[x](https://evil.example)' }
        report.errors = ['see https://evil.example']
        const md = renderGateMarkdown(report)
        expect(md).not.toContain('[x](https://evil.example)')
        expect(md).not.toContain('see https://evil.example')
        expect(md).toContain('\\[x\\]\\(https:\\/\\/evil.example\\)')
    })

    it('notes truncation and review due section', () => {
        const report = baseReport()
        report.alerts.truncated = true
        report.alerts.reviewDue = [{ ...report.alerts.blocking[0]!, waiverId: 'w-1', category: 'mitigated' }]
        const md = renderGateMarkdown(report)
        expect(md).toContain('每段 200 条截断')
        expect(md).toContain('复审即将到期告警（reviewDue）（1）')
        expect(md).toContain('w-1')
    })

    it('renders out-of-scope observed alerts separately with basis', () => {
        const report = evaluateGatePolicy({
            profile: 'release',
            failOn: 'none',
            repository: 'owner/repo',
            generatedAt: '2026-12-29T00:00:00.000Z',
            toolVersion: '2.1.0',
            alerts: [{
                source: 'code-scanning',
                alertNumber: 42,
                state: 'dismissed',
                severity: 'high',
                id: 'js/bad-tag-filter',
                ruleId: 'js/bad-tag-filter',
                locationPath: 'tests/modules/ui-library-guard-helpers.ts',
                classifications: ['test'],
            }],
            sources: [{ name: 'code-scanning', kind: 'ok', state: 'ok', detail: 'ok' }],
            waiver: createEmptyWaiverEvaluation('repo-v1'),
        }).report
        const md = renderGateMarkdown(report)
        expect(md).toContain('observedOutOfScope')
        expect(md).toContain('范围外 observe 告警（observed，非豁免）（1）')
        expect(md).toContain('tests/modules/ui-library-guard-helpers.ts')
        expect(md).toContain('test-only observe')
        expect(md).toContain('非豁免')
        expect(md).not.toContain('非阻断告警（nonBlocking）（1）')
    })

    it('handles empty severity/report structures', () => {
        const report = baseReport()
        report.alerts.blocking = []
        report.alerts.truncated = false
        report.errors = ['source dependabot failed']
        report.warnings = ['expired waiver entries: 1']
        report.sources = []
        const md = renderGateMarkdown(report)
        expect(md).toContain('无数据源记录。')
        expect(md).toContain('ERROR：source dependabot failed')
        expect(md).toContain('WARN：expired waiver entries: 1')
    })
})
