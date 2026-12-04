// run-start.ts — 运行开始时的改动快照（提交面归属 + 验证门禁回滚保护共用）。
import { toErrorMessage, type Logger } from '@dependfix/core'
import { snapshotChangedPaths, type PreExistingChange } from '../github/commit-scope'
import { hasGitChanges, isGitRepository } from './helpers'

/**
 * 记录运行开始时的改动快照与「是否脏」判定。
 *
 * 快照读取失败时降级为布尔判定（不阻断运行），但绝不把未知状态当作「无预存改动」。
 */
export async function snapshotRunStartChanges(
    workDir: string,
    logger: Logger,
    snapshot: (dir: string) => Promise<PreExistingChange[]> = snapshotChangedPaths,
): Promise<{ changes: readonly PreExistingChange[], dirty: boolean, snapshotFailed: boolean }> {
    if (!isGitRepository(workDir)) {
        return { changes: [], dirty: false, snapshotFailed: false }
    }
    let changes: readonly PreExistingChange[] = []
    let snapshotFailed = false
    try {
        changes = await snapshot(workDir)
    } catch (error: unknown) {
        // 未知状态不能当作「无预存改动」：提交路径据此 fail-closed
        snapshotFailed = true
        logger.warn(`读取运行前改动快照失败（提交面 fail-closed）：${toErrorMessage(error)}`)
    }
    // `preExistingDirty` 保持既有「已跟踪改动」口径（未跟踪草稿不改变回滚保护面）
    return { changes, dirty: changes.some((change) => !change.untracked) || hasGitChanges(workDir), snapshotFailed }
}
