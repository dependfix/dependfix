import { safeSummary } from '../waivers/read'
import type { GateAlert, GateSeverity, GateSourceName, GateSourceStatus, GateTokens } from './types'

const DEFAULT_API_BASE = 'https://api.github.com'
const DEFAULT_PER_PAGE = 100
const DEFAULT_MAX_PAGES = 20
const DEFAULT_TIMEOUT_MS = 10_000
const DEFAULT_MAX_ATTEMPTS = 3
const DEFAULT_RETRY_DELAY_MS = 200
const MAX_RETRY_WAIT_MS = 30_000
const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504])
const EXACT_VERSION_PATTERN = /^[vV]?\d+(?:\.\d+)*(?:[-+][0-9A-Za-z.+-]+)?$/
const ALLOWED_SEVERITIES = new Set(['critical', 'high', 'medium', 'low'])

export interface FetchGateAlertsOptions {
    repo: string
    tokens: Pick<GateTokens, 'dependabot' | 'codeScanning'>
    codeScanningEnabled?: boolean
    apiBase?: string
    fetchImpl?: typeof fetch
    sleep?: (ms: number) => Promise<void>
    maxPages?: number
    perPage?: number
    timeoutMs?: number
    maxAttempts?: number
    retryDelayMs?: number
}

export interface FetchGateAlertsResult {
    alerts: GateAlert[]
    sources: GateSourceStatus[]
}

/**
 * 线性去除字符串末尾连续斜杠，语义等价于 legacy `.replace(/\/+$/, '')`。
 * 使用单次反向扫描避免 `/\/+$/` 在非尾部重复斜杠上触发 js/polynomial-redos（Code Scanning #34）；
 * 不做截断 / 不改容错语义。
 */
export function stripTrailingSlashes(value: string): string {
    let end = value.length
    while (end > 0 && value.charCodeAt(end - 1) === 47) {
        end -= 1
    }
    return end === value.length ? value : value.slice(0, end)
}

interface RequestContext {
    fetchImpl: typeof fetch
    sleep: (ms: number) => Promise<void>
    maxPages: number
    perPage: number
    timeoutMs: number
    maxAttempts: number
    retryDelayMs: number
}

class SourceFailure extends Error {
    constructor(readonly state: string, message: string) {
        super(message)
        this.name = 'SourceFailure'
    }
}

interface PagesResult {
    items: unknown[]
    pages: number
    requests: number
}

/**
 * 只读拉取 Dependabot + Code Scanning 告警（open + dismissed 双状态）。
 * 仅发起 GET 到告警列表端点；不调用 dismiss / PATCH / PR / 修复等任何写 API。
 * 失败（缺 token / 401 / 403 / 404 / 429 重试耗尽 / 超时 / 分页超限 / 响应非法）整源 fail-closed。
 */
export async function fetchGateAlerts(options: FetchGateAlertsOptions): Promise<FetchGateAlertsResult> {
    const apiBase = stripTrailingSlashes(options.apiBase ?? DEFAULT_API_BASE)
    const ctx: RequestContext = {
        fetchImpl: options.fetchImpl ?? globalThis.fetch,
        sleep: options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms))),
        maxPages: options.maxPages ?? DEFAULT_MAX_PAGES,
        perPage: options.perPage ?? DEFAULT_PER_PAGE,
        timeoutMs: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
        maxAttempts: options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS,
        retryDelayMs: options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS,
    }
    const alerts: GateAlert[] = []
    const sources: GateSourceStatus[] = []

    const dependabot = await fetchSource({
        name: 'dependabot',
        repo: options.repo,
        token: options.tokens.dependabot,
        endpoint: 'dependabot/alerts',
        apiBase,
        ctx,
        normalize: normalizeDependabotAlert,
    })
    sources.push(dependabot.status)
    if (dependabot.status.kind === 'ok') {
        alerts.push(...dependabot.alerts)
    }

    if (options.codeScanningEnabled === false) {
        sources.push({
            name: 'code-scanning',
            kind: 'skipped',
            state: 'disabled',
            detail: 'Code Scanning disabled by configuration',
            pages: 0,
            requests: 0,
        })
    } else {
        const codeScanning = await fetchSource({
            name: 'code-scanning',
            repo: options.repo,
            token: options.tokens.codeScanning,
            endpoint: 'code-scanning/alerts',
            apiBase,
            ctx,
            normalize: normalizeCodeScanningAlert,
        })
        sources.push(codeScanning.status)
        if (codeScanning.status.kind === 'ok') {
            alerts.push(...codeScanning.alerts)
        }
    }

    return { alerts: dedupeAlerts(alerts), sources }
}

interface FetchSourceOptions {
    name: GateSourceName
    repo: string
    token: string
    endpoint: 'dependabot/alerts' | 'code-scanning/alerts'
    apiBase: string
    ctx: RequestContext
    normalize: (raw: unknown, requestedState: 'open' | 'dismissed', repo: string) => GateAlert
}

async function fetchSource(options: FetchSourceOptions): Promise<{ alerts: GateAlert[], status: GateSourceStatus }> {
    const { name, repo, token, endpoint, apiBase, ctx } = options
    if (!token) {
        return {
            alerts: [],
            status: {
                name,
                kind: 'failure',
                state: 'missing-token',
                detail: name === 'dependabot'
                    ? 'missing Dependabot alerts token (set DEPENDFIX_ALERTS_TOKEN or compatible env)'
                    : 'missing Code Scanning token (GITHUB_TOKEN with security-events: read or compatible env)',
                pages: 0,
                requests: 0,
            },
        }
    }
    const collected: GateAlert[] = []
    let pages = 0
    let requests = 0
    try {
        for (const state of ['open', 'dismissed'] as const) {
            const initialUrl = `${apiBase}/repos/${repo}/${endpoint}?state=${state}&per_page=${ctx.perPage}`
            const pageResult = await fetchAllPages(initialUrl, {
                allowedPrefix: `${apiBase}/repos/${repo}/${endpoint}`,
                token,
                ctx,
            })
            pages += pageResult.pages
            requests += pageResult.requests
            for (const raw of pageResult.items) {
                collected.push(options.normalize(raw, state, repo))
            }
        }
        return {
            alerts: collected,
            status: {
                name,
                kind: 'ok',
                state: 'ok',
                detail: `fetched ${collected.length} alert(s) from ${pages} page(s)`,
                pages,
                requests,
            },
        }
    } catch (error) {
        const failure = error instanceof SourceFailure
            ? error
            : new SourceFailure('network-error', error instanceof Error ? error.message : String(error))
        return {
            alerts: [],
            status: {
                name,
                kind: 'failure',
                state: failure.state,
                detail: safeSummary(failure.message),
                pages,
                requests,
            },
        }
    }
}

async function fetchAllPages(
    initialUrl: string,
    options: {
        allowedPrefix: string
        token: string
        ctx: RequestContext
    },
): Promise<PagesResult> {
    const { allowedPrefix, token, ctx } = options
    const items: unknown[] = []
    let next: string | null = initialUrl
    let pageCount = 0
    let requests = 0
    while (next) {
        if (pageCount >= ctx.maxPages) {
            throw new SourceFailure('pagination-limit', `pagination exceeds ${ctx.maxPages} pages`)
        }
        if (!next.startsWith(allowedPrefix) || !isSafeApiUrl(next, allowedPrefix)) {
            throw new SourceFailure('invalid-response', 'pagination link points outside allowed alert endpoint')
        }
        const { response, attempts } = await requestPage(next, token, ctx)
        requests += attempts
        pageCount += 1
        let data: unknown
        try {
            data = await response.json()
        } catch {
            throw new SourceFailure('invalid-response', 'response body is not valid JSON')
        }
        if (!Array.isArray(data)) {
            throw new SourceFailure('invalid-response', 'response is not an array')
        }
        for (const item of data as unknown[]) {
            items.push(item)
        }
        next = parseNextLink(response.headers.get('link'))
    }
    return { items, pages: pageCount, requests }
}

async function requestPage(
    url: string,
    token: string,
    ctx: RequestContext,
): Promise<{ response: Response, attempts: number }> {
    let lastError: SourceFailure | null = null
    for (let attempt = 1; attempt <= ctx.maxAttempts; attempt += 1) {
        let response: Response
        try {
            response = await ctx.fetchImpl(url, {
                method: 'GET',
                headers: {
                    accept: 'application/vnd.github+json',
                    authorization: `Bearer ${token}`,
                    'x-github-api-version': '2022-11-28',
                    'user-agent': 'dependfix-gate',
                },
                signal: typeof AbortSignal?.timeout === 'function' ? AbortSignal.timeout(ctx.timeoutMs) : undefined,
            })
        } catch (error) {
            const failure = new SourceFailure(isTimeoutError(error) ? 'timeout' : 'network-error', error instanceof Error ? error.message : String(error))
            if (attempt >= ctx.maxAttempts) {
                throw failure
            }
            lastError = failure
            await ctx.sleep(ctx.retryDelayMs * attempt)
            continue
        }
        if (response.ok) {
            return { response, attempts: attempt }
        }
        const retryable = RETRYABLE_STATUS.has(response.status)
            || (response.status === 403 && isRateLimitResponse(response))
        const failure = new SourceFailure(`http-${response.status}`, await errorDetail(response, response.status))
        if (!retryable || attempt >= ctx.maxAttempts) {
            throw failure
        }
        lastError = failure
        await ctx.sleep(retryWaitMs(response, attempt, ctx.retryDelayMs))
    }
    throw lastError ?? new SourceFailure('network-error', 'request failed')
}

function isRateLimitResponse(response: Response): boolean {
    if (response.headers.get('retry-after') !== null) {
        return true
    }
    return response.headers.get('x-ratelimit-remaining') === '0'
}

function retryWaitMs(response: Response, attempt: number, baseDelayMs: number): number {
    const retryAfter = response.headers.get('retry-after')
    if (retryAfter !== null) {
        const seconds = Number(retryAfter)
        if (Number.isFinite(seconds) && seconds > 0) {
            return Math.min(seconds * 1000, MAX_RETRY_WAIT_MS)
        }
    }
    const reset = response.headers.get('x-ratelimit-reset')
    if (reset !== null) {
        const timestamp = Number(reset)
        if (Number.isFinite(timestamp) && timestamp > 0) {
            return Math.min(Math.max(0, timestamp * 1000 - Date.now()), MAX_RETRY_WAIT_MS)
        }
    }
    return baseDelayMs * attempt
}

function isTimeoutError(error: unknown): boolean {
    const name = error instanceof Error ? error.name : ''
    return name === 'TimeoutError' || name === 'AbortError'
}

async function errorDetail(response: Response, status: number): Promise<string> {
    let body = ''
    try {
        if (typeof response.text === 'function') {
            body = (await response.text()).slice(0, 200)
        }
    } catch {
        // ignore body read error
    }
    const text = `HTTP ${status}${body ? ` ${body}` : ''}`
    if (status === 401 || status === 403) {
        return `${text} (check Dependabot alerts token / Code Scanning security-events: read permission)`
    }
    if (status === 404) {
        return `${text} (source not enabled or repository not accessible)`
    }
    return text
}

function isSafeApiUrl(url: string, allowedPrefix: string): boolean {
    try {
        const parsed = new URL(url)
        const base = new URL(allowedPrefix)
        return parsed.protocol === 'https:' && parsed.origin === base.origin
            && parsed.username === '' && parsed.password === ''
            && parsed.pathname.startsWith(base.pathname)
    } catch {
        return false
    }
}

function parseNextLink(linkHeader: string | null): string | null {
    if (!linkHeader) {
        return null
    }
    for (const part of linkHeader.split(',')) {
        const match = part.match(/<([^>]+)>\s*;\s*rel="next"/)
        if (match) {
            return match[1] ?? null
        }
    }
    return null
}

function normalizeSeverity(raw: unknown): GateSeverity {
    if (typeof raw !== 'string') {
        return 'unknown'
    }
    const normalized = raw.trim().toLowerCase()
    if (normalized === 'moderate') {
        return 'medium'
    }
    return ALLOWED_SEVERITIES.has(normalized) ? normalized as GateSeverity : 'unknown'
}

function mapRuleSeverity(raw: unknown): GateSeverity {
    if (raw === 'error') {
        return 'high'
    }
    if (raw === 'warning') {
        return 'medium'
    }
    if (raw === 'note' || raw === 'none') {
        return 'low'
    }
    return 'unknown'
}

function normalizeAlertState(raw: Record<string, unknown>, requestedState: 'open' | 'dismissed'): 'open' | 'dismissed' {
    if (raw.state === undefined) {
        return requestedState
    }
    if (raw.state === 'open' || raw.state === 'dismissed') {
        return raw.state
    }
    throw new SourceFailure('invalid-response', 'unexpected alert state in response')
}

function normalizeDependabotAlert(rawRaw: unknown, requestedState: 'open' | 'dismissed', _repo: string): GateAlert {
    if (!isPlainObject(rawRaw)) {
        throw new SourceFailure('invalid-response', 'Dependabot alert item is not an object')
    }
    const number = rawRaw.number
    if (typeof number !== 'number' || !Number.isInteger(number)) {
        throw new SourceFailure('invalid-response', 'Dependabot alert number is invalid')
    }
    const advisory = isPlainObject(rawRaw.security_advisory) ? rawRaw.security_advisory : {}
    const vulnerability = isPlainObject(rawRaw.security_vulnerability) ? rawRaw.security_vulnerability : {}
    const dependency = isPlainObject(rawRaw.dependency) ? rawRaw.dependency : {}
    let pkg: Record<string, unknown> = {}
    if (isPlainObject(dependency.package)) {
        pkg = dependency.package
    } else if (isPlainObject(vulnerability.package)) {
        pkg = vulnerability.package
    }
    const advisoryId = typeof advisory.ghsa_id === 'string' && advisory.ghsa_id.trim() ? advisory.ghsa_id : undefined
    const cveId = typeof advisory.cve_id === 'string' && advisory.cve_id.trim() ? advisory.cve_id : undefined
    const severity = normalizeSeverity(advisory.severity ?? vulnerability.severity)
    const scope = dependency.scope === 'runtime' || dependency.scope === 'development' ? dependency.scope : undefined
    const requirement = typeof dependency.version_requirement === 'string' ? dependency.version_requirement.trim() : ''
    const installedVersion = requirement && EXACT_VERSION_PATTERN.test(requirement) ? requirement : undefined
    const identifiers = Array.isArray(advisory.identifiers) ? advisory.identifiers : []
    const cveIds = identifiers
        .filter((item): item is Record<string, unknown> => isPlainObject(item))
        .filter((item) => item.type === 'CVE' && typeof item.value === 'string' && item.value.trim() !== '')
        .map((item) => item.value as string)
    const firstPatched = isPlainObject(vulnerability.first_patched_version) ? vulnerability.first_patched_version.identifier : undefined
    const advisoryVulns = Array.isArray(advisory.vulnerabilities) ? advisory.vulnerabilities : []
    const hasAdvisoryPatch = advisoryVulns.some((item) => isPlainObject(item)
        && isPlainObject(item.first_patched_version)
        && typeof item.first_patched_version.identifier === 'string'
        && item.first_patched_version.identifier.trim() !== '')
    const alert: GateAlert = {
        source: 'dependabot',
        alertNumber: number,
        state: normalizeAlertState(rawRaw, requestedState),
        severity,
        id: advisoryId ?? cveId ?? String(number),
        ...(advisoryId ? { advisoryId } : {}),
        ...(cveIds.length > 0 ? { cveIds } : {}),
        ...(typeof pkg.name === 'string' && pkg.name ? { packageName: pkg.name } : {}),
        ...(typeof pkg.ecosystem === 'string' && pkg.ecosystem ? { packageEcosystem: pkg.ecosystem } : {}),
        ...(typeof dependency.manifest_path === 'string' && dependency.manifest_path ? { manifestPath: dependency.manifest_path } : {}),
        ...(scope ? { scope } : {}),
        ...(installedVersion ? { installedVersion } : {}),
        patchedVersionAvailable: Boolean(firstPatched) || hasAdvisoryPatch,
        ...(typeof rawRaw.dismissed_reason === 'string' && rawRaw.dismissed_reason.trim() ? { dismissedReason: rawRaw.dismissed_reason.trim() } : {}),
        ...(safeHttpsUrl(rawRaw.html_url) ? { url: safeHttpsUrl(rawRaw.html_url) } : {}),
    }
    return alert
}

function normalizeCodeScanningAlert(rawRaw: unknown, requestedState: 'open' | 'dismissed', _repo: string): GateAlert {
    if (!isPlainObject(rawRaw)) {
        throw new SourceFailure('invalid-response', 'Code Scanning alert item is not an object')
    }
    const number = rawRaw.number
    if (typeof number !== 'number' || !Number.isInteger(number)) {
        throw new SourceFailure('invalid-response', 'Code Scanning alert number is invalid')
    }
    const rule = isPlainObject(rawRaw.rule) ? rawRaw.rule : {}
    const instance = isPlainObject(rawRaw.most_recent_instance) ? rawRaw.most_recent_instance : {}
    const location = isPlainObject(instance.location) ? instance.location : {}
    const rawSeverity = rule.security_severity_level ?? rule.severity
    const severity = ALLOWED_SEVERITIES.has(String(rawSeverity).toLowerCase())
        ? normalizeSeverity(rawSeverity)
        : mapRuleSeverity(rawSeverity)
    const ruleId = typeof rule.id === 'string' && rule.id.trim() ? rule.id.trim() : undefined
    const locationPath = typeof location.path === 'string' ? location.path : undefined
    const classifications = Array.isArray(instance.classifications)
        ? instance.classifications.filter((item): item is string => typeof item === 'string')
        : undefined
    return {
        source: 'code-scanning',
        alertNumber: number,
        state: normalizeAlertState(rawRaw, requestedState),
        severity,
        id: ruleId ?? String(number),
        ...(ruleId ? { ruleId } : {}),
        ...(locationPath !== undefined ? { locationPath } : {}),
        ...(classifications && classifications.length > 0 ? { classifications } : {}),
        ...(typeof rawRaw.dismissed_reason === 'string' && rawRaw.dismissed_reason.trim() ? { dismissedReason: rawRaw.dismissed_reason.trim() } : {}),
        ...(safeHttpsUrl(rawRaw.html_url) ? { url: safeHttpsUrl(rawRaw.html_url) } : {}),
    }
}

function safeHttpsUrl(value: unknown): string | undefined {
    if (typeof value !== 'string') {
        return undefined
    }
    const trimmed = value.trim()
    if (!/^https:\/\/[^\s<>"']+$/i.test(trimmed)) {
        return undefined
    }
    try {
        const parsed = new URL(trimmed)
        return parsed.protocol === 'https:' ? trimmed : undefined
    } catch {
        return undefined
    }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function dedupeAlerts(alerts: GateAlert[]): GateAlert[] {
    const seen = new Set<string>()
    const result: GateAlert[] = []
    for (const alert of alerts) {
        const key = `${alert.source}:${alert.alertNumber}`
        if (seen.has(key)) {
            continue
        }
        seen.add(key)
        result.push(alert)
    }
    return result
}
