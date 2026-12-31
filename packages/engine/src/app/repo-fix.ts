import { join } from 'node:path'
import type { Octokit } from '@octokit/rest'
import {
    addSkipped,
    addTruncatedBySeverity,
    filterAlerts,
    isAlertFixedByActions,
    limitAlerts,
    prioritizeAlerts,
    toErrorMessage,
    type AiUsageAggregate,
    type BaselineSkippedCommand,
    type FixAction,
    type NormalizedSecurityAlert,
    type VerificationSkipReason,
} from '@dependfix/core'
import {
    applyVersionedOverrides,
    isCrossMajorFixRequired,
    readExistingOverrides,
    readLockfileVersions,
} from '../fixers/dependency'
import type { OverrideLifecycleReport } from '../fixers/dependency/override-lifecycle'
import {
    partitionSubmanifestAlerts,
    quickVerifyProject,
    restoreTrackedFiles,
    snapshotTrackedFiles,
    type MemberManifestAlert,
} from '../helpers'
import type { CommandResult } from '../runners/verification-runner'
import { isAbortRequested } from '../runners/process-control'
import { collectRepoWaivers } from '../waivers/app'
import { handleOverrideProtection } from './override-protect'
import {
    buildVersionedOverrides,
    runCodeScanningFixes,
    type AppContext,
} from './helpers'
import { applyMemberUpgrades } from './repo-fix-member'
import { applyGroupUpgrades } from './repo-fix-group'
import { tryBatchVersionedOverrides, type VersionedOverrideBatchItem } from './repo-fix-batch'
import { fetchDefaultBranch, fetchRepoAlerts, fetchWaiverAlertSnapshot, truncatedWarning } from './repo-alerts'
import { alertsFetchTokenHint } from './token-hints'
import { markEnvironmentalInstallFailure } from './environmental-failure'
import { classifyManifestUpgradeSafety } from './manifest-upgrade-safety'
import { recordPeerOnlyManualReview } from './peer-only-outcome'
import { recordConvergedAlerts, recordNotFixableAlerts, recordSkippedAlerts } from './alert-outcomes'
import { recordUpgradeFailure } from './upgrade-failure'
import {
    collectInstallSkippedAlerts, ensureVerificationBaseline, finalizeRepoFix, installBaselineFinalizeOptions,
    recordInstallBaselineFailure,
} from './repo-fix-finalize'
import { budgetAllows } from './budget'
import { recordVerificationCheckpoint, type VerificationCheckpoint } from './verification-checkpoint'
import { applyAutoMajorUpgrades } from './repo-fix-major'
import {
    assessLockfileWork, createCrossMajorContext,
    isManualCrossMajorAlert, recordManualCrossMajorSkips,
} from './cross-major'
import { applyRepeatedFailureSkips } from './repeated-failure'
import { applyOverrideLifecycle, planOverrideLifecycle } from './repo-fix-lifecycle'

// ---------------------------------------------------------------------------
// 单仓库修复管线（fix / fix-and-pr 模式共用）
//
// 自 app/index.ts 拆出（文件行数 + max-lines-per-function 治理）：
// 原 DependfixApp.processRepoForFix（681 行）按阶段拆为独立步骤函数，
// 上下文用 AppContext 切片，过程状态经 RepoFixProgress 显式传递。
// ---------------------------------------------------------------------------

/** 单仓库修复过程状态（跨步骤显式传递，避免隐式共享）。 */
export interface RepoFixProgress {
    alertsCount: number
    fixable: number
    fixed: number
    failed: number
    lockfileRepaired: boolean
    verificationPassed: boolean | undefined
    /** 是否存在本次改动引入的验证失败（决定交付回滚；见 RepositoryResult.verificationBlocking） */
    verificationBlocking: boolean | undefined
    /** 主动跳过验证的原因（运行预算不足 / 本次无写入；见 RepositoryResult.verificationSkipped） */
    verificationSkipped?: VerificationSkipReason
    /** 修复前基线被短路的命令（未采样 ≠ 通过；见 RepositoryResult.baselineSkippedCommands） */
    baselineSkippedCommands?: BaselineSkippedCommand[]
    /** 安装基线失败时被整链跳过的告警（收尾逐告警落 `install-baseline-failed` 结论） */
    installSkippedAlerts?: NormalizedSecurityAlert[]
    /** 安全驱动 overrides 生命周期（只读计划；功能关闭时 undefined） */
    overrideLifecycle?: OverrideLifecycleReport
    /** 生命周期候选数（removable） */
    overrideLifecycleCandidates?: number
    /** 实际移除的 override 数（成功且解析结果不变） */
    overrideLifecycleRemoved?: number
    /** 修复前安装基线已失败（生命周期只做 L0 计划，不再发起额外安装） */
    installBaselineFailed?: boolean
    defaultBranch: string
}

/** run 级 AI 用量聚合的可变引用（步骤内 merge 后回写，报告 aiUsage 段数据源）。 */
export interface AiUsageRef {
    aggregate: AiUsageAggregate | undefined
}

/** 修复管线上下文 = AppContext + AI 用量引用（避免步骤函数参数超限）。 */
export interface RepoFixCtx extends AppContext {
    aiUsageRef: AiUsageRef
    /**
     * 运行级「修复前验证基线」持有器（由 index.ts 在运行开始时创建，跨仓库复用同一对象）。
     *
     * - 首个**有工作的仓库**处惰性采样一次（修复前 pristine 工作区）；零告警仓库不采样——
     *   其验证失败按「无改动即豁免」处理（口径见 docs/design/modules/dependency-fixer-records.md §12.9）
     * - 多仓库共享同一 workDir（就地修复）时沿用首采结果——与既有 `preExistingDirty`
     *   的运行级语义一致；多仓库场景的粒度局限同 `verification-gate.ts` 所述（按 run 级归因，无法逐仓库区分）
     * - 未提供（如测试直接构造 ctx）⇒ 不采样，退回原始「全量归因」口径
     */
    /** `repo` = 采样时的仓库（运行级首采只对采样仓库自身可信，多仓复用不用于快速失败判定） */
    verificationBaseline?: { repo?: string, value?: CommandResult[], skipped?: BaselineSkippedCommand[] }
    /**
     * 单元回滚 checkpoint 持有器（run 级；由 index.ts 创建并跨仓库传递）。
     * 每个依赖修复单元 probe 开始前记录；终验失败时 finalizeRepoFix 取当前仓库最近一个。
     */
    verificationCheckpoints?: VerificationCheckpoint[]
    /** 运行前工作区已有未提交改动：沿用门禁保护面，禁用选择性回滚。 */
    preExistingDirty?: boolean
    /**
     * checkpoint 建立失败的去重键（`仓库:原因`，run 级）。
     * 逐单元重试同一失败原因时只记一条降级审计，避免刷屏。
     */
    checkpointFailures?: Set<string>
}

/** lockfile 依赖告警分区产物（供 lockfile / 成员 / 常规升级步骤共用）。 */
export interface LockfileAlertSets {
    rootManifestAlerts: NormalizedSecurityAlert[]
    memberManifestAlerts: MemberManifestAlert[]
    lockfilePath: string
}

/**
 * 单仓库修复管线编排器（原 processRepoForFix）：
 * 抓取 → 模板修复 → lockfile 脆弱实例（版本化 overrides / 跨线 / 成员）→
 * 常规分组升级 → lockfile repair → 验证；失败不中断（逐仓库隔离），
 * 结果写入 repoResults（durationMs = 全程耗时）。
 */
export async function processRepoFix(
    ctx: RepoFixCtx,
    client: Octokit | null,
    repo: string,
): Promise<void> {
    const startTime = Date.now()
    const progress: RepoFixProgress = {
        alertsCount: 0,
        fixable: 0,
        fixed: 0,
        failed: 0,
        lockfileRepaired: false,
        verificationPassed: undefined,
        verificationBlocking: undefined,
        overrideLifecycleCandidates: 0,
        overrideLifecycleRemoved: 0,
        defaultBranch: '',
    }

    try {
        // 只读抓取前置（不写工作区）：本仓库是否有工作决定是否付一次修复前基线验证链——
        // 零告警仓库无任何写操作，其验证失败在 pristine 工作区下必然也是既有失败（判定见 ensureVerificationBaseline）
        const alertInputs = await fetchRepoFixInputs(ctx, client, repo, progress)
        // 告警分区 + 同告警尝试判定（纯读）：在基线采样之前完成，使「全部命中尝试上限」与
        // 零告警仓库同语义（无任何写操作 ⇒ 不必付一次完整基线验证链）
        const planned = await planRepoFixAlerts(ctx, client, repo, alertInputs)
        // 安全驱动 overrides 生命周期（只读）：在基线采样前判定，供「是否有可写工作」与后续 L2 移除共用
        progress.overrideLifecycle = planOverrideLifecycle(ctx.workDir, ctx.config.overrideLifecycle === true)
        const lifecycleHasWork = (progress.overrideLifecycle?.removable.length ?? 0) > 0
        // 可执行工作判定：lockfile 告警全部需要跨 major 且未授权时，本次不会有任何写操作
        // （「有告警但 0 写入」形态），不付基线采样成本；未授权跨 major 的告警在后续链路记跳过。
        const lockfileTargets = planned.rootManifestAlerts.filter((alert) =>
            alert.source !== 'code-scanning' && alert.source !== 'code-quality'
            && alert.manifestPath.trim().replace(/\\/g, '/') === 'pnpm-lock.yaml'
            && alert.fixable && alert.recommendedVersion)
        const crossMajorCtx = createCrossMajorContext(ctx)
        const lockfileWork = assessLockfileWork(lockfileTargets, crossMajorCtx)
        if (lockfileWork.noWritableWork) {
            ctx.logger.info(`[baseline] ${repo}: no writable lockfile work (${lockfileWork.manual.length} manual `
                + `cross-major / ${lockfileWork.convergedMixed.length} non-writable mixed) — skipping pre-fix baseline`)
        }
        // 修复前按需采样验证基线（首个有工作的仓库处采样，在任何改动之前；用于区分「本次引入」与「既有」失败）
        // 「有工作」按**可能写盘**判定（可修复的依赖告警 / 成员清单告警 / 可自动修复的 Code Scanning 告警）：
        // 全部不可修复的告警不会产生任何写入，其验证失败在 pristine 工作区下必然也是既有失败，无需付基线成本
        const codeScanningFixable = alertInputs.some((alert) => (
            alert.source === 'code-scanning' && alert.alertClass === 'auto-fixable'
        ))
        const manifestPathOf = (alert: NormalizedSecurityAlert) => alert.manifestPath.trim().replace(/\\/g, '/')
        // 跨 major 未授权只否决 **lockfile 告警**这一贡献：package.json / 成员清单 / 模板修复
        // 仍会写盘，不能被它一起否决（否则有写入却跳过基线 → 失败被误判既有失败）
        const fixableLockfileRoot = planned.rootManifestAlerts.some((alert) => (
            alert.fixable && alert.recommendedVersion && manifestPathOf(alert) === 'pnpm-lock.yaml'
        ))
        const fixableNonLockfileRoot = planned.rootManifestAlerts.some((alert) => (
            alert.fixable && alert.recommendedVersion && manifestPathOf(alert) !== 'pnpm-lock.yaml'
        ))
        const fixableMemberAlerts = planned.memberManifestAlerts.some((item) => item.alert.recommendedVersion)
        const hasWork = fixableNonLockfileRoot || fixableMemberAlerts || codeScanningFixable
            || (fixableLockfileRoot && !lockfileWork.noWritableWork)
            || lifecycleHasWork
        const { exemptAttribution, baseline, baselineSkipped } = await ensureVerificationBaseline(ctx, repo, { hasWork })
        if (baselineSkipped && baselineSkipped.length > 0) {
            progress.baselineSkippedCommands = baselineSkipped
        }
        // pristine 安装失败 ⇒ overrides 安装必然同因失败；逐包重试只会耗尽预算，写盘前快速失败
        const installBaselineFailure = recordInstallBaselineFailure(ctx, repo, baseline)
        progress.installBaselineFailed = installBaselineFailure !== undefined
        const sets = await prepareRepoFixSets(ctx, repo, planned, alertInputs, progress)
        const runUpgradeChain = async (): Promise<void> => {
            const { singleVersionAlerts, stopReason } = await applyLockfileFixes(ctx, client, repo, sets, progress)
            if (stopReason) {
                ctx.logger.warn(`[multi-version] ${repo}: dependency install chain stopped (${stopReason}) — skipping member/group upgrades`)
                return
            }
            if (await applyMemberUpgrades(ctx, repo, sets, progress)) {
                ctx.logger.warn(`[member-upgrade] ${repo}: dependency install chain stopped (environmental) — skipping group upgrades`)
                return
            }
            await applyGroupUpgrades(ctx, repo, sets, singleVersionAlerts, progress)
        }
        if (installBaselineFailure) {
            ctx.logger.warn(`[multi-version] ${repo}: dependency upgrade chain skipped (pristine install baseline failed)`)
            progress.installSkippedAlerts = collectInstallSkippedAlerts(planned)
        } else {
            await runUpgradeChain()
        }
        await finalizeRepoFix(ctx, repo, progress, {
            exemptAttribution,
            client,
            ...(installBaselineFailure ? installBaselineFinalizeOptions(ctx, repo, installBaselineFailure, runUpgradeChain) : {}),
        })
    } catch (error: unknown) {
        const message = toErrorMessage(error)
        const hint = alertsFetchTokenHint(error)
        ctx.logger.error(`Failed to process ${repo}: ${message}${hint ? ` — ${hint}` : ''}`)
        ctx.allErrors.push({
            repository: repo,
            stage: 'fix',
            category: 'PROCESS_FAILED',
            message: hint ? `${message}（${hint}）` : message,
        })
    }

    ctx.repoResults.push({
        repository: repo,
        defaultBranch: progress.defaultBranch,
        alertsCount: progress.alertsCount,
        fixable: progress.fixable,
        fixed: progress.fixed,
        failed: progress.failed,
        lockfileRepaired: progress.lockfileRepaired,
        verificationPassed: progress.verificationPassed,
        verificationBlocking: progress.verificationBlocking,
        verificationSkipped: progress.verificationSkipped,
        baselineSkippedCommands: progress.baselineSkippedCommands,
        durationMs: Date.now() - startTime,
    })
}

/**
 * 步骤 1a（只读抓取，不写工作区）：双源告警抓取 → 过滤 → 优先级 → 截断提示 → 默认分支。
 *
 * 拆出理由：调用方需要在「本仓库是否值得付一次修复前基线验证链」的判定之前拿到告警面——
 * 零告警仓库无任何写操作，其验证失败在 pristine 工作区下必然也是既有失败，无需采样
 * （判定见 `ensureVerificationBaseline`；口径见 docs/design/modules/dependency-fixer-records.md 验证链章节）。
 *
 * @returns 限流后的告警（含 Code Scanning 源；后续步骤共用）
 */
async function fetchRepoFixInputs(
    ctx: RepoFixCtx,
    client: Octokit | null,
    repo: string,
    progress: RepoFixProgress,
): Promise<NormalizedSecurityAlert[]> {
    // 1. Fetch alerts（双源：github-dependabot 走 alertsToken / pnpm-audit 本地回退）
    const rawAlerts = await fetchRepoAlerts(ctx, repo)
    const waiverAlerts = await fetchWaiverAlertSnapshot(ctx, repo, rawAlerts)
    const { filtered } = filterAlerts(rawAlerts, { severityThreshold: ctx.config.severityThreshold })
    await collectRepoWaivers(ctx, repo, rawAlerts, filtered, { waiverAlerts, client })
    const prioritized = prioritizeAlerts(filtered)
    const { limited, truncated } = limitAlerts(prioritized, ctx.config.maxAlertsPerRepository)
    if (truncated.length > 0) {
        addTruncatedBySeverity(ctx.summary, truncated.map((item) => item.alert))
        ctx.logger.warn(truncatedWarning(ctx.config, truncated.length))
    }
    progress.alertsCount = limited.length
    progress.fixable = limited.filter((a) => a.fixable).length

    const [owner, name] = repo.split('/')
    progress.defaultBranch = await fetchDefaultBranch(client, owner, name)

    ctx.allAlerts.push(...limited)

    return limited
}

/**
 * 告警分区 + 同告警尝试判定的只读产物（在基线采样之前完成，不写工作区）。
 */
interface PlannedRepoFixAlerts {
    rootManifestAlerts: NormalizedSecurityAlert[]
    memberManifestAlerts: MemberManifestAlert[]
    /** 子目录 / 根直接依赖 lockfile 等需人工复核的告警（不进入修复链路） */
    submanifestAlerts: NormalizedSecurityAlert[]
}

/**
 * 步骤 1b（只读段）：依赖告警分区 + 同告警尝试判定。
 *
 * 拆出理由：两者都不写盘，可以在**修复前基线采样之前**跑完；这样「全部告警命中尝试上限」
 * 的运行不会为一次必然被跳过的工作付完整验证链，与零告警仓库的「无改动即豁免」同语义。
 */
async function planRepoFixAlerts(
    ctx: RepoFixCtx,
    client: Octokit | null,
    repo: string,
    limited: NormalizedSecurityAlert[],
): Promise<PlannedRepoFixAlerts> {
    // 子目录 / 根直接依赖 lockfile 告警（防护：docs vite 告警曾误降级根 vite@8→6）→ 剔除修复链路
    // 收尾审查遗留修复：code-scanning / code-quality 告警（manifestPath 为源码路径）不参与依赖清单分区，
    // 避免全部落 sub 桶产生 skip 计数噪音（其可见性由 §Code Scanning Suggestions / §Code Quality Findings 承担）
    const dependencyAlerts = limited.filter((a) => a.source !== 'code-scanning' && a.source !== 'code-quality')
    const partition = partitionSubmanifestAlerts(dependencyAlerts, ctx.workDir)
    const { rootAlerts: rootManifestAlerts, memberAlerts: memberManifestAlerts } = await applyRepeatedFailureSkips({
        ctx,
        index: ctx.attemptIndex,
        client,
        repo,
        attemptRepo: ctx.attemptRepo,
        rootAlerts: partition.root,
        memberAlerts: partition.member,
    })
    const skippedCount = (partition.root.length + partition.member.length)
        - (rootManifestAlerts.length + memberManifestAlerts.length)
    if (skippedCount > 0) {
        ctx.logger.info(
            `[repeated-failure] ${repo}: ${skippedCount} alert(s) skipped at the attempt limit — upgrade chain not started for them`,
        )
    }
    return {
        rootManifestAlerts,
        memberManifestAlerts,
        submanifestAlerts: partition.sub,
    }
}

/**
 * 步骤 1c（写盘段）：Code Scanning 模板修复 → 修复链路前置计数（必须在基线采样之后）。
 * @returns 依赖告警分区产物（root/member/lockfilePath）
 */
async function prepareRepoFixSets(
    ctx: RepoFixCtx,
    repo: string,
    planned: PlannedRepoFixAlerts,
    limited: NormalizedSecurityAlert[],
    progress: RepoFixProgress,
): Promise<LockfileAlertSets> {
    // 2.0.0 安全驱动 overrides 生命周期清理（默认关闭；L2 实证通过才写盘）
    // 修复前安装基线已失败时只做 L0 计划、不再发起额外安装
    await applyOverrideLifecycle(ctx, repo, progress, { skipWrite: progress.installBaselineFailed === true })

    // 2.0 Code Scanning 模板修复（A 类白名单；与依赖升级链路并行、互不干扰）
    // 逐告警：快照 → 应用模板 → quickVerify（lint）→ 失败回滚（不静默）
    const csCounts = await runCodeScanningFixes(ctx, repo, limited)
    progress.fixed += csCounts.fixed
    progress.failed += csCounts.failed

    const { rootManifestAlerts, memberManifestAlerts, submanifestAlerts } = planned
    if (submanifestAlerts.length > 0) {
        ctx.logger.warn(
            `[alerts] ${submanifestAlerts.length} alert(s) from sub-directory / root-direct-dep manifest(s) skipped — manual review required: ${submanifestAlerts.map((a) => `${a.packageName} (${a.manifestPath})`).join(', ')}`,
        )
        addSkipped(ctx.summary, 'subdirectory-manifest', submanifestAlerts.length)
        recordSkippedAlerts(ctx, submanifestAlerts, 'subdirectory-manifest')
    }

    // 不可自动修复残差按告警逐条统计（忽略 dedupeFixableAlerts 合并差额：被合并告警仍可能由代表
    // action 修复）；放在分区处一次算净，使「整段跳过升级链」的路径也覆盖。
    const notFixableAlerts = rootManifestAlerts.filter((alert) => !alert.fixable || !alert.recommendedVersion)
    recordNotFixableAlerts(ctx, notFixableAlerts)

    return {
        rootManifestAlerts,
        memberManifestAlerts,
        lockfilePath: join(ctx.workDir, 'pnpm-lock.yaml'),
    }
}

/**
 * 步骤 2：lockfile 脆弱实例修复链（独立于分组升级，避免全局覆盖误伤根声明）。
 * - 2.0.1 版本化 overrides（多 major 共存 / 同 major 多小版本）
 * - 2.0.2 跨线升级（--allow-major-upgrade 显式授权；仅根直接依赖 + 单版本）
 *
 * @returns 常规链路单版本告警（供步骤 4 分组升级，排除多版本/跨线避免重复处理）
 */
async function applyLockfileFixes(
    ctx: RepoFixCtx,
    client: Octokit | null,
    repo: string,
    sets: LockfileAlertSets,
    progress: RepoFixProgress,
): Promise<{ singleVersionAlerts: NormalizedSecurityAlert[], stopReason?: 'environmental' | 'aborted' | 'budget' }> {
    const { rootManifestAlerts, lockfilePath } = sets
    let stopReason: 'environmental' | 'aborted' | 'budget' | undefined

    const lockfileManifestAlerts = rootManifestAlerts.filter(
        (a) => a.source !== 'code-scanning' && a.manifestPath.trim().replace(/\\/g, '/') === 'pnpm-lock.yaml'
            && a.fixable && a.recommendedVersion,
    )
    const crossMajorCtx = createCrossMajorContext(ctx)
    const allCrossMajorAlerts = lockfileManifestAlerts.filter((a) => isCrossMajorFixRequired(lockfilePath, a))
    // 与基线前置同一谓词（cross-major.ts）：人工跨 major 含「开关开但仅传递依赖」形态
    const manualCrossMajorAlerts = allCrossMajorAlerts.filter((a) => isManualCrossMajorAlert(a, crossMajorCtx))
    const autoMajorAlertIds = new Set(
        allCrossMajorAlerts.filter((a) => !manualCrossMajorAlerts.some((m) => m.id === a.id)).map((a) => a.id),
    )
    const crossMajorAlertIds = new Set(manualCrossMajorAlerts.map((a) => a.id))
    if (manualCrossMajorAlerts.length > 0) {
        ctx.logger.warn(
            `[alerts] ${manualCrossMajorAlerts.length} alert(s) require a cross-major upgrade (no fix within the installed major line) — manual review required: ${manualCrossMajorAlerts.map((a) => `${a.packageName} → ${a.recommendedVersion}`).join(', ')}`,
        )
        recordManualCrossMajorSkips(ctx, manualCrossMajorAlerts, crossMajorCtx)
    }
    const autoMajorAlerts = lockfileManifestAlerts.filter((a) => autoMajorAlertIds.has(a.id))
    const fixableLockfileAlerts = lockfileManifestAlerts.filter(
        (a) => !crossMajorAlertIds.has(a.id) && !autoMajorAlertIds.has(a.id),
    )
    // 按包分组，构建 overrides（key 形式由大版本冲突判定决定：
    // 真实多 major 共存 → `pkg@major` 版本化；单 major → 无版本号 `pkg`，
    // 2026-08-09 复盘）；与已有 overrides 条目协同取 max，不丢不改写已有条目。
    // 非空即存在脆弱实例 → 进入 2.0.1
    const existingOverrides = readExistingOverrides(ctx.workDir)
    const versionedOverridesByPackage = new Map<string, Record<string, string>>()
    for (const alert of fixableLockfileAlerts) {
        if (!versionedOverridesByPackage.has(alert.packageName)) {
            const packageAlerts = fixableLockfileAlerts.filter((a) => a.packageName === alert.packageName)
            versionedOverridesByPackage.set(
                alert.packageName,
                buildVersionedOverrides(lockfilePath, packageAlerts, existingOverrides),
            )
        }
    }
    const multiVersionPackages = new Set(
        [...versionedOverridesByPackage.entries()]
            .filter(([, overrides]) => Object.keys(overrides).length > 0)
            .map(([packageName]) => packageName),
    )
    const multiVersionAlerts = fixableLockfileAlerts.filter((a) => multiVersionPackages.has(a.packageName))
    const multiVersionAlertIds = new Set(multiVersionAlerts.map((a) => a.id))
    const singleVersionAlerts = rootManifestAlerts.filter(
        (a) => !multiVersionAlertIds.has(a.id) && !crossMajorAlertIds.has(a.id) && !autoMajorAlertIds.has(a.id),
    )

    const upgradedMultiVersion = new Set<string>()
    const unsettledAlertsByPackage = new Map<string, NormalizedSecurityAlert[]>()
    const batchItems: VersionedOverrideBatchItem[] = []
    for (const alert of multiVersionAlerts) {
        if (upgradedMultiVersion.has(alert.packageName)) {
            continue
        }
        upgradedMultiVersion.add(alert.packageName)
        const packageAlerts = multiVersionAlerts.filter((a) => a.packageName === alert.packageName)
        const protectedAction = handleOverrideProtection(ctx, {
            overrideProtect: ctx.config.overrideProtect,
            repository: alert.repository,
            packageName: alert.packageName,
            toVersion: alert.recommendedVersion,
            scope: 'versioned-override',
            count: packageAlerts.length,
        })
        if (protectedAction) {
            ctx.allActions.push(protectedAction)
            // 显式记录：被保护名单跳过的实例不能被同包其他实例的包级成功覆盖
            recordSkippedAlerts(ctx, packageAlerts, 'override-protected')
            continue
        }
        const versionedOverrides = versionedOverridesByPackage.get(alert.packageName) ?? {}
        const targets = Object.values(versionedOverrides)
        const targetSummary = targets.length > 0 ? targets.join(', ') : alert.recommendedVersion
        // 同包多 advisory 推荐跨 major 时，某条线的锁定实例可能已 >= 目标而无需写 override：
        // 若只对另一条线写版本化 override，已达标线的告警不会被 action 目标匹配，需显式记收敛；
        // 否则会被算作「未解释的未修复」。被本次 action 目标覆盖的告警交给派生 success，避免重复计数。
        const plannedAction: FixAction = {
            type: 'dependency-upgrade',
            repository: alert.repository,
            target: alert.packageName,
            fromVersion: '',
            toVersion: targetSummary,
            isMajor: false,
            strategy: 'versioned-override',
            success: true,
            durationMs: 0,
        }
        const needsOwnOverride = (candidate: NormalizedSecurityAlert) => (
            Object.keys(buildVersionedOverrides(lockfilePath, [candidate], {})).length > 0
        )
        const activeAlerts = packageAlerts.filter(needsOwnOverride)
        const remainingAlerts = activeAlerts.length > 0
            ? packageAlerts.filter((candidate) => (
                !needsOwnOverride(candidate) && !isAlertFixedByActions(candidate, [plannedAction])
            ))
            : []
        const satisfiedAlerts: NormalizedSecurityAlert[] = []
        const skippedAlertsByReason = new Map<'cross-major' | 'mixed-instance', NormalizedSecurityAlert[]>()
        if (remainingAlerts.length > 0) {
            const lockedVersions = readLockfileVersions(lockfilePath, alert.packageName)
            for (const candidate of remainingAlerts) {
                // 复用逐包/批次路径的统一安全分类：目标 major 线达标但低 major 实例仍在
                // advisory 区间内 → mixed-instance / cross-major 跳过；低实例已不受影响 → 收敛。
                const safety = classifyManifestUpgradeSafety({ alert: candidate, lockedVersions, packageAlerts })
                if (safety.status === 'converged' || safety.status === 'converged-outside-range') {
                    satisfiedAlerts.push(candidate)
                } else if (safety.status === 'skip') {
                    const bucket = skippedAlertsByReason.get(safety.reason) ?? []
                    bucket.push(candidate)
                    skippedAlertsByReason.set(safety.reason, bucket)
                }
            }
        }
        if (satisfiedAlerts.length > 0) {
            ctx.logger.info(
                `[multi-version] ${alert.packageName}: ${satisfiedAlerts.length} alert(s) already satisfied (converged)`,
            )
            ctx.summary.alertsConverged += satisfiedAlerts.length
            recordConvergedAlerts(ctx, satisfiedAlerts, 'all locked versions >= target')
        }
        for (const [reason, alerts] of skippedAlertsByReason) {
            ctx.logger.warn(
                `[multi-version] ${alert.packageName}: ${alerts.length} alert(s) skipped (${reason}) — locked instances below target still in advisory range; manual review required`,
            )
            addSkipped(ctx.summary, reason, alerts.length)
            recordSkippedAlerts(ctx, alerts, reason)
        }
        const settledKeys = new Set([...satisfiedAlerts, ...skippedAlertsByReason.values()].flat())
        const unsettledAlerts = settledKeys.size > 0
            ? packageAlerts.filter((candidate) => !settledKeys.has(candidate))
            : packageAlerts
        unsettledAlertsByPackage.set(alert.packageName, unsettledAlerts)
        if (ctx.config.dryRun) {
            // dry-run 不写盘：仅记录计划动作（与 upgradeAlert 的 dry-run 语义一致）
            ctx.logger.info(`[dry-run] Would apply versioned overrides for ${alert.packageName}`, { overrides: versionedOverrides })
            ctx.allActions.push({
                type: 'dependency-upgrade',
                repository: alert.repository,
                target: alert.packageName,
                fromVersion: '',
                toVersion: targetSummary,
                isMajor: false,
                strategy: 'versioned-override',
                success: true,
                durationMs: 0,
            })
            progress.fixed++
            continue
        }
        // 防御性分支：multiVersionAlerts 已按「overrides 非空」过滤，当前不可达；
        // 保留以防上游过滤条件变化，并保持告警级收敛计数口径。
        if (Object.keys(versionedOverrides).length === 0) {
            ctx.logger.info(`Skipping ${alert.packageName}: no vulnerable instances below targets`)
            // 告警级计数：同包多告警共用一次包级判定，不能只 +1
            const convergedAlerts = multiVersionAlerts.filter((a) => a.packageName === alert.packageName)
            ctx.summary.alertsConverged += convergedAlerts.length
            // 防御性对齐：该分支当前不可达（已按 overrides 非空过滤），记录点无独立用例
            recordConvergedAlerts(ctx, convergedAlerts, 'no vulnerable instances below targets')
            continue
        }
        batchItems.push({
            alert,
            versionedOverrides,
            targets,
            // From 列展示用：写入前该包的锁定实例（多实例以 `, ` 连接）
            fromVersion: readLockfileVersions(lockfilePath, alert.packageName).join(', '),
            // 同包尚未收敛的全部告警：peer-only 跳过按告警级展开（与逐包路径同源）
            alerts: unsettledAlerts,
        })
    }

    // 合批快路径（≥2 个包）：把 K 次完整安装压到 1 次；失败则回滚并由下方逐包路径重试。
    // 环境性失败（信号 / 超时 / 无 stderr 诊断）例外：逐包重试只会重复同一失败并耗尽单仓预算，直接跳过。
    const batchOutcome = batchItems.length > 1
        ? await tryBatchVersionedOverrides(ctx, repo, progress, batchItems)
        : { applied: false }
    const skippedByBatch = new Set(batchOutcome.skipPackages ?? [])
    const itemsToRetry = batchOutcome.applied || batchOutcome.skipSequential
        ? []
        : batchItems.filter((item) => !skippedByBatch.has(item.alert.packageName))

    if (batchOutcome.budgetStop) {
        stopReason = 'budget'
        return { singleVersionAlerts, stopReason }
    }
    if (batchOutcome.skipSequential) {
        stopReason = isAbortRequested() ? 'aborted' : 'environmental'
        return { singleVersionAlerts, stopReason }
    }

    for (const { alert, versionedOverrides } of itemsToRetry) {
        const unsettledAlerts = unsettledAlertsByPackage.get(alert.packageName)
            ?? multiVersionAlerts.filter((a) => a.packageName === alert.packageName)
        // 运行级取消（合批失败后的回退路径可能在中止后才走到）：不再逐个试装——
        // 取消态下每条都会以同一原因失败，产出 K 条「失败动作」只污染报告且无归因价值
        if (isAbortRequested()) {
            stopReason = 'aborted'
            break
        }
        if (!budgetAllows(ctx, { repository: repo, stage: 'fix', work: `versioned override for ${alert.packageName}` })) {
            stopReason = 'budget'
            break
        }
        const snapshot = snapshotTrackedFiles(ctx.workDir)
        await recordVerificationCheckpoint(ctx, repo, progress, `versioned-override:${alert.packageName}`)
        ctx.logger.info(`[multi-version] ${alert.packageName}: applying versioned overrides`, { overrides: versionedOverrides })
        const result = await applyVersionedOverrides({
            packageName: alert.packageName,
            versionedOverrides,
            workDir: ctx.workDir,
        })
        if (result.success && result.warning) {
            ctx.logger.warn(`[multi-version] ${alert.packageName}: ${result.warning}`)
        }
        const action: FixAction = {
            type: 'dependency-upgrade',
            repository: alert.repository,
            target: alert.packageName,
            fromVersion: result.fromVersion || '',
            toVersion: result.toVersion,
            isMajor: false,
            strategy: 'versioned-override',
            success: result.success,
            error: result.error,
            // peer-only 回退提升成功：细节列展示提升点（manifest 文件）
            ...(result.success && result.promotion?.status === 'promoted' ? { filePath: result.promotion.manifestFile } : {}),
            durationMs: 0,
        }
        if (!result.success) {
            if (isAbortRequested()) {
                stopReason = 'aborted'
                break
            }
            if (result.environmental) {
                // 环境级失败（OOM / 超时）：不产出失败动作 / 不计入 alertsFailed（与合批路径同口径），
                // 记非归因审计条目后停止本仓库剩余安装尝试（含成员 / 分组升级）。
                markEnvironmentalInstallFailure(ctx, {
                    scope: 'multi-version',
                    repository: alert.repository,
                    target: alert.packageName,
                    error: result.error,
                })
                stopReason = 'environmental'
                break
            }
            if (result.manualReview) {
                // peer-only 且提升不可用 / 未覆盖：记跳过 + 一条 noOp 动作（判据含文件与版本建议，见 action.error）
                recordPeerOnlyManualReview(ctx, action, unsettledAlerts, result.error)
                continue
            }
            ctx.allActions.push(action)
            recordUpgradeFailure(ctx, progress, 'multi-version', alert.packageName, result.error)
            continue
        }
        // 组级快速验证：lint 通过 → 保留；失败 → 回滚
        const groupOk = await quickVerifyProject(ctx, repo)
        if (groupOk) {
            ctx.allActions.push(action)
            progress.fixed++
            ctx.logger.info(`[multi-version] ${alert.packageName}: versioned overrides passed verification`)
        } else {
            restoreTrackedFiles(ctx.workDir, snapshot)
            action.success = false
            action.error = 'lint failed after versioned overrides; changes rolled back'
            ctx.allActions.push(action)
            progress.failed++
            ctx.logger.warn(`[multi-version] ${alert.packageName}: verification failed — rolled back versioned overrides`)
        }
    }

    if (stopReason) {
        return { singleVersionAlerts, stopReason }
    }

    const majorStopReason = await applyAutoMajorUpgrades(ctx, {
        client,
        repo,
        lockfilePath,
        alerts: autoMajorAlerts,
        progress,
    })
    return majorStopReason ? { singleVersionAlerts, stopReason: majorStopReason } : { singleVersionAlerts }
}
