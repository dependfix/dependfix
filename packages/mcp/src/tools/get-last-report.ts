import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { platformErrorToTool, platformGet, resolveBackend } from '../platform'
import { toToolError } from './errors'

/** `get_last_report` 返回结构 */
export type GetLastReportResult =
    | { ok: true, file: string, report: unknown, source?: 'platform' }
    | { ok: false, error: string }

/** 归档布局的月份目录（`dependfix-reports/YYYY-MM/<runId>/summary.json`）。 */
const REPORT_MONTH_DIR = /^\d{4}-\d{2}$/
const SUMMARY_FILE = 'summary.json'
/** 趋势索引不是运行报告：两种布局下都要跳过。 */
const TREND_INDEX_FILE = 'index.json'

interface ArchivedReport {
    month: string
    runId: string
    /** 相对报告目录的路径（返回给调用方定位用） */
    file: string
    /** 绝对 / 相对报告目录的磁盘路径 */
    path: string
}

/** 收集归档布局下的 `summary.json`（只认 `YYYY-MM/<runId>/summary.json` 两层）。 */
const collectArchivedReports = (reportDir: string): ArchivedReport[] => {
    const archived: ArchivedReport[] = []
    for (const monthEntry of readdirSync(reportDir, { withFileTypes: true })) {
        if (!monthEntry.isDirectory() || !REPORT_MONTH_DIR.test(monthEntry.name)) {
            continue
        }
        const monthDir = join(reportDir, monthEntry.name)
        for (const runEntry of readdirSync(monthDir, { withFileTypes: true })) {
            if (!runEntry.isDirectory()) {
                continue
            }
            const relative = `${monthEntry.name}/${runEntry.name}/${SUMMARY_FILE}`
            const fullPath = join(reportDir, relative)
            if (!existsSync(fullPath)) {
                continue
            }
            archived.push({ month: monthEntry.name, runId: runEntry.name, file: relative, path: fullPath })
        }
    }
    return archived
}

/**
 * 归档布局的先后顺序：先比月份目录，再比 runId。
 * runId 形如 `dependfix-<Date.now().toString(36)>-<随机后缀>`（当前纪元下时间戳段固定 8 位），
 * 因此前缀字典序与时间序一致；同一毫秒内的随机后缀不保证有序，取到哪一条都属「最近一次」的合理近似。
 * 这里只做字符串比较，不解析数值。
 */
const compareArchived = (left: ArchivedReport, right: ArchivedReport): number => {
    if (left.month !== right.month) {
        return left.month < right.month ? -1 : 1
    }
    if (left.runId === right.runId) {
        return 0
    }
    return left.runId < right.runId ? -1 : 1
}

/** 顶层平铺布局的兜底：`dependfix-report-*.json` 等历史产物，按文件名排序取末项。 */
const findFlatReport = (reportDir: string): string | undefined => readdirSync(reportDir)
    .filter((name) => name.endsWith('.json') && name !== TREND_INDEX_FILE)
    .sort()
    .at(-1)

/**
 * `get_last_report`：读取最近一次 JSON 报告（只读）。
 * 报告目录默认为 `./dependfix-reports`（可用 `DEPENDFIX_MCP_REPORT_DIR` 覆盖）。
 *
 * 取数顺序（报告归档布局见 quick-start 文档）：
 * 1. 归档布局 `YYYY-MM/<runId>/summary.json`：按 `(YYYY-MM, runId)` 取最大，跳过趋势索引 `index.json`；
 * 2. 顶层平铺 `*.json`：向后兼容早期产物；
 * 3. 两者都没有时报错，不把索引文件当成运行报告返回。
 */
export const getLastReport = async (): Promise<GetLastReportResult> => {
    if (resolveBackend() === 'remote') {
        return getLastReportRemote()
    }
    const reportDir = process.env.DEPENDFIX_MCP_REPORT_DIR ?? './dependfix-reports'
    try {
        const entries = readdirSync(reportDir, { withFileTypes: true })
        if (entries.length === 0) {
            return { ok: false, error: `未找到报告（目录 ${reportDir} 为空）` }
        }
        const latestArchived = collectArchivedReports(reportDir).sort(compareArchived).at(-1)
        if (latestArchived) {
            const content = readFileSync(latestArchived.path, 'utf-8')
            return {
                ok: true,
                file: latestArchived.file,
                report: JSON.parse(content),
            }
        }
        const flat = findFlatReport(reportDir)
        if (!flat) {
            return { ok: false, error: `未找到报告（目录 ${reportDir} 下没有 summary.json 或顶层 *.json）` }
        }
        const content = readFileSync(join(reportDir, flat), 'utf-8')
        return {
            ok: true,
            file: flat,
            report: JSON.parse(content),
        }
    } catch (error) {
        return toToolError(error)
    }
}

const getLastReportRemote = async (): Promise<GetLastReportResult> => {
    try {
        const latest = await platformGet<{ items: Array<{ id: string }>, total: number }>('/api/v1/runs', { pageSize: 1 })
        const runId = latest.items[0]?.id
        if (!runId) {
            return { ok: false, error: '平台暂无运行记录' }
        }
        const detail = await platformGet<Record<string, unknown>>(`/api/v1/runs/${encodeURIComponent(runId)}`)
        return {
            ok: true,
            file: `platform://runs/${runId}`,
            report: detail,
            source: 'platform',
        }
    } catch (error) {
        return platformErrorToTool(error)
    }
}
