import type { H3Event } from 'h3'
import { In } from 'typeorm'
import { z } from 'zod'
import { ensureDatabaseInitialized } from '#server/database'
import { Repository } from '#server/entities/repository'
import { RepositoryAccess } from '#server/entities/repository-access'
import { User } from '#server/entities/user'
import { requireOrgResource, requireRole } from '#server/utils/guard'
import { createLocalizedError } from '#server/utils/localized-error'

/**
 * GET / PUT /api/repos/[id]/access：仓库级管理员分配入口（admin / org_admin）。
 *
 * - GET：返回可分配的 `repo_admin` 用户列表与当前已分配 `userIds`；
 * - PUT：body `{ userIds: string[] }`，仅接受全局角色为 `repo_admin` 的用户；
 *   事务内按差集增删关联行（幂等）。
 * 安全口径见 `docs/design/governance/platform-permission-delivery-m83.md` §3.2。
 */

const accessUpdateSchema = z.object({
    userIds: z.array(z.string().trim().min(1)).max(500),
})

const loadRepository = async (event: H3Event) => {
    const id = getRouterParam(event, 'id') as string
    if (!id) {
        throw createLocalizedError(event, { statusCode: 400, code: 'REPO_ID_MISSING' })
    }
    const ds = await ensureDatabaseInitialized()
    const repo = await ds.getRepository(Repository).findOne({ where: { id } })
    if (!repo) {
        throw createLocalizedError(event, { statusCode: 404, code: 'REPO_NOT_FOUND' })
    }
    await requireOrgResource(event, repo.organizationId)
    return { ds, repositoryId: repo.id }
}

const getAccess = async (event: H3Event) => {
    await requireRole(event, ['admin', 'org_admin'])
    const { ds, repositoryId } = await loadRepository(event)

    const [users, rows] = await Promise.all([
        ds.getRepository(User).find({
            where: { role: 'repo_admin' },
            select: { id: true, email: true, name: true },
            order: { email: 'ASC' },
        }),
        ds.getRepository(RepositoryAccess).find({
            where: { repositoryId },
            order: { createdAt: 'ASC' },
        }),
    ])
    const repoAdminIds = new Set(users.map((user) => user.id))
    return {
        users: users.map((user) => ({ id: user.id, email: user.email, name: user.name })),
        userIds: rows.map((row) => row.userId).filter((id) => repoAdminIds.has(id)),
    }
}

const putAccess = async (event: H3Event) => {
    await requireRole(event, ['admin', 'org_admin'])
    const { ds, repositoryId } = await loadRepository(event)

    const body = await readBody<Record<string, unknown>>(event).catch(() => ({}))
    const parsed = accessUpdateSchema.safeParse(body)
    if (!parsed.success) {
        throw createLocalizedError(event, {
            statusCode: 400,
            code: 'REPO_VALIDATION_FAILED',
            data: { issues: parsed.error.issues },
        })
    }
    const userIds = [...new Set(parsed.data.userIds)]

    if (userIds.length > 0) {
        const validUsers = await ds.getRepository(User).find({
            where: { id: In(userIds) },
            select: { id: true, role: true },
        })
        const validIds = new Set(validUsers.filter((user) => user.role === 'repo_admin').map((user) => user.id))
        const invalidUserIds = userIds.filter((id) => !validIds.has(id))
        if (invalidUserIds.length > 0) {
            throw createLocalizedError(event, {
                statusCode: 400,
                code: 'REPO_VALIDATION_FAILED',
                data: {
                    issues: [{
                        path: ['userIds'],
                        message: 'Only users with role repo_admin can be assigned to a repository',
                    }],
                    invalidUserIds,
                },
            })
        }
    }

    await ds.transaction(async (manager) => {
        const accessRepo = manager.getRepository(RepositoryAccess)
        const existing = await accessRepo.find({ where: { repositoryId } })
        const nextSet = new Set(userIds)
        const existingSet = new Set(existing.map((row) => row.userId))
        const removed = existing.filter((row) => !nextSet.has(row.userId)).map((row) => row.userId)
        const added = userIds.filter((id) => !existingSet.has(id))

        if (removed.length > 0) {
            await accessRepo.delete({ repositoryId, userId: In(removed) })
        }
        for (const userId of added) {
            await accessRepo.save(accessRepo.create({ userId, repositoryId }))
        }
    })

    return { repositoryId, userIds }
}

export default defineEventHandler(async (event) => {
    switch (event.method) {
        case 'GET':
            return getAccess(event)
        case 'PUT':
            return putAccess(event)
        default:
            throw createLocalizedError(event, { statusCode: 405, code: 'METHOD_NOT_ALLOWED' })
    }
})
