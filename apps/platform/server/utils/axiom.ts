/**
 * Axiom 远程日志发送器（自建 fetch，零新依赖、未配置零出网）。
 *
 * 契约与边界见 `docs/design/governance/axiom-remote-logging-m79.md`：
 * - `AXIOM_API_TOKEN` 与 `AXIOM_DATASET_NAME` 同时非空才启用；只配一项时 warn 一次并关闭；
 * - 只转发 `warn` / `error`（`AXIOM_LOG_LEVEL` 可把面收窄到 `error`，`info` 视为非法回退 `warn`）；
 * - 批量缓冲（默认 50 条 / 5s，上限 1000 条丢最旧并计数）；连续 5 次失败熔断 60s；
 * - 发送失败只丢弃该批 + 计数 + 限流 warn，不抛错、不重试、不递归入队；
 * - `AXIOM_DOMAIN` 只允许 https 主机（拒绝 http / userinfo / 路径 / 非 443 端口 / 非法主机）。
 *
 * 单例挂在 `globalThis` 的 symbol 键上：Nitro 打包可能让同一模块出现多份实例，
 * 模块级变量会导致「初始化了但采集端看不见」。
 */
import { sanitizeDeep, sanitizeString } from './sanitize'

/** 默认摄取域（Axiom 全球边缘）；EU 部署可设 `api.eu.axiom.co`。 */
export const AXIOM_DEFAULT_DOMAIN = 'api.axiom.co'

/** 默认批量刷新间隔（毫秒）。 */
export const AXIOM_DEFAULT_FLUSH_INTERVAL_MS = 5000

/** 单批默认上限（条）。 */
export const AXIOM_DEFAULT_BATCH_SIZE = 50

/** 单条请求默认超时（毫秒）。 */
export const AXIOM_DEFAULT_TIMEOUT_MS = 5000

/** 刷新间隔允许范围（毫秒）：过小会形成热定时器，过大则延迟不可控。 */
export const AXIOM_MIN_FLUSH_INTERVAL_MS = 100
export const AXIOM_MAX_FLUSH_INTERVAL_MS = 3_600_000

/** 单批允许范围（条）：上限与缓冲上限一致。 */
export const AXIOM_MIN_BATCH_SIZE = 1
export const AXIOM_MAX_BATCH_SIZE = 1000

/** 单次请求超时允许范围（毫秒）。 */
export const AXIOM_MIN_TIMEOUT_MS = 100
export const AXIOM_MAX_TIMEOUT_MS = 60_000

/** 单条事件字符上限（message 超限截断；整体超限丢弃并计数）。 */
export const AXIOM_MAX_EVENT_CHARS = 32_768

/** 单条消息字符上限（为 meta / JSON 结构预留空间，避免截断后整条仍超限被丢弃）。 */
export const AXIOM_MAX_MESSAGE_CHARS = AXIOM_MAX_EVENT_CHARS - 4096

/** 缓冲上限（条）；超限丢最旧并计数，避免观测故障放大为内存增长。 */
export const AXIOM_MAX_BUFFERED_EVENTS = 1000

/** 连续失败达到该次数后熔断。 */
export const AXIOM_CIRCUIT_FAILURE_THRESHOLD = 5

/** 熔断窗口（毫秒）。 */
export const AXIOM_CIRCUIT_COOLDOWN_MS = 60_000

/** 发送失败告警的最小间隔（毫秒），避免日志风暴。 */
export const AXIOM_WARN_INTERVAL_MS = 60_000

/** 致命路径 best-effort flush 上限（毫秒）。 */
export const AXIOM_FATAL_FLUSH_TIMEOUT_MS = 1500

/** 允许的远程转发级别。 */
export type AxiomLogLevel = 'warn' | 'error'

/** 归一后的配置（token 只在发送器内部使用，不随查询片段下发）。 */
export interface AxiomSettings {
    enabled: boolean
    token: string | null
    dataset: string | null
    domain: string
    logLevel: AxiomLogLevel
    flushIntervalMs: number
    batchSize: number
    timeoutMs: number
}

/** env 解析结果（warnings 只含原因，不含 token / dataset 取值）。 */
export interface AxiomEnvRead {
    settings: AxiomSettings
    warnings: string[]
    /** 半配置：token / dataset 恰好只设置了一项。 */
    partial: boolean
}

/** 对外配置快照：不含 token 原文，调用方可安全序列化。 */
export interface AxiomSettingsSnapshot {
    enabled: boolean
    tokenConfigured: boolean
    dataset: string | null
    domain: string
    logLevel: AxiomLogLevel
    flushIntervalMs: number
    batchSize: number
    timeoutMs: number
}

/** 生成脱敏配置快照（token 只保留「是否已配置」）。 */
export function toAxiomSettingsSnapshot(settings: AxiomSettings): AxiomSettingsSnapshot {
    const { token, ...rest } = settings
    return { ...rest, tokenConfigured: token !== null }
}

/** 单条事件（Axiom `POST /v1/ingest/{dataset}` 的 JSON 数组元素）。 */
export interface AxiomEvent {
    time: string
    data: Record<string, unknown>
}

/** 发送器运行读数（供启动行 / 单测断言）。 */
export interface AxiomSenderStats {
    enabled: boolean
    buffered: number
    dropped: number
    sent: number
    ingested: number
    rejected: number
    failed: number
    consecutiveFailures: number
    circuitOpen: boolean
    circuitOpenUntil: number
}

/** 发送器依赖（全部可注入，单测不触网、不进真实定时器）。 */
export interface AxiomSenderDeps {
    fetchImpl?: typeof fetch
    now?: () => number
    /** 定时器实现（默认 setInterval / clearInterval）。 */
    schedule?: (callback: () => void, intervalMs: number) => unknown
    cancelSchedule?: (handle: unknown) => void
    /** 告警出口（默认 console.warn）；消息已脱敏，且带 `axiomTransport` 标记供 logger 跳过递归。 */
    onWarning?: (message: string, meta: Record<string, unknown>) => void
}

/** 最小转发接口（logger transport 只需该能力，便于注入 stub）。 */
export interface AxiomForwarder {
    enqueue: (
        level: string,
        message: string,
        meta?: Record<string, unknown>,
        options?: { priority?: boolean },
    ) => void
}

const POSITIVE_INT_PATTERN = /^\d+$/

/** 受限主机名（DNS / IP；拒绝空标签、下划线、IPv6 括号等边缘形态）。 */
const HOSTNAME_PATTERN = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/

/**
 * 解析有界正整数 env。
 * 非整数 / 小于下限 / 大于上限一律回退默认值，并回传非法标记供调用方 warn 一次。
 */
export function parseAxiomPositiveInt(
    raw: string | undefined,
    fallback: number,
    min: number = 1,
    max: number = Number.MAX_SAFE_INTEGER,
): { value: number, invalid: boolean } {
    if (raw === undefined || raw.trim() === '') {
        return { value: fallback, invalid: false }
    }
    const normalized = raw.trim()
    if (!POSITIVE_INT_PATTERN.test(normalized)) {
        return { value: fallback, invalid: true }
    }
    const value = Number(normalized)
    return Number.isSafeInteger(value) && value >= min && value <= max
        ? { value, invalid: false }
        : { value: fallback, invalid: true }
}

/**
 * 解析摄取域。
 * 允许 `https://host` 或裸 host；拒绝 http / userinfo / 路径 / 非 443 端口 / 非法主机。
 * 返回原因码而非原始值：告警不得回显运维配置内容。
 */
export function parseAxiomDomain(raw: string | undefined): {
    domain: string
    invalid: 'scheme' | 'userinfo' | 'path' | 'port' | 'host' | null
} {
    if (raw === undefined || raw.trim() === '') {
        return { domain: AXIOM_DEFAULT_DOMAIN, invalid: null }
    }
    let rest = raw.trim()
    if (/^[a-z][a-z\d+.-]*:\/\//i.test(rest)) {
        if (!/^https:\/\//i.test(rest)) {
            return { domain: AXIOM_DEFAULT_DOMAIN, invalid: 'scheme' }
        }
        rest = rest.slice('https://'.length)
    }
    if (rest.includes('@')) {
        return { domain: AXIOM_DEFAULT_DOMAIN, invalid: 'userinfo' }
    }
    if (/[/?#]/.test(rest)) {
        return { domain: AXIOM_DEFAULT_DOMAIN, invalid: 'path' }
    }
    const match = /^([^:]+)(?::(\d+))?$/.exec(rest)
    if (!match?.[1]) {
        return { domain: AXIOM_DEFAULT_DOMAIN, invalid: 'host' }
    }
    const host = match[1]
    const port = match[2]
    if (port !== undefined && port !== '443') {
        return { domain: AXIOM_DEFAULT_DOMAIN, invalid: 'port' }
    }
    const normalizedHost = host.toLowerCase()
    if (!HOSTNAME_PATTERN.test(normalizedHost)) {
        return { domain: AXIOM_DEFAULT_DOMAIN, invalid: 'host' }
    }
    return { domain: normalizedHost, invalid: null }
}

/**
 * 解析远程转发级别。
 * 只接受 `warn` / `error`；`info` 及任何其它值视为非法回退 `warn`（不回显原始值）。
 */
export function parseAxiomLogLevel(raw: string | undefined): { level: AxiomLogLevel, invalid: boolean } {
    if (raw === undefined || raw.trim() === '') {
        return { level: 'warn', invalid: false }
    }
    const normalized = raw.trim().toLowerCase()
    if (normalized === 'warn' || normalized === 'error') {
        return { level: normalized, invalid: false }
    }
    return { level: 'warn', invalid: true }
}

/** 数据集是否含控制字符（逐 code point 遍历，避免 spread 字符串触发 no-misused-spread）。 */
const hasControlCharacter = (value: string): boolean => {
    for (const char of value) {
        const code = char.codePointAt(0) ?? 0
        if (code <= 0x1f || code === 0x7f) {
            return true
        }
    }
    return false
}

/**
 * 从 env 读取 Axiom 配置。
 * 只配一项时 `partial=true` 且 `enabled=false`；warnings 由调用方只输出一次。
 */
export function readAxiomEnv(env: NodeJS.ProcessEnv = process.env): AxiomEnvRead {
    const rawToken = env.AXIOM_API_TOKEN?.trim() || null
    const rawDataset = env.AXIOM_DATASET_NAME?.trim() || null
    const hasControlChar = rawDataset !== null && hasControlCharacter(rawDataset)
    const datasetInvalid = rawDataset !== null && (/^\.{1,2}$/.test(rawDataset) || hasControlChar)
    const token = rawToken
    const dataset = datasetInvalid ? null : rawDataset
    const partial = (rawToken === null) !== (rawDataset === null)
    const domain = parseAxiomDomain(env.AXIOM_DOMAIN)
    const level = parseAxiomLogLevel(env.AXIOM_LOG_LEVEL)
    const flushInterval = parseAxiomPositiveInt(
        env.AXIOM_FLUSH_INTERVAL_MS,
        AXIOM_DEFAULT_FLUSH_INTERVAL_MS,
        AXIOM_MIN_FLUSH_INTERVAL_MS,
        AXIOM_MAX_FLUSH_INTERVAL_MS,
    )
    const batchSize = parseAxiomPositiveInt(
        env.AXIOM_BATCH_SIZE,
        AXIOM_DEFAULT_BATCH_SIZE,
        AXIOM_MIN_BATCH_SIZE,
        AXIOM_MAX_BATCH_SIZE,
    )
    const timeout = parseAxiomPositiveInt(
        env.AXIOM_TIMEOUT_MS,
        AXIOM_DEFAULT_TIMEOUT_MS,
        AXIOM_MIN_TIMEOUT_MS,
        AXIOM_MAX_TIMEOUT_MS,
    )

    const warnings: string[] = []
    if (datasetInvalid) {
        warnings.push('[axiom] AXIOM_DATASET_NAME 非法（不允许 . / .. / 控制字符），远程日志通道已关闭')
    }
    if (partial) {
        warnings.push('[axiom] AXIOM_API_TOKEN 与 AXIOM_DATASET_NAME 需同时配置；当前为半配置，远程日志通道已关闭')
    }
    if (domain.invalid === 'scheme') {
        warnings.push(`[axiom] AXIOM_DOMAIN 只允许 https，已回退 ${AXIOM_DEFAULT_DOMAIN}`)
    } else if (domain.invalid === 'userinfo') {
        warnings.push(`[axiom] AXIOM_DOMAIN 不得包含 userinfo，已回退 ${AXIOM_DEFAULT_DOMAIN}`)
    } else if (domain.invalid === 'path') {
        warnings.push(`[axiom] AXIOM_DOMAIN 不得包含路径，已回退 ${AXIOM_DEFAULT_DOMAIN}`)
    } else if (domain.invalid === 'port') {
        warnings.push(`[axiom] AXIOM_DOMAIN 端口只允许 443，已回退 ${AXIOM_DEFAULT_DOMAIN}`)
    } else if (domain.invalid === 'host') {
        warnings.push(`[axiom] AXIOM_DOMAIN 主机名非法，已回退 ${AXIOM_DEFAULT_DOMAIN}`)
    }
    if (level.invalid) {
        warnings.push('[axiom] AXIOM_LOG_LEVEL 只接受 warn / error，已回退 warn')
    }
    for (const [name, invalid, range] of [
        ['AXIOM_FLUSH_INTERVAL_MS', flushInterval.invalid, `${AXIOM_MIN_FLUSH_INTERVAL_MS}-${AXIOM_MAX_FLUSH_INTERVAL_MS}`],
        ['AXIOM_BATCH_SIZE', batchSize.invalid, `${AXIOM_MIN_BATCH_SIZE}-${AXIOM_MAX_BATCH_SIZE}`],
        ['AXIOM_TIMEOUT_MS', timeout.invalid, `${AXIOM_MIN_TIMEOUT_MS}-${AXIOM_MAX_TIMEOUT_MS}`],
    ] as const) {
        if (invalid) {
            warnings.push(`[axiom] ${name} 需在 ${range} 范围内，已回退默认值`)
        }
    }

    return {
        settings: {
            enabled: token !== null && dataset !== null,
            token,
            dataset,
            domain: domain.domain,
            logLevel: level.level,
            flushIntervalMs: flushInterval.value,
            batchSize: batchSize.value,
            timeoutMs: timeout.value,
        },
        warnings,
        partial,
    }
}

/** 级别是否达到转发下限（`error` 只收 error；`warn` 收 warn + error）。 */
export function isAxiomLevelEnabled(threshold: AxiomLogLevel, level: string): boolean {
    if (level === 'warn') {
        return threshold === 'warn'
    }
    return level === 'error'
}

/** 单条请求的硬超时（fetchImpl 忽略 abort 时也必须有界落定）。 */
const withDeadline = async <T>(promise: Promise<T>, timeoutMs: number): Promise<T | null> => {
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
        return await Promise.race([
            promise,
            new Promise<null>((resolve) => {
                timer = setTimeout(() => resolve(null), timeoutMs)
                if (typeof (timer as { unref?: () => void }).unref === 'function') {
                    (timer as { unref: () => void }).unref()
                }
            }),
        ])
    } finally {
        if (timer) {
            clearTimeout(timer)
        }
    }
}

/** 发送失败原因的安全文本（不抛错、不带 token）。 */
const describeError = (error: unknown): string => {
    if (error instanceof Error) {
        return sanitizeString(error.message)
    }
    try {
        return sanitizeString(String(error))
    } catch {
        return 'unknown error'
    }
}

/** BigInt 安全的 JSON 序列化（个别事件含 BigInt 不得毒化整批）。 */
const stringifyEvents = (events: AxiomEvent[]): string => JSON.stringify(
    events,
    (_key, value: unknown) => (typeof value === 'bigint' ? `${value}n` : value),
)

/**
 * Axiom 批量发送器。
 * 所有失败都在内部消化：业务 / logger 调用点永远不因观测通道抛错。
 */
export class AxiomSender implements AxiomForwarder {
    private readonly fetchImpl: typeof fetch
    private readonly now: () => number
    private readonly schedule: (callback: () => void, intervalMs: number) => unknown
    private readonly cancelSchedule: (handle: unknown) => void
    private readonly onWarning: (message: string, meta: Record<string, unknown>) => void
    private readonly settings: AxiomSettings

    private buffer: AxiomEvent[] = []
    private timer: unknown = null
    private inflight: Promise<boolean> | null = null
    private dropped = 0
    private sent = 0
    private ingested = 0
    private rejected = 0
    private failed = 0
    private consecutiveFailures = 0
    private circuitOpenUntil = 0
    private lastWarningAt = Number.NEGATIVE_INFINITY
    private stopped = false
    private readonly autoFlushOnFull: boolean

    constructor(
        settings: AxiomSettings,
        deps: AxiomSenderDeps = {},
        options: { autoStart?: boolean, autoFlushOnFull?: boolean } = {},
    ) {
        // 公开构造面也要有防线：非法数值会形成热定时器或空批热循环
        this.settings = {
            ...settings,
            flushIntervalMs: Math.max(AXIOM_MIN_FLUSH_INTERVAL_MS, Math.min(AXIOM_MAX_FLUSH_INTERVAL_MS, Math.floor(settings.flushIntervalMs) || AXIOM_DEFAULT_FLUSH_INTERVAL_MS)),
            batchSize: Math.max(AXIOM_MIN_BATCH_SIZE, Math.min(AXIOM_MAX_BATCH_SIZE, Math.floor(settings.batchSize) || AXIOM_DEFAULT_BATCH_SIZE)),
            timeoutMs: Math.max(AXIOM_MIN_TIMEOUT_MS, Math.min(AXIOM_MAX_TIMEOUT_MS, Math.floor(settings.timeoutMs) || AXIOM_DEFAULT_TIMEOUT_MS)),
        }
        this.fetchImpl = deps.fetchImpl ?? fetch
        this.now = deps.now ?? (() => Date.now())
        this.schedule = deps.schedule ?? ((callback, intervalMs) => {
            const handle = setInterval(callback, intervalMs)
            if (typeof (handle as { unref?: () => void }).unref === 'function') {
                (handle as { unref: () => void }).unref()
            }
            return handle
        })
        this.cancelSchedule = deps.cancelSchedule ?? ((handle) => clearInterval(handle as ReturnType<typeof setInterval>))
        this.onWarning = deps.onWarning ?? ((message, meta) => console.warn(message, meta))
        this.autoFlushOnFull = options.autoFlushOnFull !== false
        if (options.autoStart !== false && this.settings.enabled) {
            this.timer = this.schedule(() => {
                void this.flushOnce()
            }, this.settings.flushIntervalMs)
        }
    }

    /** 入队一条日志（仅 warn / error；消息与 meta 在入口统一脱敏）。 */
    enqueue(
        level: string,
        message: string,
        meta: Record<string, unknown> = {},
        options: { priority?: boolean } = {},
    ): void {
        if (this.stopped || !this.settings.enabled) {
            return
        }
        if (!isAxiomLevelEnabled(this.settings.logLevel, level)) {
            return
        }
        try {
            // 发送器自身告警带标记，不进入转发缓冲（避免日志环路）
            if (meta.axiomTransport === true) {
                return
            }
            const sanitizedMeta = sanitizeDeep(meta) as Record<string, unknown>
            let sanitizedMessage = sanitizeString(String(message)).replace(/[\r\n]+/g, '\\n')
            if (sanitizedMessage.length > AXIOM_MAX_MESSAGE_CHARS) {
                sanitizedMessage = `${sanitizedMessage.slice(0, AXIOM_MAX_MESSAGE_CHARS)}…[truncated]`
            }
            const event: AxiomEvent = {
                time: new Date(this.now()).toISOString(),
                data: { ...sanitizedMeta, level, message: sanitizedMessage },
            }
            // 单条超限（巨大 meta / 抛错 toJSON）只丢该条，不带坏整批
            try {
                if (stringifyEvents([event]).length > AXIOM_MAX_EVENT_CHARS) {
                    this.dropped += 1
                    return
                }
            } catch {
                this.dropped += 1
                return
            }
            if (options.priority) {
                this.buffer.unshift(event)
            } else {
                this.buffer.push(event)
            }
            if (this.buffer.length > AXIOM_MAX_BUFFERED_EVENTS) {
                const overflow = this.buffer.length - AXIOM_MAX_BUFFERED_EVENTS
                // 优先事件（致命行）在队首：丢弃尾部较新的普通事件，保住本次冲刷目标
                if (options.priority) {
                    this.buffer.splice(this.buffer.length - overflow, overflow)
                } else {
                    this.buffer.splice(0, overflow)
                }
                this.dropped += overflow
            }
            if (!options.priority && this.autoFlushOnFull && this.buffer.length >= this.settings.batchSize) {
                void this.flushOnce()
            }
        } catch {
            // 入队失败只影响本条观测数据，不得影响业务调用点
        }
    }

    /** 发送单批（定时器 / 满批触发）；已有在途请求时复用其结果；熔断期间直接跳过。 */
    async flushOnce(maxTimeoutMs: number = this.settings.timeoutMs): Promise<boolean> {
        if (this.stopped) {
            return false
        }
        if (this.inflight) {
            return this.inflight
        }
        if (this.buffer.length === 0 || this.circuitOpen()) {
            return false
        }
        this.inflight = this.sendBatch(maxTimeoutMs)
        try {
            return await this.inflight
        } finally {
            this.inflight = null
        }
    }

    /** 实际发送一批（已从缓冲摘除；失败只计数，不重新入队）。 */
    private async sendBatch(maxTimeoutMs: number): Promise<boolean> {
        return this.sendEvents(this.buffer.splice(0, this.settings.batchSize), maxTimeoutMs)
    }

    /** 发送给定事件（失败只计数；从不抛错）。 */
    private async sendEvents(events: AxiomEvent[], maxTimeoutMs: number): Promise<boolean> {
        const requestTimeout = Math.max(1, Math.min(maxTimeoutMs, this.settings.timeoutMs))
        const controller = new AbortController()
        const abortTimer = setTimeout(() => controller.abort(), requestTimeout)
        if (typeof (abortTimer as { unref?: () => void }).unref === 'function') {
            (abortTimer as { unref: () => void }).unref()
        }
        try {
            const body = await withDeadline(
                this.fetchImpl(this.buildUrl(), {
                    method: 'POST',
                    headers: {
                        Authorization: `Bearer ${this.settings.token ?? ''}`,
                        'Content-Type': 'application/json',
                    },
                    body: stringifyEvents(events),
                    signal: controller.signal,
                    // Axiom ingest 不应重定向：禁止跟随，避免 Authorization 被转发到意外主机
                    redirect: 'error',
                }),
                requestTimeout,
            )
            if (!body) {
                this.recordFailure(events.length, 'request timed out')
                return false
            }
            if (!body.ok) {
                this.recordFailure(events.length, `HTTP ${body.status}`)
                return false
            }
            const payload = await withDeadline(body.json().catch(() => null), requestTimeout)
            const ingested = typeof (payload as { ingested?: unknown } | null)?.ingested === 'number'
                ? Math.max(0, Number((payload as { ingested: number }).ingested))
                : events.length
            const rejectedCount = typeof (payload as { failed?: unknown } | null)?.failed === 'number'
                ? Math.max(0, Number((payload as { failed: number }).failed))
                : 0
            this.sent += events.length
            this.ingested += ingested
            this.rejected += rejectedCount
            this.consecutiveFailures = 0
            this.circuitOpenUntil = 0
            return true
        } catch (error) {
            this.recordFailure(events.length, describeError(error))
            return false
        } finally {
            clearTimeout(abortTimer)
        }
    }

    /**
     * 冲刷缓冲直到清空 / 熔断 / 截止时间（致命路径与退出前调用）。
     *
     * 与 `flushOnce` 的区别：不等待既有在途请求，直接从队首取批并发发送——
     * 致命行用 priority 入队后能在预算内先发出去；每轮发送再套一层 deadline，
     * 保证即使 fetch 忽略 abort，整体也不会超过预算。
     */
    async flush(timeoutMs: number = this.settings.timeoutMs): Promise<boolean> {
        if (this.stopped) {
            return false
        }
        const deadline = this.now() + Math.max(1, timeoutMs)
        let ok = true
        while (this.buffer.length > 0 && !this.circuitOpen() && this.now() < deadline) {
            const remaining = Math.max(1, deadline - this.now())
            const events = this.buffer.splice(0, this.settings.batchSize)
            const sentOk = await withDeadline(this.sendEvents(events, remaining), remaining)
            if (sentOk !== true) {
                ok = false
                break
            }
        }
        return ok && this.buffer.length === 0
    }

    /** 停止定时器（进程关闭 / 测试隔离）。 */
    stop(): void {
        if (this.stopped) {
            return
        }
        this.stopped = true
        if (this.timer !== null) {
            this.cancelSchedule(this.timer)
            this.timer = null
        }
    }

    /** 运行读数。 */
    getStats(): AxiomSenderStats {
        return {
            enabled: this.settings.enabled,
            buffered: this.buffer.length,
            dropped: this.dropped,
            sent: this.sent,
            ingested: this.ingested,
            rejected: this.rejected,
            failed: this.failed,
            consecutiveFailures: this.consecutiveFailures,
            circuitOpen: this.circuitOpen(),
            circuitOpenUntil: this.circuitOpenUntil,
        }
    }

    private buildUrl(): string {
        return `https://${this.settings.domain}/v1/ingest/${encodeURIComponent(this.settings.dataset ?? '')}`
    }

    private circuitOpen(): boolean {
        if (this.circuitOpenUntil === 0) {
            return false
        }
        if (this.now() < this.circuitOpenUntil) {
            return true
        }
        // 冷却到期：清零计数，使后续连续失败能重新熔断
        this.circuitOpenUntil = 0
        this.consecutiveFailures = 0
        return false
    }

    private recordFailure(count: number, reason: string): void {
        this.failed += count
        this.consecutiveFailures += 1
        if (this.consecutiveFailures >= AXIOM_CIRCUIT_FAILURE_THRESHOLD && this.circuitOpenUntil === 0) {
            this.circuitOpenUntil = this.now() + AXIOM_CIRCUIT_COOLDOWN_MS
            // 熔断开启是状态转折，必须输出（不被 60s 限流吞掉）
            this.maybeWarn(`连续失败 ${this.consecutiveFailures} 次，远程日志通道熔断 ${AXIOM_CIRCUIT_COOLDOWN_MS}ms：${reason}`, true)
            return
        }
        this.maybeWarn(`发送失败，该批已丢弃：${reason}`)
    }

    private maybeWarn(reason: string, force = false): void {
        const now = this.now()
        if (!force && now - this.lastWarningAt < AXIOM_WARN_INTERVAL_MS) {
            return
        }
        this.lastWarningAt = now
        try {
            this.onWarning(`[axiom] ${sanitizeString(reason)}`, { axiomTransport: true })
        } catch {
            // 告警出口故障不得影响发送器状态
        }
    }
}

/** 构造发送器（settings 必须 enabled；非 enabled 时调用方不应创建）。 */
export function createAxiomSender(
    settings: AxiomSettings,
    deps: AxiomSenderDeps = {},
    options: { autoStart?: boolean, autoFlushOnFull?: boolean } = {},
): AxiomSender {
    return new AxiomSender(settings, deps, options)
}

/** 构造运行详情用的 APL 查询片段（服务端生成，前端只复制）。 */
export function buildAxiomQuery(dataset: string, runId: string): string {
    const escapedDataset = dataset.replace(/\\/g, '\\\\').replace(/'/g, '\\\'')
    return `['${escapedDataset}'] | where runId == ${JSON.stringify(runId)}`
}

interface AxiomState {
    settings: AxiomSettings
    sender: AxiomSender | null
    warned: Set<string>
}

const STATE_KEY = Symbol.for('dependfix.platform.axiom')

type AxiomGlobal = typeof globalThis & Record<symbol, AxiomState | undefined>

const DISABLED_SETTINGS: AxiomSettings = {
    enabled: false,
    token: null,
    dataset: null,
    domain: AXIOM_DEFAULT_DOMAIN,
    logLevel: 'warn',
    flushIntervalMs: AXIOM_DEFAULT_FLUSH_INTERVAL_MS,
    batchSize: AXIOM_DEFAULT_BATCH_SIZE,
    timeoutMs: AXIOM_DEFAULT_TIMEOUT_MS,
}

const readState = (): AxiomState => {
    const existing = (globalThis as AxiomGlobal)[STATE_KEY]
    return existing ?? { settings: DISABLED_SETTINGS, sender: null, warned: new Set() }
}

/** 判断两份配置是否等价（重复初始化时复用发送器，避免叠加定时器）。 */
const sameSettings = (left: AxiomSettings, right: AxiomSettings): boolean => (
    left.enabled === right.enabled
    && left.token === right.token
    && left.dataset === right.dataset
    && left.domain === right.domain
    && left.logLevel === right.logLevel
    && left.flushIntervalMs === right.flushIntervalMs
    && left.batchSize === right.batchSize
    && left.timeoutMs === right.timeoutMs
)

/** 初始化选项。 */
export interface InitializeAxiomOptions {
    env?: NodeJS.ProcessEnv
    deps?: AxiomSenderDeps
    /** 测试可关闭定时器（缺省 true）。 */
    autoStart?: boolean
    /** 非法配置告警出口（缺省 console.warn；每个原因只输出一次）。 */
    warn?: (message: string, meta?: Record<string, unknown>) => void
}

/** 初始化结果（供启动行 / 单测断言；settings 为脱敏快照，不含 token）。 */
export interface InitializeAxiomResult {
    enabled: boolean
    initialized: boolean
    settings: AxiomSettingsSnapshot
    sender: AxiomSender | null
}

/**
 * 初始化远程日志单例。
 * 未配置（或半配置）时清空既有发送器并保持零出网；配置未变化时短路复用。
 */
export function initializeAxiomLogging(options: InitializeAxiomOptions = {}): InitializeAxiomResult {
    const { settings, warnings } = readAxiomEnv(options.env ?? process.env)
    const state = readState()
    const warn = options.warn ?? ((message: string, meta?: Record<string, unknown>) => console.warn(message, meta ?? {}))
    for (const warning of warnings) {
        if (state.warned.has(warning)) {
            continue
        }
        state.warned.add(warning)
        warn(warning)
    }

    if (!settings.enabled) {
        state.sender?.stop()
        ;(globalThis as AxiomGlobal)[STATE_KEY] = { settings, sender: null, warned: state.warned }
        return { enabled: false, initialized: false, settings: toAxiomSettingsSnapshot(settings), sender: null }
    }

    if (state.sender && sameSettings(state.settings, settings)) {
        return { enabled: true, initialized: false, settings: toAxiomSettingsSnapshot(settings), sender: state.sender }
    }

    state.sender?.stop()
    const sender = createAxiomSender(settings, options.deps, { autoStart: options.autoStart })
    ;(globalThis as AxiomGlobal)[STATE_KEY] = { settings, sender, warned: state.warned }
    return { enabled: true, initialized: true, settings: toAxiomSettingsSnapshot(settings), sender }
}

/** 当前发送器（未启用 / 未初始化时为 null）。 */
export function getAxiomSender(): AxiomSender | null {
    return readState().sender
}

/** 当前配置快照（不含 token；未初始化时为关闭态）。 */
export function getAxiomSettings(): AxiomSettingsSnapshot {
    return toAxiomSettingsSnapshot(readState().settings)
}

/** 运行详情查询片段：未启用时返回 null（前端据此不渲染入口）。 */
export function getAxiomQueryForRun(runId: string): string | null {
    const { settings, sender } = readState()
    if (!settings.enabled || !sender || !settings.dataset) {
        return null
    }
    return buildAxiomQuery(settings.dataset, runId)
}

/** 进程退出前 best-effort 冲刷（未启用时为 no-op，保持退出路径同步语义）。 */
export async function flushAxiomLogs(timeoutMs: number = AXIOM_FATAL_FLUSH_TIMEOUT_MS): Promise<boolean> {
    const sender = getAxiomSender()
    return sender ? sender.flush(timeoutMs) : true
}

/** 清空单例（测试隔离 / dev 热重载）。 */
export function resetAxiomLogging(): void {
    const state = readState()
    state.sender?.stop()
    delete (globalThis as AxiomGlobal)[STATE_KEY]
}
