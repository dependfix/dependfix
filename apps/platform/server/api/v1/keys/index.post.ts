import { z } from 'zod'
import { ensureDatabaseInitialized } from '#server/database'
import { requireRole } from '#server/utils/guard'
import { resolveOrganizationId } from '#server/utils/organization'
import { createLocalizedError } from '#server/utils/localized-error'
import { ApiKey } from '#server/entities/api-key'
import { API_KEY_EXPIRES_IN_DAYS, API_KEY_PREFIX, API_KEY_SCOPES, API_KEY_SCOPE_READ, generateApiKey, hashApiKey, serializeApiKeyMetadata } from '#server/utils/api-key'
import { recordApiAccess } from '#server/utils/api-key-guard'
import { recordApiKeyAudit } from '#server/services/api-key-audit'
import { consumeApiKeyCreateLimit, resetApiKeyCreateLimit } from '#server/utils/api-key-create-limit'
import { API_KEY_LIMIT, purgeInactiveApiKeys } from '#server/utils/api-key-store'

export { resetApiKeyCreateLimit }

/**
 * POST /api/v1/keys：创建当前组织的只读 API key（会话 + admin / org_admin）。
 *
 * - 每组织最多 10 把，超出 409
 * - 有效期由客户端选择（30 / 90 / 180 / 365 天或永不过期；缺省 90 天，null = 永不过期）
 * - 权限范围单选：`read`（全部只读，含日志）/ `logs`（仅日志）；缺省 `read`
 * - 返回一次性明文 `key`；后续列表只出前缀
 * - 创建接口自身限流：10 次 / 5 分钟（按组织）
 */
const bodySchema = z.object({
    name: z.string().trim().min(1).max(32),
    scope: z.enum(API_KEY_SCOPES).optional(),
    expiresInDays: z.union([
        z.literal(API_KEY_EXPIRES_IN_DAYS[0]),
        z.literal(API_KEY_EXPIRES_IN_DAYS[1]),
        z.literal(API_KEY_EXPIRES_IN_DAYS[2]),
        z.literal(API_KEY_EXPIRES_IN_DAYS[3]),
        z.null(),
    ]).optional(),
})

const DEFAULT_TTL_DAYS = 90
const DAY_MS = 24 * 60 * 60 * 1000

export default defineEventHandler(async (event) => {
    await requireRole(event, ['admin', 'org_admin'])
    const ds = await ensureDatabaseInitialized()
    const organizationId = await resolveOrganizationId(ds)
    const repo = ds.getRepository(ApiKey)

    const now = Date.now()
    const limit = consumeApiKeyCreateLimit(organizationId, now)
    if (!limit.allowed) {
        setHeader(event, 'Retry-After', limit.retryAfter)
        await recordApiAccess(event, { keyId: null, organizationId, statusCode: 429 })
        throw createLocalizedError(event, { statusCode: 429, code: 'RATE_LIMITED' })
    }

    const parsed = bodySchema.safeParse(await readBody(event))
    if (!parsed.success) {
        throw createLocalizedError(event, {
            statusCode: 400,
            code: 'API_V1_VALIDATION_FAILED',
            data: { issues: parsed.error.issues },
        })
    }

    // 先清理已禁用 / 已过期 / 宽限结束的行，避免容量被历史 key 永久占用
    await purgeInactiveApiKeys(ds, organizationId, now)
    if (await repo.count({ where: { referenceId: organizationId } }) >= API_KEY_LIMIT) {
        throw createLocalizedError(event, { statusCode: 409, code: 'API_KEY_LIMIT_REACHED' })
    }

    const scope = parsed.data.scope ?? API_KEY_SCOPE_READ
    const ttlDays = parsed.data.expiresInDays === undefined ? DEFAULT_TTL_DAYS : parsed.data.expiresInDays
    const plaintext = generateApiKey()
    const saved = await repo.save(repo.create({
        name: parsed.data.name,
        start: plaintext.slice(0, 8),
        referenceId: organizationId,
        prefix: API_KEY_PREFIX,
        key: hashApiKey(plaintext),
        enabled: true,
        requestCount: 0,
        expiresAt: ttlDays === null ? null : new Date(now + ttlDays * DAY_MS),
        metadata: serializeApiKeyMetadata({ scopes: [scope] }),
    }))

    await recordApiKeyAudit(ds, {
        action: 'created',
        keyId: saved.id,
        keyName: saved.name ?? '',
        keyPrefix: saved.start ?? '',
        scopes: [scope],
        expiresAt: saved.expiresAt ? saved.expiresAt.toISOString() : null,
    })
    await recordApiAccess(event, { keyId: saved.id, organizationId, statusCode: 200 })

    return {
        id: saved.id,
        name: saved.name,
        prefix: saved.prefix,
        start: saved.start,
        createdAt: saved.createdAt,
        expiresAt: saved.expiresAt,
        scopes: [scope],
        key: plaintext,
    }
})
