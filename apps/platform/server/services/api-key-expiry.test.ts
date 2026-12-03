import 'reflect-metadata'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { setupMemoryDatabase, teardownMemoryDatabase } from '../../tests/api-helper'
import { notifyExpiringApiKeys } from './api-key-expiry'
import { ensureDatabaseInitialized } from '#server/database'
import { resolveOrganizationId } from '#server/utils/organization'
import { ApiKey } from '#server/entities/api-key'

const sendMail = vi.fn(async (): Promise<{ delivered: boolean, mode: 'smtp' | 'noop' }> => ({ delivered: true, mode: 'smtp' }))
vi.mock('./mailer', () => ({
    sendMail: (...args: unknown[]) => sendMail(...args as []),
}))

let sequence = 0
const seedKey = async (organizationId: string, expiresAt: Date | null, enabled = true): Promise<ApiKey> => {
    sequence += 1
    const ds = await ensureDatabaseInitialized()
    return ds.getRepository(ApiKey).save(ds.getRepository(ApiKey).create({
        name: `expiring ${sequence}`,
        prefix: 'dfk_',
        start: `dfk_exp${sequence}`,
        referenceId: organizationId,
        key: `hash-${sequence}`,
        enabled,
        requestCount: 0,
        expiresAt,
        metadata: JSON.stringify({ scopes: ['read'] }),
    }))
}

describe('notifyExpiringApiKeys', () => {
    let organizationId: string

    beforeAll(async () => {
        setupMemoryDatabase()
        organizationId = await resolveOrganizationId(await ensureDatabaseInitialized())
    })

    afterAll(() => teardownMemoryDatabase())

    it('sends one reminder per key and records expiresSoonNotifiedAt', async () => {
        sendMail.mockClear()
        const key = await seedKey(organizationId, new Date(Date.now() + 3 * 24 * 60 * 60 * 1000))
        const sent = await notifyExpiringApiKeys(await ensureDatabaseInitialized(), [key], ['admin@test.dev'])
        expect(sent).toBe(1)
        expect(sendMail).toHaveBeenCalledTimes(1)

        const ds = await ensureDatabaseInitialized()
        const stored = await ds.getRepository(ApiKey).findOneOrFail({ where: { id: key.id } })
        const metadata = JSON.parse(stored.metadata!) as Record<string, unknown>
        expect(typeof metadata.expiresSoonNotifiedAt).toBe('string')

        // 同 key 第二次不再发送
        const again = await notifyExpiringApiKeys(ds, [stored], ['admin@test.dev'])
        expect(again).toBe(0)
        expect(sendMail).toHaveBeenCalledTimes(1)
    })

    it('ignores keys outside the 7-day window and disabled keys', async () => {
        sendMail.mockClear()
        const ds = await ensureDatabaseInitialized()
        const far = await seedKey(organizationId, new Date(Date.now() + 30 * 24 * 60 * 60 * 1000))
        const disabled = await seedKey(organizationId, new Date(Date.now() + 1 * 24 * 60 * 60 * 1000), false)
        const never = await seedKey(organizationId, null)
        expect(await notifyExpiringApiKeys(ds, [far, disabled, never], ['admin@test.dev'])).toBe(0)
        expect(sendMail).not.toHaveBeenCalled()
    })

    it('reverts the claim when mail delivery fails so a later list can retry', async () => {
        sendMail.mockClear()
        sendMail.mockRejectedValueOnce(new Error('smtp down'))
        const ds = await ensureDatabaseInitialized()
        const key = await seedKey(organizationId, new Date(Date.now() + 2 * 24 * 60 * 60 * 1000))
        expect(await notifyExpiringApiKeys(ds, [key], ['admin@test.dev'])).toBe(0)
        const stored = await ds.getRepository(ApiKey).findOneOrFail({ where: { id: key.id } })
        expect(JSON.parse(stored.metadata!)).not.toHaveProperty('expiresSoonNotifiedAt')
    })

    it('reverts the claim on SMTP noop so a configured instance can still notify', async () => {
        sendMail.mockClear()
        sendMail.mockResolvedValueOnce({ delivered: false, mode: 'noop' })
        const ds = await ensureDatabaseInitialized()
        const key = await seedKey(organizationId, new Date(Date.now() + 2 * 24 * 60 * 60 * 1000))
        expect(await notifyExpiringApiKeys(ds, [key], ['admin@test.dev'])).toBe(0)
        const stored = await ds.getRepository(ApiKey).findOneOrFail({ where: { id: key.id } })
        expect(JSON.parse(stored.metadata!)).not.toHaveProperty('expiresSoonNotifiedAt')
    })
})
