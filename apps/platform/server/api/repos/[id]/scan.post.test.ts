import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { expectError, makeEvent, setupMemoryDatabase, teardownMemoryDatabase } from '../../../../tests/api-helper'
import reposIndexHandler from '../index'
import scanHandler from './scan.post'
import { ensureDatabaseInitialized } from '#server/database'
import { CredentialConfigurationError } from '#server/utils/credential-error'
import { ScanRun } from '#server/entities/scan-run'

const { mockRequireRepoAccess } = vi.hoisted(() => ({
    mockRequireRepoAccess: vi.fn(async () => ({ user: { id: 'u1', email: 'admin@test.dev' } })),
}))

vi.mock('#server/utils/guard', () => ({
    requireAuth: vi.fn(async () => ({ user: { id: 'u1', email: 'admin@test.dev' } })),
    requireRole: vi.fn(async () => ({ user: { id: 'u1', email: 'admin@test.dev' } })),
    requireOrgResource: vi.fn(async () => undefined),
    requireRepoAccess: mockRequireRepoAccess,
}))

// 扫描执行链路 mock：不跑真实引擎 / 队列（vi.hoisted：vi.mock factory 被提升，不能引用顶层变量）
const { runScanForRepository, createPendingScanRun, getQueueService } = vi.hoisted(() => ({
    runScanForRepository: vi.fn(),
    createPendingScanRun: vi.fn(),
    getQueueService: vi.fn(),
}))
vi.mock('#server/services/scan-orchestrator.service', () => ({
    runScanForRepository,
    createPendingScanRun,
}))
vi.mock('#server/services/queue/queue.service', () => ({
    getQueueService,
}))

const call = (body?: unknown, params: Record<string, string> = {}) =>
    scanHandler(makeEvent('POST', '/api/repos/repo-1/scan', body, {}, params))

const mockRun = (overrides: Record<string, unknown> = {}) => ({
    id: 'run-1',
    repositoryId: 'repo-1',
    mode: 'fix',
    severityThreshold: 'high',
    executorKind: 'container',
    status: 'completed',
    startedAt: new Date('2026-08-12T00:00:00Z'),
    finishedAt: new Date('2026-08-12T00:01:00Z'),
    runUrl: null,
    summaryJson: JSON.stringify({ alertsTotal: 2 }),
    errorJson: null,
    ...overrides,
})

describe('POST /api/repos/[id]/scan', () => {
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
        runScanForRepository.mockReset()
        createPendingScanRun.mockReset()
        getQueueService.mockReset()
        getQueueService.mockResolvedValue({ mode: 'sync', queue: null })
        runScanForRepository.mockResolvedValue(mockRun())
        createPendingScanRun.mockResolvedValue(mockRun({
            id: 'pending-1',
            status: 'pending',
            summaryJson: null,
        }))
    })

    it('rejects unknown repository with 404', async () => {
        await expectError(call({ mode: 'fix', severityThreshold: 'high' }, { id: 'nonexistent' }), 404)
    })

    it('rejects invalid body with 400', async () => {
        await expectError(call({ mode: 'bogus' }, { id: repositoryId }), 400)
    })

    it('runs scan synchronously when queue is in sync mode', async () => {
        const result = await call({ mode: 'fix', severityThreshold: 'high' }, { id: repositoryId }) as Record<string, unknown>
        expect(result).toMatchObject({ id: 'run-1', status: 'completed', summary: { alertsTotal: 2 } })
        expect(runScanForRepository).toHaveBeenCalledWith(repositoryId, { mode: 'fix', severityThreshold: 'high' }, { triggeredByUserId: 'u1' })
        expect(createPendingScanRun).not.toHaveBeenCalled()
    })

    it('enqueues scan in async mode and returns pending run', async () => {
        const queue = { add: vi.fn().mockResolvedValue({ reused: false }) }
        getQueueService.mockResolvedValue({ mode: 'async', queue })
        createPendingScanRun.mockResolvedValue(mockRun({
            id: 'pending-1',
            status: 'pending',
            summaryJson: null,
        }))

        const result = await call({ mode: 'fix', severityThreshold: 'high' }, { id: repositoryId }) as Record<string, unknown>
        expect(result).toMatchObject({ id: 'pending-1', status: 'pending' })
        expect(createPendingScanRun).toHaveBeenCalledWith(repositoryId, { mode: 'fix', severityThreshold: 'high' }, { triggeredByUserId: 'u1' })
        expect(queue.add).toHaveBeenCalledWith(repositoryId, { mode: 'fix', severityThreshold: 'high' }, expect.objectContaining({ priority: 1 }))
    })

    it('fails pending run with duplicate error when queue dedupes', async () => {
        const queue = { add: vi.fn().mockResolvedValue({ reused: true }) }
        getQueueService.mockResolvedValue({ mode: 'async', queue })
        // duplicate 分支会真实 save pending run：必须返回真实实体实例（plain object save 不触发 BeforeInsert）
        const ds = await ensureDatabaseInitialized()
        createPendingScanRun.mockResolvedValue(ds.getRepository(ScanRun).create({
            id: 'pending-2',
            repositoryId,
            mode: 'fix',
            severityThreshold: 'high',
            executorKind: 'container',
            status: 'pending',
        }))

        const result = await call({ mode: 'fix', severityThreshold: 'high' }, { id: repositoryId }) as Record<string, unknown>
        expect(result).toMatchObject({ id: 'pending-2', status: 'failed' })
        expect(result.error).toMatchObject({ code: 'SCAN_PENDING_MERGED' })
        // 新建路径的「已合并」提示同时以顶层字段暴露（与复用路径同源，前端可直接消费）
        expect(result.merged).toMatchObject({ code: 'SCAN_PENDING_MERGED' })
        // 落库的失败分类（去重合并 → runtime + deterministic）
        const persisted = await ds.getRepository(ScanRun).findOne({ where: { id: 'pending-2' } })
        expect(persisted?.failureStage).toBe('runtime')
        expect(persisted?.failureKind).toBe('deterministic')
    })

    it('fails over to synchronous execution when queue add throws', async () => {
        const queue = { add: vi.fn().mockRejectedValue(new Error('queue down')) }
        getQueueService.mockResolvedValue({ mode: 'async', queue })
        createPendingScanRun.mockResolvedValue(mockRun({
            id: 'pending-3',
            status: 'pending',
            summaryJson: null,
        }))

        const result = await call({ mode: 'fix', severityThreshold: 'high' }, { id: repositoryId }) as Record<string, unknown>
        expect(result).toMatchObject({ id: 'run-1', status: 'completed' })
        expect(runScanForRepository).toHaveBeenCalledWith(
            repositoryId,
            { mode: 'fix', severityThreshold: 'high' },
            { runId: 'pending-3', reuse: false, triggeredByUserId: 'u1' },
        )
    })

    /**
     * 入队失败 failover 降级路径须透传 reuse（与入队成功路径 / 同步路径同源）。
     * 场景：复用「终态 run」（入队前校验允许 status != running）+ `queue.add` 抛错 → 降级同步执行。
     * 若未透传 reuse，orchestrator 的终态校验会抛「已处于终态」（该 message 会被上游转 409），
     * 与同步路径 / 入队成功路径语义不一致。本用例锁定三条路径同源透传。
     */
    it('fails over with reuse flag when queue add throws on a reused terminal run', async () => {
        const ds = await ensureDatabaseInitialized()
        const existing = await ds.getRepository(ScanRun).save(ds.getRepository(ScanRun).create({
            repositoryId,
            mode: 'report-only',
            severityThreshold: 'high',
            executorKind: 'container',
            status: 'completed',
            summaryJson: JSON.stringify({ alertsFound: 1, alertsFixed: 0 }),
        }))
        const queue = { add: vi.fn().mockRejectedValue(new Error('queue down')) }
        getQueueService.mockResolvedValue({ mode: 'async', queue })
        runScanForRepository.mockResolvedValue(mockRun({ id: existing.id, status: 'completed' }))

        const result = await call({
            mode: 'fix',
            severityThreshold: 'high',
            reuseScanRunId: existing.id,
        }, { id: repositoryId }) as Record<string, unknown>

        expect(result).toMatchObject({ id: existing.id, status: 'completed' })
        // 关键断言：降级路径透传 reuse=true（与入队成功路径 queue.add 的 reuse 取值同源）
        expect(runScanForRepository).toHaveBeenCalledWith(
            repositoryId,
            { mode: 'fix', severityThreshold: 'high', reuseScanRunId: existing.id },
            { runId: existing.id, reuse: true, triggeredByUserId: 'u1' },
        )
        // 复用路径不新建 pending run
        expect(createPendingScanRun).not.toHaveBeenCalled()
    })

    /**
     * 阶段归档 §M16.2 C66-D：reuseScanRunId 复用既有 ScanRun 进入 fix 流程
     * 验收：
     * - 复用既有 completed run → 同步执行（sync 模式）→ runScanForRepository 收到 { runId }
     * - 不调用 createPendingScanRun（避免新建孤儿 run）
     * - 返回 run.id === reuseScanRunId（与既有记录保持一致，前端可继续按 id 关联）
     */
    it('reuses existing ScanRun via reuseScanRunId in sync mode', async () => {
        // 先 seed 一条 completed run 作为复用目标
        const ds = await ensureDatabaseInitialized()
        const existing = await ds.getRepository(ScanRun).save(ds.getRepository(ScanRun).create({
            repositoryId,
            mode: 'report-only',
            severityThreshold: 'high',
            executorKind: 'container',
            status: 'completed',
            summaryJson: JSON.stringify({ alertsFound: 3, alertsFixed: 0 }),
        }))
        // mock 同步执行返回 reused run（orchestrator 应将其更新为 running/completed）
        runScanForRepository.mockResolvedValue(mockRun({ id: existing.id, status: 'completed' }))

        const result = await call({
            mode: 'fix',
            severityThreshold: 'high',
            reuseScanRunId: existing.id,
        }, { id: repositoryId }) as Record<string, unknown>

        expect(result).toMatchObject({ id: existing.id, status: 'completed' })
        expect(runScanForRepository).toHaveBeenCalledWith(
            repositoryId,
            { mode: 'fix', severityThreshold: 'high', reuseScanRunId: existing.id },
            { runId: existing.id, reuse: true, triggeredByUserId: 'u1' },
        )
        expect(createPendingScanRun).not.toHaveBeenCalled()
    })

    it('reuses existing ScanRun via reuseScanRunId in async queue mode', async () => {
        const ds = await ensureDatabaseInitialized()
        const existing = await ds.getRepository(ScanRun).save(ds.getRepository(ScanRun).create({
            repositoryId,
            mode: 'report-only',
            severityThreshold: 'high',
            executorKind: 'container',
            status: 'completed',
            summaryJson: JSON.stringify({ alertsFound: 2, alertsFixed: 0 }),
        }))
        const queue = { add: vi.fn().mockResolvedValue({ reused: false }) }
        getQueueService.mockResolvedValue({ mode: 'async', queue })

        const result = await call({
            mode: 'fix',
            severityThreshold: 'high',
            reuseScanRunId: existing.id,
        }, { id: repositoryId }) as Record<string, unknown>

        expect(result).toMatchObject({ id: existing.id })
        // 入队时使用复用 run.id（不是新建 pending run）+ 透传 reuse 让 worker 绕过终态校验
        expect(queue.add).toHaveBeenCalledWith(
            repositoryId,
            { mode: 'fix', severityThreshold: 'high', reuseScanRunId: existing.id },
            expect.objectContaining({ runId: existing.id, reuse: true }),
        )
        // 不应新建 pending run
        expect(createPendingScanRun).not.toHaveBeenCalled()
    })

    /**
     * 复用既有终态 run + `queue.add` 命中同仓库去重合并（`reused: true`）叠加时，
     * **既有 run 记录必须保持不变**（用户指定的历史结果不得被推翻、不得落 failed），
     * 仅回应「已合并」提示——该组合曾把 reuseScanRunId 指向的 run 置 failed。
     */
    it('keeps the reused run untouched when the queue dedupes', async () => {
        const ds = await ensureDatabaseInitialized()
        const summary = JSON.stringify({ alertsFound: 3, alertsFixed: 0 })
        const existing = await ds.getRepository(ScanRun).save(ds.getRepository(ScanRun).create({
            repositoryId,
            mode: 'report-only',
            severityThreshold: 'high',
            executorKind: 'container',
            status: 'completed',
            finishedAt: new Date('2026-10-01T00:00:00.000Z'),
            summaryJson: summary,
        }))
        const queue = { add: vi.fn().mockResolvedValue({ reused: true }) }
        getQueueService.mockResolvedValue({ mode: 'async', queue })

        const result = await call({
            mode: 'fix',
            severityThreshold: 'high',
            reuseScanRunId: existing.id,
        }, { id: repositoryId }) as Record<string, unknown>

        // 响应：仍指向既有 run、原终态保持、携带「已合并」提示；不新建 pending run
        expect(result).toMatchObject({ id: existing.id, status: 'completed' })
        expect(result.merged).toMatchObject({ code: 'SCAN_PENDING_MERGED' })
        expect(createPendingScanRun).not.toHaveBeenCalled()
        expect(queue.add).toHaveBeenCalledWith(
            repositoryId,
            expect.objectContaining({ reuseScanRunId: existing.id }),
            expect.objectContaining({ runId: existing.id, reuse: true }),
        )

        // 落库记录未被改动（状态 / 摘要 / finishedAt / error 均原样）
        const persisted = await ds.getRepository(ScanRun).findOne({ where: { id: existing.id } })
        expect(persisted?.status).toBe('completed')
        expect(persisted?.summaryJson).toBe(summary)
        expect(persisted?.errorJson ?? null).toBeNull()
        expect(persisted?.finishedAt?.toISOString()).toBe('2026-10-01T00:00:00.000Z')
    })

    it('凭据配置错误 → 400 可读错误码（App 配置 / PAT 为空区分）', async () => {
        runScanForRepository.mockRejectedValueOnce(new CredentialConfigurationError('incomplete'))
        const appError = await expectError(call({ mode: 'fix', severityThreshold: 'high' }, { id: repositoryId }), 400)
        expect(appError.data?.code).toBe('CREDENTIAL_APP_CONFIG_INVALID')

        runScanForRepository.mockRejectedValueOnce(new CredentialConfigurationError('empty-token'))
        const tokenError = await expectError(call({ mode: 'fix', severityThreshold: 'high' }, { id: repositoryId }), 400)
        expect(tokenError.data?.code).toBe('CREDENTIAL_TOKEN_EMPTY')
    })

    it('rejects reuseScanRunId with 404 when run does not exist', async () => {
        await expectError(call({
            mode: 'fix',
            severityThreshold: 'high',
            reuseScanRunId: 'nonexistent-run-id',
        }, { id: repositoryId }), 404)
    })

    it('rejects reuseScanRunId with 400 when run belongs to a different repository', async () => {
        // 创建另一个仓库并 seed run
        const otherRepo = await reposIndexHandler(makeEvent('POST', '/api/repos', {
            owner: 'other',
            name: 'svc',
            platform: 'github',
            packageManager: 'pnpm',
            defaultBranch: 'main',
            executorKind: 'container',
        })) as { id: string }
        const ds = await ensureDatabaseInitialized()
        const foreignRun = await ds.getRepository(ScanRun).save(ds.getRepository(ScanRun).create({
            repositoryId: otherRepo.id,
            mode: 'report-only',
            severityThreshold: 'high',
            executorKind: 'container',
            status: 'completed',
        }))

        await expectError(call({
            mode: 'fix',
            severityThreshold: 'high',
            reuseScanRunId: foreignRun.id,
        }, { id: repositoryId }), 400)
    })

    it('rejects reuseScanRunId with 409 when run is currently running', async () => {
        const ds = await ensureDatabaseInitialized()
        const runningRun = await ds.getRepository(ScanRun).save(ds.getRepository(ScanRun).create({
            repositoryId,
            mode: 'fix',
            severityThreshold: 'high',
            executorKind: 'container',
            status: 'running',
        }))

        await expectError(call({
            mode: 'fix',
            severityThreshold: 'high',
            reuseScanRunId: runningRun.id,
        }, { id: repositoryId }), 409)
    })

    it('pendingScanRun path still works when reuseScanRunId is absent', async () => {
        // 回归：未传 reuseScanRunId 时行为与既有路径一致
        const queue = { add: vi.fn().mockResolvedValue({ reused: false }) }
        getQueueService.mockResolvedValue({ mode: 'async', queue })
        createPendingScanRun.mockResolvedValue(mockRun({
            id: 'pending-fresh',
            status: 'pending',
            summaryJson: null,
        }))

        const result = await call({ mode: 'fix', severityThreshold: 'high' }, { id: repositoryId }) as Record<string, unknown>
        expect(result).toMatchObject({ id: 'pending-fresh', status: 'pending' })
        expect(createPendingScanRun).toHaveBeenCalled()
    })

    /**
     * 入队失败 + 终态冲突（行 102-103 branches）：
     * queue.add 抛错且 message 包含"已处于终态"→ handler 抛 409（不暴露 500 裸错误）。
     * 测试场景：mock queue.add 抛出带"已处于终态"语义的错误，验证 handler 转换为 409 Conflict。
     *
     * 这是 reuse 路径的边界处理：worker 已抢先完成时，再次入队会触发"已处于终态"。
     * 背景见 阶段归档 §M16.2「reuseScanRunId 入队终态冲突处理」。
     */
    it('queue.add 抛"已处于终态"错误 → 抛 409 Conflict（行 102-103 message.includes 分支）', async () => {
        const queue = {
            add: vi.fn().mockRejectedValue(new Error('该 run 已处于终态 completed，跳过重复执行')),
        }
        getQueueService.mockResolvedValue({ mode: 'async', queue })
        createPendingScanRun.mockResolvedValue(mockRun({ id: 'pending-x', status: 'pending' }))

        await expectError(call({
            mode: 'fix',
            severityThreshold: 'high',
        }, { id: repositoryId }), 409)
    })

    /**
     * 缺 id 参数（行 27 if (!id) 防御分支）：
     * router 不传 id（罕见但需防御，例如动态路由解析失败）→ handler 抛 400 Bad Request。
     * 由于路由通常必带 id，触发方式是显式构造空 id 调用。
     */
    it('缺 id 参数 → 抛 400 Bad Request（行 27 if (!id) 分支）', async () => {
        await expectError(call({
            mode: 'fix',
            severityThreshold: 'high',
        }, { id: '' }), 400)
    })

    it('repo_admin 未关联仓库写入被拒（403）', async () => {
        mockRequireRepoAccess.mockRejectedValueOnce(Object.assign(new Error('denied'), {
            statusCode: 403,
            data: { code: 'REPO_ACCESS_DENIED' },
        }))
        const err = await expectError(call({
            mode: 'fix',
            severityThreshold: 'high',
        }, { id: repositoryId }), 403)
        expect(err.data.code).toBe('REPO_ACCESS_DENIED')
        expect(mockRequireRepoAccess).toHaveBeenCalledWith(expect.anything(), repositoryId)
        expect(runScanForRepository).not.toHaveBeenCalled()
    })
})
