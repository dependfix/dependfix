import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { makeEvent, setupMemoryDatabase, teardownMemoryDatabase } from '../../../../tests/api-helper'
import listHandler from './index.get'
import createHandler, { resetApiKeyCreateLimit } from './index.post'
import deleteHandler from './[id].delete'
import rotateHandler from './[id]/rotate.post'
import { ensureDatabaseInitialized } from '#server/database'
import { resolveOrganizationId } from '#server/utils/organization'
import { ApiKey } from '#server/entities/api-key'
import { ApiRequestLog } from '#server/entities/api-request-log'
import { AuditEvent } from '#server/entities/audit-event'
import { Organization } from '#server/entities/organization'
import { hashApiKey, readApiKeyScopes, verifyApiKeyHash } from '#server/utils/api-key'

vi.mock('#server/utils/guard', () => ({
    requireRole: vi.fn(async () => ({ user: { id: 'u1', email: 'admin@test.dev' } })),
}))

let sequence = 0
const seedKey = async (organizationId: string, scopes: string[] = ['read'], overrides: Record<string, unknown> = {}) => {
    sequence += 1
    const ds = await ensureDatabaseInitialized()
    const plaintext = `dfk_test${sequence}plaintext`
    return ds.getRepository(ApiKey).save(ds.getRepository(ApiKey).create({
        name: `key ${sequence}`,
        prefix: 'dfk_',
        start: plaintext.slice(0, 8),
        referenceId: organizationId,
        key: hashApiKey(plaintext),
        enabled: true,
        requestCount: 0,
        // 默认有效期取「相对当前时刻一年」而不是固定日期：固定日期会在未来某天变成已过期，
        // 让所有依赖默认值的用例集体失败（时间炸弹）。
        expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
        metadata: JSON.stringify({ scopes }),
        ...overrides,
    }))
}

describe('/api/v1/keys key 管理', () => {
    let organizationId: string

    beforeAll(async () => {
        setupMemoryDatabase()
        const ds = await ensureDatabaseInitialized()
        organizationId = await resolveOrganizationId(ds)
    })

    afterAll(() => teardownMemoryDatabase())

    beforeEach(async () => {
        vi.clearAllMocks()
        vi.unstubAllEnvs()
        resetApiKeyCreateLimit()
        const ds = await ensureDatabaseInitialized()
        await ds.getRepository(ApiKey).clear()
    })

    it('列表只返回前缀与元数据，不返回明文 / 哈希', async () => {
        const seeded = await seedKey(organizationId)
        const body = await listHandler(makeEvent('GET', '/api/v1/keys')) as {
            items: Record<string, unknown>[]
            total: number
        }
        const row = body.items.find((item) => item.id === seeded.id)
        expect(row).toBeTruthy()
        expect(row).toMatchObject({ id: seeded.id, prefix: 'dfk_', scopes: ['read'] })
        expect(row).not.toHaveProperty('key')
        expect(row).not.toHaveProperty('referenceId')
    })

    it('创建返回一次性明文、90 天 TTL 与 read scope，且存储的是哈希', async () => {
        const body = await createHandler(makeEvent('POST', '/api/v1/keys', { name: 'ci' })) as {
            id: string
            key: string
            expiresAt: Date
        }
        expect(body.key.startsWith('dfk_')).toBe(true)
        const ttlDays = (body.expiresAt.getTime() - Date.now()) / (24 * 60 * 60 * 1000)
        expect(ttlDays).toBeGreaterThan(89)
        expect(ttlDays).toBeLessThan(91)

        const ds = await ensureDatabaseInitialized()
        const stored = await ds.getRepository(ApiKey).findOneOrFail({ where: { id: body.id } })
        expect(stored.key).not.toBe(body.key)
        expect(verifyApiKeyHash(body.key, stored.key)).toBe(true)
        expect(readApiKeyScopes(stored.metadata)).toEqual(['read'])

        const logs = await ds.getRepository(ApiRequestLog).find({ where: { apiKeyId: body.id } })
        expect(logs.some((log) => log.statusCode === 200)).toBe(true)

        const audit = await ds.getRepository(AuditEvent).find({ where: { type: 'api_key_created' } })
        const createdEvents = audit.filter((event) => (event.payloadJson ?? '').includes(body.id))
        expect(createdEvents).toHaveLength(1)
        const created = createdEvents[0]!
        expect(created.severity).toBe('info')
        expect(JSON.parse(created.payloadJson!)).toMatchObject({ action: 'created', keyId: body.id })
        expect(created.payloadJson).not.toContain(body.key)
        expect(created.payloadJson).not.toContain(stored.key)
    })

    it('创建可指定 scope=logs 与 expiresInDays=30', async () => {
        const body = await createHandler(makeEvent('POST', '/api/v1/keys', {
            name: 'logs-only',
            scope: 'logs',
            expiresInDays: 30,
        })) as { id: string, expiresAt: Date, scopes: string[] }
        expect(body.scopes).toEqual(['logs'])
        const ttlDays = (body.expiresAt.getTime() - Date.now()) / (24 * 60 * 60 * 1000)
        expect(ttlDays).toBeGreaterThan(29)
        expect(ttlDays).toBeLessThan(31)

        const ds = await ensureDatabaseInitialized()
        const stored = await ds.getRepository(ApiKey).findOneOrFail({ where: { id: body.id } })
        expect(readApiKeyScopes(stored.metadata)).toEqual(['logs'])
        // 审计 payload 记录新维度（仍不含明文 / 哈希）
        const audit = await ds.getRepository(AuditEvent).find({ where: { type: 'api_key_created' } })
        const payload = JSON.parse(audit.find((event) => (event.payloadJson ?? '').includes(body.id))!.payloadJson!) as Record<string, unknown>
        expect(payload).toMatchObject({ scopes: ['logs'] })
        expect(typeof payload.expiresAt).toBe('string')
    })

    it('expiresInDays=null 创建永不过期 key', async () => {
        const body = await createHandler(makeEvent('POST', '/api/v1/keys', {
            name: 'never-expire',
            expiresInDays: null,
        })) as { id: string, expiresAt: Date | null }
        expect(body.expiresAt).toBeNull()
        const ds = await ensureDatabaseInitialized()
        const stored = await ds.getRepository(ApiKey).findOneOrFail({ where: { id: body.id } })
        expect(stored.expiresAt).toBeNull()
    })

    it('非法 scope / expiresInDays 返回 400', async () => {
        await expect(createHandler(makeEvent('POST', '/api/v1/keys', { name: 'x', scope: 'write' })))
            .rejects.toMatchObject({ statusCode: 400 })
        await expect(createHandler(makeEvent('POST', '/api/v1/keys', { name: 'x', expiresInDays: 7 })))
            .rejects.toMatchObject({ statusCode: 400 })
    })

    it('创建接口限流：超限返回 429 且写访问日志', async () => {
        vi.stubEnv('API_KEY_CREATE_RATE_LIMIT_MAX', '1')
        await createHandler(makeEvent('POST', '/api/v1/keys', { name: 'rate-1' }))
        const ds = await ensureDatabaseInitialized()
        await expect(createHandler(makeEvent('POST', '/api/v1/keys', { name: 'rate-2' })))
            .rejects.toMatchObject({ statusCode: 429 })
        const logs = await ds.getRepository(ApiRequestLog).find({ where: { statusCode: 429 } })
        expect(logs.length).toBeGreaterThan(0)
    })

    it('每组织 10 把上限：第 11 把返回 409', async () => {
        for (let index = 0; index < 10; index += 1) {
            await seedKey(organizationId, ['read'], { name: `limit ${index}` })
        }
        await expect(createHandler(makeEvent('POST', '/api/v1/keys', { name: 'overflow' })))
            .rejects.toMatchObject({ statusCode: 409 })
    })

    it('吊销仅限当前组织：跨组织 key 按不存在处理且不删除', async () => {
        const ds = await ensureDatabaseInitialized()
        await ds.getRepository(Organization).save(ds.getRepository(Organization).create({ id: 'other-org-key-org', name: 'Other' }))
        const otherKey = await seedKey('other-org-key-org', ['read'])

        await expect(deleteHandler(makeEvent('DELETE', `/api/v1/keys/${otherKey.id}`, undefined, {}, { id: otherKey.id })))
            .rejects.toMatchObject({ statusCode: 404 })
        expect(await ds.getRepository(ApiKey).findOne({ where: { id: otherKey.id } })).not.toBeNull()
    })

    it('吊销本组织 key 后返回 deleted 且记录消失', async () => {
        const seeded = await seedKey(organizationId)
        const body = await deleteHandler(makeEvent('DELETE', `/api/v1/keys/${seeded.id}`, undefined, {}, { id: seeded.id })) as Record<string, unknown>
        expect(body).toEqual({ deleted: true })
        const ds = await ensureDatabaseInitialized()
        const audit = await ds.getRepository(AuditEvent).find({ where: { type: 'api_key_deleted' } })
        const deleted = audit.filter((event) => (event.payloadJson ?? '').includes(seeded.id))
        expect(deleted).toHaveLength(1)
        expect(JSON.parse(deleted[0]!.payloadJson!)).toMatchObject({ action: 'deleted', keyId: seeded.id })
        expect(await ds.getRepository(ApiKey).findOne({ where: { id: seeded.id } })).toBeNull()
    })

    it('名称缺失或超长返回 400', async () => {
        await expect(createHandler(makeEvent('POST', '/api/v1/keys', { name: '' }))).rejects.toMatchObject({ statusCode: 400 })
        await expect(createHandler(makeEvent('POST', '/api/v1/keys', { name: 'x'.repeat(40) }))).rejects.toMatchObject({ statusCode: 400 })
    })

    it('轮换生成新 key、旧 key 进入宽限期并写 api_key_rotated 审计', async () => {
        const old = await seedKey(organizationId, ['logs'], { name: 'rotate-me' })
        const body = await rotateHandler(makeEvent('POST', `/api/v1/keys/${old.id}/rotate`, { gracePeriodDays: 7 }, {}, { id: old.id })) as {
            id: string
            key: string
            scopes: string[]
            rotatedFrom: string
            graceEndsAt: string
            expiresAt: Date | null
        }
        expect(body.key.startsWith('dfk_')).toBe(true)
        expect(body.rotatedFrom).toBe(old.id)
        expect(body.scopes).toEqual(['logs'])
        const graceMs = Date.parse(body.graceEndsAt) - Date.now()
        expect(graceMs).toBeGreaterThan(6 * 24 * 60 * 60 * 1000)
        expect(graceMs).toBeLessThan(8 * 24 * 60 * 60 * 1000)

        const ds = await ensureDatabaseInitialized()
        const storedOld = await ds.getRepository(ApiKey).findOneOrFail({ where: { id: old.id } })
        expect(storedOld.enabled).toBe(true)
        // 轮换不改变旧 key 的 scope / 自身有效期语义
        expect(storedOld.expiresAt?.toISOString()).toBe(old.expiresAt?.toISOString())
        const metadata = JSON.parse(storedOld.metadata!) as Record<string, unknown>
        expect(metadata).toMatchObject({ scopes: ['logs'] })
        expect(metadata.rotatedTo).toBe(body.id)
        expect(typeof metadata.graceEndsAt).toBe('string')

        const storedNew = await ds.getRepository(ApiKey).findOneOrFail({ where: { id: body.id } })
        expect(verifyApiKeyHash(body.key, storedNew.key)).toBe(true)
        expect(JSON.parse(storedNew.metadata!)).toMatchObject({ scopes: ['logs'], rotatedFrom: old.id })

        const audit = await ds.getRepository(AuditEvent).find({ where: { type: 'api_key_rotated' } })
        const rotated = audit.filter((event) => (event.payloadJson ?? '').includes(old.id))
        expect(rotated).toHaveLength(1)
        const payload = JSON.parse(rotated[0]!.payloadJson!) as Record<string, unknown>
        expect(payload).toMatchObject({ action: 'rotated', keyId: old.id, newKeyId: body.id })
        expect(rotated[0]!.payloadJson).not.toContain(body.key)
        expect(rotated[0]!.payloadJson).not.toContain(storedNew.key)
    })

    it('轮换支持 0 天宽限期（立即失效）与自定义有效期', async () => {
        const old = await seedKey(organizationId)
        const body = await rotateHandler(makeEvent('POST', `/api/v1/keys/${old.id}/rotate`, {
            gracePeriodDays: 0,
            expiresInDays: 30,
        }, {}, { id: old.id })) as { expiresAt: Date | null, graceEndsAt: string }
        const ttlDays = (body.expiresAt!.getTime() - Date.now()) / (24 * 60 * 60 * 1000)
        expect(ttlDays).toBeGreaterThan(29)
        expect(ttlDays).toBeLessThan(31)
        expect(Date.parse(body.graceEndsAt) - Date.now()).toBeLessThanOrEqual(0)
    })

    it('轮换宽限期读取 env 并按 30 天上限钳制', async () => {
        vi.stubEnv('API_KEY_ROTATION_GRACE_DAYS', '99')
        const envKey = await seedKey(organizationId)
        const body = await rotateHandler(makeEvent('POST', `/api/v1/keys/${envKey.id}/rotate`, {}, {}, { id: envKey.id })) as { graceEndsAt: string }
        const graceDays = (Date.parse(body.graceEndsAt) - Date.now()) / (24 * 60 * 60 * 1000)
        expect(graceDays).toBeGreaterThan(29)
        expect(graceDays).toBeLessThan(31)
    })

    it('失效 key（禁用 / 过期 / 宽限结束）拒绝轮换，不生成新 key、不写成功审计', async () => {
        const ds = await ensureDatabaseInitialized()
        const expiredAt = new Date(Date.now() - 1000)
        const cases = [
            await seedKey(organizationId, ['read'], { name: 'disabled-key', enabled: false }),
            await seedKey(organizationId, ['read'], { name: 'expired-key', expiresAt: expiredAt }),
            await seedKey(organizationId, ['read'], {
                name: 'grace-ended-key',
                metadata: JSON.stringify({ scopes: ['read'], graceEndsAt: expiredAt.toISOString() }),
            }),
        ]
        const before = await ds.getRepository(ApiKey).count()
        const auditBefore = await ds.getRepository(AuditEvent).count({ where: { type: 'api_key_rotated' } })
        for (const key of cases) {
            await expect(rotateHandler(makeEvent('POST', `/api/v1/keys/${key.id}/rotate`, {}, {}, { id: key.id })))
                .rejects.toMatchObject({ statusCode: 409, data: { code: 'API_KEY_INACTIVE' } })
        }
        // 拒绝路径不落任何副作用：行数不变（未清理、未新增）且没有成功审计
        expect(await ds.getRepository(ApiKey).count()).toBe(before)
        expect(await ds.getRepository(AuditEvent).count({ where: { type: 'api_key_rotated' } })).toBe(auditBefore)
    })

    it('失效 key 的拒绝先于创建配额消费（配额耗尽仍返回 409，不落到 429）', async () => {
        resetApiKeyCreateLimit()
        // 默认组织级配额为 5 分钟 10 次：先打满，再确认失效判断没有排在消费之后。
        // 失效 key 在配额打满后再落库——创建路径会清理禁用 / 过期 / 宽限结束的行。
        for (let index = 0; index < 10; index += 1) {
            await createHandler(makeEvent('POST', '/api/v1/keys', { name: `quota-${index}` }))
        }
        const inactive = await seedKey(organizationId, ['read'], { name: 'inactive-quota', enabled: false })
        await expect(rotateHandler(makeEvent('POST', `/api/v1/keys/${inactive.id}/rotate`, {}, {}, { id: inactive.id })))
            .rejects.toMatchObject({ statusCode: 409, data: { code: 'API_KEY_INACTIVE' } })
    })

    it('轮换前清理已过期 / 禁用行，避免历史 key 永久占满上限', async () => {
        for (let index = 0; index < 10; index += 1) {
            await seedKey(organizationId, ['read'], { name: `stale ${index}`, expiresAt: new Date(Date.now() - 1000) })
        }
        const target = await seedKey(organizationId, ['read'], { name: 'fresh target' })
        const body = await rotateHandler(makeEvent('POST', `/api/v1/keys/${target.id}/rotate`, {}, {}, { id: target.id })) as { id: string }
        expect(body.id).toBeTruthy()
        const ds = await ensureDatabaseInitialized()
        const remaining = await ds.getRepository(ApiKey).find({ where: { referenceId: organizationId } })
        expect(remaining.some((key) => key.name === 'stale 0')).toBe(false)
    })

    it('轮换跨组织按不存在处理，非法参数返回 400', async () => {
        const ds = await ensureDatabaseInitialized()
        await ds.getRepository(Organization).save(ds.getRepository(Organization).create({ id: 'other-org-rotate', name: 'Other' }))
        const otherKey = await seedKey('other-org-rotate', ['read'])
        await expect(rotateHandler(makeEvent('POST', `/api/v1/keys/${otherKey.id}/rotate`, undefined, {}, { id: otherKey.id })))
            .rejects.toMatchObject({ statusCode: 404 })

        const seeded = await seedKey(organizationId)
        await expect(rotateHandler(makeEvent('POST', `/api/v1/keys/${seeded.id}/rotate`, { gracePeriodDays: 99 }, {}, { id: seeded.id })))
            .rejects.toMatchObject({ statusCode: 400 })
        await expect(rotateHandler(makeEvent('POST', `/api/v1/keys/${seeded.id}/rotate`, { expiresInDays: 0 }, {}, { id: seeded.id })))
            .rejects.toMatchObject({ statusCode: 400 })
    })
})
