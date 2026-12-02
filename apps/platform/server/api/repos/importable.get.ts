import type { H3Event } from 'h3'
import { Octokit } from '@octokit/rest'
import { Credential } from '#server/entities/credential'
import { Repository } from '#server/entities/repository'
import { ensureDatabaseInitialized } from '#server/database'
import { isGitHubAppCredential, resolveCredentialToken } from '#server/services/credential-auth'
import { CredentialConfigurationError } from '#server/utils/credential-error'
import { requireRole, requireOrgResource } from '#server/utils/guard'
import { createLocalizedError } from '#server/utils/localized-error'
import { cachedFetch } from '#server/utils/repos-cache'

/**
 * GET /api/repos/importable：批量导入对话框数据源（Resource owner 化单端点契约）。
 *
 * 单端点 + include 路由设计（与 MCP discover_repos owner: string[] 同源）：
 * - `?credentialId=X&include=owners` → `{ owners: ResourceOwner[] }`，TTL=5min 缓存（key=`owners:${credentialId}`）
 * - `?credentialId=X&owner=Y` → `{ repos, total, cachedAt, fromCache }`，缓存 key=`repos:${credentialId}:${ownerLogin}`
 *
 * 向后兼容：
 * - `?affiliation=owner` 保留并标记 deprecated（行为不变，落到默认 personal owner）
 * - `?owner=X&affiliation=Y` 同时存在时 owner 胜出
 *
 * Resource owner 抽象：沿用 GitHub 官方 user/org 概念（ownerLogin 是 user login 或 org login）；
 * 与 MCP `discover_repos` `owner: string[]` 参数 + engine `fetchOwnerRepositories`
 * auto-detect user/org 模式天然一致。
 *
 * 仓库拉取按 owner 类型分流（见 fetchReposByOwner）：
 * - Organization → `GET /orgs/{org}/repos`
 * - User → `GET /user/repos?affiliation=owner`（认证用户本人仓库）
 * 不能用单一 `affiliation=owner` 覆盖两者：该参数只返回认证用户名下的仓库，不含组织仓库。
 */

const CACHE_TTL_MS = 5 * 60 * 1000
const MAX_PAGES = 20

/** Resource owner（user 或 org；命名空间沿用 GitHub 官方语义） */
interface ResourceOwner {
    /** owner login（user login 或 org login） */
    login: string
    /** owner 类型 */
    type: 'User' | 'Organization'
    /** avatar URL（可选；GitHub API 默认返回） */
    avatarUrl?: string
}

/** GitHub repo 视图（转换后） */
interface RawRepo {
    id: number
    name: string
    full_name: string
    owner: { login: string, type?: string, avatar_url?: string }
    private: boolean
    fork: boolean
    /** archived / disabled 在 minimal-repository 响应中为可选字段，统一归一为布尔 */
    archived?: boolean
    disabled?: boolean
    default_branch?: string
    updated_at?: string | null
    description: string | null
    permissions?: { push?: boolean }
}

export default defineEventHandler(async (event) => {
    await requireRole(event, ['admin', 'org_admin'])

    const query = getQuery(event)
    const credentialId = query.credentialId as string | undefined
    if (!credentialId) {
        throw createLocalizedError(event, { statusCode: 400, code: 'IMPORTABLE_CREDENTIAL_ID_MISSING' })
    }

    // include 路由：owners vs repos
    const include = (query.include as string | undefined) ?? 'repos'
    if (include !== 'owners' && include !== 'repos') {
        throw createLocalizedError(event, { statusCode: 400, code: 'IMPORTABLE_AFFILIATION_INVALID' })
    }

    const fresh = query.fresh === 'true' || query.fresh === true

    const ds = await ensureDatabaseInitialized()
    const credentialRepo = ds.getRepository(Credential)
    const repoRepo = ds.getRepository(Repository)

    const credential = await credentialRepo.findOne({ where: { id: credentialId } })
    if (!credential) {
        throw createLocalizedError(event, { statusCode: 404, code: 'CREDENTIAL_NOT_FOUND' })
    }
    await requireOrgResource(event, credential.organizationId)
    // PAT 解密 / GitHub App 换取 installation token（App 凭据的 encrypted_token 恒为空，不能直接解密）
    const token = await resolveCredentialToken(credential).catch((error: unknown) => {
        if (error instanceof CredentialConfigurationError) {
            throw createLocalizedError(event, {
                statusCode: 400,
                code: error.reason === 'empty-token' ? 'CREDENTIAL_TOKEN_EMPTY' : 'CREDENTIAL_APP_CONFIG_INVALID',
            })
        }
        throw error
    })

    const octokit = new Octokit({ auth: token })
    const isGitHubApp = isGitHubAppCredential(credential)

    if (include === 'owners') {
        // 路由 1：返回 Resource owner 列表（personal + organizations）
        const cacheKey = `owners:${credentialId}`
        try {
            const { value: owners, cachedAt: ownersCachedAt, fromCache: ownersFromCache } = await cachedFetch<ResourceOwner[]>(
                cacheKey,
                CACHE_TTL_MS,
                () => discoverOwners(octokit, credential, isGitHubApp),
                { fresh },
            )
            return {
                owners,
                cachedAt: ownersCachedAt.toISOString(),
                fromCache: ownersFromCache,
            }
        } catch (error) {
            throw mapGitHubErrorInline(event, error as { status?: number, message?: string })
        }
    }

    // include=repos 路径：解析 owner
    // 优先级：query.owner > credential.ownerLogin > 兜底走 discoverOwners 取 personal owner
    const ownerFromQuery = query.owner as string | undefined
    let ownerLogin = ownerFromQuery ?? credential.ownerLogin ?? undefined
    if (!ownerLogin) {
        // 向后兼容：旧 affiliation 参数（默认 'owner' 行为）走 discoverOwners 取第一个 owner（personal）
        try {
            const owners = await discoverOwners(octokit, credential, isGitHubApp)
            ownerLogin = owners[0]?.login
        } catch {
            ownerLogin = undefined
        }
    }
    if (!ownerLogin) {
        throw createLocalizedError(event, {
            statusCode: 400,
            code: 'IMPORTABLE_AFFILIATION_INVALID',
            params: { message: '缺少 owner 参数（请通过 include=owners 端点获取可用 owner 列表）' },
        })
    }
    // 收敛为 const：闭包（cachedFetch loader）内不再受 let 重赋值影响，保持类型收窄
    const resolvedOwnerLogin = ownerLogin

    // App 安装对应单个账号：始终按解析出的 owner 过滤，保证返回集合与缓存键（owner）语义一致
    const shouldFilterOwner = Boolean(ownerFromQuery) || isGitHubApp
    const expectedOwner = resolvedOwnerLogin.toLowerCase()

    const existing = await repoRepo.find()
    const existingKeys = new Set(existing.map((r) => `${r.owner}/${r.name}`))

    const cacheKey = `repos:${credentialId}:${resolvedOwnerLogin}`
    try {
        const { value: fetched, cachedAt, fromCache } = await cachedFetch(
            cacheKey,
            CACHE_TTL_MS,
            () => fetchReposByOwner(octokit, resolvedOwnerLogin, isGitHubApp),
            { fresh },
        )

        const repos = fetched.repos
            .filter((repo) => !repo.private || repo.permissions?.push)
            .filter((repo) => !shouldFilterOwner || repo.owner.login.toLowerCase() === expectedOwner)
            .map((repo) => ({
                id: repo.id,
                name: repo.name,
                fullName: repo.full_name,
                owner: repo.owner.login,
                private: repo.private,
                fork: repo.fork,
                archived: repo.archived ?? false,
                disabled: repo.disabled ?? false,
                defaultBranch: repo.default_branch ?? 'main',
                description: repo.description,
                imported: existingKeys.has(repo.full_name),
            }))

        return {
            repos,
            total: repos.length,
            truncated: fetched.truncated === true,
            cachedAt: cachedAt.toISOString(),
            fromCache,
        }
    } catch (error) {
        throw mapGitHubErrorInline(event, error as { status?: number, message?: string })
    }
})

/**
 * GitHub App installation 可访问的仓库（`GET /installation/repositories`）。
 *
 * 不使用 `octokit.paginate`：该端点的响应是 `{ total_count, repositories }` 包装对象，
 * 自定义 mapFn 下分页行为依赖库版本（实测只返回首页）。这里显式按 `page` 翻页直到取满
 * `total_count`（上限 `MAX_PAGES` × 100，防止超大安装拖垮请求），并按 `updated_at` 倒序，
 * 与 PAT 路径的 `sort=updated&direction=desc` 保持同一展示顺序。
 */
async function fetchInstallationRepoPage(octokit: Octokit, page: number): Promise<{ repos: RawRepo[], total?: number }> {
    const perPage = 100
    const { data } = await octokit.request('GET /installation/repositories', { per_page: perPage, page })
    return {
        repos: (data as { repositories?: RawRepo[] }).repositories ?? [],
        total: (data as { total_count?: number }).total_count,
    }
}

/**
 * 仅取首页（owner 推导用）：一次安装只对应一个账号，无需全量翻页。
 * 与仓库列表共用同一端点，但避免「打开导入对话框 = 2 次全量抓取」。
 */
async function listInstallationReposFirstPage(octokit: Octokit): Promise<RawRepo[]> {
    return (await fetchInstallationRepoPage(octokit, 1)).repos
}

/** installation 仓库全量（按 id 去重，防止翻页期间变动造成跨页重复） */
async function listInstallationRepos(octokit: Octokit): Promise<{ repos: RawRepo[], truncated: boolean }> {
    const byId = new Map<number, RawRepo>()
    let total = Number.POSITIVE_INFINITY
    let page = 1
    while (page <= MAX_PAGES && byId.size < total) {
        const { repos, total: reported } = await fetchInstallationRepoPage(octokit, page)
        if (typeof reported === 'number') {
            total = reported
        }
        if (repos.length === 0) {
            break
        }
        for (const repo of repos) {
            byId.set(repo.id, repo)
        }
        page += 1
    }
    const repos = [...byId.values()].sort((a, b) => {
        const left = a.updated_at ? Date.parse(a.updated_at) : 0
        const right = b.updated_at ? Date.parse(b.updated_at) : 0
        return (Number.isNaN(right) ? 0 : right) - (Number.isNaN(left) ? 0 : left)
    })
    return { repos, truncated: page > MAX_PAGES || (Number.isFinite(total) && repos.length < total) }
}

/**
 * 按 owner 类型拉取该 owner 名下的全部仓库。
 *
 * 关键约束：`GET /user/repos?affiliation=owner` 的 `owner` 语义是
 * 「Repositories that are owned by the authenticated user」，不包含组织仓库；
 * 因此选中 org owner 时必须改走 `GET /orgs/{org}/repos`，否则结果会被 owner 过滤成空列表。
 * 与 engine `fetchOwnerRepositories` 的 user/org 分流保持同一口径。
 *
 * User 路径保留 `listForAuthenticatedUser`：`GET /users/{username}/repos` 只返回公开仓库，
 * 会丢失当前用户私有仓库的可见性。
 */
async function fetchReposByOwner(
    octokit: Octokit,
    ownerLogin: string,
    isGitHubApp = false,
): Promise<{ repos: RawRepo[], truncated?: boolean }> {
    // GitHub App：installation token 下按安装范围取仓库（/installation/repositories），
    // 不依赖 /user/repos 与 /orgs/{org}/repos 的 token 类型假设；owner 过滤由调用方完成
    if (isGitHubApp) {
        return await listInstallationRepos(octokit)
    }

    // 先判定主体类型（GET /users/{owner} 对 token 权限要求最低），再选择分页端点，避免试探性调用
    const { data: subject } = await octokit.users.getByUsername({ username: ownerLogin })

    let pageCount = 0
    // 分页上限守卫：超过 MAX_PAGES 后停止翻页，避免超大 org 拖垮请求
    const collectPage = (response: { data: RawRepo[] }, done: () => void) => {
        pageCount++
        if (pageCount >= MAX_PAGES) {
            done()
        }
        return response.data
    }

    if (subject.type === 'Organization') {
        return {
            repos: await octokit.paginate(
                octokit.repos.listForOrg,
                { org: ownerLogin, type: 'all', per_page: 100, sort: 'updated' },
                collectPage,
            ),
        }
    }
    return {
        repos: await octokit.paginate(
            octokit.repos.listForAuthenticatedUser,
            { affiliation: 'owner', per_page: 100, sort: 'updated' },
            collectPage,
        ),
    }
}

/**
 * 解析凭据可访问的 Resource owner 列表（personal + organizations）。
 * - Classic PAT：GET /user 拿 personal owner + GET /user/orgs 拿所属组织 owner 列表（personal 永远排第一）
 * - Fine-grained PAT user-bound：GET /user 拿 personal owner（单值）；/user/orgs 大概率 403/404 忽略
 * - Fine-grained PAT org-bound：依赖凭据 ownerLogin 字段（运行时无法发现 → 仅返回该 owner 单值）
 * - GitHub App：installation.account 字段直接读取（无需运行时发现）
 */
async function discoverOwners(octokit: Octokit, credential: Credential, isGitHubApp = false): Promise<ResourceOwner[]> {
    const owners: ResourceOwner[] = []

    if (isGitHubApp) {
        // GitHub App：`GET /app/installations/{id}` 需要 App JWT（installation token 不可用），
        // 故安装归属从「installation 可访问仓库」的 owner 推导（一次安装对应一个账号）；
        // 无仓库可读时回落到凭据上已登记的 ownerLogin。
        const derived = new Map<string, ResourceOwner>()
        try {
            for (const repo of await listInstallationReposFirstPage(octokit)) {
                const login = repo.owner.login
                if (!login || derived.has(login)) {
                    continue
                }
                derived.set(login, {
                    login,
                    type: repo.owner.type === 'Organization' ? 'Organization' : 'User',
                    avatarUrl: repo.owner.avatar_url,
                })
            }
        } catch {
            // 权限不足 / 网络失败 → 回落 ownerLogin，前端按空状态提示
        }
        if (derived.size === 0 && credential.ownerLogin) {
            derived.set(credential.ownerLogin, { login: credential.ownerLogin, type: 'Organization' })
        }
        return [...derived.values()]
    }

    // PAT 路径：先尝试 GET /user 拿 personal
    try {
        const user = await octokit.users.getAuthenticated()
        owners.push({
            login: user.data.login,
            type: 'User',
            avatarUrl: user.data.avatar_url,
        })
    } catch {
        // Fine-grained PAT org-bound 或 token 无 user scope → personal 不可达
    }

    // 再尝试 GET /user/orgs（Fine-grained PAT 大概率 403/404，吞错）
    try {
        const orgs = await octokit.orgs.listForAuthenticatedUser({ per_page: 100 })
        for (const org of orgs.data) {
            owners.push({
                login: org.login,
                type: 'Organization',
                avatarUrl: org.avatar_url,
            })
        }
    } catch {
        // Fine-grained PAT 仅 user-bound：忽略 orgs 403
    }

    // Fine-grained PAT org-bound：personal 不可达但 ownerLogin 有值 → 兜底返回单 owner
    if (owners.length === 0 && credential.ownerLogin) {
        owners.push({
            login: credential.ownerLogin,
            type: 'Organization',
        })
    }

    return owners
}

/**
 * GitHub API 错误映射（auth / fetch 失败 → 4xx/502）
 */
function mapGitHubErrorInline(event: H3Event, error: { status?: number, message?: string }): Error {
    const status = error?.status as number | undefined
    if (status === 401 || status === 403) {
        return createLocalizedError(event, {
            statusCode: status,
            code: 'GITHUB_API_AUTH_FAILED',
        })
    }
    return createLocalizedError(event, {
        statusCode: status && status >= 400 && status < 500 ? status : 502,
        code: 'GITHUB_API_FETCH_FAILED',
        params: { message: error?.message ?? '未知错误' },
    })
}
