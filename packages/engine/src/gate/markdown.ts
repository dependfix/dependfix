import { MAX_REPORT_ALERTS_PER_SECTION, type GateAlertRecord, type GateReportV1 } from './types'

const MAX_CELL_LENGTH = 300

/** 清理控制字符并转义 Markdown 表格 / HTML / 链接 / 自动链接 / 代码语法（不可信文本输出前必须经过）。 */
export function escapeMarkdownCell(value: unknown, maxLength = MAX_CELL_LENGTH): string {
    const raw = typeof value === 'string' ? value : String(value ?? '')
    let stripped = ''
    for (const char of raw) {
        const code = char.codePointAt(0) ?? 0
        stripped += code <= 0x1F || (code >= 0x7F && code <= 0x9F) ? ' ' : char
    }
    const cleaned = stripped.replace(/\s+/g, ' ').trim()
    const chars = Array.from(cleaned)
    const truncated = chars.length > maxLength ? `${chars.slice(0, maxLength - 1).join('')}…` : cleaned
    return truncated
        .replace(/\\/g, '\\\\')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/\|/g, '\\|')
        .replace(/\[/g, '\\[')
        .replace(/\]/g, '\\]')
        .replace(/\(/g, '\\(')
        .replace(/\)/g, '\\)')
        .replace(/`/g, '\\`')
        .replace(/@/g, '\\@')
        .replace(/:\/\//g, ':\\/\\/')
        .replace(/www\./gi, 'www\\.')
}

function inline(value: unknown, maxLength = MAX_CELL_LENGTH): string {
    return escapeMarkdownCell(value, maxLength)
}

function table(headers: string[], rows: string[][]): string[] {
    const lines = [
        `| ${headers.join(' | ')} |`,
        `| ${headers.map(() => ':--').join(' | ')} |`,
    ]
    for (const row of rows) {
        lines.push(`| ${row.join(' | ')} |`)
    }
    return lines
}

function alertRows(records: GateAlertRecord[]): string[][] {
    return records.map((record) => [
        inline(record.source),
        inline(record.id),
        record.alertNumber !== undefined ? String(record.alertNumber) : '—',
        inline(record.state ?? '—'),
        inline(record.severity),
        inline(record.packageName ?? record.ruleId ?? '—'),
        inline(record.locationPath ?? '—'),
        inline(record.waiverId ?? '—'),
        inline(record.category ?? '—'),
        inline(record.expiresAt ?? '—'),
    ])
}

const ALERT_HEADERS = ['来源', '标识', '告警编号', '状态', '级别', '包 / 规则', '位置', '豁免 ID', '分类', '到期']
const OBSERVED_HEADERS = ['来源', '标识', '告警编号', '状态', '级别', '规则', '位置', '判定依据']

function observedRows(records: GateAlertRecord[]): string[][] {
    return records.map((record) => [
        inline(record.source),
        inline(record.id),
        record.alertNumber !== undefined ? String(record.alertNumber) : '—',
        inline(record.state ?? '—'),
        inline(record.severity),
        inline(record.ruleId ?? '—'),
        inline(record.locationPath ?? '—'),
        inline(record.observedReason ?? record.observedBasis?.join(', ') ?? '—'),
    ])
}

/** 渲染 Gate Markdown 报告（不输出 token / 请求头 / 原始 API 响应）。 */
export function renderGateMarkdown(report: GateReportV1): string {
    const lines: string[] = []
    lines.push(`# dependfix gate 报告：${inline(report.repository, 200)}`)
    lines.push('')
    lines.push(`- 结论：**${inline(report.decision)}**（exit ${report.exitCode}）`)
    lines.push(`- Profile：${inline(report.profile)}；fail-on：${inline(report.failOn)}；Code Scanning：${report.codeScanningEnabled ? '启用' : '跳过（仅非 release 允许）'}`)
    lines.push(`- 采集时间：${inline(report.generatedAt, 64)}；工具版本：${inline(report.toolVersion, 64)}`)
    if (report.commit) {
        lines.push(`- Commit：${inline(report.commit, 64)}`)
    }
    if (report.releaseAuthorization) {
        const auth = report.releaseAuthorization
        lines.push(`- 受控 release repo-v1 授权：${inline(auth.authorizedBy)}（${inline(auth.authorizedAt, 32)}）`)
        lines.push(`  - 授权依据：${inline(auth.authorizationRef, 240)}`)
        lines.push(`  - 审计记录：${inline(auth.auditRecord, 240)}`)
    }
    lines.push(`- 统计摘要：${inline(report.summaryText, 500)}`)
    lines.push('')

    lines.push('## 数据源')
    if (report.sources.length === 0) {
        lines.push('无数据源记录。')
    } else {
        lines.push(...table(
            ['来源', '状态', 'state', '详情', '页数', '请求数'],
            report.sources.map((source) => [
                inline(source.name),
                inline(source.kind),
                inline(source.state),
                inline(source.detail, 240),
                source.pages !== undefined ? String(source.pages) : '—',
                source.requests !== undefined ? String(source.requests) : '—',
            ]),
        ))
    }
    lines.push('')

    lines.push('## 计数')
    const countRows: [string, string | number][] = [
        ['openAlertsRaw', report.counts.openAlertsRaw],
        ['dismissedAlertsRaw', report.counts.dismissedAlertsRaw],
        ['inScopeAlerts', report.counts.inScopeAlerts],
        ['alertsFound', report.counts.alertsFound],
        ['alertsWaived', report.counts.alertsWaived],
        ['effectiveUnfixed', report.counts.effectiveUnfixed],
        ['alertsBlocking', report.counts.alertsBlocking],
        ['expiredWaiverEntries', report.counts.expiredWaiverEntries],
        ['reExposedAlerts', report.counts.reExposedAlerts],
        ['invalidWaiverFiles', report.counts.invalidWaiverFiles],
        ['invalidWaiverEntries', report.counts.invalidWaiverEntries],
        ['duplicateWaiverMatches', report.counts.duplicateWaiverMatches],
        ['unusedWaiverEntries', report.counts.unusedWaiverEntries],
        ['reviewDueEntries', report.counts.reviewDueEntries],
    ]
    if (report.counts.observedAlerts !== undefined) {
        countRows.push(['observedAlerts', report.counts.observedAlerts])
    }
    if (report.counts.observedOutOfScope !== undefined) {
        countRows.push(['observedOutOfScope', report.counts.observedOutOfScope])
    }
    if (report.counts.newAlerts !== undefined) {
        countRows.push(['newAlerts', report.counts.newAlerts])
    }
    if (report.counts.waiverFileDigest) {
        countRows.push(['waiverFileDigest', report.counts.waiverFileDigest])
    }
    lines.push(...table(['指标', '值'], countRows.map(([key, value]) => [inline(key), inline(value, 80)])))
    lines.push('')
    lines.push(`严重级别统计：critical ${report.alertsBySeverity.critical} / high ${report.alertsBySeverity.high} / medium ${report.alertsBySeverity.medium} / low ${report.alertsBySeverity.low} / unknown ${report.alertsBySeverity.unknown}`)
    lines.push('')

    const sections: [string, GateAlertRecord[]][] = [
        ['阻断 / 未豁免告警（blocking）', report.alerts.blocking],
        ['已豁免告警（waived）', report.alerts.waived],
        ['复审即将到期告警（reviewDue）', report.alerts.reviewDue],
        ['范围外 observe 告警（observed，非豁免）', report.alerts.observed],
        ['非阻断告警（nonBlocking）', report.alerts.nonBlocking],
    ]
    for (const [title, records] of sections) {
        lines.push(`## ${title}（${records.length}）`)
        if (records.length === 0) {
            lines.push('无。')
        } else if (title.includes('observed')) {
            lines.push(...table(OBSERVED_HEADERS, observedRows(records)))
        } else {
            lines.push(...table(ALERT_HEADERS, alertRows(records)))
        }
        lines.push('')
    }
    if (report.alerts.truncated) {
        lines.push(`> 注意：告警列表已按每段 ${MAX_REPORT_ALERTS_PER_SECTION} 条截断；计数（counts）不受截断影响。`)
        lines.push('')
    }

    lines.push('## 豁免台账健康度')
    const waiver = report.waiver
    lines.push(`- 来源：${inline(waiver.source)}${waiver.legacyFormat ? `（legacy-format: ${inline(waiver.legacyFormat)}）` : ''}`)
    lines.push(`- 路径：${waiver.paths.length > 0 ? waiver.paths.map((item) => inline(item)).join('、') : '—'}`)
    lines.push(`- 存在：${waiver.present ? '是' : '否'}；有效条目：${waiver.validEntries}；无效条目：${waiver.invalidEntries}`)
    if (waiver.digest) {
        lines.push(`- Digest：${inline(waiver.digest, 80)}`)
    }
    if (waiver.files.length > 0) {
        lines.push(...table(
            ['文件', '状态', 'Digest', '错误'],
            waiver.files.map((file) => [
                inline(file.path),
                inline(file.status),
                inline(file.digest ?? '—', 80),
                inline(file.errors?.join('; ') ?? '—', 240),
            ]),
        ))
    }
    lines.push('')

    lines.push('## 错误与告警')
    if (report.errors.length === 0 && report.warnings.length === 0) {
        lines.push('无。')
    } else {
        for (const error of report.errors) {
            lines.push(`- ERROR：${inline(error, 400)}`)
        }
        for (const warning of report.warnings) {
            lines.push(`- WARN：${inline(warning, 400)}`)
        }
    }
    lines.push('')
    lines.push('> 说明：本报告只读生成，不调用修复 / 建 PR / dismiss / 写 API；legacy-release 仅回放旧门禁台账且旧门禁仍为权威；release profile 默认不启用 repo-v1，仅在显式受控授权（`--release-repo-v1` + 审批 / 审计元数据）时使用 `repo-v1`；Secret Scanning 不在 v1 范围；test-only observe 为固定内置范围外观察规则，非豁免、不写入豁免文件、不改变告警状态。')
    lines.push('')
    return lines.join('\n')
}
