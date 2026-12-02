import {
    Column,
    Entity,
    Index,
} from 'typeorm'
import { BaseEntity } from './base-entity'
import type { ScanMode, ScanSeverity } from '#shared/scan-preference-values'

/**
 * 用户级扫描偏好（跨设备默认；每用户一行，缺列 = 该维度未设置）。
 *
 * 语义：
 * - 这里存的是**默认值**，不是强制策略——本设备 localStorage 显式默认优先于它，
 *   扫描弹窗仍可逐次改选（回退链见 `app/composables/use-scan-preferences.ts`）。
 * - `mode` / `severity` 可空：用户在设置页选「未设置」即回落到「上次选择 / 系统兜底」。
 * - 与 `notification_preference` 不同，本表无类别 / 渠道维度，故用 `userId` 复合唯一索引防重复 upsert。
 *
 * 索引：类级声明 `(userId)` 唯一索引。TypeORM 1.x 列级 `@Index({ unique: true })` 也可用，
 * 但类级声明与 `notification_preference` 同构，便于迁移 / 巡检脚本统一处理。
 */
@Entity('scan_preference')
@Index('idx_scan_preference_user', ['userId'], { unique: true })
export class ScanPreference extends BaseEntity {
    @Column({ type: 'varchar', length: 36 })
    userId!: string

    @Column({ type: 'varchar', length: 32, nullable: true })
    mode!: ScanMode | null

    @Column({ type: 'varchar', length: 32, nullable: true })
    severity!: ScanSeverity | null
}
