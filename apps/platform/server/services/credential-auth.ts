import { createAppAuth } from '@octokit/auth-app'
import { decryptToken, getEncryptionKey } from './credential.service'
import { CredentialConfigurationError, type CredentialConfigurationReason } from '#server/utils/credential-error'
import type { Credential } from '#server/entities/credential'

/**
 * 凭据 → 可用的 GitHub 访问令牌（PAT / GitHub App installation token）。
 *
 * 为什么需要它：
 * - PAT 路径：`encrypted_token` 解密即得到 token。
 * - GitHub App 路径：`encrypted_token` 按设计为空（见 `entities/credential.ts`），
 *   token 必须用 App ID + PEM 私钥 + Installation ID 现场换取 installation token。
 *   任何「直接 decryptToken(credential.encryptedToken)」的代码在 App 凭据上都会
 *   命中「密文格式非法」——批量导入 500 即由此产生。
 *
 * 缓存策略（避免按分钟节拍的调用方反复换 token）：
 * - installation token 有效期 1h，按「凭据 id + updatedAt」缓存，**剩 5 分钟即刷新**；
 * - 同一凭据的并发请求共享一次换取（in-flight promise）；
 * - 配置类失败做 60s 负缓存，避免坏凭据把 scheduler 每分钟都打到 GitHub；
 * - 缓存容量有上界（LRU 式淘汰最旧条目）；凭据编辑后 updatedAt 变化即自然失效。
 */

export { CredentialConfigurationError }
export type { CredentialConfigurationReason }

interface CachedInstallationToken {
    token: string
    /** 过期时间（epoch ms） */
    expiresAt: number
}

interface NegativeCacheEntry {
    reason: CredentialConfigurationReason
    expiresAt: number
}

/** 提前刷新窗口：GitHub installation token 有效期 1h，剩 5 分钟即重新换取 */
const INSTALLATION_TOKEN_SKEW_MS = 5 * 60 * 1000
/** 保守兜底有效期（GitHub 返回 1h；解析失败时按 50min 计，避免长期复用） */
const FALLBACK_TTL_MS = 50 * 60 * 1000
/** 配置类失败负缓存（坏 Installation ID 不该每分钟重试一次） */
const NEGATIVE_TTL_MS = 60_000
/** 缓存条目上限（超出淘汰最旧条目；正常规模远小于该值） */
const MAX_CACHE_ENTRIES = 200

const installationTokenCache = new Map<string, CachedInstallationToken>()
/** 同凭据并发换取合并（缓存未命中时避免并发签 JWT / 重复换 token） */
const installationTokenInflight = new Map<string, Promise<CachedInstallationToken>>()
const negativeCache = new Map<string, NegativeCacheEntry>()

/** 仅测试使用：清空 installation token 缓存、并发占位与负缓存 */
export const __resetCredentialAuthCacheForTesting = (): void => {
    installationTokenCache.clear()
    installationTokenInflight.clear()
    negativeCache.clear()
    commitAuthorCache.clear()
}

/** 凭据是否为 GitHub App 类型 */
export const isGitHubAppCredential = (credential: Pick<Credential, 'type'>): boolean =>
    credential.type === 'github-app'

/**
 * 缓存键：凭据 id + updatedAt（编辑后自动失效）。
 * `updatedAt` 缺失（手工构造 / partial 对象）时返回 null → 不参与缓存，避免多凭据共享同一键。
 */
const cacheKeyOf = (credential: Credential): string | null => {
    if (!(credential.updatedAt instanceof Date)) {
        return null
    }
    return `${credential.id}:${credential.updatedAt.getTime()}`
}

/** 写入 token 缓存并按上界淘汰最旧条目 */
const setTokenCache = (key: string, entry: CachedInstallationToken): void => {
    installationTokenCache.delete(key)
    installationTokenCache.set(key, entry)
    while (installationTokenCache.size > MAX_CACHE_ENTRIES) {
        const oldest = installationTokenCache.keys().next().value
        if (oldest === undefined) {
            break
        }
        installationTokenCache.delete(oldest)
    }
}

const throwNegativeCached = (key: string | null, now: number): void => {
    if (!key) {
        return
    }
    const failed = negativeCache.get(key)
    if (!failed) {
        return
    }
    if (failed.expiresAt > now) {
        throw new CredentialConfigurationError(failed.reason)
    }
    negativeCache.delete(key)
}

const rememberNegative = (key: string | null, reason: CredentialConfigurationReason, now: number): void => {
    if (!key) {
        return
    }
    negativeCache.set(key, { reason, expiresAt: now + NEGATIVE_TTL_MS })
    while (negativeCache.size > MAX_CACHE_ENTRIES) {
        const oldest = negativeCache.keys().next().value
        if (oldest === undefined) {
            break
        }
        negativeCache.delete(oldest)
    }
}

/**
 * GitHub 错误状态 → 配置原因（仅「用户可修复」的状态归类；5xx / 429 / 网络错误原样上抛）。
 *
 * 403 需先排除限流：GitHub secondary rate limit 也以 403 返回（带 `retry-after` / `x-ratelimit-remaining: 0`），
 * 把它误判成「App 无权限」会给出错误指引并负缓存 60s。
 * 无 status 时只把 crypto / PEM 特征错误归为私钥无效，其它（库内部编程错误）原样上抛，避免掩盖真实故障。
 */
const configurationReasonFromError = (error: unknown): CredentialConfigurationReason | null => {
    const requestError = error as {
        status?: number
        message?: string
        response?: { headers?: Record<string, string | undefined> }
    } | null
    const status = requestError?.status
    if (status === 404) {
        return 'installation-not-found'
    }
    if (status === 401 || status === 403) {
        const headers = requestError?.response?.headers ?? {}
        const retryAfter = headers['retry-after']
        const remaining = headers['x-ratelimit-remaining']
        if (retryAfter !== undefined || remaining === '0') {
            return null
        }
        return 'installation-forbidden'
    }
    if (status !== undefined) {
        return null
    }
    const message = String(requestError?.message ?? '')
    if (/DECODER|PEM|private key|secretOrPrivateKey|\bsign\b/i.test(message)) {
        return 'private-key-invalid'
    }
    return null
}

export interface ResolveCredentialTokenOptions {
    /** 显式密钥（测试注入；缺省走 `getEncryptionKey()`） */
    encryptionKey?: string
    /** 显式当前时刻（测试注入；缺省 `Date.now()`） */
    now?: number
}

/**
 * 解析凭据对应的访问令牌。
 *
 * - PAT（classic / fine-grained）：AES-256-GCM 解密 `encryptedToken`
 * - GitHub App：换取 installation token（缓存 / 并发合并 / 负缓存，见模块注释）
 *
 * 凭据字段缺失 / App 换取被拒（App 未安装、Installation ID 错误、PEM 无效）抛
 * {@link CredentialConfigurationError}（用户可修复）；网络 / GitHub 5xx 原样上抛。
 */
export const resolveCredentialToken = async (
    credential: Credential,
    options: ResolveCredentialTokenOptions = {},
): Promise<string> => {
    const encryptionKey = options.encryptionKey ?? getEncryptionKey()

    if (!isGitHubAppCredential(credential)) {
        const token = decryptToken(credential.encryptedToken, encryptionKey)
        if (!token.trim()) {
            throw new CredentialConfigurationError('empty-token')
        }
        return token
    }

    const appId = credential.appId?.trim()
    const installationId = credential.installationId?.trim()
    if (!appId || !installationId || !credential.encryptedPrivateKey) {
        throw new CredentialConfigurationError('incomplete')
    }

    const now = options.now ?? Date.now()
    const cacheKey = cacheKeyOf(credential)
    throwNegativeCached(cacheKey, now)

    const cached = cacheKey ? installationTokenCache.get(cacheKey) : undefined
    if (cached && cached.expiresAt - INSTALLATION_TOKEN_SKEW_MS > now) {
        return cached.token
    }

    // 并发合并：同一凭据命中同一 in-flight 换取，避免两台设备 / 两个请求同时签 JWT
    const inflight = cacheKey ? installationTokenInflight.get(cacheKey) : undefined
    if (inflight) {
        return (await inflight).token
    }

    const privateKey = decryptToken(credential.encryptedPrivateKey, encryptionKey)
    const minting = (async (): Promise<CachedInstallationToken> => {
        const auth = createAppAuth({
            appId,
            privateKey,
            installationId,
        })
        try {
            const authentication = await auth({ type: 'installation' }) as { token?: string, expiresAt?: string }
            if (!authentication.token) {
                throw new CredentialConfigurationError('token-missing')
            }
            const parsedExpiry = authentication.expiresAt ? Date.parse(authentication.expiresAt) : Number.NaN
            return {
                token: authentication.token,
                expiresAt: Number.isNaN(parsedExpiry) ? now + FALLBACK_TTL_MS : parsedExpiry,
            }
        } catch (error) {
            if (error instanceof CredentialConfigurationError) {
                rememberNegative(cacheKey, error.reason, now)
                throw error
            }
            const reason = configurationReasonFromError(error)
            if (reason) {
                rememberNegative(cacheKey, reason, now)
                throw new CredentialConfigurationError(reason)
            }
            throw error
        }
    })()

    if (cacheKey) {
        installationTokenInflight.set(cacheKey, minting)
    }
    try {
        const minted = await minting
        // 时钟偏差 / GitHub 返回已过期值时只本次使用，不写缓存（避免后续请求持续读到失效 token）
        if (cacheKey && minted.expiresAt > now) {
            setTokenCache(cacheKey, minted)
        }
        return minted.token
    } finally {
        if (cacheKey) {
            installationTokenInflight.delete(cacheKey)
        }
    }
}


/** 平台注入引擎的 commit 作者（关联安装 bot；仅 App 凭据） */
export interface CredentialCommitAuthor {
    name: string
    email: string
}

const COMMIT_AUTHOR_TTL_MS = 60 * 60 * 1000
const commitAuthorCache = new Map<string, { author: CredentialCommitAuthor, expiresAt: number }>()

/** 仅测试使用：清空 commit author 缓存 */
export const __resetCommitAuthorCacheForTesting = (): void => commitAuthorCache.clear()

export interface ResolveCredentialCommitAuthorOptions {
    /** 显式 bot 身份读取（测试注入；缺省走 `GET /users/{botLogin}`，见下方说明） */
    fetchBotIdentity?: (credential: Credential, token: string, encryptionKey?: string) => Promise<{ login: string, id: number }>
    /** 显式密钥（测试注入；JWT 回退需要解密 PEM） */
    encryptionKey?: string
}

/** 规范化 bot login：补 `[bot]` 后缀（GitHub 只识别带后缀的 bot 账号） */
const normalizeBotLogin = (login: string | null | undefined): string | undefined => {
    const normalized = login?.trim()
    if (!normalized) {
        return undefined
    }
    return normalized.endsWith('[bot]') ? normalized : `${normalized}[bot]`
}

/** 未填 botLogin 时用 App JWT 读 `GET /app` 的 slug（installation token 不能调 `GET /app`） */
const resolveAppBotLogin = async (credential: Credential, encryptionKey?: string): Promise<string> => {
    const appId = credential.appId?.trim()
    if (!appId || !credential.encryptedPrivateKey) {
        throw new CredentialConfigurationError('incomplete')
    }
    const privateKey = decryptToken(credential.encryptedPrivateKey, encryptionKey ?? getEncryptionKey())
    const appAuth = createAppAuth({ appId, privateKey })
    const { token: jwt } = await appAuth({ type: 'app' }) as { token?: string }
    if (!jwt) {
        throw new CredentialConfigurationError('installation-forbidden')
    }
    const { Octokit } = await import('@octokit/rest')
    const appOctokit = new Octokit({ auth: jwt })
    const { data } = await appOctokit.request('GET /app')
    const slug = (data as { slug?: string }).slug
    if (!slug) {
        throw new CredentialConfigurationError('installation-not-found')
    }
    return `${slug}[bot]`
}

/**
 * installation token 不能调用 `GET /user`（403 Resource not accessible by integration）；
 * 正确端点是用 bot login 调 `GET /users/{botLogin}`（该端点对 GitHub App 开放）。
 * botLogin 未填时先用 App JWT 读 `GET /app` 的 slug 再拼 `{slug}[bot]`。
 */
const fetchBotIdentity = async (credential: Credential, token: string, encryptionKey?: string): Promise<{ login: string, id: number }> => {
    const login = normalizeBotLogin(credential.botLogin) ?? await resolveAppBotLogin(credential, encryptionKey)
    const { Octokit } = await import('@octokit/rest')
    const octokit = new Octokit({ auth: token })
    const { data } = await octokit.users.getByUsername({ username: login })
    // 只接受 bot 账号：误填真人 login 时不能把提交归属到一个真人
    if (data.type !== 'Bot') {
        throw new CredentialConfigurationError('installation-not-found')
    }
    return { login: data.login, id: data.id }
}

/**
 * 解析 commit 作者（把提交归属到 GitHub App 的 bot 账号）。
 *
 * GitHub 只认 noreply 邮箱 `{bot_user_id}+{slug}[bot]@users.noreply.github.com`——
 * 数字前缀必须是 **bot user ID**（`GET /users/{botLogin}` 的 `id`），不是 App ID。
 * installation token 不能调 `GET /user`，因此用 `GET /users/{botLogin}`；`botLogin` 缺省时
 * 先用 App JWT 读 `GET /app` 取 slug（该回退需要 PEM）。
 *
 * 身份读取走 `GET /users/{botLogin}`（botLogin 缺省时先经 App JWT `GET /app` 取 slug）；
 * 非 App 凭据返回 undefined（PAT 路径继续用固定作者）。读取失败按 `undefined` 处理（由调用方 warn），
 * 不阻断扫描；结果按「凭据 id + updatedAt」缓存 1h。
 */
export const resolveCredentialCommitAuthor = async (
    credential: Credential,
    token: string,
    options: ResolveCredentialCommitAuthorOptions = {},
): Promise<CredentialCommitAuthor | undefined> => {
    if (!isGitHubAppCredential(credential)) {
        return undefined
    }
    const cacheKey = cacheKeyOf(credential)
    const now = Date.now()
    if (cacheKey) {
        const cached = commitAuthorCache.get(cacheKey)
        if (cached && cached.expiresAt > now) {
            return cached.author
        }
    }
    const identity = await (options.fetchBotIdentity ?? fetchBotIdentity)(credential, token, options.encryptionKey)
    if (!identity.login || !Number.isFinite(identity.id)) {
        return undefined
    }
    const author = {
        name: identity.login,
        email: `${identity.id}+${identity.login}@users.noreply.github.com`,
    }
    if (cacheKey) {
        commitAuthorCache.set(cacheKey, { author, expiresAt: now + COMMIT_AUTHOR_TTL_MS })
    }
    return author
}
