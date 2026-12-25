import 'reflect-metadata'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import betterSqlite3 from 'better-sqlite3'
import { DataSource, type QueryRunner } from 'typeorm'
import { afterEach, describe, expect, it } from 'vitest'
import { AddScanRunRuntimeDiagnostics3900000000000 } from './3900000000000-AddScanRunRuntimeDiagnostics'

/** ScanRun.runtime_json 迁移：前缀感知 + 幂等 + 存量行保持 NULL（UI 按未记录降级） */
describe('AddScanRunRuntimeDiagnostics migration', () => {
    const dirs: string[] = []
    const dataSources: DataSource[] = []

    const makeDataSource = async (entityPrefix: string): Promise<DataSource> => {
        const dir = await mkdtemp(join(tmpdir(), 'dependfix-runtime-json-'))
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

    const withRunner = async <T>(ds: DataSource, fn: (runner: QueryRunner) => Promise<T>): Promise<T> => {
        const runner = ds.createQueryRunner()
        try {
            return await fn(runner)
        } finally {
            await runner.release()
        }
    }

    const columns = async (ds: DataSource, table: string): Promise<string[]> =>
        ((await ds.query(`PRAGMA table_info('${table}')`)) as { name: string }[]).map((row) => row.name)

    afterEach(async () => {
        for (const ds of dataSources.splice(0)) {
            if (ds.isInitialized) {
                await ds.destroy()
            }
        }
        for (const dir of dirs.splice(0)) {
            await rm(dir, { recursive: true, force: true })
        }
    })

    it('adds nullable runtime_json under default and empty prefixes; existing rows stay NULL', async () => {
        for (const [prefix, table] of [['dependfix_', 'dependfix_scan_run'], ['', 'scan_run']] as const) {
            const ds = await makeDataSource(prefix)
            await ds.query(`CREATE TABLE ${table} (id varchar(36) PRIMARY KEY, status varchar(32))`)
            await ds.query(`INSERT INTO ${table} (id, status) VALUES ('run-1', 'completed')`)
            await withRunner(ds, (runner) => new AddScanRunRuntimeDiagnostics3900000000000().up(runner))
            expect(await columns(ds, table)).toContain('runtime_json')
            const rows = await ds.query(`SELECT id, runtime_json FROM ${table}`) as { id: string, runtime_json: string | null }[]
            expect(rows).toEqual([{ id: 'run-1', runtime_json: null }])
        }
    })

    it('is idempotent on up/down and a no-op when table is absent', async () => {
        const ds = await makeDataSource('dependfix_')
        await ds.query('CREATE TABLE dependfix_scan_run (id varchar(36) PRIMARY KEY)')
        const migration = new AddScanRunRuntimeDiagnostics3900000000000()
        await withRunner(ds, async (runner) => {
            await migration.up(runner)
            await migration.up(runner)
        })
        expect((await columns(ds, 'dependfix_scan_run')).filter((name) => name === 'runtime_json')).toHaveLength(1)
        await withRunner(ds, async (runner) => {
            await migration.down(runner)
            await migration.down(runner)
        })
        expect(await columns(ds, 'dependfix_scan_run')).not.toContain('runtime_json')

        const emptyDs = await makeDataSource('dependfix_')
        await expect(withRunner(emptyDs, (runner) => migration.up(runner))).resolves.toBeUndefined()
        await expect(withRunner(emptyDs, (runner) => migration.down(runner))).resolves.toBeUndefined()
    })
})
