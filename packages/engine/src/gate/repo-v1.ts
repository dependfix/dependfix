import { WAIVER_FILE_RELATIVE_PATH } from '../waivers/read'
import { evaluateRepoV1Entries, type WaiverAlertView } from '../waivers/matcher'
import { gateAlertKey, type GateAlert, type GateWaiverEvaluation, type GateWaiverMatchInfo } from './types'
import { readRepoV1File } from './repo-v1-file'

/**
 * repo-v1 豁免评估：读取 `.github/dependfix-waivers.json`（schemaVersion 1 或 2）并按共享匹配核心计算。
 * - schemaVersion 1：仅 Dependabot 条目（阶段 0 兼容）；
 * - schemaVersion 2：v0.2 混合条目；Code Scanning 按 ruleId + location 精确匹配（同 rule 不同文件独立登记）；
 * - 仅 high 可匹配，critical 永不匹配；open 只接受非 false-positive，dismissed 只接受 false-positive；
 * - release 受控模式 open category 白名单为 no-fix / hard-fix / mitigated / accepted-risk（false-positive 仅 dismissed）；
 * - 过期条目失效并统计 reExposed；reviewDue / unused / duplicate 与 v0.1 口径一致。
 */
export function evaluateRepoV1Waivers(params: {
    workDir: string
    repository: string
    alerts: readonly GateAlert[]
    today?: Date
    mode?: 'preview' | 'release'
}): GateWaiverEvaluation {
    const today = params.today ?? new Date()
    const mode = params.mode ?? 'preview'
    const { record, entries } = readRepoV1File(params.workDir, params.repository)
    const matched = new Map<string, GateWaiverMatchInfo>()
    const warnings: string[] = []
    const errors: string[] = []
    const evaluation: GateWaiverEvaluation = {
        waiver: {
            source: 'repo-v1',
            path: WAIVER_FILE_RELATIVE_PATH,
            paths: [WAIVER_FILE_RELATIVE_PATH],
            present: record.status !== 'missing',
            ...(record.digest ? { digest: record.digest } : {}),
            validEntries: entries.length,
            invalidEntries: record.invalidEntries,
            files: [{
                path: WAIVER_FILE_RELATIVE_PATH,
                status: record.status,
                ...(record.digest ? { digest: record.digest } : {}),
                ...(record.warnings?.length ? { errors: [...record.warnings] } : {}),
            }],
            errors: [],
            warnings: [],
        },
        matched,
        observed: new Set(),
        invalidFiles: record.status === 'invalid' ? 1 : 0,
        invalidEntries: record.invalidEntries,
        expiredEntries: 0,
        reExposedAlerts: 0,
        duplicateMatches: 0,
        unusedEntries: 0,
        reviewDueEntries: 0,
        errors,
        warnings,
    }
    if (record.status === 'invalid') {
        errors.push(...(record.warnings?.length ? record.warnings : ['invalid waiver file']))
        evaluation.waiver.errors = [...errors]
        evaluation.waiver.warnings = []
        return evaluation
    }
    if (record.status === 'missing') {
        evaluation.waiver.present = false
        return evaluation
    }
    warnings.push(...(record.warnings ?? []))

    const result = evaluateRepoV1Entries({
        entries,
        alerts: params.alerts.map(toWaiverAlertView),
        today,
        mode,
    })
    for (const [key, info] of result.matched) {
        matched.set(key, {
            waiverId: info.waiverId,
            category: info.category,
            expiresAt: info.expiresAt,
            reviewDue: info.reviewDue,
        })
    }
    evaluation.expiredEntries = result.expiredEntries
    evaluation.reviewDueEntries = result.reviewDueEntries
    evaluation.duplicateMatches = result.duplicateMatches
    evaluation.reExposedAlerts = result.reExposedAlerts
    evaluation.unusedEntries = result.unusedEntries
    evaluation.waiver.warnings = [...warnings]
    return evaluation
}

function toWaiverAlertView(alert: GateAlert): WaiverAlertView {
    return {
        key: gateAlertKey(alert),
        source: alert.source,
        state: alert.state,
        severity: alert.severity,
        packageEcosystem: alert.packageEcosystem,
        packageName: alert.packageName,
        manifestPath: alert.manifestPath,
        scope: alert.scope,
        installedVersion: alert.installedVersion,
        ghsaId: alert.advisoryId,
        cveIds: alert.cveIds,
        patchedVersionAvailable: alert.patchedVersionAvailable,
        ruleId: alert.ruleId,
        locationPath: alert.locationPath,
        classifications: alert.classifications,
    }
}
