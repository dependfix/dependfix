// api-key-expiry.ts — API key 到期前提醒（同 key 去重，记录 metadata.expiresSoonNotifiedAt）。
//
// 触发面：`GET /api/v1/keys`（会话管理员列表）。命中「7 天内到期且未提醒过」的 key 时：
// 1. 逐 key 把 `expiresSoonNotifiedAt` 写回 metadata（CAS claim，避免并发列表重复发送）
// 2. 同一收件人一次列表只发一封汇总提醒（SMTP 未配置 → mailer noop 降级，不视为失败）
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
import { escapeHtml } from '#server/services/notification/templates'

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

/** 邮件头字段消毒（名称不得注入 CR/LF 形成额外头部）。 */
const sanitizeHeaderText = (value: string): string => value.replace(/[\r\n]+/g, ' ').trim()

interface ExpiringKey {
    key: Pick<ApiKey, 'name' | 'start' | 'expiresAt'>
}

/** 汇总提醒邮件：同一管理员一次列表只发一封，逐条列出名称与到期时间。 */
const buildBatchMail = (
    keys: readonly ExpiringKey[],
    locale: ExpiryMailLocale,
): { subject: string, text: string, html: string } => {
    const entries = keys.map(({ key }) => ({
        name: sanitizeHeaderText(key.name || key.start || 'API key'),
        expiresAt: key.expiresAt?.toISOString() ?? '',
    }))
    if (locale === 'en-US') {
        const subject = `[dependfix] ${entries.length} API key(s) expire within ${EXPIRING_SOON_DAYS} days`
        const text = [
            `The following API key(s) expire within ${EXPIRING_SOON_DAYS} days. Rotate them from the API keys page to avoid interruption.`,
            ...entries.map((entry) => `- ${entry.name}: ${entry.expiresAt}`),
        ].join('\n')
        const html = [
            `<p>The following API key(s) expire within ${EXPIRING_SOON_DAYS} days. Rotate them from the API keys page to avoid interruption.</p>`,
            '<ul>',
            ...entries.map((entry) => `<li>API key <strong>${escapeHtml(entry.name)}</strong> expires at <code>${escapeHtml(entry.expiresAt)}</code>.</li>`),
            '</ul>',
        ].join('')
        return { subject, text, html }
    }
    const subject = `[dependfix] ${entries.length} 个 API 密钥将在 ${EXPIRING_SOON_DAYS} 天内到期`
    const text = [
        `以下 API 密钥将在 ${EXPIRING_SOON_DAYS} 天内到期。请到 API 密钥页轮换，避免服务中断。`,
        ...entries.map((entry) => `- ${entry.name}：${entry.expiresAt}`),
    ].join('\n')
    const html = [
        `<p>以下 API 密钥将在 ${EXPIRING_SOON_DAYS} 天内到期。请到 API 密钥页轮换，避免服务中断。</p>`,
        '<ul>',
        ...entries.map((entry) => `<li>API 密钥 <strong>${escapeHtml(entry.name)}</strong> 将于 <code>${escapeHtml(entry.expiresAt)}</code> 到期。</li>`),
        '</ul>',
    ].join('')
    return { subject, text, html }
}

/**
 * 对列表中的 key 汇总检查并发**一封**到期提醒（每个 key 仍单独 CAS claim）。
 *
 * @returns 实际完成 claim 且随邮件投递成功的 key 数量；noop / 失败时回滚本批全部 claim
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
    const repo = ds.getRepository(ApiKey)
    const claimed: { key: ApiKey, snapshot: string | null, claimedMetadata: string }[] = []
    let candidates = 0

    for (const key of keys) {
        if (!key.enabled || !isApiKeyExpiringSoon(key, now)) {
            continue
        }
        // 已被轮换的旧 key 不再提示（提示目标是「请轮换」，旧 key 已在宽限期）
        const metadata = readApiKeyMetadata(key.metadata)
        if (metadata.expiresSoonNotifiedAt || metadata.graceEndsAt) {
            continue
        }
        candidates += 1
        // CAS claim：以读取到的 metadata 原文为比较条件，避免与轮换的整块回写互相覆盖
        const claimedMetadata = serializeApiKeyMetadata({ ...metadata, expiresSoonNotifiedAt: new Date(now).toISOString() })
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
            // 并发列表已 claim，或轮换改写了 metadata：放弃本 key
            continue
        }
        claimed.push({ key, snapshot, claimedMetadata })
    }

    if (candidates > claimed.length) {
        // 无名称的聚合日志：并发列表 / 轮换会先 claim，少列 key 时可审计
        logger.info(`[api-key][expiry] claimed ${claimed.length}/${candidates} expiring key(s); the rest were already claimed or changed concurrently`)
    }
    if (claimed.length === 0) {
        return 0
    }

    const rollbackAll = async (): Promise<void> => {
        for (const entry of claimed) {
            await restoreClaim(repo, entry.key.id, entry.snapshot, entry.claimedMetadata)
        }
    }

    try {
        const mail = buildBatchMail(claimed.map((entry) => ({ key: entry.key })), locale)
        const result = await sendMail({ to: uniqueRecipients.join(', '), ...mail })
        if (!result.delivered) {
            // SMTP 未配置（noop）：回滚本批 claim，配置好后仍能收到一次提醒
            await rollbackAll()
            return 0
        }
        return claimed.length
    } catch (error) {
        // 发送失败回滚本批 claim，允许下次列表重试（失败不重复刷屏由列表节拍承担）
        await rollbackAll()
        logger.warn(`[api-key][expiry] failed to send batch notification (${claimed.length} key(s))`, { error })
        return 0
    }
}
