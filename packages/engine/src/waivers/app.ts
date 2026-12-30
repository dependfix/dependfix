import type { NormalizedSecurityAlert, RunSummary } from '@dependfix/core'
import type { AppContext } from '../app/helpers'
import { inferRepoFromGitRemote } from '../config'
import { evaluateWaivers, readWaiverFile, type WaiverEvaluationCounts } from './index'

/**
 * 单仓库豁免评估入口（waiverMode=report）。
 *
 * - `off`（默认）：完全不读文件、不写任何新字段（既有输出不变）。
 * - `report`：只读 `.github/dependfix-waivers.json`，统计 would-waive / 过期 / 无效 / 复审到期，
 *   不剔除告警、不改修复 / PR / 通知 / 平台持久化。
 * - 文件归属于 workDir 对应仓库；多仓且无法确认当前仓库时不做跨仓匹配。
 */
export function collectRepoWaivers(
    ctx: AppContext,
    repo: string,
    rawAlerts: readonly NormalizedSecurityAlert[],
    inScopeAlerts: readonly NormalizedSecurityAlert[],
    /** waiver 评估专用 open+dismissed 只读快照；缺省回退 rawAlerts（兼容 v0.1 调用） */
    waiverAlerts: readonly NormalizedSecurityAlert[] = rawAlerts,
): void {
    if (ctx.config.waiverMode !== 'report' || !ctx.waiverResults) {
        return
    }
    ctx.summary.waiverMode = 'report'
    ctx.summary.openAlertsRaw ??= 0
    ctx.summary.dismissedAlertsRaw ??= 0
    ctx.summary.inScopeAlerts ??= 0
    ctx.summary.alertsWaived ??= 0
    ctx.summary.alertsWaivedBySeverity ??= {}
    ctx.summary.observedAlerts ??= 0
    ctx.summary.observedOutOfScope ??= 0
    ctx.summary.expiredWaiverEntries ??= 0
    ctx.summary.reExposedAlerts ??= 0
    ctx.summary.invalidWaiverFiles ??= 0
    ctx.summary.invalidWaiverEntries ??= 0
    ctx.summary.duplicateWaiverMatches ??= 0
    ctx.summary.unusedWaiverEntries ??= 0
    ctx.summary.reviewDueEntries ??= 0
    const workDirRepo = inferRepoFromGitRemote(ctx.workDir)
        ?? (ctx.config.repositories.length === 1 ? ctx.config.repositories[0] : undefined)
    if (!workDirRepo || workDirRepo !== repo) {
        // 多仓 / 无法归属：不把 workDir 豁免文件套用到其它仓库，但 raw / in-scope 仍计入 run 级汇总
        if (!workDirRepo) {
            ctx.logger.debug(`[waivers] cannot determine repository for ${ctx.workDir}; skipping waiver matching for ${repo}`)
        }
        ctx.summary.openAlertsRaw = (ctx.summary.openAlertsRaw ?? 0) + rawAlerts.length
        ctx.summary.inScopeAlerts = (ctx.summary.inScopeAlerts ?? 0) + inScopeAlerts.length
        return
    }
    const file = readWaiverFile(ctx.workDir, workDirRepo)
    const evaluation = evaluateWaivers({ file, rawAlerts, inScopeAlerts, waiverAlerts })
    ctx.waiverResults.push(evaluation)
    applyWaiverCounts(ctx.summary, evaluation.counts)
    if (evaluation.record.digest) {
        ctx.summary.waiverFileDigest = evaluation.record.digest
    }
    if (evaluation.record.status === 'missing') {
        ctx.logger.debug(`[waivers] no ${file.record.path} for ${repo}`)
    }
    for (const warning of evaluation.record.warnings ?? []) {
        ctx.logger.warn(`[waivers] ${repo}: ${warning}`)
    }
    ctx.logger.info(
        `[waivers] ${repo}: mode=report status=${evaluation.record.status} `
        + `waived=${evaluation.counts.alertsWaived} observedOutOfScope=${evaluation.counts.observedOutOfScope} `
        + `expired=${evaluation.counts.expiredWaiverEntries} `
        + `reExposed=${evaluation.counts.reExposedAlerts} invalidFiles=${evaluation.counts.invalidWaiverFiles} `
        + `invalidEntries=${evaluation.counts.invalidWaiverEntries} unused=${evaluation.counts.unusedWaiverEntries} `
        + `reviewDue=${evaluation.counts.reviewDueEntries}`,
    )
}

function applyWaiverCounts(summary: RunSummary, counts: WaiverEvaluationCounts): void {
    summary.openAlertsRaw = (summary.openAlertsRaw ?? 0) + counts.openAlertsRaw
    summary.dismissedAlertsRaw = (summary.dismissedAlertsRaw ?? 0) + counts.dismissedAlertsRaw
    summary.inScopeAlerts = (summary.inScopeAlerts ?? 0) + counts.inScopeAlerts
    summary.alertsWaived = (summary.alertsWaived ?? 0) + counts.alertsWaived
    const bySeverity = { ...(summary.alertsWaivedBySeverity ?? {}) }
    for (const [severity, value] of Object.entries(counts.alertsWaivedBySeverity ?? {})) {
        const key = severity as keyof typeof bySeverity
        bySeverity[key] = (bySeverity[key] ?? 0) + (value ?? 0)
    }
    summary.alertsWaivedBySeverity = bySeverity
    summary.observedAlerts = (summary.observedAlerts ?? 0) + counts.observedAlerts
    summary.observedOutOfScope = (summary.observedOutOfScope ?? 0) + counts.observedOutOfScope
    summary.expiredWaiverEntries = (summary.expiredWaiverEntries ?? 0) + counts.expiredWaiverEntries
    summary.reExposedAlerts = (summary.reExposedAlerts ?? 0) + counts.reExposedAlerts
    summary.invalidWaiverFiles = (summary.invalidWaiverFiles ?? 0) + counts.invalidWaiverFiles
    summary.invalidWaiverEntries = (summary.invalidWaiverEntries ?? 0) + counts.invalidWaiverEntries
    summary.duplicateWaiverMatches = (summary.duplicateWaiverMatches ?? 0) + counts.duplicateWaiverMatches
    summary.unusedWaiverEntries = (summary.unusedWaiverEntries ?? 0) + counts.unusedWaiverEntries
    summary.reviewDueEntries = (summary.reviewDueEntries ?? 0) + counts.reviewDueEntries
}
