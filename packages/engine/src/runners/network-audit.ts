import { createServer, request as httpRequest, type Server } from 'node:http'
import { connect, type Socket } from 'node:net'
import type { Duplex } from 'node:stream'

/**
 * 执行期网络外联审计 + 出站白名单拦截（安全治理：恶意脚本外联回传/下载 payload 的事故溯源与阻断）。
 *
 * 捕获面（实证驱动，2026-08-14）：
 * - **命令输出 URL 提取**（主）：执行命令 stdout/stderr 中的 http(s) URL——
 *   pnpm install 输出含完整 tarball URL（registry 域名 + 包名 + 版本），
 *   确定性捕获 pnpm/npm 的 registry 外联（pnpm 11 undici 直连不走代理 env，实证确认）
 * - **本地拦截代理**（辅）：注入 HTTP(S)_PROXY 捕获尊重代理的工具（curl/wget/npm CLI/git http）；
 *   仅当环境无既有代理时注入（覆盖用户代理会破坏其网络行为，稳定性优先）；
 *   **deny-by-default**：非白名单域名的 CONNECT/HTTP 请求直接 502 拒绝（不建上游连接），
 *   记录为违规外联（`violation`）；白名单命中才放行（registry/GitHub 默认域 + 可配置扩展）
 * - 覆盖边界：undici 直连（node fetch/https.request 默认不读代理 env）不在连接级拦截范围——
 *   命令输出 URL 提取对这类外联提供冗余判定（攻击者绕过代理 env 也会被命中并归类违规）
 *
 * 无敏感信息：仅记录方法 + 目标（host/URL），不记录请求体与响应体。
 */

// 形状与 `@dependfix/core` 的报告契约同源（RunResult.networkAudit 直接落同一类型）
import { redactNetworkTarget, type NetworkAuditEntry, type NetworkAuditSource } from '@dependfix/core'
export type { NetworkAuditEntry, NetworkAuditSource }

export interface NetworkAudit {
    /** 审计代理地址（未注入时为 undefined） */
    proxyUrl?: string
    /** 生效的出站白名单（默认清单 + 配置扩展；deny-by-default 判定依据） */
    allowedDomains: string[]
    /** 已收集的外联记录（代理捕获 + 输出提取合并，追加即生效） */
    entries: NetworkAuditEntry[]
    /** 非白名单外联违规（deny-by-default 拦截记录；同步存在于 entries） */
    violations: NetworkAuditEntry[]
    /** 追加一条记录（命令输出 URL 提取用，白名单命中路径） */
    addEntries(entries: NetworkAuditEntry[]): void
    /** 追加一条违规外联（非白名单；同时进入 entries 与 violations） */
    addViolation(entry: NetworkAuditEntry): void
    /** 停止审计（关闭代理服务器，幂等） */
    stop(): Promise<void>
}

const CONNECT_TIMEOUT_MS = 10_000

/**
 * 停止审计时的兜底等待上限。
 *
 * `server.close()` 要等全部连接结束才回调；CONNECT 隧道在 upgrade 后被移出 `closeAllConnections()`
 * 的追踪集（但仍计入 net server 连接数），因此调用方必须先销毁自有隧道。本上限只兜底未知句柄：
 * 超时即放弃等待，避免把一个已经收尾的运行永远吊在 `stop()` 上（生产实证：整轮运行被拖到
 * 30 分钟上限后才 abort）。
 */
const STOP_TIMEOUT_MS = 2_000

/**
 * 关闭 HTTP server，最多等待 `timeoutMs`。
 *
 * 不区分「正常关闭」与「超时放弃」——调用方的语义是「停止审计」，记录在调用前已可读；
 * 超时分支通过 `onTimeout` 留痕（是否采集现场由调用方决定）。
 */
export function closeServerBounded(
    server: Server,
    timeoutMs: number,
    onTimeout?: () => void,
): Promise<void> {
    return new Promise<void>((resolve) => {
        let settled = false
        // 先建定时器再调 close：close 回调若是同步的，也必须能清掉它
        const timer = setTimeout(() => {
            if (settled) {
                return
            }
            settled = true
            onTimeout?.()
            resolve()
        }, timeoutMs)
        server.close(() => {
            if (settled) {
                return
            }
            settled = true
            clearTimeout(timer)
            resolve()
        })
    })
}

/**
 * 默认出站白名单（网络白名单治理决策：registry + 常见镜像站 + GitHub API/资产域 + 受信任构建工具文档站）。
 * - `*.npmjs.org` 覆盖 npm registry 全子域（含 registry.npmjs.org 的 tarball 下载域）
 * - **常见镜像站 / 企业 registry**（`*.npmmirror.com` / `registry.yarnpkg.com` / `npm.jsr.io` /
 *   `mirrors.cloud.tencent.com` / `repo.huaweicloud.com` / `npm.pkg.github.com`）：
 *   registry 指向镜像源时 tarball 会 302 到独立 CDN 域（如 `registry.npmmirror.com` → `cdn.npmmirror.com`），
 *   registry 域与 CDN 域必须**成对登记**——只放 registry 域会退化为「metadata 通、tarball 仍被拦」。
 *   `*.npmmirror.com` 用通配是必需而非偷懒（registry 与 CDN 同属该域）；企业私服自带的独立 CDN 域
 *   由「受信 registry 的 tarball 302 跨域补录」覆盖（见 tarball-redirect-discovery.ts），
 *   非 302 形态仍需显式补 `DEPENDFIX_ALLOWED_DOMAINS`。
 * - GitHub 相关：REST API（api.github.com）、git clone/网页（github.com）、
 *   release 资产（objects.githubusercontent.com / release-assets.githubusercontent.com）、
 *   raw 文件（raw.githubusercontent.com）。`release-assets.githubusercontent.com` 是 2025 年起
 *   Release 资产下载的重定向落地域（实测运行日志：`github.com/.../releases/download/...` 302 到该域），
 *   只登记 `objects.githubusercontent.com` 会把合法资产下载判成 network_violation
 * - `rolldown.rs` = vite 6/7 Rust 实现官方文档站；vite 跨 major 升级 verification 阶段命令输出
 *   会出现 `https://rolldown.rs/reference/...` 链接（verification-runner 命令输出 URL 提取会捕获），
 *   不放行则合法 verification 被误判 network_violation → run exitCode=1
 * 需要更多域时通过环境变量扩展（见 readAllowedDomains）、workDir 配置面动态发现（见 discoverRegistryHosts）、
 * 或受信 registry 的 tarball 302 跨域补录（见 discoverTarballRedirectHosts）。
 */
export const DEFAULT_ALLOWED_DOMAINS = [
    '*.npmjs.org',
    '*.npmmirror.com',
    'registry.yarnpkg.com',
    'npm.jsr.io',
    'mirrors.cloud.tencent.com',
    'repo.huaweicloud.com',
    'npm.pkg.github.com',
    'api.github.com',
    'github.com',
    'objects.githubusercontent.com',
    'release-assets.githubusercontent.com',
    'raw.githubusercontent.com',
    'rolldown.rs',
] as const

/**
 * 从环境读取出站白名单：默认清单 + 扩展域（逗号分隔，追加不替换）。
 * 读取顺序：`DEPENDFIX_ALLOWED_DOMAINS` 优先，回退裸 `ALLOWED_DOMAINS`
 * （与 CLI 配置层的 DEPENDFIX_ 前缀惯例一致，同时兼容决策文档中的裸变量名）。
 * 空/未配置 → 仅默认清单。
 */
export function readAllowedDomains(env: NodeJS.ProcessEnv = process.env): string[] {
    const raw = env.DEPENDFIX_ALLOWED_DOMAINS ?? env.ALLOWED_DOMAINS
    if (!raw) {
        return [...DEFAULT_ALLOWED_DOMAINS]
    }
    const extra = raw.split(',').map((s) => s.trim()).filter(Boolean)
    return [...new Set([...DEFAULT_ALLOWED_DOMAINS, ...extra])]
}

/**
 * 从外联目标提取主机名（去协议、去路径、去端口；IPv6 方括号形式保留括号）。
 * - `host:port` / `https://host/path` / `host` → `host`
 * - `[::1]:443` → `[::1]`
 */
export function extractHostname(target: string): string {
    let t = target.trim()
    const protoIdx = t.indexOf('://')
    if (protoIdx >= 0) {
        t = t.slice(protoIdx + 3)
    }
    const slashIdx = t.indexOf('/')
    if (slashIdx >= 0) {
        t = t.slice(0, slashIdx)
    }
    if (t.startsWith('[')) {
        const close = t.indexOf(']')
        return close >= 0 ? t.slice(0, close + 1) : t
    }
    const colonIdx = t.lastIndexOf(':')
    return colonIdx >= 0 ? t.slice(0, colonIdx) : t
}

/**
 * 白名单命中判定（大小写不敏感）。
 * - `*.domain` 通配符：匹配任意**子域**（`sub.domain`、`a.b.domain`），不含裸 `domain` 本身；
 *   边界由前导点保证（`evilnpmjs.org` 不会被 `*.npmjs.org` 命中）
 * - 其他条目：主机名精确匹配（IPv6 需带方括号，与 extractHostname 输出一致）
 */
export function isDomainAllowed(hostname: string, allowedDomains: readonly string[]): boolean {
    const host = hostname.trim().toLowerCase()
    return allowedDomains.some((pattern) => {
        const p = pattern.trim().toLowerCase()
        if (p.startsWith('*.')) {
            const base = p.slice(2)
            return host.length > base.length + 1 && host.endsWith(`.${base}`)
        }
        return host === p
    })
}

/**
 * 将外联目标最小化为报告安全形态：仅保留 host[:port]，丢弃路径与查询串。
 * deny-by-default 拦截的证据字段不落 payload——恶意脚本通过 URL query 外带凭据时，
 * 网络层已拦截但查询串不得原样回显进报告/日志（防御纵深，最小暴露）。
 * - `evil.example.com:443`（CONNECT）→ 原样
 * - `https://evil.example.com/exfil?token=x` → `evil.example.com`
 * - `[::1]:443` / `http://host:8080/path` → 保留方括号/端口
 * - 空/无法解析 → `<unknown-target>`（防报告出现空目标）
 */
export function redactUrlForReport(target: string): string {
    // 与 @dependfix/core 的报告脱敏同源（剥离协议 / 路径 / 查询串 / URL 内联凭据）
    return redactNetworkTarget(target)
}

export interface StartNetworkAuditOptions {
    /** 出站白名单（deny-by-default 判定）；缺省 = 默认清单 + 环境变量扩展 + extraAllowedDomains */
    allowedDomains?: string[]
    /**
     * 追加域（如从 workDir 配置面动态发现的 registry host）。
     * 仅在与 `allowedDomains` 同时缺省时与「默认清单 + 环境变量扩展」合并；显式传 `allowedDomains` 时以它为准。
     */
    extraAllowedDomains?: string[]
}

/**
 * 启动本地网络拦截代理（127.0.0.1 随机端口）。
 * 支持 CONNECT 隧道（HTTPS）与明文 HTTP 转发；deny-by-default：非白名单目标
 * 返回 502/销毁 socket 且不建立上游连接，并记录违规外联；白名单命中才转发
 * （转发失败仍返回 502，不挂死调用方）。停止后服务器关闭。
 */
export async function startNetworkAudit(options?: StartNetworkAuditOptions): Promise<NetworkAudit> {
    const allowedDomains = options?.allowedDomains
        ?? [...new Set([...readAllowedDomains(), ...(options?.extraAllowedDomains ?? [])])]
    const entries: NetworkAuditEntry[] = []
    const violations: NetworkAuditEntry[] = []
    const server: Server = createServer()
    /**
     * 已 upgrade 的 CONNECT 隧道两端 socket。
     *
     * upgrade 之后 socket 被移出 `server.closeAllConnections()` 的追踪集，但仍计入 net server
     * 的连接数：`server.close()` 要等它结束，而 `closeAllConnections()` 又关不到它
     * → 不显式销毁会永久挂住（运行时收尾被拖死）。
     */
    const tunnelSockets = new Set<Duplex>()
    const trackTunnelSocket = (socket: Duplex): void => {
        tunnelSockets.add(socket)
        socket.once('close', () => tunnelSockets.delete(socket))
    }

    server.on('connect', (req, clientSocket, head) => {
        const target = req.url ?? ''
        trackTunnelSocket(clientSocket)
        const baseEntry: NetworkAuditEntry = {
            time: new Date().toISOString(),
            source: 'proxy',
            method: 'CONNECT',
            target,
        }

        const host = extractHostname(target)
        const allowed = isDomainAllowed(host, allowedDomains)
        // 违规记录带 violation 标记（entries 与 violations 共享同一对象，审计完整性 + 标记一致）
        const entry = allowed ? baseEntry : { ...baseEntry, violation: true }
        entries.push(entry)
        if (!allowed) {
            violations.push(entry)
            // deny-by-default：直接 502 拒绝，不建立上游连接
            clientSocket.write('HTTP/1.1 502 Bad Gateway\r\n\r\n')
            clientSocket.end()
            return
        }

        const idx = target.lastIndexOf(':')
        const upstreamHost = target.slice(0, idx)
        const port = Number.parseInt(target.slice(idx + 1), 10) || 443

        const upstream: Socket = connect(port, upstreamHost)
        trackTunnelSocket(upstream)
        const timer = setTimeout(() => {
            upstream.destroy()
            clientSocket.destroy()
        }, CONNECT_TIMEOUT_MS)

        upstream.on('connect', () => {
            clearTimeout(timer)
            clientSocket.write('HTTP/1.1 200 Connection Established\r\n\r\n')
            if (head && head.length > 0) {
                upstream.write(head)
            }
            upstream.pipe(clientSocket)
            clientSocket.pipe(upstream)
        })
        upstream.on('error', () => {
            clearTimeout(timer)
            clientSocket.destroy()
        })
        clientSocket.on('error', () => {
            clearTimeout(timer)
            upstream.destroy()
        })
    })

    server.on('request', (req, res) => {
        const hostHeader = req.headers.host ?? ''
        const target = `${hostHeader}${req.url ?? ''}`
        const baseEntry: NetworkAuditEntry = {
            time: new Date().toISOString(),
            source: 'proxy',
            method: req.method ?? 'GET',
            target,
        }

        const host = extractHostname(hostHeader)
        const allowed = isDomainAllowed(host, allowedDomains)
        // 违规记录带 violation 标记（entries 与 violations 共享同一对象）
        const entry = allowed ? baseEntry : { ...baseEntry, violation: true }
        entries.push(entry)
        if (!allowed) {
            violations.push(entry)
            // deny-by-default：直接 502 拒绝，不转发上游
            res.statusCode = 502
            res.end()
            return
        }

        const port = Number.parseInt(hostHeader.split(':')[1], 10) || 80
        const proxyReq = httpRequest({
            host,
            port,
            path: req.url,
            method: req.method,
            headers: req.headers,
            timeout: CONNECT_TIMEOUT_MS,
        }, (proxyRes) => {
            // 过滤 hop-by-hop 头（Connection/Transfer-Encoding 等逐跳头不应透传给客户端）。
            // 用 Reflect.deleteProperty 代替 delete obj[key]，规避 @typescript-eslint/no-dynamic-delete（警告级 lint 升级为 CI 失败）
            const cleanHeaders: Record<string, string | string[] | number | undefined> = { ...proxyRes.headers }
            for (const hop of ['connection', 'keep-alive', 'transfer-encoding', 'te', 'trailer', 'upgrade', 'proxy-connection']) {
                Reflect.deleteProperty(cleanHeaders, hop)
            }
            res.writeHead(proxyRes.statusCode ?? 500, cleanHeaders)
            proxyRes.pipe(res)
        })
        proxyReq.on('error', () => {
            res.statusCode = 502
            res.end()
        })
        proxyReq.on('timeout', () => {
            proxyReq.destroy()
            res.statusCode = 502
            res.end()
        })
        req.pipe(proxyReq)
    })

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const address = server.address()
    const port = typeof address === 'object' && address ? address.port : 0

    return {
        proxyUrl: `http://127.0.0.1:${port}`,
        allowedDomains,
        entries,
        violations,
        addEntries: (newEntries) => entries.push(...newEntries),
        addViolation: (entry) => {
            const violation: NetworkAuditEntry = { ...entry, violation: true }
            entries.push(violation)
            violations.push(violation)
        },
        // CONNECT 隧道在 upgrade 后不再被 closeAllConnections 追踪（仍计入连接数）：先显式销毁，再走有界关闭。
        // 生产实证（2026-11-13 momei）：只调 closeAllConnections 时 server.close 永不回调，
        // 收尾被拖到运行级上限才 abort（execution_timeout + 工作目录移入 _pending）。
        stop: () => {
            for (const socket of tunnelSockets) {
                socket.destroy()
            }
            tunnelSockets.clear()
            server.closeAllConnections?.()
            return closeServerBounded(server, STOP_TIMEOUT_MS, () => {
                // 超时分支仍可能有未登记的连接：再关一次并留痕（不阻断关闭）
                server.closeAllConnections?.()
                console.warn(
                    `[network-audit] 代理关闭超出 ${STOP_TIMEOUT_MS}ms 等待上限，放弃等待`
                    + '（隧道已销毁；若仍有连接未关闭，按执行日志的诊断分类排查新增句柄）',
                )
            })
        },
    }
}

const URL_PATTERN = /https?:\/\/[^\s"'<>)\]]+/g
/** 单条命令输出提取的外联 URL 数量上限（防恶意脚本输出轰炸撑爆审计记录） */
const MAX_URLS_PER_COMMAND = 100

/**
 * 从命令输出提取外联 URL（去重、限数、截断超长）。
 * 仅提取 http(s) URL；无 URL 返回空数组。
 */
export function extractUrlsFromOutput(output: string): string[] {
    if (!output) {
        return []
    }
    const urls: string[] = []
    for (const match of output.match(URL_PATTERN) ?? []) {
        const clean = match.replace(/[.,;:]+$/, '')
        if (!urls.includes(clean)) {
            urls.push(clean)
        }
        if (urls.length >= MAX_URLS_PER_COMMAND) {
            break
        }
    }
    return urls
}

/** 日志接口（与 PipelineLogger 的最小对齐） */
export interface AuditLogger {
    info(msg: string): void
    debug(msg: string): void
}

/**
 * 输出外联审计记录到执行日志：总数进 info、明细进 debug（verbose 才逐条）。
 * 仅记录方法+目标，无请求/响应体（无敏感信息）。
 */
export function logNetworkAudit(logger: AuditLogger, repo: string, entries: NetworkAuditEntry[]): void {
    if (entries.length === 0) {
        return
    }
    logger.info(`[network-audit] ${repo}: ${entries.length} outbound connection(s) recorded`)
    for (const entry of entries) {
        logger.debug(`[network-audit] ${repo}: ${entry.source} ${entry.method} ${entry.target}`)
    }
}
