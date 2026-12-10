import { z } from 'zod'
import { ensureDatabaseInitialized } from '#server/database'
import { requireRole } from '#server/utils/guard'
import { resolveOrganizationId } from '#server/utils/organization'
import { createLocalizedError } from '#server/utils/localized-error'
import { ApiKey } from '#server/entities/api-key'
import {
    API_KEY_DEFAULT_GRACE_DAYS,
    API_KEY_EXPIRES_IN_DAYS,
    API_KEY_MAX_GRACE_DAYS,
    API_KEY_PREFIX,
    API_KEY_SCOPE_READ,
    generateApiKey,
    hashApiKey,
    isApiKeyExpired,
    isApiKeyGraceExpired,
    readApiKeyMetadata,
    serializeApiKeyMetadata,
} from '#server/utils/api-key'
import { recordApiAccess } from '#server/utils/api-key-guard'
import { recordApiKeyAudit } from '#server/services/api-key-audit'
import { consumeApiKeyCreateLimit } from '#server/utils/api-key-create-limit'
import { API_KEY_LIMIT, purgeInactiveApiKeys } from '#server/utils/api-key-store'

/**
 * POST /api/v1/keys/{id}/rotate：轮换 API key（会话 + admin / org_admin）。
 *
 * - 生成新 key（同 scope、默认同剩余有效期的合理下限），明文只在本次响应返回一次
 * - 旧 key 保留宽限期（默认 7 天，可配 0-30 天）；宽限期结束由守卫按 401 失效并尽力落 `enabled=false`
 * - 轮换写 `api_key_rotated` 审计（不含明文 / 哈希）
 * - 不改变既有 key 的 scope / 有效期语义：旧 key 的 scope 与自身 `expiresAt` 原样保留
 */
const bodySchema = z.object({
    // 轮换时允许显式指定 1-365 天（管理员主动选择）；创建接口仍只开放 30/90/180/365
    expiresInDays: z.number().int().min(1).max(365).nullable().optional(),
    gracePeriodDays: z.number().int().min(0).max(API_KEY_MAX_GRACE_DAYS).optional(),
}).optional()

const DAY_MS = 24 * 60 * 60 * 1000

const resolveGraceDays = (requested: number | undefined): number => {
    if (requested !== undefined) {
        return requested
    }
    const env = Number.parseInt(process.env.API_KEY_ROTATION_GRACE_DAYS ?? '', 10)
    if (!Number.isFinite(env) || env < 0) {
        return API_KEY_DEFAULT_GRACE_DAYS
    }
    return Math.min(env, API_KEY_MAX_GRACE_DAYS)
}

/** 新 key 的默认有效期：沿用旧 key 的剩余期限（下限 30 天），旧 key 永不过期则新 key 也永不过期。 */
const resolveRotationTtlDays = (oldExpiresAt: Date | null, now: number): number | null => {
    if (oldExpiresAt === null) {
        return null
    }
    const remainingDays = Math.ceil((oldExpiresAt.getTime() - now) / DAY_MS)
    return Math.min(Math.max(remainingDays, API_KEY_EXPIRES_IN_DAYS[0]), API_KEY_EXPIRES_IN_DAYS[3])
}

export default defineEventHandler(async (event) => {
    await requireRole(event, ['admin', 'org_admin'])
    const id = getRouterParam(event, 'id') as string
    if (!id) {
        throw createLocalizedError(event, { statusCode: 400, code: 'API_V1_VALIDATION_FAILED' })
    }
    const parsed = bodySchema.safeParse(await readBody(event).catch(() => undefined))
    if (!parsed.success) {
        throw createLocalizedError(event, {
            statusCode: 400,
            code: 'API_V1_VALIDATION_FAILED',
            data: { issues: parsed.error.issues },
        })
    }

    const ds = await ensureDatabaseInitialized()
    const organizationId = await resolveOrganizationId(ds)
    const repo = ds.getRepository(ApiKey)
    const oldKey = await repo.findOne({ where: { id, referenceId: organizationId } })
    if (!oldKey) {
        throw createLocalizedError(event, { statusCode: 404, code: 'API_KEY_NOT_FOUND' })
    }

    const now = Date.now()
    const oldMetadata = readApiKeyMetadata(oldKey.metadata)
    /* 失效（禁用 / 已过期 / 轮换宽限结束）的 key 已无法认证，轮换只会产出一把无法解释来源的新 key：
       直接拒绝，并让前端 / API 消费方走「创建新密钥」路径。此判断前置于配额消费与清理，
       避免一次无效轮换消耗创建配额；也不写成功审计（失效事实由守卫与吊销路径负责）。 */
    if (!oldKey.enabled || isApiKeyExpired(oldKey, now) || isApiKeyGraceExpired(oldMetadata, now)) {
        throw createLocalizedError(event, { statusCode: 409, code: 'API_KEY_INACTIVE' })
    }
    const limit = consumeApiKeyCreateLimit(organizationId, now)
    if (!limit.allowed) {
        setHeader(event, 'Retry-After', limit.retryAfter)
        await recordApiAccess(event, { keyId: null, organizationId, statusCode: 429 })
        throw createLocalizedError(event, { statusCode: 429, code: 'RATE_LIMITED' })
    }
    // 先清理已不可用的行（含宽限结束的旧 key），再按上限计数；轮换本身不绕过容量约束
    await purgeInactiveApiKeys(ds, organizationId, now)
    if (await repo.count({ where: { referenceId: organizationId } }) >= API_KEY_LIMIT) {
        throw createLocalizedError(event, { statusCode: 409, code: 'API_KEY_LIMIT_REACHED' })
    }

    const scopes = oldMetadata.scopes.length > 0 ? oldMetadata.scopes : [API_KEY_SCOPE_READ]
    const ttlDays = parsed.data?.expiresInDays === undefined
        ? resolveRotationTtlDays(oldKey.expiresAt, now)
        : parsed.data.expiresInDays
    const graceDays = resolveGraceDays(parsed.data?.gracePeriodDays)
    const graceEndsAt = new Date(now + graceDays * DAY_MS)

    const plaintext = generateApiKey()
    const saved = await repo.save(repo.create({
        name: oldKey.name,
        start: plaintext.slice(0, 8),
        referenceId: organizationId,
        prefix: API_KEY_PREFIX,
        key: hashApiKey(plaintext),
        enabled: true,
        requestCount: 0,
        expiresAt: ttlDays === null ? null : new Date(now + ttlDays * DAY_MS),
        metadata: serializeApiKeyMetadata({ scopes, rotatedFrom: oldKey.id }),
    }))

    await repo.update({ id: oldKey.id }, {
        metadata: serializeApiKeyMetadata({
            ...oldMetadata,
            rotatedAt: new Date(now).toISOString(),
            rotatedTo: saved.id,
            graceEndsAt: graceEndsAt.toISOString(),
        }),
    })

    await recordApiKeyAudit(ds, {
        action: 'rotated',
        keyId: oldKey.id,
        keyName: oldKey.name ?? '',
        keyPrefix: oldKey.start ?? '',
        scopes,
        newKeyId: saved.id,
        graceEndsAt: graceEndsAt.toISOString(),
    })
    await recordApiAccess(event, { keyId: saved.id, organizationId, statusCode: 200 })

    return {
        id: saved.id,
        name: saved.name,
        prefix: saved.prefix,
        start: saved.start,
        createdAt: saved.createdAt,
        expiresAt: saved.expiresAt,
        scopes,
        key: plaintext,
        rotatedFrom: oldKey.id,
        graceEndsAt: graceEndsAt.toISOString(),
    }
})
