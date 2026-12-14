/**
 * 平台 profile 选择与 HTTP 客户端（设计稿 §7）。
 *
 * 能力面（2026-12-14）：
 * - 首选 `DEPENDFIX_MCP_PROFILE=local|platform`；显式 profile 不再让 platform 配置隐式决定本地执行。
 * - 兼容 `DEPENDFIX_MCP_BACKEND=local|remote|auto`（旧配置；remote → platform，local → local）。
 * - 两者都未设置时 auto：`DEPENDFIX_PLATFORM_URL` + `DEPENDFIX_PLATFORM_API_KEY` 齐备 → platform，否则 local。
 * - `platform` profile 只读；本地执行 tool 由 `localProfileError()` 明确拒绝（不再静默本地执行）。
 * - 401 / 403 / 404 / 429 / 5xx 统一抛 `PlatformHttpError`，由各 tool 转成结构化错误；
 *   **不静默降级到 local**（数据源切换会造成口径混淆）
 */

export type McpBackend = 'local' | 'remote'

/** MCP 能力面 profile：local = 本地执行；platform = 平台只读。 */
export type McpProfile = 'local' | 'platform'

/** profile 来源：显式 / 旧配置兼容 / auto 推断 / 非法显式值降级。 */
export type McpProfileSource = 'explicit' | 'legacy' | 'auto' | 'invalid'

export interface ResolvedProfile {
    profile: McpProfile
    source: McpProfileSource
    /** 非法 `DEPENDFIX_MCP_PROFILE` 等需要向调用方提示的降级说明。 */
    warning: string | null
}

export interface PlatformConfig {
    url: string
    apiKey: string
}

export class PlatformHttpError extends Error {
    readonly status: number
    readonly code: string | null
    readonly retryAfter: string | null

    constructor(message: string, status: number, code: string | null = null, retryAfter: string | null = null) {
        super(message)
        this.name = 'PlatformHttpError'
        this.status = status
        this.code = code
        this.retryAfter = retryAfter
    }
}

/** 解析能力面 profile（显式 `DEPENDFIX_MCP_PROFILE` 优先，旧 `DEPENDFIX_MCP_BACKEND` 兼容，最后 auto）。 */
export const resolveProfile = (env: NodeJS.ProcessEnv = process.env): ResolvedProfile => {
    const explicitProfile = env.DEPENDFIX_MCP_PROFILE?.trim().toLowerCase()
    if (explicitProfile === 'local' || explicitProfile === 'platform') {
        return { profile: explicitProfile, source: 'explicit', warning: null }
    }
    if (explicitProfile) {
        // 非法显式值 fail-closed 到 local，避免拼写错误意外获得平台只读能力。
        return {
            profile: 'local',
            source: 'invalid',
            warning: `未知 DEPENDFIX_MCP_PROFILE=${explicitProfile}，已按 local 处理（可选 local / platform）`,
        }
    }

    const legacy = env.DEPENDFIX_MCP_BACKEND?.trim().toLowerCase()
    if (legacy === 'local') {
        return { profile: 'local', source: 'legacy', warning: null }
    }
    if (legacy === 'remote') {
        return { profile: 'platform', source: 'legacy', warning: null }
    }

    const hasPlatformConfig = Boolean(env.DEPENDFIX_PLATFORM_URL && env.DEPENDFIX_PLATFORM_API_KEY)
    return {
        profile: hasPlatformConfig ? 'platform' : 'local',
        source: 'auto',
        warning: null,
    }
}

export const resolveBackend = (env: NodeJS.ProcessEnv = process.env): McpBackend => (
    resolveProfile(env).profile === 'platform' ? 'remote' : 'local'
)

/** 本地执行 tool 的 profile 守卫：platform profile / 非法显式 profile 时返回明确错误。 */
export const localProfileError = (env: NodeJS.ProcessEnv = process.env): string | null => {
    const resolved = resolveProfile(env)
    if (resolved.profile === 'platform') {
        return '当前为 platform profile（平台只读）；run_scan / fix_dependency / cleanup_branches / pnpm_audit 仅 local profile 可用。如需本地执行，请设置 DEPENDFIX_MCP_PROFILE=local。'
    }
    if (resolved.source === 'invalid') {
        return resolved.warning
    }
    return null
}

export const getPlatformConfig = (env: NodeJS.ProcessEnv = process.env): PlatformConfig => {
    const url = env.DEPENDFIX_PLATFORM_URL?.trim()
    const apiKey = env.DEPENDFIX_PLATFORM_API_KEY?.trim()
    if (!url || !apiKey) {
        throw new PlatformHttpError('platform profile 缺少 DEPENDFIX_PLATFORM_URL / DEPENDFIX_PLATFORM_API_KEY', 0, 'CONFIG_MISSING')
    }
    return { url: url.replace(/\/+$/, ''), apiKey }
}

const buildUrl = (config: PlatformConfig, path: string, query?: Record<string, string | number | undefined>): string => {
    const url = new URL(`${config.url}${path.startsWith('/') ? path : `/${path}`}`)
    for (const [key, value] of Object.entries(query ?? {})) {
        if (value !== undefined && value !== '') {
            url.searchParams.set(key, String(value))
        }
    }
    return url.toString()
}

/** 平台 GET 请求（Bearer key；非 2xx 抛结构化错误，含 data.code 与 Retry-After） */
export const platformGet = async <T>(
    path: string,
    query?: Record<string, string | number | undefined>,
    deps: { config?: PlatformConfig, fetchImpl?: typeof fetch } = {},
): Promise<T> => {
    const config = deps.config ?? getPlatformConfig()
    const fetchImpl = deps.fetchImpl ?? fetch
    const timeoutMs = Number.parseInt(process.env.DEPENDFIX_MCP_PLATFORM_TIMEOUT_MS ?? '10000', 10) || 10000
    const response = await fetchImpl(buildUrl(config, path, query), {
        headers: {
            authorization: `Bearer ${config.apiKey}`,
            accept: 'application/json',
        },
        signal: AbortSignal.timeout(timeoutMs),
    })
    const text = await response.text()
    let body: unknown = null
    try {
        body = text ? JSON.parse(text) : null
    } catch {
        body = null
    }
    if (!response.ok) {
        const data = body as { data?: { code?: string }, message?: string } | null
        const code = data?.data?.code ?? null
        const message = data?.message ?? `平台返回 HTTP ${response.status}`
        throw new PlatformHttpError(message, response.status, code, response.headers.get('retry-after'))
    }
    if (body === null) {
        throw new PlatformHttpError('平台返回空响应（预期 JSON）', 502, 'BAD_RESPONSE')
    }
    return body as T
}

/** 统一平台错误文案：401 / 403 / 404 / 429 / 5xx 各自明确，不静默降级 */
export const platformErrorToTool = (error: unknown): { ok: false, error: string } => {
    if (error instanceof PlatformHttpError) {
        if (error.status === 401) {
            return { ok: false, error: `平台 key 无效或已过期（${error.code ?? 'UNAUTHORIZED'}）` }
        }
        if (error.status === 403) {
            return { ok: false, error: `平台拒绝访问：key 缺少 read scope 或资源不在当前组织（${error.code ?? 'FORBIDDEN'}）` }
        }
        if (error.status === 404) {
            return { ok: false, error: `平台资源不存在：${error.message}` }
        }
        if (error.status === 429) {
            return { ok: false, error: error.retryAfter ? `平台限流：请 ${error.retryAfter} 秒后重试` : '平台限流：请稍后重试' }
        }
        if (error.status >= 500) {
            return { ok: false, error: `平台服务异常（HTTP ${error.status}）：${error.message}` }
        }
        return { ok: false, error: error.message }
    }
    if (error instanceof Error && (error.name === 'TimeoutError' || /aborted|timed? ?out/i.test(error.message))) {
        return { ok: false, error: `平台请求超时：${error.message}` }
    }
    if (error instanceof TypeError || (error instanceof Error && /fetch failed|network|ECONN/i.test(error.message))) {
        return { ok: false, error: `平台不可达：${error instanceof Error ? error.message : String(error)}` }
    }
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
}

export interface PlatformRepo {
    id: string
    owner: string
    name: string
    defaultBranch: string
    tags: string[]
}

/** 精确解析 owner/name → 平台仓库；未纳管时返回 null */
export const resolvePlatformRepo = async (owner: string, name: string): Promise<PlatformRepo | null> => {
    const page = await platformGet<{ items: PlatformRepo[], total: number }>('/api/v1/repos', {
        owner,
        name,
        pageSize: 1,
    })
    return page.items[0] ?? null
}
