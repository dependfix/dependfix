import 'reflect-metadata'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import betterSqlite3 from 'better-sqlite3'
import { DataSource, type QueryRunner } from 'typeorm'
import { afterEach, describe, expect, it } from 'vitest'
import { CreateRepositoryAccess3800000000000 } from './3800000000000-CreateRepositoryAccess'

/**
 * 仓库级管理员授权表迁移：建表 + 复合唯一索引 + 仓库索引 + 二次执行幂等 + down 清理。
 * 覆盖默认前缀与空前缀两种形态（与同类迁移测试同口径）。
 */
describe('CreateRepositoryAccess migration', () => {
    const dirs: string[] = []
    const dataSources: DataSource[] = []

    const makeDataSource = async (entityPrefix: string): Promise<DataSource> => {
        const dir = await mkdtemp(join(tmpdir(), 'dependfix-repository-access-migration-'))
        dirs.push(dir)
        const ds = new DataSource({
            type: 'better-sqlite3',
            database: join(dir, 'test.sqlite'),
            driver: betterSqlite3,
            entities: [],
            migrations: [],
            synchronize: false,
            entityPrefix,
        })
        dataSources.push(ds)
        await ds.initialize()
        return ds
    }

    const tableName = (prefix: string) => `${prefix}repository_access`

    const columnNames = async (ds: DataSource, table: string): Promise<string[]> => {
        const rows = await ds.query(`PRAGMA table_info('${table}')`) as { name: string }[]
        return rows.map((row) => row.name)
    }

    const indexRows = async (ds: DataSource, table: string): Promise<{ name: string, unique: number }[]> =>
        ds.query(`PRAGMA index_list('${table}')`) as Promise<{ name: string, unique: number }[]>

    const indexColumns = async (ds: DataSource, indexName: string): Promise<string[]> => {
        const rows = await ds.query(`PRAGMA index_info('${indexName}')`) as { name: string }[]
        return rows.map((row) => row.name)
    }

    const tableNames = async (ds: DataSource): Promise<string[]> => {
        const rows = await ds.query(`SELECT name FROM sqlite_master WHERE type = 'table'`) as { name: string }[]
        return rows.map((row) => row.name)
    }

    const withRunner = async <T>(ds: DataSource, fn: (runner: QueryRunner) => Promise<T>): Promise<T> => {
        const runner = ds.createQueryRunner()
        try {
            return await fn(runner)
        } finally {
            await runner.release()
        }
    }

    afterEach(async () => {
        for (const ds of dataSources.splice(0)) {
            if (ds.isInitialized) {
                await ds.destroy()
            }
        }
        if (dirs.length > 0) {
            for (const dir of dirs.splice(0)) {
                await rm(dir, { recursive: true, force: true })
            }
        }
    })

    it('creates the table with composite unique and repository indexes under default prefix', async () => {
        const ds = await makeDataSource('dependfix_')
        const table = tableName('dependfix_')

        await withRunner(ds, (runner) => new CreateRepositoryAccess3800000000000().up(runner))

        expect(await tableNames(ds)).toContain(table)
        expect(await columnNames(ds, table)).toEqual([
            'id',
            'user_id',
            'repository_id',
            'created_at',
            'updated_at',
        ])
        const indexes = await indexRows(ds, table)
        expect(indexes.some((index) => index.name === 'idx_repository_access_user_repo' && index.unique === 1)).toBe(true)
        expect(indexes.some((index) => index.name === 'idx_repository_access_repo')).toBe(true)
        expect(await indexColumns(ds, 'idx_repository_access_user_repo')).toEqual(['user_id', 'repository_id'])
        expect(await indexColumns(ds, 'idx_repository_access_repo')).toEqual(['repository_id'])
    })

    it('enforces the composite unique index while allowing same repository for different users and same user for different repositories', async () => {
        const ds = await makeDataSource('dependfix_')
        const table = tableName('dependfix_')
        await withRunner(ds, (runner) => new CreateRepositoryAccess3800000000000().up(runner))

        await ds.query(`INSERT INTO ${table} (id, user_id, repository_id) VALUES ('a', 'u1', 'r1')`)
        await ds.query(`INSERT INTO ${table} (id, user_id, repository_id) VALUES ('b', 'u2', 'r1')`)
        // 同用户授权另一仓库必须允许（证伪唯一索引退化为单列 user_id）
        await ds.query(`INSERT INTO ${table} (id, user_id, repository_id) VALUES ('c', 'u1', 'r2')`)
        await expect(
            ds.query(`INSERT INTO ${table} (id, user_id, repository_id) VALUES ('d', 'u1', 'r1')`),
        ).rejects.toThrow(/UNIQUE|unique/i)
    })

    it('is idempotent: running up twice keeps the table and existing rows', async () => {
        const ds = await makeDataSource('dependfix_')
        const migration = new CreateRepositoryAccess3800000000000()

        await withRunner(ds, async (runner) => {
            await migration.up(runner)
            await runner.query(`INSERT INTO ${tableName('dependfix_')} (id, user_id, repository_id) VALUES ('a', 'u1', 'r1')`)
            await migration.up(runner)
        })

        expect(await tableNames(ds)).toContain(tableName('dependfix_'))
        const rows = await ds.query(`SELECT user_id, repository_id FROM ${tableName('dependfix_')}`) as { user_id: string, repository_id: string }[]
        expect(rows).toEqual([{ user_id: 'u1', repository_id: 'r1' }])
    })

    it('supports empty entity prefix', async () => {
        const ds = await makeDataSource('')

        await withRunner(ds, (runner) => new CreateRepositoryAccess3800000000000().up(runner))

        expect(await tableNames(ds)).toContain('repository_access')
        const indexes = await indexRows(ds, 'repository_access')
        expect(indexes.some((index) => index.name === 'idx_repository_access_user_repo' && index.unique === 1)).toBe(true)
    })

    it('down removes the table idempotently', async () => {
        const ds = await makeDataSource('dependfix_')
        const migration = new CreateRepositoryAccess3800000000000()

        await withRunner(ds, async (runner) => {
            await migration.up(runner)
            await migration.down(runner)
            await migration.down(runner)
        })

        expect(await tableNames(ds)).not.toContain(tableName('dependfix_'))
    })
})
