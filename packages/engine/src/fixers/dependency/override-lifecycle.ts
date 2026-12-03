// override-lifecycle.ts — 安全驱动 pnpm overrides 的冗余判定（L0：只读 lockfile）。
//
// 背景（docs/design/modules/dependency-fixer-evolution.md §12.3 / §12.18）：
// 安全修复写入的 overrides 只增不删，告警关闭后父级已升级或大版本线退出，条目仍长期留在
// `pnpm-workspace.yaml`，provenance 随之丢失。本模块用 lockfile 现状判定「移除后解析结果不会
// 改变」的候选，实际删除与回滚由 `override-lifecycle-io.ts` 在 L2 实证后执行。
//
// 判据（保守，宁可保留）：
// - `pkg@selector`：lockfile 已无该大版本线实例 → 候选；该线实例全部满足 override 值 → 候选
// - `pkg`：lockfile 无实例，或全部实例满足 override 值 → 候选
// - `parent>child`：lockfile 中已无 parent 依赖 child 的实例 → 候选
// - 功能性 pin（显式清单 / 精确版本 pin / 非标准范围）一律保留，不参与过期判定
import { valid, validRange, satisfies } from 'semver'
import YAML from 'yaml'
import { parseWorkspaceDocument, readOverridesSection } from './workspace-yaml'

/**
 * 功能性 pin 默认清单：这些条目用于版本对齐 / 构建链形态，而不是安全补丁；
 * 即使 lockfile 现状看似「已满足」，也不得作为冗余删除候选。
 *
 * 支持包名（`vite`）与完整 override key（`vitepress>vite`）。
 */
export const DEFAULT_FUNCTIONAL_PINS: readonly string[] = [
    '@nuxt/kit',
    '@vitest/mocker',
    'esbuild',
    'vite',
    'vitepress>vite',
    'vitest',
]

/** 单条 override 的生命周期结论。 */
export interface OverrideLifecycleEntry {
    /** pnpm overrides 的 key（原样，如 `brace-expansion@1` / `vitepress>vite`） */
    key: string
    /** override 的值（原样，如 `^1.1.21`） */
    value: string
    status: 'removable' | 'kept'
    /** 判定理由（报告逐条展示） */
    reason: string
}

/** 只读判定结果。 */
export interface OverrideLifecycleReport {
    ok: boolean
    /** 无法解析时的原因（此时 entries 为空） */
    error?: string
    entries: OverrideLifecycleEntry[]
    /** `status === 'removable'` 的子集（L2 试删输入） */
    removable: OverrideLifecycleEntry[]
}

interface LockfileIndex {
    /** 包名 → lockfile 中出现的版本（去重） */
    versions: Map<string, string[]>
    /** 父级包名 → 其快照声明过的子依赖名 */
    parentDependencies: Map<string, Set<string>>
}

const splitPackageKey = (key: string): { name: string, version: string } | undefined => {
    const match = /^(@[^/]+\/[^@]+|[^@]+)@(.+)$/.exec(key)
    if (!match) {
        return undefined
    }
    const version = match[2]!.split('(')[0]!.trim()
    return { name: match[1]!, version }
}

const addVersion = (index: Map<string, string[]>, name: string, version: string): void => {
    const existing = index.get(name)
    if (existing) {
        if (!existing.includes(version)) {
            existing.push(version)
        }
        return
    }
    index.set(name, [version])
}

const addDependencyEdge = (index: Map<string, Set<string>>, parent: string, child: string): void => {
    const existing = index.get(parent)
    if (existing) {
        existing.add(child)
        return
    }
    index.set(parent, new Set([child]))
}

/** 解析 lockfile 的包版本与父级依赖边（v9 `packages` + `snapshots`）。 */
export function parseLockfileIndex(lockfileRaw: string): { ok: true, index: LockfileIndex } | { ok: false, reason: string } {
    let parsed: unknown
    try {
        parsed = YAML.parse(lockfileRaw)
    } catch (error: unknown) {
        return { ok: false, reason: `pnpm-lock.yaml 解析失败：${error instanceof Error ? error.message : String(error)}` }
    }
    if (parsed === null || typeof parsed !== 'object') {
        return { ok: false, reason: 'pnpm-lock.yaml 顶层不是映射，无法判定 overrides 生命周期' }
    }
    const doc = parsed as { packages?: unknown, snapshots?: unknown }
    const versions = new Map<string, string[]>()
    const parentDependencies = new Map<string, Set<string>>()

    if (doc.packages && typeof doc.packages === 'object') {
        for (const key of Object.keys(doc.packages as Record<string, unknown>)) {
            const parsedKey = splitPackageKey(key)
            if (parsedKey) {
                addVersion(versions, parsedKey.name, parsedKey.version)
            }
        }
    }
    if (doc.snapshots && typeof doc.snapshots === 'object') {
        for (const [key, value] of Object.entries(doc.snapshots as Record<string, unknown>)) {
            const parsedKey = splitPackageKey(key)
            if (!parsedKey || value === null || typeof value !== 'object') {
                continue
            }
            // packages 可能缺失（老 lockfile），snapshots 的键同样携带版本
            addVersion(versions, parsedKey.name, parsedKey.version)
            const snapshot = value as {
                dependencies?: Record<string, unknown>
                optionalDependencies?: Record<string, unknown>
                peerDependencies?: Record<string, unknown>
            }
            for (const group of [snapshot.dependencies, snapshot.optionalDependencies, snapshot.peerDependencies]) {
                if (!group) {
                    continue
                }
                for (const child of Object.keys(group)) {
                    addDependencyEdge(parentDependencies, parsedKey.name, child)
                }
            }
        }
    }
    if (versions.size === 0) {
        return { ok: false, reason: 'pnpm-lock.yaml 中没有任何包实例，跳过 overrides 生命周期判定' }
    }
    return { ok: true, index: { versions, parentDependencies } }
}

/** 从 selector（`3` / `^1` / `>=2.1.0`）提取大版本号；无法提取返回 -1。 */
export function selectorMajor(selector: string): number {
    const match = /^(?:\^|~|>=|>|<=|<|=)?\s*(\d+)(?:\.|$)/.exec(selector.trim())
    return match ? Number.parseInt(match[1]!, 10) : -1
}

interface OverrideKeyParts {
    kind: 'direct' | 'path'
    packageName: string
    selector?: string
    child?: string
}

/** 拆解 override key：`pkg` / `pkg@selector` / `parent>child`。 */
export function parseOverrideKey(key: string): OverrideKeyParts | undefined {
    const arrow = key.indexOf('>')
    if (arrow >= 0) {
        const parent = key.slice(0, arrow).trim()
        const child = key.slice(arrow + 1).trim()
        if (!parent || !child) {
            return undefined
        }
        return { kind: 'path', packageName: parent, child }
    }
    const at = key.lastIndexOf('@')
    if (at > 0) {
        return { kind: 'direct', packageName: key.slice(0, at).trim(), selector: key.slice(at + 1).trim() }
    }
    return { kind: 'direct', packageName: key.trim() }
}

const isFunctionalPin = (key: string, packageName: string, functionalPins: readonly string[]): boolean => (
    functionalPins.includes(key) || functionalPins.includes(packageName)
)

const kept = (key: string, value: string, reason: string): OverrideLifecycleEntry => ({
    key,
    value,
    status: 'kept',
    reason,
})

const removable = (key: string, value: string, reason: string): OverrideLifecycleEntry => ({
    key,
    value,
    status: 'removable',
    reason,
})

/**
 * 只读判定 overrides 的冗余候选（L0）。
 *
 * @param input.workspaceRaw `pnpm-workspace.yaml` 原文
 * @param input.lockfileRaw `pnpm-lock.yaml` 原文
 * @param input.functionalPins 追加的功能性 pin（与 {@link DEFAULT_FUNCTIONAL_PINS} 合并）
 */
export function analyzeOverrideLifecycle(input: {
    workspaceRaw: string
    lockfileRaw: string
    functionalPins?: readonly string[]
}): OverrideLifecycleReport {
    const parsed = parseWorkspaceDocument(input.workspaceRaw)
    if (!parsed.ok) {
        return { ok: false, error: parsed.reason, entries: [], removable: [] }
    }
    const overrides = readOverridesSection(parsed.doc)
    if (overrides === null) {
        return { ok: false, error: 'overrides 不是映射形态或含非标量键值，跳过生命周期判定', entries: [], removable: [] }
    }
    const lockfile = parseLockfileIndex(input.lockfileRaw)
    if (!lockfile.ok) {
        return { ok: false, error: lockfile.reason, entries: [], removable: [] }
    }
    const functionalPins = [...DEFAULT_FUNCTIONAL_PINS, ...(input.functionalPins ?? [])]
    const entries = Object.entries(overrides).map(([key, value]) => evaluateEntry(key, value, lockfile.index, functionalPins))
    return {
        ok: true,
        entries,
        removable: entries.filter((entry) => entry.status === 'removable'),
    }
}

function evaluateEntry(
    key: string,
    value: string,
    index: LockfileIndex,
    functionalPins: readonly string[],
): OverrideLifecycleEntry {
    const parts = parseOverrideKey(key)
    if (!parts) {
        return kept(key, value, '无法解析 override key，保持原状')
    }
    if (isFunctionalPin(key, parts.packageName, functionalPins)) {
        return kept(key, value, '功能性 pin（版本对齐 / 构建链形态），不参与过期判定')
    }
    if (parts.kind === 'path') {
        return evaluatePathEntry(key, value, parts, index)
    }
    return evaluateDirectEntry(key, value, parts, index)
}

function evaluatePathEntry(
    key: string,
    value: string,
    parts: OverrideKeyParts,
    index: LockfileIndex,
): OverrideLifecycleEntry {
    const children = index.parentDependencies.get(parts.packageName)
    if (!children || !children.has(parts.child!)) {
        return removable(key, value, 'lockfile 中已无父级依赖该子包（父级关系已消失）')
    }
    return kept(key, value, '父级仍依赖该子包，路径级覆盖可能仍生效')
}

function evaluateDirectEntry(
    key: string,
    value: string,
    parts: OverrideKeyParts,
    index: LockfileIndex,
): OverrideLifecycleEntry {
    if (!validRange(value)) {
        return kept(key, value, `非标准 semver 范围（${value}），保持原状`)
    }
    if (valid(value)) {
        return kept(key, value, '精确版本 pin（无范围语义），不参与过期判定')
    }
    const versions = index.versions.get(parts.packageName) ?? []
    if (versions.length === 0) {
        return removable(key, value, 'lockfile 中已无该包实例（依赖线已退出）')
    }
    const major = parts.selector === undefined ? -1 : selectorMajor(parts.selector)
    const scoped = major >= 0 ? versions.filter((version) => Number.parseInt(version.split('.')[0] ?? '', 10) === major) : versions
    if (scoped.length === 0) {
        return removable(key, value, `lockfile 中已无 ${parts.selector} 大版本线实例`)
    }
    const below = scoped.filter((version) => !satisfies(version, value))
    if (below.length === 0) {
        return removable(key, value, `该范围内全部锁定实例已满足 ${value}，覆盖不再改变解析结果`)
    }
    return kept(key, value, `仍有 ${below.length} 个实例低于 ${value}（${below.slice(0, 3).join(', ')}）`)
}
