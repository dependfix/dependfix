import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { expectError, makeEvent, setupMemoryDatabase, teardownMemoryDatabase } from '../../../../tests/api-helper'
import retryHandler from './retry.post'
import { ensureDatabaseInitialized } from '#server/database'
import { AuditEvent } from '#server/entities/audit-event'
import { PRCheck } from '#server/entities/pr-check'
import { Organization } from '#server/entities/organization'
import { Repository } from '#server/entities/repository'
import { ScanRun } from '#server/entities/scan-run'
import { triggerScanForRepository } from '#server/services/scan-trigger.service'
import { requireOrgResource, requireRepoAccess } from '#server/utils/guard'

vi.mock('#server/utils/guard', () => ({
    requireRole: vi.fn(async () => ({ user: { id: 'u1', email: 'admin@test.dev' } })),
    requireOrgResource: vi.fn(async () => undefined),
    requireRepoAccess: vi.fn(async () => ({ user: { id: 'u1', email: 'admin@test.dev' } })),
}))

vi.mock('#server/services/scan-trigger.service', () => ({
    triggerScanForRepository: vi.fn(async () => ({
        run: { id: 'run-new', status: 'pending' },
    })),
}))

const triggerMock = vi.mocked(triggerScanForRepository)
const orgGuardMock = vi.mocked(requireOrgResource)

const call = (id: string) => retryHandler(makeEvent('POST', `/api/pr-checks/${id}/retry`, {}, {}, { id }))

describe('POST /api/pr-checks/[id]/retry', () => {
    let repositoryId: string
    let organizationId: string

    const seed = async (params: { conclusion?: string, prState?: string, prNumber?: number } = {}) => {
        const ds = await ensureDatabaseInitialized()
        const saved = await ds.getRepository(PRCheck).save(ds.getRepository(PRCheck).create({
            repositoryId,
            prNumber: params.prNumber ?? 55,
            headSha: 'a'.repeat(40),
            authorLogin: 'dependfix[bot]',
            conclusion: (params.conclusion ?? 'failure') as PRCheck['conclusion'],
            prState: (params.prState ?? 'open') as PRCheck['prState'],
            alertFiring: true,
            lastPolledAt: new Date('2026-11-29T00:00:00Z'),
        }))
        await ds.getRepository(ScanRun).save(ds.getRepository(ScanRun).create({
            repositoryId,
            prNumber: params.prNumber ?? 55,
            mode: 'fix-and-pr',
            severityThreshold: 'high',
            executorKind: 'container',
            status: 'failed',
        }))
        return saved.id
    }

    beforeAll(async () => {
        setupMemoryDatabase()
        const ds = await ensureDatabaseInitialized()
        const org = await ds.getRepository(Organization).save(ds.getRepository(Organization).create({ name: 'retry-api-org' }))
        organizationId = org.id
        const saved = await ds.getRepository(Repository).save(ds.getRepository(Repository).create({
            owner: 'demo',
            name: 'retry-api',
            platform: 'github',
            defaultBranch: 'main',
            packageManager: 'pnpm',
            executorKind: 'container',
            organizationId,
        }))
        repositoryId = saved.id
    })

    afterAll(() => {
        teardownMemoryDatabase()
    })

    beforeEach(async () => {
        triggerMock.mockClear()
        orgGuardMock.mockClear()
        const ds = await ensureDatabaseInitialized()
        await ds.getRepository(PRCheck).clear()
        await ds.getRepository(ScanRun).clear()
        await ds.getRepository(AuditEvent).clear()
    })

    it('受理：返回新 run 与刷新后的配额', async () => {
        const id = await seed()
        const result = await call(id) as { runId: string, runStatus: string, quota: { used: number, remaining: number } }
        expect(result).toMatchObject({ runId: 'run-new', runStatus: 'pending', quota: { used: 1, remaining: 1 } })
        expect(triggerMock).toHaveBeenCalledTimes(1)
        // 归属校验接线：必须用 PRCheck 所属仓库的组织 id 调 requireOrgResource（防跨组织越权）
        expect(orgGuardMock).toHaveBeenCalledWith(expect.anything(), organizationId)
    })

    it('配额耗尽：429 + 稳定错误码与剩余配额', async () => {
        const id = await seed()
        expect((await call(id))).toMatchObject({ quota: { used: 1 } })
        expect((await call(id))).toMatchObject({ quota: { used: 2 } })
        const err = await expectError(call(id), 429)
        expect(err.data.code).toBe('PR_CHECK_RETRY_QUOTA_EXCEEDED')
        expect(err.data.quota).toEqual({ limit: 2, used: 2, remaining: 0 })
    })

    it('非失败结论：409 PR_CHECK_RETRY_NOT_FAILED', async () => {
        const id = await seed({ conclusion: 'success' })
        const err = await expectError(call(id), 409)
        expect(err.data.code).toBe('PR_CHECK_RETRY_NOT_FAILED')
    })

    it('PR 已关闭：409 PR_CHECK_RETRY_PR_INACTIVE', async () => {
        const id = await seed({ prState: 'closed' })
        const err = await expectError(call(id), 409)
        expect(err.data.code).toBe('PR_CHECK_RETRY_PR_INACTIVE')
    })

    it('不存在：404 PR_CHECK_NOT_FOUND', async () => {
        const err = await expectError(call('missing-id'), 404)
        expect(err.data.code).toBe('PR_CHECK_NOT_FOUND')
    })

    it('repo_admin 未关联仓库：403 REPO_ACCESS_DENIED', async () => {
        const id = await seed()
        vi.mocked(requireRepoAccess).mockRejectedValueOnce(Object.assign(new Error('denied'), {
            statusCode: 403,
            data: { code: 'REPO_ACCESS_DENIED' },
        }))
        const err = await expectError(call(id), 403)
        expect(err.data.code).toBe('REPO_ACCESS_DENIED')
        expect(triggerMock).not.toHaveBeenCalled()
    })
})
