import { z } from 'zod'
import { SCAN_MODES, SCAN_SEVERITIES } from '#shared/scan-preference-values'
import { requireAuth } from '#server/utils/guard'
import { createLocalizedError } from '#server/utils/localized-error'
import { isUniqueViolation } from '#server/utils/unique-violation'
import { ensureDatabaseInitialized } from '#server/database'
import { ScanPreference } from '#server/entities/scan-preference'

/**
 * PUT /api/scan-preferences：按字段更新本人扫描偏好（`null` = 清除该维度）。
 *
 * - 语义是**字段级补丁**：省略的维度保持原值（与 HTTP PUT「整体替换」不同，客户端按补丁发送，
 *   避免读取失败 / 多标签页旧快照把未知维度写成 `null`）。JSDoc 显式声明，避免调用方误解。
 * - 字段按枚举校验，未知键拒绝（`.strict()`）——客户端误传 `userId` 之类的越权字段直接 400。
 * - 至少一个字段：空 body 视为无效请求（「什么都没改」应报错而非静默成功）。
 * - 写入恒以会话 userId 为键，不接受请求内指定他人；行不存在时创建。
 * - 并发首写（两台设备同时保存）：唯一索引会拒绝第二条 INSERT，捕获后重读合并再写，避免 500。
 */
const bodySchema = z.object({
    mode: z.enum(SCAN_MODES).nullable().optional(),
    severity: z.enum(SCAN_SEVERITIES).nullable().optional(),
}).strict().refine((value) => value.mode !== undefined || value.severity !== undefined, {
    error: 'at least one field is required',
})

export default defineEventHandler(async (event) => {
    const { user } = await requireAuth(event)
    // body 解析失败（畸形 JSON / 413）统一降级为空对象 → 走下方 400 校验，不抛 500
    const body = await readBody<Record<string, unknown>>(event).catch(() => ({}))
    const parsed = bodySchema.safeParse(body)
    if (!parsed.success) {
        throw createLocalizedError(event, {
            statusCode: 400,
            code: 'SCAN_PREFERENCE_VALIDATION_FAILED',
            data: { issues: parsed.error.issues },
        })
    }

    const ds = await ensureDatabaseInitialized()
    const repo = ds.getRepository(ScanPreference)
    const applyPatch = (row: ScanPreference): ScanPreference => {
        if (parsed.data.mode !== undefined) {
            row.mode = parsed.data.mode
        }
        if (parsed.data.severity !== undefined) {
            row.severity = parsed.data.severity
        }
        return row
    }

    const existing = await repo.findOne({ where: { userId: user.id } })
    let row = applyPatch(existing ?? repo.create({ userId: user.id, mode: null, severity: null }))
    try {
        row = await repo.save(row)
    } catch (error) {
        if (!isUniqueViolation(error)) {
            throw error
        }
        // 并发首写：另一请求已建行 → 重读合并（只覆盖本次补丁涉及的维度）后重试一次。
        // 边界：三方并发时第二次 save 仍可能冲突，此时直接上抛 500（重试只做一次，避免活锁）
        const current = await repo.findOne({ where: { userId: user.id } })
        if (!current) {
            throw error
        }
        row = await repo.save(applyPatch(current))
    }

    return {
        mode: row.mode ?? null,
        severity: row.severity ?? null,
    }
})
