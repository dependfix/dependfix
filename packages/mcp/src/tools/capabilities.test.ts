import { describe, expect, it } from 'vitest'
import { getCapabilities } from './capabilities'

describe('getCapabilities（profile / 读写能力 / 平台配置）', () => {
    it('显式 local：可写，无本地执行错误', () => {
        const result = getCapabilities({ DEPENDFIX_MCP_PROFILE: 'local' })
        expect(result).toMatchObject({
            ok: true,
            profile: 'local',
            profileSource: 'explicit',
            backend: 'local',
            writeEnabled: true,
            localExecutionError: null,
        })
        expect(result.tools.localExecution).toContain('run_scan')
        expect(result.tools.platformOnly).toEqual(['get_run_logs'])
        expect(result.tools.read).not.toContain('get_run_logs')
    })

    it('显式 platform：只读，本地执行返回明确错误', () => {
        const result = getCapabilities({
            DEPENDFIX_MCP_PROFILE: 'platform',
            DEPENDFIX_PLATFORM_URL: 'https://dependfix.test/api/v1',
            DEPENDFIX_PLATFORM_API_KEY: 'dfk_secret',
        })
        expect(result).toMatchObject({
            ok: true,
            profile: 'platform',
            profileSource: 'explicit',
            backend: 'remote',
            writeEnabled: false,
            platform: { configured: true, url: 'https://dependfix.test' },
        })
        expect(result.localExecutionError).toContain('DEPENDFIX_MCP_PROFILE=local')
        expect(result.tools.platformOnly).toContain('get_run_logs')
        expect(result.tools.read).not.toContain('get_run_logs')
        expect(JSON.stringify(result)).not.toContain('dfk_secret')
    })

    it('兼容旧 DEPENDFIX_MCP_BACKEND=remote', () => {
        const result = getCapabilities({ DEPENDFIX_MCP_BACKEND: 'remote' })
        expect(result.profile).toBe('platform')
        expect(result.profileSource).toBe('legacy')
    })

    it('auto：URL + key 齐备才走 platform', () => {
        expect(getCapabilities({}).profile).toBe('local')
        expect(getCapabilities({ DEPENDFIX_PLATFORM_URL: 'https://x' }).profile).toBe('local')
        expect(getCapabilities({ DEPENDFIX_PLATFORM_URL: 'https://x', DEPENDFIX_PLATFORM_API_KEY: 'k' }).profile).toBe('platform')
    })

    it('非法显式 profile fail-closed 到 local 并给出 warning', () => {
        const result = getCapabilities({ DEPENDFIX_MCP_PROFILE: 'platformd' })
        expect(result.profile).toBe('local')
        expect(result.profileSource).toBe('invalid')
        expect(result.warning).toContain('platformd')
        expect(result.localExecutionError).toContain('platformd')
        expect(result.localExecutionError).toBe(result.warning)
        expect(result.writeEnabled).toBe(false)
    })
})
