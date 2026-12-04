// ci-mirror.ts — `--mirror-ci-scripts` 的镜像计划（纯计算，不执行）。
//
// 分工：`ci-command.ts` 负责命令识别与归一化，`ci-alignment.ts` 负责 workflow 解析与口径比对，
// 本模块只把 workflow 片段转成「可执行命令 + 跳过披露」，执行、超时、取消由验证链统一承担。
import { existsSync, readdirSync, readFileSync, realpathSync, statSync, type Dirent } from 'node:fs'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { parse as parseYaml } from 'yaml'
import type { CiMirrorSkipped } from '@dependfix/core'
import { readPackageScripts } from '../verification/validate-commands'
import {
    MAX_RUN_FRAGMENTS,
    parseWorkflowCommands,
    readWorkflowSources,
    type CiRunFragment,
} from './ci-alignment'
import { parseMirrorInvocation, type MirrorInvocation } from './ci-command'

/** 单次运行最多镜像执行的脚本条数（执行成本受控；超限部分记 `over-limit` 披露）。 */
export const MAX_MIRROR_COMMANDS = 3
/** 跳过量表里单条命令的最大保留长度（执行源仍用 `CiRunFragment.command` 原值）。 */
const MAX_MIRROR_SKIP_COMMAND_LENGTH = 200

/** CI 脚本镜像计划（纯计算，不执行）。 */
export interface CiMirrorPlan {
    /**
     * 可执行命令（归一化为 `pnpm|npm|yarn run <script>`、
     * `pnpm --filter <selector> run <script>` 或 `corepack pnpm@<version> run <script>`；
     * 按 workflow 顺序去重，≤ maxCommands）
     */
    runnable: string[]
    /** 被跳过的片段与原因（已按命令 + 原因去重） */
    skipped: CiMirrorSkipped[]
    /** workflow 无法读取 / 解析失败的原因（此时不做任何镜像） */
    unreadableReason?: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** 单个 JSON 文件大小上限（workspace 内 `package.json` 不可信，防超大文件拖慢解析）。 */
const MAX_PACKAGE_JSON_BYTES = 1024 * 1024
/** workspace 候选目录上限（遍历过程中即截断，不等 pattern 结束）。 */
const MAX_WORKSPACE_DIRS = 200

/** 读取 JSON 对象（缺失 / 解析失败 / 超限 → undefined）。 */
function readJsonObject(path: string): Record<string, unknown> | undefined {
    if (!existsSync(path)) {
        return undefined
    }
    try {
        if (statSync(path).size > MAX_PACKAGE_JSON_BYTES) {
            return undefined
        }
        const value: unknown = JSON.parse(readFileSync(path, 'utf-8'))
        return isRecord(value) ? value : undefined
    } catch {
        return undefined
    }
}

/** 展开 workspace glob 中的一级目录（只支持 `<dir>/*` 与 `<dir>/**`，其余形态跳过）。 */
function expandWorkspaceDir(
    workDir: string,
    pattern: string,
    recursive: boolean,
    out: Set<string>,
    depth = 0,
): void {
    if (depth > 4 || out.size >= MAX_WORKSPACE_DIRS) {
        return
    }
    const dir = join(workDir, pattern)
    let entries: Dirent[]
    try {
        entries = readdirSync(dir, { withFileTypes: true })
    } catch {
        return
    }
    for (const entry of entries) {
        if (out.size >= MAX_WORKSPACE_DIRS) {
            return
        }
        // 不跟随软链（仓库内容不可信，避免环 / 设备文件）
        if (!entry.isDirectory() || entry.name === 'node_modules' || entry.name === '.git') {
            continue
        }
        const child = join(dir, entry.name)
        out.add(child)
        if (recursive) {
            expandWorkspaceDir(workDir, relative(workDir, child), true, out, depth + 1)
        }
    }
}

/**
 * 列出 workspace 候选包目录（根目录 + `pnpm-workspace.yaml#packages` / `package.json#workspaces`）。
 *
 * 只做确定形态展开：精确目录、`<dir>/*`、`<dir>/**`；通配更深 / 排除模式跳过。
 * 结果按目录去重并限 200 个，避免大仓 / 恶意仓库遍历失控。
 */
function listWorkspacePackageDirs(workDir: string): string[] {
    const dirs = new Set<string>([workDir])
    const patterns: string[] = []

    const workspaceFile = join(workDir, 'pnpm-workspace.yaml')
    if (existsSync(workspaceFile)) {
        try {
            const document: unknown = parseYaml(readFileSync(workspaceFile, 'utf-8'))
            if (isRecord(document) && Array.isArray(document.packages)) {
                patterns.push(...document.packages.filter((item): item is string => typeof item === 'string'))
            }
        } catch {
            // 解析失败按「无 workspace 声明」处理：只允许相对路径 selector
        }
    }

    const rootPkg = readJsonObject(join(workDir, 'package.json'))
    const workspaces = rootPkg?.workspaces
    if (Array.isArray(workspaces)) {
        patterns.push(...workspaces.filter((item): item is string => typeof item === 'string'))
    } else if (isRecord(workspaces) && Array.isArray(workspaces.packages)) {
        patterns.push(...workspaces.packages.filter((item): item is string => typeof item === 'string'))
    }

    for (const rawPattern of patterns) {
        const pattern = rawPattern.trim().replace(/^\.\//, '').replace(/\/+$/, '')
        if (pattern.length === 0 || pattern.startsWith('!')) {
            continue
        }
        if (pattern.endsWith('/**')) {
            expandWorkspaceDir(workDir, pattern.slice(0, -3), true, dirs)
        } else if (pattern.endsWith('/*')) {
            expandWorkspaceDir(workDir, pattern.slice(0, -2), false, dirs)
        } else if (!/[*?[\]{}]/.test(pattern)) {
            dirs.add(join(workDir, pattern))
        }
        if (dirs.size >= MAX_WORKSPACE_DIRS) {
            break
        }
    }
    return [...dirs].slice(0, MAX_WORKSPACE_DIRS)
}

/** 把 selector 解析为包目录：相对路径直接定位，包名在 workspace 候选里按 `package.json#name` 精确匹配。 */
function resolveSelectorDir(
    workDir: string,
    selector: string,
    packageDirs: () => string[],
): string | undefined {
    const root = resolve(workDir)
    if (selector.startsWith('./')) {
        const target = resolve(root, selector)
        const rel = relative(root, target)
        if (rel.startsWith('..') || isAbsolute(rel)) {
            return undefined
        }
        const packageJson = join(target, 'package.json')
        if (!existsSync(packageJson)) {
            return undefined
        }
        // 软链可指向仓库外：realpath 后重新做包含性校验（readJsonObject 自身有大小上限）
        try {
            const realRoot = realpathSync(root)
            const realTarget = realpathSync(target)
            const realRel = relative(realRoot, realTarget)
            if (realRel.startsWith('..') || isAbsolute(realRel)) {
                return undefined
            }
        } catch {
            return undefined
        }
        return target
    }
    // 包名（含 @scope/name）：按 package.json#name 精确匹配，避免把 '/' 误判为路径
    for (const dir of packageDirs()) {
        const pkg = readJsonObject(join(dir, 'package.json'))
        if (pkg?.name === selector) {
            return dir
        }
    }
    return undefined
}

/** `working-directory` 是否等价于仓库根（路径 selector 的解析基准）。 */
function isRootWorkingDirectory(value: string): boolean {
    const normalized = value.trim().replace(/\\/g, '/').replace(/\/+$/, '')
    return normalized === '' || normalized === '.' || normalized === './'
}

/** 跳过量表命令截断（只影响披露文本，不影响执行源）。 */
function clipSkipCommand(command: string): string {
    return command.length <= MAX_MIRROR_SKIP_COMMAND_LENGTH
        ? command
        : `${command.slice(0, MAX_MIRROR_SKIP_COMMAND_LENGTH - 1)}…`
}

/**
 * 计算 CI 脚本镜像计划：读取 workflow → 结构化片段 → 归一化 → 脚本存在性校验 → 去重 / 上限。
 *
 * 只消费 `kind === 'unrecognized'` 的片段（默认链已覆盖的语义项与 install 不重复执行）。
 * 可镜像形态（2026-12-03）：根脚本、`pnpm --filter <selector> [run] <script>`（目标包存在该
 * script 时执行）、`corepack pnpm@<version> [run] <script>`（保留版本钉定）。
 * 不能归一化为受支持形态的片段、selector / 脚本无法定位的片段分别记 `unsupported-command` /
 * `script-not-found`，超出上限的可执行候选记 `over-limit`——全部披露，不静默丢弃。
 *
 * 本函数不执行任何命令；执行、超时、取消与基线归因由验证链统一承担。
 */
export function planCiMirrorCommands(
    workDir: string,
    options: { maxCommands?: number } = {},
): CiMirrorPlan {
    const maxCommands = options.maxCommands ?? MAX_MIRROR_COMMANDS
    const sourceResult = readWorkflowSources(workDir)
    if (!sourceResult.ok) {
        return { runnable: [], skipped: [], unreadableReason: sourceResult.reason }
    }

    const fragments: CiRunFragment[] = []
    for (const source of sourceResult.sources) {
        const parsed = parseWorkflowCommands(source.path, source.content, { collectRunFragments: true })
        if (!parsed.ok) {
            // 与口径比对同口径：任一文件不可解析 ⇒ 整体降级，不拿半个 CI 配置执行脚本
            return { runnable: [], skipped: [], unreadableReason: parsed.reason }
        }
        if (parsed.runFragmentsTruncated) {
            // 不静默截断：片段超上限时整体放弃镜像（宁可少跑，不可漏判「哪些脚本已被考虑」）
            return {
                runnable: [],
                skipped: [],
                unreadableReason: `workflow 命令片段数量超出镜像解析上限（${MAX_RUN_FRAGMENTS}，${source.path}）`,
            }
        }
        fragments.push(...parsed.runFragments)
    }

    const scripts = readPackageScripts(workDir) ?? {}
    let packageDirs: string[] | undefined
    const scriptsCache = new Map<string, Record<string, string> | undefined>()
    const targetScripts = (target: MirrorInvocation): Record<string, string> | undefined => {
        if (target.selector === undefined) {
            return scripts
        }
        const dir = resolveSelectorDir(workDir, target.selector, () => {
            packageDirs ??= listWorkspacePackageDirs(workDir)
            return packageDirs
        })
        if (!dir) {
            return undefined
        }
        if (!scriptsCache.has(dir)) {
            scriptsCache.set(dir, readPackageScripts(dir))
        }
        return scriptsCache.get(dir)
    }
    const runnable: string[] = []
    const skipped: CiMirrorSkipped[] = []
    const seenCommands = new Set<string>()
    const seenSkips = new Set<string>()
    const addSkip = (command: string, reason: CiMirrorSkipped['reason']): void => {
        const clipped = clipSkipCommand(command)
        const key = `${reason}\u0000${clipped}`
        if (seenSkips.has(key)) {
            return
        }
        seenSkips.add(key)
        skipped.push({ command: clipped, reason })
    }

    for (const fragment of fragments) {
        if (fragment.kind !== 'unrecognized') {
            continue
        }
        const target = parseMirrorInvocation(fragment.command)
        if (!target) {
            addSkip(fragment.command, 'unsupported-command')
            continue
        }
        // 镜像固定从仓库根执行；CI 步骤的 cwd 非根时执行语义不同，不猜测（路径 / 根脚本一视同仁）
        if (fragment.workingDirectory !== undefined && !isRootWorkingDirectory(fragment.workingDirectory)) {
            addSkip(fragment.command, 'unsupported-command')
            continue
        }
        const availableScripts = targetScripts(target)
        // selector 无法定位（包名不在 workspace / 路径不存在）与脚本缺失同口径：
        // 执行计划无法证实目标脚本存在，不猜测执行
        if (!availableScripts || !Object.hasOwn(availableScripts, target.script) || !availableScripts[target.script]) {
            addSkip(fragment.command, 'script-not-found')
            continue
        }
        const command = target.command
        if (seenCommands.has(command)) {
            continue
        }
        seenCommands.add(command)
        if (runnable.length >= maxCommands) {
            addSkip(command, 'over-limit')
            continue
        }
        runnable.push(command)
    }

    return { runnable, skipped }
}
