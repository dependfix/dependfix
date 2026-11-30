// repo-fix-batch-manifest.ts — 同 manifest 的 minor/patch 变更单元合批（已接线）。
//
// 接线点：`repo-fix-group.ts` 的 `applyGroupUpgrades` 在组内 ≥2 个可批单元时调用本模块；
// 未入批单元（家族锁步 / 间接依赖 / 协议声明 / 收敛 / 混合同源实例 / 跨 major / 保护名单 / dry-run）
// 由调用方回退既有逐包路径，本模块不感知、不记账。
//
// 与 `repo-fix-batch.ts`（versioned overrides 合批）同源的三要素：
// ① 一次安装（同一 manifest 的多个变更单元合并为一次 `applyManifestUpgrades`）；
// ② 失败回滚到批次起点（快照 → 失败 `restoreTrackedFiles`）；
// ③ 环境性失败 / 运行取消 / 预算中止短路（调用方不得再逐包重试）。
//
// 边界（本模块刻意保持）：
// - **不写报告计数**：成功时只返回 `updates`，动作推送 / `progress.fixed` / `summary` 记账留给接线方；
// - **环境性失败不写 `ENVIRONMENT_ERROR`**：只以 `environmental` 标志回报，由接线方按既有口径记录
//   （`budgetAllows` 命中仍会写 `BUDGET_EXHAUSTED` 审计条目，与既有批路径同源）；
// - **不做清单拆分**：输入须为同一 manifest 的变更单元，跨 manifest 直接拒绝（`reason: 'mixed manifests'`）。
//
// 接线契约（已由 `repo-fix-group.ts` 落实，改动任一侧须同步）：
//   ① 环境性失败留痕——调用方在 `skipSequential`（非取消）且 `environmental` 时记 `ENVIRONMENT_ERROR` 并停机；
//      未来新增的非环境性 `skipSequential` 出口只停机、不记环境错误；
//   ② 批次前 `recordVerificationCheckpoint(..., 'group:<name>:batch')`；
//   ③ 入批前由 `planManifestUpgradeBatch` 预筛（含 manifest 依赖集合判定），未命中者不入批。
import type { NormalizedSecurityAlert } from '@dependfix/core'
import { applyManifestUpgrades, type ManifestUpgradeApplied } from '../fixers/dependency/manifest-upgrades'
import { quickVerifyProject, restoreTrackedFiles, snapshotTrackedFiles } from '../helpers'
import { getAbortReason, isAbortRequested } from '../runners/process-control'
import { budgetAllows } from './budget'
import type { RepoFixCtx } from './repo-fix'

/**
 * 合批条目：一个「同 manifest 的 minor/patch 变更单元」一条。
 *
 * 变更单元口径（见 `docs/plan/archive/todo-archive-phases-m70.md` §M70.1 的 D1 决策）：同一 `manifestDir` 下、同一包（或同批允许合并的包）
 * 的一次 minor/patch 目标版本跃迁；批次起点 = 合批前工作区快照（含成员 manifest），
 * 任何失败都回滚到该点，由接线方决定后续逐单元重试。
 */
export interface ManifestUpgradeBatchItem {
    /** 代表告警（同包多告警时取首条；告警级记账在接线方按 `alerts` 展开） */
    alert: NormalizedSecurityAlert
    /** 目标 manifest 相对 `workDir` 的目录；缺省为仓库根 `.` */
    manifestDir?: string
    /** 目标版本（写入 `package.json` 的裸版本串，前缀由底层保留） */
    targetVersion: string
    /** 写入前锁定实例（`From` 展示用；由调用方读取） */
    fromVersion: string
    /** 同批次涉及的该包全部告警（本助手不消费，供接线方告警级记账） */
    alerts: NormalizedSecurityAlert[]
}

/** 合批结果：是否已应用（应用后工作区处于已验证状态，接线方方可记账）+ 短路标志。 */
export interface ManifestUpgradeBatchOutcome {
    /**
     * `true` = 一次安装 + 组级验证通过（预算耗尽时 `quickVerifyProject` 会按既有语义跳过验证并返回成功，
     * 与逐包 / overrides 批同源），工作区保留变更；`false` = 已回滚到批次起点
     */
    applied: boolean
    /** `applied=true` 时已落地的声明（接线方据此推送动作 / 计数） */
    updates?: ManifestUpgradeApplied[]
    /** `true` = 环境性失败（信号 / 超时 / 无 stderr 诊断）或运行取消，调用方应跳过逐单元重试 */
    skipSequential?: boolean
    /** 安装失败是否环境性导致（与 `skipSequential` 分开，便于接线方按既有口径记 `ENVIRONMENT_ERROR`） */
    environmental?: boolean
    /** `true` = 运行预算不足，调用方应停止本仓库剩余安装尝试 */
    budgetStop?: boolean
    /** 失败原因（供日志 / 审计复用） */
    reason?: string
}

/**
 * 尝试合批应用同 manifest 的 minor/patch 变更单元（一次安装 + 组级验证）。
 *
 * 调用方约束：只在同一 `manifestDir` 下存在 ≥2 个变更单元时启用（单单元可直通，语义等价一次普通升级）。
 *
 * @returns `applied: true` = 已应用（工作区完成变更且组级验证通过）；
 *          `applied: false` = 未应用（工作区已回滚到批次起点，调用方自行决定逐单元重试）；
 *          `skipSequential: true` = 环境性 / 取消，逐单元重试只会重复同一失败
 */
export async function tryBatchManifestUpgrades(
    ctx: RepoFixCtx,
    repo: string,
    items: ManifestUpgradeBatchItem[],
): Promise<ManifestUpgradeBatchOutcome> {
    if (items.length === 0) {
        return { applied: false, reason: 'no manifest upgrade items' }
    }
    // 规范化：`packages/app` / `packages/app/` / `./packages/app` 视为同一 manifest，避免误判跨 manifest
    const normalizeDir = (dir?: string): string => {
        const normalized = (dir ?? '.').replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '')
        return normalized === '' ? '.' : normalized
    }
    const manifestDirs = new Set(items.map((item) => normalizeDir(item.manifestDir)))
    if (manifestDirs.size > 1) {
        // 跨 manifest 需要「每 manifest 一个批次」，由接线方拆分；此处拒绝以免回滚范围失控
        return { applied: false, reason: 'mixed manifests' }
    }
    const manifestDir = [...manifestDirs][0]
    const packages = items.map((item) => item.alert.packageName)
    if (new Set(packages).size !== packages.length) {
        // 同一包出现两次会让底层 precheck 整批失败（重复声明），合批会稳定退化为「回滚 + 逐单元」
        return { applied: false, reason: 'duplicate packages' }
    }

    if (!budgetAllows(ctx, {
        repository: repo,
        stage: 'fix',
        work: `batched manifest upgrades (${items.length} units)`,
    })) {
        return { applied: false, budgetStop: true, reason: 'run budget exhausted' }
    }

    // 批次起点快照必须包含目标 manifest：非根 manifest 不在 `snapshotTrackedFiles` 的默认清单里，
    // 漏掉会让「组级验证失败」只回滚根文件而留下成员声明（静默部分保留）。
    const extraPaths = manifestDir === '.' ? [] : [`${manifestDir}/package.json`]
    const snapshot = snapshotTrackedFiles(ctx.workDir, extraPaths)
    ctx.logger.info(`[manifest-batch] 合批 ${items.length} 个变更单元：${packages.join(', ')}（一次安装 + 组级验证）`)

    const result = await applyManifestUpgrades({
        workDir: ctx.workDir,
        ...(manifestDir === '.' ? {} : { manifestDir }),
        requests: items.map((item) => ({ packageName: item.alert.packageName, targetVersion: item.targetVersion })),
    })

    if (!result.success) {
        restoreTrackedFiles(ctx.workDir, snapshot)
        // 运行级取消优先于环境性判定：中止是独立类别，不得伪装成环境性失败
        if (isAbortRequested()) {
            ctx.logger.warn('[manifest-batch] 合批安装失败（运行已取消） — 已回滚，跳过逐单元重试')
            return { applied: false, skipSequential: true, reason: getAbortReason() ?? 'abort requested' }
        }
        if (result.environmental) {
            ctx.logger.warn(
                `[manifest-batch] 合批安装失败（环境性：${result.error ?? 'no error detail'}）`
                + ' — 已回滚，跳过逐单元重试（避免重复消耗安装预算）',
            )
            return { applied: false, skipSequential: true, environmental: true, reason: result.error ?? 'install failed (environmental)' }
        }
        ctx.logger.warn(`[manifest-batch] 合批安装失败（${result.error ?? 'no error detail'}）— 已回滚，改为逐单元重试`)
        return { applied: false, reason: result.error ?? 'install failed' }
    }

    const verified = await quickVerifyProject(ctx, repo)
    if (!verified) {
        restoreTrackedFiles(ctx.workDir, snapshot)
        ctx.logger.warn('[manifest-batch] 合批后组级验证失败 — 已回滚，改为逐单元重试（失败点见上方留痕）')
        return { applied: false, reason: 'group verification failed' }
    }

    ctx.logger.info(`[manifest-batch] 合批 ${items.length} 个变更单元通过组级验证`)
    return { applied: true, updates: result.updates }
}
