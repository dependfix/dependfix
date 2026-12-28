import { describe, expect, it } from 'vitest'
import { EMPTY_RUN_RESULT } from './report.test-helpers'
import { generateMarkdownReport } from './markdown-generator'

describe('waiver report section', () => {
    it('does not render waiver rows or section when mode is off / no waiver data', () => {
        const md = generateMarkdownReport(EMPTY_RUN_RESULT)
        expect(md).not.toContain('Waiver Report')
        expect(md).not.toContain('Alerts waived')
    })

    it('renders summary rows and matched waiver details in report mode', () => {
        const md = generateMarkdownReport({
            ...EMPTY_RUN_RESULT,
            config: { ...EMPTY_RUN_RESULT.config, waiverMode: 'report' },
            summary: {
                ...EMPTY_RUN_RESULT.summary,
                waiverMode: 'report',
                openAlertsRaw: 3,
                inScopeAlerts: 2,
                alertsWaived: 1,
                alertsWaivedBySeverity: { high: 1 },
                expiredWaiverEntries: 1,
                reExposedAlerts: 1,
                invalidWaiverFiles: 0,
                invalidWaiverEntries: 0,
                duplicateWaiverMatches: 0,
                unusedWaiverEntries: 0,
                reviewDueEntries: 1,
            },
            waiverReport: {
                mode: 'report',
                files: [{
                    repository: 'owner/repo',
                    path: '.github/dependfix-waivers.json',
                    status: 'valid',
                    digest: 'a'.repeat(64),
                    validEntries: 1,
                    invalidEntries: 0,
                    expiredEntries: 1,
                    reviewDueEntries: 1,
                    warnings: ['one entry expired'],
                }],
                matches: [{
                    repository: 'owner/repo',
                    alertId: 101,
                    packageName: 'domutils',
                    packageEcosystem: 'npm',
                    waiverId: 'domutils-mitigated-2026-12',
                    category: 'mitigated',
                    owner: 'CaoMeiYouRen',
                    ticket: 'https://github.com/dependfix/dependfix/blob/master/docs/design/governance/example.md',
                    expiresAt: '2027-05-01',
                    matchedBy: ['ecosystem', 'package', 'scope', 'advisory'],
                }],
            },
        })
        expect(md).toContain('| Waiver mode | report |')
        expect(md).toContain('| Alerts waived (report preview) | 1 |')
        expect(md).toContain('| Expired waiver entries | 1 |')
        expect(md).toContain('## Waiver Report')
        expect(md).toContain('domutils-mitigated-2026-12')
        expect(md).toContain('report` 模式仅统计预览')
        expect(md).toContain('one entry expired')
    })
})
