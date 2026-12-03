import 'reflect-metadata'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { makeEvent, setupMemoryDatabase, teardownMemoryDatabase } from '../../tests/api-helper'
import { requireV1Auth } from './api-key-guard'
import { ensureDatabaseInitialized } from '#server/database'
import { ApiRequestLog } from '#server/entities/api-request-log'
import { resolveOrganizationId } from '#server/utils/organization'

/**
 * 会话回退路径的空 scope 负例：端点未声明 scope 属配置错误，会话同样拒绝并写 403 访问日志。
 * （key 路径的同口径用例见 api-key-guard.test.ts）
 */
vi.mock('./guard', () => ({
    requireAuth: vi.fn(async () => ({ user: { id: 'session-user', email: 'admin@test.dev' }, session: {} })),
}))

describe('api-key guard 会话路径', () => {
    let organizationId: string

    beforeAll(async () => {
        setupMemoryDatabase()
        organizationId = await resolveOrganizationId(await ensureDatabaseInitialized())
    })

    afterAll(() => teardownMemoryDatabase())

    it('rejects a session call with an empty requireScope list and logs 403', async () => {
        const event = makeEvent('GET', '/api/v1/repos')
        await expect(requireV1Auth(event, { requireScope: [] })).rejects.toMatchObject({ statusCode: 403 })

        const ds = await ensureDatabaseInitialized()
        const logs = await ds.getRepository(ApiRequestLog).find({ where: { statusCode: 403 } })
        expect(logs.some((log) => log.apiKeyId === null && log.organizationId === organizationId)).toBe(true)
    })

    it('allows a session call with a declared scope (scopes are not injected for sessions)', async () => {
        const event = makeEvent('GET', '/api/v1/repos')
        await expect(requireV1Auth(event, { requireScope: 'read' })).resolves.toMatchObject({
            kind: 'session',
            scopes: [],
        })
    })
})
