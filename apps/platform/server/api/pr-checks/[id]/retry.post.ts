import { PRCheck } from '#server/entities/pr-check'
import { ensureDatabaseInitialized } from '#server/database'
import { retryPrCheck, type PrCheckRetryRejectReason } from '#server/services/pr-feedback/retry'
import { requireOrgResource, requireRepoAccess, requireRole } from '#server/utils/guard'
import { createLocalizedError, type ServerErrorCode } from '#server/utils/localized-error'

/**
 * POST /api/pr-checks/[id]/retry：PR Check 失败后的人工重试入口（写操作限 admin / org_admin / repo_admin，repo_admin 仅所属仓库关联）。
 *
 * 契约（docs/design/governance/pr-feedback-loop.md §8）：
 * - 只重新触发**既有修复链**一次：复用 `triggerScanForRepository`，来源运行由服务端派生
 *   （前端只传 PRCheck id），不引入新修复逻辑、不自动重试；
 * - 配额按「仓库 + PR 编号 + HEAD SHA」计，上限见 `retry-quota.ts`（第 3 次起 429）；
 * - 逐类拒绝给稳定错误码，前端据 code 显示原因与剩余配额，不静默吞掉。
 *
 * 鉴权与归属：与 PATCH ack 同等级（admin / org_admin / repo_admin，repo_admin 仅所属仓库关联），
 * 并校验仓库归属当前组织，防跨组织越权触发。
 */

const REJECT_MAP: Record<PrCheckRetryRejectReason, { statusCode: number, code: ServerErrorCode }> = {
    'not-failure': { statusCode: 409, code: 'PR_CHECK_RETRY_NOT_FAILED' },
    'pr-terminal': { statusCode: 409, code: 'PR_CHECK_RETRY_PR_INACTIVE' },
    'quota-exhausted': { statusCode: 429, code: 'PR_CHECK_RETRY_QUOTA_EXCEEDED' },
    'no-source-run': { statusCode: 409, code: 'PR_CHECK_RETRY_NO_SOURCE_RUN' },
    'in-flight': { statusCode: 409, code: 'PR_CHECK_RETRY_IN_FLIGHT' },
}

export default defineEventHandler(async (event) => {
    const { user } = await requireRole(event, ['admin', 'org_admin', 'repo_admin'])

    const id = getRouterParam(event, 'id')
    if (!id) {
        throw createLocalizedError(event, { statusCode: 400, code: 'PR_CHECK_ID_MISSING' })
    }

    const ds = await ensureDatabaseInitialized()
    const row = await ds.getRepository(PRCheck).findOne({ where: { id }, relations: { repository: true } })
    if (!row?.repository) {
        // 仓库关系缺失视为不可重试（无归属即无修复链可触发）
        throw createLocalizedError(event, { statusCode: 404, code: 'PR_CHECK_NOT_FOUND' })
    }
    await requireOrgResource(event, row.repository.organizationId)
    await requireRepoAccess(event, row.repositoryId)

    const outcome = await retryPrCheck({ prCheck: row, triggeredByUserId: user.id })
    if (!outcome.ok) {
        const mapped = REJECT_MAP[outcome.reason]
        throw createLocalizedError(event, {
            statusCode: mapped.statusCode,
            code: mapped.code,
            data: {
                reason: outcome.reason,
                quota: outcome.quota,
                ...(outcome.detail ? { detail: outcome.detail } : {}),
            },
        })
    }

    return {
        id: row.id,
        runId: outcome.runId,
        runStatus: outcome.runStatus,
        quota: outcome.quota,
    }
})
