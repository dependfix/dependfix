import { isScanMode, isScanSeverity } from '#shared/scan-preference-values'
import { requireAuth } from '#server/utils/guard'
import { ensureDatabaseInitialized } from '#server/database'
import { ScanPreference } from '#server/entities/scan-preference'

/**
 * GET /api/scan-preferences：读取本人扫描偏好（跨设备默认）。
 *
 * 响应 `{ mode, severity }`，`null` = 该维度未设置（前端回退到本设备显式默认 / 上次选择 / 系统兜底）。
 * 读取侧同样按枚举过滤：直连 SQL / 手工改库写入的非法值按「未设置」返回，与写入侧校验对称。
 * 未登录由 `requireAuth` 抛 401；不存在他人数据读取通道（userId 恒取会话，不接受请求参数）。
 */
export default defineEventHandler(async (event) => {
    const { user } = await requireAuth(event)
    const ds = await ensureDatabaseInitialized()
    const row = await ds.getRepository(ScanPreference).findOne({ where: { userId: user.id } })
    return {
        mode: isScanMode(row?.mode) ? row.mode : null,
        severity: isScanSeverity(row?.severity) ? row.severity : null,
    }
})
