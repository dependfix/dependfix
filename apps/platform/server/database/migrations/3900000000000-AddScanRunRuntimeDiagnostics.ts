import type { MigrationInterface, QueryRunner } from 'typeorm'
import { addColumnIfMissing, dropColumnIfExists } from './migration-helpers'

/**
 * ScanRun 新增「运行时声明解析 / 偏差归因」快照列（`runtime_json`，可空 text）。
 *
 * 存量行 / action / sandbox 为 NULL（UI 按「未记录」降级，不推断为空声明或平台偏差）。
 * 幂等 + 前缀感知；列名用 snake_case（raw SQL 不经过命名策略）。
 * 口径见 [平台运行时声明解析与失败归因](../../../../../docs/design/governance/2026-12-25-platform-runtime-declaration-f1.md)。
 */
export class AddScanRunRuntimeDiagnostics3900000000000 implements MigrationInterface {
    name = 'AddScanRunRuntimeDiagnostics3900000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await addColumnIfMissing(queryRunner, 'scan_run', 'runtime_json', 'runtime_json text NULL')
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await dropColumnIfExists(queryRunner, 'scan_run', 'runtime_json')
    }
}
