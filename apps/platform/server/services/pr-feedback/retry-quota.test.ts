import 'reflect-metadata'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { setupMemoryDatabase, teardownMemoryDatabase } from '../../../tests/api-helper'
import {
    PR_CHECK_RETRY_LIMIT,
    loadRetryQuota,
    loadRetryQuotaMap,
    retryQuotaKey,
    toRetryQuota,
} from './retry-quota'
import { ensureDatabaseInitialized } from '#server/database'
import { AuditEvent } from '#server/entities/audit-event'
import { Repository } from '#server/entities/repository'

describe('toRetryQuota', () => {
    it('夹取已用次数并推导剩余', () => {
        expect(toRetryQuota(0)).toEqual({ limit: PR_CHECK_RETRY_LIMIT, used: 0, remaining: 2 })
        expect(toRetryQuota(1)).toEqual({ limit: 2, used: 1, remaining: 1 })
        expect(toRetryQuota(99)).toEqual({ limit: 2, used: 99, remaining: 0 })
        expect(toRetryQuota(-3)).toEqual({ limit: 2, used: 0, remaining: 2 })
        expect(toRetryQuota(Number.NaN)).toEqual({ limit: 2, used: 0, remaining: 2 })
    })
})

describe('loadRetryQuotaMap', () => {
    let repositoryId: string

    const seedRetry = async (params: { prNumber: number, headSha: string, repositoryId?: string, raw?: string }) => {
        const ds = await ensureDatabaseInitialized()
        const repo = ds.getRepository(AuditEvent)
        await repo.save(repo.create({
            type: 'pr_check_retry',
            severity: 'info',
            repositoryId: params.repositoryId ?? repositoryId,
            scanRunId: null,
            payloadJson: params.raw ?? JSON.stringify({
                repositoryId: params.repositoryId ?? repositoryId,
                prNumber: params.prNumber,
                headSha: params.headSha,
                runId: 'run-x',
            }),
            notified: false,
            notifiedVia: null,
        }))
    }

    beforeAll(async () => {
        setupMemoryDatabase()
        const ds = await ensureDatabaseInitialized()
        const repo = ds.getRepository(Repository)
        const saved = await repo.save(repo.create({
            owner: 'demo',
            name: 'quota',
            platform: 'github',
            defaultBranch: 'main',
            packageManager: 'pnpm',
            executorKind: 'container',
        }))
        repositoryId = saved.id
    })

    afterAll(() => {
        teardownMemoryDatabase()
    })

    it('按仓库 + PR + HEAD 计数，未出现的行按 0 计', async () => {
        const head = 'a'.repeat(40)
        await seedRetry({ prNumber: 7, headSha: head })
        await seedRetry({ prNumber: 7, headSha: head })
        const ds = await ensureDatabaseInitialized()
        const map = await loadRetryQuotaMap(ds, [
            { repositoryId, prNumber: 7, headSha: head },
            { repositoryId, prNumber: 8, headSha: head },
        ])
        expect(map.get(retryQuotaKey({ repositoryId, prNumber: 7, headSha: head }))).toEqual({ limit: 2, used: 2, remaining: 0 })
        expect(map.get(retryQuotaKey({ repositoryId, prNumber: 8, headSha: head }))).toEqual({ limit: 2, used: 0, remaining: 2 })
        expect(await loadRetryQuota(ds, { repositoryId, prNumber: 7, headSha: head })).toMatchObject({ used: 2, remaining: 0 })
    })

    it('不同 HEAD / 脏 payload / 其它仓库事件不串味，空行集合不查询', async () => {
        const head = 'c'.repeat(40)
        const ds0 = await ensureDatabaseInitialized()
        const other = await ds0.getRepository(Repository).save(ds0.getRepository(Repository).create({
            owner: 'demo',
            name: 'quota-other',
            platform: 'github',
            defaultBranch: 'main',
            packageManager: 'pnpm',
            executorKind: 'container',
        }))
        await seedRetry({ prNumber: 9, headSha: head })
        await seedRetry({ prNumber: 9, headSha: 'd'.repeat(40) })
        await seedRetry({ prNumber: 9, headSha: head, raw: '{not-json' })
        await seedRetry({ prNumber: 9, headSha: head, repositoryId: other.id })
        const ds = await ensureDatabaseInitialized()
        const map = await loadRetryQuotaMap(ds, [{ repositoryId, prNumber: 9, headSha: head }])
        expect(map.get(retryQuotaKey({ repositoryId, prNumber: 9, headSha: head }))).toMatchObject({ used: 1 })
        expect((await loadRetryQuotaMap(ds, [])).size).toBe(0)
    })
})
