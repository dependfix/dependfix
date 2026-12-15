import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { capabilitiesSchema, fetchAlertsSchema, getLastReportSchema, runScanSchema, fixDependencySchema, discoverReposSchema, cleanupBranchesSchema, historySchema, pnpmAuditSchema, getRunLogsSchema } from './tools/schemas'
import { fetchAlerts } from './tools/fetch-alerts'
import { getLastReport } from './tools/get-last-report'
import { runScan } from './tools/run-scan'
import { fixDependency } from './tools/fix-dependency'
import { discoverRepos } from './tools/discover-repos'
import { cleanupBranches } from './tools/cleanup-branches'
import { getHistory } from './tools/history'
import { pnpmAudit } from './tools/pnpm-audit.tool'
import { getRunLogs } from './tools/get-run-logs'
import { getCapabilities } from './tools/capabilities'

/**
 * dependfix MCP Server：向 AI 助手暴露 10 个 tool。
 * - capabilities（meta）：查询当前 profile / 读写工具 / 平台配置
 * - fetch_alerts（platform/local）：拉取 Dependabot / Code Scanning 告警
 * - get_last_report（platform/local）：读取最近一次运行报告（归档 summary.json 优先，顶层 *.json 兜底）
 * - run_scan（local）：执行扫描/修复（默认 report-only；支持 AI 研判透传）
 * - fix_dependency（local）：修复单个依赖（override / direct / lockfile）
 * - discover_repos（platform/local）：按 owner / org 自动发现仓库
 * - cleanup_branches（local）：清理已合并/已关闭的 dependfix 分支（非交互）
 * - history（platform/local）：查询仓库历史运行摘要
 * - pnpm_audit（local）：本地 pnpm audit 回退数据源
 * - get_run_logs（platform）：读取平台侧单次运行日志
 * 凭据从 GITHUB_TOKEN 环境变量读取（mcp-server.md §4.3）；platform profile 另读平台 URL / key。
 */
export const createMcpServer = (): McpServer => {
    const discoverDescription = '[platform/local] 按 owner / org 自动发现仓库；platform 后端降级为平台已纳管仓库列表（忽略 topics / include / exclude / probe_dependabot，仅保留 max_repos），只读'
    const server = new McpServer({
        name: 'dependfix',
        version: '0.1.0',
    })

    server.registerTool(
        'capabilities',
        {
            description: '[meta] 查询当前 MCP 能力面（profile / 读写工具 / 平台配置；不含凭据）',
            inputSchema: capabilitiesSchema,
        },
        async () => {
            const result = getCapabilities()
            return {
                content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
            }
        },
    )

    server.registerTool(
        'fetch_alerts',
        {
            description: '[platform/local] 拉取指定仓库的 Dependabot 安全告警（可选并行 Code Scanning，只读）',
            inputSchema: fetchAlertsSchema,
        },
        async (input) => {
            const result = await fetchAlerts(input)
            return {
                content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
            }
        },
    )

    server.registerTool(
        'get_last_report',
        {
            description: '[platform/local] 读取最近一次运行报告（只读）：优先归档布局 YYYY-MM/<runId>/summary.json，其次顶层 *.json；趋势索引 index.json 不会作为运行报告返回',
            inputSchema: getLastReportSchema,
        },
        async () => {
            const result = await getLastReport()
            return {
                content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
            }
        },
    )

    server.registerTool(
        'run_scan',
        {
            description: '[local] 对目标仓库执行 dependfix 扫描并修复（默认 report-only；fix / fix-and-pr 在隔离临时目录 clone 目标仓库执行，fix 本地提交不保留、持久交付用 fix-and-pr；支持 code-scanning / AI 研判等参数；platform profile 下拒绝）',
            inputSchema: runScanSchema,
        },
        async (input) => {
            const result = await runScan(input)
            return {
                content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
            }
        },
    )

    server.registerTool(
        'fix_dependency',
        {
            description: '[local] 修复单个依赖或 lockfile（override / direct / lockfile；需要本地已 clone 仓库目录；platform profile 下拒绝）',
            inputSchema: fixDependencySchema,
        },
        async (input) => {
            const result = await fixDependency(input)
            return {
                content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
            }
        },
    )

    server.registerTool(
        'discover_repos',
        {
            description: discoverDescription,
            inputSchema: discoverReposSchema,
        },
        async (input) => {
            const result = await discoverRepos(input)
            return {
                content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
            }
        },
    )

    server.registerTool(
        'cleanup_branches',
        {
            description: '[local] 清理已合并/已关闭的 dependfix 分支（非交互；只删 dependfix/ 前缀且 merged/closed，绝不触碰 open PR 分支；platform profile 下拒绝）',
            inputSchema: cleanupBranchesSchema,
        },
        async (input) => {
            const result = await cleanupBranches(input)
            return {
                content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
            }
        },
    )

    server.registerTool(
        'history',
        {
            description: '[platform/local] 查询指定仓库的历史运行摘要（倒序时间，只读）',
            inputSchema: historySchema,
        },
        async (input) => {
            const result = await getHistory(input)
            return {
                content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
            }
        },
    )

    server.registerTool(
        'get_run_logs',
        {
            description: '[platform] 读取平台侧单次运行日志（grouped 聚合 / raw 原始；仅 platform profile）',
            inputSchema: getRunLogsSchema,
        },
        async (input) => {
            const result = await getRunLogs(input)
            return {
                content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
            }
        },
    )

    server.registerTool(
        'pnpm_audit',
        {
            description: '[local] 本地 pnpm audit 回退数据源（不需要 GitHub token；audit 失败硬返回错误；platform profile 下拒绝）',
            inputSchema: pnpmAuditSchema,
        },
        async (input) => {
            const result = await pnpmAudit(input)
            return {
                content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
            }
        },
    )

    return server
}

/** 连接 stdio 传输（bin 入口调用） */
export const connectStdio = async (): Promise<void> => {
    const server = createMcpServer()
    const transport = new StdioServerTransport()
    await server.connect(transport)
}
