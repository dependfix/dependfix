import { describe, expect, it } from 'vitest'
import { createMcpServer } from './index'

describe('createMcpServer（冒烟：10 tool 注册）', () => {
    it('registers the 10 expected tools', () => {
        const server = createMcpServer()
        // McpServer 实例的 _registeredTools 以工具名为键
        const registered = (server as unknown as { _registeredTools: Record<string, unknown> })._registeredTools
        const toolNames = Object.keys(registered).sort()
        expect(toolNames).toEqual([
            'capabilities',
            'cleanup_branches',
            'discover_repos',
            'fetch_alerts',
            'fix_dependency',
            'get_last_report',
            'get_run_logs',
            'history',
            'pnpm_audit',
            'run_scan',
        ])
    })

    it('描述带本地 / 平台能力面标注', () => {
        const server = createMcpServer()
        const registered = (server as unknown as { _registeredTools: Record<string, { description?: string }> })._registeredTools
        expect(registered.capabilities.description).toContain('[meta]')
        expect(registered.run_scan.description).toContain('[local]')
        expect(registered.fix_dependency.description).toContain('[local]')
        expect(registered.cleanup_branches.description).toContain('[local]')
        expect(registered.pnpm_audit.description).toContain('[local]')
        expect(registered.get_run_logs.description).toContain('[platform]')
        expect(registered.fetch_alerts.description).toContain('[platform/local]')
    })

    it('pnpm_audit 描述声明不需要 GitHub token（防客户端口径漂移）', () => {
        const server = createMcpServer()
        const registered = (server as unknown as { _registeredTools: Record<string, { description?: string }> })._registeredTools
        const description = registered.pnpm_audit.description ?? ''
        expect(description).toContain('不需要 GitHub token')
        expect(description).not.toContain('复用 GITHUB_TOKEN')
    })
})
