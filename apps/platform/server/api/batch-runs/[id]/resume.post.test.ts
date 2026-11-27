import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { setupMemoryDatabase, teardownMemoryDatabase, makeEvent } from '../../../../tests/api-helper'
import resumeHandler from './resume.post'
import { BatchRun } from '#server/entities/batch-run'
import { ScanRun } from '#server/entities/scan-run'
import { Repository } from '#server/entities/repository'
import { AuditEvent } from '#server/entities/audit-event'
import { ensureDatabaseInitialized } from '#server/database'
import { resolveOrganizationId } from '#server/utils/organization'

vi.mock('#server/utils/guard', () => ({
    requireRole: vi.fn(async () => ({ user: { id: 'u1', email: 'admin@test.dev' } })),
}))

const { executeBatchRunMock } = vi.hoisted(() => ({ executeBatchRunMock: vi.fn() }))
vi.mock('#server/services/batch/batch-executor', () => ({ executeBatchRun: executeBatchRunMock }))

const call = (id: string) => resumeHandler(makeEvent('POST', `/api/batch-runs/${id}/resume`, undefined, {}, { id }))

const clearAllTables = async (): Promise<void> => {
    const ds = await ensureDatabaseInitialized()
    await ds.getRepository(ScanRun).clear()
    await ds.getRepository(BatchRun).clear()
    await ds.getRepository(Repository).clear()
    await ds.getRepository(AuditEvent).clear()
}

const ensureRepo = async (id: string): Promise<void> => {
    const ds = await ensureDatabaseInitialized()
    const repo = ds.getRepository(Repository)
    await repo.save(repo.create({
        id,
        organizationId: null,
        owner: 'test-owner',
        name: `test-repo-${id}`,
        defaultBranch: 'main',
        packageManager: 'pnpm',
        executorKind: 'container',
    }))
}

const makeBatch = async (overrides: Partial<BatchRun> = {}): Promise<BatchRun> => {
    const ds = await ensureDatabaseInitialized()
    const repo = ds.getRepository(BatchRun)
    const organizationId = await resolveOrganizationId(ds)
    return repo.save(repo.create({
        organizationId,
        source: 'manual',
        mode: 'fix',
        severityThreshold: 'high',
        repositoryCount: 2,
        status: 'failed',
        finishedAt: new Date(),
        ...overrides,
    }))
}

const makeRun = async (batchId: string, repositoryId: string, overrides: Partial<ScanRun> = {}): Promise<ScanRun> => {
    await ensureRepo(repositoryId)
    const ds = await ensureDatabaseInitialized()
    const repo = ds.getRepository(ScanRun)
    return repo.save(repo.create({
        repositoryId,
        mode: 'fix',
        severityThreshold: 'high',
        executorKind: 'container',
        batchRunId: batchId,
        status: 'failed',
        startedAt: new Date(),
        finishedAt: new Date(),
        failureKind: 'transient',
        ...overrides,
    }))
}

describe('POST /api/batch-runs/[id]/resume', () => {
    beforeAll(() => {
        setupMemoryDatabase()
    })

    afterAll(() => {
        teardownMemoryDatabase()
    })

    beforeEach(async () => {
        vi.clearAllMocks()
        executeBatchRunMock.mockResolvedValue({ batchRunId: 'resumed-batch', repositoryCount: 1 })
        await clearAllTables()
    })

    it('缺少 id：400', async () => {
        await expect(resumeHandler(makeEvent('POST', '/api/batch-runs//resume', undefined, {}, {}))).rejects.toMatchObject({ statusCode: 400 })
    })

    it('批次不存在：404', async () => {
        await expect(call('missing')).rejects.toMatchObject({ statusCode: 404 })
    })

    it('仍有进行中子项：409 且不派发新批次', async () => {
        const batch = await makeBatch()
        await makeRun(batch.id, 'repo-a', { status: 'running', finishedAt: null })
        await expect(call(batch.id)).rejects.toMatchObject({ statusCode: 409, data: { code: 'BATCH_RUN_RESUME_IN_PROGRESS' } })
        expect(executeBatchRunMock).not.toHaveBeenCalled()
    })

    it('没有 transient 子项：409', async () => {
        const batch = await makeBatch()
        await makeRun(batch.id, 'repo-a', { failureKind: 'deterministic' })
        await makeRun(batch.id, 'repo-b', { status: 'completed', failureKind: null })
        await expect(call(batch.id)).rejects.toMatchObject({ statusCode: 409, data: { code: 'BATCH_RUN_RESUME_NOTHING_TO_RESUME' } })
        expect(executeBatchRunMock).not.toHaveBeenCalled()
    })

    it('已有进行中的续跑批次：409（批次级互斥）', async () => {
        const batch = await makeBatch()
        await makeRun(batch.id, 'repo-a')
        const ds = await ensureDatabaseInitialized()
        const repo = ds.getRepository(BatchRun)
        await repo.save(repo.create({
            organizationId: batch.organizationId,
            source: 'manual',
            mode: 'fix',
            severityThreshold: 'high',
            repositoryCount: 1,
            status: 'running',
            resumedFromBatchRunId: batch.id,
        }))
        await expect(call(batch.id)).rejects.toMatchObject({ statusCode: 409, data: { code: 'BATCH_RUN_RESUME_ALREADY_RESUMING' } })
    })

    it('只派发 transient 失败子项并记录来源批次', async () => {
        const batch = await makeBatch()
        await makeRun(batch.id, 'repo-a', { failureKind: 'transient' })
        await makeRun(batch.id, 'repo-b', { failureKind: 'deterministic' })
        await makeRun(batch.id, 'repo-c', { failureKind: 'transient' })

        const result = await call(batch.id) as { batchRunId: string, repositoryCount: number, skippedCount: number }
        expect(result).toMatchObject({ batchRunId: 'resumed-batch', repositoryCount: 1, skippedCount: 1 })
        expect(executeBatchRunMock).toHaveBeenCalledWith(expect.objectContaining({
            source: 'manual',
            repositoryIds: ['repo-a', 'repo-c'],
            resumedFromBatchRunId: batch.id,
            triggeredByUserId: 'u1',
            request: { mode: 'fix', severityThreshold: 'high' },
        }))
        const ds = await ensureDatabaseInitialized()
        const audit = await ds.getRepository(AuditEvent).findOne({ where: { type: 'batch_run_resumed' } })
        expect(audit).toBeTruthy()
        expect(JSON.parse(audit?.payloadJson ?? '{}')).toMatchObject({
            sourceBatchRunId: batch.id,
            batchRunId: 'resumed-batch',
            repositoryIds: ['repo-a', 'repo-c'],
        })
    })

    it('并发两次续跑同一批次：只有一次派发，另一次 409 且不重复执行', async () => {
        const batch = await makeBatch()
        await makeRun(batch.id, 'repo-a', { failureKind: 'transient' })
        await makeRun(batch.id, 'repo-b', { failureKind: 'transient' })

        let releaseExecutor: ((value: { batchRunId: string, repositoryCount: number }) => void) | undefined
        executeBatchRunMock.mockImplementationOnce(() => new Promise((resolve) => {
            releaseExecutor = resolve
        }))

        const first = call(batch.id)
        // 第一请求拿到互斥锁并停在执行器内（此时锁被持有）；用 waitFor 而不是固定 tick，避免锁前新增 I/O 后偶发
        await vi.waitFor(() => expect(executeBatchRunMock).toHaveBeenCalledTimes(1))

        await expect(call(batch.id)).rejects.toMatchObject({
            statusCode: 409,
            data: { code: 'BATCH_RUN_RESUME_ALREADY_RESUMING' },
        })

        releaseExecutor?.({ batchRunId: 'resumed-batch', repositoryCount: 2 })
        await expect(first).resolves.toMatchObject({ batchRunId: 'resumed-batch' })
        expect(executeBatchRunMock).toHaveBeenCalledTimes(1)
        // 只派生一次：审计事件也只落一条（调用次数之外的落库证据）
        const concurrencyDs = await ensureDatabaseInitialized()
        expect(await concurrencyDs.getRepository(AuditEvent).count({ where: { type: 'batch_run_resumed' } })).toBe(1)

        // 锁在 finally 中释放：前一次完成后再次续跑不再被「进行中」拒绝（执行器 mock 不改库状态，故仍可派发）
        await expect(call(batch.id)).resolves.toMatchObject({ batchRunId: 'resumed-batch' })
        expect(executeBatchRunMock).toHaveBeenCalledTimes(2)
    })

    it('拒绝路径（in-progress）也归还锁：随后改回可续跑状态即可再次成功', async () => {
        const batch = await makeBatch()
        const running = await makeRun(batch.id, 'repo-a', { status: 'running', finishedAt: null })

        await expect(call(batch.id)).rejects.toMatchObject({
            statusCode: 409,
            data: { code: 'BATCH_RUN_RESUME_IN_PROGRESS' },
        })

        // 该子项转成 transient 失败后重试：若拒绝路径漏释放锁，这里会恒 409 already-resuming
        const ds = await ensureDatabaseInitialized()
        await ds.getRepository(ScanRun).update({ id: running.id }, { status: 'failed', failureKind: 'transient' })

        await expect(call(batch.id)).resolves.toMatchObject({ batchRunId: 'resumed-batch' })
        expect(executeBatchRunMock).toHaveBeenCalledTimes(1)
    })
})
