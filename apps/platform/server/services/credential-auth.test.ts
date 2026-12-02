import { beforeEach, describe, expect, it, vi } from 'vitest'
import { encryptToken } from './credential.service'
import {
    __resetCredentialAuthCacheForTesting,
    CredentialConfigurationError,
    isGitHubAppCredential,
    resolveCredentialCommitAuthor,
    resolveCredentialToken,
} from './credential-auth'
import type { Credential } from '#server/entities/credential'

const { restGetByUsername, restGetAuthenticated, restRequest } = vi.hoisted(() => ({
    restGetByUsername: vi.fn(),
    restGetAuthenticated: vi.fn(),
    restRequest: vi.fn(),
}))
vi.mock('@octokit/rest', () => ({
    Octokit: class {
        users = { getByUsername: restGetByUsername, getAuthenticated: restGetAuthenticated }
        request = restRequest
    },
}))

const { createAppAuth, mintInstallation } = vi.hoisted(() => {
    const mint = vi.fn()
    return {
        mintInstallation: mint,
        createAppAuth: vi.fn(() => mint),
    }
})

vi.mock('@octokit/auth-app', () => ({ createAppAuth }))

const KEY = 'credential-auth-test-key'

const baseCredential = (overrides: Partial<Credential>): Credential => ({
    id: 'cred-1',
    createdAt: new Date('2026-12-01T00:00:00Z'),
    updatedAt: new Date('2026-12-01T00:00:00Z'),
    type: 'classic-pat',
    encryptedToken: '',
    appId: null,
    encryptedPrivateKey: null,
    installationId: null,
    ...overrides,
} as unknown as Credential)

describe('resolveCredentialToken', () => {
    beforeEach(() => {
        __resetCredentialAuthCacheForTesting()
        createAppAuth.mockClear()
        mintInstallation.mockReset()
    })

    it('PAT：解密 encryptedToken', async () => {
        const credential = baseCredential({
            type: 'fine-grained-pat',
            encryptedToken: encryptToken('github_pat_test', KEY),
        })
        await expect(resolveCredentialToken(credential, { encryptionKey: KEY })).resolves.toBe('github_pat_test')
        expect(createAppAuth).not.toHaveBeenCalled()
    })

    it('PAT：token 为空时抛配置错误（可读提示，而不是密文格式异常）', async () => {
        const credential = baseCredential({ type: 'classic-pat', encryptedToken: encryptToken('  ', KEY) })
        await expect(resolveCredentialToken(credential, { encryptionKey: KEY }))
            .rejects.toBeInstanceOf(CredentialConfigurationError)
    })

    it('GitHub App：用 appId + PEM + installationId 换取 installation token，并按凭据缓存', async () => {
        const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString()
        mintInstallation.mockResolvedValue({ token: 'ghs_installation', expiresAt })
        const credential = baseCredential({
            type: 'github-app',
            encryptedPrivateKey: encryptToken('-----BEGIN PRIVATE KEY-----', KEY),
            appId: '5701598',
            installationId: '181598934',
        })

        await expect(resolveCredentialToken(credential, { encryptionKey: KEY })).resolves.toBe('ghs_installation')
        expect(createAppAuth).toHaveBeenCalledWith({
            appId: '5701598',
            privateKey: '-----BEGIN PRIVATE KEY-----',
            installationId: '181598934',
        })
        expect(mintInstallation).toHaveBeenCalledWith({ type: 'installation' })

        // 第二次调用命中缓存：不再签名 JWT / 换取 token
        await expect(resolveCredentialToken(credential, { encryptionKey: KEY })).resolves.toBe('ghs_installation')
        expect(mintInstallation).toHaveBeenCalledTimes(1)
    })

    it('GitHub App：并发请求共享同一次换取（in-flight 合并，不重复签 JWT）', async () => {
        let resolveMint: ((value: { token: string, expiresAt: string }) => void) | undefined
        mintInstallation.mockImplementation(() => new Promise((resolve) => {
            resolveMint = resolve
        }))
        const credential = baseCredential({
            type: 'github-app',
            encryptedPrivateKey: encryptToken('pem', KEY),
            appId: '1',
            installationId: '2',
        })

        const first = resolveCredentialToken(credential, { encryptionKey: KEY })
        const second = resolveCredentialToken(credential, { encryptionKey: KEY })
        expect(resolveMint).toBeTypeOf('function')
        resolveMint?.({ token: 'ghs_shared', expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString() })

        await expect(Promise.all([first, second])).resolves.toEqual(['ghs_shared', 'ghs_shared'])
        expect(mintInstallation).toHaveBeenCalledTimes(1)
    })

    it('GitHub App：距过期不足 5 分钟即重新换取（提前刷新窗口）', async () => {
        mintInstallation
            .mockResolvedValueOnce({ token: 'ghs_near-expiry', expiresAt: new Date(Date.now() + 4 * 60 * 1000).toISOString() })
            .mockResolvedValueOnce({ token: 'ghs_refreshed', expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString() })
        const credential = baseCredential({
            type: 'github-app',
            encryptedPrivateKey: encryptToken('pem', KEY),
            appId: '1',
            installationId: '2',
        })

        expect(await resolveCredentialToken(credential, { encryptionKey: KEY })).toBe('ghs_near-expiry')
        // 4 分钟有效期落在 5 分钟刷新窗口内：第二次立即重新换取，不复用临界 token
        expect(await resolveCredentialToken(credential, { encryptionKey: KEY })).toBe('ghs_refreshed')
        expect(mintInstallation).toHaveBeenCalledTimes(2)
    })

    it('GitHub App：缓存过期后重新换取；凭据编辑（updatedAt 变化）不复用旧缓存', async () => {
        mintInstallation
            .mockResolvedValueOnce({ token: 'ghs_first', expiresAt: new Date(Date.now() + 3 * 60 * 1000).toISOString() })
            .mockResolvedValueOnce({ token: 'ghs_second', expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString() })
            .mockResolvedValueOnce({ token: 'ghs_edited', expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString() })
        const credential = baseCredential({
            type: 'github-app',
            encryptedPrivateKey: encryptToken('pem', KEY),
            appId: '1',
            installationId: '2',
        })

        expect(await resolveCredentialToken(credential, { encryptionKey: KEY })).toBe('ghs_first')
        // 提前 5 分钟刷新：3 分钟有效期在 5 分钟后的 now 已落在窗口内，必须重新换取
        expect(await resolveCredentialToken(credential, { encryptionKey: KEY, now: Date.now() + 5 * 60 * 1000 }))
            .toBe('ghs_second')
        expect(mintInstallation).toHaveBeenCalledTimes(2)

        const edited = baseCredential({
            type: 'github-app',
            encryptedPrivateKey: encryptToken('pem', KEY),
            appId: '1',
            installationId: '2',
            updatedAt: new Date(Date.now() + 1000),
        })
        expect(await resolveCredentialToken(edited, { encryptionKey: KEY })).toBe('ghs_edited')
        expect(mintInstallation).toHaveBeenCalledTimes(3)
    })

    it.each([
        ['缺 App ID', { appId: null }],
        ['缺 Installation ID', { installationId: null }],
        ['缺 PEM 私钥', { encryptedPrivateKey: null }],
    ])('GitHub App：%s 时抛配置错误', async (_label, overrides) => {
        const credential = baseCredential({
            type: 'github-app',
            encryptedPrivateKey: encryptToken('pem', KEY),
            appId: '1',
            installationId: '2',
            ...overrides,
        })
        await expect(resolveCredentialToken(credential, { encryptionKey: KEY }))
            .rejects.toBeInstanceOf(CredentialConfigurationError)
        expect(mintInstallation).not.toHaveBeenCalled()
    })

    it('配置失败负缓存：60s 内重复调用不再请求 GitHub，过期后允许重试', async () => {
        mintInstallation.mockRejectedValue({ status: 404 })
        const credential = baseCredential({
            type: 'github-app',
            encryptedPrivateKey: encryptToken('pem', KEY),
            appId: '1',
            installationId: '404404',
        })

        await expect(resolveCredentialToken(credential, { encryptionKey: KEY }))
            .rejects.toMatchObject({ name: 'CredentialConfigurationError', reason: 'installation-not-found' })
        // 负缓存生效：第二次不再调用 auth
        await expect(resolveCredentialToken(credential, { encryptionKey: KEY }))
            .rejects.toMatchObject({ reason: 'installation-not-found' })
        expect(mintInstallation).toHaveBeenCalledTimes(1)

        // 60s 后允许重试（配置可能已被修正）
        mintInstallation.mockResolvedValue({ token: 'ghs_after-fix', expiresAt: new Date(Date.now() + 3600_000).toISOString() })
        expect(await resolveCredentialToken(credential, { encryptionKey: KEY, now: Date.now() + 61_000 }))
            .toBe('ghs_after-fix')
        expect(mintInstallation).toHaveBeenCalledTimes(2)
    })

    it('缺 updatedAt 时不参与缓存（避免不同凭据共享同一缓存键）', async () => {
        mintInstallation.mockResolvedValue({ token: 'ghs_nocache', expiresAt: new Date(Date.now() + 3600_000).toISOString() })
        const credential = baseCredential({
            type: 'github-app',
            encryptedPrivateKey: encryptToken('pem', KEY),
            appId: '1',
            installationId: '2',
            updatedAt: undefined as unknown as Date,
        })

        expect(await resolveCredentialToken(credential, { encryptionKey: KEY })).toBe('ghs_nocache')
        expect(await resolveCredentialToken(credential, { encryptionKey: KEY })).toBe('ghs_nocache')
        expect(mintInstallation).toHaveBeenCalledTimes(2)
    })

    it.each([
        ['403（App 无权限/未安装）', { status: 403 }, 'installation-forbidden'],
        ['401（凭据被吊销）', { status: 401 }, 'installation-forbidden'],
        ['PEM 解析 / JWT 签名失败（无 status）', new Error('error:1E08010C:DECODER routines::unsupported'), 'private-key-invalid'],
    ])('App 换取失败分类：%s → %s', async (_label, error, reason) => {
        mintInstallation.mockRejectedValue(error)
        const credential = baseCredential({
            type: 'github-app',
            encryptedPrivateKey: encryptToken('pem', KEY),
            appId: '1',
            installationId: '2',
        })
        await expect(resolveCredentialToken(credential, { encryptionKey: KEY }))
            .rejects.toMatchObject({ name: 'CredentialConfigurationError', reason })
    })

    it('App 换取遇 403 限流（retry-after / x-ratelimit-remaining=0）→ 原样上抛，不误判为配置错误', async () => {
        mintInstallation.mockRejectedValue(Object.assign(new Error('You have exceeded a secondary rate limit'), {
            status: 403,
            response: { headers: { 'retry-after': '60', 'x-ratelimit-remaining': '0' } },
        }))
        const credential = baseCredential({
            type: 'github-app',
            encryptedPrivateKey: encryptToken('pem', KEY),
            appId: '1',
            installationId: '2',
        })
        await expect(resolveCredentialToken(credential, { encryptionKey: KEY }))
            .rejects.not.toMatchObject({ name: 'CredentialConfigurationError' })
    })

    it('其它 status（422 等）原样上抛', async () => {
        mintInstallation.mockRejectedValue(Object.assign(new Error('unprocessable'), { status: 422 }))
        const credential = baseCredential({
            type: 'github-app',
            encryptedPrivateKey: encryptToken('pem', KEY),
            appId: '1',
            installationId: '2',
        })
        await expect(resolveCredentialToken(credential, { encryptionKey: KEY }))
            .rejects.not.toMatchObject({ name: 'CredentialConfigurationError' })
    })

    it('GitHub App：GitHub 未返回 token 时抛配置错误', async () => {
        mintInstallation.mockResolvedValue({})
        const credential = baseCredential({
            type: 'github-app',
            encryptedPrivateKey: encryptToken('pem', KEY),
            appId: '1',
            installationId: '2',
        })
        await expect(resolveCredentialToken(credential, { encryptionKey: KEY }))
            .rejects.toBeInstanceOf(CredentialConfigurationError)
    })

    it('isGitHubAppCredential 只认 github-app', () => {
        expect(isGitHubAppCredential({ type: 'github-app' })).toBe(true)
        expect(isGitHubAppCredential({ type: 'classic-pat' })).toBe(false)
        expect(isGitHubAppCredential({ type: 'fine-grained-pat' })).toBe(false)
    })
})

describe('resolveCredentialCommitAuthor（安装 bot 归属）', () => {
    beforeEach(() => {
        __resetCredentialAuthCacheForTesting()
    })

    const fetchBotIdentity = async () => ({ login: 'caomeiyouren-app[bot]', id: 49699333 })

    it('App 凭据 → noreply 邮箱用 bot user ID（不是 App ID）', async () => {
        const credential = baseCredential({
            type: 'github-app',
            appId: '5701598',
            installationId: '181598934',
        })
        await expect(resolveCredentialCommitAuthor(credential, 'ghs_token', { fetchBotIdentity }))
            .resolves.toEqual({
                name: 'caomeiyouren-app[bot]',
                email: '49699333+caomeiyouren-app[bot]@users.noreply.github.com',
            })
    })

    it('PAT 凭据 → undefined（继续用固定作者）', async () => {
        await expect(resolveCredentialCommitAuthor(baseCredential({ type: 'classic-pat' }), 'ghp_token', { fetchBotIdentity }))
            .resolves.toBeUndefined()
    })

    it('bot 身份读取失败由调用方处理（这里直接上抛，调用点 catch 后回退）', async () => {
        const credential = baseCredential({ type: 'github-app' })
        await expect(resolveCredentialCommitAuthor(credential, 'ghs_token', {
            fetchBotIdentity: async () => {
                throw new Error('403')
            },
        })).rejects.toThrow('403')
    })

    it('相同凭据命中缓存（不重复请求 bot 身份）', async () => {
        __resetCredentialAuthCacheForTesting()
        let calls = 0
        const fetch = async () => {
            calls += 1
            return { login: 'bot[bot]', id: 7 }
        }
        const credential = baseCredential({ type: 'github-app', updatedAt: new Date() })
        await resolveCredentialCommitAuthor(credential, 't', { fetchBotIdentity: fetch })
        await resolveCredentialCommitAuthor(credential, 't', { fetchBotIdentity: fetch })
        expect(calls).toBe(1)
    })
})

describe('resolveCredentialCommitAuthor（真实端点契约，离线）', () => {
    beforeEach(() => {
        __resetCredentialAuthCacheForTesting()
        createAppAuth.mockReset()
        restGetByUsername.mockReset()
        restGetAuthenticated.mockReset()
        restRequest.mockReset()
    })

    it('botLogin 路径：补 [bot] 后调 GET /users/{login}，从不调 GET /user', async () => {
        restGetByUsername.mockResolvedValue({ data: { login: 'my-app[bot]', id: 42, type: 'Bot' } })
        const credential = baseCredential({ type: 'github-app', appId: '1', installationId: '2', botLogin: 'my-app' })

        await expect(resolveCredentialCommitAuthor(credential, 'ghs_token')).resolves.toEqual({
            name: 'my-app[bot]',
            email: '42+my-app[bot]@users.noreply.github.com',
        })
        expect(restGetByUsername).toHaveBeenCalledWith({ username: 'my-app[bot]' })
        expect(restGetAuthenticated).not.toHaveBeenCalled()
    })

    it('botLogin 缺省：App JWT 读 GET /app 取 slug → GET /users/{slug}[bot]', async () => {
        createAppAuth.mockReturnValue((async (options: { type?: string }) => (
            options.type === 'app' ? { token: 'jwt_token' } : { token: 'inst_token' }
        )) as never)
        restRequest.mockResolvedValue({ data: { slug: 'my-app' } })
        restGetByUsername.mockResolvedValue({ data: { login: 'my-app[bot]', id: 42, type: 'Bot' } })
        const credential = baseCredential({
            type: 'github-app',
            appId: '1',
            installationId: '2',
            encryptedPrivateKey: encryptToken('pem', KEY),
            botLogin: null,
        })

        await expect(resolveCredentialCommitAuthor(credential, 'ghs_token', { encryptionKey: KEY }))
            .resolves.toMatchObject({ email: '42+my-app[bot]@users.noreply.github.com' })
        expect(restRequest).toHaveBeenCalledWith('GET /app')
        expect(restGetByUsername).toHaveBeenCalledWith({ username: 'my-app[bot]' })
        expect(restGetAuthenticated).not.toHaveBeenCalled()
    })

    it('误填真人 login（type != Bot）→ 拒绝归属', async () => {
        restGetByUsername.mockResolvedValue({ data: { login: 'alice', id: 9, type: 'User' } })
        const credential = baseCredential({ type: 'github-app', appId: '1', installationId: '2', botLogin: 'alice' })
        await expect(resolveCredentialCommitAuthor(credential, 'ghs_token'))
            .rejects.toMatchObject({ name: 'CredentialConfigurationError' })
    })
})
