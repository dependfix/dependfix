// api-key-create-limit.ts — API key 创建 / 轮换共用的组织级限流。
//
// 进程内 LRU（与 api-key-guard 的 key 级限流同族）；多实例部署时需切 Redis，
// 边界与 key 级限流一致（设计稿 §5.4）。
import { LRUCache } from 'lru-cache'

const WINDOW_MS = 5 * 60 * 1000
const createLimit = new LRUCache<string, { count: number, resetAt: number }>({ max: 1000 })

/** 测试辅助：清空创建限流计数 */
export const resetApiKeyCreateLimit = (): void => createLimit.clear()

/** 消费一次组织级创建配额；超限返回 `retryAfter` 秒数。 */
export const consumeApiKeyCreateLimit = (
    organizationId: string,
    now = Date.now(),
): { allowed: true } | { allowed: false, retryAfter: number } => {
    const maxCreates = Number.parseInt(process.env.API_KEY_CREATE_RATE_LIMIT_MAX ?? '10', 10) || 10
    const current = createLimit.get(organizationId)
    if (current && now < current.resetAt && current.count >= maxCreates) {
        return { allowed: false, retryAfter: Math.max(1, Math.ceil((current.resetAt - now) / 1000)) }
    }
    if (!current || now >= current.resetAt) {
        createLimit.set(organizationId, { count: 1, resetAt: now + WINDOW_MS })
    } else {
        current.count += 1
        createLimit.set(organizationId, current)
    }
    return { allowed: true }
}
