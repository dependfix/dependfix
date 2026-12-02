/**
 * 扫描偏好取值域（App 与 Nitro server 共用的单一事实源）。
 *
 * 为什么放在 `shared/`：`use-scan-preferences.ts`（设备级 localStorage）与
 * `/api/scan-preferences`（用户级服务端默认）两侧都要校验同一批枚举；各写一份会出现
 * 「前端能选、服务端拒收」这类漂移。Nuxt 4 的 `shared/` 目录同时被两侧打包，故在此收敛。
 *
 * 口径：取值与 `/api/repos/{id}/scan` / `/api/repos/batch-scan` 契约一致（`report-only` / `fix` /
 * `fix-and-pr`，`critical` / `high` / `medium` / `all`）；展示文案仍走 i18n，不在此处。
 */

/** 扫描模式全集（顺序与选项渲染一致） */
export const SCAN_MODES = ['report-only', 'fix', 'fix-and-pr'] as const

/** 严重级别阈值全集（顺序与选项渲染一致） */
export const SCAN_SEVERITIES = ['critical', 'high', 'medium', 'all'] as const

/** 扫描模式（与 `/api/repos/{id}/scan` 契约一致） */
export type ScanMode = typeof SCAN_MODES[number]

/** 严重级别阈值（与扫描契约一致） */
export type ScanSeverity = typeof SCAN_SEVERITIES[number]

/** 是否为合法扫描模式 */
export const isScanMode = (value: unknown): value is ScanMode =>
    typeof value === 'string' && (SCAN_MODES as readonly string[]).includes(value)

/** 是否为合法严重级别 */
export const isScanSeverity = (value: unknown): value is ScanSeverity =>
    typeof value === 'string' && (SCAN_SEVERITIES as readonly string[]).includes(value)
