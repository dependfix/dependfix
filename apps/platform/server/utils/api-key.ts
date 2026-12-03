import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import type { ApiKey } from '#server/entities/api-key'

/**
 * API key 自建存储工具（设计稿 §5.1 回退路径）。
 *
 * 选择理由：`@better-auth/api-key` 的 organization 归属模式强制依赖 better-auth organization
 * 插件，与平台自有 Organization 实体冲突；按设计预置回退改为「实体 + SHA-256 + 常量时间比较」。
 *
 * - 明文格式：`dfk_` + 48 位 base64url（高熵，仅创建响应返回一次）
 * - 存储：SHA-256 十六进制摘要（不可逆）；校验用 `timingSafeEqual`
 * - scope 存 `metadata.scopes`（`read` 全量只读 / `logs` 仅日志）
 */

export const API_KEY_PREFIX = 'dfk_'
/** 全部只读（含日志）；既有 key 的 scope，保持向后兼容 */
export const API_KEY_SCOPE_READ = 'read'
/** 仅运行日志 / digest（最小权限，不含仓库 / 告警列表） */
export const API_KEY_SCOPE_LOGS = 'logs'
export const API_KEY_SCOPES = [API_KEY_SCOPE_READ, API_KEY_SCOPE_LOGS] as const
export type ApiKeyScope = typeof API_KEY_SCOPES[number]
/** 创建时可选有效期（天）；`null` = 永不过期 */
export const API_KEY_EXPIRES_IN_DAYS = [30, 90, 180, 365] as const

export const generateApiKey = (): string => `${API_KEY_PREFIX}${randomBytes(36).toString('base64url')}`

export const hashApiKey = (key: string): string => createHash('sha256').update(key).digest('hex')

/** 常量时间比较（长度不同直接 false，不泄露前缀匹配长度） */
export const verifyApiKeyHash = (key: string, storedHash: string): boolean => {
    const actual = Buffer.from(hashApiKey(key), 'utf8')
    const expected = Buffer.from(storedHash, 'utf8')
    return actual.length === expected.length && timingSafeEqual(actual, expected)
}

export const readApiKeyScopes = (metadata: string | null | undefined): string[] => readApiKeyMetadata(metadata).scopes

/** API key metadata（`metadata` 列的 JSON；未知 / 非法字段按缺省处理）。 */
export interface ApiKeyMetadata {
    scopes: string[]
    /** 到期前提醒已发送时间（同 key 去重） */
    expiresSoonNotifiedAt?: string
    /** 轮换来源（旧 key id） */
    rotatedFrom?: string
    /** 轮换时间 */
    rotatedAt?: string
    /** 轮换后旧 key 的宽限截止时间；超过即视为失效 */
    graceEndsAt?: string
    /** 本 key 轮换生成的新 key id */
    rotatedTo?: string
}

export const readApiKeyMetadata = (metadata: string | null | undefined): ApiKeyMetadata => {
    if (!metadata) {
        return { scopes: [] }
    }
    try {
        const parsed = JSON.parse(metadata) as Record<string, unknown>
        const scopes = Array.isArray(parsed.scopes)
            ? parsed.scopes.filter((scope): scope is string => typeof scope === 'string')
            : []
        const stringField = (key: string): string | undefined => (
            typeof parsed[key] === 'string' ? parsed[key] as string : undefined
        )
        return {
            scopes,
            ...(stringField('expiresSoonNotifiedAt') ? { expiresSoonNotifiedAt: stringField('expiresSoonNotifiedAt') } : {}),
            ...(stringField('rotatedFrom') ? { rotatedFrom: stringField('rotatedFrom') } : {}),
            ...(stringField('rotatedAt') ? { rotatedAt: stringField('rotatedAt') } : {}),
            ...(stringField('graceEndsAt') ? { graceEndsAt: stringField('graceEndsAt') } : {}),
            ...(stringField('rotatedTo') ? { rotatedTo: stringField('rotatedTo') } : {}),
        }
    } catch {
        return { scopes: [] }
    }
}

/** 序列化 metadata（保持字段顺序稳定，便于测试与人工排查）。 */
export const serializeApiKeyMetadata = (metadata: ApiKeyMetadata): string => JSON.stringify(metadata)

export const isApiKeyExpired = (key: Pick<ApiKey, 'expiresAt'>, now = Date.now()): boolean => (
    key.expiresAt !== null && key.expiresAt.getTime() <= now
)

/** 到期提醒窗口（天）：到期前 7 天内提示一次（同 key 去重）。 */
export const API_KEY_EXPIRING_SOON_DAYS = 7
/** 轮换宽限期默认值（天）与上限（可配，超上限按上限）。 */
export const API_KEY_DEFAULT_GRACE_DAYS = 7
export const API_KEY_MAX_GRACE_DAYS = 30

/** 解析 metadata 中的宽限截止时间；非法 / 缺失返回 undefined。 */
export const readGraceEndsAt = (metadata: ApiKeyMetadata): Date | undefined => {
    if (!metadata.graceEndsAt) {
        return undefined
    }
    const parsed = new Date(metadata.graceEndsAt)
    return Number.isNaN(parsed.getTime()) ? undefined : parsed
}

/** 旧 key 的轮换宽限期是否已结束（结束时按失效处理）。 */
export const isApiKeyGraceExpired = (metadata: ApiKeyMetadata, now = Date.now()): boolean => {
    const endsAt = readGraceEndsAt(metadata)
    return endsAt !== undefined && endsAt.getTime() <= now
}

/** key 是否处于「即将到期」窗口（未过期且距到期 ≤ 7 天）。 */
export const isApiKeyExpiringSoon = (
    key: Pick<ApiKey, 'expiresAt'>,
    now = Date.now(),
    windowDays = API_KEY_EXPIRING_SOON_DAYS,
): boolean => (
    key.expiresAt !== null
    && key.expiresAt.getTime() > now
    && key.expiresAt.getTime() - now <= windowDays * 24 * 60 * 60 * 1000
)
