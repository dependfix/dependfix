/**
 * 队列服务单例（惰性初始化）。
 * 职责：Redis 探测 → 队列模式决策（async/sync 降级矩阵，含消费者维度）→ 创建 ScanQueue（async 时）。
 * 入队失败 failover：上层 catch 后同步直调（可用性优先，见 scan.post.ts）。
 * in-process worker 接线点：IN_PROCESS_WORKER=true 且 async 模式时创建（单容器部署形态）。
 * auto 模式下若本进程不消费队列（inProcessWorker=false）则降级 sync，避免 async 队列无人消费的静默挂起。
 */
import type { Redis } from 'ioredis'
import { createRedisClient, probeRedis, type RedisProbeResult } from './redis'
import { createScanQueue, type ScanQueue } from './scan-queue'
import { createScanWorker, type ScanWorker } from './scan-worker'
import { parseQueueEnabled, resolveQueueMode, type QueueMode } from './queue-mode'
import { type QueueDegradedReason, setQueueStatusSnapshot } from './queue-status'
import { logger } from '#server/utils/logger'

export interface QueueService {
    mode: QueueMode
    queue: ScanQueue | null
    close: () => Promise<void>
}

const GLOBAL_QUEUE_KEY = '__dependfix_queue_service__'

interface QueueGlobal {
    [GLOBAL_QUEUE_KEY]?: QueueService | null
}

const getGlobalScope = (): QueueGlobal => globalThis as QueueGlobal

/**
 * 降级原因判定（除显式 `QUEUE_ENABLED=false` 外与启动 warn 分支同源）：`false` 属配置为同步，不算降级。
 * 顺序先版本后可用性——版本过低时 `probe.available` 同时为 false，否则会被误报为不可用。
 */
const resolveDegradedReason = (input: {
    enabled: ReturnType<typeof parseQueueEnabled>
    mode: QueueMode
    redisAvailable: boolean
    probeReason?: RedisProbeResult['reason'] | null
    inProcessWorker: boolean
}): QueueDegradedReason | undefined => {
    if (input.enabled === 'false' || input.mode === 'async') {
        return undefined
    }
    if (input.probeReason === 'version_too_old') {
        return 'redis_version_too_old'
    }
    if (!input.redisAvailable) {
        return 'redis_unavailable'
    }
    if (input.enabled === 'auto' && !input.inProcessWorker) {
        return 'no_consumer'
    }
    return undefined
}

/** 惰性单例：首次调用时探测 Redis 并决定模式（后续复用；探测连接与队列连接分离） */
export const getQueueService = async (): Promise<QueueService> => {
    const scope = getGlobalScope()
    if (scope[GLOBAL_QUEUE_KEY]) {
        return scope[GLOBAL_QUEUE_KEY]!
    }

    const config = useRuntimeConfig()
    const enabled = parseQueueEnabled(config.queueEnabled)
    // 本进程是否消费队列（进程内 worker）：auto 模式的消费者可用性判据（见 resolveQueueMode）
    const inProcessWorker = Boolean(config.inProcessWorker)

    // 探测专用连接（探测后断开，不污染队列连接）；探测含 BullMQ 版本要求校验（>= 5.0）
    const probeClient = createRedisClient(config.redisUrl, { maxRetries: 2 })
    const probe = await probeRedis(probeClient)
    const redisAvailable = probe.available
    const mode = resolveQueueMode({ enabled, redisAvailable, inProcessWorker })
    const degradedReason = resolveDegradedReason({
        enabled,
        mode,
        redisAvailable,
        probeReason: probe.reason,
        inProcessWorker,
    })

    if (mode === 'sync') {
        logger.info(`[queue] 同步模式（queueEnabled=${enabled}，Redis ${redisAvailable ? '可用' : '不可用'}${probe.reason === 'version_too_old' ? `，版本 ${probe.version} 低于 5.0` : ''}）`)
        if (enabled === 'true' && !redisAvailable) {
            logger.warn(`[queue] QUEUE_ENABLED=true 但 Redis 不可用，降级同步执行（failover）：${probe.reason === 'version_too_old' ? `Redis 版本 ${probe.version} 低于 BullMQ 要求的 5.0` : probe.reason}`)
        } else if (enabled !== 'false' && probe.reason === 'version_too_old') {
            // 显式 QUEUE_ENABLED=false 属配置为同步，不得再报「版本降级」（与 health 的 reason 口径一致）
            logger.warn(`[queue] Redis 版本 ${probe.version} 低于 BullMQ 要求的 5.0，降级同步执行（可用性优先）`)
        } else if (enabled === 'auto' && redisAvailable && !inProcessWorker) {
            // 消费者维度自动降级：Redis 可用但本进程不消费队列，且未启用独立 worker 进程
            logger.warn('[queue] 自动模式降级同步：Redis 可用但本进程不消费队列（NUXT_IN_PROCESS_WORKER 未启用），且未启用独立 worker 进程；如需异步请设 NUXT_IN_PROCESS_WORKER=true（单进程），或容器设 DEPENDFIX_QUEUE_WORKER=1 由入口启动独立 worker 进程（见 platform.md §10.6）')
        }
        // 同步模式：不创建队列（探测连接已在 probeRedis 内断开）
        scope[GLOBAL_QUEUE_KEY] = {
            mode,
            queue: null,
            // 无队列/worker 资源，close 为 noop（保持 QueueService 接口一致）
            close: async () => {
                await Promise.resolve()
            },
        }
        setQueueStatusSnapshot(degradedReason ? { mode, degradedReason } : { mode })
        return scope[GLOBAL_QUEUE_KEY]!
    }

    // async 模式：队列连接（与探测连接分离；BullMQ 自管重连）
    logger.info(`[queue] 异步模式（queueEnabled=${enabled}，Redis ${probe.version ?? '未知版本'}）`)
    if (!inProcessWorker) {
        // 仅 QUEUE_ENABLED=true 强制异步可到达（auto + 无消费者已降级 sync）。
        // 独立 worker 进程形态已支持：容器部署可设 DEPENDFIX_QUEUE_WORKER=1 由入口启动 worker 进程
        // （本进程为纯 producer，口径见 docs/standards/platform.md §10.6）。
        logger.warn('[queue] QUEUE_ENABLED=true 强制异步但本进程不消费队列（NUXT_IN_PROCESS_WORKER 未启用）；需确保存在独立 worker 进程消费队列（容器可设 DEPENDFIX_QUEUE_WORKER=1，见 platform.md §10.6），否则任务可能挂起。可设 NUXT_IN_PROCESS_WORKER=true，或改回 NUXT_QUEUE_ENABLED=auto 自动降级同步')
    }
    const queueConnection = createRedisClient(config.redisUrl)
    const queue = createScanQueue(queueConnection, {
        retriesRaw: config.queueJobRetries,
        backoffMsRaw: config.queueBackoffMs,
    })

    // in-process worker（单容器部署形态）：IN_PROCESS_WORKER=true 时同进程消费。
    // 注意：Worker 必须使用独立 Redis 连接——worker 的阻塞命令（BLPOP）与 Queue 共享
    // 连接会互相阻塞（BullMQ 官方要求 queue/worker 连接分离）。
    let worker: ScanWorker | null = null
    let workerConnection: Redis | null = null
    if (inProcessWorker) {
        workerConnection = createRedisClient(config.redisUrl)
        worker = createScanWorker(workerConnection, {
            // stalled / lockRenewalFailed 事件补全 runId（BullMQ Worker 不暴露 getJob，用 queue 查）
            getJob: (jobId) => queue.getJob(jobId),
        })
        logger.info('[queue] IN_PROCESS_WORKER=true，当前进程消费扫描队列')
    }

    scope[GLOBAL_QUEUE_KEY] = {
        mode,
        queue,
        close: async () => {
            await worker?.close()
            await queue.close()
            // worker.close() 不关闭外部传入连接，需显式断开
            workerConnection?.disconnect()
            queueConnection.disconnect()
        },
    }
    /* 资源创建成功后再落快照：创建抛错时 health 不回退为「async」假象，保持上一次 / unknown。 */
    setQueueStatusSnapshot(degradedReason ? { mode, degradedReason } : { mode })
    return scope[GLOBAL_QUEUE_KEY]!
}
