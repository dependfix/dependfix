// retry-quota.ts — PR Check 人工重试的配额事实源（按仓库 + PR 编号 + HEAD SHA 计数）。
//
// 口径（与引擎「同告警尝试上限」对齐，`REPEATED_FAILURE_ATTEMPT_LIMIT = 2`）：
// 同一 PR 同一 HEAD（= 同一失败指纹）最多受理 2 次人工重试，第 3 次起拒绝。
// 失败指纹取 headSha：HEAD 变化即新的失败面（PRCheck 本身就是 per-PR-head 模型），
// 因此新提交不会消耗旧 HEAD 的配额。
//
// 计数落点：审计事件 `pr_check_retry`（payload 含 prNumber / headSha / runId）。
// 不新增表与迁移——审计事件本身是 append-only 事实源，配额可从其机械复算；
// 代价是计数依赖 payload 形态（见 `countRetries` 的解析容错）。
import { In, type DataSource } from 'typeorm'
import { AuditEvent } from '#server/entities/audit-event'

/** 同一 PR 同一 HEAD 允许的人工重试次数（第 3 次起拒绝）。 */
export const PR_CHECK_RETRY_LIMIT = 2

/** 重试配额读数（UI / 响应共用）。 */
export interface PrCheckRetryQuota {
    limit: number
    used: number
    remaining: number
}

/** 由已用次数构造配额读数（越界夹取，避免负剩余）。 */
export function toRetryQuota(used: number): PrCheckRetryQuota {
    const normalized = Number.isFinite(used) && used > 0 ? Math.floor(used) : 0
    return {
        limit: PR_CHECK_RETRY_LIMIT,
        used: normalized,
        remaining: Math.max(PR_CHECK_RETRY_LIMIT - normalized, 0),
    }
}

/** 聚合键：同一 PR HEAD 的配额共享（仓库 + PR 编号 + SHA）。 */
export function retryQuotaKey(row: { repositoryId: string, prNumber: number, headSha: string }): string {
    return `${row.repositoryId}#${row.prNumber}#${row.headSha}`
}

interface RetryPayload {
    repositoryId: string
    prNumber: number
    headSha: string
}

/**
 * 解析审计事件 payload；脏数据 / 非本类型事件返回 `null`（不抛错，计数侧 fail-open 到 0）。
 */
function parseRetryPayload(raw: string | null): RetryPayload | null {
    if (!raw) {
        return null
    }
    try {
        const parsed: unknown = JSON.parse(raw)
        if (!parsed || typeof parsed !== 'object') {
            return null
        }
        const record = parsed as Record<string, unknown>
        if (typeof record.repositoryId !== 'string' || typeof record.prNumber !== 'number' || typeof record.headSha !== 'string') {
            return null
        }
        return {
            repositoryId: record.repositoryId,
            prNumber: record.prNumber,
            headSha: record.headSha,
        }
    } catch {
        return null
    }
}

/**
 * 统计一批 PR HEAD 的人工重试已用次数。
 *
 * 单条查询：按仓库集合取 `pr_check_retry` 审计事件后在内存归并（列表页规模为单页行数）。
 * 返回值只包含传入的行，未出现重试的行按 0 计。
 *
 * @param rows 需要统计的 PR HEAD（仓库 + PR 编号 + SHA）
 */
export async function loadRetryQuotaMap(
    ds: DataSource,
    rows: readonly { repositoryId: string, prNumber: number, headSha: string }[],
): Promise<Map<string, PrCheckRetryQuota>> {
    const quota = new Map<string, PrCheckRetryQuota>()
    if (rows.length === 0) {
        return quota
    }
    const wanted = new Set(rows.map(retryQuotaKey))
    const usedByKey = new Map<string, number>()
    const repositoryIds = [...new Set(rows.map((row) => row.repositoryId))]
    const events = await ds.getRepository(AuditEvent).find({
        where: { type: 'pr_check_retry', repositoryId: In(repositoryIds) },
        select: { payloadJson: true },
    })
    for (const event of events) {
        const payload = parseRetryPayload(event.payloadJson)
        if (!payload) {
            continue
        }
        const key = retryQuotaKey(payload)
        if (!wanted.has(key)) {
            continue
        }
        usedByKey.set(key, (usedByKey.get(key) ?? 0) + 1)
    }
    for (const key of wanted) {
        quota.set(key, toRetryQuota(usedByKey.get(key) ?? 0))
    }
    return quota
}

/** 单行配额读数（详情 / 单次重试校验共用）。 */
export async function loadRetryQuota(
    ds: DataSource,
    row: { repositoryId: string, prNumber: number, headSha: string },
): Promise<PrCheckRetryQuota> {
    const map = await loadRetryQuotaMap(ds, [row])
    return map.get(retryQuotaKey(row)) ?? toRetryQuota(0)
}
