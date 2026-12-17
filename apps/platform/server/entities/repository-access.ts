import {
    Column,
    Entity,
    Index,
} from 'typeorm'
import { BaseEntity } from './base-entity'

/**
 * 仓库级管理员授权关联（`repo_admin` 仅可写命中仓库；见
 * `docs/design/governance/platform-permission-delivery-m83.md` §3.1）。
 *
 * - `userId` 关联 better-auth `user.id`，`repositoryId` 关联 `repository.id`。
 * - 类级复合唯一索引 `(userId, repositoryId)` 防重复授权；单列 `repositoryId` 索引供仓库级清理。
 * - 不建外键；删除用户 / 仓库时由应用层两处清理点显式清理（幂等）。
 */
@Entity('repository_access')
@Index('idx_repository_access_user_repo', ['userId', 'repositoryId'], { unique: true })
@Index('idx_repository_access_repo', ['repositoryId'])
export class RepositoryAccess extends BaseEntity {
    @Column({ type: 'varchar', length: 36 })
    userId!: string

    @Column({ type: 'varchar', length: 36 })
    repositoryId!: string
}
