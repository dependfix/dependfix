import { resolveBuildInfo, resolveStartedAt } from '#server/utils/build-info'
import { getSchemaStatus } from '#server/database/schema-drift'
import { getQueueStatusSnapshot } from '#server/services/queue/queue-status'

/**
 * 健康视图（`/api/health` 与 `/api/v1/health` 共用）。
 *
 * 只暴露部署产物标识、进程启动时间与 schema 漂移状态枚举；不含凭据 / 环境变量 / 表列明细。
 * **不 import 数据库连接 / 引导模块**：liveness 端点不得触碰 DB；仅读取 schema-drift 的状态枚举
 * （依赖就绪见 `readiness.ts`）。队列快照同样只读无依赖模块 `queue/queue-status`——
 * 不得改为 import `queue.service`（会把 worker / orchestrator / 数据库模块带进 liveness 模块图）。
 * 该静态依赖面由 `tests/unit/liveness-import-guard.test.ts` 机检（新增 import 须先登记白名单）。
 *
 * `queue` 是本实例队列模式的内存快照（不触发 Redis 探测）；v1 免认证端点通过
 * `includeQueue: false` 保持字段集合不变，避免对外暴露实例编排状态。
 */
export const toHealthView = ({ includeQueue = true }: { includeQueue?: boolean } = {}) => {
    const config = useRuntimeConfig()
    return {
        ...resolveBuildInfo(config),
        startedAt: resolveStartedAt(),
        schema: getSchemaStatus(),
        ...(includeQueue ? { queue: getQueueStatusSnapshot() } : {}),
    }
}
