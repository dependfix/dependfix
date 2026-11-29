// manifest-upgrade-safety.ts — 单包升级前的「安全性判定」纯函数（无副作用）。
//
// 判定三件事（与逐包升级路径 `repo-fix.ts` 的既有语义逐条一致，2026-10-18 cookie-cloudflare undici 实证）：
// 1. **已收敛不降级**：最高锁定实例 >= 目标且全部实例 >= 目标 → 不升级（否则会把声明写低，属降级）
// 2. **收敛场景不入批**：最高实例 >= 目标但仍有低实例，且这些低实例都已不在 advisory 受影响区间 → 已收敛
// 3. **混合实例 / 跨 major 跳过**：低实例仍在受影响区间时，按 `mixed-instance` 或 `cross-major` 记跳过（人工 review）
//
// 抽出的目的：批次路径（`planManifestUpgradeBatch`）与逐包路径共用同一判定，
// 避免批次绕过「不降级 / 收敛 / 混合实例」守卫把安全告警误报为已修复。
import type { NormalizedSecurityAlert } from '@dependfix/core'
import { compareSemver } from '../fixers/dependency/semver'
import { classifyBelowTargetInstances } from './cross-major'

/** 安全性判定结果（`status: 'safe'` 才允许进入升级 / 批次）。 */
export type ManifestUpgradeSafety =
    | { status: 'safe' }
    /** 已收敛：全部锁定实例 >= 目标（不得降级写盘） */
    | { status: 'converged', lockedVersions: string[] }
    /** 已收敛：低于目标的实例全部不在 advisory 受影响区间 */
    | { status: 'converged-outside-range', belowTarget: string[] }
    /** 需要人工 review 的跳过（低实例仍在受影响区间） */
    | { status: 'skip', reason: 'mixed-instance' | 'cross-major', belowTarget: string[] }

/**
 * 判定该告警对应的升级是否安全（纯计算；调用方负责日志 / 计数 / 跳过记录）。
 *
 * @param lockedVersions 该包在 lockfile 中的锁定实例（调用方按既有顺序读取，升序）
 * @param packageAlerts 同包全部待修告警（advisory 受影响区间取并集用）
 */
export function classifyManifestUpgradeSafety(params: {
    alert: NormalizedSecurityAlert
    lockedVersions: string[]
    packageAlerts: NormalizedSecurityAlert[]
}): ManifestUpgradeSafety {
    const { alert, lockedVersions, packageAlerts } = params
    const target = alert.recommendedVersion
    if (!target) {
        return { status: 'safe' }
    }
    const highestVersion = lockedVersions.at(-1)
    // 最高实例 < 目标（或无锁定实例）→ 常规升级；no-downgrade 保护只在最高实例已达标时生效
    if (highestVersion === undefined || compareSemver(highestVersion, target) < 0) {
        return { status: 'safe' }
    }
    const belowTarget = lockedVersions.filter((version) => compareSemver(version, target) < 0)
    if (belowTarget.length === 0) {
        return { status: 'converged', lockedVersions }
    }
    const instanceClass = classifyBelowTargetInstances(packageAlerts, belowTarget)
    if (instanceClass === 'none-affected') {
        return { status: 'converged-outside-range', belowTarget }
    }
    return { status: 'skip', reason: instanceClass === 'mixed' ? 'mixed-instance' : 'cross-major', belowTarget }
}
