import 'reflect-metadata'
import { afterEach, describe, expect, it } from 'vitest'
import { DataSource } from 'typeorm'
import betterSqlite3 from 'better-sqlite3'
import {
    deleteRepositoryAccessByRepository,
    deleteRepositoryAccessByUser,
    hasRepositoryAccess,
    listRepositoryAccessIds,
} from './repo-access'
import { SnakeCaseNamingStrategy } from '#server/database/naming-strategy'
import { RepositoryAccess } from '#server/entities/repository-access'

/** 内存 SQLite：仅注册 RepositoryAccess（无实体前缀，直接验证应用层辅助语义）。 */
const createMemoryDataSource = async (): Promise<DataSource> => {
    const ds = new DataSource({
        type: 'better-sqlite3',
        database: ':memory:',
        driver: betterSqlite3,
        entities: [RepositoryAccess],
        namingStrategy: new SnakeCaseNamingStrategy(),
        synchronize: true,
    })
    await ds.initialize()
    return ds
}

describe('repository access helpers', () => {
    let ds: DataSource

    afterEach(async () => {
        await ds?.destroy()
    })

    const seed = async (pairs: [string, string][]): Promise<void> => {
        const repo = ds.getRepository(RepositoryAccess)
        for (const [userId, repositoryId] of pairs) {
            await repo.save(repo.create({ userId, repositoryId }))
        }
    }

    describe('hasRepositoryAccess', () => {
        it('仅命中精确 (userId, repositoryId) 关联（其它仓库 / 其它用户为 false）', async () => {
            ds = await createMemoryDataSource()
            await seed([['u1', 'r1'], ['u2', 'r1']])

            await expect(hasRepositoryAccess(ds, 'u1', 'r1')).resolves.toBe(true)
            await expect(hasRepositoryAccess(ds, 'u2', 'r1')).resolves.toBe(true)
            await expect(hasRepositoryAccess(ds, 'u1', 'r2')).resolves.toBe(false)
            await expect(hasRepositoryAccess(ds, 'u3', 'r1')).resolves.toBe(false)
        })

        it('用户或仓库 id 为空时 fail-closed 返回 false', async () => {
            ds = await createMemoryDataSource()
            await expect(hasRepositoryAccess(ds, null, 'r1')).resolves.toBe(false)
            await expect(hasRepositoryAccess(ds, 'u1', undefined)).resolves.toBe(false)
            await expect(hasRepositoryAccess(ds, '', '')).resolves.toBe(false)
        })
    })

    describe('listRepositoryAccessIds', () => {
        it('只返回指定用户的仓库 id 列表（不混入其它用户；空用户返回空数组）', async () => {
            ds = await createMemoryDataSource()
            await seed([['u1', 'r2'], ['u2', 'r3'], ['u1', 'r1']])

            const ids = await listRepositoryAccessIds(ds, 'u1')
            expect([...ids].sort()).toEqual(['r1', 'r2'])
            await expect(listRepositoryAccessIds(ds, '')).resolves.toEqual([])
            await expect(listRepositoryAccessIds(ds, null)).resolves.toEqual([])
        })
    })

    describe('deleteRepositoryAccessByUser', () => {
        it('只删除指定用户的关联行并返回行数；重复调用幂等为 0', async () => {
            ds = await createMemoryDataSource()
            await seed([['u1', 'r1'], ['u1', 'r2'], ['u2', 'r1']])

            await expect(deleteRepositoryAccessByUser(ds, 'u1')).resolves.toBe(2)
            await expect(deleteRepositoryAccessByUser(ds, 'u1')).resolves.toBe(0)

            const left = await ds.getRepository(RepositoryAccess).find()
            expect(left.map((row) => `${row.userId}:${row.repositoryId}`)).toEqual(['u2:r1'])
        })
    })

    describe('deleteRepositoryAccessByRepository', () => {
        it('空 id 不执行删除（返回 0）', async () => {
            ds = await createMemoryDataSource()
            await seed([['u1', 'r1']])
            await expect(deleteRepositoryAccessByUser(ds, '')).resolves.toBe(0)
            await expect(deleteRepositoryAccessByRepository(ds, '')).resolves.toBe(0)
            await expect(ds.getRepository(RepositoryAccess).count()).resolves.toBe(1)
        })

        it('只删除指定仓库的关联行并返回行数；重复调用幂等为 0', async () => {
            ds = await createMemoryDataSource()
            await seed([['u1', 'r1'], ['u2', 'r1'], ['u1', 'r2']])

            await expect(deleteRepositoryAccessByRepository(ds, 'r1')).resolves.toBe(2)
            await expect(deleteRepositoryAccessByRepository(ds, 'r1')).resolves.toBe(0)

            const left = await ds.getRepository(RepositoryAccess).find()
            expect(left.map((row) => `${row.userId}:${row.repositoryId}`)).toEqual(['u1:r2'])
        })
    })
})
