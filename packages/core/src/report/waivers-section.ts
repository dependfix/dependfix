import type { RunSummary } from './run-summary'
import type { WaiverReport } from './waivers'

function escapeCell(text: string): string {
    return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ')
}

/** 仅在 waiver 模式启用 / 存在 waiver 字段时追加 Summary 行；off 模式输出与现状完全一致 */
export function waiverSummaryRows(summary: RunSummary): string[] {
    if (summary.waiverMode !== 'report' && summary.waiverMode !== 'enforce' && summary.alertsWaived === undefined) {
        return []
    }
    const rows = [
        `| Waiver mode | ${summary.waiverMode ?? 'off'} |`,
    ]
    if (summary.openAlertsRaw !== undefined) {
        rows.push(`| Open alerts (raw, before threshold) | ${summary.openAlertsRaw} |`)
    }
    if (summary.dismissedAlertsRaw !== undefined) {
        rows.push(`| Dismissed alerts (raw) | ${summary.dismissedAlertsRaw} |`)
    }
    if (summary.inScopeAlerts !== undefined) {
        rows.push(`| In-scope alerts (after threshold) | ${summary.inScopeAlerts} |`)
    }
    if (summary.alertsWaived !== undefined) {
        rows.push(`| Alerts waived (${summary.waiverMode === 'report' ? 'report preview' : 'waived'}) | ${summary.alertsWaived} |`)
    }
    if (summary.observedAlerts !== undefined) {
        rows.push(`| Observed alerts (out-of-scope, not waived) | ${summary.observedAlerts} |`)
    }
    if (summary.observedOutOfScope !== undefined && summary.observedOutOfScope !== summary.observedAlerts) {
        rows.push(`| Observed out-of-scope (test-only observe) | ${summary.observedOutOfScope} |`)
    }
    if (summary.expiredWaiverEntries !== undefined) {
        rows.push(`| Expired waiver entries | ${summary.expiredWaiverEntries} |`)
    }
    if (summary.reExposedAlerts !== undefined) {
        rows.push(`| Re-exposed alerts (expired waiver) | ${summary.reExposedAlerts} |`)
    }
    if (summary.invalidWaiverFiles !== undefined) {
        rows.push(`| Invalid waiver files | ${summary.invalidWaiverFiles} |`)
    }
    if (summary.invalidWaiverEntries !== undefined) {
        rows.push(`| Invalid waiver entries | ${summary.invalidWaiverEntries} |`)
    }
    if (summary.duplicateWaiverMatches !== undefined) {
        rows.push(`| Duplicate waiver matches | ${summary.duplicateWaiverMatches} |`)
    }
    if (summary.unusedWaiverEntries !== undefined) {
        rows.push(`| Unused waiver entries | ${summary.unusedWaiverEntries} |`)
    }
    if (summary.reviewDueEntries !== undefined) {
        rows.push(`| Review-due waiver entries | ${summary.reviewDueEntries} |`)
    }
    return rows
}

/** 渲染 Waiver Report 段（report / enforce 且存在文件记录或命中时；off 不渲染） */
export function appendWaiverSection(sections: string[], report: WaiverReport | undefined): void {
    const observed = report?.observed ?? []
    if (!report || (report.files.length === 0 && report.matches.length === 0 && observed.length === 0)) {
        return
    }
    sections.push(
        '## Waiver Report',
        '',
        `> 豁免模式：\`${report.mode}\`。豁免仅影响 dependfix 归类 / 报告口径，不修改 GitHub 告警状态；`
        + '`report` 模式仅统计预览（would-waive），不剔除告警、不改变修复 / PR / 通知 / 平台持久化。',
        '',
        '| Repository | File | Status | Valid | Invalid | Expired | Review due | Digest |',
        '|------------|------|--------|-------|---------|---------|------------|--------|',
    )
    for (const file of report.files) {
        sections.push(
            `| ${escapeCell(file.repository ?? '—')} | \`${escapeCell(file.path)}\` | ${file.status} | `
            + `${file.validEntries} | ${file.invalidEntries} | ${file.expiredEntries} | ${file.reviewDueEntries} | `
            + `${file.digest ? `\`${file.digest.slice(0, 12)}…\`` : '—'} |`,
        )
    }
    sections.push('')
    for (const file of report.files) {
        for (const warning of file.warnings ?? []) {
            sections.push(`- ${escapeCell(file.repository ?? file.path)}: ${escapeCell(warning)}`)
        }
    }
    if (report.matches.length > 0) {
        sections.push(
            '### Waiver Matches (report preview)',
            '',
            '| Repository | Alert | Source | Package | Rule / Location | Waiver | Category | Owner | Ticket | Expires | Matched by |',
            '|------------|-------|--------|---------|-----------------|--------|----------|-------|--------|---------|------------|',
        )
        for (const match of report.matches.slice(0, 100)) {
            const ruleLocation = [match.ruleId, match.locationPath].filter(Boolean).join(' @ ')
            sections.push(
                `| ${escapeCell(match.repository)} | #${match.alertId} | ${escapeCell(match.source ?? '—')} | \`${escapeCell(match.packageName)}\` | `
                + `${ruleLocation ? `\`${escapeCell(ruleLocation)}\`` : '—'} | \`${escapeCell(match.waiverId)}\` | ${match.category} | `
                + `${escapeCell(match.owner)} | ${escapeCell(match.ticket)} | ${match.expiresAt} | `
                + `${escapeCell(match.matchedBy.join(', '))} |`,
            )
        }
        if (report.matches.length > 100) {
            sections.push('', `> 另有 ${report.matches.length - 100} 条命中未在 Markdown 列出（见 JSON 报告）。`)
        }
        sections.push('')
    }
    if (observed.length > 0) {
        sections.push(
            '### Observed Alerts (out-of-scope test-only observe, not waived)',
            '',
            '| Repository | Alert | Source | Severity | Rule | Location | Basis | Reason |',
            '|------------|-------|--------|----------|------|----------|-------|--------|',
        )
        for (const item of observed.slice(0, 100)) {
            sections.push(
                `| ${escapeCell(item.repository)} | #${item.alertId} | ${escapeCell(item.source)} | ${escapeCell(item.severity)} | `
                + `${item.ruleId ? `\`${escapeCell(item.ruleId)}\`` : '—'} | `
                + `${item.locationPath ? `\`${escapeCell(item.locationPath)}\`` : '—'} | `
                + `${escapeCell(item.observedBasis.join(', '))} | ${escapeCell(item.observedReason)} |`,
            )
        }
        if (observed.length > 100) {
            sections.push('', `> 另有 ${observed.length - 100} 条 observe 未在 Markdown 列出（见 JSON 报告）。`)
        }
        sections.push('')
    }
}
