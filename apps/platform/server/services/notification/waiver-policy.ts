import type { WaiverMode } from '@dependfix/core'

const WAIVER_MODES: readonly WaiverMode[] = ['off', 'report', 'enforce']

/** 从运行 summaryJson 解析引擎写入的 waiverMode（旧 run / 非法 JSON / 未知值 → undefined） */
export function parseRunWaiverMode(summaryJson?: string | null): WaiverMode | undefined {
    if (!summaryJson) {
        return undefined
    }
    try {
        const parsed = JSON.parse(summaryJson) as { waiverMode?: unknown }
        return typeof parsed.waiverMode === 'string' && (WAIVER_MODES as readonly string[]).includes(parsed.waiverMode)
            ? parsed.waiverMode as WaiverMode
            : undefined
    } catch {
        return undefined
    }
}

/**
 * 通知 / 周报是否排除 waived / observed 行。
 *
 * 阶段 1 仅实现 `report` 模式（保持现状：不排除，通知计数与 alert 列表一致）；
 * `enforce` 为后续阶段预留：仅在管理员授权启用后返回 true（当前阶段未授权，不启用）。
 */
export function shouldExcludeWaivedFromNotifications(waiverMode: unknown): boolean {
    return waiverMode === 'enforce'
}

export function shouldExcludeWaivedForRunSummary(summaryJson?: string | null): boolean {
    return shouldExcludeWaivedFromNotifications(parseRunWaiverMode(summaryJson))
}
