// api-key-store.ts — API key 的容量治理（上限计数前的失效行清理）。
//
// 背景（API 密钥轮换）：轮换会新建一行、旧 key 在宽限期内保留，长期运行后表内会积累已禁用 /
// 已过期 / 宽限期结束的行；创建接口按全表计数会把用户永久卡在「每组织 10 把」上限。
// 创建 / 轮换在计数前先清理这些已经不可用的行（审计事件保留 keyId，不受影响）。
import type { DataSource } from 'typeorm'
import { isApiKeyExpired, isApiKeyGraceExpired, readApiKeyMetadata } from './api-key'
import { ApiKey } from '#server/entities/api-key'

/** 每组织 key 上限（创建 / 轮换共用）。 */
export const API_KEY_LIMIT = 10

/** 删除不可再用的 key 行（已禁用 / 已过期 / 宽限期结束）；返回删除数量。 */
export async function purgeInactiveApiKeys(
    ds: DataSource,
    organizationId: string,
    now = Date.now(),
): Promise<number> {
    const repo = ds.getRepository(ApiKey)
    const rows = await repo.find({ where: { referenceId: organizationId } })
    const stale = rows.filter((key) => (
        !key.enabled
        || isApiKeyExpired(key, now)
        || isApiKeyGraceExpired(readApiKeyMetadata(key.metadata), now)
    ))
    if (stale.length === 0) {
        return 0
    }
    await repo.delete(stale.map((key) => key.id))
    return stale.length
}
