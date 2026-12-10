import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { getLastReport } from './get-last-report'

/** 在临时目录下按相对路径写文件（自动建父目录）。 */
const writeReport = (root: string, relative: string, payload: unknown): void => {
    const fullPath = join(root, relative)
    mkdirSync(join(fullPath, '..'), { recursive: true })
    writeFileSync(fullPath, typeof payload === 'string' ? payload : JSON.stringify(payload))
}

/** 以指定报告目录执行一次 getLastReport（env 还原在 finally）。 */
const withReportDir = async <T>(dir: string, run: () => Promise<T>): Promise<T> => {
    const original = process.env.DEPENDFIX_MCP_REPORT_DIR
    process.env.DEPENDFIX_MCP_REPORT_DIR = dir
    try {
        return await run()
    } finally {
        if (original === undefined) {
            delete process.env.DEPENDFIX_MCP_REPORT_DIR
        } else {
            process.env.DEPENDFIX_MCP_REPORT_DIR = original
        }
    }
}

describe('getLastReport', () => {
    it('returns latest JSON report sorted by filename', async () => {
        const dir = mkdtempSync(join(tmpdir(), 'dependfix-mcp-report-'))
        writeReport(dir, 'dependfix-report-20260808-010000-run-older.json', { runId: 'older' })
        writeReport(dir, 'dependfix-report-20260808-020000-run-newer.json', { runId: 'newer' })

        const result = await withReportDir(dir, getLastReport)
        expect(result.ok).toBe(true)
        const report = (result as { report: { runId: string } }).report
        expect(report.runId).toBe('newer')
    })

    it('归档布局按 (YYYY-MM, runId) 取最近的 summary.json，不返回趋势索引 index.json', async () => {
        const dir = mkdtempSync(join(tmpdir(), 'dependfix-mcp-archive-'))
        /* 顶层趋势索引：内容与运行报告同形，最容易误选 */
        writeReport(dir, 'index.json', { runId: 'trend-index' })
        writeReport(dir, '2026-08/19b1c2d3e4f5a001/summary.json', { runId: 'august' })
        writeReport(dir, '2026-09/19b1c2d3e4f5a001/summary.json', { runId: 'september-first' })
        writeReport(dir, '2026-09/19b1c2d3e4f5a002/summary.json', { runId: 'september-second' })
        /* 反例夹具（钉死「只取 summary.json」）：
           - a003（runId 最大、更新）目录里只有 `zzz-summary.json`：同时覆盖「按后缀宽松匹配」与
             「取 run 目录任意 json」两类退化（都会落到这条更"新"的非法样本）；
           - a002 目录内的单仓库报告（真实归档里与 `{owner}-{repo}.json` 同形）：覆盖「只看某个
             run 目录并取首个 json」的子变体；2026-10 只有 `logs.txt` 的目录补「目录内无摘要」这一层。
           正确实现必须跳过 a003、选中 a002/summary.json。 */
        writeReport(dir, '2026-09/19b1c2d3e4f5a002/acme-web-app.json', { runId: 'per-repo-report' })
        writeReport(dir, '2026-09/19b1c2d3e4f5a003/zzz-summary.json', { runId: 'not-summary-name' })
        /* 同月内没有 summary.json 的运行目录（中断产物）不应被选中 */
        writeReport(dir, '2026-10/19b1c2d3e4f5a001/logs.txt', 'not a report')

        const result = await withReportDir(dir, getLastReport)
        expect(result.ok).toBe(true)
        const body = result as { file: string, report: { runId: string } }
        expect(body.file).toBe('2026-09/19b1c2d3e4f5a002/summary.json')
        expect(body.report.runId).toBe('september-second')
    })

    it('归档布局优先于顶层平铺报告（后者仅作向后兼容兜底）', async () => {
        const dir = mkdtempSync(join(tmpdir(), 'dependfix-mcp-mixed-'))
        writeReport(dir, 'dependfix-report-20261231-235959-run-flat.json', { runId: 'flat' })
        writeReport(dir, '2026-08/19b1c2d3e4f5a001/summary.json', { runId: 'archived' })

        const result = await withReportDir(dir, getLastReport)
        expect(result.ok).toBe(true)
        const body = result as { file: string, report: { runId: string } }
        expect(body.file).toBe('2026-08/19b1c2d3e4f5a001/summary.json')
        expect(body.report.runId).toBe('archived')
    })

    it('只有非 YYYY-MM 子目录时回退顶层平铺扫描', async () => {
        const dir = mkdtempSync(join(tmpdir(), 'dependfix-mcp-fallback-'))
        writeReport(dir, 'latest/2026-08/19b1c2d3e4f5a001/summary.json', { runId: 'nested-too-deep' })
        writeReport(dir, 'dependfix-report-20260808-020000-run-newer.json', { runId: 'newer' })

        const result = await withReportDir(dir, getLastReport)
        expect(result.ok).toBe(true)
        const body = result as { file: string, report: { runId: string } }
        expect(body.file).toBe('dependfix-report-20260808-020000-run-newer.json')
        expect(body.report.runId).toBe('newer')
    })

    it('只有趋势索引时返回未找到报告（不把 index.json 当运行报告）', async () => {
        const dir = mkdtempSync(join(tmpdir(), 'dependfix-mcp-index-only-'))
        writeReport(dir, 'index.json', { runId: 'trend-index' })

        const result = await withReportDir(dir, getLastReport)
        expect(result.ok).toBe(false)
        expect((result as { error: string }).error).toContain('没有 summary.json')
    })

    it('归档 summary.json 非法 JSON 时走既有错误语义', async () => {
        const dir = mkdtempSync(join(tmpdir(), 'dependfix-mcp-invalid-'))
        writeReport(dir, '2026-09/19b1c2d3e4f5a001/summary.json', '{ not json')

        const result = await withReportDir(dir, getLastReport)
        expect(result.ok).toBe(false)
        expect((result as { error: string }).error.length).toBeGreaterThan(0)
    })

    it('returns error when report dir is empty', async () => {
        const dir = mkdtempSync(join(tmpdir(), 'dependfix-mcp-empty-'))
        const result = await withReportDir(dir, getLastReport)
        expect(result.ok).toBe(false)
        expect((result as { error: string }).error).toContain('为空')
    })
})
