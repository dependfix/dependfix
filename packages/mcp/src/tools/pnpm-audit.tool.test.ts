import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * packages/mcp/src/tools/pnpm-audit.tool.test.ts
 *
 * pnpmAudit MCP tool 测试覆盖：
 * - 成功返回：ok=true + count + workDir + repository + alerts
 * - 无 token 回退：未配置 GITHUB_TOKEN 时仍走本地 audit（不需要 GitHub token）
 * - 失败返回：ok=false + error（toToolError 模板，audit 自身失败硬失败）
 */

const { mockFetchPnpmAuditAlerts } = vi.hoisted(() => ({
    mockFetchPnpmAuditAlerts: vi.fn(),
}))

vi.mock('@dependfix/engine', () => ({
    fetchPnpmAuditAlerts: mockFetchPnpmAuditAlerts,
}))

import { pnpmAudit } from './pnpm-audit.tool'

const sampleNormalizedAlert = {
    id: 123456,
    severity: 'high',
    packageName: 'lodash',
    manifestPath: 'package.json',
    recommendedVersion: '4.17.21',
    fixable: true,
    htmlUrl: 'https://github.com/example/repo/security/dependabot/1',
    summary: 'Prototype Pollution in lodash',
}

describe('pnpmAudit MCP tool', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        vi.unstubAllEnvs()
        delete process.env.DEPENDFIX_MCP_PROFILE
    })

    afterEach(() => {
        vi.unstubAllEnvs()
        vi.restoreAllMocks()
        delete process.env.DEPENDFIX_MCP_PROFILE
    })

    it('platform profile 下拒绝本地执行', async () => {
        process.env.DEPENDFIX_MCP_PROFILE = 'platform'
        const result = await pnpmAudit({ workDir: '/repo', repository: 'owner/repo' })
        expect(result.ok).toBe(false)
        expect((result as { error: string }).error).toContain('platform profile')
    })

    it('returns ok=true with normalized alerts on success', async () => {
        mockFetchPnpmAuditAlerts.mockResolvedValue([sampleNormalizedAlert])

        const result = await pnpmAudit({ workDir: '/repo', repository: 'owner/repo' })

        expect(result).toEqual({
            ok: true,
            count: 1,
            workDir: '/repo',
            repository: 'owner/repo',
            alerts: [
                {
                    id: 123456,
                    severity: 'high',
                    packageName: 'lodash',
                    manifestPath: 'package.json',
                    recommendedVersion: '4.17.21',
                    fixable: true,
                    htmlUrl: 'https://github.com/example/repo/security/dependabot/1',
                    summary: 'Prototype Pollution in lodash',
                },
            ],
        })
        expect(mockFetchPnpmAuditAlerts).toHaveBeenCalledWith({
            workDir: '/repo',
            repository: 'owner/repo',
        })
    })

    it('returns ok=true with count=0 when no vulnerabilities', async () => {
        mockFetchPnpmAuditAlerts.mockResolvedValue([])

        const result = await pnpmAudit({ workDir: '/repo', repository: 'owner/repo' })

        expect(result.ok).toBe(true)
        if (result.ok) {
            expect(result.count).toBe(0)
            expect(result.alerts).toEqual([])
            expect(result.workDir).toBe('/repo')
            expect(result.repository).toBe('owner/repo')
        }
    })

    it('succeeds without GITHUB_TOKEN（本地回退不需要 GitHub 凭据，返回结构与有 token 时一致）', async () => {
        vi.stubEnv('GITHUB_TOKEN', '')
        mockFetchPnpmAuditAlerts.mockResolvedValue([sampleNormalizedAlert])

        const result = await pnpmAudit({ workDir: '/repo', repository: 'owner/repo' })

        expect(result).toEqual({
            ok: true,
            count: 1,
            workDir: '/repo',
            repository: 'owner/repo',
            alerts: [
                {
                    id: 123456,
                    severity: 'high',
                    packageName: 'lodash',
                    manifestPath: 'package.json',
                    recommendedVersion: '4.17.21',
                    fixable: true,
                    htmlUrl: 'https://github.com/example/repo/security/dependabot/1',
                    summary: 'Prototype Pollution in lodash',
                },
            ],
        })
        expect(mockFetchPnpmAuditAlerts).toHaveBeenCalledTimes(1)
    })

    it('returns ok=false when pnpm audit fails (toToolError wraps Error)', async () => {
        mockFetchPnpmAuditAlerts.mockRejectedValue(new Error('pnpm audit failed: lockfile missing'))

        const result = await pnpmAudit({ workDir: '/repo', repository: 'owner/repo' })

        expect(result).toEqual({
            ok: false,
            error: 'pnpm audit failed: lockfile missing',
        })
    })

    it('returns ok=false when pnpm audit throws non-Error (toToolError converts to string)', async () => {
        mockFetchPnpmAuditAlerts.mockRejectedValue('plain string error')

        const result = await pnpmAudit({ workDir: '/repo', repository: 'owner/repo' })

        expect(result).toEqual({
            ok: false,
            error: 'plain string error',
        })
    })

    it('passes workDir and repository through to fetchPnpmAuditAlerts', async () => {
        mockFetchPnpmAuditAlerts.mockResolvedValue([])

        await pnpmAudit({ workDir: '/custom/work/dir', repository: 'custom-org/custom-repo' })

        expect(mockFetchPnpmAuditAlerts).toHaveBeenCalledWith({
            workDir: '/custom/work/dir',
            repository: 'custom-org/custom-repo',
        })
    })

    it('handles multiple alerts correctly', async () => {
        mockFetchPnpmAuditAlerts.mockResolvedValue([
            sampleNormalizedAlert,
            { ...sampleNormalizedAlert, id: 789012, packageName: 'minimatch', summary: 'ReDoS in minimatch' },
        ])

        const result = await pnpmAudit({ workDir: '/repo', repository: 'owner/repo' })

        expect(result.ok).toBe(true)
        if (result.ok) {
            expect(result.count).toBe(2)
            expect(result.alerts).toHaveLength(2)
            expect(result.alerts[1].packageName).toBe('minimatch')
        }
    })
})
