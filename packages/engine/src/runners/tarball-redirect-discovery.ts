import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { NetworkAuditEntry } from '@dependfix/core'
import { DEFAULT_ALLOWED_DOMAINS, extractHostname, isDomainAllowed } from './network-audit'
import { isValidRegistryHost, type RegistryEndpoint } from './registry-discovery'

/**
 * 受信 registry 的 tarball 302 跨域跳转补录（出站白名单的**运行时**来源）。
 *
 * 动机：企业私服 registry 的 tarball 常经 302 跳到独立 CDN 域（registry 与 CDN 不同域）。
 * 配置面动态发现（`discoverRegistryHosts`）只覆盖 registry 键的 host，CDN 域不在其中，
 * 于是 `pnpm install` 的 CONNECT 被 deny-by-default 拦下 → 门禁全量回滚。
 *
 * 机制（决策：自动补录 + 显式配置组合）：
 * 1. 只探测**受信 registry**（来自 `workDir` 配置面发现，或显式 `DEPENDFIX_ALLOWED_DOMAINS`）；
 * 2. 取 workDir `package.json` 的直接依赖名（≤ 上限），按 npm registry 元数据接口取 `dist.tarball`；
 * 3. 对 tarball URL 发 `redirect: 'manual'` 的请求：**只读 302 的 Location，不跟随**；
 * 4. 仅当 Location 为**跨域**且 host 形态合法时补录该 host（本次运行生效，不落默认清单、不持久化）。
 *
 * 为什么不从命令输出 URL 补录：那会把「文本里出现的链接」当成网络事实（安全规范禁止），
 * 也会被目标仓库的构建日志放大攻击面。本机制的事实源只有「受信 registry 的 302 响应」。
 *
 * 信任边界：补录目标域与「用户已配置的 registry」同信任级（registry 本身即受信外联点）；
 * 因此**不需要用户逐次确认**，但必须审计留痕（`registry-redirect` 记录：registry + Location）。
 * 不跟随跳转、不读响应体、不校验镜像内容真实性（与既有「镜像来源真实性不校验」口径一致）。
 *
 * 边界：只覆盖 HTTPS/HTTP 明文元数据可探测的 302。其它 3xx（301/307/308）与不经 302 的
 * 「元数据直接声明 CDN tarball」不补录——保留 `DEPENDFIX_ALLOWED_DOMAINS` 显式通道兜底，
 * 避免放宽判定面。
 *
 * 失败一律 fail-open（仅 warn）：registry 不可达 / 超时 / 元数据异常 / tarball 探测失败
 * 都退回既有行为（未列举域仍 deny-by-default），不阻断执行。
 */

/** 单次 HTTP 请求超时（探测只读响应头，正常毫秒级） */
const DEFAULT_TIMEOUT_MS = 3_000
/** 探测的包数量上限（每个包最多 2 次请求：元数据 + tarball 探测） */
const DEFAULT_MAX_PACKAGES = 3
/** 整轮探测总预算（超出即停止探测，保证运行启动不被放大） */
const DEFAULT_DEADLINE_MS = 5_000
/** 单次运行补录条数上限（防异常 registry 把白名单撑大） */
const MAX_EVIDENCE = 5
/** 缓存条数上限（与 registry 发现同口径：workDir 逐 run 唯一，超限整体清空） */
const MAX_CACHE_ENTRIES = 64

/** 一条补录证据（审计与日志可复算） */
export interface TarballRedirectEvidence {
    /** 受信 registry 主机名（配置面发现） */
    registry: string
    /** 被探测的 tarball URL（仅 host + path，去查询串） */
    tarball: string
    /** 302 Location（仅 host[:port]，脱敏） */
    location: string
    /** 补录的目标主机名 */
    host: string
}

export interface TarballRedirectDiscoveryResult {
    /** 追加到出站白名单的主机名（去重） */
    hosts: string[]
    /** 补录证据（registry + 302 Location） */
    evidence: TarballRedirectEvidence[]
    /** 降级说明（fail-open 时给出，供调用方 warn） */
    warning?: string
}

export interface TarballRedirectDiscoveryOptions {
    /** 受信 registry 主机名（`discoverRegistryHosts` 结果或显式配置） */
    registryHosts: string[]
    /** 与 registryHosts 对应的端点（含协议；缺省按 https 处理） */
    registryEndpoints?: RegistryEndpoint[]
    /** 目标仓库工作目录（读取 package.json 直接依赖） */
    workDir: string
    /** 单请求超时（默认 3s） */
    timeoutMs?: number
    /** 探测包数量上限（默认 3） */
    maxPackages?: number
    /** 整轮探测总预算（默认 5s；超出即停止，已命中的补录仍生效） */
    deadlineMs?: number
    /** fetch 实现（单测注入；默认全局 fetch） */
    fetchImpl?: typeof fetch
    /** package.json 读取（单测注入；默认 fs） */
    readPackageJson?: (path: string) => string
}

/** 命中缓存的探测结果（同一次运行内多路径复用，避免重复联网） */
const cache = new Map<string, TarballRedirectDiscoveryResult>()

/** 清空探测缓存（测试用；运行期无需调用） */
export function clearTarballRedirectDiscoveryCache(): void {
    cache.clear()
}

/**
 * 从 `package.json` 内容抽取直接依赖名（dependencies + devDependencies，去重保序）。
 * 只取直接依赖：传递依赖的 tarball 域与直接依赖同源，探测成本不必放大。
 */
export function extractDirectDependencyNames(raw: string, limit: number): string[] {
    let parsed: unknown
    try {
        parsed = JSON.parse(raw)
    } catch {
        return []
    }
    if (!parsed || typeof parsed !== 'object') {
        return []
    }
    const pkg = parsed as { dependencies?: unknown, devDependencies?: unknown }
    const names: string[] = []
    for (const field of [pkg.dependencies, pkg.devDependencies]) {
        if (!field || typeof field !== 'object') {
            continue
        }
        for (const name of Object.keys(field as Record<string, unknown>)) {
            if (!names.includes(name)) {
                names.push(name)
            }
            if (names.length >= limit) {
                return names
            }
        }
    }
    return names
}

/** npm registry 元数据路径：scoped 包用 `@scope%2Fname`，其余按路径编码 */
export function registryMetadataPath(packageName: string): string {
    if (packageName.startsWith('@')) {
        return `@${packageName.slice(1).replace('/', '%2F')}`
    }
    return encodeURIComponent(packageName)
}

/** 从 URL 取 host（去协议 / 路径 / 端口；非法返回 undefined） */
function hostOfUrl(url: string): string | undefined {
    try {
        return extractHostname(new URL(url).host).trim().toLowerCase()
    } catch {
        const host = extractHostname(url).trim().toLowerCase()
        return host && isValidRegistryHost(host) ? host : undefined
    }
}

/** 脱敏 URL：只保留 host + path（丢弃查询串与内联凭据） */
export function redactUrlHostPath(url: string): string {
    try {
        const parsed = new URL(url)
        return `${parsed.protocol}//${parsed.host}${parsed.pathname}`
    } catch {
        return extractHostname(url)
    }
}

/**
 * 判定一条响应是否构成「受信 registry 的 302 跨域补录」。
 * - 状态必须是 **302**（其它 3xx 不补录，避免放宽判定面）；
 * - Location 必须可解析为合法 host；
 * - host 必须与 registry **不同域**（同域跳转无需补录）。
 */
/**
 * 是否值得探测该 registry：内置默认清单已覆盖的域（官方 registry / 常见镜像站）跳过——
 * 其 tarball CDN 域已按「成对登记」原则预置，探测只会白付联网成本。
 * 显式 `DEPENDFIX_ALLOWED_DOMAINS` 追加的域仍会探测（用户可能只配了 registry 域）。
 */
export function shouldProbeRegistryHost(host: string): boolean {
    return !isDomainAllowed(host, DEFAULT_ALLOWED_DOMAINS)
}

export function isCrossDomain302(status: number, location: string | null | undefined, registryHost: string): string | undefined {
    if (status !== 302 || !location) {
        return undefined
    }
    let resolved: string
    try {
        resolved = new URL(location, `https://${registryHost}`).href
    } catch {
        return undefined
    }
    const host = hostOfUrl(resolved)
    if (!host || !isValidRegistryHost(host) || host === registryHost.trim().toLowerCase()) {
        return undefined
    }
    return host
}

async function fetchWithTimeout(
    fetchImpl: typeof fetch,
    url: string,
    init: RequestInit,
    timeoutMs: number,
): Promise<Response> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
        return await fetchImpl(url, { ...init, signal: controller.signal })
    } finally {
        clearTimeout(timer)
    }
}

/** 读取一次响应头后立即释放连接（探测不消费响应体） */
async function drain(response: Response): Promise<void> {
    try {
        await response.body?.cancel()
    } catch {
        // 释放失败不影响判定：连接由 fetch 的 abort / 超时兜底
    }
}

/**
 * 探测单个包的 tarball 302 跨域跳转。
 *
 * @returns 命中时的 registry / tarball / location / host；未命中或异常返回 undefined
 */
async function probePackage(
    registryHost: string,
    packageName: string,
    options: { fetchImpl: typeof fetch, timeoutMs: number, endpoint?: RegistryEndpoint },
): Promise<TarballRedirectEvidence | undefined> {
    const base = `${options.endpoint?.protocol ?? 'https:'}//${registryHost}${options.endpoint?.port ? `:${options.endpoint.port}` : ''}`
    let metadata: { versions?: Record<string, { dist?: { tarball?: unknown } }> } | undefined
    const metadataResponse = await fetchWithTimeout(
        options.fetchImpl,
        `${base}/${registryMetadataPath(packageName)}`,
        { redirect: 'manual', headers: { accept: 'application/json' } },
        options.timeoutMs,
    )
    if (metadataResponse.status !== 200) {
        await drain(metadataResponse)
        return undefined
    }
    try {
        metadata = await metadataResponse.json() as typeof metadata
    } catch {
        return undefined
    }
    const distTags = (metadata as { 'dist-tags'?: { latest?: unknown } } | undefined)?.['dist-tags']
    const versionKeys = Object.keys(metadata?.versions ?? {})
    const latestTag = typeof distTags?.latest === 'string' ? distTags.latest : versionKeys.at(-1)
    const tarball = latestTag ? metadata?.versions?.[latestTag]?.dist?.tarball : undefined
    if (typeof tarball !== 'string') {
        return undefined
    }
    // tarball 必须指回受信 registry：跨域 URL 由元数据直接声明，不属 302 补录面
    const tarballUrl = new URL(tarball, base)
    if (hostOfUrl(tarballUrl.href) !== registryHost) {
        return undefined
    }
    const headResponse = await fetchWithTimeout(
        options.fetchImpl,
        tarballUrl.href,
        { method: 'HEAD', redirect: 'manual' },
        options.timeoutMs,
    )
    let location = headResponse.headers.get('location')
    let status = headResponse.status
    await drain(headResponse)
    // 部分 registry 不支持 HEAD：回退 GET 只取响应头（不读响应体）
    if (status === 405 || status === 501 || status === 403) {
        const getResponse = await fetchWithTimeout(
            options.fetchImpl,
            tarballUrl.href,
            { method: 'GET', redirect: 'manual' },
            options.timeoutMs,
        )
        status = getResponse.status
        location = getResponse.headers.get('location')
        await drain(getResponse)
    }
    const host = isCrossDomain302(status, location, registryHost)
    if (!host) {
        return undefined
    }
    return {
        registry: registryHost,
        tarball: redactUrlHostPath(tarballUrl.href),
        location: location ? redactUrlHostPath(location) : '',
        host,
    }
}

/**
 * 发现「受信 registry 经 302 跳转到独立 CDN」的目标域（结果按 workDir + registry 集合缓存）。
 * fail-open：任何异常只降级为 warning，返回空 hosts，由调用方保持既有白名单行为。
 */
export async function discoverTarballRedirectHosts(
    options: TarballRedirectDiscoveryOptions,
): Promise<TarballRedirectDiscoveryResult> {
    const registryHosts = [...new Set(
        options.registryHosts.map((host) => host.trim().toLowerCase()).filter((host) => isValidRegistryHost(host)),
    )]
    if (registryHosts.length === 0) {
        return { hosts: [], evidence: [] }
    }
    const endpointsKey = (options.registryEndpoints ?? [])
        .map((endpoint) => `${endpoint.host}${endpoint.protocol}${endpoint.port ? `:${endpoint.port}` : ''}`)
        .join(',')
    const cacheKey = `${options.workDir}|${registryHosts.join(',')}|${endpointsKey}`
    const cached = cache.get(cacheKey)
    if (cached) {
        return cached
    }
    const result = await discoverTarballRedirectHostsUncached({ ...options, registryHosts })
    if (cache.size >= MAX_CACHE_ENTRIES) {
        cache.clear()
    }
    cache.set(cacheKey, result)
    return result
}

async function discoverTarballRedirectHostsUncached(
    options: TarballRedirectDiscoveryOptions & { registryHosts: string[] },
): Promise<TarballRedirectDiscoveryResult> {
    const fetchImpl = options.fetchImpl ?? globalThis.fetch
    const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
    const maxPackages = options.maxPackages ?? DEFAULT_MAX_PACKAGES
    const deadlineMs = options.deadlineMs ?? DEFAULT_DEADLINE_MS
    const startedAt = Date.now()
    if (typeof fetchImpl !== 'function') {
        return { hosts: [], evidence: [], warning: '当前运行时无 fetch，跳过 tarball 302 补录探测' }
    }
    const read = options.readPackageJson
        ?? ((path: string) => readFileSync(path, 'utf-8'))
    let packageNames: string[] = []
    try {
        packageNames = extractDirectDependencyNames(read(join(options.workDir, 'package.json')), maxPackages)
    } catch {
        return { hosts: [], evidence: [], warning: 'workDir 无 package.json，跳过 tarball 302 补录探测' }
    }
    if (packageNames.length === 0) {
        return { hosts: [], evidence: [] }
    }
    const endpointOf = new Map(
        (options.registryEndpoints ?? []).map((endpoint) => [endpoint.host, endpoint]),
    )
    const probeHosts = options.registryHosts.filter((host) => shouldProbeRegistryHost(host))
    if (probeHosts.length === 0) {
        return { hosts: [], evidence: [] }
    }
    const evidence: TarballRedirectEvidence[] = []
    for (const registryHost of probeHosts) {
        for (const packageName of packageNames) {
            if (evidence.length >= MAX_EVIDENCE || Date.now() - startedAt >= deadlineMs) {
                break
            }
            try {
                const hit = await probePackage(registryHost, packageName, {
                    fetchImpl,
                    timeoutMs,
                    endpoint: endpointOf.get(registryHost),
                })
                if (hit && !evidence.some((item) => item.host === hit.host)) {
                    evidence.push(hit)
                }
            } catch {
                // 单包探测失败不阻断其余探测（fail-open）
            }
        }
        if (evidence.length >= MAX_EVIDENCE || Date.now() - startedAt >= deadlineMs) {
            break
        }
    }
    return {
        hosts: [...new Set(evidence.map((item) => item.host))],
        evidence,
    }
}

/**
 * 把补录证据转成外联审计记录（`registry-redirect` 来源）。
 * 目标形态 `<registry> -> <补录 host>`：同时带出「哪个受信 registry」与「302 目标域」，
 * 使补录事件可从 RunResult / 报告复算，且不含 path / 查询串（无凭据外带面）。
 */
export function buildRedirectAuditEntries(
    evidence: readonly TarballRedirectEvidence[],
    time: string = new Date().toISOString(),
): NetworkAuditEntry[] {
    return evidence.map((item) => ({
        time,
        source: 'registry-redirect',
        method: 'GET',
        target: `${item.registry} -> ${item.host}`,
    }))
}
