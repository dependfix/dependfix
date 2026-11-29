// manifest-batch-plan.ts — 可批处理单元的计划器（纯计算 + 只读探测，不写盘、不安装、不改计数）。
//
// 用途：为「同 manifest 的 minor/patch 变更单元」批次提供入批前的排除判定。
// 唯一接线点：`repo-fix-group.ts#applyGroupUpgrades`（组内 ≥2 个可批单元才调用批次助手）。
// 本模块只回答「哪些单元可以进批次」，不执行任何升级、不产出 `FixAction`、不触碰 `summary` / `progress` / 审计条目。
//
// 排除口径（顺序即判定顺序，先命中先排除）：
// 1. `not-batch-eligible`：`isBatchEligible` 粗筛不通过（不可修 / 无目标版本 / dry-run）
// 2. `family-lockstep`：`classifyFamilyUpgrade` 判定属家族锁步（family / blocked / failed 均非 not-applicable）
// 3. `not-direct-dependency`：目标包不在该 manifest 的依赖声明中（间接依赖，批次 precheck 会整批失败）
// 4. `major`：声明版本与目标版本主版本不一致（跨 major 由既有跨线路径处理，不入批）
// 5. `override-protected`：命中仓库保护名单（`matchesOverrideProtect`）
// 6. `reverted`：调用方显式给出的「已回退 / 不可再试」包名（如本轮已回滚的单元）
//
// 安全性守卫（`classifyManifestUpgradeSafety`，与逐包路径共用）位于 major 判定**之前**：
// `already-converged`（全部实例 >= 目标，或低实例全部不在 advisory 区间）/ `mixed-instance` / `cross-major`。
// 注意：`already-converged` 合并了两个来源，接线方应映射到 `alertsConverged`（不得记 `addSkipped`）。
// 另有两个兜底 reason：`non-semver-declaration`（协议声明，writer precheck 会整批放弃）与
// `family-lockstep-error`（家族探测异常，收敛为不入批）。
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { NormalizedSecurityAlert } from '@dependfix/core'
import { collectManifestDependencies, extractDeclaredVersion, type FamilyManifestLike } from '../fixers/dependency/families'
import { compareSemver, isNonSemverDeclaration } from '../fixers/dependency/semver'
import { readLockfileVersions } from '../fixers/dependency/lockfile-versions'
import { matchesOverrideProtect } from '../github/repo-policy'
import { classifyManifestUpgradeSafety } from './manifest-upgrade-safety'
import { classifyFamilyUpgrade, type FamilyUpgradeClassification, type FamilyUpgradeContext } from './family-upgrade'
import { isBatchEligible } from './upgrade-alert'

/** 排除原因（与模块头注释一一对应）。 */
export type ManifestBatchExclusionReason =
    | 'not-batch-eligible'
    | 'family-lockstep'
    | 'not-direct-dependency'
    | 'major'
    | 'override-protected'
    | 'reverted'
    | 'non-semver-declaration'
    | 'family-lockstep-error'
    | 'already-converged'
    | 'mixed-instance'
    | 'cross-major'

/** 一个可批处理单元（同 manifest、同包、同目标版本的一次 minor/patch 跃迁）。 */
export interface ManifestBatchUnit {
    /** 目标 manifest 相对 `workDir` 的目录（根为 `.`） */
    manifestDir: string
    /** 目标包名（同包多告警合并为同一单元） */
    packageName: string
    /** 代表告警（同包多告警时取首条） */
    alert: NormalizedSecurityAlert
    /** 同包全部待修告警（告警级记账由接线方展开） */
    alerts: NormalizedSecurityAlert[]
    /** 写入前声明版本（`From` 展示用） */
    fromVersion: string
    /** 目标版本（推荐版本裸串） */
    targetVersion: string
}

export interface ManifestBatchExclusion {
    alert: NormalizedSecurityAlert
    reason: ManifestBatchExclusionReason
}

export interface ManifestBatchPlan {
    eligibleUnits: ManifestBatchUnit[]
    /** 逐单元排除归因（当前仅供测试与后续观测使用；接线方不记账，保留以便报告层将来披露「为何没进批」） */
    excluded: ManifestBatchExclusion[]
}

/** 告警是否属于目标 manifest（口径同 `rootManifestAlerts`：根含 `''` / `package.json` / `pnpm-lock.yaml`）。 */
export function isAlertOfManifest(alert: NormalizedSecurityAlert, manifestDir: string): boolean {
    const normalized = (alert.manifestPath ?? '').trim().replace(/\\/g, '/').replace(/^\.\//, '')
    if (manifestDir === '.') {
        return normalized === '' || normalized === 'package.json' || normalized === 'pnpm-lock.yaml'
    }
    return normalized === `${manifestDir.replace(/^\.\//, '').replace(/\/+$/, '')}/package.json`
}

function majorOf(version: string | undefined): number | undefined {
    if (!version) {
        return undefined
    }
    const match = /(\d+)/.exec(version)
    return match ? Number.parseInt(match[1], 10) : undefined
}

/**
 * 读取目标 manifest 的依赖声明；文件缺失或 JSON 非法时返回 `undefined`（视为无法判定直接依赖）。
 */
function readManifestDependencies(workDir: string, manifestDir: string): Record<string, string> | undefined {
    try {
        const raw = readFileSync(join(workDir, manifestDir === '.' ? '' : manifestDir, 'package.json'), 'utf-8')
        return collectManifestDependencies(JSON.parse(raw) as FamilyManifestLike)
    } catch {
        return undefined
    }
}

/**
 * 规划一个 manifest 下的可批处理单元。
 *
 * @param ctx 家族判定上下文（`workDir` / `config` / `logger` 等，供 `classifyFamilyUpgrade` 只读探测）
 * @param params `alerts` 为候选告警（同 manifest）；`revertedPackageNames` 为调用方显式排除的包
 */
export async function planManifestUpgradeBatch(
    ctx: FamilyUpgradeContext,
    params: {
        alerts: NormalizedSecurityAlert[]
        manifestDir?: string
        /** 本轮已回退 / 不可再试的包名（接线方维护） */
        revertedPackageNames?: ReadonlySet<string>
    },
): Promise<ManifestBatchPlan> {
    const manifestDir = params.manifestDir ?? '.'
    const plan: ManifestBatchPlan = { eligibleUnits: [], excluded: [] }
    if (params.alerts.length === 0) {
        return plan
    }

    const dependencies = readManifestDependencies(ctx.workDir, manifestDir)
    const units = new Map<string, ManifestBatchUnit>()

    for (const alert of params.alerts) {
        const targetVersion = alert.recommendedVersion
        if (!isBatchEligible(alert, { dryRun: ctx.config.dryRun })) {
            plan.excluded.push({ alert, reason: 'not-batch-eligible' })
            continue
        }
        // 家族锁步：classify 为 not-applicable 才可能入批；家族/blocked/failed 一律走既有单包路径。
        // 异常必须收敛为「不入批」（与既有调用点同口径：家族探测异常不得冒泡成整仓失败）。
        let classification: FamilyUpgradeClassification
        try {
            classification = await classifyFamilyUpgrade(ctx, { alert, manifestDir })
        } catch {
            plan.excluded.push({ alert, reason: 'family-lockstep-error' })
            continue
        }
        if (classification.status !== 'not-applicable') {
            plan.excluded.push({ alert, reason: 'family-lockstep' })
            continue
        }
        const declaration = dependencies?.[alert.packageName]
        if (!declaration) {
            // 间接依赖：底层 applyManifestUpgrades 对未声明包按 precheck 整批失败
            plan.excluded.push({ alert, reason: 'not-direct-dependency' })
            continue
        }
        if (isNonSemverDeclaration(declaration)) {
            // `workspace:` / `catalog:` / `link:` 等协议声明：writer 的 precheck 会整批放弃
            plan.excluded.push({ alert, reason: 'non-semver-declaration' })
            continue
        }
        // 安全性守卫（与逐包路径共用 classifyManifestUpgradeSafety）：
        // 已收敛不降级 / 收敛场景不入批 / 混合实例与跨 major 跳过，避免批次把安全告警误报为已修复
        // 与逐包路径同口径：仓库级候选按 `fixable && recommendedVersion` 过滤，并按 manifest 归属筛选。
        // 归属判定与 `rootManifestAlerts` 一致：根 manifest 含 `''`（pnpm-audit 全量）、`package.json`
        // 与 `pnpm-lock.yaml`（间接依赖路由到根）；成员 manifest 只认 `<dir>/package.json`。
        // 注意：不得把告警自身从并集里剔除（父提交 `filter(pkg)` 恒含自身），否则会把仍受影响的实例判成已收敛。
        const packageAlerts = params.alerts.filter((candidate) => candidate.packageName === alert.packageName
            && candidate.fixable === true
            && Boolean(candidate.recommendedVersion)
            && isAlertOfManifest(candidate, manifestDir))
        const safety = classifyManifestUpgradeSafety({
            alert,
            lockedVersions: readLockfileVersions(join(ctx.workDir, 'pnpm-lock.yaml'), alert.packageName),
            packageAlerts,
        })
        if (safety.status === 'converged' || safety.status === 'converged-outside-range') {
            plan.excluded.push({ alert, reason: 'already-converged' })
            continue
        }
        if (safety.status === 'skip') {
            plan.excluded.push({ alert, reason: safety.reason })
            continue
        }
        const declaredMajor = majorOf(extractDeclaredVersion(declaration) ?? declaration)
        const targetMajor = majorOf(targetVersion)
        if (declaredMajor !== undefined && targetMajor !== undefined && declaredMajor !== targetMajor) {
            plan.excluded.push({ alert, reason: 'major' })
            continue
        }
        if (matchesOverrideProtect({ overrideProtect: ctx.config.overrideProtect }, alert.repository, alert.packageName).protected) {
            plan.excluded.push({ alert, reason: 'override-protected' })
            continue
        }
        if (params.revertedPackageNames?.has(alert.packageName)) {
            plan.excluded.push({ alert, reason: 'reverted' })
            continue
        }

        const existing = units.get(alert.packageName)
        if (existing) {
            existing.alerts.push(alert)
            // 同包多告警目标不一致时取最高目标版本（避免静默按首条处理造成口径矛盾）
            if (compareSemver(existing.targetVersion, targetVersion as string) < 0) {
                existing.targetVersion = targetVersion as string
            }
            continue
        }
        units.set(alert.packageName, {
            manifestDir,
            packageName: alert.packageName,
            alert,
            alerts: [alert],
            fromVersion: extractDeclaredVersion(declaration) ?? declaration,
            targetVersion: targetVersion as string,
        })
    }

    plan.eligibleUnits = [...units.values()]
    return plan
}
