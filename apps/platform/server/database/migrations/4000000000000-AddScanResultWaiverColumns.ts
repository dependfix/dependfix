import type { MigrationInterface, QueryRunner } from 'typeorm'
import { addColumnIfMissing, createIndexIfMissing, dropColumnIfExists } from './migration-helpers'

/**
 * ScanResult 新增告警豁免归类列（2026-12-30 P1a）。
 *
 * 结构化 additive 列（非 JSON 大对象）：
 * - disposition：none / waived / observed，默认 none（旧行兼容）；
 * - waiver_id / waiver_category / waiver_expires_at / waiver_review_due：waived 明细；
 * - observed_basis / observed_reason：范围外 observe 明细。
 *
 * 仅 report / enforce 识别结果落库，不改变 GitHub 告警状态；旧库重放幂等、多后端骨架
 * 沿用既有 migration-helpers（SQLite / PostgreSQL / MySQL 共用的加列 DDL）。
 */
export class AddScanResultWaiverColumns4000000000000 implements MigrationInterface {
    name = 'AddScanResultWaiverColumns4000000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        const isPostgres = queryRunner.dataSource.options.type === 'postgres'
        const boolDefault = isPostgres ? 'false' : '(0)'
        await addColumnIfMissing(queryRunner, 'scan_result', 'disposition', 'disposition varchar(16) NOT NULL DEFAULT \'none\'')
        await addColumnIfMissing(queryRunner, 'scan_result', 'waiver_id', 'waiver_id varchar(255) NULL')
        await addColumnIfMissing(queryRunner, 'scan_result', 'waiver_category', 'waiver_category varchar(32) NULL')
        await addColumnIfMissing(queryRunner, 'scan_result', 'waiver_expires_at', 'waiver_expires_at varchar(10) NULL')
        await addColumnIfMissing(queryRunner, 'scan_result', 'waiver_review_due', `waiver_review_due boolean NOT NULL DEFAULT ${boolDefault}`)
        await addColumnIfMissing(queryRunner, 'scan_result', 'observed_basis', 'observed_basis text NULL')
        await addColumnIfMissing(queryRunner, 'scan_result', 'observed_reason', 'observed_reason text NULL')
        await createIndexIfMissing(queryRunner, 'scan_result', 'idx_scan_result_repo_disposition', ['repository_id', 'disposition'])
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('DROP INDEX IF EXISTS idx_scan_result_repo_disposition')
        await dropColumnIfExists(queryRunner, 'scan_result', 'observed_reason')
        await dropColumnIfExists(queryRunner, 'scan_result', 'observed_basis')
        await dropColumnIfExists(queryRunner, 'scan_result', 'waiver_review_due')
        await dropColumnIfExists(queryRunner, 'scan_result', 'waiver_expires_at')
        await dropColumnIfExists(queryRunner, 'scan_result', 'waiver_category')
        await dropColumnIfExists(queryRunner, 'scan_result', 'waiver_id')
        await dropColumnIfExists(queryRunner, 'scan_result', 'disposition')
    }
}
