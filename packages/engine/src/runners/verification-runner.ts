import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseDurationMs } from '@dependfix/core'
import { buildAuditProxyEnv, getActiveEgressAudit, getEgressProxyUrl, isRunEgressAuditDisabled } from './egress-audit'
import {
    startNetworkAudit,
    extractUrlsFromOutput,
    type NetworkAudit,
    type NetworkAuditEntry,
} from './network-audit'
import {
    getAbortReason,
    isAbortRequested,
    killProcessTree,
    STREAM_CLOSE_GRACE_MS,
    trackChildProcess,
    untrackChildProcess,
} from './process-control'
import { resolveAuditNoProxyHosts, sanitizeCommandEnv } from './env-hardening'
import { sanitizeOutput } from './output-sanitizer'
import { discoverRegistryHosts } from './registry-discovery'
import { buildRedirectAuditEntries, discoverTarballRedirectHosts } from './tarball-redirect-discovery'

export { sanitizeOutput } from './output-sanitizer'

/**
 * 单条命令的执行结果
 */
export interface CommandResult {
    /** 执行的命令文本 */
    command: string
    /** 退出码（0 = 成功；-1 = 启动失败或超时被杀） */
    exitCode: number
    /** 执行耗时（毫秒） */
    durationMs: number
    /** 是否因超时被中止（默认 false） */
    timedOut?: boolean
    /** 超时兜底落定时是否未能确认直接子进程已退出 */
    terminationUnconfirmed?: boolean
    /** 本次实际生效的单命令超时上限（毫秒；超时披露与预算缺口计算用） */
    timeoutMs?: number
    /**
     * 该命令是否被 **OOM 杀死**（命令级；与运行级 cgroup `oomKilled` 分层）。
     *
     * 判据：非本次超时 / 取消 / 成功（`exitCode !== 0`），且 `SIGKILL` / 退出码 137 /
     * 堆错误文本三选一命中。
     * 命令级 OOM 常发生在 `completed` 运行里，报告与平台须按命令级披露，不得写成运行 OOM 终止。
     */
    oomKilled?: boolean
    /** stdout 摘要（截断到 200 行，已脱敏） */
    stdout: string
    /** stderr 摘要（截断到 200 行，已脱敏） */
    stderr: string
}

/**
 * 堆内存耗尽特征（V8 在堆上限触发时先打印这些文本，随后进程被 abort / 非零退出）。
 *
 * 与 `SIGKILL` / 137 并列：cgroup OOM 杀进程不留文本，堆 OOM 留文本但退出码常为 1 / 134。
 */
const HEAP_OOM_PATTERN = /JavaScript heap out of memory|Reached heap limit/i

/** 命令级 OOM 判定输入（便于单测直接构造三态）。 */
export interface CommandOomInput {
    exitCode: number
    /** 子进程退出信号（`cp.on('exit', (code, signal))`） */
    signal?: NodeJS.Signals | null
    timedOut?: boolean
    /** 本次运行是否已请求取消（取消杀进程不算 OOM） */
    aborted?: boolean
    /** 命令输出（stdout + stderr，已捕获的原文即可） */
    output?: string
}

/**
 * 判定单条命令是否被 OOM 杀死（命令级）。
 *
 * 只认三类信号，且**排除**本次运行主动发起的超时与取消（那两类由 `timedOut` / 取消语义承载，
 * 不得混记为 OOM）。三者是并列判据而非同时成立：cgroup OOM 只有 `SIGKILL` / 137，
 * 堆 OOM 只有文本。
 */
export function isCommandOomKilled(input: CommandOomInput): boolean {
    // 成功命令不算 OOM：命令内部子进程 OOM 后被工具重试成功时，输出里仍可能留堆错误文本
    if (input.timedOut === true || input.aborted === true || input.exitCode === 0) {
        return false
    }
    if (input.signal === 'SIGKILL' || input.exitCode === 137) {
        return true
    }
    return HEAP_OOM_PATTERN.test(input.output ?? '')
}

/**
 * 验证执行参数
 */
export interface VerificationParams {
    /** 工作目录 */
    workDir: string
    /**
     * 要执行的命令序列。
     * 默认: `buildDefaultVerifyCommands(workDir)`——基线链
     * `pnpm install --frozen-lockfile` → `pnpm lint` → `pnpm build` → `pnpm typecheck` → `pnpm test`，
     * 目标仓库根级存在 `nuxt.config.*` 且 `nuxt` 主版本 ≥ 3 时在 install 之后插入 `pnpm exec nuxt prepare`。
     */
    commands?: string[]
    /**
     * 单命令超时（毫秒），超时中止该命令并终止其进程树。
     * 默认 10 分钟（恶意死循环脚本超时中止，防长时间占用）；
     * 未显式提供时读取 `DEPENDFIX_VERIFY_TIMEOUT_MS`（10s-30min，越界回退默认）。
     */
    commandTimeoutMs?: number
    /**
     * 关闭执行期网络外联审计（默认开启）。
     * 审计记录命令输出中的外联 URL + 注入本地审计代理捕获尊重代理的工具外联；
     * 仅当环境无既有代理时注入（覆盖用户代理会破坏其网络行为）。
     */
    networkAuditDisabled?: boolean
    /**
     * 遇首个失败命令后是否立即停止（默认 true，保持修复后验证的短路语义）。
     * 修复前基线采样传 false：完整执行整条链并逐段记录，避免 install 失败遮蔽
     * test 的既有失败（nest-template 形态）。
     */
    stopOnFailure?: boolean
    /**
     * 失败后立即停止的**附加谓词**（与 `stopOnFailure` 并列，命中即短路）。
     *
     * 修复前基线采样传安装命令判定：安装失败时后续命令必然同因失败（同一工作区、同一
     * lockfile），继续跑只是烧预算且不产生新读数。非安装命令失败仍继续执行，
     * 保留「install 红不遮蔽 test 红」的独立结论。
     */
    stopOnFailureWhen?: (command: string) => boolean
    /**
     * 每条命令启动前回调（用于日志留痕：[verify] running ...；运行级超时后可据此定位在跑命令）。
     */
    onCommandStart?: (command: string, timeoutMs: number) => void
    /** 每条命令结束后回调（含失败 / 超时；与 onCommandStart 配对，避免把已完成命令误读为在跑） */
    onCommandEnd?: (event: { command: string, timeoutMs: number, exitCode: number, timedOut: boolean }) => void
}

/**
 * 验证执行结果
 */
export interface VerificationResult {
    /** 所有命令是否全部成功 */
    success: boolean
    /** 每条命令的详细结果 */
    commandResults: CommandResult[]
    /** 失败的命令（仅 success=false 时填充） */
    failedCommand?: string
    /** 失败详情（仅 success=false 时填充） */
    failure?: string
    /** 执行期网络外联记录（审计开启时；空数组 = 无外联或未捕获到） */
    networkAudit?: NetworkAuditEntry[]
    /** 非白名单外联违规（deny-by-default 拦截记录；空数组 = 无违规或审计关闭） */
    networkViolations?: NetworkAuditEntry[]
}

/**
 * 默认验证命令链（**唯一事实源**——app 层经此导入，消除此前的双副本漂移）。
 *
 * **顺序** install → lint → build → typecheck → test：
 * - 便宜且失败信息明确的命令靠前，先失败可快速短路；test 置于最后（通常是链中最慢一步）。
 * - typecheck 必须排在 build 之后：workspace 包的 `tsc` 依赖前置包已发射的 `dist` 声明
 *   （实测移出 `packages/{core,engine,cli}/dist` 后 `pnpm --filter @dependfix/platform typecheck`
 *   报大量 `TS2307 Cannot find module`）。
 * - typecheck 排在 test 之前：类型错误优先于测试运行短路；修复前基线使用
 *   完整链（`stopOnFailure:false`），非安装命令失败不再受首失败前缀覆盖。
 *
 * **为何纳入 typecheck**：改动前的四条命令互不重叠地都不做类型检查——lint 只跑规则
 * （类型解析失败通常降级为规则告警而非错误）、tsdown 的 `dts` 只发射声明、vitest 走 esbuild
 * 转译。实证：消费方 `nodemailer.Transporter` 在依赖升到 10.x 后不再存在（TS2503），
 * 而 install / lint / build / test 四条全绿——类型面破坏被判 `verificationPassed = true`
 * 并交付成 PR，直到目标仓库 CI 才红。**边界**：`"build": "tsc"` 形态的仓库 build 本身即
 * 类型检查，此时本命令为冗余（只增耗时，无害），并非新增防线。
 *
 * **为何纳入 test**：仅 install/lint/build 的矩阵无法捕获「lint/build 通过但测试无法运行或失败」
 * 的破坏。实证：目标仓库把 `decode-uri-component` 升到纯 ESM 版本后，CJS 消费方
 * `query-string@7.1.3` 在 Jest 下无法加载该模块（`SyntaxError: Unexpected token 'export'`），
 * 而 install / lint / build 三条全绿——坏修复被交付成 PR。
 *
 * 无 `typecheck` / `test` 脚本的仓库由 `validateVerifyCommands` 跳过并记 `SCRIPT_NOT_FOUND` 审计，
 * 不会误伤未配置对应脚本的仓库。
 *
 * **已知边界**：脚本语义不实（如 `"typecheck": "tsc --noEmit || true"`）无法机检；
 * 「typecheck / test 长期为红」的仓库由命令级既有失败基线豁免；基线完整链采样全部命令
 * （`sampleVerificationBaseline` 传 `stopOnFailure:false`），**安装命令失败除外**——
 * 其后命令不再采样并记 `install-baseline-failed` 未采样（见 `BASELINE_SKIP_REASONS`）；
 * 修复后验证仍首失败即停；
 * 框架类仓库（如 Nuxt）需要的 `nuxt prepare` 之类前置步骤由
 * `buildDefaultVerifyCommands(workDir)` 按仓库文件探测插入（见下），其它未知前置仍走
 * `--commands` / 平台 `verifyCommands` / action `commands` 逃生舱。
 *
 * 本数组是**基线链**（语义项的唯一事实源）；实际执行链由 `buildDefaultVerifyCommands(workDir)`
 * 在基线链基础上按目标仓库形态插入框架前置步骤后得出。
 */
export const DEFAULT_VERIFY_COMMANDS = [
    'pnpm install --frozen-lockfile',
    'pnpm lint',
    'pnpm build',
    'pnpm typecheck',
    'pnpm test',
]

/** Nuxt 配置文件形态（任一存在即认定该仓库需要 prepare 前置）。 */
export const NUXT_CONFIG_FILES = ['nuxt.config.ts', 'nuxt.config.js', 'nuxt.config.mjs', 'nuxt.config.cjs'] as const

/**
 * Nuxt 前置命令：`nuxt prepare` 生成 `.nuxt/tsconfig.json` 与类型别名。
 *
 * 缺它时 ESLint 的类型解析落空，在约 2GB 堆上限下 OOM（momei 2026-10 两次复现，
 * GC 挣扎 4-5 分钟），表现为「lint 假红」而非类型错误——故必须在 lint 之前执行。
 */
export const NUXT_PREPARE_COMMAND = 'pnpm exec nuxt prepare'

/** 探测依赖（便于单测注入）。 */
export interface FrameworkPrepareDeps {
    existsSync?: (path: string) => boolean
    /** 读取文本文件（默认 `fs.readFileSync(path, 'utf-8')`）；抛错按不可读处理。 */
    readFile?: (path: string) => string
}

/**
 * 解析根 `package.json` 的 `nuxt` 依赖声明：
 * - `absent`：未声明 `nuxt`（layer / 示例仓等，不插 prepare）
 * - `unknown`：声明了但版本不可解析 / package.json 不可读（按「需要」处理）
 * - `version`：可解析主版本
 */
type NuxtDeclaration = { state: 'absent' } | { state: 'unknown' } | { state: 'version', major: number }

function readNuxtDeclaration(workDir: string, readFile: (path: string) => string): NuxtDeclaration {
    let raw: string
    try {
        raw = readFile(join(workDir, 'package.json'))
    } catch {
        return { state: 'unknown' }
    }
    let pkg: Record<string, Record<string, string> | undefined>
    try {
        pkg = JSON.parse(raw) as Record<string, Record<string, string> | undefined>
    } catch {
        return { state: 'unknown' }
    }
    const declared = pkg.dependencies?.nuxt ?? pkg.devDependencies?.nuxt ?? pkg.peerDependencies?.nuxt
    if (!declared) {
        return { state: 'absent' }
    }
    const match = /(\d+)/.exec(declared)
    return match ? { state: 'version', major: Number.parseInt(match[1], 10) } : { state: 'unknown' }
}

/**
 * 探测目标仓库需要的框架前置命令；无法判定时返回 `undefined`（默认链保持基线五步）。
 *
 * 判定口径：仓库**根级**存在 `nuxt.config.{ts,js,mjs,cjs}` 任一文件，且 `package.json`
 * 声明的 `nuxt` 主版本 ≥ 3（Nuxt 2 无 `prepare` 子命令，插入会造出一条必失败步骤）。
 * - 未声明 `nuxt`（`absent`）→ 不插入；
 * - 版本不可解析 / `package.json` 不可读（`unknown`）→ 按「需要」处理（现代 Nuxt 仓库默认 v3+，
 *   缺 `prepare` 的代价是 lint 假红 OOM）；
 * - 配置文件存在性探测异常 → 按「不存在」处理（fail-safe：不执行多余步骤）。
 * 只做存在性判定，不解析配置文件内容。
 */
export function detectFrameworkPrepareCommand(
    workDir: string,
    deps: FrameworkPrepareDeps = {},
): string | undefined {
    const exists = deps.existsSync ?? existsSync
    const readFile = deps.readFile ?? ((path: string) => readFileSync(path, 'utf-8'))
    const hasNuxtConfig = NUXT_CONFIG_FILES.some((file) => {
        try {
            return exists(join(workDir, file))
        } catch {
            return false
        }
    })
    if (!hasNuxtConfig) {
        return undefined
    }
    const declaration = readNuxtDeclaration(workDir, readFile)
    if (declaration.state === 'absent') {
        return undefined
    }
    if (declaration.state === 'version' && declaration.major < 3) {
        return undefined
    }
    return NUXT_PREPARE_COMMAND
}

/**
 * 按目标仓库形态构造默认验证链：`install` 之后插入框架前置步骤（当前仅 `nuxt prepare`）。
 *
 * 位置硬约束：prepare 必须在 install **之后**（依赖未装时 `nuxt` 二进制不可用）、
 * lint **之前**（否则 `.nuxt/tsconfig.json` 尚不存在，ESLint 类型解析 OOM）。
 * 插入点按安装命令定位（而非固定下标），基线链重排时不会静默漂移到错误位置。
 * 无框架配置文件时返回基线链副本，语义与 `DEFAULT_VERIFY_COMMANDS` 完全一致。
 */
export function buildDefaultVerifyCommands(workDir: string, deps: FrameworkPrepareDeps = {}): string[] {
    const prepare = detectFrameworkPrepareCommand(workDir, deps)
    if (!prepare) {
        return [...DEFAULT_VERIFY_COMMANDS]
    }
    const commands = [...DEFAULT_VERIFY_COMMANDS]
    const installIndex = commands.findIndex((cmd) => cmd.startsWith('pnpm install'))
    // 基线链不含安装命令时无法满足「install 之后」的位置约束，保持基线链（不插到首位）
    if (installIndex < 0) {
        return commands
    }
    commands.splice(installIndex + 1, 0, prepare)
    return commands
}

/**
 * 单命令超时（10 分钟）：与纳入 test 前保持一致，不因命令数增加而调整。
 * 注意：test 通常是链中最慢一步，大型测试套件超 10 分钟会被判超时 → 该命令计为失败。
 * 修复前即红的既有失败不归因本次改动（命令级基线判定，见 `sampleVerificationBaseline`），
 * 但超时本身仍按失败记录（不作独立超时豁免）。
 *
 * CI 镜像脚本（`--mirror-ci-scripts`）与默认链共用本超时——镜像不引入第二个计时器。
 */
export const DEFAULT_COMMAND_TIMEOUT_MS = 10 * 60 * 1000

/** 验证命令超时覆盖 env（运维面；默认链与 CI 镜像脚本同源）。 */
export const VERIFY_TIMEOUT_ENV = 'DEPENDFIX_VERIFY_TIMEOUT_MS'
/** 允许的最小单命令超时（低于 10s 无实际意义，按配置错误回退默认）。 */
export const MIN_COMMAND_TIMEOUT_MS = 10_000
/** 允许的最大单命令超时（30 分钟，与平台单仓执行上限同量级）。 */
export const MAX_COMMAND_TIMEOUT_MS = 30 * 60 * 1000

/** 已告警的非法 env 原值（避免同一进程内重复刷屏）。 */
let warnedVerificationTimeoutRaw: string | undefined

/**
 * 解析单命令超时：支持纯数字毫秒（历史口径）与 `10m` / `90s` 等单位写法；
 * 解析成功且落在 [10s, 30min] 内才采纳，否则回退默认。
 * 与安装类超时（`fixers/install-timeouts.ts`）同族口径，但两者刻意不同源、互不覆盖。
 */
export function resolveCommandTimeoutMs(
    env: NodeJS.ProcessEnv = process.env,
    fallback: number = DEFAULT_COMMAND_TIMEOUT_MS,
): number {
    const raw = env[VERIFY_TIMEOUT_ENV]?.trim()
    const value = parseDurationMs(raw, { defaultUnit: 'ms' })
    if (raw && (value === undefined || value < MIN_COMMAND_TIMEOUT_MS || value > MAX_COMMAND_TIMEOUT_MS)
        && warnedVerificationTimeoutRaw !== raw) {
        warnedVerificationTimeoutRaw = raw
        console.warn(`[verification] ${VERIFY_TIMEOUT_ENV}="${raw}" 非法或越界，回退 ${fallback}ms`)
    }
    return value !== undefined && value >= MIN_COMMAND_TIMEOUT_MS && value <= MAX_COMMAND_TIMEOUT_MS
        ? value
        : fallback
}

const MAX_OUTPUT_LINES = 200

/** 失败摘要 UTF-8 字节上限（低于平台日志聚合单条 2 KB，为 warn 前缀留余量） */
export const VERIFICATION_ERROR_MAX_BYTES = 1536
/** 验证失败 warn 整条消息的 UTF-8 字节上限（与平台日志聚合单条上限对齐） */
export const VERIFICATION_LOG_MESSAGE_MAX_BYTES = 2048
const utf8Encoder = new TextEncoder()
const utf8ByteLength = (value: string): number => utf8Encoder.encode(value).length
const TRUNCATED_MARKER = '\n... (output truncated)'

const truncateUtf8Bytes = (value: string, maxBytes: number): string => {
    if (maxBytes <= 0) {
        return ''
    }
    if (utf8ByteLength(value) <= maxBytes) {
        return value
    }
    let result = ''
    let size = 0
    for (const char of value) {
        const charBytes = utf8ByteLength(char)
        if (size + charBytes > maxBytes) {
            break
        }
        result += char
        size += charBytes
    }
    return result
}

const truncateWithMarker = (value: string, maxBytes: number): string => {
    if (utf8ByteLength(value) <= maxBytes) {
        return value
    }
    const budget = Math.max(0, maxBytes - utf8ByteLength(TRUNCATED_MARKER))
    return `${truncateUtf8Bytes(value, budget)}${TRUNCATED_MARKER}`
}

/**
 * 已知工具链 telemetry 关闭开关（治本实证 2026-08-25 —— Nuxt CLI 默认 telemetry 上报
 * 会向 telemetry.nuxt.com:443 真实外联，被审计代理 deny-by-default 命中，触发 verification
 * 阶段的外联拦截记录。verification 是离线构建验证，不应允许任何匿名 telemetry 上报）。
 *
 * 每条 entry 是 `[varName, disabledValue]`；子进程未设置该变量时注入 `disabledValue`。
 * 父进程已设置时不覆盖（保留用户显式选择，例如测试场景重新开启 telemetry）。
 *
 * 覆盖范围：
 * - `NUXT_TELEMETRY_DISABLED=1` — Nuxt CLI 3.x telemetry 开关（默认开启）
 * - `NEXT_TELEMETRY_DISABLED=1` — Next.js（备查，Nuxt 场景不命中但保留通用化）
 * - `DO_NOT_TRACK=1` — Vercel CLI / Sentry / 通用 DO_NOT_TRACK 协议
 *
 * 未涵盖的工具链：pnpm / npm / yarn 当前无内置 telemetry 上报，无需禁用。
 */
const TELEMETRY_DISABLED_VARS: ReadonlyArray<readonly [string, string]> = [
    ['NUXT_TELEMETRY_DISABLED', '1'],
    ['NEXT_TELEMETRY_DISABLED', '1'],
    ['DO_NOT_TRACK', '1'],
]

/**
 * 压缩验证命令输出为报告可读的摘要（首尾各取若干行，超长中间省略），
 * 并按 UTF-8 字节截断到不超过 1.5 KB（低于平台日志聚合单条 2 KB 上限）。
 * 完整输出由日志承载；报告保持紧凑，避免 error 字段失控膨胀。
 */
export function summarizeVerificationOutput(output: string): string {
    return summarizeVerificationOutputToBytes(output, VERIFICATION_ERROR_MAX_BYTES)
}

/** 约束验证失败 warn 消息长度，避免极端长前缀使整条消息超过平台日志聚合单条 2 KB 上限。 */
export const boundVerificationLogMessage = (
    message: string,
    maxBytes: number = VERIFICATION_LOG_MESSAGE_MAX_BYTES,
): string => truncateWithMarker(message, maxBytes)

function summarizeVerificationOutputToBytes(output: string, maxBytes: number): string {
    const maxLength = 1200
    let summary = output
    if (output.length > maxLength) {
        const head = output.slice(0, 600).trimEnd()
        const tail = output.slice(-500).trimStart()
        summary = `${head}\n... (${output.length - head.length - tail.length} chars omitted) ...\n${tail}`
    }
    return truncateWithMarker(summary, maxBytes)
}

/**
 * 构造失败验证命令的 error 描述：`exit code N — <stdout/stderr 摘要>`。
 * 无输出时退化为裸 `exit code N`；超时命令归类为 `timed out after Xms`。
 * stdout/stderr 已在 execCommand 中脱敏、截断 200 行；此处再经 `sanitizeOutput`
 * 兜底脱敏，并把整条摘要按 UTF-8 字节截断到不超过 1.5 KB。
 */
export function formatVerificationError(cr: CommandResult): string {
    if (cr.timedOut) {
        const base = cr.terminationUnconfirmed
            ? `timed out after ${cr.durationMs}ms (termination unconfirmed)`
            : `timed out after ${cr.durationMs}ms`
        return typeof cr.timeoutMs === 'number' && Number.isFinite(cr.timeoutMs)
            ? `${base} (limit ${cr.timeoutMs}ms)`
            : base
    }
    const detail = [cr.stdout, cr.stderr].filter(Boolean).join('\n--- stderr ---\n').trim()
    if (!detail) {
        return `exit code ${cr.exitCode}`
    }
    const prefix = `exit code ${cr.exitCode} — `
    const detailBudget = Math.max(0, VERIFICATION_ERROR_MAX_BYTES - utf8ByteLength(prefix))
    const summary = summarizeVerificationOutputToBytes(sanitizeOutput(detail), detailBudget)
    return `${prefix}${summary}`
}

/**
 * 按顺序在工作目录执行命令序列，任一命令失败则停止。
 *
 * @example
 * ```ts
 * const result = await runVerification({ workDir: '/repo' })
 * if (!result.success) {
 *     console.error(result.failure)
 * }
 * ```
 */
export async function runVerification(params: VerificationParams): Promise<VerificationResult> {
    const commands = params.commands ?? buildDefaultVerifyCommands(params.workDir)
    const stopOnFailure = params.stopOnFailure !== false
    const commandResults: CommandResult[] = []
    let firstFailure: { command: string, failure: string } | undefined

    // 执行期网络外联审计（默认开启；代理仅在环境无既有代理时注入，防覆盖用户代理）。
    // 白名单 = 默认清单 + 环境变量扩展 + workDir 配置面动态发现的 registry host——
    // registry 指向镜像源 / 企业私服时，非白名单 registry 的 CONNECT 被拒会弄挂
    // `pnpm install` 并触发门禁全量回滚（安装链路的合法外联不应被误拦）。
    // 运行级审计（安装链 / 交付命令共用）：存在时直接复用同一代理与记录，不另起第二份
    let audit: NetworkAudit | undefined = getActiveEgressAudit()
    let ownsAudit = false
    if (!audit && !params.networkAuditDisabled && !isRunEgressAuditDisabled()) {
        const discovery = discoverRegistryHosts(params.workDir)
        if (discovery.warning) {
            console.warn(`[network-audit] registry 动态发现降级（fail-open）：${discovery.warning}`)
        }
        // 受信 registry 的 tarball 302 跨域补录（企业私服独立 CDN 域）：只读 Location、不跟随跳转，
        // fail-open；补录事件以 `registry-redirect` 记录进同一审计（可复算来源）。
        const redirects = await discoverTarballRedirectHosts({
            registryHosts: discovery.hosts,
            registryEndpoints: discovery.endpoints,
            workDir: params.workDir,
        })
        if (redirects.warning) {
            console.warn(`[network-audit] tarball 302 补录探测跳过（fail-open）：${redirects.warning}`)
        }
        if (redirects.hosts.length > 0) {
            const pairs = redirects.evidence.map((item) => `${item.registry} -> ${item.host}`).join(', ')
            console.info(`[network-audit] tarball 302 跨域补录 ${redirects.hosts.length} 个域：${pairs}`)
        }
        audit = await startNetworkAudit({
            extraAllowedDomains: [...discovery.hosts, ...redirects.hosts],
        }).catch(() => undefined)
        if (audit && redirects.evidence.length > 0) {
            audit.addEntries(buildRedirectAuditEntries(redirects.evidence))
        }
        ownsAudit = true
    }
    const hasExistingProxy = Boolean(
        process.env.HTTP_PROXY || process.env.HTTPS_PROXY || process.env.ALL_PROXY
        || process.env.http_proxy || process.env.https_proxy || process.env.all_proxy,
    )
    const proxyUrl = getEgressProxyUrl() ?? (audit && !hasExistingProxy ? audit.proxyUrl : undefined)

    const commandTimeoutMs = params.commandTimeoutMs ?? resolveCommandTimeoutMs()

    try {
        for (const command of commands) {
            // 运行级取消（平台执行超时 / 运维中止）后不再启动新命令：链的余下命令一律不 spawn，
            // 直接以失败收尾并如实记录"因取消而未执行"（不静默截断）
            if (isAbortRequested()) {
                return {
                    success: false,
                    commandResults,
                    failedCommand: command,
                    failure: `run aborted before "${command}": ${getAbortReason() ?? 'abort requested'}`,
                    ...(audit ? { networkAudit: audit.entries, networkViolations: audit.violations } : {}),
                }
            }
            params.onCommandStart?.(command, commandTimeoutMs)
            const result = await execCommand(command, params.workDir, commandTimeoutMs, proxyUrl)
            commandResults.push(result)
            // 运行级取消（平台执行超时）杀死的命令不算正常结束：不写 finished 行，
            // 保留最后一条 running 供平台还原「被中断时正在执行的命令」。
            if (!isAbortRequested()) {
                params.onCommandEnd?.({
                    command,
                    timeoutMs: commandTimeoutMs,
                    exitCode: result.exitCode,
                    timedOut: result.timedOut === true,
                })
            }

            // 命令输出 URL 提取（确定性捕获 pnpm/npm registry 外联；仅入 entries，**不阻断 verification**）。
            // 治本（候选方向 3）实证 2026-08-25 run `dependfix-mt8nasq2-0iiiry` —— pnpm 11.x warnings
            // 把 `https://pnpm.io/catalogs` 写进 stderr，Nuxt CLI 把 `https://telemetry.nuxt.com` 写进
            // stdout，这些链接是文本而非真实网络连接；旧逻辑用白名单做 deny-by-default 误判为
            // `network_violation` → 触发 verification fail → 跳过 PR 创建。新逻辑统一入 audit
            // entries 备查，真实外联仍由代理拦截捕获（见上方 `if (audit) { ... }` 的 setup 路径）
            if (audit) {
                const urls = extractUrlsFromOutput(`${result.stdout}\n${result.stderr}`)
                if (urls.length > 0) {
                    const time = new Date().toISOString()
                    const entries: NetworkAuditEntry[] = urls.map((target) => ({
                        time, source: 'command-output', method: 'GET', target,
                    }))
                    audit.addEntries(entries)
                }
            }

            if (result.exitCode !== 0 || result.timedOut) {
                const failure = result.timedOut
                    ? `command "${command}" timed out after ${result.durationMs}ms`
                    : `command "${command}" exited with code ${result.exitCode}`
                firstFailure ??= { command, failure }
                if (stopOnFailure || params.stopOnFailureWhen?.(command) === true) {
                    return {
                        success: false,
                        commandResults,
                        failedCommand: command,
                        failure,
                        ...(audit ? { networkAudit: audit.entries, networkViolations: audit.violations } : {}),
                    }
                }
            }
        }
    } finally {
        // 仅停止自建的审计：运行级审计由 DependfixApp 统一收口（后续命令仍要用同一代理）
        if (audit && ownsAudit) {
            await audit.stop().catch(() => { /* 停止失败静默 */ })
        }
    }

    if (firstFailure) {
        return {
            success: false,
            commandResults,
            failedCommand: firstFailure.command,
            failure: firstFailure.failure,
            ...(audit ? { networkAudit: audit.entries, networkViolations: audit.violations } : {}),
        }
    }

    return {
        success: true,
        commandResults,
        ...(audit ? { networkAudit: audit.entries, networkViolations: audit.violations } : {}),
    }
}

/**
 * 构造 verification 子进程环境变量：
 * - **基础**：`process.env` 复制后**过滤平台密钥类变量**（与 `runTrackedCommand` 同一事实源）——
 *   验证链执行的是目标仓库自带脚本（lint / build / test 与 postinstall），属最危险的暴露面
 * - **telemetry 默认禁用**：注入 `NUXT_TELEMETRY_DISABLED=1` 等（父进程未设置时）；
 *   已设置时不覆盖，保留用户显式选择（telemetry 键在过滤后注入，不受 `NUXT_` 拒绝前缀影响）
 * - **审计代理**：`proxyUrl` 提供时附加 HTTP_PROXY/HTTPS_PROXY/ALL_PROXY，并把用户
 *   `NO_PROXY` 与回环项合并（不置空）；`proxyUrl` 为 undefined 时不动 HTTP_PROXY（用户既有代理不覆盖）
 */
function buildSpawnEnv(proxyUrl?: string): NodeJS.ProcessEnv {
    const env: NodeJS.ProcessEnv = sanitizeCommandEnv(process.env).env
    for (const [name, value] of TELEMETRY_DISABLED_VARS) {
        if (env[name] === undefined || env[name] === '') {
            env[name] = value
        }
    }
    if (proxyUrl) {
        // NO_PROXY 与运行级代理同一语义：保留用户直连域、操作者级豁免并并入回环项（不置空）
        Object.assign(env, buildAuditProxyEnv(
            proxyUrl,
            env.NO_PROXY || env.no_proxy,
            resolveAuditNoProxyHosts(env),
        ))
    }
    return env
}

/**
 * 执行单条 shell 命令，捕获 stdout/stderr（截断到 200 行）并脱敏。
 * 超过超时时间后中止命令并终止其进程树（防死循环脚本孙进程残留）。
 *
 * env 构造（治本实证 2026-08-25）：
 * - **总是构造**（不再 `undefined` 让子进程继承父环境）——为了精确控制 telemetry 禁用与代理注入
 * - **telemetry 默认禁用**：`NUXT_TELEMETRY_DISABLED=1` 等注入；父进程已设置时不覆盖
 * - **审计代理**：`proxyUrl` 提供时附加 HTTP_PROXY 等；用户既有代理时**不**覆盖父环境代理
 *   （覆盖会破坏用户网络行为，稳定性优先 —— 与既有 `skips proxy injection` 行为一致）
 */
function execCommand(
    command: string,
    workDir: string,
    timeoutMs: number = resolveCommandTimeoutMs(),
    proxyUrl?: string,
): Promise<CommandResult> {
    return new Promise((resolve) => {
        const startTime = Date.now()
        let timedOut = false
        const cp = spawn(command, {
            cwd: workDir,
            shell: true,
            stdio: 'pipe',
            // POSIX 下创建独立进程组，超时时可终止整个进程树
            detached: process.platform !== 'win32',
            env: buildSpawnEnv(proxyUrl),
        })

        const stdoutChunks: string[] = []
        const stderrChunks: string[] = []

        // 受管登记：运行级取消（`requestAbort`）时按进程树终止（防僵尸命令与新仓库争抢资源）
        trackChildProcess(cp.pid)

        let settled = false
        let exited = false
        let exitSignal: NodeJS.Signals | null = null
        let closeGraceTimer: NodeJS.Timeout | undefined

        const timer = setTimeout(() => {
            timedOut = true
            killProcessTree(cp.pid)
            cp.kill('SIGKILL')
            settleAfterStreamGrace(-1)
        }, timeoutMs)

        function finish(exitCode: number, errorMessage?: string): void {
            if (settled) {
                return
            }
            settled = true
            clearTimeout(timer)
            if (closeGraceTimer) {
                clearTimeout(closeGraceTimer)
            }
            untrackChildProcess(cp.pid)
            const stdout = truncateLines(stdoutChunks.join(''), MAX_OUTPUT_LINES)
            const stderr = errorMessage ?? truncateLines(stderrChunks.join(''), MAX_OUTPUT_LINES)
            const oomKilled = isCommandOomKilled({
                exitCode,
                signal: exitSignal,
                timedOut,
                aborted: isAbortRequested(),
                // 堆错误块通常落在输出尾部：探针取**原始** chunk 的末尾 4000 字符
                // （展示用的 stdout/stderr 已按头部 200 行截断，直接复用会丢掉尾部堆错误块）
                output: `${stdoutChunks.join('').slice(-4000)}\n${stderrChunks.join('').slice(-4000)}`,
            })
            resolve({
                command,
                exitCode,
                durationMs: Date.now() - startTime,
                timedOut,
                timeoutMs,
                terminationUnconfirmed: timedOut && !exited ? true : undefined,
                ...(oomKilled ? { oomKilled: true } : {}),
                stdout: sanitizeOutput(stdout),
                stderr: sanitizeOutput(stderr),
            })
        }

        /**
         * 子进程退出后等待 stdio 关闭的有界窗口：验证链同样可能派生持有管道的孙进程
         * （测试 runner / 构建 watcher），只等 `close` 会让单命令超时无限延后。
         */
        function settleAfterStreamGrace(exitCode: number): void {
            if (settled) {
                return
            }
            if (closeGraceTimer) {
                clearTimeout(closeGraceTimer)
            }
            closeGraceTimer = setTimeout(() => {
                // 直接子进程已退出，但进程组内可能仍有幸存孙进程：落定前再收一次
                killProcessTree(cp.pid)
                cp.stdout?.destroy?.()
                cp.stderr?.destroy?.()
                finish(exitCode)
            }, STREAM_CLOSE_GRACE_MS)
        }

        cp.stdout.on('data', (data: Buffer) => {
            stdoutChunks.push(data.toString('utf-8'))
        })

        cp.stderr.on('data', (data: Buffer) => {
            stderrChunks.push(data.toString('utf-8'))
        })

        cp.on('error', (err) => {
            finish(-1, err.message)
        })

        cp.on('exit', (code, signal) => {
            exited = true
            exitSignal = signal
            settleAfterStreamGrace(code ?? -1)
        })

        cp.on('close', (code) => {
            finish(code ?? -1)
        })
    })
}

/** 截断文本到指定行数 */
function truncateLines(text: string, maxLines: number): string {
    const lines = text.split('\n')
    if (lines.length <= maxLines) {
        return text
    }
    return `${lines.slice(0, maxLines).join('\n')}\n... (truncated, ${lines.length - maxLines} more lines)`
}
