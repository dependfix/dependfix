import 'reflect-metadata'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getQueueService } from './queue.service'
import { getQueueStatusSnapshot } from './queue-status'

// 外部依赖 mock（真实 Redis/BullMQ 不可控）
const { createRedisClient, probeRedis, createScanQueue, createScanWorker, logWarnMock } = vi.hoisted(() => ({
    createRedisClient: vi.fn(),
    probeRedis: vi.fn(),
    createScanQueue: vi.fn(),
    createScanWorker: vi.fn(),
    logWarnMock: vi.fn(),
}))
vi.mock('./redis', () => ({ createRedisClient, probeRedis }))
vi.mock('./scan-queue', () => ({ createScanQueue }))
vi.mock('./scan-worker', () => ({ createScanWorker }))
vi.mock('#server/utils/logger', () => ({
    logger: { debug: vi.fn(), info: vi.fn(), warn: logWarnMock, error: vi.fn() },
}))

const QUEUE_GLOBAL_KEY = '__dependfix_queue_service__'
const QUEUE_STATUS_KEY = '__dependfix_queue_status__'

// Nuxt runtime config 注入
const stubConfig = (overrides: Record<string, unknown> = {}) => {
    vi.stubGlobal('useRuntimeConfig', () => ({
        queueEnabled: 'auto',
        redisUrl: 'redis://127.0.0.1:6379',
        queueJobRetries: undefined,
        queueBackoffMs: undefined,
        inProcessWorker: false,
        ...overrides,
    }))
}

// 清理 globalThis 单例（跨用例隔离）
const resetSingleton = () => {
    delete (globalThis as Record<string, unknown>)[QUEUE_GLOBAL_KEY]
    delete (globalThis as Record<string, unknown>)[QUEUE_STATUS_KEY]
}

describe('getQueueService', () => {
    beforeEach(() => {
        resetSingleton()
        vi.clearAllMocks()
        createRedisClient.mockReturnValue({ disconnect: vi.fn() })
        createScanQueue.mockReturnValue({ close: vi.fn(), add: vi.fn(), getJob: vi.fn() })
        createScanWorker.mockReturnValue({ close: vi.fn() })
    })

    afterEach(() => {
        vi.unstubAllGlobals()
        resetSingleton()
    })

    it('caches the service instance across calls (singleton)', async () => {
        stubConfig({ queueEnabled: 'false' })
        probeRedis.mockResolvedValue({ available: false, reason: 'unreachable', version: null })
        const first = await getQueueService()
        const second = await getQueueService()
        expect(second).toBe(first)
    })

    it('falls back to sync mode without queue when Redis is unavailable', async () => {
        stubConfig({ queueEnabled: 'auto' })
        probeRedis.mockResolvedValue({ available: false, reason: 'unreachable', version: null })
        const service = await getQueueService()
        expect(service.mode).toBe('sync')
        expect(service.queue).toBeNull()
        expect(createScanQueue).not.toHaveBeenCalled()
        // close 为 noop，不触碰任何连接
        await expect(service.close()).resolves.toBeUndefined()
    })

    it('warns about failover when QUEUE_ENABLED=true but Redis is down', async () => {
        stubConfig({ queueEnabled: 'true' })
        probeRedis.mockResolvedValue({ available: false, reason: 'unreachable', version: null })
        const warnSpy = logWarnMock
        const service = await getQueueService()
        expect(service.mode).toBe('sync')
        expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('QUEUE_ENABLED=true'))
    })

    it('warns when Redis version is too old for BullMQ (>= 5.0)', async () => {
        stubConfig({ queueEnabled: 'auto' })
        probeRedis.mockResolvedValue({ available: false, reason: 'version_too_old', version: '3.0.0' })
        const warnSpy = logWarnMock
        const service = await getQueueService()
        expect(service.mode).toBe('sync')
        expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('Redis 版本 3.0.0 低于 BullMQ'))
    })

    it('degrades to sync (with warn) when auto mode has no in-process worker', async () => {
        stubConfig({ queueEnabled: 'auto', inProcessWorker: false })
        probeRedis.mockResolvedValue({ available: true, reason: null, version: '7.4.1' })
        const warnSpy = logWarnMock
        const service = await getQueueService()
        expect(service.mode).toBe('sync')
        expect(service.queue).toBeNull()
        expect(createScanQueue).not.toHaveBeenCalled()
        expect(createScanWorker).not.toHaveBeenCalled()
        expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('自动模式降级同步'))
        // 降级提示须指向两条可用路径（单进程 in-process / 容器独立 worker 进程）
        expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('未启用独立 worker 进程'))
        expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('DEPENDFIX_QUEUE_WORKER=1'))
    })

    it('keeps async (with warn) when QUEUE_ENABLED=true forces async without in-process worker', async () => {
        stubConfig({ queueEnabled: 'true', inProcessWorker: false })
        probeRedis.mockResolvedValue({ available: true, reason: null, version: '7.4.1' })
        const warnSpy = logWarnMock
        const service = await getQueueService()
        expect(service.mode).toBe('async')
        expect(service.queue).not.toBeNull()
        expect(createScanQueue).toHaveBeenCalled()
        expect(createScanWorker).not.toHaveBeenCalled()
        // 独立 worker 进程形态（DEPENDFIX_QUEUE_WORKER=1）下本进程为纯 producer，warn 指引该开关
        expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('强制异步但本进程不消费队列'))
        expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('DEPENDFIX_QUEUE_WORKER=1'))
    })

    it('starts in-process worker when IN_PROCESS_WORKER=true', async () => {
        stubConfig({ queueEnabled: 'auto', inProcessWorker: true })
        probeRedis.mockResolvedValue({ available: true, reason: null, version: '7.4.1' })
        const service = await getQueueService()
        expect(service.mode).toBe('async')
        expect(createScanWorker).toHaveBeenCalledOnce()
        // 注入 queue.getJob 供事件观测补全 runId（BullMQ Worker 不暴露 getJob）
        const injected = createScanWorker.mock.calls[0]?.[1] as { getJob?: unknown } | undefined
        expect(typeof injected?.getJob).toBe('function')
    })

    it('close cleans up queue, worker and connections', async () => {
        stubConfig({ queueEnabled: 'auto', inProcessWorker: true })
        probeRedis.mockResolvedValue({ available: true, reason: null, version: '7.4.1' })
        const service = await getQueueService()
        await service.close()
        expect(createScanWorker.mock.results[0]?.value.close).toHaveBeenCalled()
        expect(createScanQueue.mock.results[0]?.value.close).toHaveBeenCalled()
    })

    it('status snapshot: unknown before init and reads never trigger a probe', async () => {
        expect(getQueueStatusSnapshot()).toEqual({ mode: 'unknown' })
        expect(probeRedis).not.toHaveBeenCalled()

        stubConfig({ queueEnabled: 'false' })
        probeRedis.mockResolvedValue({ available: false, reason: 'unreachable', version: null })
        await getQueueService()
        const probeCallsAfterInit = probeRedis.mock.calls.length
        expect(probeCallsAfterInit).toBeGreaterThan(0)

        // 连续读取只命中内存快照，不再新增探测
        expect(getQueueStatusSnapshot()).toEqual({ mode: 'sync' })
        expect(getQueueStatusSnapshot()).toEqual({ mode: 'sync' })
        expect(probeRedis.mock.calls.length).toBe(probeCallsAfterInit)
    })

    it('status snapshot: redis_unavailable for auto mode without Redis', async () => {
        stubConfig({ queueEnabled: 'auto' })
        probeRedis.mockResolvedValue({ available: false, reason: 'unreachable', version: null })
        await getQueueService()
        expect(getQueueStatusSnapshot()).toEqual({ mode: 'sync', degradedReason: 'redis_unavailable' })
    })

    it('status snapshot: forcing async with Redis down still reports redis_unavailable', async () => {
        stubConfig({ queueEnabled: 'true' })
        probeRedis.mockResolvedValue({ available: false, reason: 'connect_failed', version: null })
        await getQueueService()
        expect(getQueueStatusSnapshot()).toEqual({ mode: 'sync', degradedReason: 'redis_unavailable' })
    })

    it('status snapshot: configured false with old Redis stays sync without a degraded reason or version warn', async () => {
        stubConfig({ queueEnabled: 'false' })
        probeRedis.mockResolvedValue({ available: false, reason: 'version_too_old', version: '3.0.0' })
        await getQueueService()
        expect(getQueueStatusSnapshot()).toEqual({ mode: 'sync' })
        // 显式配置为同步时不得再报「版本降级」（与 health reason 口径一致）
        expect(logWarnMock).not.toHaveBeenCalledWith(expect.stringContaining('低于 BullMQ'))
    })

    it('status snapshot: redis_version_too_old wins over availability', async () => {
        stubConfig({ queueEnabled: 'auto' })
        probeRedis.mockResolvedValue({ available: false, reason: 'version_too_old', version: '3.0.0' })
        await getQueueService()
        expect(getQueueStatusSnapshot()).toEqual({ mode: 'sync', degradedReason: 'redis_version_too_old' })
    })

    it('status snapshot: no_consumer for auto mode without in-process worker', async () => {
        stubConfig({ queueEnabled: 'auto', inProcessWorker: false })
        probeRedis.mockResolvedValue({ available: true, reason: null, version: '7.4.1' })
        await getQueueService()
        expect(getQueueStatusSnapshot()).toEqual({ mode: 'sync', degradedReason: 'no_consumer' })
    })

    it('status snapshot: configured sync (QUEUE_ENABLED=false) carries no degraded reason', async () => {
        stubConfig({ queueEnabled: 'false' })
        probeRedis.mockResolvedValue({ available: true, reason: null, version: '7.4.1' })
        await getQueueService()
        expect(getQueueStatusSnapshot()).toEqual({ mode: 'sync' })
    })

    it('status snapshot: async mode carries no degraded reason', async () => {
        stubConfig({ queueEnabled: 'auto', inProcessWorker: true })
        probeRedis.mockResolvedValue({ available: true, reason: null, version: '7.4.1' })
        await getQueueService()
        expect(getQueueStatusSnapshot()).toEqual({ mode: 'async' })
    })

    it('status snapshot: stays unknown when async resource creation throws', async () => {
        stubConfig({ queueEnabled: 'auto', inProcessWorker: true })
        probeRedis.mockResolvedValue({ available: true, reason: null, version: '7.4.1' })
        createScanQueue.mockImplementation(() => {
            throw new Error('queue init failed')
        })
        await expect(getQueueService()).rejects.toThrow('queue init failed')
        // 创建失败不得让 health 读到「async」假象（快照只在装配成功后写入）
        expect(getQueueStatusSnapshot()).toEqual({ mode: 'unknown' })
    })
})
