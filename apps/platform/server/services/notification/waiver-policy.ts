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
 * 通知 / 摘要 / 周报是否抑制已命中有效豁免的告警（`disposition=waived`）。
 *
 * - `report`（平台当前允许的受控试点模式）与 `enforce`：抑制 waived 行；有效豁免需经引擎评估
 *   并由平台 reconcile 写入 disposition=waived；
 * - `off` / undefined / 未知值：不抑制（fail-closed：没有显式启用豁免评估时不隐藏告警）；
 * - `observed`（固定内置 test-only observe，非豁免）不在此函数范围内，始终保留展示。
 */
export function shouldExcludeWaivedFromNotifications(waiverMode: unknown): boolean {
    return waiverMode === 'report' || waiverMode === 'enforce'
}

export function shouldExcludeWaivedForRunSummary(summaryJson?: string | null): boolean {
    return shouldExcludeWaivedFromNotifications(parseRunWaiverMode(summaryJson))
}
