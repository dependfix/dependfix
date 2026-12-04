// ci-command.ts — workflow `run` 片段识别与可镜像调用归一化（engine 内部模块）。
//
// 分工：本模块只做纯字符串识别，不读盘、不出网；
// `ci-alignment.ts` 负责 workflow 解析与口径比对，`ci-mirror.ts` 负责镜像计划。
// `classifyCommandFragment` 经 `ci-alignment.ts` 转出，保持既有公开入口不变。
import type { VerifyCommandCategory } from '@dependfix/core'

/** 与默认验证链一致的四个语义项（install 等准备类命令不参与比对）。 */
const SCRIPT_CATEGORY: Record<string, VerifyCommandCategory> = {
    lint: 'lint',
    eslint: 'lint',
    build: 'build',
    typecheck: 'typecheck',
    'type-check': 'typecheck',
    test: 'test',
}

/** 直接调用二进制（不经包管理器脚本）时的语义项。 */
const BINARY_CATEGORY: Record<string, VerifyCommandCategory> = {
    eslint: 'lint',
    tsc: 'typecheck',
    vitest: 'test',
    jest: 'test',
}

const PACKAGE_MANAGERS = new Set(['pnpm', 'npm', 'yarn'])

/**
 * 包管理器的非脚本子命令：命中即忽略（不是验证语义项），避免 `pnpm install` /
 * `pnpm audit` 等被误标为「未识别命令」。
 */
const PM_NON_SCRIPT_SUBCOMMANDS = new Set([
    'install', 'i', 'ci', 'add', 'remove', 'rm', 'uninstall', 'update', 'up', 'upgrade',
    'outdated', 'why', 'list', 'ls', 'exec', 'dlx', 'create', 'init', 'link', 'unlink',
    'prune', 'dedupe', 'store', 'config', 'setup', 'patch', 'patch-commit', 'publish',
    'pack', 'deploy', 'licenses', 'audit', 'bin', 'root', 'help', 'import', 'rebuild',
    'recursive', 'run-script', '-v', '--version', '-h', '--help',
])

/** 取值为独立 token 的参数（解析脚本名时连同其值一起跳过）。 */
const FLAGS_WITH_VALUE = new Set([
    '--filter', '-F', '--filter-prod', '--dir', '-C', '--prefix', '--workspace', '-w', '--reporter',
])

// 命令识别
// ---------------------------------------------------------------------------

type FragmentClassification =
    | { kind: 'category', category: VerifyCommandCategory }
    | { kind: 'install' }
    | { kind: 'ignore' }
    | { kind: 'unrecognized', command: string }

/** 折叠空白并去掉包裹引号（workflow 里 `run: "pnpm lint"` 等形态）。 */
function normalizeFragment(fragment: string): string {
    return fragment.trim().replace(/\s+/g, ' ').replace(/^['"]|['"]$/g, '').trim()
}

/** 把 `run` 脚本拆成可独立识别的命令片段（换行 / `&&` / `||` / `;`）。 */
export function splitScriptFragments(script: string): string[] {
    return script
        .split(/\r?\n/)
        .flatMap((line) => line.split(/&&|\|\||;/))
        .map(normalizeFragment)
        .filter((fragment) => fragment.length > 0)
}

/** 从包管理器参数中取脚本名（兼容 `pnpm run x` / `pnpm -r x` / `pnpm --filter p x run x`）。 */
function extractScriptName(args: string[]): string | undefined {
    const runIndex = args.findIndex((token) => token === 'run' || token === 'run-script')
    if (runIndex >= 0) {
        return args[runIndex + 1]
    }
    let index = 0
    while (index < args.length) {
        const token = args[index]
        if (FLAGS_WITH_VALUE.has(token)) {
            index += 2
            continue
        }
        if (token.startsWith('-')) {
            index += 1
            continue
        }
        return token
    }
    return undefined
}

/** 识别单个命令片段（导出以便单测锁定口径）。 */
export function classifyCommandFragment(fragment: string): FragmentClassification {
    const normalized = normalizeFragment(fragment)
    if (normalized.length === 0) {
        return { kind: 'ignore' }
    }
    // 去掉前置环境变量赋值（`CI=1 pnpm test`）
    const tokens = normalized
        .split(' ')
        .filter((token) => !/^[A-Za-z_][A-Za-z0-9_]*=/.test(token))
    if (tokens.length === 0) {
        return { kind: 'ignore' }
    }
    let head = tokens[0].replace(/^\.\/node_modules\/\.bin\//, '')
    let args = tokens.slice(1)
    // `corepack pnpm@<version> …` 与 pnpm 同语义
    if (head === 'corepack' && args[0]?.startsWith('pnpm')) {
        head = 'pnpm'
        args = args.slice(1)
    }
    if (PACKAGE_MANAGERS.has(head)) {
        const script = extractScriptName(args)
        if (!script) {
            return { kind: 'ignore' }
        }
        if (script === 'install' || script === 'ci' || script === 'i') {
            return { kind: 'install' }
        }
        if (PM_NON_SCRIPT_SUBCOMMANDS.has(script)) {
            return { kind: 'ignore' }
        }
        const category = SCRIPT_CATEGORY[script]
        return category
            ? { kind: 'category', category }
            : { kind: 'unrecognized', command: normalized }
    }
    if (head === 'npx') {
        const binary = args.find((token) => !token.startsWith('-'))
        const category = binary ? BINARY_CATEGORY[binary] : undefined
        return category ? { kind: 'category', category } : { kind: 'ignore' }
    }
    const category = BINARY_CATEGORY[head]
    return category ? { kind: 'category', category } : { kind: 'ignore' }
}

/**
 * 把片段归一化为「包管理器 + 脚本名 + 是否单一形态」。
 *
 * 单一形态 = `pnpm|npm|yarn [run|run-script] <script>`，且**无**环境变量赋值 /
 * corepack 版本钉定 / 任何 flag / 脚本名后的额外参数。非单一形态仍返回可解析的脚本名
 * （供语义项归类判定「默认链是否等价覆盖」），由调用方决定披露口径。
 */
interface PackageManagerInvocation {
    packageManager: string
    script: string
    plain: boolean
}

function parsePackageManagerInvocation(fragment: string): PackageManagerInvocation | undefined {
    const normalized = normalizeFragment(fragment)
    const rawTokens = normalized.split(' ')
    const hasEnvAssignment = rawTokens.some((token) => /^[A-Za-z_][A-Za-z0-9_]*=/.test(token))
    const tokens = rawTokens.filter((token) => token.length > 0 && !/^[A-Za-z_][A-Za-z0-9_]*=/.test(token))
    if (tokens.length < 2) {
        return undefined
    }
    let head = tokens[0].replace(/^\.\/node_modules\/\.bin\//, '')
    let args = tokens.slice(1)
    let corepackPinned = false
    if (head === 'corepack' && args[0]?.startsWith('pnpm')) {
        // `corepack pnpm@<version>` 与裸 pnpm 不同（版本钉定改变解析 / 安装行为）→ 不归一化
        corepackPinned = args[0] !== 'pnpm'
        head = 'pnpm'
        args = args.slice(1)
    }
    if (!PACKAGE_MANAGERS.has(head)) {
        return undefined
    }
    const scriptArgs = args[0] === 'run' || args[0] === 'run-script' ? args.slice(1) : args
    const script = scriptArgs[0]
    if (!script) {
        return undefined
    }
    const plain = !hasEnvAssignment && !corepackPinned
        && scriptArgs.length === 1
        && !args.some((token) => token.startsWith('-'))
    return { packageManager: head, script, plain }
}

/** 判断片段是否为「单一形态」的包管理器脚本调用（供语义项归类判定默认链等价覆盖）。 */
export function isPlainPackageManagerScript(fragment: string): boolean {
    return parsePackageManagerInvocation(fragment)?.plain === true
}

/** 可镜像的脚本调用（归一化命令 + 目标脚本 + 可选的 workspace selector）。 */
export interface MirrorInvocation {
    /** 归一化后的可执行命令（selector / corepack 版本钉定保留） */
    command: string
    script: string
    /** `--filter <selector>` 的目标（仓库根调用时为 undefined） */
    selector?: string
}

/** 脚本名形态（与既有镜像口径一致）。 */
const SCRIPT_NAME_RE = /^[A-Za-z][A-Za-z0-9:_-]*$/

/** corepack 版本钉定形态（`pnpm@9` / `pnpm@9.15.0` / 预发布）。 */
const COREPACK_PNPM_RE = /^pnpm@\d+(?:\.\d+){0,2}(?:-[0-9A-Za-z.-]+)?$/

/** 包名 selector（含作用域）：pnpm `--filter @scope/name` 的文档化精确形态。 */
const SELECTOR_NAME_RE = /^(?:@[A-Za-z0-9][A-Za-z0-9._-]*\/)?[A-Za-z0-9][A-Za-z0-9._-]*$/

/**
 * 路径 selector 严格白名单（pnpm 文档化为 `./<glob>`；这里只接受无通配的相对路径）。
 *
 * 禁止 shell 元字符（`$` / 反引号 / `&` / `|` / `;` / 引号 / 括号 / 空白）——
 * 归一命令经 `shell: true` 执行，selector 必须是无歧义的字面量。
 */
const SELECTOR_PATH_RE = /^\.\/[A-Za-z0-9._@/-]+$/

/** install 类与非脚本子命令不进入镜像（与 classifyCommandFragment 同口径）。 */
function isNonScriptSubcommand(script: string): boolean {
    return script === 'install' || script === 'ci' || script === 'i' || PM_NON_SCRIPT_SUBCOMMANDS.has(script)
}

/**
 * filter selector 只接受可确定定位的两种形态：
 * - 包名（含 `@scope/name`）：按 `package.json#name` 精确匹配；
 * - `./` 前缀的相对目录路径：只允许字面量字符，禁止 `..` 段与 shell 元字符。
 *
 * 通配 / 正则 / 排除 / 依赖图选择器（`*`、`!`、`...`、`{}` 等）与裸相对路径 `.` / `packages/x`
 * 语义不确定（pnpm 会按名称模式解析），一律不执行并披露。
 */
function isResolvableSelectorShape(selector: string): boolean {
    if (selector.length === 0 || selector.length > 200) {
        return false
    }
    if (SELECTOR_PATH_RE.test(selector)) {
        return !selector.slice(2).split('/').includes('..')
    }
    return SELECTOR_NAME_RE.test(selector)
}

/**
 * 把片段归一化为可镜像的脚本调用。
 *
 * 支持三种确定形态（2026-12-03）：
 * - `pnpm|npm|yarn [run|run-script] <script>`（既有单一形态）
 * - `pnpm --filter <selector> [run] <script>`（selector 保留在归一命令中）
 * - `corepack pnpm@<version> [run] <script>`（版本钉定保留）
 *
 * 其余形态（多 flag / 递归 / 环境变量前缀 / 脚本名后额外参数 / 非法版本）不执行，
 * 由调用方记为 `unsupported-command` 披露。
 */
export function parseMirrorInvocation(fragment: string): MirrorInvocation | undefined {
    const normalized = normalizeFragment(fragment)
    const rawTokens = normalized.split(' ').filter((token) => token.length > 0)
    if (rawTokens.length < 2) {
        return undefined
    }
    // 前置 env 赋值会改变脚本语义（且可能注入凭据 / 覆盖 PATH）→ 不执行
    if (rawTokens.some((token) => /^[A-Za-z_][A-Za-z0-9_]*=/.test(token))) {
        return undefined
    }
    const head = rawTokens[0].replace(/^\.\/node_modules\/\.bin\//, '')

    if (head === 'corepack') {
        const pin = rawTokens[1]
        if (!pin || !COREPACK_PNPM_RE.test(pin)) {
            return undefined
        }
        const rest = rawTokens.slice(2)
        const scriptArgs = rest[0] === 'run' || rest[0] === 'run-script' ? rest.slice(1) : rest
        if (scriptArgs.length !== 1) {
            return undefined
        }
        const script = scriptArgs[0]
        if (!SCRIPT_NAME_RE.test(script) || isNonScriptSubcommand(script)) {
            return undefined
        }
        return { command: `corepack ${pin} run ${script}`, script }
    }

    if (!PACKAGE_MANAGERS.has(head)) {
        return undefined
    }

    let selector: string | undefined
    let script: string | undefined
    let index = 1
    while (index < rawTokens.length) {
        const token = rawTokens[index]
        if (token === '--filter' || token === '-F' || token.startsWith('--filter=')) {
            if (selector !== undefined || head !== 'pnpm') {
                return undefined
            }
            selector = token.startsWith('--filter=') ? token.slice('--filter='.length) : rawTokens[index + 1]
            if (!selector) {
                return undefined
            }
            index += token.startsWith('--filter=') ? 1 : 2
            continue
        }
        if (token.startsWith('-')) {
            // `-r` / `--if-present` / 任意 flag 都改变执行面，不猜测意图
            return undefined
        }
        if (token === 'run' || token === 'run-script') {
            if (script !== undefined || index + 2 !== rawTokens.length) {
                return undefined
            }
            script = rawTokens[index + 1]
            index += 2
            continue
        }
        if (script !== undefined) {
            return undefined
        }
        script = token
        index += 1
    }
    if (script === undefined || !SCRIPT_NAME_RE.test(script) || isNonScriptSubcommand(script)) {
        return undefined
    }
    if (selector !== undefined) {
        if (!isResolvableSelectorShape(selector)) {
            return undefined
        }
        return { command: `pnpm --filter ${selector} run ${script}`, script, selector }
    }
    return { command: `${head} run ${script}`, script }
}
