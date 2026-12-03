// api-key-expiry.ts — API key 到期前提醒（同 key 去重，记录 metadata.expiresSoonNotifiedAt）。
//
// 触发面：`GET /api/v1/keys`（会话管理员列表）。命中「7 天内到期且未提醒过」的 key 时：
// 1. 先把 `expiresSoonNotifiedAt` 写回 metadata（claim，避免并发列表重复发送）
// 2. 再通过 mailer 发送一次提醒（SMTP 未配置 → mailer noop 降级，不视为失败）
//
// 失败语义：claim 失败 / 邮件失败只写日志，不影响列表响应（提醒是辅助信号，不是鉴权边界）；
// SMTP 未配置（noop）或发送失败时以 CAS 回滚 claim，配置 / 恢复后仍可提醒一次。
import type { DataSource } from 'typeorm'
import { sendMail } from './mailer'
import { ApiKey } from '#server/entities/api-key'
import {
    API_KEY_EXPIRING_SOON_DAYS,
    isApiKeyExpiringSoon,
    readApiKeyMetadata,
    serializeApiKeyMetadata,
} from '#server/utils/api-key'
import { logger } from '#server/utils/logger'

/** 提醒窗口（天），与 `API_KEY_EXPIRING_SOON_DAYS` 同源。 */
export const EXPIRING_SOON_DAYS = API_KEY_EXPIRING_SOON_DAYS

type ExpiryMailLocale = 'zh-CN' | 'en-US'

const resolveLocale = (): ExpiryMailLocale => (
    (process.env.DEPENDFIX_LOCALE ?? '').toLowerCase().startsWith('en') ? 'en-US' : 'zh-CN'
)

/** 回滚 claim：仅当 metadata 仍是本次写入的值时才还原，避免覆盖期间发生的轮换写入。 */
const restoreClaim = async (
    repo: ReturnType<DataSource['getRepository']>,
    id: string,
    snapshot: string | null,
    claimedMetadata: string,
): Promise<void> => {
    try {
        const query = repo.createQueryBuilder()
            .update(ApiKey)
            .set({ metadata: snapshot })
            .where('id = :id', { id })
            .andWhere('metadata = :claimedMetadata', { claimedMetadata })
        await query.execute()
    } catch (error) {
        logger.warn(`[api-key][expiry] failed to roll back claim for ${id}`, { error })
    }
}

const buildMail = (
    key: Pick<ApiKey, 'name' | 'start' | 'expiresAt'>,
    locale: ExpiryMailLocale,
): { subject: string, text: string, html: string } => {
    const name = key.name || key.start || 'API key'
    const expiresAt = key.expiresAt?.toISOString() ?? ''
    if (locale === 'en-US') {
        const subject = `[dependfix] API key "${name}" expires within ${EXPIRING_SOON_DAYS} days`
        const text = `API key "${name}" expires at ${expiresAt}. Rotate it from the API keys page to avoid interruption.`
        return { subject, text, html: `<p>API key <strong>${name}</strong> expires at <code>${expiresAt}</code>.</p><p>Rotate it from the API keys page to avoid interruption.</p>` }
    }
    const subject = `[dependfix] API 密钥「${name}」将在 ${EXPIRING_SOON_DAYS} 天内到期`
    const text = `API 密钥「${name}」将于 ${expiresAt} 到期。请到 API 密钥页轮换，避免服务中断。`
    return { subject, text, html: `<p>API 密钥 <strong>${name}</strong> 将于 <code>${expiresAt}</code> 到期。</p><p>请到 API 密钥页轮换，避免服务中断。</p>` }
}

/**
 * 对列表中的 key 逐条检查并发送到期提醒（仅触发一次 / key）。
 *
 * @returns 实际投递成功（`delivered=true`）的提醒数量；noop / 失败不计入且回滚 claim
 */
export async function notifyExpiringApiKeys(
    ds: DataSource,
    keys: readonly ApiKey[],
    recipients: readonly string[],
    now = Date.now(),
): Promise<number> {
    const uniqueRecipients = [...new Set(recipients.filter((email) => email.trim().length > 0))]
    if (uniqueRecipients.length === 0) {
        return 0
    }
    const locale = resolveLocale()
    let sent = 0
    for (const key of keys) {
        if (!key.enabled || !isApiKeyExpiringSoon(key, now)) {
            continue
        }
        // 已被轮换的旧 key 不再提示（提示目标是「请轮换」，旧 key 已在宽限期）
        const metadata = readApiKeyMetadata(key.metadata)
        if (metadata.expiresSoonNotifiedAt || metadata.graceEndsAt) {
            continue
        }
        // CAS claim：以读取到的 metadata 原文为比较条件，避免与轮换的整块回写互相覆盖
        const repo = ds.getRepository(ApiKey)
        const claimed = { ...metadata, expiresSoonNotifiedAt: new Date(now).toISOString() }
        const claimedMetadata = serializeApiKeyMetadata(claimed)
        const snapshot = key.metadata
        const query = repo.createQueryBuilder()
            .update(ApiKey)
            .set({ metadata: claimedMetadata })
            .where('id = :id', { id: key.id })
        if (snapshot === null) {
            query.andWhere('metadata IS NULL')
        } else {
            query.andWhere('metadata = :snapshot', { snapshot })
        }
        let affected = 0
        try {
            const result = await query.execute()
            affected = result.affected ?? 0
        } catch (error) {
            logger.warn(`[api-key][expiry] failed to claim notification for ${key.id}`, { error })
            continue
        }
        if (affected === 0) {
            // 并发列表已 claim，或轮换改写了 metadata：放弃本次发送
            continue
        }
        try {
            const mail = buildMail(key, locale)
            const result = await sendMail({ to: uniqueRecipients.join(', '), ...mail })
            if (!result.delivered) {
                // SMTP 未配置（noop）：回滚 claim，配置好后仍能收到一次提醒
                await restoreClaim(repo, key.id, snapshot, claimedMetadata)
                continue
            }
            sent += 1
        } catch (error) {
            // 发送失败回滚 claim，允许下次列表重试（失败不重复刷屏由列表节拍承担）
            await restoreClaim(repo, key.id, snapshot, claimedMetadata)
            logger.warn(`[api-key][expiry] failed to send notification for ${key.id}`, { error })
        }
    }
    return sent
}
