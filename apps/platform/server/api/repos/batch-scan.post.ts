import { In } from 'typeorm'
import { batchScanSchema } from '#server/schemas/schedule'
import { executeBatchRun } from '#server/services/batch/batch-executor'
import { requireRole } from '#server/utils/guard'
import { createLocalizedError } from '#server/utils/localized-error'
import { resolveOrganizationId } from '#server/utils/organization'
import { listRepositoryAccessIds } from '#server/utils/repo-access'
import { Repository } from '#server/entities/repository'
import { ensureDatabaseInitialized } from '#server/database'

/**
 * POST /api/repos/batch-scan：手动批量扫描（勾选多个仓库一次触发）。
 * 权限：admin / org_admin / repo_admin。
 * 语义：admin / org_admin 将 repositoryIds 过滤为当前组织实际存在的仓库（跨组织/不存在 id 静默过滤，
 * 与 selector explicit 策略一致）；repo_admin 要求全部请求 id 均属当前组织且已关联本用户，
 * 任一不存在 / 跨组织 / 未关联 → 403 `REPO_ACCESS_DENIED`。过滤后为空 → 400。
 * 执行：executeBatchRun（创建 BatchRun source=manual → 逐仓库 async 入队 priority=manual /
 * sync 串行），聚合进度在批量运行详情页轮询查看。
 */
export default defineEventHandler(async (event) => {
    const { user, session } = await requireRole(event, ['admin', 'org_admin', 'repo_admin'])
    const role = session?.user?.role
    if (!role) {
        throw createLocalizedError(event, { statusCode: 403, code: 'FORBIDDEN' })
    }

    const body = await readBody<Record<string, unknown>>(event)
    const parsed = batchScanSchema.safeParse(body)

    if (!parsed.success) {
        throw createLocalizedError(event, {
            statusCode: 400,
            code: 'REPOS_BATCH_SCAN_VALIDATION_FAILED',
            data: { issues: parsed.error.issues },
        })
    }

    const ds = await ensureDatabaseInitialized()
    const organizationId = await resolveOrganizationId(ds)

    // 过滤为当前组织实际存在的仓库（跨组织/不存在 id 不参与本次批量，静默过滤）
    const repos = await ds.getRepository(Repository).find({
        where: { organizationId, id: In(parsed.data.repositoryIds) },
    })
    const repositoryIds = repos.map((r) => r.id)

    // repo_admin 只能对全部请求仓库均关联的集合批量触发（任一未关联 / 不存在 / 跨组织 → 403）
    if (role === 'repo_admin') {
        const foundIds = new Set(repositoryIds)
        const accessibleIds = new Set(await listRepositoryAccessIds(ds, user.id))
        for (const requestedId of parsed.data.repositoryIds) {
            if (!foundIds.has(requestedId) || !accessibleIds.has(requestedId)) {
                throw createLocalizedError(event, { statusCode: 403, code: 'REPO_ACCESS_DENIED' })
            }
        }
    }

    if (repositoryIds.length === 0) {
        throw createLocalizedError(event, {
            statusCode: 400,
            code: 'REPOS_BATCH_SCAN_NO_REPO',
        })
    }

    const result = await executeBatchRun({
        source: 'manual',
        repositoryIds,
        request: {
            mode: parsed.data.mode,
            severityThreshold: parsed.data.severityThreshold,
            ...(parsed.data.retryFailed !== undefined ? { retryFailed: parsed.data.retryFailed } : {}),
        },
        organizationId,
        triggeredByUserId: user.id,
    })

    return { batchRunId: result.batchRunId, repositoryCount: result.repositoryCount }
})
