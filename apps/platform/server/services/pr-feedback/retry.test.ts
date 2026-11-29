import 'reflect-metadata'
import { afterEach, beforeAll, beforeEach, afterAll, describe, expect, it, vi } from 'vitest'
import { setupMemoryDatabase, teardownMemoryDatabase } from '../../../tests/api-helper'
import { retryPrCheck, type RetryablePrCheck } from './retry'
import { ensureDatabaseInitialized } from '#server/database'
import { AuditEvent } from '#server/entities/audit-event'
import { Repository } from '#server/entities/repository'
import { ScanRun } from '#server/entities/scan-run'

vi.mock('#server/services/scan-trigger.service', async (importOriginal) => {
    const actual = await importOriginal<typeof import('#server/services/scan-trigger.service')>()
    return { ...actual, triggerScanForRepository: vi.fn() }
})

const { triggerScanForRepository } = await import('#server/services/scan-trigger.service')
const triggerMock = vi.mocked(triggerScanForRepository)

const HEAD = 'e'.repeat(40)

describe('retryPrCheck', () => {
    let repositoryId: string

    const baseCheck = (overrides: Partial<RetryablePrCheck> = {}): RetryablePrCheck => ({
        id: 'check-1',
        repositoryId,
        prNumber: 42,
        headSha: HEAD,
        conclusion: 'failure',
        prState: 'open',
        ...overrides,
    } as RetryablePrCheck)

    const seedSourceRun = async (params: { prNumber?: number, status?: string } = {}) => {
        const ds = await ensureDatabaseInitialized()
        const repo = ds.getRepository(ScanRun)
        return repo.save(repo.create({
            repositoryId,
            prNumber: params.prNumber ?? 42,
            mode: 'fix-and-pr',
            severityThreshold: 'high',
            executorKind: 'container',
            status: (params.status ?? 'failed') as ScanRun['status'],
        }))
    }

    beforeAll(async () => {
        setupMemoryDatabase()
        const ds = await ensureDatabaseInitialized()
        const repo = ds.getRepository(Repository)
        const saved = await repo.save(repo.create({
            owner: 'demo',
            name: 'retry',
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

    beforeEach(async () => {
        triggerMock.mockReset()
        triggerMock.mockResolvedValue({
            run: {
                id: 'run-new',
                status: 'pending',
            } as ScanRun,
        })
        // 每个用例独立：清掉来源 run 与审计事件，避免配额与来源串味
        const ds = await ensureDatabaseInitialized()
        await ds.getRepository(ScanRun).clear()
        await ds.getRepository(AuditEvent).clear()
    })

    afterEach(() => {
        vi.restoreAllMocks()
    })

    it('失败且 PR 开启：派发一次既有修复链并写审计，配额递增', async () => {
        const source = await seedSourceRun()
        const outcome = await retryPrCheck({ prCheck: baseCheck(), triggeredByUserId: 'u1' })
        expect(outcome).toMatchObject({ ok: true, runId: 'run-new', quota: { used: 1, remaining: 1 } })
        expect(triggerMock).toHaveBeenCalledTimes(1)
        expect(triggerMock).toHaveBeenCalledWith(repositoryId, expect.objectContaining({ mode: 'fix-and-pr' }), {
            retriedFromRunId: source.id,
            triggeredByUserId: 'u1',
        })
        const ds = await ensureDatabaseInitialized()
        const audits = await ds.getRepository(AuditEvent).find({ where: { type: 'pr_check_retry' } })
        expect(audits).toHaveLength(1)
        expect(JSON.parse(audits[0]?.payloadJson ?? '{}')).toMatchObject({
            repositoryId,
            prNumber: 42,
            headSha: HEAD,
            runId: 'run-new',
        })
    })

    it('同一 HEAD 第 3 次重试被配额拒绝，不再派发', async () => {
        await seedSourceRun()
        expect((await retryPrCheck({ prCheck: baseCheck(), triggeredByUserId: 'u1' })).ok).toBe(true)
        expect((await retryPrCheck({ prCheck: baseCheck(), triggeredByUserId: 'u1' })).ok).toBe(true)
        const third = await retryPrCheck({ prCheck: baseCheck(), triggeredByUserId: 'u1' })
        expect(third).toMatchObject({ ok: false, reason: 'quota-exhausted', quota: { used: 2, remaining: 0 } })
        expect(triggerMock).toHaveBeenCalledTimes(2)
    })

    it('新 HEAD 不消耗旧 HEAD 配额', async () => {
        await seedSourceRun()
        await retryPrCheck({ prCheck: baseCheck(), triggeredByUserId: 'u1' })
        await retryPrCheck({ prCheck: baseCheck(), triggeredByUserId: 'u1' })
        const fresh = await retryPrCheck({ prCheck: baseCheck({ headSha: 'f'.repeat(40) }), triggeredByUserId: 'u1' })
        expect(fresh).toMatchObject({ ok: true, quota: { used: 1, remaining: 1 } })
    })

    it('非失败结论 / 非开启 PR 拒绝', async () => {
        await seedSourceRun()
        expect(await retryPrCheck({ prCheck: baseCheck({ conclusion: 'success' }), triggeredByUserId: 'u1' }))
            .toMatchObject({ ok: false, reason: 'not-failure' })
        expect(await retryPrCheck({ prCheck: baseCheck({ prState: 'closed' }), triggeredByUserId: 'u1' }))
            .toMatchObject({ ok: false, reason: 'pr-terminal' })
        expect(triggerMock).not.toHaveBeenCalled()
    })

    it('无同 PR 来源运行或无法复用参数时拒绝', async () => {
        expect(await retryPrCheck({ prCheck: baseCheck(), triggeredByUserId: 'u1' }))
            .toMatchObject({ ok: false, reason: 'no-source-run' })
        // 历史脏值：来源运行 mode 不在当前枚举内 → 拒绝而非静默降级
        const ds = await ensureDatabaseInitialized()
        const repo = ds.getRepository(ScanRun)
        await repo.save(repo.create({
            repositoryId,
            prNumber: 42,
            mode: 'legacy-mode',
            severityThreshold: 'high',
            executorKind: 'container',
            status: 'failed',
        }))
        expect(await retryPrCheck({ prCheck: baseCheck(), triggeredByUserId: 'u1' }))
            .toMatchObject({ ok: false, reason: 'no-source-run', detail: 'stored run params not reusable' })
        expect(triggerMock).not.toHaveBeenCalled()
    })

    it('同仓库存在进行中的运行 → in-flight，不派发', async () => {
        await seedSourceRun()
        await seedSourceRun({ status: 'running' })
        expect(await retryPrCheck({ prCheck: baseCheck(), triggeredByUserId: 'u1' }))
            .toMatchObject({ ok: false, reason: 'in-flight' })
        expect(triggerMock).not.toHaveBeenCalled()
    })

    it('触发路径被同仓库去重合并 → in-flight，不写审计', async () => {
        await seedSourceRun()
        triggerMock.mockResolvedValueOnce({
            run: { id: 'run-merged', status: 'pending' } as ScanRun,
            merged: { code: 'SCAN_PENDING_MERGED', message: 'merged' },
        })
        expect(await retryPrCheck({ prCheck: baseCheck(), triggeredByUserId: 'u1' }))
            .toMatchObject({ ok: false, reason: 'in-flight' })
        const ds = await ensureDatabaseInitialized()
        expect(await ds.getRepository(AuditEvent).count({ where: { type: 'pr_check_retry' } })).toBe(0)
    })

    it('入队半成功后 worker 抢先终态 → in-flight（不退化成 500），不写审计', async () => {
        await seedSourceRun()
        const { ScanAlreadyCompletedError } = await import('#server/services/scan-trigger.service')
        triggerMock.mockRejectedValueOnce(new ScanAlreadyCompletedError('scan already completed'))
        expect(await retryPrCheck({ prCheck: baseCheck(), triggeredByUserId: 'u1' }))
            .toMatchObject({ ok: false, reason: 'in-flight' })
        const ds = await ensureDatabaseInitialized()
        expect(await ds.getRepository(AuditEvent).count({ where: { type: 'pr_check_retry' } })).toBe(0)
    })
})
