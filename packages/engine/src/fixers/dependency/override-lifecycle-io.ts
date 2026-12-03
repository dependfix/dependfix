// override-lifecycle-io.ts — overrides 冗余候选的 L2 实证移除与整批回滚。
//
// 流程（docs/design/modules/dependency-fixer-evolution.md §12.18）：
// 1. 读 `pnpm-workspace.yaml` 与 `pnpm-lock.yaml` 原文（回滚以字节级原文为准）
// 2. 从 overrides 段删除候选 key（保留注释 / 键序 / 引号风格）
// 3. 以 `--lockfile-only` 重新解析（不触碰 node_modules）
// 4. 比较解析结果：除 `overrides` 段外必须完全一致，且 `overrides` 段恰好少了被删条目
//    （pnpm 9+ 的 lockfile 自身镜像 overrides，删除必然改写该段，不能按整文件字节比较）
// 5. 安装失败 / 解析失败 / 解析结果变化同样整批回滚
//
// 依赖解析结果未变 ⇒ 告警快照必然一致：这是「目标 advisory 未复现」的实证口径（不额外出网审计）。
import { readFileSync, writeFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { join } from 'node:path'
import YAML from 'yaml'
import { resolveInstallTimeoutMs } from '../install-timeouts'
import { resolvePnpmVersion } from '../pnpm'
import { runTrackedCommand } from '../../runners/process-control'
import {
    readOverridesSection,
    readWorkspaceDocument,
    stringifyWorkspaceDocument,
    type WorkspaceDocument,
} from './workspace-yaml'

export interface OverrideLifecycleRemovalResult {
    /** removed = 已删除且 lockfile 无变化；rolled-back = 已回滚；error = 未开始写盘 */
    outcome: 'removed' | 'rolled-back' | 'error'
    reason: string
    /** 实际删除的 override key（rolled-back 时为空） */
    removedKeys: string[]
    /** 被删条目的原生注释（provenance 证据；随报告保留，避免静默消失） */
    removedComments?: Record<string, string>
}

export interface OverrideLifecycleRemovalInput {
    workDir: string
    keys: readonly string[]
    /** 可注入的 lockfile 重解析器（测试用；默认 `pnpm install --lockfile-only`） */
    install?: (workDir: string) => Promise<void>
    /** 工具链 pnpm 版本（corepack 钉定；缺省从 package.json packageManager 解析） */
    toolchainPnpmVersion?: string
}

/** 用 pnpm 重新解析 lockfile（不安装 node_modules、不改 package.json）。 */
export async function execPnpmLockfileOnly(workDir: string, toolchainPnpmVersion?: string): Promise<void> {
    const pnpmVersion = resolvePnpmVersion(workDir, toolchainPnpmVersion ? { pnpmVersion: toolchainPnpmVersion } : undefined)
    const binary = pnpmVersion ? 'corepack' : 'pnpm'
    const args = pnpmVersion
        ? [`pnpm@${pnpmVersion}`, 'install', '--lockfile-only', '--no-frozen-lockfile']
        : ['install', '--lockfile-only', '--no-frozen-lockfile']
    const command = [binary, ...args].join(' ')
    const outcome = await runTrackedCommand({
        binary,
        args,
        cwd: workDir,
        timeoutMs: resolveInstallTimeoutMs(),
    })
    if (!outcome.started) {
        throw Object.assign(new Error(`run aborted — install not started: ${command}`), { aborted: true })
    }
    if (outcome.exitCode !== 0 || outcome.timedOut) {
        const detail = (outcome.stderr || outcome.stdout || '').trim().split('\n').slice(-5).join(' ')
        let signal: string
        if (outcome.timedOut) {
            signal = 'timed out'
        } else if (outcome.signal) {
            signal = `signal ${outcome.signal}`
        } else {
            signal = `exit code ${outcome.exitCode}`
        }
        throw new Error(`${signal}: ${detail || command}`)
    }
}

/** 读取 override 条目的 YAML 注释（注释挂在键节点上，值节点可能另有尾注释）。 */
interface YamlPairLike {
    key?: { value?: unknown, commentBefore?: string, comment?: string }
    value?: { commentBefore?: string, comment?: string }
}

const readOverrideComments = (doc: WorkspaceDocument, keys: readonly string[]): Record<string, string> => {
    const out: Record<string, string> = {}
    const getNode = doc as unknown as { get: (key: string) => unknown }
    const node = getNode.get('overrides') as { items?: YamlPairLike[], commentBefore?: string } | undefined
    if (!node?.items) {
        return out
    }
    // 首条 override 的注释块会被 YAML 挂到 overrides 映射节点上：归到首条 key
    if (node.commentBefore) {
        const firstKey = String(node.items[0]?.key?.value ?? '')
        if (keys.includes(firstKey)) {
            out[firstKey] = node.commentBefore.trim()
        }
    }
    for (const item of node.items) {
        const key = String(item.key?.value ?? '')
        if (!keys.includes(key)) {
            continue
        }
        const comment = [
            item.key?.commentBefore,
            item.key?.comment,
            item.value?.commentBefore,
            item.value?.comment,
        ].filter(Boolean).join('\n').trim()
        if (comment) {
            out[key] = comment
        }
    }
    return out
}

const restore = (path: string, raw: string): boolean => {
    try {
        writeFileSync(path, raw, 'utf-8')
        return true
    } catch {
        return false
    }
}

/** 结构比较：除 `overrides` 外解析结果必须一致，且 overrides 恰好少了被删条目。 */
const onlyExpectedOverridesChanged = (
    beforeRaw: string,
    afterRaw: string,
    removedKeys: readonly string[],
): boolean => {
    let before: unknown
    let after: unknown
    try {
        before = YAML.parse(beforeRaw)
        after = YAML.parse(afterRaw)
    } catch {
        return false
    }
    if (!before || typeof before !== 'object' || !after || typeof after !== 'object') {
        return false
    }
    const { overrides: beforeOverrides, ...beforeRest } = before as Record<string, unknown>
    const { overrides: afterOverrides, ...afterRest } = after as Record<string, unknown>
    if (!isDeepStrictEqual(beforeRest, afterRest)) {
        return false
    }
    const expected = Object.fromEntries(
        Object.entries((beforeOverrides ?? {}) as Record<string, unknown>)
            .filter(([key]) => !removedKeys.includes(key)),
    )
    if (Object.keys(expected).length === 0) {
        return afterOverrides === undefined
    }
    return isDeepStrictEqual(afterOverrides, expected)
}

/**
 * 试删一批 override 并实证 lockfile 不变；任一步失败都整批回滚。
 *
 * @param input.keys 待删除的 override key（只删除工作区中实际存在的 key）
 */
export async function applyOverrideLifecycleRemovals(
    input: OverrideLifecycleRemovalInput,
): Promise<OverrideLifecycleRemovalResult> {
    const workspacePath = join(input.workDir, 'pnpm-workspace.yaml')
    const lockfilePath = join(input.workDir, 'pnpm-lock.yaml')
    if (input.keys.length === 0) {
        return { outcome: 'removed', reason: '没有可移除的 override 候选', removedKeys: [] }
    }

    let workspaceRaw: string
    let lockfileRaw: string
    try {
        workspaceRaw = readFileSync(workspacePath, 'utf-8')
        lockfileRaw = readFileSync(lockfilePath, 'utf-8')
    } catch (error: unknown) {
        return {
            outcome: 'error',
            reason: `无法读取 pnpm-workspace.yaml / pnpm-lock.yaml：${error instanceof Error ? error.message : String(error)}`,
            removedKeys: [],
        }
    }

    const parsed = readWorkspaceDocument(workspacePath)
    if (!parsed.ok) {
        return { outcome: 'error', reason: parsed.reason, removedKeys: [] }
    }
    const overrides = readOverridesSection(parsed.doc)
    if (overrides === null) {
        return { outcome: 'error', reason: 'overrides 不是映射形态或含非标量键值，跳过移除', removedKeys: [] }
    }
    const presentKeys = input.keys.filter((key) => Object.hasOwn(overrides, key))
    if (presentKeys.length === 0) {
        return { outcome: 'removed', reason: '候选 override 已不在工作区中', removedKeys: [] }
    }

    const removedComments = readOverrideComments(parsed.doc, presentKeys)
    try {
        for (const key of presentKeys) {
            parsed.doc.deleteIn(['overrides', key])
        }
        const remaining = readOverridesSection(parsed.doc)
        if (remaining !== null && Object.keys(remaining).length === 0) {
            parsed.doc.delete('overrides')
        }
        writeFileSync(workspacePath, stringifyWorkspaceDocument(parsed.doc, workspaceRaw), 'utf-8')
    } catch (error: unknown) {
        const restored = restore(workspacePath, workspaceRaw)
        return {
            outcome: restored ? 'rolled-back' : 'error',
            reason: `${restored ? '删除 overrides 失败，已回滚' : '删除 overrides 失败且回滚写盘失败'}：${error instanceof Error ? error.message : String(error)}`,
            removedKeys: [],
        }
    }

    try {
        await (input.install ?? ((workDir: string) => execPnpmLockfileOnly(workDir, input.toolchainPnpmVersion)))(input.workDir)
    } catch (error: unknown) {
        const restored = restore(workspacePath, workspaceRaw) && restore(lockfilePath, lockfileRaw)
        return {
            outcome: restored ? 'rolled-back' : 'error',
            reason: `${restored ? 'lockfile 重解析失败，已整批回滚' : 'lockfile 重解析失败且回滚写盘失败'}：${error instanceof Error ? error.message : String(error)}`,
            removedKeys: [],
        }
    }

    let afterRaw: string
    try {
        afterRaw = readFileSync(lockfilePath, 'utf-8')
    } catch (error: unknown) {
        const restored = restore(workspacePath, workspaceRaw) && restore(lockfilePath, lockfileRaw)
        return {
            outcome: restored ? 'rolled-back' : 'error',
            reason: `${restored ? '无法读取重解析后的 pnpm-lock.yaml，已整批回滚' : '无法读取重解析后的 pnpm-lock.yaml 且回滚写盘失败'}：${error instanceof Error ? error.message : String(error)}`,
            removedKeys: [],
        }
    }

    if (!onlyExpectedOverridesChanged(lockfileRaw, afterRaw, presentKeys)) {
        const restored = restore(workspacePath, workspaceRaw) && restore(lockfilePath, lockfileRaw)
        return {
            outcome: restored ? 'rolled-back' : 'error',
            reason: restored
                ? '移除后依赖解析结果发生变化（告警快照可能不一致），已整批回滚'
                : '移除后依赖解析结果发生变化，且回滚写盘失败，请检查工作区',
            removedKeys: [],
        }
    }

    return {
        outcome: 'removed',
        reason: 'L2 实证通过：移除后依赖解析结果不变（overrides 段仅少去被删条目，告警快照一致）',
        removedKeys: presentKeys,
        ...(Object.keys(removedComments).length > 0 ? { removedComments } : {}),
    }
}
