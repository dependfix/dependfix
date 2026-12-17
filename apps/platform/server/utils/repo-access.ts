import type { DataSource } from 'typeorm'
import { RepositoryAccess } from '#server/entities/repository-access'

/**
 * 仓库级访问关联读写辅助（`repo_admin` 白名单；口径见
 * `docs/design/governance/platform-permission-delivery-m83.md` §3.1）。
 *
 * 所有函数无隐式缓存，直接查询当前 DataSource；删除类函数幂等并返回实际删除行数。
 */

/** 判断用户是否被授权访问指定仓库（用户 / 仓库任一为空时 fail-closed）。 */
export const hasRepositoryAccess = async (
    ds: DataSource,
    userId: string | null | undefined,
    repositoryId: string | null | undefined,
): Promise<boolean> => {
    if (!userId || !repositoryId) {
        return false
    }
    const row = await ds.getRepository(RepositoryAccess).findOne({
        where: { userId, repositoryId },
        select: { id: true },
    })
    return row !== null
}

/** 列出用户被授权的全部仓库 id（仓库级视图 / 写权限判断用）。 */
export const listRepositoryAccessIds = async (
    ds: DataSource,
    userId: string | null | undefined,
): Promise<string[]> => {
    if (!userId) {
        return []
    }
    const rows = await ds.getRepository(RepositoryAccess).find({
        where: { userId },
        select: { repositoryId: true },
    })
    return rows.map((row) => row.repositoryId)
}

/** 删除某用户的全部仓库授权（用户删除级联清理点）。 */
export const deleteRepositoryAccessByUser = async (
    ds: DataSource,
    userId: string,
): Promise<number> => {
    if (!userId) {
        return 0
    }
    const result = await ds.getRepository(RepositoryAccess).delete({ userId })
    return result.affected ?? 0
}

/** 删除某仓库的全部授权（仓库删除级联清理点）。 */
export const deleteRepositoryAccessByRepository = async (
    ds: DataSource,
    repositoryId: string,
): Promise<number> => {
    if (!repositoryId) {
        return 0
    }
    const result = await ds.getRepository(RepositoryAccess).delete({ repositoryId })
    return result.affected ?? 0
}
