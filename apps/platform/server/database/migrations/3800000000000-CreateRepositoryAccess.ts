import { Table, TableColumn, TableIndex, type MigrationInterface, type QueryRunner } from 'typeorm'
import { getDateType } from '../type'
import { prefixedTableName } from './migration-helpers'

/**
 * 仓库级管理员授权关联表（`repository_access`）：`repo_admin` 可写仓库白名单。
 *
 * - 复合唯一索引 `(user_id, repository_id)` 防重复授权；`repository_id` 单列索引供清理查询。
 * - 元数据 API 保证 SQLite / MySQL / PostgreSQL 方言安全与幂等；表名走 `prefixedTableName`。
 * - 不建外键；删除用户 / 仓库由应用层清理（见设计稿 §3.1）。
 */
export class CreateRepositoryAccess3800000000000 implements MigrationInterface {
    name = 'CreateRepositoryAccess3800000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        const tableName = prefixedTableName(queryRunner, 'repository_access')
        if (await queryRunner.hasTable(tableName)) {
            return
        }
        const dateType = getDateType() as string
        await queryRunner.createTable(new Table({
            name: tableName,
            columns: [
                new TableColumn({ name: 'id', type: 'varchar', length: '36', isPrimary: true }),
                new TableColumn({ name: 'user_id', type: 'varchar', length: '36' }),
                new TableColumn({ name: 'repository_id', type: 'varchar', length: '36' }),
                new TableColumn({ name: 'created_at', type: dateType, default: 'CURRENT_TIMESTAMP' }),
                new TableColumn({ name: 'updated_at', type: dateType, default: 'CURRENT_TIMESTAMP' }),
            ],
            indices: [
                new TableIndex({
                    name: 'idx_repository_access_user_repo',
                    columnNames: ['user_id', 'repository_id'],
                    isUnique: true,
                }),
                new TableIndex({
                    name: 'idx_repository_access_repo',
                    columnNames: ['repository_id'],
                }),
            ],
        }), true)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.dropTable(prefixedTableName(queryRunner, 'repository_access'), true)
    }
}
