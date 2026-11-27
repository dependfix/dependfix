import { describe, expect, it } from 'vitest'
import { createMcpServer } from './index'

describe('createMcpServer（冒烟：9 tool 注册）', () => {
    it('registers the 8 expected tools', () => {
        const server = createMcpServer()
        // McpServer 实例的 _registeredTools 以工具名为键
        const registered = (server as unknown as { _registeredTools: Record<string, unknown> })._registeredTools
        const toolNames = Object.keys(registered).sort()
        expect(toolNames).toEqual([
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

    it('pnpm_audit 描述声明不需要 GitHub token（防客户端口径漂移）', () => {
        const server = createMcpServer()
        const registered = (server as unknown as { _registeredTools: Record<string, { description?: string }> })._registeredTools
        const description = registered.pnpm_audit.description ?? ''
        expect(description).toContain('不需要 GitHub token')
        expect(description).not.toContain('复用 GITHUB_TOKEN')
    })
})
