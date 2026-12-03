// repo-fix-lifecycle.ts — 安全驱动 overrides 生命周期清理在单仓库修复管线中的接线。
//
// 分工：
// - `planOverrideLifecycle`：只读判定（L0），在修复前基线采样之前运行，供「是否有可写工作」判定
// - `applyOverrideLifecycle`：L2 实证移除（试删 + lockfile 重解析无 diff），成功记成功动作，
//   失败整批回滚并逐条落 kept 理由
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { FixAction } from '@dependfix/core'
import {
    analyzeOverrideLifecycle,
    type OverrideLifecycleEntry,
    type OverrideLifecycleReport,
} from '../fixers/dependency/override-lifecycle'
import { applyOverrideLifecycleRemovals } from '../fixers/dependency/override-lifecycle-io'
import { budgetAllows } from './budget'
import type { RepoFixCtx, RepoFixProgress } from './repo-fix'

/**
 * 只读判定工作区的 overrides 冗余候选（关闭时直接返回 undefined，零文件读取）。
 *
 * 读取失败 / YAML 非法不中断修复：返回 `ok:false` 的报告，由调用方留痕后跳过。
 */
export function planOverrideLifecycle(workDir: string, enabled: boolean): OverrideLifecycleReport | undefined {
    if (!enabled) {
        return undefined
    }
    try {
        const workspaceRaw = readFileSync(join(workDir, 'pnpm-workspace.yaml'), 'utf-8')
        const lockfileRaw = readFileSync(join(workDir, 'pnpm-lock.yaml'), 'utf-8')
        return analyzeOverrideLifecycle({ workspaceRaw, lockfileRaw })
    } catch (error: unknown) {
        // 非 workspace 仓库（overrides 在 package.json#pnpm.overrides）没有这两个文件：静默跳过
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
            return undefined
        }
        return {
            ok: false,
            error: `读取 pnpm-workspace.yaml / pnpm-lock.yaml 失败：${error instanceof Error ? error.message : String(error)}`,
            entries: [],
            removable: [],
        }
    }
}

const lifecycleAction = (
    entry: OverrideLifecycleEntry,
    fields: Pick<FixAction, 'success' | 'noOp' | 'error'> & { reason?: string },
): FixAction => ({
    type: 'dependency-upgrade',
    repository: '',
    target: entry.key,
    fromVersion: entry.value,
    toVersion: fields.success && !fields.noOp ? 'removed' : 'kept',
    isMajor: false,
    strategy: 'override-lifecycle',
    removalReason: fields.reason ?? entry.reason,
    success: fields.success,
    ...(fields.noOp !== undefined ? { noOp: fields.noOp } : {}),
    ...(fields.error ? { error: fields.error } : {}),
    durationMs: 0,
})

/**
 * 执行 L2 实证移除并逐条落报告动作。
 *
 * - 关闭 / 无候选 / 计划不可用：不做任何写操作
 * - dry-run：只记录计划动作（`noOp`），不写盘、不出网
 * - L2 通过：removable 条目记成功动作；L2 未通过：整批回滚并记跳过动作（不判运行失败）
 */
export async function applyOverrideLifecycle(
    ctx: RepoFixCtx,
    repo: string,
    progress: RepoFixProgress,
    options: { skipWrite?: boolean, install?: (workDir: string) => Promise<void> } = {},
): Promise<void> {
    const plan = progress.overrideLifecycle
    if (!plan) {
        return
    }
    if (!plan.ok) {
        ctx.logger.warn(`[override-lifecycle] ${repo}: ${plan.error ?? '生命周期判定不可用'} — skipped`)
        return
    }
    if (plan.entries.length === 0) {
        return
    }
    const removableEntries = plan.removable.map((entry) => ({ ...entry }))
    const keptEntries = plan.entries.filter((entry) => entry.status === 'kept')
    const toAction = (entry: OverrideLifecycleEntry, fields: Pick<FixAction, 'success' | 'noOp' | 'error'> & { reason?: string }): FixAction => ({
        ...lifecycleAction(entry, fields),
        repository: repo,
    })

    for (const entry of keptEntries) {
        ctx.allActions.push(toAction(entry, { success: true, noOp: true }))
    }
    progress.overrideLifecycleCandidates = removableEntries.length
    if (removableEntries.length === 0) {
        ctx.logger.info(`[override-lifecycle] ${repo}: no removable overrides (${keptEntries.length} kept with reasons)`)
        return
    }

    if (options.skipWrite) {
        for (const entry of removableEntries) {
            ctx.allActions.push(toAction(entry, {
                success: true,
                noOp: true,
                reason: `${entry.reason}；修复前安装基线已失败，未执行 L2 实证`,
            }))
        }
        return
    }

    if (ctx.config.dryRun) {
        for (const entry of removableEntries) {
            ctx.allActions.push(toAction(entry, {
                success: true,
                noOp: true,
                reason: `${entry.reason}；dry-run 未写盘`,
            }))
        }
        ctx.logger.info(`[dry-run] Would remove ${removableEntries.length} redundant override(s): ${removableEntries.map((entry) => entry.key).join(', ')}`)
        return
    }
    if (!budgetAllows(ctx, { repository: repo, stage: 'fix', work: 'override lifecycle' })) {
        for (const entry of removableEntries) {
            ctx.allActions.push(toAction(entry, { success: true, noOp: true, reason: `${entry.reason}；运行预算不足未执行` }))
        }
        return
    }

    ctx.logger.info(`[override-lifecycle] ${repo}: verifying removal of ${removableEntries.length} override(s): ${removableEntries.map((entry) => entry.key).join(', ')}`)
    const result = await applyOverrideLifecycleRemovals({
        workDir: ctx.workDir,
        keys: removableEntries.map((entry) => entry.key),
        ...(ctx.config.toolchainPnpmVersion ? { toolchainPnpmVersion: ctx.config.toolchainPnpmVersion } : {}),
        ...(options.install ? { install: options.install } : {}),
    })

    if (result.outcome === 'removed') {
        const removedKeys = new Set(result.removedKeys)
        for (const entry of removableEntries) {
            if (!removedKeys.has(entry.key)) {
                ctx.allActions.push(toAction(entry, { success: true, noOp: true, reason: `${entry.reason}；工作区中已不存在` }))
                continue
            }
            const provenance = result.removedComments?.[entry.key]
            const reason = `${entry.reason}；${result.reason}${provenance ? `；原注释：${provenance.slice(0, 200)}` : ''}`
            ctx.allActions.push(toAction(entry, { success: true, reason }))
        }
        progress.overrideLifecycleRemoved = removedKeys.size
        ctx.logger.info(`[override-lifecycle] ${repo}: removed ${removedKeys.size} redundant override(s)`)
        return
    }

    for (const entry of removableEntries) {
        ctx.allActions.push(toAction(entry, {
            success: true,
            noOp: true,
            error: result.reason,
            reason: `${entry.reason}；L2 实证未通过`,
        }))
    }
    ctx.logger.warn(`[override-lifecycle] ${repo}: ${result.reason}`)
}
