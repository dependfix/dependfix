import { ref, type Ref } from 'vue'
import {
    isScanMode,
    isScanSeverity,
    SCAN_MODES,
    SCAN_SEVERITIES,
    type ScanMode,
    type ScanSeverity,
} from '#shared/scan-preference-values'

/**
 * 扫描偏好：设备级 localStorage（显式默认 / 上次选择）+ 用户级服务端默认（跨设备）+ 一键重置。
 *
 * 解析优先级（`resolveScanDefaults`）：**本设备显式默认 > 账号跨设备默认 > 上次选择 > 硬编码兜底**。
 * - 本设备显式默认：设置页「本设备覆盖」写入（`defaultMode` / `defaultSeverity`）
 * - 账号跨设备默认：设置页「跨设备默认」经 `/api/scan-preferences` 写入（每用户一行）
 * - 上次选择：单仓库 / 批量扫描提交时自动记录（`lastMode` / `lastSeverity`）
 * - 硬编码兜底：`report-only` / `high`（迁移前的固定默认，保证无偏好时行为不变）
 *
 * 边界：
 * - 服务端默认只读一次（页面挂载时）且失败 fail-open（`{}`）→ 不阻塞扫描（退回设备级 / 兜底）
 * - **不影响计划（schedule）默认**——计划表单有自己的默认值，不读取本偏好
 * - **SSR 安全**：模块不在渲染期读存储；`preferences` 初始为空对象，由 `refresh()`（客户端挂载后 /
 *   打开弹窗时）填充，避免首帧与客户端值不一致导致 hydration 错配；服务端默认同样只在客户端加载
 * - 存储不可用（SSR / 无 `localStorage`）或访问抛错（安全策略 / 配额）→ 读取回退硬编码兜底、
 *   写入静默降级为「不持久化」，均不打断调用方主流程
 */

export { isScanMode, isScanSeverity, SCAN_MODES, SCAN_SEVERITIES }
export type { ScanMode, ScanSeverity }

/** 无任何偏好时的硬编码兜底（与迁移前 repos.vue 固定默认一致） */
export const DEFAULT_SCAN_MODE: ScanMode = 'report-only'
export const DEFAULT_SCAN_SEVERITY: ScanSeverity = 'high'

/** localStorage 键（设备级偏好，不落服务端） */
export const SCAN_PREFERENCES_STORAGE_KEY = 'dependfix-scan-preferences'

/** 设备级扫描偏好（字段缺省 = 该维度未配置） */
export interface ScanPreferences {
    /** 设置页显式配置的默认扫描模式 */
    defaultMode?: ScanMode
    /** 设置页显式配置的默认严重级别 */
    defaultSeverity?: ScanSeverity
    /** 上次提交扫描时的模式（自动记录） */
    lastMode?: ScanMode
    /** 上次提交扫描时的严重级别（自动记录） */
    lastSeverity?: ScanSeverity
}

/** 用户级跨设备默认（服务端 `/api/scan-preferences`；字段缺省 = 未设置） */
export interface ScanServerDefaults {
    mode?: ScanMode
    severity?: ScanSeverity
}

/** 偏好来源（供 UI 提示当前生效口径） */
export type ScanPreferenceSource = 'default' | 'server' | 'last' | 'fallback'

/** 解析结果：实际生效值 + 来源（来源供设置页提示「当前生效」口径） */
export interface ResolvedScanDefaults {
    mode: ScanMode
    severity: ScanSeverity
    modeSource: ScanPreferenceSource
    severitySource: ScanPreferenceSource
}

/** 存储抽象（便于单测注入；浏览器侧默认取 localStorage） */
export interface ScanPreferenceStorage {
    getItem(key: string): string | null
    setItem(key: string, value: string): void
    removeItem(key: string): void
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value)

/** 逐字段规范化：非法值丢弃（脏数据不整段失败，也不污染回退链） */
export const normalizeScanPreferences = (prefs: ScanPreferences | null | undefined): ScanPreferences => {
    const normalized: ScanPreferences = {}
    if (isScanMode(prefs?.defaultMode)) {
        normalized.defaultMode = prefs.defaultMode
    }
    if (isScanSeverity(prefs?.defaultSeverity)) {
        normalized.defaultSeverity = prefs.defaultSeverity
    }
    if (isScanMode(prefs?.lastMode)) {
        normalized.lastMode = prefs.lastMode
    }
    if (isScanSeverity(prefs?.lastSeverity)) {
        normalized.lastSeverity = prefs.lastSeverity
    }
    return normalized
}

/** 解析持久化字符串（非法 JSON / 非对象 → 空偏好） */
export const parseScanPreferences = (raw: string | null | undefined): ScanPreferences => {
    if (!raw) {
        return {}
    }
    try {
        const parsed: unknown = JSON.parse(raw)
        return isRecord(parsed) ? normalizeScanPreferences(parsed) : {}
    } catch {
        return {}
    }
}

/** 解析服务端载荷：非法 / 缺字段丢弃（与 localStorage 同口径，脏数据不污染回退链） */
export const normalizeScanServerDefaults = (value: unknown): ScanServerDefaults => {
    const normalized: ScanServerDefaults = {}
    if (isRecord(value)) {
        if (isScanMode(value.mode)) {
            normalized.mode = value.mode
        }
        if (isScanSeverity(value.severity)) {
            normalized.severity = value.severity
        }
    }
    return normalized
}

/** 账号偏好字段级补丁（只带被改的维度；`null` = 清除该维度） */
export interface ScanServerDefaultsPatch {
    mode?: ScanMode | null
    severity?: ScanSeverity | null
}

/** 服务端偏好传输（便于单测注入；缺省走 `$fetch`） */
export interface ScanServerPreferenceTransport {
    get: () => Promise<unknown>
    put: (body: ScanServerDefaultsPatch) => Promise<unknown>
}

const defaultScanServerTransport: ScanServerPreferenceTransport = {
    get: () => $fetch('/api/scan-preferences'),
    put: (body) => $fetch('/api/scan-preferences', { method: 'PUT', body }),
}

/**
 * 读取账号跨设备默认。
 *
 * 返回 `{ defaults, ok }`：`ok=false` 时 `defaults` 为 `{}`——设置页可据此提示「加载失败」，
 * 扫描入口直接忽略 `ok`（fail-open：未登录 / 网络失败不阻塞扫描，退回设备级与兜底）。
 */
export const loadScanServerDefaults = async (
    transport: ScanServerPreferenceTransport = defaultScanServerTransport,
): Promise<{ defaults: ScanServerDefaults, ok: boolean }> => {
    try {
        return { defaults: normalizeScanServerDefaults(await transport.get()), ok: true }
    } catch {
        return { defaults: {}, ok: false }
    }
}

/**
 * 保存账号跨设备默认（字段级补丁：只发被修改的维度，`null` = 清除该维度）。
 *
 * 必须按补丁而非整份快照发送：读取失败（`ok=false`）或多标签页持有旧快照时，
 * 整份快照会把「本端不知道的另一维度」当成未设置写回，静默清空用户的账号默认。
 * 服务端响应仍是整行，调用方据此回填真实状态。
 * 与读取不同，保存失败必须上抛——设置页要提示用户「没保存成功」，不能静默当成功。
 */
export const saveScanServerDefaults = async (
    patch: ScanServerDefaultsPatch,
    transport: ScanServerPreferenceTransport = defaultScanServerTransport,
): Promise<ScanServerDefaults> => normalizeScanServerDefaults(await transport.put(patch))

/** 来源判定：本设备显式默认 > 账号默认 > 上次选择 > 硬编码兜底 */
const resolvePreferenceSource = (
    explicit: string | undefined,
    server: string | undefined,
    last: string | undefined,
): ScanPreferenceSource => {
    if (explicit) {
        return 'default'
    }
    if (server) {
        return 'server'
    }
    return last ? 'last' : 'fallback'
}

/**
 * 优先级解析：本设备显式默认 > 账号跨设备默认 > 上次选择 > 硬编码兜底
 * （+ 来源，供设置页 / 扫描弹窗提示当前生效口径）。
 */
export const resolveScanDefaults = (
    prefs: ScanPreferences,
    serverDefaults: ScanServerDefaults = {},
): ResolvedScanDefaults => {
    const normalized = normalizeScanPreferences(prefs)
    const server = normalizeScanServerDefaults(serverDefaults)
    return {
        mode: normalized.defaultMode ?? server.mode ?? normalized.lastMode ?? DEFAULT_SCAN_MODE,
        severity: normalized.defaultSeverity ?? server.severity ?? normalized.lastSeverity ?? DEFAULT_SCAN_SEVERITY,
        modeSource: resolvePreferenceSource(normalized.defaultMode, server.mode, normalized.lastMode),
        severitySource: resolvePreferenceSource(normalized.defaultSeverity, server.severity, normalized.lastSeverity),
    }
}

/** 解析可用存储：显式传入优先（单测注入）；未传入时浏览器取 localStorage、SSR / 无存储环境返回 null */
const resolveStorage = (storage?: ScanPreferenceStorage | null): ScanPreferenceStorage | null => {
    if (storage !== undefined) {
        return storage
    }
    return typeof localStorage === 'undefined' ? null : localStorage
}

/**
 * 读取偏好（存储不可用 → 空偏好，调用方回退硬编码兜底）。
 * `resolveStorage` 也纳入 try：极端配置下访问 `localStorage` 属性本身即抛 SecurityError。
 */
export const readScanPreferences = (storage?: ScanPreferenceStorage | null): ScanPreferences => {
    try {
        const target = resolveStorage(storage)
        if (!target) {
            return {}
        }
        return parseScanPreferences(target.getItem(SCAN_PREFERENCES_STORAGE_KEY))
    } catch {
        return {}
    }
}

/**
 * 写入偏好（全部字段为空 → 移除键；失败静默降级，不影响本次扫描）。
 * 同 `readScanPreferences`：存储解析与读写在同一 try 内，避免「存储不可用」冒泡打断调用方主流程
 * （扫描提交路径在触发请求前记录偏好，抛错会让「弹窗已关但扫描未触发」）。
 */
export const writeScanPreferences = (prefs: ScanPreferences, storage?: ScanPreferenceStorage | null): void => {
    try {
        const target = resolveStorage(storage)
        if (!target) {
            return
        }
        const payload = normalizeScanPreferences(prefs)
        if (Object.keys(payload).length === 0) {
            target.removeItem(SCAN_PREFERENCES_STORAGE_KEY)
            return
        }
        target.setItem(SCAN_PREFERENCES_STORAGE_KEY, JSON.stringify(payload))
    } catch {
        // 存储不可用 / 不可写（SSR / 安全策略 / 配额）→ 不持久化本次偏好
    }
}

export interface UseScanPreferencesReturn {
    /** 当前偏好（客户端读取后的响应式镜像；SSR 首帧为空对象） */
    preferences: Ref<ScanPreferences>
    /** 从存储重新读取（客户端挂载 / 弹窗打开时调用） */
    refresh: () => ScanPreferences
    /** 解析当前生效默认（打开扫描弹窗时调用；传入账号跨设备默认参与回退链） */
    resolveDefaults: (serverDefaults?: ScanServerDefaults) => ResolvedScanDefaults
    /** 记录「上次选择」（扫描提交时调用） */
    rememberChoice: (mode: string, severity: string) => void
    /** 设置 / 清除显式默认（设置页；传 null 表示清除该维度） */
    setDefaults: (defaults: { mode?: ScanMode | null, severity?: ScanSeverity | null }) => void
    /** 重置：清除显式默认与上次选择（恢复硬编码兜底） */
    reset: () => void
}

/**
 * 扫描偏好 composable。
 *
 * @param storage 可注入存储（单测传内存实现）；缺省时浏览器取 `localStorage`，SSR / 无存储环境为 null
 */
export const useScanPreferences = (storage?: ScanPreferenceStorage | null): UseScanPreferencesReturn => {
    // SSR 首帧为空偏好（不读存储）→ 避免与客户端存储值产生 hydration 错配
    const preferences = ref<ScanPreferences>({})

    const refresh = (): ScanPreferences => {
        const current = readScanPreferences(storage)
        preferences.value = current
        return current
    }

    const resolveDefaults = (serverDefaults?: ScanServerDefaults): ResolvedScanDefaults => resolveScanDefaults(refresh(), serverDefaults)

    const rememberChoice = (mode: string, severity: string): void => {
        const current = readScanPreferences(storage)
        const next: ScanPreferences = { ...current }
        if (isScanMode(mode)) {
            next.lastMode = mode
        }
        if (isScanSeverity(severity)) {
            next.lastSeverity = severity
        }
        writeScanPreferences(next, storage)
        preferences.value = readScanPreferences(storage)
    }

    const setDefaults = (defaults: { mode?: ScanMode | null, severity?: ScanSeverity | null }): void => {
        const next: ScanPreferences = { ...readScanPreferences(storage) }
        if (defaults.mode === null) {
            delete next.defaultMode
        } else if (isScanMode(defaults.mode)) {
            next.defaultMode = defaults.mode
        }
        if (defaults.severity === null) {
            delete next.defaultSeverity
        } else if (isScanSeverity(defaults.severity)) {
            next.defaultSeverity = defaults.severity
        }
        writeScanPreferences(next, storage)
        preferences.value = readScanPreferences(storage)
    }

    const reset = (): void => {
        writeScanPreferences({}, storage)
        preferences.value = {}
    }

    return { preferences, refresh, resolveDefaults, rememberChoice, setDefaults, reset }
}
