import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { expectError, makeEvent, setupMemoryDatabase, teardownMemoryDatabase } from '../../../tests/api-helper'
import credentialsIndexHandler from '../credentials/index'
import { __resetReposCacheForTesting } from '../../utils/repos-cache'
import { __resetCredentialAuthCacheForTesting } from '../../services/credential-auth'
import importableHandler from './importable.get'
import { Credential } from '#server/entities/credential'
import { ensureDatabaseInitialized } from '#server/database'
import { encryptToken, getEncryptionKey } from '#server/services/credential.service'

vi.mock('#server/utils/guard', () => ({
    requireAuth: vi.fn(async () => ({ user: { id: 'u1', email: 'admin@test.dev' } })),
    requireRole: vi.fn(async () => ({ user: { id: 'u1', email: 'admin@test.dev' } })),
    requireOrgResource: vi.fn(async () => { /* 单组织模型下 no-op；多租户扩展时此处抛 403 */ }),
}))

// GitHub API 调用统一 mock（真实网络不可用；vi.hoisted：vi.mock factory 被提升）。
// octokit.paginate 现在被 importable.get.ts 调用，需要同时 mock paginate 方法。
// mapFn 模式下 paginate 调一次 endpoint 然后交给 mapFn，mapFn 返回数组被合并。
// Resource owner 扩展：discoverOwners 调 users.getAuthenticated / orgs.listForAuthenticatedUser；App owner 推导取 request('GET /installation/repositories') 首页
// 批量导入 org 仓库修复：fetchReposByOwner 先用 users.getByUsername 判定主体类型，org 走 repos.listForOrg
const { listForAuthenticatedUser, listForOrg, getAuthenticated, getByUsername, listForAuthenticatedOrgs, listInstallationRepos, installationAuth, createAppAuth } = vi.hoisted(() => ({
    listForAuthenticatedUser: vi.fn(),
    listForOrg: vi.fn(),
    getAuthenticated: vi.fn(),
    getByUsername: vi.fn(),
    listForAuthenticatedOrgs: vi.fn(),
    listInstallationRepos: vi.fn(),
    installationAuth: vi.fn(),
    createAppAuth: vi.fn(),
}))
vi.mock('@octokit/auth-app', () => ({ createAppAuth: (...args: unknown[]) => createAppAuth(...args) }))
vi.mock('@octokit/rest', () => ({
    Octokit: class {
        repos = { listForAuthenticatedUser, listForOrg }
        users = { getAuthenticated, getByUsername }
        orgs = { listForAuthenticatedUser: listForAuthenticatedOrgs }
        apps = {}
        // GitHub App 仓库列表：显式翻页（GET /installation/repositories）
        async request(route: string, params: Record<string, unknown> = {}) {
            if (route !== 'GET /installation/repositories') {
                throw new Error(`unexpected request ${route}`)
            }
            return { data: await listInstallationRepos({ page: Number(params.page ?? 1), per_page: params.per_page }) }
        }

        // paginate mock：单页（mock 数据无 Link header），mapFn 接收 response 返回 response.data
        async paginate(endpoint: (opts: unknown) => Promise<{ data: unknown[] }>, options: unknown, mapFn?: (response: { data: unknown[] }, done: () => void) => unknown[]) {
            const response = await endpoint(options)
            if (!mapFn) {
                return response.data
            }
            let stopped = false
            const result = mapFn(response, () => {
                stopped = true
            })
            return stopped ? [] : (result ?? response.data)
        }
    },
}))

const call = (url: string) => importableHandler(makeEvent('GET', url))

interface ImportableResponse {
    repos: Record<string, unknown>[]
    total: number
    truncated?: boolean
    cachedAt: string
    fromCache: boolean
}

const sampleRepos = () => ({
    data: [
        {
            id: 1,
            name: 'alpha',
            full_name: 'demo/alpha',
            owner: { login: 'demo' },
            private: false,
            fork: false,
            archived: false,
            default_branch: 'main',
            description: '首个仓库',
        },
        {
            id: 2,
            name: 'private-repo',
            full_name: 'demo/private-repo',
            owner: { login: 'demo' },
            private: true,
            fork: false,
            archived: false,
            permissions: { push: true },
            default_branch: 'main',
            description: null,
        },
    ],
})

describe('GET /api/repos/importable', () => {
    let credentialId: string

    beforeAll(async () => {
        setupMemoryDatabase()
        // 注：删除 `process.env.ENCRYPTION_KEY` 死代码；
        // stub 默认值由 `apps/platform/tests/setup-nuxt-server.ts:26` 全局 useRuntimeConfig 提供
        const created = await credentialsIndexHandler(makeEvent('POST', '/api/credentials', {
            name: 'github-pat',
            type: 'classic-pat',
            token: 'ghp_importable-test-token',
            // credential.ownerLogin 用于 Fine-grained PAT 兜底 + 单端点契约 owner 过滤
            ownerLogin: 'demo',
        })) as { id: string }
        credentialId = created.id
    })

    afterAll(() => {
        teardownMemoryDatabase()
        // 注：删除 `delete process.env.ENCRYPTION_KEY` 死代码
    })

    beforeEach(() => {
        __resetReposCacheForTesting()
        vi.clearAllMocks()
        listForAuthenticatedUser.mockReset()
        listForAuthenticatedUser.mockResolvedValue(sampleRepos())
        // org 路径默认空结果；需要时由用例覆写
        listForOrg.mockReset()
        listForOrg.mockResolvedValue({ data: [] })
        // 默认 owner 主体类型 = User（personal 路径保持 affiliation=owner）
        getByUsername.mockReset()
        getByUsername.mockResolvedValue({ data: { login: 'demo', type: 'User' } })
        // 默认 discoverOwners 行为：personal = 'demo' + 空 orgs
        getAuthenticated.mockReset()
        getAuthenticated.mockResolvedValue({ data: { login: 'demo', avatar_url: 'https://example.com/avatar' } })
        listForAuthenticatedOrgs.mockReset()
        listForAuthenticatedOrgs.mockResolvedValue({ data: [] })
        listInstallationRepos.mockReset()
        installationAuth.mockReset()
        createAppAuth.mockReset()
        createAppAuth.mockReturnValue(installationAuth)
        installationAuth.mockResolvedValue({
            token: 'ghs_importable-installation-token',
            expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        })
        __resetCredentialAuthCacheForTesting()
    })

    it('rejects missing credentialId with 400', async () => {
        await expectError(call('/api/repos/importable'), 400)
    })

    it('rejects invalid include with 400', async () => {
        await expectError(call(`/api/repos/importable?credentialId=${credentialId}&include=bogus`), 400)
    })

    it('returns 404 for unknown credential', async () => {
        await expectError(call('/api/repos/importable?credentialId=nonexistent'), 404)
    })

    it('lists accessible repositories from GitHub with new response shape', async () => {
        const result = await call(`/api/repos/importable?credentialId=${credentialId}`) as ImportableResponse
        // 新响应结构：{ repos, total, cachedAt, fromCache }
        expect(Array.isArray(result.repos)).toBe(true)
        expect(result.total).toBe(2)
        expect(result.fromCache).toBe(false)
        expect(typeof result.cachedAt).toBe('string')
        expect(result.repos).toHaveLength(2)
        expect(result.repos[0]).toMatchObject({
            fullName: 'demo/alpha',
            owner: 'demo',
            private: false,
            fork: false,
            archived: false,
            // sampleRepos 未提供 disabled → 归一为 false（minimal-repository 可选字段契约）
            disabled: false,
            defaultBranch: 'main',
            imported: false,
        })
        // private + push 权限也可见
        expect(result.repos[1]).toMatchObject({ fullName: 'demo/private-repo', private: true })
    })

    it('passes through archived and disabled fields for frontend filtering', async () => {
        // mock 返回含 archived + disabled 仓库
        vi.mocked(listForAuthenticatedUser).mockResolvedValueOnce({
            data: [
                {
                    id: 10,
                    name: 'active-repo',
                    full_name: 'demo/active-repo',
                    owner: { login: 'demo' },
                    private: false,
                    fork: false,
                    archived: false,
                    disabled: false,
                    default_branch: 'main',
                    description: 'active',
                },
                {
                    id: 11,
                    name: 'archived-repo',
                    full_name: 'demo/archived-repo',
                    owner: { login: 'demo' },
                    private: false,
                    fork: false,
                    archived: true,
                    disabled: false,
                    default_branch: 'main',
                    description: 'archived',
                },
                {
                    id: 12,
                    name: 'disabled-repo',
                    full_name: 'demo/disabled-repo',
                    owner: { login: 'demo' },
                    private: false,
                    fork: false,
                    archived: false,
                    disabled: true,
                    default_branch: 'main',
                    description: 'disabled',
                },
            ],
        })

        const result = await call(`/api/repos/importable?credentialId=${credentialId}&fresh=true`) as ImportableResponse
        expect(result.repos).toHaveLength(3)
        // 方案 A：后端透传字段，前端过滤——不剔除，保留审计透明性
        expect(result.repos.find((r) => r.fullName === 'demo/active-repo')).toMatchObject({ archived: false, disabled: false })
        expect(result.repos.find((r) => r.fullName === 'demo/archived-repo')).toMatchObject({ archived: true, disabled: false })
        expect(result.repos.find((r) => r.fullName === 'demo/disabled-repo')).toMatchObject({ archived: false, disabled: true })
    })

    it('marks already imported repositories', async () => {
        // 预置一个已登记仓库（demo/alpha）
        const reposIndex = await import('../repos/index').then((m) => m.default)
        await reposIndex(makeEvent('POST', '/api/repos', {
            owner: 'demo',
            name: 'alpha',
            platform: 'github',
            packageManager: 'pnpm',
            defaultBranch: 'main',
            executorKind: 'container',
        }))

        const result = await call(`/api/repos/importable?credentialId=${credentialId}`) as ImportableResponse
        expect(result.repos.find((r) => r.fullName === 'demo/alpha')).toMatchObject({ imported: true })
    })

    it('serves cached result on second call within TTL', async () => {
        // 第一次请求：fromCache=false，loader 被调一次
        const first = await call(`/api/repos/importable?credentialId=${credentialId}`) as ImportableResponse
        expect(first.fromCache).toBe(false)
        expect(listForAuthenticatedUser).toHaveBeenCalledTimes(1)

        // 第二次请求：fromCache=true，loader 不再被调
        const second = await call(`/api/repos/importable?credentialId=${credentialId}`) as ImportableResponse
        expect(second.fromCache).toBe(true)
        expect(second.repos).toHaveLength(2)
        expect(listForAuthenticatedUser).toHaveBeenCalledTimes(1)
    })

    it('forces refresh when ?fresh=true even with valid cache', async () => {
        // 预热缓存
        await call(`/api/repos/importable?credentialId=${credentialId}`)
        expect(listForAuthenticatedUser).toHaveBeenCalledTimes(1)

        // 强制刷新：跳过缓存读取，但新值写回缓存
        const fresh = await call(`/api/repos/importable?credentialId=${credentialId}&fresh=true`) as ImportableResponse
        expect(fresh.fromCache).toBe(false)
        expect(listForAuthenticatedUser).toHaveBeenCalledTimes(2)

        // 后续非 fresh 请求仍命中刷新后的缓存
        const next = await call(`/api/repos/importable?credentialId=${credentialId}`) as ImportableResponse
        expect(next.fromCache).toBe(true)
        expect(listForAuthenticatedUser).toHaveBeenCalledTimes(2)
    })

    it('propagates GitHub 401 as token permission error', async () => {
        listForAuthenticatedUser.mockRejectedValue({ status: 401, message: 'Bad credentials' })
        const err = await expectError(call(`/api/repos/importable?credentialId=${credentialId}`), 401)
        expect(err.data?.code).toBe('GITHUB_API_AUTH_FAILED')
    })

    it('wraps unknown GitHub errors as 502', async () => {
        listForAuthenticatedUser.mockRejectedValue({ status: 503, message: 'unavailable' })
        const err = await expectError(call(`/api/repos/importable?credentialId=${credentialId}`), 502)
        expect(err.data?.code).toBe('GITHUB_API_FETCH_FAILED')
    })

    // include=owners 路径
    describe('include=owners（Resource owner 化）', () => {
        it('返回 personal owner + 空 orgs（Classic PAT 默认路径）', async () => {
            listForAuthenticatedOrgs.mockResolvedValue({ data: [] })
            const result = await call(`/api/repos/importable?credentialId=${credentialId}&include=owners`) as { owners: { login: string, type: string }[] }

            expect(result.owners).toHaveLength(1)
            expect(result.owners[0]).toEqual({
                login: 'demo',
                type: 'User',
                avatarUrl: 'https://example.com/avatar',
            })
        })

        it('返回 personal + 多组织 owners（Classic PAT 完整路径）', async () => {
            listForAuthenticatedOrgs.mockResolvedValue({
                data: [
                    { login: 'org-1', avatar_url: 'https://example.com/org-1' },
                    { login: 'org-2', avatar_url: 'https://example.com/org-2' },
                ],
            })
            const result = await call(`/api/repos/importable?credentialId=${credentialId}&include=owners`) as { owners: { login: string, type: string }[] }

            expect(result.owners).toHaveLength(3)
            expect(result.owners[0]?.login).toBe('demo') // personal 永远排第一
            expect(result.owners[1]?.login).toBe('org-1')
            expect(result.owners[2]?.login).toBe('org-2')
        })

        it('Fine-grained PAT org-bound：GET /user 失败时兜底用 credential.ownerLogin', async () => {
            getAuthenticated.mockRejectedValue(new Error('403 Forbidden'))
            listForAuthenticatedOrgs.mockRejectedValue(new Error('403 Forbidden'))
            // credential.ownerLogin 由 seed 设置为 'demo'
            const result = await call(`/api/repos/importable?credentialId=${credentialId}&include=owners`) as { owners: { login: string, type: string }[] }

            expect(result.owners).toHaveLength(1)
            expect(result.owners[0]).toEqual({ login: 'demo', type: 'Organization' })
        })

        it('serves cached owners on second call within TTL', async () => {
            await call(`/api/repos/importable?credentialId=${credentialId}&include=owners`)
            const second = await call(`/api/repos/importable?credentialId=${credentialId}&include=owners`) as { owners: unknown[], fromCache: boolean }
            expect(second.fromCache).toBe(true)
            expect(getAuthenticated).toHaveBeenCalledTimes(1) // 缓存命中只调一次
        })

        it('respects ?fresh=true to bypass cache', async () => {
            await call(`/api/repos/importable?credentialId=${credentialId}&include=owners`)
            await call(`/api/repos/importable?credentialId=${credentialId}&include=owners&fresh=true`)
            expect(getAuthenticated).toHaveBeenCalledTimes(2)
        })
    })

    // owner 过滤路径
    describe('?owner=X 过滤（单端点契约）', () => {
        it('返回 ?owner=demo 的过滤结果', async () => {
            const result = await call(`/api/repos/importable?credentialId=${credentialId}&owner=demo`) as ImportableResponse
            expect(result.repos).toHaveLength(2)
            expect(result.repos.every((r) => r.owner === 'demo')).toBe(true)
        })

        // 回归：affiliation=owner 只返回认证用户名下仓库，org owner 必须走 listForOrg
        it('org owner 走 listForOrg（不再被 affiliation=owner 过滤成空）', async () => {
            getByUsername.mockResolvedValueOnce({ data: { login: 'dependfix', type: 'Organization' } })
            listForOrg.mockResolvedValueOnce({
                data: [
                    {
                        id: 21,
                        name: 'dependfix',
                        full_name: 'dependfix/dependfix',
                        owner: { login: 'dependfix' },
                        private: true,
                        fork: false,
                        archived: false,
                        disabled: false,
                        default_branch: 'master',
                        description: null,
                        permissions: { push: true },
                    },
                ],
            })

            const result = await call(`/api/repos/importable?credentialId=${credentialId}&owner=dependfix`) as ImportableResponse

            expect(result.repos).toHaveLength(1)
            expect(result.repos[0]).toMatchObject({ fullName: 'dependfix/dependfix', owner: 'dependfix', defaultBranch: 'master' })
            expect(getByUsername).toHaveBeenCalledWith({ username: 'dependfix' })
            expect(listForOrg).toHaveBeenCalledWith({ org: 'dependfix', type: 'all', per_page: 100, sort: 'updated' })
            expect(listForAuthenticatedUser).not.toHaveBeenCalled()
        })

        it('personal owner 仍走 listForAuthenticatedUser（保留私有仓库可见性）', async () => {
            getByUsername.mockResolvedValueOnce({ data: { login: 'demo', type: 'User' } })

            const result = await call(`/api/repos/importable?credentialId=${credentialId}&owner=demo`) as ImportableResponse

            expect(result.repos).toHaveLength(2)
            expect(listForAuthenticatedUser).toHaveBeenCalledWith({ affiliation: 'owner', per_page: 100, sort: 'updated' })
            expect(listForOrg).not.toHaveBeenCalled()
        })

        it('org 无授权时抛鉴权错误而非空列表', async () => {
            getByUsername.mockResolvedValueOnce({ data: { login: 'dependfix', type: 'Organization' } })
            listForOrg.mockRejectedValueOnce({ status: 403, message: 'Forbidden' })

            const err = await expectError(call(`/api/repos/importable?credentialId=${credentialId}&owner=dependfix`), 403)
            expect(err.data?.code).toBe('GITHUB_API_AUTH_FAILED')
        })

        it('没有 owner 时走 discoverOwners 兜底（向后兼容 affiliation 默认行为）', async () => {
            // 临时清空 credential.ownerLogin，触发 discoverOwners 兜底路径
            const ds = await import('#server/database').then((m) => m.ensureDatabaseInitialized())
            const repo = ds.getRepository('Credential')
            await repo.update({ id: credentialId }, { ownerLogin: null })
            getAuthenticated.mockClear()
            const result = await call(`/api/repos/importable?credentialId=${credentialId}`) as ImportableResponse
            expect(result.repos).toHaveLength(2)
            expect(getAuthenticated).toHaveBeenCalled() // 触发 discoverOwners 取 personal owner
        })

        it('?owner=other 返回空（不是当前凭据 owner）', async () => {
            const result = await call(`/api/repos/importable?credentialId=${credentialId}&owner=other`) as ImportableResponse
            expect(result.repos).toHaveLength(0)
        })
    })

    describe('GitHub App 凭据', () => {
        const appPem = '-----BEGIN PRIVATE KEY-----\nfake\n-----END PRIVATE KEY-----'
        const installationRepo = {
            id: 42,
            name: 'app-repo',
            full_name: 'AcmeOrg/app-repo',
            owner: { login: 'AcmeOrg', type: 'Organization', avatar_url: 'https://example.com/org.png' },
            private: true,
            fork: false,
            archived: false,
            permissions: { push: true },
            default_branch: 'main',
            description: null,
        }

        const createAppCredential = async (overrides: Record<string, unknown> = {}) => {
            const created = await credentialsIndexHandler(makeEvent('POST', '/api/credentials', {
                name: 'github-app-test',
                type: 'github-app',
                appId: '5701598',
                installationId: '181598934',
                encryptedPrivateKey: appPem,
                ...overrides,
            })) as { id: string }
            return created.id
        }

        it('用 installation token 列出 owner 与仓库（不再解密空 encryptedToken）', async () => {
            const appCredentialId = await createAppCredential()
            listInstallationRepos.mockResolvedValue({ total_count: 1, repositories: [installationRepo] })

            const owners = await call(`/api/repos/importable?credentialId=${appCredentialId}&include=owners`) as { owners: { login: string, type: string }[] }
            expect(owners.owners).toEqual([expect.objectContaining({ login: 'AcmeOrg', type: 'Organization' })])

            const repos = await call(`/api/repos/importable?credentialId=${appCredentialId}&owner=AcmeOrg`) as ImportableResponse
            expect(repos.repos.map((repo) => repo.fullName)).toEqual(['AcmeOrg/app-repo'])
            // 换取 token 走 App 认证，而不是 PAT 解密
            expect(createAppAuth).toHaveBeenCalledWith(expect.objectContaining({
                appId: '5701598',
                installationId: '181598934',
                privateKey: appPem,
            }))
        })

        it('PAT token 为空 → 400 CREDENTIAL_TOKEN_EMPTY（不复用 App 错误码）', async () => {
            const created = await credentialsIndexHandler(makeEvent('POST', '/api/credentials', {
                name: 'empty-pat',
                type: 'classic-pat',
                token: 'ghp_temporary',
                ownerLogin: 'demo',
            })) as { id: string }
            const ds = await ensureDatabaseInitialized()
            await ds.getRepository(Credential).update(
                { id: created.id },
                { encryptedToken: encryptToken('   ', getEncryptionKey()) },
            )

            const error = await expectError(call(`/api/repos/importable?credentialId=${created.id}`), 400)
            expect(error.data?.code).toBe('CREDENTIAL_TOKEN_EMPTY')
        })

        it('全量翻页并按 updated_at 倒序（与 PAT 路径一致）', async () => {
            const appCredentialId = await createAppCredential()
            const makeRepo = (id: number, name: string, updatedAt: string) => ({
                id,
                name,
                full_name: `AcmeOrg/${name}`,
                owner: { login: 'AcmeOrg', type: 'Organization' },
                private: false,
                fork: false,
                archived: false,
                default_branch: 'main',
                description: null,
                updated_at: updatedAt,
            })
            const page1 = [
                makeRepo(1, 'oldest', '2026-01-01T00:00:00Z'),
                makeRepo(2, 'newest', '2026-12-01T00:00:00Z'),
            ]
            const page2 = [makeRepo(3, 'middle', '2026-06-01T00:00:00Z')]
            listInstallationRepos.mockImplementation(async ({ page }: { page: number }) => (
                page === 1
                    ? { total_count: 3, repositories: page1 }
                    : { total_count: 3, repositories: page2 }
            ))

            const repos = await call(`/api/repos/importable?credentialId=${appCredentialId}&owner=AcmeOrg`) as ImportableResponse
            expect(repos.repos.map((repo) => repo.name)).toEqual(['newest', 'middle', 'oldest'])
            expect(repos.total).toBe(3)
            // 两页都请求过（不止首页 100 条）
            expect(listInstallationRepos.mock.calls.map(([params]) => params.page)).toEqual([1, 2])
        })

        it('total_count 缺失时按空页收敛（不无限翻页）', async () => {
            const appCredentialId = await createAppCredential()
            const repo = {
                id: 1,
                name: 'only',
                full_name: 'AcmeOrg/only',
                owner: { login: 'AcmeOrg', type: 'Organization' },
                private: false,
                fork: false,
                archived: false,
                default_branch: 'main',
                description: null,
                updated_at: '2026-01-01T00:00:00Z',
            }
            listInstallationRepos.mockImplementation(async ({ page }: { page: number }) => (
                page === 1 ? { repositories: [repo] } : { repositories: [] }
            ))

            const repos = await call(`/api/repos/importable?credentialId=${appCredentialId}&owner=AcmeOrg`) as ImportableResponse
            expect(repos.repos.map((item) => item.name)).toEqual(['only'])
            expect(listInstallationRepos.mock.calls.map(([params]) => params.page)).toEqual([1, 2])
        })

        it('超过 MAX_PAGES 时截断且不请求第 21 页（truncated 标记）', async () => {
            const appCredentialId = await createAppCredential()
            const pageRepos = (page: number) => Array.from({ length: 100 }, (_, index) => ({
                id: page * 1000 + index,
                name: `repo-${page}-${index}`,
                full_name: `AcmeOrg/repo-${page}-${index}`,
                owner: { login: 'AcmeOrg', type: 'Organization' },
                private: false,
                fork: false,
                archived: false,
                default_branch: 'main',
                description: null,
                updated_at: '2026-01-01T00:00:00Z',
            }))
            listInstallationRepos.mockImplementation(async ({ page }: { page: number }) => ({
                total_count: 9999,
                repositories: pageRepos(page),
            }))

            const repos = await call(`/api/repos/importable?credentialId=${appCredentialId}&owner=AcmeOrg`) as ImportableResponse
            expect(repos.repos).toHaveLength(2000)
            expect(repos.truncated).toBe(true)
            expect(listInstallationRepos.mock.calls.map(([params]) => params.page)).toHaveLength(20)
            expect(listInstallationRepos.mock.calls.some(([params]) => params.page === 21)).toBe(false)
        })

        it('缺 PEM 私钥时返回 400 CREDENTIAL_APP_CONFIG_INVALID（可读提示，不再是密文格式 500）', async () => {
            // 创建时必然带 privateKey；直接构造缺失行模拟历史 / 手工改库
            const appCredentialId = await createAppCredential()
            const ds = await ensureDatabaseInitialized()
            await ds.getRepository(Credential).update({ id: appCredentialId }, { encryptedPrivateKey: null })

            const error = await expectError(call(`/api/repos/importable?credentialId=${appCredentialId}&include=owners`), 400)
            expect(error.data?.code).toBe('CREDENTIAL_APP_CONFIG_INVALID')
        })
    })

})
