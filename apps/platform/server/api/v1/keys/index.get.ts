import { ensureDatabaseInitialized } from '#server/database'
import { requireRole } from '#server/utils/guard'
import { resolveOrganizationId } from '#server/utils/organization'
import { ApiKey } from '#server/entities/api-key'
import { isApiKeyExpiringSoon, isApiKeyGraceExpired, readApiKeyMetadata } from '#server/utils/api-key'
import { notifyExpiringApiKeys } from '#server/services/api-key-expiry'
import { logger } from '#server/utils/logger'

/**
 * GET /api/v1/keys：当前组织的 API key 列表（会话 + admin / org_admin）。
 *
 * 只返回前缀与元数据，不返回明文或哈希；明文仅在创建响应出现一次。
 * 命中「7 天内到期且未提醒过」的 key 时异步发送一次提醒（不阻塞列表响应）。
 */
export default defineEventHandler(async (event) => {
    const { user } = await requireRole(event, ['admin', 'org_admin'])
    const ds = await ensureDatabaseInitialized()
    const organizationId = await resolveOrganizationId(ds)
    const rows = await ds.getRepository(ApiKey).find({
        where: { referenceId: organizationId },
        order: { createdAt: 'DESC', id: 'DESC' },
    })
    void notifyExpiringApiKeys(ds, rows, [user.email]).catch((error: unknown) => {
        logger.warn('[api-key][expiry] notification task failed', { error })
    })

    return {
        items: rows.map((key) => {
            const metadata = readApiKeyMetadata(key.metadata)
            const graceExpired = isApiKeyGraceExpired(metadata)
            return {
                id: key.id,
                name: key.name,
                prefix: key.prefix,
                start: key.start,
                // 宽限期结束的旧 key 按失效呈现（守卫侧同样 401），不必等待下一次使用才落库
                enabled: key.enabled && !graceExpired,
                scopes: metadata.scopes,
                createdAt: key.createdAt,
                expiresAt: key.expiresAt,
                expiresSoon: isApiKeyExpiringSoon(key) && !metadata.graceEndsAt,
                lastRequest: key.lastRequest,
                ...(metadata.graceEndsAt ? { graceEndsAt: metadata.graceEndsAt, graceExpired } : {}),
                ...(metadata.rotatedFrom ? { rotatedFrom: metadata.rotatedFrom } : {}),
            }
        }),
        total: rows.length,
    }
})
