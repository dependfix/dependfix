import type { WaiverMode } from '@dependfix/core'

/** 平台阶段 0 仅允许 off / report；enforce 需管理员授权与审计（后续阶段另行实现） */
export type PlatformWaiverMode = Extract<WaiverMode, 'off' | 'report'>

export interface PlatformWaiverConfig {
    waiverMode: PlatformWaiverMode
    codeScanningEnabled: boolean
    /** 显式配置了不支持的值（如 enforce / 拼写错误）时记录，调用方告警并按 fail-closed 回退 off */
    invalidWaiverMode?: string
}

function readFirstEnv(env: NodeJS.ProcessEnv, keys: string[]): string | undefined {
    for (const key of keys) {
        const value = env[key]
        if (value !== undefined && value.trim() !== '') {
            return value.trim()
        }
    }
    return undefined
}

function readOptInBoolean(value: string | undefined): boolean {
    const normalized = (value ?? '').trim().toLowerCase()
    return normalized === 'true' || normalized === '1'
}

/**
 * 平台扫描执行配置（阶段 0 受控接通；默认关闭，行为不变）：
 * - `DEPENDFIX_PLATFORM_WAIVER_MODE`（兼容 `DEPENDFIX_WAIVER_MODE`）：仅 off / report，默认 off；
 *   非法值或 enforce 一律 fail-closed 回退 off，由调用方记录 warning（平台不提供仓库自开 / API 写入口）。
 * - `DEPENDFIX_PLATFORM_CODE_SCANNING`（兼容 `DEPENDFIX_CODE_SCANNING`）：显式 opt-in，默认 false；
 *   开启后执行凭据须具备 `security-events: read`（fine-grained PAT 的 Code scanning alerts: read），
 *   仅配置环境变量，不硬编码 secret。
 */
export function resolvePlatformWaiverConfig(env: NodeJS.ProcessEnv = process.env): PlatformWaiverConfig {
    const rawWaiver = readFirstEnv(env, ['DEPENDFIX_PLATFORM_WAIVER_MODE', 'DEPENDFIX_WAIVER_MODE'])
    const normalizedWaiver = rawWaiver?.toLowerCase()
    let waiverMode: PlatformWaiverMode = 'off'
    let invalidWaiverMode: string | undefined
    if (normalizedWaiver === 'report') {
        waiverMode = 'report'
    } else if (normalizedWaiver && normalizedWaiver !== 'off') {
        invalidWaiverMode = rawWaiver
    }

    const rawCodeScanning = readFirstEnv(env, ['DEPENDFIX_PLATFORM_CODE_SCANNING', 'DEPENDFIX_CODE_SCANNING'])
    return {
        waiverMode,
        codeScanningEnabled: readOptInBoolean(rawCodeScanning),
        ...(invalidWaiverMode ? { invalidWaiverMode } : {}),
    }
}
