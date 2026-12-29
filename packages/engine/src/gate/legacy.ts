import type { GateAlert, GateLegacyFormat, GateWaiverEvaluation } from './types'
import { DEPENDFIX_RELEASE_LEDGER_PATH, evaluateDependfixRelease } from './legacy-dependfix'
import { MOMEI_DUAL_PATHS, evaluateMomeiDual } from './legacy-momei'
import { utcDateString } from './legacy-io'

/** legacy-release 固定路径白名单（不接受自由路径 / URL）。 */
export const LEGACY_FORMAT_FILES: Record<GateLegacyFormat, readonly string[]> = {
    'dependfix-release': [DEPENDFIX_RELEASE_LEDGER_PATH],
    'momei-dual': MOMEI_DUAL_PATHS,
}

/** legacy-release 只读回放入口：旧门禁仍为权威，不迁移 / 不切换台账。 */
export function evaluateLegacyReleaseWaivers(params: {
    format: GateLegacyFormat
    workDir: string
    alerts: readonly GateAlert[]
    today?: Date
}): GateWaiverEvaluation {
    const today = utcDateString(params.today ?? new Date())
    if (params.format === 'dependfix-release') {
        return evaluateDependfixRelease(params.workDir, params.alerts)
    }
    if (params.format === 'momei-dual') {
        return evaluateMomeiDual(params.workDir, params.alerts, today)
    }
    throw new Error(`unsupported legacy format: ${String(params.format)}`)
}
