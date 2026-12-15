// repo-fix-group.ts — 步骤 4：常规分组升级（组内先合批，失败回退逐包）。
//
// 从 `repo-fix.ts` 抽出：单函数体量（合批接线 + 逐包回退 + 组级验证）超过宿主文件的行数预算，
// 且接线逻辑需要独立单测（`repo-fix-group-batch.test.ts`）。行为与抽离前逐行等价，
// 未改变任何计数 / 回滚 / 短路口径。
import {
    addSkipped,
    type FixAction,
    type NormalizedSecurityAlert,
} from '@dependfix/core'
import {
    dedupeFixableAlerts,
    quickVerifyProject,
    restoreTrackedFiles,
    snapshotTrackedFiles,
} from '../helpers'
import { buildUpgradeGroups } from '../grouping'
import { readLockfileVersions } from '../fixers/dependency'
import { isAbortRequested } from '../runners/process-control'
import { budgetAllows } from './budget'
import { recordVerificationCheckpoint } from './verification-checkpoint'
import { buildFixAction, upgradeAlert } from './upgrade-alert'
import { markEnvironmentalInstallFailure } from './environmental-failure'
import { recordConvergedAlerts, recordSkippedAlerts } from './alert-outcomes'
import { classifyManifestUpgradeSafety } from './manifest-upgrade-safety'
import { planManifestUpgradeBatch, type ManifestBatchExclusion, type ManifestBatchUnit } from './manifest-batch-plan'
import { tryBatchManifestUpgrades } from './repo-fix-batch-manifest'
import type { LockfileAlertSets, RepoFixCtx, RepoFixProgress } from './repo-fix'


/**
 * 步骤 4：常规分组升级（组内先合批，失败回退逐包；组级验证失败 → 整组回滚 → 拆组逐个重试；
 * 当前版本 >= 目标时跳过，不降级保护）。末尾统计 skipped 差额。
 *
 * 导出仅供定向单测（不属于包公开 API，`index.ts` 不转出）。
 */
export async function applyGroupUpgrades(
    ctx: RepoFixCtx,
    repo: string,
    sets: LockfileAlertSets,
    singleVersionAlerts: NormalizedSecurityAlert[],
    progress: RepoFixProgress,
): Promise<void> {
    if (isAbortRequested()) {
        return
    }
    const { lockfilePath } = sets

    const fixableAlerts = dedupeFixableAlerts(
        singleVersionAlerts.filter((a) => a.fixable && a.recommendedVersion),
    )

    const { groups, cleanupCandidates } = buildUpgradeGroups(fixableAlerts, {
        workDir: ctx.workDir,
        explicitGroups: ctx.config.upgradeGroups,
    })
    for (const group of groups) {
        ctx.logger.info(`[group] ${group.name} (${group.source}): ${group.packages.join(', ')}`)
    }
    if (cleanupCandidates.length > 0) {
        ctx.logger.warn(
            `[group] orphan @types detected (main package removed) — not upgrading, consider removal: ${cleanupCandidates.join(', ')}`,
        )
    }

    const alertByPackage = new Map(fixableAlerts.map((a) => [a.packageName, a]))
    // 同批告警目标（显式 upgradeGroups / 组内告警）优先于家族规则解析结果
    const familyTargets: Record<string, string> = {}
    for (const alert of fixableAlerts) {
        if (alert.recommendedVersion) {
            familyTargets[alert.packageName] = alert.recommendedVersion
        }
    }
    let snapshot: ReturnType<typeof snapshotTrackedFiles>

    for (const group of groups) {
        if (!budgetAllows(ctx, { repository: repo, stage: 'fix', work: `group upgrade "${group.name}"` })) {
            return
        }
        snapshot = snapshotTrackedFiles(ctx.workDir)
        await recordVerificationCheckpoint(ctx, repo, progress, `group:${group.name}`)

        // 组内合批（同 manifest minor/patch 单元一次安装 + 一次验证）：
        // 计划器只放行通过安全守卫的单元；未入批（已收敛 / 跨 major / 家族锁步 / 间接依赖 /
        // 协议声明 / 保护名单 / dry-run）一律留给下方既有逐包路径，记账口径不变。
        const batchedPackageNames = new Set<string>()
        // 单包组不可能达到批阈值：先按包数短路，避免为未归组单包多付计划器的 manifest 读取与家族探测
        const groupAlerts = group.packages.length >= 2
            ? group.packages
                .map((packageName) => alertByPackage.get(packageName))
                .filter((alert): alert is NormalizedSecurityAlert => Boolean(alert))
            : []
        const batchPlan = groupAlerts.length >= 2
            ? await planManifestUpgradeBatch(ctx, { alerts: groupAlerts })
            : { eligibleUnits: [] as ManifestBatchUnit[], excluded: [] as ManifestBatchExclusion[] }
        if (batchPlan.eligibleUnits.length >= 2) {
            if (!budgetAllows(ctx, {
                repository: repo,
                stage: 'fix',
                work: `batched package upgrades (group "${group.name}")`,
            })) {
                return
            }
            await recordVerificationCheckpoint(ctx, repo, progress, `group:${group.name}:batch`)
            const batchStartedMs = Date.now()
            const outcome = await tryBatchManifestUpgrades(ctx, repo, batchPlan.eligibleUnits.map((unit) => ({
                alert: unit.alert,
                manifestDir: unit.manifestDir,
                targetVersion: unit.targetVersion,
                fromVersion: unit.fromVersion,
                alerts: unit.alerts,
            })))
            if (outcome.budgetStop) {
                return
            }
            if (outcome.applied) {
                for (const update of outcome.updates ?? []) {
                    ctx.allActions.push(buildFixAction({
                        repository: repo,
                        packageName: update.packageName,
                        fromVersion: update.fromVersion,
                        toVersion: update.toVersion,
                        isMajor: update.isMajor,
                        success: true,
                        durationMs: Math.max(Date.now() - batchStartedMs, 0),
                    }))
                }
                // 与逐包路径同口径：一个变更单元（包）计一次修复；批次已通过组级验证
                progress.fixed += outcome.updates?.length ?? 0
                for (const unit of batchPlan.eligibleUnits) {
                    batchedPackageNames.add(unit.packageName)
                }
                snapshot = snapshotTrackedFiles(ctx.workDir)
                ctx.logger.info(`[group] ${group.name}: ${batchedPackageNames.size} upgrade(s) passed batched verification`)
            } else if (outcome.skipSequential) {
                // 运行取消优先于环境性：中止是独立类别，不伪装成环境失败，也不再逐包重试
                if (isAbortRequested()) {
                    return
                }
                if (!outcome.environmental) {
                    // 未来新增的短路原因：按契约不做逐包重试，但不得冒记环境性失败
                    ctx.logger.warn(
                        `[group] ${group.name}: batch skipped (${outcome.reason ?? 'unknown'}) — no per-package retry`,
                    )
                    return
                }
                markEnvironmentalInstallFailure(ctx, {
                    scope: 'manifest-batch',
                    repository: repo,
                    target: batchPlan.eligibleUnits.map((unit) => unit.packageName).join(', '),
                    error: outcome.reason,
                })
                ctx.logger.warn(
                    `[group] ${group.name}: environmental install failure during batch — stopped further upgrade attempts for ${repo}`,
                )
                return
            } else {
                // 批失败已回滚到批次起点：报告回滚单元并回退逐包重试（逐包路径自带守卫与回滚）
                ctx.logger.warn(
                    `[group] ${group.name}: batch of ${batchPlan.eligibleUnits.length} unit(s) rolled back `
                    + `(${batchPlan.eligibleUnits.map((unit) => unit.packageName).join(', ')}); retrying per-package`,
                )
            }
        }

        const pendingActions: FixAction[] = []
        const upgradedInGroup: NormalizedSecurityAlert[] = []
        let environmentalStop = false

        for (const packageName of group.packages) {
            if (batchedPackageNames.has(packageName)) {
                continue
            }
            if (!budgetAllows(ctx, { repository: repo, stage: 'fix', work: `package upgrade (group "${group.name}")` })) {
                // 预算不足：不再启动新安装，交给组级校验 / 收尾（不回滚已应用的单元）
                break
            }
            const alert = alertByPackage.get(packageName)
            if (!alert) {
                continue
            }

            // 收敛判定委托纯函数（与批次路径共用同一守卫，见 manifest-upgrade-safety.ts）：
            // 已收敛不降级 / 混合实例与跨 major 跳过 / 其余才走常规升级
            const lockedVersions = readLockfileVersions(lockfilePath, alert.packageName)
            const packageAlerts = singleVersionAlerts.filter(
                (a) => a.packageName === alert.packageName && a.fixable && a.recommendedVersion,
            )
            const safety = classifyManifestUpgradeSafety({ alert, lockedVersions, packageAlerts })
            if (safety.status === 'converged') {
                ctx.logger.info(
                    `Skipping ${alert.packageName}: all locked versions ${safety.lockedVersions.join(', ')} >= target ${alert.recommendedVersion} (no upgrade needed)`,
                )
                ctx.summary.alertsConverged += packageAlerts.length
                recordConvergedAlerts(ctx, packageAlerts, 'all locked versions >= target')
                continue
            }
            if (safety.status === 'converged-outside-range') {
                ctx.logger.info(`Skipping ${alert.packageName}: ${safety.belowTarget.join(', ')} below target `
                    + `${alert.recommendedVersion} outside advisory range (converged)`)
                ctx.summary.alertsConverged += packageAlerts.length
                recordConvergedAlerts(ctx, packageAlerts, 'lower instances outside advisory range')
                continue
            }
            if (safety.status === 'skip') {
                ctx.logger.warn(`Skipping ${alert.packageName}: ${safety.belowTarget.join(', ')} below target `
                    + `${alert.recommendedVersion} (${safety.reason}; lower-major instance needs manual review)`)
                // 跳过是包级的，但同包可能对应多条 advisory：计数必须按告警累加，
                // 否则 `alertsUnfixed`（告警级）会大于 `alertsSkipped`，让巡检误判为「未解释的未修复」。
                addSkipped(ctx.summary, safety.reason, Math.max(packageAlerts.length, 1))
                recordSkippedAlerts(ctx, packageAlerts, safety.reason)
                continue
            }
            if (lockedVersions.length === 0) {
                ctx.logger.warn(
                    `Could not resolve current version of ${alert.packageName} from lockfile — no-downgrade protection inactive`,
                )
            }

            const action = await upgradeAlert(ctx, alert, { familyTargets, relatedAlerts: packageAlerts })
            pendingActions.push(action)
            if (!action.success) {
                // 运行级取消：剩余包装不下去，也不该产出 K 条同因失败动作（口径同多版本路径）
                if (isAbortRequested()) {
                    ctx.allActions.push(...pendingActions.filter((pending) => pending.success))
                    return
                }
                // 环境性安装失败不归因仓库，且继续试装只会重复同因失败 / 耗尽单仓预算
                if (action.environmentalFailure) {
                    environmentalStop = true
                    break
                }
                progress.failed++
                continue
            }
            if (action.noOp) {
                continue
            }
            if (ctx.config.dryRun) {
                progress.fixed++
                continue
            }
            upgradedInGroup.push(alert)
        }

        if (ctx.config.dryRun || upgradedInGroup.length === 0) {
            ctx.allActions.push(...pendingActions)
            if (environmentalStop) {
                ctx.logger.warn(`[group] ${group.name}: environmental install failure — stopping further upgrade attempts for ${repo}`)
                return
            }
            continue
        }

        const groupOk = await quickVerifyProject(ctx, repo)
        if (groupOk) {
            ctx.allActions.push(...pendingActions)
            progress.fixed += upgradedInGroup.length
            ctx.logger.info(
                `[group] ${group.name}: ${upgradedInGroup.length} upgrade(s) passed group verification`,
            )
            snapshot = snapshotTrackedFiles(ctx.workDir)
            if (environmentalStop) {
                ctx.logger.warn(`[group] ${group.name}: environmental install failure — stopping further upgrade attempts for ${repo}`)
                return
            }
            continue
        }

        restoreTrackedFiles(ctx.workDir, snapshot)
        ctx.logger.warn(
            `[group] ${group.name}: group verification failed — rolling back group, retrying per-package`,
        )

        for (const action of pendingActions) {
            if (!action.success) {
                ctx.allActions.push(action)
            }
        }

        if (environmentalStop) {
            // 组级验证失败且环境已不可用：整组回滚并停机。环境性动作已随 !success 入列，此处只补记
            // 「已应用但随整组回滚作废」的动作（noOp 从未写盘，不改判也不入列，与常规路径同口径）。
            for (const action of pendingActions) {
                if (action.success && !action.noOp) {
                    action.success = false
                    action.error = 'group verification failed after environmental stop; changes rolled back'
                    progress.failed++
                    ctx.allActions.push(action)
                }
            }
            ctx.logger.warn(
                `[group] ${group.name}: environmental install failure — rolled back group, stopping further upgrade attempts for ${repo}`,
            )
            return
        }

        for (const alert of upgradedInGroup) {
            if (!budgetAllows(ctx, { repository: repo, stage: 'fix', work: `package upgrade ${alert.packageName} (group "${group.name}")` })) {
                return
            }
            await recordVerificationCheckpoint(ctx, repo, progress, `group:${group.name}:${alert.packageName}`)
            const packageAlerts = singleVersionAlerts.filter(
                (a) => a.packageName === alert.packageName && a.fixable && a.recommendedVersion,
            )
            const action = await upgradeAlert(ctx, alert, { familyTargets, relatedAlerts: packageAlerts })
            ctx.allActions.push(action)
            if (!action.success) {
                if (isAbortRequested()) {
                    return
                }
                if (action.environmentalFailure) {
                    ctx.logger.warn(
                        `[group] ${group.name}: environmental install failure during per-package retry — stopping further upgrade attempts for ${repo}`,
                    )
                    return
                }
                progress.failed++
                continue
            }
            if (action.noOp) {
                continue
            }
            const quickOk = await quickVerifyProject(ctx, repo)
            if (!quickOk) {
                restoreTrackedFiles(ctx.workDir, snapshot)
                ctx.logger.warn(
                    `Rolled back ${alert.packageName} upgrade: per-package verification failed (see the [quick-verify] log for the failing command)`,
                )
                action.success = false
                action.error = 'lint failed after upgrade; per-package verification failed, changes rolled back'
                progress.failed++
                continue
            }
            progress.fixed++
            snapshot = snapshotTrackedFiles(ctx.workDir)
        }
    }
}
