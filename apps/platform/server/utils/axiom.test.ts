/**
 * axiom.ts 单测：配置闸门 / 域与级别解析 / 批量发送 / 缓冲上限 / 熔断 / 查询片段。
 * 契约见 `docs/design/governance/axiom-remote-logging-m79.md`；fetch 全部注入 stub，不触网。
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
    AXIOM_CIRCUIT_COOLDOWN_MS,
    AXIOM_DEFAULT_BATCH_SIZE,
    AXIOM_DEFAULT_DOMAIN,
    AXIOM_DEFAULT_FLUSH_INTERVAL_MS,
    AXIOM_DEFAULT_TIMEOUT_MS,
    AXIOM_MAX_BUFFERED_EVENTS,
    AXIOM_MAX_EVENT_CHARS,
    AxiomSender,
    buildAxiomQuery,
    createAxiomSender,
    getAxiomQueryForRun,
    getAxiomSender,
    getAxiomSettings,
    initializeAxiomLogging,
    isAxiomLevelEnabled,
    parseAxiomDomain,
    parseAxiomLogLevel,
    parseAxiomPositiveInt,
    readAxiomEnv,
    resetAxiomLogging,
    type AxiomSettings,
} from './axiom'

const makeSettings = (overrides: Partial<AxiomSettings> = {}): AxiomSettings => ({
    enabled: true,
    token: 'test-token',
    dataset: 'dependfix',
    domain: AXIOM_DEFAULT_DOMAIN,
    logLevel: 'warn',
    flushIntervalMs: AXIOM_DEFAULT_FLUSH_INTERVAL_MS,
    batchSize: AXIOM_DEFAULT_BATCH_SIZE,
    timeoutMs: AXIOM_DEFAULT_TIMEOUT_MS,
    ...overrides,
})

const jsonResponse = (payload: unknown, ok = true, status = 200): Promise<Response> => Promise.resolve({
    ok,
    status,
    json: async () => payload,
} as Response)

const sentBody = (fetchImpl: { mock: { calls: unknown[][] } }): unknown[] => {
    const call = fetchImpl.mock.calls.at(-1)!
    const init = call[1] as { body: string }
    return JSON.parse(init.body) as unknown[]
}

afterEach(() => {
    resetAxiomLogging()
    vi.restoreAllMocks()
})

describe('readAxiomEnv', () => {
    it('stays disabled when both keys are missing (zero egress)', () => {
        const result = readAxiomEnv({})
        expect(result.settings.enabled).toBe(false)
        expect(result.partial).toBe(false)
        expect(result.warnings).toEqual([])
        expect(result.settings.domain).toBe(AXIOM_DEFAULT_DOMAIN)
        expect(result.settings.logLevel).toBe('warn')
    })

    it('treats a single configured key as partial and disabled', () => {
        const tokenOnly = readAxiomEnv({ AXIOM_API_TOKEN: 'abc' })
        expect(tokenOnly.settings.enabled).toBe(false)
        expect(tokenOnly.partial).toBe(true)
        expect(tokenOnly.warnings).toHaveLength(1)
        expect(tokenOnly.warnings[0]).not.toContain('abc')
        const datasetOnly = readAxiomEnv({ AXIOM_DATASET_NAME: 'dependfix' })
        expect(datasetOnly.settings.enabled).toBe(false)
        expect(datasetOnly.partial).toBe(true)
    })

    it('enables when both keys are set and normalizes whitespace', () => {
        const result = readAxiomEnv({ AXIOM_API_TOKEN: '  abc  ', AXIOM_DATASET_NAME: ' dependfix ' })
        expect(result.settings.enabled).toBe(true)
        expect(result.settings.token).toBe('abc')
        expect(result.settings.dataset).toBe('dependfix')
        expect(result.partial).toBe(false)
    })

    it('honors valid domain / level / integer overrides', () => {
        const result = readAxiomEnv({
            AXIOM_API_TOKEN: 'abc',
            AXIOM_DATASET_NAME: 'dependfix',
            AXIOM_DOMAIN: 'https://api.eu.axiom.co',
            AXIOM_LOG_LEVEL: 'ERROR',
            AXIOM_FLUSH_INTERVAL_MS: '1000',
            AXIOM_BATCH_SIZE: '10',
            AXIOM_TIMEOUT_MS: '2000',
        })
        expect(result.settings).toMatchObject({
            domain: 'api.eu.axiom.co',
            logLevel: 'error',
            flushIntervalMs: 1000,
            batchSize: 10,
            timeoutMs: 2000,
        })
        expect(result.warnings).toEqual([])
    })

    it('falls back to warn for info and reports invalid integers without echoing values', () => {
        const result = readAxiomEnv({
            AXIOM_API_TOKEN: 'abc',
            AXIOM_DATASET_NAME: 'dependfix',
            AXIOM_LOG_LEVEL: 'info',
            AXIOM_FLUSH_INTERVAL_MS: '0',
            AXIOM_BATCH_SIZE: '5s',
            AXIOM_TIMEOUT_MS: '-1',
        })
        expect(result.settings.logLevel).toBe('warn')
        expect(result.settings.flushIntervalMs).toBe(AXIOM_DEFAULT_FLUSH_INTERVAL_MS)
        expect(result.settings.batchSize).toBe(AXIOM_DEFAULT_BATCH_SIZE)
        expect(result.settings.timeoutMs).toBe(AXIOM_DEFAULT_TIMEOUT_MS)
        expect(result.warnings).toEqual(expect.arrayContaining([
            expect.stringContaining('AXIOM_LOG_LEVEL'),
            expect.stringContaining('AXIOM_FLUSH_INTERVAL_MS'),
            expect.stringContaining('AXIOM_BATCH_SIZE'),
            expect.stringContaining('AXIOM_TIMEOUT_MS'),
        ]))
    })

    it('rejects out-of-range numeric overrides', () => {
        const result = readAxiomEnv({
            AXIOM_API_TOKEN: 'abc',
            AXIOM_DATASET_NAME: 'dependfix',
            AXIOM_FLUSH_INTERVAL_MS: '50',
            AXIOM_BATCH_SIZE: '2000',
            AXIOM_TIMEOUT_MS: '999999',
        })
        expect(result.settings.flushIntervalMs).toBe(AXIOM_DEFAULT_FLUSH_INTERVAL_MS)
        expect(result.settings.batchSize).toBe(AXIOM_DEFAULT_BATCH_SIZE)
        expect(result.settings.timeoutMs).toBe(AXIOM_DEFAULT_TIMEOUT_MS)
        expect(result.warnings.filter((warning) => warning.includes('范围'))).toHaveLength(3)
    })

    it('disables the channel for invalid dataset names', () => {
        for (const dataset of ['.', '..', 'dep\u0000fix', 'dep\u007ffix']) {
            const result = readAxiomEnv({ AXIOM_API_TOKEN: 'abc', AXIOM_DATASET_NAME: dataset })
            expect(result.settings.enabled).toBe(false)
            expect(result.warnings.join('\n')).toContain('AXIOM_DATASET_NAME')
        }
    })
})

describe('parseAxiomDomain', () => {
    it('accepts bare hosts, https hosts and port 443', () => {
        expect(parseAxiomDomain('api.axiom.co')).toEqual({ domain: 'api.axiom.co', invalid: null })
        expect(parseAxiomDomain('https://api.eu.axiom.co')).toEqual({ domain: 'api.eu.axiom.co', invalid: null })
        expect(parseAxiomDomain('https://API.AXIOM.CO:443')).toEqual({ domain: 'api.axiom.co', invalid: null })
        expect(parseAxiomDomain('')).toEqual({ domain: AXIOM_DEFAULT_DOMAIN, invalid: null })
    })

    it('rejects insecure / userinfo / path / non-443 port / invalid host', () => {
        expect(parseAxiomDomain('http://api.axiom.co')).toMatchObject({ invalid: 'scheme' })
        expect(parseAxiomDomain('https://user:pass@api.axiom.co')).toMatchObject({ invalid: 'userinfo' })
        expect(parseAxiomDomain('https://api.axiom.co/v1')).toMatchObject({ invalid: 'path' })
        expect(parseAxiomDomain('api.axiom.co:8443')).toMatchObject({ invalid: 'port' })
        expect(parseAxiomDomain('bad_host')).toMatchObject({ invalid: 'host' })
        expect(parseAxiomDomain('localhost')).toMatchObject({ invalid: 'host' })
    })

    it('does not echo the raw value in warnings', () => {
        const result = readAxiomEnv({
            AXIOM_API_TOKEN: 'abc',
            AXIOM_DATASET_NAME: 'dependfix',
            AXIOM_DOMAIN: 'https://user:secret@api.axiom.co',
        })
        expect(result.settings.domain).toBe(AXIOM_DEFAULT_DOMAIN)
        expect(result.warnings.join('\n')).not.toContain('user:secret')
    })
})

describe('parseAxiomLogLevel / parseAxiomPositiveInt', () => {
    it('only accepts warn and error', () => {
        expect(parseAxiomLogLevel('warn')).toEqual({ level: 'warn', invalid: false })
        expect(parseAxiomLogLevel('ERROR')).toEqual({ level: 'error', invalid: false })
        expect(parseAxiomLogLevel('info')).toEqual({ level: 'warn', invalid: true })
        expect(parseAxiomLogLevel(undefined)).toEqual({ level: 'warn', invalid: false })
    })

    it('falls back for non-positive / non-integer / out-of-range values', () => {
        expect(parseAxiomPositiveInt(undefined, 7)).toEqual({ value: 7, invalid: false })
        expect(parseAxiomPositiveInt('10', 7)).toEqual({ value: 10, invalid: false })
        expect(parseAxiomPositiveInt('0', 7)).toEqual({ value: 7, invalid: true })
        expect(parseAxiomPositiveInt('1.5', 7)).toEqual({ value: 7, invalid: true })
        expect(parseAxiomPositiveInt('2000', 50, 1, 1000)).toEqual({ value: 50, invalid: true })
        expect(parseAxiomPositiveInt('50', 50, 100, 1000)).toEqual({ value: 50, invalid: true })
    })
})

describe('isAxiomLevelEnabled', () => {
    it('warn includes warn + error; error only includes error', () => {
        expect(isAxiomLevelEnabled('warn', 'warn')).toBe(true)
        expect(isAxiomLevelEnabled('warn', 'error')).toBe(true)
        expect(isAxiomLevelEnabled('error', 'warn')).toBe(false)
        expect(isAxiomLevelEnabled('error', 'error')).toBe(true)
        expect(isAxiomLevelEnabled('warn', 'info')).toBe(false)
    })
})

describe('AxiomSender', () => {
    it('filters levels below the configured threshold', () => {
        const fetchImpl = vi.fn()
        const warnSender = createAxiomSender(makeSettings(), { fetchImpl }, { autoStart: false })
        warnSender.enqueue('info', 'ignored')
        expect(warnSender.getStats().buffered).toBe(0)
        warnSender.enqueue('warn', 'queued')
        expect(warnSender.getStats().buffered).toBe(1)

        const errorSender = createAxiomSender({ ...makeSettings(), logLevel: 'error' }, { fetchImpl }, { autoStart: false })
        errorSender.enqueue('warn', 'ignored')
        errorSender.enqueue('error', 'queued')
        expect(errorSender.getStats().buffered).toBe(1)
    })

    it('sends the encoded dataset URL, bearer header and event array', async () => {
        const fetchImpl = vi.fn(() => jsonResponse({ ingested: 2, failed: 0 }))
        const sender = createAxiomSender(
            makeSettings({ dataset: 'dependfix/logs', batchSize: 5 }),
            { fetchImpl: fetchImpl as unknown as typeof fetch, now: () => Date.parse('2026-12-12T00:00:00Z') },
            { autoStart: false },
        )
        sender.enqueue('warn', 'first', { runId: 'run-1' })
        sender.enqueue('error', 'second')
        const ok = await sender.flush()

        expect(ok).toBe(true)
        expect(fetchImpl).toHaveBeenCalledTimes(1)
        const calls = fetchImpl.mock.calls as unknown as [string, { headers: Record<string, string>, method: string }][]
        const [url, init] = calls[0]!
        expect(url).toBe('https://api.axiom.co/v1/ingest/dependfix%2Flogs')
        expect(init.method).toBe('POST')
        expect(init.headers.Authorization).toBe('Bearer test-token')
        expect(init.headers['Content-Type']).toBe('application/json')
        expect(sentBody(fetchImpl)).toEqual([
            { time: '2026-12-12T00:00:00.000Z', data: { runId: 'run-1', level: 'warn', message: 'first' } },
            { time: '2026-12-12T00:00:00.000Z', data: { level: 'error', message: 'second' } },
        ])
        expect(sender.getStats()).toMatchObject({ sent: 2, ingested: 2, rejected: 0, buffered: 0 })
    })

    it('sanitizes message and meta before buffering', async () => {
        const fetchImpl = vi.fn(() => jsonResponse({ ingested: 1, failed: 0 }))
        const sender = createAxiomSender(makeSettings(), { fetchImpl: fetchImpl as unknown as typeof fetch }, { autoStart: false })
        sender.enqueue('warn', 'clone https://x-access-token:ghp_secret@github.com/o/r.git', {
            token: 'plain-token',
            authorization: 'Bearer abc',
            cookie: 'sid=secret',
            url: 'postgres://user:pass@db:5432/app',
        })
        await sender.flush()

        const payload = JSON.stringify(sentBody(fetchImpl))
        expect(payload).not.toContain('ghp_secret')
        expect(payload).not.toContain('plain-token')
        expect(payload).not.toContain('Bearer abc')
        expect(payload).not.toContain('sid=secret')
        expect(payload).not.toContain('user:pass')
    })

    it('splits buffered events into batches of the configured size', async () => {
        const fetchImpl = vi.fn(() => jsonResponse({ ingested: 2, failed: 0 }))
        const sender = createAxiomSender(
            makeSettings({ batchSize: 2 }),
            { fetchImpl: fetchImpl as unknown as typeof fetch },
            { autoStart: false },
        )
        for (let index = 0; index < 5; index++) {
            sender.enqueue('warn', `event-${index}`)
        }
        await sender.flush()

        expect(fetchImpl).toHaveBeenCalledTimes(3)
        const calls = fetchImpl.mock.calls as unknown as [string, { body: string }][]
        const sizes = calls.map((call) => {
            const init = call[1]
            return (JSON.parse(init.body) as unknown[]).length
        })
        expect(sizes).toEqual([2, 2, 1])
        expect(sender.getStats()).toMatchObject({ sent: 5, buffered: 0 })
    })

    it('drops the oldest events beyond the buffer cap and counts them', () => {
        const sender = createAxiomSender(
            makeSettings({ batchSize: AXIOM_MAX_BUFFERED_EVENTS }),
            {},
            { autoStart: false, autoFlushOnFull: false },
        )
        for (let index = 0; index < AXIOM_MAX_BUFFERED_EVENTS + 5; index++) {
            sender.enqueue('warn', `event-${index}`)
        }
        const stats = sender.getStats()
        expect(stats.buffered).toBe(AXIOM_MAX_BUFFERED_EVENTS)
        expect(stats.dropped).toBe(5)
    })

    it('counts failures, warns once and never throws on non-ok responses', async () => {
        const onWarning = vi.fn()
        const fetchImpl = vi.fn(() => jsonResponse({}, false, 503))
        const sender = createAxiomSender(
            makeSettings(),
            { fetchImpl: fetchImpl as unknown as typeof fetch, onWarning, now: () => 0 },
            { autoStart: false },
        )
        sender.enqueue('warn', 'event')
        await expect(sender.flush()).resolves.toBe(false)
        expect(sender.getStats()).toMatchObject({ failed: 1, buffered: 0, consecutiveFailures: 1 })
        expect(onWarning).toHaveBeenCalledTimes(1)
        expect(onWarning.mock.calls[0]![0]).toContain('HTTP 503')
        expect(onWarning.mock.calls[0]![1]).toEqual({ axiomTransport: true })
    })

    it('bounds a hanging request with a timeout', async () => {
        const fetchImpl = vi.fn((_url: string, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => reject(new Error('aborted')))
        }))
        const sender = createAxiomSender(
            makeSettings({ timeoutMs: 10 }),
            { fetchImpl: fetchImpl as unknown as typeof fetch, onWarning: () => undefined },
            { autoStart: false },
        )
        sender.enqueue('error', 'never sent')
        const startedAt = Date.now()
        await expect(sender.flush()).resolves.toBe(false)
        expect(Date.now() - startedAt).toBeLessThan(1000)
        expect(sender.getStats()).toMatchObject({ failed: 1, buffered: 0 })
    })

    it('opens the circuit after repeated failures and retries after the cooldown', async () => {
        let now = 1_000
        const fetchImpl = vi.fn()
            .mockImplementationOnce(() => jsonResponse({}, false, 500))
            .mockImplementationOnce(() => jsonResponse({}, false, 500))
            .mockImplementationOnce(() => jsonResponse({}, false, 500))
            .mockImplementationOnce(() => jsonResponse({}, false, 500))
            .mockImplementationOnce(() => jsonResponse({}, false, 500))
            .mockImplementationOnce(() => jsonResponse({ ingested: 1, failed: 0 }))
        const sender = createAxiomSender(
            makeSettings(),
            { fetchImpl: fetchImpl as unknown as typeof fetch, onWarning: () => undefined, now: () => now },
            { autoStart: false },
        )

        for (let round = 0; round < 5; round++) {
            sender.enqueue('warn', `fail-${round}`)
            await sender.flushOnce()
            now += 1
        }
        expect(sender.getStats().circuitOpen).toBe(true)

        sender.enqueue('warn', 'skipped')
        expect(await sender.flushOnce()).toBe(false)
        expect(fetchImpl).toHaveBeenCalledTimes(5)
        expect(sender.getStats().buffered).toBe(1)

        now += AXIOM_CIRCUIT_COOLDOWN_MS + 1
        expect(await sender.flushOnce()).toBe(true)
        expect(fetchImpl).toHaveBeenCalledTimes(6)
        expect(sender.getStats()).toMatchObject({ circuitOpen: false, consecutiveFailures: 0, buffered: 0 })
    })

    it('re-opens the circuit when failures continue after the cooldown', async () => {
        let now = 1_000
        const fetchImpl = vi.fn(() => jsonResponse({}, false, 500))
        const sender = createAxiomSender(
            makeSettings(),
            { fetchImpl: fetchImpl as unknown as typeof fetch, onWarning: () => undefined, now: () => now },
            { autoStart: false },
        )
        const failRound = async () => {
            sender.enqueue('warn', 'fail')
            await sender.flushOnce()
            now += 1
        }

        for (let round = 0; round < 5; round++) {
            await failRound()
        }
        expect(sender.getStats().circuitOpen).toBe(true)
        now += AXIOM_CIRCUIT_COOLDOWN_MS + 1
        // 冷却到期后的 5 次连续失败必须再次熔断（而不是永远只开一次）
        for (let round = 0; round < 5; round++) {
            await failRound()
        }
        expect(sender.getStats().circuitOpen).toBe(true)
        expect(fetchImpl).toHaveBeenCalledTimes(10)
    })

    it('keeps the fatal flush budget even when an earlier request is still in flight', async () => {
        const fetchImpl = vi.fn((_url: string, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => reject(new Error('aborted')))
        }))
        const sender = createAxiomSender(
            makeSettings({ batchSize: 1, timeoutMs: 5000 }),
            { fetchImpl: fetchImpl as unknown as typeof fetch, onWarning: () => undefined },
            { autoStart: false },
        )
        sender.enqueue('warn', 'in-flight')
        await Promise.resolve()
        sender.enqueue('warn', 'fatal-budget')
        const startedAt = Date.now()
        await expect(sender.flush(30)).resolves.toBe(false)
        expect(Date.now() - startedAt).toBeLessThan(500)
    })

    it('sends priority events first when the buffer already has older events', async () => {
        const fetchImpl = vi.fn(() => jsonResponse({ ingested: 5, failed: 0 }))
        const sender = createAxiomSender(
            makeSettings({ batchSize: 5 }),
            { fetchImpl: fetchImpl as unknown as typeof fetch, onWarning: () => undefined },
            { autoStart: false },
        )
        for (let index = 0; index < 4; index++) {
            sender.enqueue('warn', `normal-${index}`)
        }
        sender.enqueue('error', 'fatal-priority', { event: 'uncaughtException' }, { priority: true })
        await sender.flush()

        const body = sentBody(fetchImpl) as { data: { message: string } }[]
        expect(body[0]!.data.message).toBe('fatal-priority')
    })

    it('serializes BigInt instead of poisoning the batch', async () => {
        const fetchImpl = vi.fn(() => jsonResponse({ ingested: 1, failed: 0 }))
        const sender = createAxiomSender(
            makeSettings(),
            { fetchImpl: fetchImpl as unknown as typeof fetch, onWarning: () => undefined },
            { autoStart: false },
        )
        sender.enqueue('warn', 'bigint', { n: 10n })
        await expect(sender.flush()).resolves.toBe(true)
        expect(fetchImpl).toHaveBeenCalledTimes(1)
        expect(JSON.stringify(sentBody(fetchImpl))).toContain('10n')
        expect(sender.getStats()).toMatchObject({ sent: 1, failed: 0 })
    })

    it('truncates oversized messages', async () => {
        const fetchImpl = vi.fn(() => jsonResponse({ ingested: 1, failed: 0 }))
        const sender = createAxiomSender(
            makeSettings(),
            { fetchImpl: fetchImpl as unknown as typeof fetch, onWarning: () => undefined },
            { autoStart: false },
        )
        sender.enqueue('warn', 'x'.repeat(AXIOM_MAX_EVENT_CHARS + 100))
        await sender.flush()
        const body = sentBody(fetchImpl) as { data: { message: string } }[]
        expect(body[0]!.data.message.endsWith('…[truncated]')).toBe(true)
        expect(body[0]!.data.message.length).toBeLessThan(AXIOM_MAX_EVENT_CHARS + 20)
    })

    it('sanitizes serialized Authorization / cookie text in the message', async () => {
        const fetchImpl = vi.fn(() => jsonResponse({ ingested: 1, failed: 0 }))
        const sender = createAxiomSender(
            makeSettings(),
            { fetchImpl: fetchImpl as unknown as typeof fetch, onWarning: () => undefined },
            { autoStart: false },
        )
        sender.enqueue(
            'warn',
            '{"Authorization":"Bearer xapt-secret"}; cookie=sid=secret; Cookie: session=abc',
        )
        await sender.flush()
        const payload = JSON.stringify(sentBody(fetchImpl))
        expect(payload).not.toContain('xapt-secret')
        expect(payload).not.toContain('sid=secret')
        expect(payload).not.toContain('session=abc')
    })

    it('normalizes invalid settings on the public constructor', () => {
        const schedule = vi.fn(() => 'timer')
        const sender = new AxiomSender(
            makeSettings({ enabled: false, batchSize: 0, flushIntervalMs: 0, timeoutMs: 0 }),
            { schedule, cancelSchedule: () => undefined },
        )
        // 未启用的发送器不建定时器
        expect(schedule).not.toHaveBeenCalled()
        sender.stop()
    })

    it('falls back to safe numeric bounds when settings are out of range', async () => {
        const fetchImpl = vi.fn(() => jsonResponse({ ingested: 1, failed: 0 }))
        const sender = createAxiomSender(
            makeSettings({ batchSize: 0, flushIntervalMs: 0, timeoutMs: 0 }),
            { fetchImpl: fetchImpl as unknown as typeof fetch, onWarning: () => undefined },
            { autoStart: false },
        )
        sender.enqueue('warn', 'normalized')
        await expect(sender.flush()).resolves.toBe(true)
        expect(fetchImpl).toHaveBeenCalledTimes(1)
        expect(sender.getStats().buffered).toBe(0)
    })

    it('stops the scheduled interval', () => {
        const cancelSchedule = vi.fn()
        const schedule = vi.fn(() => 'timer-1')
        const sender = new AxiomSender(makeSettings(), { schedule, cancelSchedule })
        expect(schedule).toHaveBeenCalledTimes(1)
        sender.stop()
        expect(cancelSchedule).toHaveBeenCalledWith('timer-1')
    })
})

describe('buildAxiomQuery', () => {
    it('builds the APL fragment with dataset and run id', () => {
        expect(buildAxiomQuery('dependfix', 'run-1')).toBe('[\'dependfix\'] | where runId == "run-1"')
    })

    it('escapes quotes and backslashes', () => {
        expect(buildAxiomQuery('dep\'fix\\logs', 'run"1')).toBe('[\'dep\\\'fix\\\\logs\'] | where runId == "run\\"1"')
    })
})

describe('singleton initialization', () => {
    it('keeps the sender enabled with complete env and exposes the query fragment', () => {
        const result = initializeAxiomLogging({
            env: { AXIOM_API_TOKEN: 'abc', AXIOM_DATASET_NAME: 'dependfix' },
            autoStart: false,
            warn: () => undefined,
        })
        expect(result.enabled).toBe(true)
        expect(result.initialized).toBe(true)
        expect(getAxiomSender()).not.toBeNull()
        expect(getAxiomQueryForRun('run-1')).toBe('[\'dependfix\'] | where runId == "run-1"')
    })

    it('reuses the sender when the config is unchanged', () => {
        const env = { AXIOM_API_TOKEN: 'abc', AXIOM_DATASET_NAME: 'dependfix' }
        const first = initializeAxiomLogging({ env, autoStart: false, warn: () => undefined })
        const second = initializeAxiomLogging({ env, autoStart: false, warn: () => undefined })
        expect(second.initialized).toBe(false)
        expect(second.sender).toBe(first.sender)
    })

    it('never exposes the token through settings snapshots', () => {
        const result = initializeAxiomLogging({
            env: { AXIOM_API_TOKEN: 'super-secret', AXIOM_DATASET_NAME: 'dependfix' },
            autoStart: false,
            warn: () => undefined,
        })
        expect(result.settings.tokenConfigured).toBe(true)
        expect(JSON.stringify(result.settings)).not.toContain('super-secret')
        expect(JSON.stringify(getAxiomSettings())).not.toContain('super-secret')
    })

    it('resets to zero egress when the config is incomplete', () => {
        initializeAxiomLogging({
            env: { AXIOM_API_TOKEN: 'abc', AXIOM_DATASET_NAME: 'dependfix' },
            autoStart: false,
            warn: () => undefined,
        })
        const result = initializeAxiomLogging({ env: {}, warn: () => undefined })
        expect(result.enabled).toBe(false)
        expect(getAxiomSender()).toBeNull()
        expect(getAxiomQueryForRun('run-1')).toBeNull()
        expect(getAxiomSettings().enabled).toBe(false)
    })

    it('warns once for an invalid configuration across repeated initialization', () => {
        const warn = vi.fn()
        const env = { AXIOM_API_TOKEN: 'abc', AXIOM_DATASET_NAME: 'dependfix', AXIOM_LOG_LEVEL: 'info' }
        initializeAxiomLogging({ env, warn, autoStart: false })
        initializeAxiomLogging({ env, warn, autoStart: false })
        expect(warn).toHaveBeenCalledTimes(1)
    })
})
