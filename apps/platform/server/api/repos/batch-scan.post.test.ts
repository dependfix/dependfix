import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { expectError, makeEvent, setupMemoryDatabase, teardownMemoryDatabase } from '../../../tests/api-helper'
import batchScanHandler from './batch-scan.post'
import reposIndexHandler from './index'
import { ensureDatabaseInitialized } from '#server/database'
import { RepositoryAccess } from '#server/entities/repository-access'

const { mockRequireRole } = vi.hoisted(() => ({
    mockRequireRole: vi.fn(async () => ({
        user: { id: 'u1', email: 'admin@test.dev' },
        session: { user: { id: 'u1', email: 'admin@test.dev', role: 'admin' } },
    })),
}))

vi.mock('#server/utils/guard', () => ({
    requireAuth: vi.fn(async () => ({ user: { id: 'u1', email: 'admin@test.dev' } })),
    requireRole: mockRequireRole,
}))

// 真实批量执行会跑引擎，mock 执行器（vi.hoisted：vi.mock factory 被提升，不能引用顶层变量）
const { executeBatchRun } = vi.hoisted(() => ({ executeBatchRun: vi.fn() }))
vi.mock('#server/services/batch/batch-executor', () => ({
    executeBatchRun,
}))

const call = (body?: unknown) => batchScanHandler(makeEvent('POST', '/api/repos/batch-scan', body))

describe('POST /api/repos/batch-scan', () => {
    let repositoryId: string

    beforeAll(async () => {
        setupMemoryDatabase()
        const created = await reposIndexHandler(makeEvent('POST', '/api/repos', {
            owner: 'demo',
            name: 'app',
            platform: 'github',
            packageManager: 'pnpm',
            defaultBranch: 'main',
            executorKind: 'container',
        })) as { id: string }
        repositoryId = created.id
    })

    afterAll(() => {
        teardownMemoryDatabase()
    })

    beforeEach(() => {
        vi.clearAllMocks()
        executeBatchRun.mockReset()
        executeBatchRun.mockResolvedValue({ batchRunId: 'batch-1', repositoryCount: 1 })
    })

    it('rejects invalid body with 400', async () => {
        await expectError(call({ repositoryIds: 'not-array' }), 400)
    })

    it('rejects empty repository selection with 400', async () => {
        await expectError(call({ repositoryIds: [], mode: 'fix', severityThreshold: 'high' }), 400)
    })

    it('ignores repository ids outside current organization', async () => {
        await expectError(
            call({ repositoryIds: ['foreign-repo'], mode: 'fix', severityThreshold: 'high' }),
            400,
        )
    })

    it('executes batch scan and returns batchRunId', async () => {
        const result = await call({
            repositoryIds: [repositoryId],
            mode: 'fix',
            severityThreshold: 'high',
        }) as Record<string, unknown>
        expect(result).toEqual({ batchRunId: 'batch-1', repositoryCount: 1 })
        expect(executeBatchRun).toHaveBeenCalledWith(expect.objectContaining({
            source: 'manual',
            repositoryIds: [repositoryId],
            request: { mode: 'fix', severityThreshold: 'high' },
        }))
    })

    it('forwards retryFailed to batch scan request when explicitly provided', async () => {
        await call({
            repositoryIds: [repositoryId],
            mode: 'fix-and-pr',
            severityThreshold: 'high',
            retryFailed: true,
        })
        expect(executeBatchRun).toHaveBeenCalledWith(expect.objectContaining({
            request: { mode: 'fix-and-pr', severityThreshold: 'high', retryFailed: true },
        }))
    })

    it('repo_admin 仅在所有请求仓库均关联时允许；任一未关联 / 不存在 / 跨组织 → 403', async () => {
        const ds = await ensureDatabaseInitialized()
        await ds.getRepository(RepositoryAccess).save(ds.getRepository(RepositoryAccess).create({
            userId: 'ra-1',
            repositoryId,
        }))
        const unassignedExisting = await reposIndexHandler(makeEvent('POST', '/api/repos', {
            owner: 'batch-unassigned',
            name: 'repo',
            platform: 'github',
            packageManager: 'pnpm',
            defaultBranch: 'main',
            executorKind: 'container',
        })) as { id: string }
        const repoAdminSession = {
            user: { id: 'ra-1', email: 'ra@test.dev' },
            session: { user: { id: 'ra-1', email: 'ra@test.dev', role: 'repo_admin' } },
        }

        mockRequireRole.mockResolvedValueOnce(repoAdminSession)
        await expect(call({
            repositoryIds: [repositoryId],
            mode: 'fix',
            severityThreshold: 'high',
        })).resolves.toEqual({ batchRunId: 'batch-1', repositoryCount: 1 })

        // 同组织已存在但未关联的仓库：证伪 hasRepositoryAccess / 关联集合校验
        mockRequireRole.mockResolvedValueOnce(repoAdminSession)
        const unassignedErr = await expectError(call({
            repositoryIds: [repositoryId, unassignedExisting.id],
            mode: 'fix',
            severityThreshold: 'high',
        }), 403)
        expect(unassignedErr.data.code).toBe('REPO_ACCESS_DENIED')

        mockRequireRole.mockResolvedValueOnce(repoAdminSession)
        await expectError(call({
            repositoryIds: [repositoryId, 'nonexistent-repo'],
            mode: 'fix',
            severityThreshold: 'high',
        }), 403)

        mockRequireRole.mockResolvedValueOnce(repoAdminSession)
        await expectError(call({
            repositoryIds: ['foreign-repo'],
            mode: 'fix',
            severityThreshold: 'high',
        }), 403)
    })
})
