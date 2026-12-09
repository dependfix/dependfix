import type { QueueMode } from './queue-mode'

/**
 * 队列模式快照（健康端点只读披露）。
 *
 * 本模块**刻意不 import redis / bullmq / orchestrator / 数据库模块**：`/api/health` 的 liveness
 * 必须保持「不依赖 DB / Redis 也能存活」，把快照读写拆到无依赖模块才能不扩大其传递依赖图。
 */

/** 队列降级原因（固定枚举，健康端点只披露枚举、不带连接串 / 版本原文） */
export type QueueDegradedReason = 'redis_unavailable' | 'redis_version_too_old' | 'no_consumer'

/** 队列模式快照：未初始化时 `mode = 'unknown'`，避免 health 读取触发探测 */
export interface QueueStatusSnapshot {
    mode: QueueMode | 'unknown'
    degradedReason?: QueueDegradedReason
}

const GLOBAL_QUEUE_STATUS_KEY = '__dependfix_queue_status__'

interface QueueStatusGlobal {
    [GLOBAL_QUEUE_STATUS_KEY]?: QueueStatusSnapshot
}

const getGlobalScope = (): QueueStatusGlobal => globalThis as QueueStatusGlobal

/**
 * 只读快照：供 `/api/health` 披露本实例队列模式与降级原因。
 * **不得**在此触发 Redis 探测 / 建连——队列服务未初始化时返回 `unknown`。
 */
export const getQueueStatusSnapshot = (): QueueStatusSnapshot => {
    const snapshot = getGlobalScope()[GLOBAL_QUEUE_STATUS_KEY]
    return snapshot ? { ...snapshot } : { mode: 'unknown' }
}

/** 由队列服务在初始化成功后写入（失败时保持上一次 / `unknown`）。 */
export const setQueueStatusSnapshot = (snapshot: QueueStatusSnapshot): void => {
    getGlobalScope()[GLOBAL_QUEUE_STATUS_KEY] = snapshot
}
