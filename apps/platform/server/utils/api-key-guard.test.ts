import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { makeEvent, setupMemoryDatabase, teardownMemoryDatabase } from '../../tests/api-helper'
import { getAuthInstance } from './auth'
import { hashApiKey } from './api-key'
import { requireV1Auth, resetApiKeyAuthFailureLog, resetApiKeyRateLimit } from './api-key-guard'
import { logger } from './logger'
import { sanitizeDeep, sanitizeString } from '#shared/sanitize'
import { ensureDatabaseInitialized } from '#server/database'
import { ApiRequestLog } from '#server/entities/api-request-log'
import { resolveOrganizationId } from '#server/utils/organization'
import { ApiKey } from '#server/entities/api-key'

/**
 * API key 守卫（自建存储，内存 SQLite + 真实 TypeORM 适配器）。
 * 覆盖：创建 / 校验 / 吊销、scope 缺失 403 + 访问日志、限流 429 + Retry-After、无凭据 401。
 */
describe('api-key guard', () => {
    let organizationId: string

    beforeAll(async () => {
        setupMemoryDatabase()
        const ds = await ensureDatabaseInitialized()
        organizationId = await resolveOrganizationId(ds)
        // 会话回退用例需要可用的 better-auth 实例（AUTH_MODE 由 runtimeConfig 提供）
        const auth = await getAuthInstance({
            authSecret: 'test-secret-not-default',
            smtpHost: '',
            registrationDisabled: false,
            bootstrapAdmin: true,
            authMode: 'public',
            allowedEmailDomains: [],
            blockedEmailDomains: [],
        })
        ;(globalThis as Record<string, unknown>).__dependfix_auth_instance__ = auth

    })

    afterAll(() => teardownMemoryDatabase())

    beforeEach(() => {
        resetApiKeyRateLimit()
        resetApiKeyAuthFailureLog()
        vi.unstubAllEnvs()
    })

    let keySequence = 0
    const createKey = async (scopes: string[], name = 'test') => {
        const ds = await ensureDatabaseInitialized()
        keySequence += 1
        const key = `dfk_testkey${keySequence}abcdefghijklmnopqrstuvwxyz0123456789`
        const saved = await ds.getRepository(ApiKey).save(ds.getRepository(ApiKey).create({
            name,
            start: key.slice(0, 8),
            referenceId: organizationId,
            prefix: 'dfk_',
            key: hashApiKey(key),
            enabled: true,
            requestCount: 0,
            metadata: JSON.stringify({ scopes }),
        }))
        return { id: saved.id, key }
    }

    it('creates a dfk_ key, verifies it and exposes organization/scopes', async () => {
        const created = await createKey(['read'])
        expect(created.key.startsWith('dfk_')).toBe(true)

        const event = makeEvent('GET', '/api/v1/repos', undefined, { authorization: `Bearer ${created.key}` })
        const auth = await requireV1Auth(event, { requireScope: 'read' })
        expect(auth.kind).toBe('api-key')
        expect(auth.organizationId).toBe(organizationId)
        expect(auth.scopes).toEqual(['read'])

        const ds = await ensureDatabaseInitialized()
        const logs = await ds.getRepository(ApiRequestLog).find()
        expect(logs.some((log) => log.apiKeyId === created.id && log.statusCode === 200)).toBe(true)
    })

    it('rejects a key without read scope with 403 and writes an access log', async () => {
        const created = await createKey([], 'no-scope')
        const event = makeEvent('GET', '/api/v1/runs', undefined, { authorization: `Bearer ${created.key}` })

        await expect(requireV1Auth(event, { requireScope: 'read' })).rejects.toMatchObject({ statusCode: 403 })

        const ds = await ensureDatabaseInitialized()
        const logs = await ds.getRepository(ApiRequestLog).find({ where: { statusCode: 403 } })
        expect(logs.some((log) => log.apiKeyId === created.id)).toBe(true)
    })

    it('rejects an empty requireScope list with 403 and writes an access log', async () => {
        const created = await createKey(['read'], 'empty-scope-config')
        const event = makeEvent('GET', '/api/v1/repos', undefined, { authorization: `Bearer ${created.key}` })

        await expect(requireV1Auth(event, { requireScope: [] })).rejects.toMatchObject({ statusCode: 403 })

        const ds = await ensureDatabaseInitialized()
        const logs = await ds.getRepository(ApiRequestLog).find({ where: { statusCode: 403 } })
        expect(logs.some((log) => log.apiKeyId === created.id)).toBe(true)
    })

    it('要求调用方在类型层声明 requireScope', () => {
        const callWithoutScope = () =>
            // @ts-expect-error requireScope 必填：漏传应在编译期失败，而不是默认放行
            requireV1Auth(makeEvent('GET', '/api/v1/repos'))
        expect(callWithoutScope).toBeTypeOf('function')
    })

    it('rejects missing credentials with 401', async () => {
        await expect(requireV1Auth(makeEvent('GET', '/api/v1/repos'), { requireScope: 'read' }))
            .rejects.toMatchObject({ statusCode: 401 })
    })

    it('enforces the regular rate limit and sets Retry-After', async () => {
        vi.stubEnv('API_KEY_RATE_LIMIT_REGULAR_MAX', '1')
        const created = await createKey(['read'], 'rate-limited')

        const first = makeEvent('GET', '/api/v1/repos', undefined, { authorization: `Bearer ${created.key}` })
        await expect(requireV1Auth(first, { requireScope: 'read' })).resolves.toMatchObject({ kind: 'api-key' })

        const second = makeEvent('GET', '/api/v1/repos', undefined, { authorization: `Bearer ${created.key}` })
        await expect(requireV1Auth(second, { requireScope: 'read' })).rejects.toMatchObject({ statusCode: 429 })
        const header = second.node.res.getHeader('Retry-After')
        expect(Number(header)).toBeGreaterThan(0)
    })

    it('rejects expired and disabled keys with 401', async () => {
        const expired = await createKey(['read'], 'expired')
        const ds = await ensureDatabaseInitialized()
        await ds.getRepository(ApiKey).update({ id: expired.id }, { expiresAt: new Date(Date.now() - 1000) })
        await expect(requireV1Auth(
            makeEvent('GET', '/api/v1/repos', undefined, { authorization: `Bearer ${expired.key}` }),
            { requireScope: 'read' },
        )).rejects.toMatchObject({ statusCode: 401 })

        const disabled = await createKey(['read'], 'disabled')
        await ds.getRepository(ApiKey).update({ id: disabled.id }, { enabled: false })
        await expect(requireV1Auth(
            makeEvent('GET', '/api/v1/repos', undefined, { authorization: `Bearer ${disabled.key}` }),
            { requireScope: 'read' },
        )).rejects.toMatchObject({ statusCode: 401 })
    })

    it('enforces the log-endpoint rate limit tier separately', async () => {
        vi.stubEnv('API_KEY_RATE_LIMIT_LOG_MAX', '1')
        const created = await createKey(['read'], 'log-tier')
        const first = makeEvent('GET', '/api/v1/runs/x/logs', undefined, { authorization: `Bearer ${created.key}` })
        await expect(requireV1Auth(first, { rateLimitClass: 'log', requireScope: 'read' })).resolves.toMatchObject({ kind: 'api-key' })
        const second = makeEvent('GET', '/api/v1/runs/x/logs', undefined, { authorization: `Bearer ${created.key}` })
        await expect(requireV1Auth(second, { rateLimitClass: 'log', requireScope: 'read' })).rejects.toMatchObject({ statusCode: 429 })
    })

    it('updates lastRequest / requestCount on successful use', async () => {
        const created = await createKey(['read'], 'usage')
        await requireV1Auth(
            makeEvent('GET', '/api/v1/repos', undefined, { authorization: `Bearer ${created.key}` }),
            { requireScope: 'read' },
        )
        const ds = await ensureDatabaseInitialized()
        const stored = await ds.getRepository(ApiKey).findOneOrFail({ where: { id: created.id } })
        expect(stored.lastRequest).not.toBeNull()
        expect(stored.requestCount).toBe(1)
    })

    it('logs invalid key attempts once per IP + key hint without the full key', async () => {
        const warn = vi.spyOn(logger, 'warn')
        warn.mockClear()
        const invalid = 'dfk_invalidprefix_should_not_be_logged_in_full'
        const event = makeEvent('GET', '/api/v1/repos', undefined, { authorization: `Bearer ${invalid}` })
        await expect(requireV1Auth(event, { requireScope: 'read' })).rejects.toMatchObject({ statusCode: 401 })
        await expect(requireV1Auth(
            makeEvent('GET', '/api/v1/repos', undefined, { authorization: `Bearer ${invalid}` }),
            { requireScope: 'read' },
        )).rejects.toMatchObject({ statusCode: 401 })

        const calls = warn.mock.calls.filter(([message]) => message === '[v1][auth] invalid api key')
        expect(calls).toHaveLength(1)
        const meta = calls[0]![1] as Record<string, unknown>
        expect(meta).toMatchObject({ keyHint: invalid.slice(4, 8), reason: 'not_found' })
        expect(JSON.stringify(meta)).not.toContain(invalid)
        // keyHint 不带 dfk_ 前缀，脱敏层原样保留；完整 key 仍被抹平
        expect((sanitizeDeep({ keyHint: meta.keyHint }) as { keyHint: string }).keyHint).toBe(meta.keyHint)
        expect(sanitizeString(invalid)).toBe('dfk_***')
        warn.mockRestore()
    })

    it('caps invalid key attempt logs per IP', async () => {
        const warn = vi.spyOn(logger, 'warn')
        warn.mockClear()
        const hints: string[] = []
        for (let index = 0; index < 8; index += 1) {
            const invalid = `dfk_a${index}bcdefghijklmnop`
            hints.push(invalid.slice(4, 8))
            await expect(requireV1Auth(
                makeEvent('GET', '/api/v1/repos', undefined, { authorization: `Bearer ${invalid}` }),
                { requireScope: 'read' },
            )).rejects.toMatchObject({ statusCode: 401 })
        }
        const calls = warn.mock.calls.filter(([message]) => message === '[v1][auth] invalid api key')
        expect(calls).toHaveLength(5)
        const loggedHints = calls.map(([, meta]) => (meta as { keyHint: string }).keyHint)
        expect(new Set(loggedHints).size).toBe(5)
        expect(loggedHints.every((hint) => hints.includes(hint))).toBe(true)
        warn.mockRestore()
    })

    it('any-of scope：logs key 可通过 [read, logs]，但不能通过仅 read', async () => {
        const created = await createKey(['logs'], 'logs-only')
        const logsEvent = makeEvent('GET', '/api/v1/runs/r1/logs', undefined, { authorization: `Bearer ${created.key}` })
        await expect(requireV1Auth(logsEvent, { requireScope: ['read', 'logs'], rateLimitClass: 'log' }))
            .resolves.toMatchObject({ scopes: ['logs'] })

        const reposEvent = makeEvent('GET', '/api/v1/repos', undefined, { authorization: `Bearer ${created.key}` })
        await expect(requireV1Auth(reposEvent, { requireScope: 'read' })).rejects.toMatchObject({ statusCode: 403 })
    })

    it('rejects a revoked key immediately', async () => {
        const created = await createKey(['read'], 'revoked')
        const ds = await ensureDatabaseInitialized()
        await ds.getRepository(ApiKey).delete({ id: created.id })

        const event = makeEvent('GET', '/api/v1/repos', undefined, { authorization: `Bearer ${created.key}` })
        await expect(requireV1Auth(event, { requireScope: 'read' })).rejects.toMatchObject({ statusCode: 401 })
    })

    it('旧 key 在轮换宽限期内仍可用，宽限期结束后 401 并落 enabled=false', async () => {
        const ds = await ensureDatabaseInitialized()
        const within = await createKey(['read'], 'rotating-within-grace')
        await ds.getRepository(ApiKey).update({ id: within.id }, {
            metadata: JSON.stringify({
                scopes: ['read'],
                rotatedTo: 'new-key-id',
                graceEndsAt: new Date(Date.now() + 60_000).toISOString(),
            }),
        })
        await expect(requireV1Auth(
            makeEvent('GET', '/api/v1/repos', undefined, { authorization: `Bearer ${within.key}` }),
            { requireScope: 'read' },
        )).resolves.toMatchObject({ kind: 'api-key' })

        const expired = await createKey(['read'], 'rotating-grace-over')
        await ds.getRepository(ApiKey).update({ id: expired.id }, {
            metadata: JSON.stringify({
                scopes: ['read'],
                rotatedTo: 'new-key-id',
                graceEndsAt: new Date(Date.now() - 1000).toISOString(),
            }),
        })
        await expect(requireV1Auth(
            makeEvent('GET', '/api/v1/repos', undefined, { authorization: `Bearer ${expired.key}` }),
            { requireScope: 'read' },
        )).rejects.toMatchObject({ statusCode: 401 })
        const stored = await ds.getRepository(ApiKey).findOneOrFail({ where: { id: expired.id } })
        expect(stored.enabled).toBe(false)
    })
})
