import { execFile } from 'node:child_process'
import { constants } from 'node:fs'
import { lstat, open, type FileHandle } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { Octokit } from '@octokit/rest'
import { sanitizeCommandEnv } from '@dependfix/engine'
import {
    attributeRuntimeFailure,
    formatRuntimeAttributionLog,
    type PlatformRuntimeVersions,
    type RawRuntimeDeclarationSources,
    type RuntimeFailureSignals,
    type RuntimeResolution,
} from '#server/utils/runtime-declaration'

const execFileAsync = promisify(execFile)

const MAX_NVMRC_BYTES = 4 * 1024
const MAX_PACKAGE_JSON_BYTES = 512 * 1024
const REMOTE_TIMEOUT_MS = 5_000
const PNPM_PROBE_TIMEOUT_MS = 3_000
const PNPM_VERSION_RE = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?$/

/** 最小 GitHub contents 客户端契约（便于单测注入；不暴露 token） */
export interface RuntimeContentClient {
    repos: {
        getContent(params: {
            owner: string
            repo: string
            path: string
            ref: string
            /** 每次请求独立的超时中止信号（Octokit v22 不识别 request.timeout） */
            request?: { signal?: AbortSignal }
        }): Promise<{ data: unknown }>
    }
}

export interface RemoteRuntimeDeclarationQuery {
    token?: string
    owner: string
    repo: string
    ref: string
}

export type RemoteRuntimeDeclarationReader = (
    query: RemoteRuntimeDeclarationQuery,
) => Promise<RawRuntimeDeclarationSources>

/**
 * 从目标仓本地工作树安全读取声明文件（仅 `.nvmrc` / `package.json` 两个固定路径）。
 * 拒绝符号链接 / 非普通文件 / 超出字节上限；不读其他路径、不执行内容；失败只记 warning code。
 */
export const readLocalRuntimeDeclarationSources = async (
    workDir: string,
): Promise<RawRuntimeDeclarationSources> => {
    const sourceWarnings: string[] = []
    const noFollowFlag = typeof constants.O_NOFOLLOW === 'number' ? constants.O_NOFOLLOW : 0
    const readFixed = async (
        name: string,
        warningPrefix: string,
        maxBytes: number,
    ): Promise<{ text: string | null, rejected: boolean }> => {
        const path = join(workDir, name)
        try {
            const stat = await lstat(path)
            if (stat.isSymbolicLink() || !stat.isFile()) {
                sourceWarnings.push(`${warningPrefix}-not-regular-file`)
                return { text: null, rejected: true }
            }
            if (stat.size > maxBytes) {
                sourceWarnings.push(`${warningPrefix}-too-large`)
                return { text: null, rejected: true }
            }
        } catch (error) {
            if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
                return { text: null, rejected: false }
            }
            sourceWarnings.push(`${warningPrefix}-read-failed`)
            return { text: null, rejected: true }
        }
        let handle: FileHandle | undefined
        try {
            // O_NOFOLLOW + fstat + 同 fd 读取：消除 lstat 检查后文件被替换为符号链接 / 超限文件的窗口
            handle = await open(path, constants.O_RDONLY | noFollowFlag)
            const opened = await handle.stat()
            if (!opened.isFile()) {
                sourceWarnings.push(`${warningPrefix}-not-regular-file`)
                return { text: null, rejected: true }
            }
            if (opened.size > maxBytes) {
                sourceWarnings.push(`${warningPrefix}-too-large`)
                return { text: null, rejected: true }
            }
            const text = await handle.readFile('utf8')
            if (Buffer.byteLength(text, 'utf8') > maxBytes) {
                sourceWarnings.push(`${warningPrefix}-too-large`)
                return { text: null, rejected: true }
            }
            return { text, rejected: false }
        } catch (error) {
            const code = (error as NodeJS.ErrnoException).code
            if (code === 'ENOENT') {
                return { text: null, rejected: false }
            }
            sourceWarnings.push(
                code === 'ELOOP' ? `${warningPrefix}-not-regular-file` : `${warningPrefix}-read-failed`,
            )
            return { text: null, rejected: true }
        } finally {
            await handle?.close().catch(() => { /* 关闭失败不覆盖读取结论 */ })
        }
    }
    const nvmrc = await readFixed('.nvmrc', 'nvmrc', MAX_NVMRC_BYTES)
    const packageJson = await readFixed('package.json', 'package-json', MAX_PACKAGE_JSON_BYTES)
    return {
        status: 'ok',
        nvmrc: nvmrc.text,
        packageJson: packageJson.text,
        ...(nvmrc.rejected ? { nvmrcRejected: true } : {}),
        ...(packageJson.rejected ? { packageJsonRejected: true } : {}),
        ...(sourceWarnings.length > 0 ? { sourceWarnings } : {}),
    }
}

const decodeContentsFile = (
    data: unknown,
    maxBytes: number,
): { kind: 'ok', text: string } | { kind: 'missing' } | { kind: 'unavailable' } => {
    if (Array.isArray(data)) {
        return { kind: 'unavailable' }
    }
    if (typeof data !== 'object' || data === null) {
        return { kind: 'unavailable' }
    }
    const item = data as {
        type?: unknown
        size?: unknown
        encoding?: unknown
        content?: unknown
    }
    if (item.type !== 'file') {
        return { kind: 'unavailable' }
    }
    if (typeof item.size === 'number' && item.size > maxBytes) {
        return { kind: 'unavailable' }
    }
    if (item.encoding !== 'base64' || typeof item.content !== 'string') {
        return { kind: 'unavailable' }
    }
    // 粗判上界需容忍 base64 换行（约每 60 字符 2 字节），同时避免对超大内容分配缓冲
    if (item.content.length > maxBytes * 2 + 256) {
        return { kind: 'unavailable' }
    }
    const buffer = Buffer.from(item.content, 'base64')
    if (buffer.byteLength > maxBytes) {
        return { kind: 'unavailable' }
    }
    return { kind: 'ok', text: buffer.toString('utf8') }
}

/**
 * 通过 GitHub contents API 只读拉取目标仓默认分支的 `.nvmrc` / `package.json`。
 * - 未提供 token → `unavailable`（不发起匿名请求；回退平台默认并保持归因 unknown）
 * - 404 → 视为文件缺失；403 / 429 / 网络 / 结构异常 → `unavailable`（不落原始错误文本）
 * - 只访问两个固定路径，不跟随仓库内重定向 / 符号链接；内容大小受上限约束
 */
export const fetchRemoteRuntimeDeclarationSources = async (
    query: RemoteRuntimeDeclarationQuery,
    injectedClient?: RuntimeContentClient,
): Promise<RawRuntimeDeclarationSources> => {
    const token = query.token?.trim()
    if (!injectedClient && !token) {
        return { status: 'unavailable', unavailableReason: 'no-token' }
    }
    if (!query.owner || !query.repo || !query.ref) {
        return { status: 'unavailable', unavailableReason: 'repository-ref-missing' }
    }
    const client: RuntimeContentClient = injectedClient ?? new Octokit({
        auth: token,
    }) as unknown as RuntimeContentClient

    const readRemote = async (
        path: string,
        maxBytes: number,
    ): Promise<{ kind: 'ok', text: string } | { kind: 'missing' } | { kind: 'unavailable' }> => {
        try {
            const response = await client.repos.getContent({
                owner: query.owner,
                repo: query.repo,
                path,
                ref: query.ref,
                // 每次调用独立 5s 超时（AbortSignal 同时中止 fetch；error 映射为 unavailable）
                request: { signal: AbortSignal.timeout(REMOTE_TIMEOUT_MS) },
            })
            return decodeContentsFile(response.data, maxBytes)
        } catch (error) {
            if ((error as { status?: number }).status === 404) {
                return { kind: 'missing' }
            }
            return { kind: 'unavailable' }
        }
    }

    const nvmrc = await readRemote('.nvmrc', MAX_NVMRC_BYTES)
    if (nvmrc.kind === 'unavailable') {
        return { status: 'unavailable', unavailableReason: 'github-content-unavailable' }
    }
    const packageJson = await readRemote('package.json', MAX_PACKAGE_JSON_BYTES)
    if (packageJson.kind === 'unavailable') {
        return { status: 'unavailable', unavailableReason: 'github-content-unavailable' }
    }
    return {
        status: 'ok',
        nvmrc: nvmrc.kind === 'ok' ? nvmrc.text : null,
        packageJson: packageJson.kind === 'ok' ? packageJson.text : null,
    }
}

const parsePnpmFromUserAgent = (userAgent: string | undefined): string | null => {
    if (!userAgent) {
        return null
    }
    const matched = /\bpnpm\/([^\s]+)/.exec(userAgent)
    const version = matched?.[1]
    return version && PNPM_VERSION_RE.test(version) ? version : null
}

const PNPM_PROBE_RETRY_MS = 60_000
let cachedPnpmVersion: string | undefined
let pnpmFailureRetryAfter = 0
let pnpmProbeInFlight: Promise<string | null> | undefined

const probePnpmVersion = async (): Promise<string | null> => {
    if (cachedPnpmVersion) {
        return cachedPnpmVersion
    }
    if (Date.now() < pnpmFailureRetryAfter) {
        return null
    }
    if (!pnpmProbeInFlight) {
        pnpmProbeInFlight = (async (): Promise<string | null> => {
            const fromUserAgent = parsePnpmFromUserAgent(process.env.npm_config_user_agent)
            if (fromUserAgent) {
                cachedPnpmVersion = fromUserAgent
                return fromUserAgent
            }
            try {
                const { stdout } = await execFileAsync('pnpm', ['--version'], {
                    timeout: PNPM_PROBE_TIMEOUT_MS,
                    env: sanitizeCommandEnv().env,
                })
                const version = stdout.trim()
                if (PNPM_VERSION_RE.test(version)) {
                    cachedPnpmVersion = version
                    return version
                }
            } catch {
                // 探测失败走下方 TTL 重试（不把 null 永久缓存）
            }
            pnpmFailureRetryAfter = Date.now() + PNPM_PROBE_RETRY_MS
            return null
        })().finally(() => {
            pnpmProbeInFlight = undefined
        })
    }
    return pnpmProbeInFlight
}

/** 探测平台实际运行时版本：Node 取进程版本，pnpm 取 user-agent 或执行一次 `pnpm --version`（成功缓存，失败 60s 后重试） */
export const probePlatformRuntimeVersions = async (): Promise<PlatformRuntimeVersions> => {
    const nodeVersion = process.versions.node && PNPM_VERSION_RE.test(process.versions.node)
        ? process.versions.node
        : null
    return { nodeVersion, pnpmVersion: await probePnpmVersion() }
}

/** 测试辅助：重置 pnpm 版本探测缓存 */
export const resetPlatformRuntimeProbeForTests = (): void => {
    cachedPnpmVersion = undefined
    pnpmFailureRetryAfter = 0
    pnpmProbeInFlight = undefined
}

/**
 * 给执行结果附加运行时解析快照（并补归因日志）。
 * 归因只在安装 / 验证类失败信号命中时产生；无失败时 `attribution=null`。
 */
export const attachRuntimeToResult = (
    result: { runtime?: RuntimeResolution, logsJson?: string, logsDropped?: number },
    resolution: RuntimeResolution | undefined,
    signals: RuntimeFailureSignals,
    logger: { info(message: string): void, toJson(): string, readonly dropped: number },
): RuntimeResolution | undefined => {
    if (!resolution) {
        return undefined
    }
    const attribution = attributeRuntimeFailure(resolution, signals)
    if (attribution) {
        logger.info(formatRuntimeAttributionLog(attribution))
    }
    const finalized: RuntimeResolution = { ...resolution, attribution }
    result.runtime = finalized
    result.logsJson = logger.toJson()
    // 追加归因日志可能触发 maxEntries 淘汰：刷新丢弃计数，避免日志完整性计数偏小
    result.logsDropped = logger.dropped
    return finalized
}
