import { generateKeyPairSync } from 'node:crypto'
import nock from 'nock'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { encryptToken } from './credential.service'
import { __resetCredentialAuthCacheForTesting, resolveCredentialToken } from './credential-auth'
import type { Credential } from '#server/entities/credential'

/**
 * 真实 `@octokit/auth-app` 路径冒烟（不 mock 库）：
 * 用 `crypto` 生成真实 RSA 私钥，nock 拦截 `POST /app/installations/{id}/access_tokens`，
 * 验证「App 认证 → installation token → 返回字段解析」这条生产形态成立。
 * mock 单测无法证伪 auth-app 的调用形态（历史上曾出现调用形态错误、单测全绿但生产必抛）。
 */
const KEY = 'credential-auth-smoke-key'

const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const PEM = privateKey.export({ type: 'pkcs1', format: 'pem' }).toString()

const appCredential = (overrides: Partial<Credential> & { installationId: string }): Credential => ({
    id: `smoke-${overrides.installationId}`,
    createdAt: new Date(),
    updatedAt: new Date(),
    type: 'github-app',
    encryptedToken: '',
    appId: '5701598',
    encryptedPrivateKey: encryptToken(PEM, KEY),
    ...overrides,
} as unknown as Credential)

describe('resolveCredentialToken（真实 auth-app 路径）', () => {
    beforeAll(() => {
        nock.disableNetConnect()
    })

    afterAll(() => {
        nock.enableNetConnect()
    })

    it('用 App JWT 换取 installation token，并解析 GitHub 返回的 token / expires_at', async () => {
        __resetCredentialAuthCacheForTesting()
        const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString()
        const scope = nock('https://api.github.com')
            .post('/app/installations/181598934/access_tokens')
            .reply(201, { token: 'ghs_smoke-installation-token', expires_at: expiresAt })

        await expect(resolveCredentialToken(appCredential({ installationId: '181598934' }), { encryptionKey: KEY }))
            .resolves.toBe('ghs_smoke-installation-token')
        expect(scope.isDone()).toBe(true)
    })

    it('Installation ID 不存在（404）→ CredentialConfigurationError(installation-not-found)', async () => {
        __resetCredentialAuthCacheForTesting()
        nock('https://api.github.com')
            .post('/app/installations/404404/access_tokens')
            .reply(404, { message: 'Not Found' })

        await expect(resolveCredentialToken(appCredential({ installationId: '404404' }), { encryptionKey: KEY }))
            .rejects.toMatchObject({ name: 'CredentialConfigurationError', reason: 'installation-not-found' })
    })

    it('GitHub 5xx 原样上抛（不伪装成配置错误，保留环境型失败语义）', async () => {
        __resetCredentialAuthCacheForTesting()
        nock('https://api.github.com')
            .post('/app/installations/500500/access_tokens')
            .reply(500, { message: 'boom' })

        await expect(resolveCredentialToken(appCredential({ installationId: '500500' }), { encryptionKey: KEY }))
            .rejects.not.toMatchObject({ name: 'CredentialConfigurationError' })
    })
})
