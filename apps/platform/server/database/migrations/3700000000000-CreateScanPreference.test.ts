import 'reflect-metadata'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import betterSqlite3 from 'better-sqlite3'
import { DataSource, type QueryRunner } from 'typeorm'
import { afterEach, describe, expect, it } from 'vitest'
import { CreateScanPreference3700000000000 } from './3700000000000-CreateScanPreference'

/**
 * 扫描偏好表迁移：建表 + 可空列 + 唯一索引 + 二次执行幂等 + down 清理。
 * 覆盖默认前缀与空前缀两种形态（与既有同类迁移测试同口径）。
 */
describe('CreateScanPreference migration', () => {
    let dir: string | undefined
    const dataSources: DataSource[] = []

    const makeDataSource = async (entityPrefix: string): Promise<DataSource> => {
        dir = await mkdtemp(join(tmpdir(), 'dependfix-scan-preference-migration-'))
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

    const tableName = (prefix: string) => `${prefix}scan_preference`

    const columnNames = async (ds: DataSource, table: string): Promise<string[]> => {
        const rows = await ds.query(`PRAGMA table_info('${table}')`) as { name: string }[]
        return rows.map((row) => row.name)
    }

    const indexRows = async (ds: DataSource, table: string): Promise<{ name: string, unique: number }[]> =>
        ds.query(`PRAGMA index_list('${table}')`) as Promise<{ name: string, unique: number }[]>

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
        if (dir) {
            await rm(dir, { recursive: true, force: true })
            dir = undefined
        }
    })

    it('creates the table with nullable dimensions and a unique user index under default prefix', async () => {
        const ds = await makeDataSource('dependfix_')
        const table = tableName('dependfix_')

        await withRunner(ds, (runner) => new CreateScanPreference3700000000000().up(runner))

        expect(await tableNames(ds)).toContain(table)
        expect(await columnNames(ds, table)).toEqual([
            'id',
            'user_id',
            'mode',
            'severity',
            'created_at',
            'updated_at',
        ])
        // 两维度可空：未设置 = NULL，写入侧才能区分「未设置」与「显式选择」
        const columns = await ds.query(`PRAGMA table_info('${table}')`) as { name: string, notnull: number }[]
        expect(columns.find((column) => column.name === 'mode')?.notnull).toBe(0)
        expect(columns.find((column) => column.name === 'severity')?.notnull).toBe(0)

        const indexes = await indexRows(ds, table)
        expect(indexes.some((index) => index.name === 'idx_scan_preference_user' && index.unique === 1)).toBe(true)
    })

    it('enforces the unique user index at the database level', async () => {
        const ds = await makeDataSource('dependfix_')
        const table = tableName('dependfix_')
        await withRunner(ds, (runner) => new CreateScanPreference3700000000000().up(runner))

        await ds.query(`INSERT INTO ${table} (id, user_id, mode, severity) VALUES ('a', 'u1', 'fix', NULL)`)
        await expect(
            ds.query(`INSERT INTO ${table} (id, user_id, mode, severity) VALUES ('b', 'u1', NULL, 'all')`),
        ).rejects.toThrow(/UNIQUE|unique/i)
    })

    it('is idempotent: running up twice keeps the table and existing rows', async () => {
        const ds = await makeDataSource('dependfix_')
        const migration = new CreateScanPreference3700000000000()

        await withRunner(ds, async (runner) => {
            await migration.up(runner)
            await runner.query(`INSERT INTO ${tableName('dependfix_')} (id, user_id, mode, severity) VALUES ('a', 'u1', 'fix', NULL)`)
            await migration.up(runner)
        })

        expect(await tableNames(ds)).toContain(tableName('dependfix_'))
        expect(await columnNames(ds, tableName('dependfix_'))).toHaveLength(6)
        // 幂等重放不得丢数据（hasTable 早返回）
        const rows = await ds.query(`SELECT user_id, mode FROM ${tableName('dependfix_')}`) as { user_id: string, mode: string | null }[]
        expect(rows).toEqual([{ user_id: 'u1', mode: 'fix' }])
    })

    it('supports empty entity prefix', async () => {
        const ds = await makeDataSource('')

        await withRunner(ds, (runner) => new CreateScanPreference3700000000000().up(runner))

        expect(await tableNames(ds)).toContain('scan_preference')
        const indexes = await indexRows(ds, 'scan_preference')
        expect(indexes.some((index) => index.name === 'idx_scan_preference_user' && index.unique === 1)).toBe(true)
    })

    it('down removes the table idempotently', async () => {
        const ds = await makeDataSource('dependfix_')
        const migration = new CreateScanPreference3700000000000()

        await withRunner(ds, async (runner) => {
            await migration.up(runner)
            await migration.down(runner)
            await migration.down(runner)
        })

        expect(await tableNames(ds)).not.toContain(tableName('dependfix_'))
    })
})
