import { localProfileError, resolveProfile, type McpBackend, type McpProfile, type McpProfileSource } from '../platform'

/** `capabilities` 返回结构：让客户端在调用前判断 profile / 读写能力 / 平台配置。 */
export interface CapabilitiesResult {
    ok: true
    profile: McpProfile
    profileSource: McpProfileSource
    backend: McpBackend
    warning: string | null
    writeEnabled: boolean
    platform: {
        configured: boolean
        url: string | null
    }
    tools: {
        read: string[]
        /** 仅 platform profile 可用的读工具（local 下明确报错）。 */
        platformOnly: string[]
        localExecution: string[]
    }
    localExecutionError: string | null
}

const maskPlatformUrl = (raw: string | undefined): string | null => {
    const value = raw?.trim()
    if (!value) {
        return null
    }
    try {
        return new URL(value).origin
    } catch {
        return null
    }
}

/**
 * `capabilities`：返回当前能力面（profile / 读写工具 / 平台配置）。
 *
 * 不返回平台 key；URL 只保留 origin，避免路径 / query 泄露。
 * `profile` 由 `resolveProfile()` 统一解析，与各 tool 的实际行为同源。
 */
export const getCapabilities = (env: NodeJS.ProcessEnv = process.env): CapabilitiesResult => {
    const resolved = resolveProfile(env)
    const platformConfigured = Boolean(env.DEPENDFIX_PLATFORM_URL?.trim() && env.DEPENDFIX_PLATFORM_API_KEY?.trim())
    const executionError = localProfileError(env)
    return {
        ok: true,
        profile: resolved.profile,
        profileSource: resolved.source,
        backend: resolved.profile === 'platform' ? 'remote' : 'local',
        warning: resolved.warning,
        writeEnabled: resolved.profile === 'local' && executionError === null,
        platform: {
            configured: platformConfigured,
            url: maskPlatformUrl(env.DEPENDFIX_PLATFORM_URL),
        },
        tools: {
            read: ['fetch_alerts', 'discover_repos', 'history', 'get_last_report'],
            platformOnly: ['get_run_logs'],
            localExecution: ['run_scan', 'fix_dependency', 'cleanup_branches', 'pnpm_audit'],
        },
        localExecutionError: executionError,
    }
}
