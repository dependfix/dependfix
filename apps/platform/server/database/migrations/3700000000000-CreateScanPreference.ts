import { Table, TableColumn, TableIndex, type MigrationInterface, type QueryRunner } from 'typeorm'
import { getDateType } from '../type'
import { prefixedTableName } from './migration-helpers'

/**
 * 用户级扫描偏好（跨设备默认）：新表 `scan_preference`，每用户一行。
 *
 * - 两列均可空：`NULL` = 该维度未设置（回退到本设备显式默认 / 上次选择 / 系统兜底）。
 * - 唯一索引 `(user_id)`：并发首写（两台设备同时保存）不会产生多行，冲突由端点重读兜底。
 * - 用 `Table` / `TableIndex` 而非 raw DDL：`CREATE UNIQUE INDEX IF NOT EXISTS` 在 MySQL 无该子句，
 *   会中断整条迁移链；元数据 API 由 TypeORM 生成方言安全的 DDL，`createTable(..., true)` 保证幂等。
 * - 表名走 `prefixedTableName()`，列名 snake_case（raw 列名不经过 `SnakeCaseNamingStrategy`）。
 */
export class CreateScanPreference3700000000000 implements MigrationInterface {
    name = 'CreateScanPreference3700000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        const tableName = prefixedTableName(queryRunner, 'scan_preference')
        if (await queryRunner.hasTable(tableName)) {
            return
        }
        const dateType = getDateType() as string
        await queryRunner.createTable(new Table({
            name: tableName,
            columns: [
                new TableColumn({ name: 'id', type: 'varchar', length: '36', isPrimary: true }),
                new TableColumn({ name: 'user_id', type: 'varchar', length: '36' }),
                new TableColumn({ name: 'mode', type: 'varchar', length: '32', isNullable: true }),
                new TableColumn({ name: 'severity', type: 'varchar', length: '32', isNullable: true }),
                new TableColumn({ name: 'created_at', type: dateType, default: 'CURRENT_TIMESTAMP' }),
                new TableColumn({ name: 'updated_at', type: dateType, default: 'CURRENT_TIMESTAMP' }),
            ],
            indices: [
                new TableIndex({ name: 'idx_scan_preference_user', columnNames: ['user_id'], isUnique: true }),
            ],
        }), true)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.dropTable(prefixedTableName(queryRunner, 'scan_preference'), true)
    }
}
