import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { expectError, makeEvent, setupMemoryDatabase, teardownMemoryDatabase } from '../../../../tests/api-helper'
import reposIndexHandler from '../index'
import accessHandler from './access'
import { ensureDatabaseInitialized } from '#server/database'
import { RepositoryAccess } from '#server/entities/repository-access'
import { User } from '#server/entities/user'

const { mockRequireRole, mockRequireOrgResource } = vi.hoisted(() => ({
    mockRequireRole: vi.fn(async () => ({ user: { id: 'admin-1', email: 'admin@test.dev' } })),
    mockRequireOrgResource: vi.fn(async () => undefined),
}))

vi.mock('#server/utils/guard', () => ({
    requireRole: mockRequireRole,
    requireOrgResource: mockRequireOrgResource,
    requireAuth: vi.fn(async () => ({ user: { id: 'admin-1', email: 'admin@test.dev' }, session: { user: { id: 'admin-1', email: 'admin@test.dev', role: 'admin' } } })),
}))

const call = (method: string, id: string, body?: unknown) =>
    accessHandler(makeEvent(method, `/api/repos/${id}/access`, body, {}, { id }))

describe('GET / PUT /api/repos/[id]/access', () => {
    let repositoryId: string
    let otherRepositoryId: string

    beforeAll(async () => {
        setupMemoryDatabase()
        const create = (owner: string, name: string) => reposIndexHandler(makeEvent('POST', '/api/repos', {
            owner,
            name,
            platform: 'github',
            packageManager: 'pnpm',
            defaultBranch: 'main',
            executorKind: 'container',
        })) as Promise<{ id: string }>
        repositoryId = (await create('demo', 'app')).id
        otherRepositoryId = (await create('demo', 'other')).id

        const ds = await ensureDatabaseInitialized()
        const users = ds.getRepository(User)
        await users.save([
            users.create({ id: 'repo-admin-1', email: 'ra1@test.dev', name: 'RA One', role: 'repo_admin' }),
            users.create({ id: 'repo-admin-2', email: 'ra2@test.dev', name: 'RA Two', role: 'repo_admin' }),
            users.create({ id: 'viewer-1', email: 'viewer@test.dev', name: 'Viewer', role: 'viewer' }),
        ])
    })

    afterAll(() => {
        teardownMemoryDatabase()
    })

    beforeEach(() => {
        vi.clearAllMocks()
    })

    it('GET lists only repo_admin users (email ASC) and current assignments', async () => {
        const ds = await ensureDatabaseInitialized()
        await ds.getRepository(RepositoryAccess).save([
            ds.getRepository(RepositoryAccess).create({ userId: 'repo-admin-2', repositoryId }),
            ds.getRepository(RepositoryAccess).create({ userId: 'viewer-1', repositoryId }),
        ])

        const result = await call('GET', repositoryId) as {
            users: { id: string, email: string, name: string | null }[]
            userIds: string[]
        }
        expect(result.users).toEqual([
            { id: 'repo-admin-1', email: 'ra1@test.dev', name: 'RA One' },
            { id: 'repo-admin-2', email: 'ra2@test.dev', name: 'RA Two' },
        ])
        // 已降级用户（role != repo_admin）的陈旧关联不进入 userIds
        expect(result.userIds).toEqual(['repo-admin-2'])
        expect(mockRequireRole).toHaveBeenCalledWith(expect.anything(), ['admin', 'org_admin'])
    })

    it('PUT replaces assignments by diff, dedupes ids, and preserves other repositories', async () => {
        const ds = await ensureDatabaseInitialized()
        const accessRepo = ds.getRepository(RepositoryAccess)
        await accessRepo.save(accessRepo.create({ userId: 'repo-admin-2', repositoryId: otherRepositoryId }))

        const result = await call('PUT', repositoryId, { userIds: ['repo-admin-1', 'repo-admin-1'] }) as {
            repositoryId: string
            userIds: string[]
        }
        expect(result).toEqual({ repositoryId, userIds: ['repo-admin-1'] })
        const saved = await accessRepo.find({ where: { repositoryId } })
        expect(saved.map((row) => row.userId)).toEqual(['repo-admin-1'])

        // 再次保存同一集合为幂等 no-op
        await expect(call('PUT', repositoryId, { userIds: ['repo-admin-1'] })).resolves.toEqual({
            repositoryId,
            userIds: ['repo-admin-1'],
        })

        // 空集合撤销全部授权，不影响其它仓库
        await expect(call('PUT', repositoryId, { userIds: [] })).resolves.toEqual({ repositoryId, userIds: [] })
        expect(await accessRepo.count({ where: { repositoryId } })).toBe(0)
        expect(await accessRepo.count({ where: { repositoryId: otherRepositoryId } })).toBe(1)
    })

    it('PUT rejects non repo_admin users with 400 and does not write', async () => {
        const ds = await ensureDatabaseInitialized()
        await expectError(call('PUT', repositoryId, { userIds: ['viewer-1'] }), 400)
        expect(await ds.getRepository(RepositoryAccess).count({ where: { repositoryId } })).toBe(0)
    })

    it('PUT rejects invalid body with 400', async () => {
        await expectError(call('PUT', repositoryId, { userIds: 'not-array' }), 400)
    })

    it('rejects unknown repository with 404 and unsupported method with 405', async () => {
        await expectError(call('GET', 'missing-id'), 404)
        await expectError(call('POST', repositoryId, {}), 405)
    })

    it('repo_admin / viewer hit role gate (403)', async () => {
        const forbidden = Object.assign(new Error('forbidden'), { statusCode: 403 })
        mockRequireRole.mockRejectedValueOnce(forbidden)
        await expectError(call('GET', repositoryId), 403)
        mockRequireRole.mockRejectedValueOnce(forbidden)
        await expectError(call('PUT', repositoryId, { userIds: [] }), 403)
    })

})
