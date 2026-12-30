import 'reflect-metadata'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import betterSqlite3 from 'better-sqlite3'
import { DataSource, type QueryRunner } from 'typeorm'
import { afterEach, describe, expect, it } from 'vitest'
import { AddScanResultWaiverColumns4000000000000 } from './4000000000000-AddScanResultWaiverColumns'

/** ScanResult 豁免列迁移：前缀感知 + 幂等 + 旧行默认 disposition=none / 其余 NULL */
describe('AddScanResultWaiverColumns migration', () => {
    const dirs: string[] = []
    const dataSources: DataSource[] = []

    const makeDataSource = async (entityPrefix: string): Promise<DataSource> => {
        const dir = await mkdtemp(join(tmpdir(), 'dependfix-scan-result-waiver-'))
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

    it('adds columns under default and empty prefixes; old rows default to disposition none', async () => {
        for (const [prefix, table] of [['dependfix_', 'dependfix_scan_result'], ['', 'scan_result']] as const) {
            const ds = await makeDataSource(prefix)
            await ds.query(`CREATE TABLE ${table} (id varchar(36) PRIMARY KEY, repository_id varchar(36), fix_status varchar(32))`)
            await ds.query(`INSERT INTO ${table} (id, repository_id, fix_status) VALUES ('row-1', 'repo-1', 'not-tried')`)
            await withRunner(ds, (runner) => new AddScanResultWaiverColumns4000000000000().up(runner))
            const names = await columns(ds, table)
            expect(names).toEqual(expect.arrayContaining([
                'disposition', 'waiver_id', 'waiver_category', 'waiver_expires_at',
                'waiver_review_due', 'observed_basis', 'observed_reason',
            ]))
            const rows = await ds.query(
                `SELECT id, disposition, waiver_id, waiver_category, waiver_expires_at, waiver_review_due, observed_basis, observed_reason FROM ${table}`,
            ) as Record<string, unknown>[]
            expect(rows).toEqual([{
                id: 'row-1',
                disposition: 'none',
                waiver_id: null,
                waiver_category: null,
                waiver_expires_at: null,
                waiver_review_due: 0,
                observed_basis: null,
                observed_reason: null,
            }])
        }
    })

    it('is idempotent on up/down and a no-op when table is absent', async () => {
        const ds = await makeDataSource('dependfix_')
        await ds.query('CREATE TABLE dependfix_scan_result (id varchar(36) PRIMARY KEY, repository_id varchar(36))')
        const migration = new AddScanResultWaiverColumns4000000000000()
        await withRunner(ds, async (runner) => {
            await migration.up(runner)
            await migration.up(runner)
        })
        expect((await columns(ds, 'dependfix_scan_result')).filter((name) => name === 'disposition')).toHaveLength(1)
        expect((await ds.query(`PRAGMA index_list('dependfix_scan_result')`) as { name: string }[]).map((index) => index.name))
            .toContain('idx_scan_result_repo_disposition')
        await withRunner(ds, async (runner) => {
            await migration.down(runner)
            await migration.down(runner)
        })
        expect(await columns(ds, 'dependfix_scan_result')).not.toContain('disposition')

        const emptyDs = await makeDataSource('dependfix_')
        await expect(withRunner(emptyDs, (runner) => migration.up(runner))).resolves.toBeUndefined()
        await expect(withRunner(emptyDs, (runner) => migration.down(runner))).resolves.toBeUndefined()
    })
})
