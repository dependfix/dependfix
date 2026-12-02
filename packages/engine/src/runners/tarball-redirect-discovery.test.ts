import { beforeEach, describe, expect, it } from 'vitest'
import {
    assertResolvablePublicTarget,
    buildRedirectAuditEntries,
    clearRedirectResolveCache,
    clearTarballRedirectDiscoveryCache,
    discoverTarballRedirectHosts,
    extractDirectDependencyNames,
    isAllowedRedirectTarget,
    isCrossDomain302,
    isReservedAddress,
    redactUrlHostPath,
    registryMetadataPath,
    shouldProbeRegistryHost,
} from './tarball-redirect-discovery'

/**
 * 夹具说明：受信 registry = `registry.corp.example`（不在内置默认清单内），CDN = `cdn.corp.example`。
 * 每个用例都断言「未命中时白名单零扩展」，避免把「探测失败」当成「无需补录」。
 */

const REGISTRY = 'registry.corp.example'
const CDN = 'cdn.corp.example'
const TARBALL = `https://${REGISTRY}/demo/-/demo-1.0.0.tgz`

interface FakeResponseInit {
    status: number
    headers?: Record<string, string>
    json?: unknown
}

/** 从 fetch 的第一个参数取 URL（Request / URL / string 三形态） */
function urlOf(input: string | URL | Request): string {
    if (typeof input === 'string') {
        return input
    }
    return input instanceof URL ? input.href : input.url
}

function response({ status, headers = {}, json }: FakeResponseInit): Response {
    if (json === undefined) {
        return new Response(null, { status, headers })
    }
    return new Response(JSON.stringify(json), {
        status,
        headers: { 'content-type': 'application/json', ...headers },
    })
}

/** 构造按 URL 分派的 fetch 桩（记录调用以便断言 redirect: manual） */
function createFetch(routes: Record<string, FakeResponseInit>): {
    fetchImpl: typeof fetch
    calls: Array<{ url: string, method: string, redirect?: RequestRedirect }>
} {
    const calls: Array<{ url: string, method: string, redirect?: RequestRedirect }> = []
    const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
        const url = urlOf(input)
        calls.push({
            url,
            method: init?.method ?? 'GET',
            redirect: init?.redirect,
        })
        const route = routes[url]
        if (!route) {
            return response({ status: 404 })
        }
        return response(route)
    }) as unknown as typeof fetch
    return { fetchImpl, calls }
}

function metadataRoute(tarball: string = TARBALL): FakeResponseInit {
    return {
        status: 200,
        headers: { 'content-type': 'application/json' },
        json: {
            'dist-tags': { latest: '1.0.0' },
            versions: { '1.0.0': { dist: { tarball } } },
        },
    }
}

const PUBLIC_ADDRESS = '93.184.216.34'

function discoveryOptions(overrides: Record<string, unknown> = {}) {
    return {
        registryHosts: [REGISTRY],
        workDir: '/fixtures/repo',
        readPackageJson: () => JSON.stringify({ dependencies: { demo: '^1.0.0' } }),
        resolveTargetHost: async () => [PUBLIC_ADDRESS],
        ...overrides,
    }
}

beforeEach(() => {
    clearTarballRedirectDiscoveryCache()
    clearRedirectResolveCache()
})

describe('registryMetadataPath', () => {
    it('encodes scoped packages as @scope%2Fname and plain names as path segments', () => {
        expect(registryMetadataPath('@dependfix/core')).toBe('@dependfix%2Fcore')
        expect(registryMetadataPath('lodash')).toBe('lodash')
        expect(registryMetadataPath('@a b/c?d')).toContain('%2F')
        // 多名斜杠（非法包名）不得残留额外路径段：每个 '/' 都必须转义
        expect(registryMetadataPath('@a/b/c')).toBe('@a%2Fb%2Fc')
    })
})

describe('extractDirectDependencyNames', () => {
    it('merges dependencies and devDependencies, dedupes and caps', () => {
        const raw = JSON.stringify({
            dependencies: { a: '1', b: '2' },
            devDependencies: { b: '3', c: '4', d: '5' },
        })
        expect(extractDirectDependencyNames(raw, 10)).toEqual(['a', 'b', 'c', 'd'])
        expect(extractDirectDependencyNames(raw, 2)).toEqual(['a', 'b'])
    })

    it('returns empty on invalid JSON or missing fields', () => {
        expect(extractDirectDependencyNames('not json', 3)).toEqual([])
        expect(extractDirectDependencyNames('{}', 3)).toEqual([])
        expect(extractDirectDependencyNames('{"dependencies":[]}', 3)).toEqual([])
    })
})

describe('isCrossDomain302', () => {
    it('accepts only 302 with a different valid host', () => {
        expect(isCrossDomain302(302, `https://${CDN}/demo/-/demo-1.0.0.tgz`, REGISTRY)).toBe(CDN)
        expect(isCrossDomain302(302, `https://${CDN}/x?token=1`, REGISTRY)).toBe(CDN)
    })

    it('rejects non-302 redirects (307 / 301) by design', () => {
        expect(isCrossDomain302(307, `https://${CDN}/x`, REGISTRY)).toBeUndefined()
        expect(isCrossDomain302(301, `https://${CDN}/x`, REGISTRY)).toBeUndefined()
        expect(isCrossDomain302(200, undefined, REGISTRY)).toBeUndefined()
    })

    it('rejects internal / single-label redirect targets（白名单注入防线）', () => {
        const internal = [
            'http://169.254.169.254/latest/meta-data/',
            'http://10.0.0.5/pkg.tgz',
            'http://172.16.3.4/pkg.tgz',
            'http://192.168.1.20/pkg.tgz',
            'http://127.0.0.1/pkg.tgz',
            'http://0.0.0.0/pkg.tgz',
            'http://100.64.1.1/pkg.tgz',
            'http://redis:6379/pkg.tgz',
            'http://cdn.corp.example@169.254.169.254/x',
        ]
        for (const location of internal) {
            expect(isCrossDomain302(302, location, REGISTRY)).toBeUndefined()
        }
    })

    it('allows public multi-label targets and rejects non-http(s) protocols', () => {
        expect(isCrossDomain302(302, `https://${CDN}/x`, REGISTRY)).toBe(CDN)
        expect(isCrossDomain302(302, 'https://93.184.216.34/x', REGISTRY)).toBe('93.184.216.34')
        expect(isCrossDomain302(302, `ftp://${CDN}/x`, REGISTRY)).toBeUndefined()
    })

    it('rejects same-domain redirects and invalid hosts', () => {
        expect(isCrossDomain302(302, `https://${REGISTRY}/demo/-/demo-1.0.0.tgz`, REGISTRY)).toBeUndefined()
        expect(isCrossDomain302(302, '/demo/-/demo-1.0.0.tgz', REGISTRY)).toBeUndefined()
        expect(isCrossDomain302(302, 'https://bad_host!/x', REGISTRY)).toBeUndefined()
        expect(isCrossDomain302(302, 'not a url', REGISTRY)).toBeUndefined()
    })
})

describe('redactUrlHostPath', () => {
    it('drops query strings and inline credentials', () => {
        expect(redactUrlHostPath(`https://user:pw@${CDN}/pkg.tgz?token=secret#frag`))
            .toBe(`https://${CDN}/pkg.tgz`)
    })
})

describe('isAllowedRedirectTarget', () => {
    it('accepts public multi-label hosts and public IPv4', () => {
        expect(isAllowedRedirectTarget(CDN)).toBe(true)
        expect(isAllowedRedirectTarget('cdn.corp.internal')).toBe(true)
        expect(isAllowedRedirectTarget('93.184.216.34')).toBe(true)
    })

    it('rejects loopback / private / link-local / CGNAT / single-label / invalid hosts', () => {
        for (const host of ['localhost', 'redis', '127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.9.9',
            '169.254.169.254', '100.64.0.1', '0.0.0.0', '*.corp.example', 'bad_host!', '[::1]']) {
            expect(isAllowedRedirectTarget(host)).toBe(false)
        }
    })
})

describe('isReservedAddress', () => {
    it('blocks loopback / private / link-local / CGNAT / reserved ranges (v4 + v6)', () => {
        for (const address of ['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.9.9', '169.254.169.254',
            '100.64.0.1', '0.0.0.0', '192.0.0.8', '192.0.2.1', '198.18.0.1', '198.51.100.9', '203.0.113.5',
            '224.0.0.1', '240.0.0.1', '::1', '::', 'fc00::1', 'fd12:3456::1', 'fe80::1', '::ffff:127.0.0.1']) {
            expect(isReservedAddress(address)).toBe(true)
        }
    })

    it('decodes RFC 4291 mixed notation and hex-embedded IPv4', () => {
        // 混合记法（尾组点分）：映射 / 兼容 / NAT64 / 6to4
        expect(isReservedAddress('::ffff:192.168.1.1')).toBe(true)
        expect(isReservedAddress('::ffff:93.184.216.34')).toBe(false)
        expect(isReservedAddress('64:ff9b::192.168.1.1')).toBe(true)
        // 十六进制内嵌
        expect(isReservedAddress('::ffff:c0a8:101')).toBe(true)
        expect(isReservedAddress('64:ff9b::c0a8:101')).toBe(true)
        expect(isReservedAddress('2002:c0a8:101::')).toBe(true)
        expect(isReservedAddress('2002:5db8:d822::1')).toBe(false)
        // 废弃站点本地
        expect(isReservedAddress('fec0::1')).toBe(true)
        expect(isReservedAddress('2606:4700::1111')).toBe(false)
    })

    it('allows public addresses', () => {
        for (const address of ['93.184.216.34', '8.8.8.8', '2606:2800:220:1:248:1893:25c8:1946']) {
            expect(isReservedAddress(address)).toBe(false)
        }
    })
})

describe('assertResolvablePublicTarget', () => {
    it('rejects public wildcard DNS that encodes an internal address', async () => {
        clearRedirectResolveCache()
        const blocked = await assertResolvablePublicTarget('169.254.169.254.nip.io', async () => ['169.254.169.254'])
        expect(blocked.ok).toBe(false)
        const loopback = await assertResolvablePublicTarget('127.0.0.1.sslip.io', async () => ['127.0.0.1'])
        expect(loopback.ok).toBe(false)
    })

    it('rejects when any resolved address is reserved (mixed public + private)', async () => {
        clearRedirectResolveCache()
        const mixed = await assertResolvablePublicTarget('cdn.mixed.example', async () => ['93.184.216.34', '127.0.0.1'])
        expect(mixed.ok).toBe(false)
    })

    it('fail-closed on resolution error / empty answer', async () => {
        clearRedirectResolveCache()
        const failed = await assertResolvablePublicTarget('cdn.unresolvable.example', async () => {
            throw new Error('ENOTFOUND')
        })
        expect(failed.ok).toBe(false)
        clearRedirectResolveCache()
        const empty = await assertResolvablePublicTarget('cdn.empty.example', async () => [])
        expect(empty.ok).toBe(false)
    })

    it('allows hosts resolving only to public addresses and caches the verdict', async () => {
        clearRedirectResolveCache()
        let calls = 0
        const resolve = async () => {
            calls++
            return ['93.184.216.34']
        }
        expect((await assertResolvablePublicTarget('cdn.corp.example', resolve)).ok).toBe(true)
        expect((await assertResolvablePublicTarget('cdn.corp.example', resolve)).ok).toBe(true)
        expect(calls).toBe(1)
    })
})

describe('shouldProbeRegistryHost', () => {
    it('skips hosts already covered by the built-in allowlist', () => {
        expect(shouldProbeRegistryHost('registry.npmjs.org')).toBe(false)
        expect(shouldProbeRegistryHost('registry.npmmirror.com')).toBe(false)
        expect(shouldProbeRegistryHost(REGISTRY)).toBe(true)
    })
})

describe('discoverTarballRedirectHosts', () => {
    it('补录 302 跨域目标域，并记录 registry + Location 来源', async () => {
        clearTarballRedirectDiscoveryCache()
        const { fetchImpl, calls } = createFetch({
            [`https://${REGISTRY}/demo`]: metadataRoute(),
            [TARBALL]: { status: 302, headers: { location: `https://${CDN}/demo/-/demo-1.0.0.tgz` } },
        })
        const result = await discoverTarballRedirectHosts(discoveryOptions({ fetchImpl }))

        expect(result.hosts).toEqual([CDN])
        expect(result.evidence).toEqual([{
            registry: REGISTRY,
            tarball: TARBALL,
            location: `https://${CDN}/demo/-/demo-1.0.0.tgz`,
            host: CDN,
            method: 'HEAD',
        }])
        // 不跟随跳转：两次请求都必须是 redirect: manual
        expect(calls.every((call) => call.redirect === 'manual')).toBe(true)
        // 只连接受信 registry，不含 CDN 的真实请求
        expect(calls.every((call) => call.url.includes(REGISTRY))).toBe(true)
    })

    it('同域 302 / 200 / 307 均不扩展白名单（反向用例）', async () => {
        clearTarballRedirectDiscoveryCache()
        const sameDomain = createFetch({
            [`https://${REGISTRY}/demo`]: metadataRoute(),
            [TARBALL]: { status: 302, headers: { location: `https://${REGISTRY}/demo/-/demo-1.0.0.tgz?acl=1` } },
        })
        expect((await discoverTarballRedirectHosts(discoveryOptions({ fetchImpl: sameDomain.fetchImpl }))).hosts).toEqual([])

        clearTarballRedirectDiscoveryCache()
        const noRedirect = createFetch({
            [`https://${REGISTRY}/demo`]: metadataRoute(),
            [TARBALL]: { status: 200 },
        })
        expect((await discoverTarballRedirectHosts(discoveryOptions({ fetchImpl: noRedirect.fetchImpl }))).hosts).toEqual([])

        clearTarballRedirectDiscoveryCache()
        const moved307 = createFetch({
            [`https://${REGISTRY}/demo`]: metadataRoute(),
            [TARBALL]: { status: 307, headers: { location: `https://${CDN}/demo/-/demo-1.0.0.tgz` } },
        })
        expect((await discoverTarballRedirectHosts(discoveryOptions({ fetchImpl: moved307.fetchImpl }))).hosts).toEqual([])
    })

    it('元数据直接声明跨域 tarball 时不补录（非 302 面）', async () => {
        clearTarballRedirectDiscoveryCache()
        const { fetchImpl, calls } = createFetch({
            [`https://${REGISTRY}/demo`]: metadataRoute(`https://${CDN}/demo/-/demo-1.0.0.tgz`),
        })
        const result = await discoverTarballRedirectHosts(discoveryOptions({ fetchImpl }))
        expect(result.hosts).toEqual([])
        // 不向元数据声明的跨域 URL 发请求
        expect(calls.some((call) => call.url.includes(CDN))).toBe(false)
    })

    it('按 registryEndpoints 的协议探测（http registry 不自作主张改用 https）', async () => {
        clearTarballRedirectDiscoveryCache()
        const calls: string[] = []
        const fetchImpl = (async (input: string | URL | Request) => {
            const url = urlOf(input)
            calls.push(url)
            if (url === 'http://registry.corp.example/demo') {
                return response(metadataRoute('http://registry.corp.example/demo/-/demo-1.0.0.tgz'))
            }
            return response({ status: 302, headers: { location: `http://${CDN}/demo/-/demo-1.0.0.tgz` } })
        }) as unknown as typeof fetch
        const result = await discoverTarballRedirectHosts(discoveryOptions({
            fetchImpl,
            registryEndpoints: [{ host: REGISTRY, protocol: 'http:' }],
        }))
        expect(result.hosts).toEqual([CDN])
        expect(calls.every((url) => url.startsWith('http://'))).toBe(true)
    })

    it('公共通配 DNS 指向内网时不补录（DNS 面防线）', async () => {
        clearTarballRedirectDiscoveryCache()
        clearRedirectResolveCache()
        const { fetchImpl } = createFetch({
            [`https://${REGISTRY}/demo`]: metadataRoute(),
            [TARBALL]: { status: 302, headers: { location: 'http://169.254.169.254.nip.io/latest/meta-data/' } },
        })
        const result = await discoverTarballRedirectHosts(discoveryOptions({
            fetchImpl,
            resolveTargetHost: async () => ['169.254.169.254'],
        }))
        expect(result.hosts).toEqual([])
        expect(result.evidence).toEqual([])
        expect(result.warning).toContain('保留 / 内网段')
    })

    it('目标域解析失败时 fail-closed 且给出 warning', async () => {
        clearTarballRedirectDiscoveryCache()
        clearRedirectResolveCache()
        const { fetchImpl } = createFetch({
            [`https://${REGISTRY}/demo`]: metadataRoute(),
            [TARBALL]: { status: 302, headers: { location: `https://${CDN}/demo/-/demo-1.0.0.tgz` } },
        })
        const result = await discoverTarballRedirectHosts(discoveryOptions({
            fetchImpl,
            resolveTargetHost: async () => {
                throw new Error('ENOTFOUND')
            },
        }))
        expect(result.hosts).toEqual([])
        expect(result.warning).toContain('域名解析失败或超时')
    })

    it('内置默认清单已覆盖的 registry 不探测（零请求）', async () => {
        clearTarballRedirectDiscoveryCache()
        const { fetchImpl, calls } = createFetch({})
        const result = await discoverTarballRedirectHosts(discoveryOptions({
            registryHosts: ['registry.npmjs.org'],
            fetchImpl,
        }))
        expect(result.hosts).toEqual([])
        expect(calls).toEqual([])
    })

    it('fetch 异常 / 无 package.json 时 fail-open（返回空且不抛错）', async () => {
        clearTarballRedirectDiscoveryCache()
        const failing = (async () => {
            throw new Error('ECONNREFUSED')
        }) as unknown as typeof fetch
        const failed = await discoverTarballRedirectHosts(discoveryOptions({ fetchImpl: failing }))
        expect(failed.hosts).toEqual([])
        expect(failed.evidence).toEqual([])

        clearTarballRedirectDiscoveryCache()
        const noPkg = await discoverTarballRedirectHosts(discoveryOptions({
            fetchImpl: failing,
            readPackageJson: () => {
                throw new Error('ENOENT')
            },
        }))
        expect(noPkg.hosts).toEqual([])
        expect(noPkg.warning).toContain('package.json')
    })

    it('HEAD 不支持时回退 GET 仍只读响应头', async () => {
        clearTarballRedirectDiscoveryCache()
        const calls: string[] = []
        const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
            const url = urlOf(input)
            calls.push(`${init?.method ?? 'GET'} ${url}`)
            if (url.endsWith('/demo')) {
                return response(metadataRoute())
            }
            if (init?.method === 'HEAD') {
                return response({ status: 405 })
            }
            return response({ status: 302, headers: { location: `https://${CDN}/demo/-/demo-1.0.0.tgz` } })
        }) as unknown as typeof fetch
        const result = await discoverTarballRedirectHosts(discoveryOptions({ fetchImpl }))
        expect(result.hosts).toEqual([CDN])
        expect(calls).toContain(`HEAD ${TARBALL}`)
        expect(calls).toContain(`GET ${TARBALL}`)
        expect(result.evidence[0]?.method).toBe('GET')
        expect(buildRedirectAuditEntries(result.evidence)[0]?.method).toBe('GET')
    })

    it('tarball 401/403 记失败提示（认证私服需显式白名单）', async () => {
        clearTarballRedirectDiscoveryCache()
        const { fetchImpl } = createFetch({
            [`https://${REGISTRY}/demo`]: metadataRoute(),
            [TARBALL]: { status: 401 },
        })
        const result = await discoverTarballRedirectHosts(discoveryOptions({ fetchImpl }))
        expect(result.hosts).toEqual([])
        expect(result.warning).toContain('认证私服')
    })

    it('流式 body 无 content-length 且超 256 KiB 时拒绝解析', async () => {
        clearTarballRedirectDiscoveryCache()
        const chunk = new Uint8Array(64 * 1024).fill(32)
        const fetchImpl = (async (input: string | URL | Request) => {
            const url = urlOf(input)
            if (!url.endsWith('/demo')) {
                return new Response(null, { status: 404 })
            }
            let sent = 0
            const stream = new ReadableStream({
                pull(controller) {
                    if (sent >= 5) {
                        controller.close()
                        return
                    }
                    sent++
                    controller.enqueue(chunk)
                },
            })
            return new Response(stream, { status: 200, headers: { 'content-type': 'application/json' } })
        }) as unknown as typeof fetch
        const result = await discoverTarballRedirectHosts(discoveryOptions({ fetchImpl }))
        expect(result.hosts).toEqual([])
        expect(result.warning).toContain('元数据不可解析或超限')
    })

    it('元数据声明长度超 256 KiB 时拒绝解析（不补录）', async () => {
        clearTarballRedirectDiscoveryCache()
        const fetchImpl = (async (input: string | URL | Request) => {
            const url = urlOf(input)
            if (url.endsWith('/demo')) {
                return new Response(JSON.stringify({}), {
                    status: 200,
                    headers: { 'content-length': String(300 * 1024), 'content-type': 'application/json' },
                })
            }
            return new Response(null, { status: 404 })
        }) as unknown as typeof fetch
        const result = await discoverTarballRedirectHosts(discoveryOptions({ fetchImpl }))
        expect(result.hosts).toEqual([])
        expect(result.warning).toContain('元数据不可解析或超限')
    })

    it('慢速滴流 body 在超时后中断（不补录、不挂住）', async () => {
        clearTarballRedirectDiscoveryCache()
        const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
            const url = urlOf(input)
            if (!url.endsWith('/demo')) {
                return new Response(null, { status: 404 })
            }
            // 永不结束的 body；依赖 AbortSignal.timeout 中断
            const stream = new ReadableStream({
                start(controller) {
                    const timer = setInterval(() => controller.enqueue(new TextEncoder().encode('{')), 20)
                    init?.signal?.addEventListener('abort', () => {
                        clearInterval(timer)
                        controller.error(new Error('aborted'))
                    })
                },
            })
            return new Response(stream, { status: 200, headers: { 'content-type': 'application/json' } })
        }) as unknown as typeof fetch
        const startedAt = Date.now()
        const result = await discoverTarballRedirectHosts(discoveryOptions({ fetchImpl, timeoutMs: 300 }))
        expect(result.hosts).toEqual([])
        expect(Date.now() - startedAt).toBeLessThan(3_000)
    })

    it('结果按 workDir + registry 集合缓存（同参数不重复探测）', async () => {
        clearTarballRedirectDiscoveryCache()
        const { fetchImpl, calls } = createFetch({
            [`https://${REGISTRY}/demo`]: metadataRoute(),
            [TARBALL]: { status: 302, headers: { location: `https://${CDN}/demo/-/demo-1.0.0.tgz` } },
        })
        await discoverTarballRedirectHosts(discoveryOptions({ fetchImpl }))
        const firstCount = calls.length
        await discoverTarballRedirectHosts(discoveryOptions({ fetchImpl }))
        expect(calls.length).toBe(firstCount)
    })
})

describe('buildRedirectAuditEntries', () => {
    it('记录 registry-redirect 来源与 registry -> host 目标，不含凭据', () => {
        const entries = buildRedirectAuditEntries([{
            registry: REGISTRY,
            tarball: TARBALL,
            location: `https://${CDN}/demo/-/demo-1.0.0.tgz`,
            host: CDN,
            method: 'HEAD',
        }], '2026-12-01T00:00:00.000Z')
        expect(entries).toEqual([{
            time: '2026-12-01T00:00:00.000Z',
            source: 'registry-redirect',
            method: 'HEAD',
            target: `${REGISTRY} -> ${CDN}`,
        }])
        expect(JSON.stringify(entries)).not.toContain('token')
    })
})

describe('探测上限', () => {
    it('单次运行补录条数不超过上限（多包多域）', async () => {
        clearTarballRedirectDiscoveryCache()
        const routes: Record<string, FakeResponseInit> = {}
        for (const name of ['a', 'b', 'c', 'd']) {
            routes[`https://${REGISTRY}/${name}`] = metadataRoute()
            routes[`https://${REGISTRY}/${name}/-/${name}-1.0.0.tgz`] = {
                status: 302,
                headers: { location: `https://cdn-${name}.corp.example/${name}.tgz` },
            }
        }
        const { fetchImpl } = createFetch(routes)
        const result = await discoverTarballRedirectHosts({
            registryHosts: [REGISTRY],
            workDir: '/fixtures/repo',
            maxPackages: 4,
            readPackageJson: () => JSON.stringify({ dependencies: { a: '1', b: '1', c: '1', d: '1' } }),
            fetchImpl,
        })
        expect(result.hosts.length).toBeLessThanOrEqual(5)
        expect(new Set(result.hosts).size).toBe(result.hosts.length)
    })
})
