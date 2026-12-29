import { performance } from 'node:perf_hooks'
import { describe, expect, it } from 'vitest'
import { fetchGateAlerts, stripTrailingSlashes } from './fetch'

const API = 'https://api.github.com'
const REPO = 'owner/repo'
const TOKENS = { dependabot: 'dep-secret-token', codeScanning: 'cs-secret-token' }

function jsonResponse(body: unknown, init: { status?: number, headers?: Record<string, string> } = {}): Response {
    return new Response(JSON.stringify(body), {
        status: init.status ?? 200,
        headers: { 'content-type': 'application/json', ...(init.headers ?? {}) },
    })
}

function dependabotAlert(number: number, overrides: Record<string, unknown> = {}): Record<string, unknown> {
    return {
        number,
        state: 'open',
        html_url: `https://github.com/${REPO}/security/dependabot/${number}`,
        security_advisory: {
            ghsa_id: `GHSA-1111-2222-${String(number).padStart(4, '0')}`,
            cve_id: `CVE-2026-${10000 + number}`,
            severity: 'high',
            identifiers: [{ type: 'GHSA', value: `GHSA-1111-2222-${String(number).padStart(4, '0')}` }, { type: 'CVE', value: `CVE-2026-${10000 + number}` }],
        },
        security_vulnerability: {
            first_patched_version: { identifier: '2.0.0' },
            vulnerable_version_range: '< 2.0.0',
        },
        dependency: {
            package: { ecosystem: 'npm', name: 'domutils' },
            manifest_path: 'pnpm-lock.yaml',
            scope: 'runtime',
            version_requirement: '1.2.3',
        },
        ...overrides,
    }
}

function codeScanningAlert(number: number, overrides: Record<string, unknown> = {}): Record<string, unknown> {
    return {
        number,
        state: 'open',
        html_url: `https://github.com/${REPO}/security/code-scanning/${number}`,
        rule: { id: `js/rule-${number}`, severity: 'error', security_severity_level: 'high', name: 'Rule' },
        most_recent_instance: {
            location: { path: 'src/file.ts' },
            classifications: ['test'],
        },
        ...overrides,
    }
}

function makeFetch(handler: (url: string, init?: RequestInit) => Response | Promise<Response>): {
    fetchImpl: typeof fetch
    calls: Array<{ url: string, method?: string }>
} {
    const calls: Array<{ url: string, method?: string }> = []
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        calls.push({ url, method: init?.method })
        return handler(url, init)
    }) as typeof fetch
    return { fetchImpl, calls }
}

/** 旧的等价语义参考实现（前向扫描；测试中不保留问题正则，避免再次触发 js/polynomial-redos）。 */
function legacyStripTrailingSlashes(value: string): string {
    let lastNonSlashEnd = 0
    for (let index = 0; index < value.length; index += 1) {
        if (value.charCodeAt(index) !== 47) {
            lastNonSlashEnd = index + 1
        }
    }
    return value.slice(0, lastNonSlashEnd)
}

describe('stripTrailingSlashes', () => {
    it('keeps legacy golden cases byte-for-byte identical', () => {
        const cases: Array<[string, string]> = [
            ['', ''],
            ['/', ''],
            ['///', ''],
            ['https://api.github.com', 'https://api.github.com'],
            ['https://api.github.com/', 'https://api.github.com'],
            ['https://api.github.com///', 'https://api.github.com'],
            ['https://api.github.com/api/v3///', 'https://api.github.com/api/v3'],
            ['/a//b/', '/a//b'],
            ['a/b', 'a/b'],
            ['////a////', '////a'],
            ['a/b/', 'a/b'],
        ]
        for (const [input, expected] of cases) {
            expect(stripTrailingSlashes(input), JSON.stringify(input)).toBe(expected)
            expect(expected, JSON.stringify(input)).toBe(legacyStripTrailingSlashes(input))
        }
    })

    it('matches legacy semantics across exhaustive small inputs and deterministic fuzz', () => {
        const alphabet = ['/', 'a', '.', '?', 'x']
        const mismatches: Array<{ input: string, actual: string, expected: string }> = []
        const check = (input: string): void => {
            const actual = stripTrailingSlashes(input)
            const expected = legacyStripTrailingSlashes(input)
            if (actual !== expected) {
                mismatches.push({ input, actual, expected })
                return
            }
            if (actual.endsWith('/')) {
                mismatches.push({ input, actual, expected: 'no trailing slash' })
            }
            if (!input.startsWith(actual)) {
                mismatches.push({ input, actual, expected: 'result must be prefix' })
            }
        }
        const buildExhaustive = (prefix: string, remaining: number): void => {
            if (prefix.length > 0) {
                check(prefix)
            }
            if (remaining === 0) {
                return
            }
            for (const char of alphabet) {
                buildExhaustive(prefix + char, remaining - 1)
            }
        }
        buildExhaustive('', 5)
        let state = 0x5EED1234
        const next = (): number => {
            state = (Math.imul(state, 1664525) + 1013904223) >>> 0
            return state
        }
        for (let iteration = 0; iteration < 4000; iteration += 1) {
            const length = next() % 129
            let input = ''
            for (let index = 0; index < length; index += 1) {
                input += alphabet[next() % alphabet.length]!
            }
            check(input)
        }
        expect(mismatches).toEqual([])
    })

    it('handles 100KB slash witnesses in under 50ms', () => {
        const witnesses = [
            `https://api.github.com${'/'.repeat(100_000)}x`,
            `${'/'.repeat(100_000)}x`,
            '/'.repeat(100_000),
            `https://api.github.com${'/'.repeat(100_000)}`,
        ]
        for (const witness of witnesses) {
            const start = performance.now()
            const actual = stripTrailingSlashes(witness)
            const elapsed = performance.now() - start
            expect(elapsed, `witness length=${witness.length}`).toBeLessThan(50)
            expect(actual).toBe(legacyStripTrailingSlashes(witness))
        }
    })
})

describe('fetchGateAlerts', () => {
    it('fetches allowed endpoints with GET, paginates, normalizes and never leaks tokens', async () => {
        const linkedPage = `${API}/repos/${REPO}/dependabot/alerts?state=open&per_page=100&page=2`
        const { fetchImpl, calls } = makeFetch((url) => {
            if (url.includes('/dependabot/alerts') && url.includes('state=open') && !url.includes('page=2')) {
                return jsonResponse([dependabotAlert(1, {
                    dependency: { package: { ecosystem: 'npm', name: 'domutils' }, manifest_path: 'pnpm-lock.yaml', scope: 'development', version_requirement: '^1.2.3' },
                    html_url: 'javascript:alert(1)',
                })], { headers: { link: `<${linkedPage}>; rel="next"` } })
            }
            if (url === linkedPage) {
                return jsonResponse([dependabotAlert(2)])
            }
            if (url.includes('/dependabot/alerts') && url.includes('state=dismissed')) {
                return jsonResponse([dependabotAlert(3, {
                    state: 'dismissed',
                    dismissed_reason: 'false positive',
                    security_advisory: { ghsa_id: 'GHSA-3333-4444-5555', severity: 'critical', identifiers: [] },
                    security_vulnerability: { first_patched_version: null },
                })])
            }
            if (url.includes('/code-scanning/alerts') && url.includes('state=open')) {
                return jsonResponse([codeScanningAlert(10, {
                    rule: { id: 'js/no-rule-level', severity: 'warning' },
                    most_recent_instance: { location: { path: 'scripts/docs/a.mjs' } },
                })])
            }
            if (url.includes('/code-scanning/alerts') && url.includes('state=dismissed')) {
                return jsonResponse([codeScanningAlert(11, {
                    state: 'dismissed',
                    dismissed_reason: 'false positive',
                    rule: { id: 'js/x' },
                    most_recent_instance: { location: { path: 'tests/a.test.ts' }, classifications: ['test'] },
                })])
            }
            throw new Error(`unexpected url ${url}`)
        })
        const result = await fetchGateAlerts({
            repo: REPO,
            tokens: TOKENS,
            apiBase: API,
            fetchImpl,
            sleep: async () => undefined,
            maxPages: 5,
        })
        expect(result.sources.map((source) => [source.name, source.kind, source.state])).toEqual([
            ['dependabot', 'ok', 'ok'],
            ['code-scanning', 'ok', 'ok'],
        ])
        expect(result.sources[0]?.pages).toBe(3)
        expect(result.sources[1]?.pages).toBe(2)
        expect(calls.length).toBe(5)
        expect(calls.every((call) => call.method === 'GET')).toBe(true)
        expect(calls.every((call) => call.url.startsWith(`${API}/repos/${REPO}/dependabot/alerts`) || call.url.startsWith(`${API}/repos/${REPO}/code-scanning/alerts`))).toBe(true)
        expect(calls.every((call) => ['/dependabot/alerts', '/code-scanning/alerts'].includes(new URL(call.url).pathname.replace(`/repos/${REPO}`, '')))).toBe(true)
        expect(calls.some((call) => /\/(dismiss|pulls|issues)\b/i.test(new URL(call.url).pathname))).toBe(false)

        const first = result.alerts.find((alert) => alert.source === 'dependabot' && alert.alertNumber === 1)
        expect(first).toMatchObject({
            source: 'dependabot',
            state: 'open',
            severity: 'high',
            advisoryId: 'GHSA-1111-2222-0001',
            packageName: 'domutils',
            packageEcosystem: 'npm',
            manifestPath: 'pnpm-lock.yaml',
            scope: 'development',
            patchedVersionAvailable: true,
        })
        expect(first?.installedVersion).toBeUndefined()
        expect(first?.url).toBeUndefined()
        expect(first?.cveIds).toEqual(['CVE-2026-10001'])
        const dismissed = result.alerts.find((alert) => alert.alertNumber === 3)
        expect(dismissed).toMatchObject({ severity: 'critical', state: 'dismissed', dismissedReason: 'false positive', patchedVersionAvailable: false })
        const csOpen = result.alerts.find((alert) => alert.source === 'code-scanning' && alert.alertNumber === 10)
        expect(csOpen).toMatchObject({ severity: 'medium', ruleId: 'js/no-rule-level', locationPath: 'scripts/docs/a.mjs' })
        const csDismissed = result.alerts.find((alert) => alert.source === 'code-scanning' && alert.alertNumber === 11)
        expect(csDismissed).toMatchObject({ severity: 'unknown', state: 'dismissed', classifications: ['test'] })
        expect(JSON.stringify(result)).not.toContain('secret-token')
    })

    it('fails closed on missing tokens without network calls and supports skipped code scanning', async () => {
        const { fetchImpl, calls } = makeFetch(() => jsonResponse([]))
        const missing = await fetchGateAlerts({ repo: REPO, tokens: { dependabot: '', codeScanning: '' }, apiBase: API, fetchImpl })
        expect(calls).toHaveLength(0)
        expect(missing.sources.map((source) => [source.name, source.kind, source.state])).toEqual([
            ['dependabot', 'failure', 'missing-token'],
            ['code-scanning', 'failure', 'missing-token'],
        ])

        const skipped = await fetchGateAlerts({
            repo: REPO,
            tokens: { dependabot: 'dep', codeScanning: '' },
            codeScanningEnabled: false,
            apiBase: API,
            fetchImpl,
            sleep: async () => undefined,
        })
        expect(skipped.sources).toEqual(expect.arrayContaining([
            expect.objectContaining({ name: 'code-scanning', kind: 'skipped', state: 'disabled' }),
        ]))
        expect(calls.every((call) => call.url.includes('/dependabot/alerts'))).toBe(true)
    })

    it('fails closed on 403/404/429/5xx/timeout/invalid response/pagination limit/off-origin link', async () => {
        const run = (handler: (url: string, init?: RequestInit) => Response | Promise<Response>, overrides: Record<string, unknown> = {}) => {
            const mock = makeFetch(handler)
            return fetchGateAlerts({
                repo: REPO,
                tokens: TOKENS,
                codeScanningEnabled: false,
                apiBase: API,
                fetchImpl: mock.fetchImpl,
                sleep: async () => undefined,
                maxAttempts: 3,
                ...overrides,
            }).then((result) => ({ result, calls: mock.calls }))
        }

        const forbidden = await run(() => new Response('forbidden-body', { status: 403 }))
        expect(forbidden.result.sources[0]).toMatchObject({ kind: 'failure', state: 'http-403' })
        expect(forbidden.calls).toHaveLength(1)
        expect(forbidden.result.sources[0]?.detail).toContain('HTTP 403')

        const notFound = await run(() => new Response('not found', { status: 404 }))
        expect(notFound.result.sources[0]).toMatchObject({ kind: 'failure', state: 'http-404' })

        let rateLimitCalls = 0
        const rateLimited = await run((url) => {
            if (url.includes('/dependabot/alerts') && url.includes('state=open')) {
                rateLimitCalls += 1
                if (rateLimitCalls === 1) {
                    return new Response('rate limited', { status: 429, headers: { 'retry-after': '1' } })
                }
            }
            return jsonResponse([])
        })
        expect(rateLimited.result.sources[0]).toMatchObject({ kind: 'ok', state: 'ok' })
        expect(rateLimited.calls.length).toBeGreaterThan(2)

        const failed = await run(() => new Response('server error', { status: 500 }))
        expect(failed.result.sources[0]).toMatchObject({ kind: 'failure', state: 'http-500' })
        expect(failed.calls).toHaveLength(3)

        const timedOut = await run(() => {
            const error = new Error('timeout')
            error.name = 'TimeoutError'
            throw error
        })
        expect(timedOut.result.sources[0]).toMatchObject({ kind: 'failure', state: 'timeout' })
        expect(timedOut.calls).toHaveLength(3)

        const invalidBody = await run(() => jsonResponse({ not: 'array' }))
        expect(invalidBody.result.sources[0]).toMatchObject({ kind: 'failure', state: 'invalid-response' })

        const paginated = await run(() => jsonResponse([], {
            headers: { link: `<${API}/repos/${REPO}/dependabot/alerts?state=open&page=2>; rel="next"` },
        }), { maxPages: 1 })
        expect(paginated.result.sources[0]).toMatchObject({ kind: 'failure', state: 'pagination-limit' })

        const offOrigin = await run(() => jsonResponse([], {
            headers: { link: '<https://evil.example/repos/owner/repo/dependabot/alerts?page=2>; rel="next"' },
        }))
        expect(offOrigin.result.sources[0]).toMatchObject({ kind: 'failure', state: 'invalid-response' })
    })

    it('normalizes trailing apiBase slashes before building allowed alert URLs', async () => {
        const { fetchImpl, calls } = makeFetch(() => jsonResponse([]))
        const result = await fetchGateAlerts({
            repo: REPO,
            tokens: TOKENS,
            codeScanningEnabled: false,
            apiBase: `${API}///`,
            fetchImpl,
            sleep: async () => undefined,
        })
        expect(result.sources[0]).toMatchObject({ kind: 'ok', state: 'ok' })
        expect(calls.length).toBe(2)
        expect(calls.every((call) => call.url.startsWith(`${API}/repos/${REPO}/dependabot/alerts?`))).toBe(true)
        expect(calls.some((call) => call.url.includes('///'))).toBe(false)
    })

    it('maps unknown severities to unknown instead of guessing', async () => {
        const { fetchImpl } = makeFetch((url) => {
            if (url.includes('/dependabot/alerts') && url.includes('state=open')) {
                return jsonResponse([dependabotAlert(1, {
                    security_advisory: { ghsa_id: 'GHSA-unknown', severity: 'weird' },
                })])
            }
            return jsonResponse([])
        })
        const result = await fetchGateAlerts({
            repo: REPO,
            tokens: TOKENS,
            apiBase: API,
            fetchImpl,
            sleep: async () => undefined,
        })
        expect(result.alerts[0]?.severity).toBe('unknown')
    })
})
