// family-upgrade.ts — 家族锁步的编排层：计划 → registry 解析 → 一次写盘。
//
// 职责边界：
// - 纯规则与两阶段计划在 fixers/dependency/families.ts；
// - registry 解析在 fixers/dependency/family-versions.ts；
// - 本文件只做「读 manifest → 补齐解析 → 调写入 → 产出动作 / 审计」，
//   不改变调用方（常规分组 / 成员 / 跨线）各自的验证与回滚语义。
//
// 失败口径（docs/design/governance/pr-delivery-closure.md §4.2 / §11）：
// - registry 不可达 / 无法确定目标版本 / peer range 不满足 → 整族放弃，
//   `FixAction.error = FAMILY_LOCKSTEP_FAILED: …` + 审计条目，不写盘、不产生半族 PR；
// - override-protect 命中任一成员 → 整族放弃，按既有 `OVERRIDE_PROTECTED` 记审计并计入跳过
//   （noOp 动作，不归因失败）；
// - 写入 / 安装失败 → 由 `upgradeFamilyDependencies` 整体回滚；环境性安装失败沿用既有
//   `environmental` 口径（不在本模块记归因错误，由调用方标记）。

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
    addSkipped,
    type AlertFixOutcome,
    type FixAction,
    type FixActionFamily,
    type FixError,
    type Logger,
    type NormalizedSecurityAlert,
    type RunSummary,
} from '@dependfix/core'
import type { RuntimeConfig } from '../config'
import {
    readLockfileVersion,
    upgradeFamilyDependencies,
    type ManifestUpgradeApplied,
} from '../fixers/dependency'
import {
    collectManifestDependencies,
    extractDeclaredVersion,
    planFamilyUpgrade,
    resolveFamily,
    type FamilyManifestLike,
    type FamilyMemberResolution,
    type FamilyPlan,
} from '../fixers/dependency/families'
import { getFamilyVersionResolver, resolveRegistryBaseUrl } from '../fixers/dependency/family-versions'
import { matchesOverrideProtect } from '../github/repo-policy'
import { recordSkippedAlerts } from './alert-outcomes'
import { markEnvironmentalInstallFailure } from './environmental-failure'

/** 家族锁步编排所需的最小上下文（与 AppContext 的结构兼容）。 */
export interface FamilyUpgradeContext {
    config: Pick<RuntimeConfig, 'dryRun' | 'overrideProtect'>
    logger: Logger
    /** 告警级结果收集器（缺省 ⇒ 不写显式记录，仅靠动作推导） */
    alertOutcomes?: Map<string, AlertFixOutcome>
    workDir: string
    allErrors: FixError[]
    summary: Pick<RunSummary, 'alertsSkipped' | 'alertsSkippedByReason'>
}

export interface FamilyUpgradeParams {
    alert: NormalizedSecurityAlert
    /** 成员 manifest 目录（相对 workDir）；缺省 = 根 manifest */
    manifestDir?: string
    /** 同批告警给出的目标版本（显式 upgradeGroups / 组内告警优先于家族规则） */
    alertTargets?: Readonly<Record<string, string>>
    /** 同包相关告警（告警级跳过计数与明细；缺省仅触发告警） */
    relatedAlerts?: readonly NormalizedSecurityAlert[]
}

export interface FamilyUpgradeAttempt {
    /**
     * - `not-applicable`：不属家族 / 间接依赖 / dry-run / 只有触发包可写 → 走既有单包路径；
     * - `applied`：已按家族规则写盘（一次安装）；
     * - `blocked`：策略保护名单命中成员，整族放弃（noOp 动作）；
     * - `failed`：解析 / peer / 安装失败，整族放弃（动作携带 FAMILY_LOCKSTEP_FAILED）。
     */
    status: 'not-applicable' | 'applied' | 'blocked' | 'failed'
    action?: FixAction
    family?: FixActionFamily
    updates?: ManifestUpgradeApplied[]
    plan?: FamilyPlan
    /** 安装失败是否由环境问题导致（调用方按既有环境性口径处理） */
    environmental?: boolean
}

/**
 * 家族锁步的分类结果（纯数据，不写盘、不安装）。
 *
 * 供后续把「决策」与「应用」两段分离时使用（当前由 `attemptFamilyUpgrade` 内部构造并立即转回
 * `FamilyUpgradeAttempt`，行为与拆分前逐行等价）：
 * - `not-applicable`：不属家族 / 间接依赖 / dry-run / manifest 不可读 / 只有触发包可写
 * - `blocked`：策略保护名单命中成员（整族放弃，产出 noOp 动作）
 * - `failed`：解析 / peer / 版本冲突等失败（动作携带 `FAMILY_LOCKSTEP_FAILED`）
 * - `applicable`：计划可执行，`triggerUpdate` 为触发包的目标声明
 */
export type FamilyUpgradeClassification =
    | { status: 'not-applicable', plan?: FamilyPlan }
    // `familyId` / `triggerFromVersion` 供调用方记账与动作构造复用（当前由 classificationToAttempt 消费 triggerFromVersion；familyId 预留给接线方日志/审计）
    | { status: 'blocked', plan: FamilyPlan, familyId: string, triggerFromVersion?: string }
    | { status: 'failed', plan: FamilyPlan, familyId: string, triggerFromVersion?: string, error: string }
    | {
        status: 'applicable'
        plan: FamilyPlan
        family: NonNullable<ReturnType<typeof resolveFamily>>
        // `triggerFromVersion` 与 `triggerUpdate.fromVersion` 恒等（families.ts 同源），预留给接线方直接取用；未消费前不改语义
        triggerFromVersion?: string
        triggerUpdate: FamilyPlan['updates'][number]
    }

/** 构造 `not-applicable` 分类（`plan` 仅在「只有触发包可写」等已知计划时携带）。 */
export function notApplicableClassification(plan?: FamilyPlan): FamilyUpgradeClassification {
    return plan === undefined ? { status: 'not-applicable' } : { status: 'not-applicable', plan }
}

/** 构造 `blocked` 分类（策略保护名单命中成员）。 */
export function blockedClassification(
    plan: FamilyPlan,
    familyId: string,
    triggerFromVersion?: string,
): FamilyUpgradeClassification {
    return { status: 'blocked', plan, familyId, triggerFromVersion }
}

/** 构造 `failed` 分类（解析 / peer 兼容 / 版本冲突等失败）。 */
export function failedClassification(
    plan: FamilyPlan,
    familyId: string,
    error: string,
    triggerFromVersion?: string,
): FamilyUpgradeClassification {
    return { status: 'failed', plan, familyId, error, triggerFromVersion }
}

/** 构造 `applicable` 分类（计划可执行；`triggerUpdate` 为触发包目标声明）。 */
export function applicableClassification(
    plan: FamilyPlan,
    family: NonNullable<ReturnType<typeof resolveFamily>>,
    triggerUpdate: FamilyPlan['updates'][number],
    triggerFromVersion?: string,
): FamilyUpgradeClassification {
    return { status: 'applicable', plan, family, triggerUpdate, triggerFromVersion }
}

/**
 * 把分类结果转回 `FamilyUpgradeAttempt`（`applicable` 由调用方继续执行应用段，不经本函数）。
 *
 * 只覆盖 `not-applicable` / `blocked` / `failed` 三个终态——与拆分前的早退路径一一对应，
 * 保证动作 / 审计 / 计数的产出位置与形态不变。
 */
export function classificationToAttempt(
    ctx: FamilyUpgradeContext,
    alert: NormalizedSecurityAlert,
    classification: FamilyUpgradeClassification,
    startedAt: number,
    relatedAlerts?: readonly NormalizedSecurityAlert[],
): FamilyUpgradeAttempt {
    if (classification.status === 'not-applicable') {
        return classification.plan === undefined
            ? { status: 'not-applicable' }
            : { status: 'not-applicable', plan: classification.plan }
    }
    if (classification.status === 'blocked') {
        return blockedAttempt(ctx, alert, classification.plan, {
            startedAt,
            triggerFromVersion: classification.triggerFromVersion,
            relatedAlerts,
        })
    }
    if (classification.status === 'failed') {
        return failedAttempt(ctx, alert, classification.plan, {
            startedAt,
            triggerFromVersion: classification.triggerFromVersion,
            error: classification.error,
        })
    }
    throw new Error('applicable classification must be handled by the caller')
}

/**
 * 家族锁步的**决策阶段**（纯计算 + 只读探测：读 manifest / lockfile、解析 registry 版本；不写盘、不安装）。
 *
 * 判定顺序与拆分前的 `attemptFamilyUpgrade` 逐行等价：不属家族 / 非 dry-run 前提 → manifest 与直接依赖校验
 * → 计划构建与保护名单 → 最多 3 轮 registry 解析 → peer / 版本冲突校验 → 触发包可写性。
 * 返回 `FamilyUpgradeClassification`，由调用方决定「转回 attempt 早退」还是「继续执行应用段」。
 */
export async function classifyFamilyUpgrade(
    ctx: FamilyUpgradeContext,
    params: FamilyUpgradeParams,
): Promise<FamilyUpgradeClassification> {
    const { alert, manifestDir } = params
    const targetVersion = alert.recommendedVersion
    const family = resolveFamily(alert.packageName)
    if (!family || !targetVersion || ctx.config.dryRun) {
        return notApplicableClassification()
    }

    const manifestPath = join(ctx.workDir, manifestDir ?? '.', 'package.json')
    const manifest = readManifest(manifestPath)
    if (!manifest) {
        // 让既有单包路径给出可读的 file not found / invalid JSON 错误
        return notApplicableClassification()
    }
    const manifestDependencies = collectManifestDependencies(manifest)
    if (!(alert.packageName in manifestDependencies)) {
        return notApplicableClassification()
    }

    const protectedMembers = family.members.filter((member) => member in manifestDependencies
        && matchesOverrideProtect({ overrideProtect: ctx.config.overrideProtect }, alert.repository, member).protected)

    const relatedVersions: Record<string, string> = {}
    for (const check of family.peerChecks) {
        if (!(check.peer in manifestDependencies)) {
            continue
        }
        const installed = readLockfileVersion(join(ctx.workDir, 'pnpm-lock.yaml'), check.peer)
            ?? extractDeclaredVersion(manifestDependencies[check.peer])
        if (installed) {
            relatedVersions[check.peer] = installed
        }
    }

    const resolvedMembers: Record<string, FamilyMemberResolution> = {}
    const relatedPeers: Record<string, Record<string, string>> = {}
    const buildPlan = (): FamilyPlan | null => planFamilyUpgrade({
        packageName: alert.packageName,
        targetVersion,
        manifestDependencies,
        resolvedMembers,
        relatedVersions,
        relatedPeers,
        alertTargets: params.alertTargets,
        protectedMembers,
    })

    let plan = buildPlan()
    if (!plan) {
        return notApplicableClassification()
    }
    if (plan.blocked) {
        return blockedClassification(plan, family.id, manifestDependencies[alert.packageName])
    }

    const resolver = getFamilyVersionResolver(resolveRegistryBaseUrl(ctx.workDir))
    for (let round = 0; round < 3; round++) {
        if (plan.pendingMembers.length === 0 && plan.pendingPeers.length === 0) {
            break
        }

        for (const pending of plan.pendingMembers) {
            const resolution = await resolver.resolve({
                packageName: pending.packageName,
                lockstep: pending.lockstep,
                value: pending.value,
            })
            if (!resolution.ok) {
                return failedClassification(plan, family.id, `FAMILY_LOCKSTEP_FAILED: family "${family.id}" member "${pending.packageName}" version resolution failed: ${resolution.error}`, manifestDependencies[alert.packageName])
            }
            resolvedMembers[pending.packageName] = {
                version: resolution.info.version,
                peerDependencies: resolution.info.peerDependencies,
            }
        }

        for (const pending of plan.pendingPeers) {
            const resolution = await resolver.describe(pending.packageName, pending.version)
            if (!resolution.ok) {
                return failedClassification(plan, family.id, `FAMILY_LOCKSTEP_FAILED: family "${family.id}" peer metadata resolution failed for "${pending.packageName}@${pending.version}": ${resolution.error}`, manifestDependencies[alert.packageName])
            }
            if (pending.target === 'member') {
                resolvedMembers[pending.packageName] = {
                    ...(resolvedMembers[pending.packageName] ?? { version: pending.version }),
                    peerDependencies: resolution.info.peerDependencies,
                }
            } else {
                relatedPeers[pending.packageName] = resolution.info.peerDependencies
            }
        }

        plan = buildPlan()
        if (!plan) {
            return notApplicableClassification()
        }
        if (plan.blocked) {
            return blockedClassification(plan, family.id, manifestDependencies[alert.packageName])
        }
        if (plan.peerViolation) {
            return failedClassification(plan, family.id, `FAMILY_LOCKSTEP_FAILED: family "${family.id}" peer compatibility check failed: ${plan.peerViolation}`, manifestDependencies[alert.packageName])
        }
        if (plan.versionConflict) {
            return failedClassification(plan, family.id, `FAMILY_LOCKSTEP_FAILED: family "${family.id}" version conflict: ${plan.versionConflict}`, manifestDependencies[alert.packageName])
        }
    }

    if (plan.pendingMembers.length > 0 || plan.pendingPeers.length > 0) {
        return failedClassification(plan, family.id, `FAMILY_LOCKSTEP_FAILED: family "${family.id}" member versions could not be resolved`, manifestDependencies[alert.packageName])
    }
    if (plan.peerViolation) {
        return failedClassification(plan, family.id, `FAMILY_LOCKSTEP_FAILED: family "${family.id}" peer compatibility check failed: ${plan.peerViolation}`, manifestDependencies[alert.packageName])
    }
    if (plan.versionConflict) {
        return failedClassification(plan, family.id, `FAMILY_LOCKSTEP_FAILED: family "${family.id}" version conflict: ${plan.versionConflict}`, manifestDependencies[alert.packageName])
    }

    const triggerUpdate = plan.updates.find((update) => update.packageName === alert.packageName)
    if (!triggerUpdate || plan.updates.length <= 1) {
        // 只有触发包可写（其余成员缺失 / 已在线）→ 既有多成员写入无收益，走单包路径
        return notApplicableClassification(plan)
    }
    return applicableClassification(plan, family, triggerUpdate, manifestDependencies[alert.packageName])
}

/**
 * 尝试按家族锁步升级告警对应的直接依赖：`classifyFamilyUpgrade` 决策后，
 * 非 `applicable`（not-applicable / blocked / failed）经 `classificationToAttempt` 转回既有 attempt 形态；
 * `applicable` 才进入应用段（写盘 + 一次安装 + 动作构造），因此写盘与审计只发生在可执行的计划上。
 */
export async function attemptFamilyUpgrade(
    ctx: FamilyUpgradeContext,
    params: FamilyUpgradeParams,
): Promise<FamilyUpgradeAttempt> {
    const startedAt = Date.now()
    const classification = await classifyFamilyUpgrade(ctx, params)
    if (classification.status !== 'applicable') {
        return classificationToAttempt(ctx, params.alert, classification, startedAt, params.relatedAlerts)
    }
    const { alert, manifestDir } = params
    const { plan, family, triggerUpdate } = classification
    // familyMemberSkipped 留痕：不在 manifest / 协议声明（包管理器托管）的成员继续，不阻断
    const manifestLabel = manifestDir ? `${manifestDir}/package.json` : 'package.json'
    for (const member of plan.skipped) {
        ctx.logger.info(`[family] ${family.id}: familyMemberSkipped ${member} (not in ${manifestLabel})`)
    }
    for (const member of plan.protocolMembers) {
        ctx.logger.info(`[family] ${family.id}: familyMemberSkipped ${member} in ${manifestLabel} (non-semver declaration; managed by package manager)`)
    }
    for (const skipped of plan.peerCheckSkipped ?? []) {
        ctx.logger.warn(`[family] ${family.id}: peer check skipped (unparseable range): ${skipped}`)
    }

    const result = await upgradeFamilyDependencies({
        workDir: ctx.workDir,
        manifestDir,
        updates: plan.updates.map((update) => ({
            packageName: update.packageName,
            targetVersion: update.targetVersion,
        })),
    })

    if (!result.success) {
        const error = `FAMILY_LOCKSTEP_FAILED: ${result.error ?? 'unknown error'}`
        if (result.environmental === true) {
            // 环境性安装失败不归因目标仓库：记 `ENVIRONMENT_ERROR`（跳过类审计类别）并保留动作标记
            markEnvironmentalInstallFailure(ctx, {
                scope: 'family-lockstep',
                repository: alert.repository,
                target: `${family.id} (${plan.updates.map((update) => update.packageName).join(', ')})`,
                error: result.error,
            })
        } else {
            ctx.allErrors.push({
                repository: alert.repository,
                target: alert.packageName,
                stage: 'fix',
                category: 'FAMILY_LOCKSTEP_FAILED',
                message: `${error} (family: ${family.id})`,
            })
        }
        return {
            status: 'failed',
            updates: result.updates,
            plan,
            environmental: result.environmental,
            action: buildAction(alert, attemptedVersions(result.updates, triggerUpdate), startedAt, {
                success: false,
                error,
                ...(result.environmental === true ? { environmentalFailure: true } : {}),
            }),
        }
    }

    const familyRecord: FixActionFamily = {
        id: family.id,
        members: result.updates.map((update) => update.packageName),
        skipped: [...plan.skipped, ...plan.protocolMembers],
    }
    return {
        status: 'applied',
        updates: result.updates,
        plan,
        family: familyRecord,
        action: buildAction(alert, attemptedVersions(result.updates, triggerUpdate), startedAt, { success: true }, familyRecord),
    }
}

function readManifest(manifestPath: string): FamilyManifestLike | null {
    try {
        return JSON.parse(readFileSync(manifestPath, 'utf-8')) as FamilyManifestLike
    } catch {
        return null
    }
}

/**
 * 把已应用的家族锁步结果映射为触发包的升级结果（供跨线 / 成员路径复用既有验证流程）。
 */
export function familyVersionsOf(
    attempt: FamilyUpgradeAttempt,
    alert: NormalizedSecurityAlert,
): { fromVersion: string, toVersion: string, isMajor: boolean, success: boolean, error?: string, environmental?: boolean } {
    const applied = attempt.updates?.find((update) => update.packageName === alert.packageName)
    return {
        fromVersion: applied?.fromVersion ?? '',
        toVersion: applied?.toVersion ?? alert.recommendedVersion ?? '',
        isMajor: applied?.isMajor ?? false,
        success: attempt.status === 'applied',
    }
}

/** 保护名单命中成员：整族放弃（按既有 `OVERRIDE_PROTECTED` 口径计跳过，不归因失败）。 */
function blockedAttempt(
    ctx: FamilyUpgradeContext,
    alert: NormalizedSecurityAlert,
    plan: FamilyPlan,
    params: {
        startedAt: number
        triggerFromVersion?: string
        relatedAlerts?: readonly NormalizedSecurityAlert[]
    },
): FamilyUpgradeAttempt {
    const { startedAt, triggerFromVersion, relatedAlerts } = params
    const members = plan.blocked?.members ?? []
    const skippedAlerts = relatedAlerts && relatedAlerts.length > 0 ? relatedAlerts : [alert]
    const trigger = plan.updates.find((update) => update.packageName === alert.packageName)
    const reason = `family "${plan.family.id}" lockstep skipped: ${members.map((member) => `"${member}"`).join(', ')} protected by repo policy`
    ctx.logger.warn(`[family] ${alert.repository}: ${reason}`)
    ctx.allErrors.push({
        repository: alert.repository,
        target: alert.packageName,
        stage: 'fix',
        category: 'OVERRIDE_PROTECTED',
        message: reason,
    })
    addSkipped(ctx.summary, 'override-protected', skippedAlerts.length)
    recordSkippedAlerts(ctx, skippedAlerts, 'override-protected')
    return {
        status: 'blocked',
        plan,
        action: {
            type: 'dependency-upgrade',
            repository: alert.repository,
            target: alert.packageName,
            fromVersion: triggerFromVersion,
            toVersion: trigger?.targetVersion ?? alert.recommendedVersion,
            isMajor: trigger?.isMajor ?? false,
            strategy: 'family-lockstep',
            success: true,
            noOp: true,
            error: reason,
            durationMs: Date.now() - startedAt,
        },
    }
}

/** 解析 / peer 校验失败：整族放弃并留审计（不写盘、不产生半族 PR）。 */
function failedAttempt(
    ctx: FamilyUpgradeContext,
    alert: NormalizedSecurityAlert,
    plan: FamilyPlan,
    params: { startedAt: number, triggerFromVersion: string | undefined, error: string },
): FamilyUpgradeAttempt {
    const { startedAt, triggerFromVersion, error } = params
    const trigger = plan.updates.find((update) => update.packageName === alert.packageName)
    ctx.logger.warn(`[family] ${alert.repository}: ${error}`)
    ctx.allErrors.push({
        repository: alert.repository,
        target: alert.packageName,
        stage: 'fix',
        category: 'FAMILY_LOCKSTEP_FAILED',
        message: error,
    })
    return {
        status: 'failed',
        plan,
        action: {
            type: 'dependency-upgrade',
            repository: alert.repository,
            target: alert.packageName,
            fromVersion: triggerFromVersion,
            toVersion: trigger?.targetVersion ?? alert.recommendedVersion,
            isMajor: trigger?.isMajor ?? false,
            strategy: 'family-lockstep',
            success: false,
            error,
            durationMs: Date.now() - startedAt,
        },
    }
}

interface ActionVersions {
    fromVersion?: string
    toVersion?: string
    isMajor: boolean
}

function appliedVersions(update: ManifestUpgradeApplied): ActionVersions {
    return { fromVersion: update.fromVersion, toVersion: update.toVersion, isMajor: update.isMajor }
}

/** 优先使用实际写盘结果（含原前缀），缺失时回退计划里的目标版本。 */
function attemptedVersions(
    applied: readonly ManifestUpgradeApplied[],
    trigger: { packageName: string, fromVersion: string, targetVersion: string, isMajor: boolean },
): ActionVersions {
    const match = applied.find((update) => update.packageName === trigger.packageName)
    return match
        ? appliedVersions(match)
        : { fromVersion: trigger.fromVersion, toVersion: trigger.targetVersion, isMajor: trigger.isMajor }
}

function buildAction(
    alert: NormalizedSecurityAlert,
    versions: ActionVersions,
    startedAt: number,
    outcome: { success: boolean, error?: string, environmentalFailure?: boolean },
    family?: FixActionFamily,
): FixAction {
    return {
        type: 'dependency-upgrade',
        repository: alert.repository,
        target: alert.packageName,
        fromVersion: versions.fromVersion,
        toVersion: versions.toVersion,
        isMajor: versions.isMajor,
        strategy: 'family-lockstep',
        success: outcome.success,
        ...(outcome.error !== undefined ? { error: outcome.error } : {}),
        ...(outcome.environmentalFailure === true ? { environmentalFailure: true } : {}),
        durationMs: Date.now() - startedAt,
        ...(family ? { family } : {}),
    }
}
