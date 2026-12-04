import 'reflect-metadata'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { setupMemoryDatabase, teardownMemoryDatabase } from '../../tests/api-helper'
import { notifyExpiringApiKeys } from './api-key-expiry'
import { ensureDatabaseInitialized } from '#server/database'
import { resolveOrganizationId } from '#server/utils/organization'
import { ApiKey } from '#server/entities/api-key'

interface MailPayload { to: string, subject: string, text: string, html: string }
const sendMail = vi.fn(async (payload: MailPayload): Promise<{ delivered: boolean, mode: 'smtp' | 'noop' }> => {
    if (!payload.to) {
        throw new Error('missing recipient')
    }
    return { delivered: true, mode: 'smtp' }
})
vi.mock('./mailer', () => ({
    sendMail: (payload: unknown) => sendMail(payload as MailPayload),
}))

let sequence = 0
const seedKey = async (organizationId: string, expiresAt: Date | null, enabled = true, name?: string): Promise<ApiKey> => {
    sequence += 1
    const ds = await ensureDatabaseInitialized()
    return ds.getRepository(ApiKey).save(ds.getRepository(ApiKey).create({
        name: name ?? `expiring ${sequence}`,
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

    it('batches multiple expiring keys into one mail and claims each key', async () => {
        sendMail.mockClear()
        const ds = await ensureDatabaseInitialized()
        const first = await seedKey(organizationId, new Date(Date.now() + 2 * 24 * 60 * 60 * 1000), true, 'first-key')
        const second = await seedKey(organizationId, new Date(Date.now() + 5 * 24 * 60 * 60 * 1000), true, 'second-key')
        expect(await notifyExpiringApiKeys(ds, [first, second], ['admin@test.dev'])).toBe(2)
        expect(sendMail).toHaveBeenCalledTimes(1)
        const payload = sendMail.mock.calls[0]?.[0] as { subject: string, text: string, html: string } | undefined
        expect(payload?.subject).toContain('2 个')
        expect(payload?.text).toContain('first-key')
        expect(payload?.text).toContain('second-key')
        expect(payload?.text).toContain(first.expiresAt!.toISOString())
        expect(payload?.text).toContain(second.expiresAt!.toISOString())
        expect((payload?.html.match(/<code>/g) ?? []).length).toBe(2)
        for (const key of [first, second]) {
            const stored = await ds.getRepository(ApiKey).findOneOrFail({ where: { id: key.id } })
            expect(JSON.parse(stored.metadata!)).toHaveProperty('expiresSoonNotifiedAt')
        }
    })

    it('escapes key names in HTML and never injects markup into the text body', async () => {
        sendMail.mockClear()
        const ds = await ensureDatabaseInitialized()
        const key = await seedKey(
            organizationId,
            new Date(Date.now() + 2 * 24 * 60 * 60 * 1000),
            true,
            '<img src=x onerror=alert(1)> & "quoted" \'single\'',
        )
        expect(await notifyExpiringApiKeys(ds, [key], ['admin@test.dev'])).toBe(1)
        const payload = sendMail.mock.calls[0]?.[0] as { html: string, text: string, subject: string } | undefined
        expect(payload?.html).not.toContain('<img')
        expect(payload?.html).toContain('&lt;img src=x onerror=alert(1)&gt;')
        expect(payload?.html).toContain('&amp;')
        expect(payload?.html).toContain('&quot;')
        expect(payload?.html).toContain('&#39;')
        expect(payload?.text).not.toContain('<strong>')
        expect(payload?.subject).not.toContain('\n')
    })

    it('rolls back every claim in the batch when batch delivery fails', async () => {
        sendMail.mockClear()
        sendMail.mockRejectedValueOnce(new Error('smtp down'))
        const ds = await ensureDatabaseInitialized()
        const first = await seedKey(organizationId, new Date(Date.now() + 2 * 24 * 60 * 60 * 1000))
        const second = await seedKey(organizationId, new Date(Date.now() + 4 * 24 * 60 * 60 * 1000))
        expect(await notifyExpiringApiKeys(ds, [first, second], ['admin@test.dev'])).toBe(0)
        for (const key of [first, second]) {
            const stored = await ds.getRepository(ApiKey).findOneOrFail({ where: { id: key.id } })
            expect(JSON.parse(stored.metadata!)).not.toHaveProperty('expiresSoonNotifiedAt')
        }
    })

    it('only sends for keys it claimed (already-notified key is not listed)', async () => {
        sendMail.mockClear()
        const ds = await ensureDatabaseInitialized()
        const claimable = await seedKey(organizationId, new Date(Date.now() + 2 * 24 * 60 * 60 * 1000), true, 'claimable-key')
        const alreadyNotified = await seedKey(organizationId, new Date(Date.now() + 3 * 24 * 60 * 60 * 1000), true, 'already-notified')
        await ds.getRepository(ApiKey).update(alreadyNotified.id, {
            metadata: JSON.stringify({ scopes: ['read'], expiresSoonNotifiedAt: new Date().toISOString() }),
        })

        expect(await notifyExpiringApiKeys(ds, [claimable, alreadyNotified], ['admin@test.dev'])).toBe(1)
        expect(sendMail).toHaveBeenCalledTimes(1)
        const payload = sendMail.mock.calls[0]?.[0] as { text: string } | undefined
        expect(payload?.text).toContain('claimable-key')
        expect(payload?.text).not.toContain('already-notified')
    })
})
