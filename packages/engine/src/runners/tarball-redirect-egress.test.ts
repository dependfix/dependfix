import { createServer, request as httpRequest, type Server } from 'node:http'
import { afterEach, describe, expect, it } from 'vitest'
import { startNetworkAudit, type NetworkAudit } from './network-audit'
import { clearTarballRedirectDiscoveryCache, discoverTarballRedirectHosts } from './tarball-redirect-discovery'

/**
 * 端到端夹具：本地 HTTP registry 的 tarball 经 302 跳到**不同域**的 CDN。
 *
 * 域选择：registry = `127.0.0.1`，CDN = `localhost`——两者字符串不同即构成跨域判定，
 * 且都无需外网（`isValidRegistryHost` 接受 IPv4 与单标签主机）。
 *
 * 断言链路：探测补录 → 并入审计代理白名单 → **经真实代理请求 CDN 得 200**；
 * 反向对照：未补录时同一请求被 deny-by-default 拦成 502 且记 violation。
 */

interface Fixture {
    server: Server
    port: number
    close: () => Promise<void>
}

async function listen(server: Server): Promise<Fixture> {
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const address = server.address()
    const port = typeof address === 'object' && address ? address.port : 0
    return {
        server,
        port,
        close: () => new Promise<void>((resolve) => server.close(() => resolve())),
    }
}

/** 请求路径可能是绝对 URI（代理转发）或相对路径（直连） */
function pathOf(url: string): string {
    try {
        return new URL(url).pathname
    } catch {
        return url
    }
}

function requestThroughProxy(proxyPort: number, hostHeader: string, path: string): Promise<number> {
    return new Promise((resolve, reject) => {
        const req = httpRequest(
            {
                host: '127.0.0.1',
                port: proxyPort,
                path,
                method: 'GET',
                headers: { host: hostHeader },
                timeout: 5_000,
            },
            (res) => {
                res.resume()
                res.on('end', () => resolve(res.statusCode ?? 0))
            },
        )
        req.on('timeout', () => req.destroy(new Error('proxy request timeout')))
        req.on('error', reject)
        req.end()
    })
}

let audits: NetworkAudit[] = []
let fixtures: Fixture[] = []

afterEach(async () => {
    for (const audit of audits) {
        await audit.stop()
    }
    audits = []
    for (const fixture of fixtures) {
        await fixture.close()
    }
    fixtures = []
    clearTarballRedirectDiscoveryCache()
})

describe('受信 registry 的 tarball 302 跨域补录（端到端）', () => {
    it('补录后经审计代理可直接访问 CDN 域；未补录时仍 deny-by-default', async () => {
        // 夹具只被断言状态码（200 / 502），响应体固定为常量，不回显请求路径
        const cdn = await listen(createServer((_req, res) => {
            res.statusCode = 200
            res.end('cdn')
        }))
        fixtures.push(cdn)

        const registry = await listen(createServer((req, res) => {
            const path = pathOf(req.url ?? '')
            if (path === '/demo') {
                res.statusCode = 200
                res.setHeader('content-type', 'application/json')
                res.end(JSON.stringify({
                    'dist-tags': { latest: '1.0.0' },
                    versions: {
                        '1.0.0': {
                            dist: { tarball: `http://127.0.0.1:${registry.port}/demo/-/demo-1.0.0.tgz` },
                        },
                    },
                }))
                return
            }
            if (path === '/demo/-/demo-1.0.0.tgz') {
                res.statusCode = 302
                res.setHeader('location', `http://localhost:${cdn.port}/demo/-/demo-1.0.0.tgz`)
                res.end()
                return
            }
            res.statusCode = 404
            res.end()
        }))
        fixtures.push(registry)

        const discovery = await discoverTarballRedirectHosts({
            registryHosts: ['127.0.0.1'],
            registryEndpoints: [{ host: '127.0.0.1', protocol: 'http:', port: registry.port }],
            workDir: '/fixtures/repo',
            readPackageJson: () => JSON.stringify({ dependencies: { demo: '^1.0.0' } }),
            // 夹具的 CDN 是回环主机（生产默认拒绝内网目标），此处替换字符串面与 DNS 面判定以验证传输面
            isRedirectTargetAllowed: () => true,
            resolveTargetHost: async () => ['93.184.216.34'],
        })

        // 补录来源可复算（registry + 302 Location）
        expect(discovery.hosts).toEqual(['localhost'])
        expect(discovery.evidence).toHaveLength(1)
        expect(discovery.evidence[0].registry).toBe('127.0.0.1')
        expect(discovery.evidence[0].host).toBe('localhost')

        // 反向对照：不补录 → deny-by-default 502 + violation
        const blocked = await startNetworkAudit({ extraAllowedDomains: ['127.0.0.1'] })
        audits.push(blocked)
        const blockedPort = Number(new URL(blocked.proxyUrl ?? '').port)
        await expect(requestThroughProxy(blockedPort, `localhost:${cdn.port}`, '/demo/-/demo-1.0.0.tgz'))
            .resolves.toBe(502)
        expect(blocked.violations).toHaveLength(1)

        // 正向：补录域并入白名单 → 代理转发成功
        const allowed = await startNetworkAudit({
            extraAllowedDomains: ['127.0.0.1', ...discovery.hosts],
        })
        audits.push(allowed)
        const allowedPort = Number(new URL(allowed.proxyUrl ?? '').port)
        await expect(requestThroughProxy(allowedPort, `localhost:${cdn.port}`, '/demo/-/demo-1.0.0.tgz'))
            .resolves.toBe(200)
        expect(allowed.violations).toHaveLength(0)
    })

    it('同域 302 不补录：CDN 与 registry 同 host 时白名单不扩展', async () => {
        const registry = await listen(createServer((req, res) => {
            const path = pathOf(req.url ?? '')
            if (path === '/demo') {
                res.statusCode = 200
                res.setHeader('content-type', 'application/json')
                res.end(JSON.stringify({
                    'dist-tags': { latest: '1.0.0' },
                    versions: {
                        '1.0.0': {
                            dist: { tarball: `http://127.0.0.1:${registry.port}/demo/-/demo-1.0.0.tgz` },
                        },
                    },
                }))
                return
            }
            if (path === '/demo/-/demo-1.0.0.tgz') {
                res.statusCode = 302
                res.setHeader('location', `http://127.0.0.1:${registry.port}/demo/-/demo-1.0.0.tgz?acl=1`)
                res.end()
                return
            }
            res.statusCode = 404
            res.end()
        }))
        fixtures.push(registry)

        const discovery = await discoverTarballRedirectHosts({
            registryHosts: ['127.0.0.1'],
            registryEndpoints: [{ host: '127.0.0.1', protocol: 'http:', port: registry.port }],
            workDir: '/fixtures/repo',
            readPackageJson: () => JSON.stringify({ dependencies: { demo: '^1.0.0' } }),
            isRedirectTargetAllowed: () => true,
            resolveTargetHost: async () => ['93.184.216.34'],
        })
        expect(discovery.hosts).toEqual([])
        expect(discovery.evidence).toEqual([])
    })

    it('真实内网目标防线：回环 CDN 不被补录（不注入判定）', async () => {
        const cdn = await listen(createServer((_req, res) => {
            res.statusCode = 200
            res.end('cdn')
        }))
        fixtures.push(cdn)

        const registry = await listen(createServer((req, res) => {
            const path = pathOf(req.url ?? '')
            if (path === '/demo') {
                res.statusCode = 200
                res.setHeader('content-type', 'application/json')
                res.end(JSON.stringify({
                    'dist-tags': { latest: '1.0.0' },
                    versions: {
                        '1.0.0': {
                            dist: { tarball: `http://127.0.0.1:${registry.port}/demo/-/demo-1.0.0.tgz` },
                        },
                    },
                }))
                return
            }
            if (path === '/demo/-/demo-1.0.0.tgz') {
                res.statusCode = 302
                // 回环主机：生产默认拒绝
                res.setHeader('location', `http://localhost:${cdn.port}/demo/-/demo-1.0.0.tgz`)
                res.end()
                return
            }
            res.statusCode = 404
            res.end()
        }))
        fixtures.push(registry)

        const discovery = await discoverTarballRedirectHosts({
            registryHosts: ['127.0.0.1'],
            registryEndpoints: [{ host: '127.0.0.1', protocol: 'http:', port: registry.port }],
            workDir: '/fixtures/repo',
            readPackageJson: () => JSON.stringify({ dependencies: { demo: '^1.0.0' } }),
        })
        expect(discovery.hosts).toEqual([])
        expect(discovery.evidence).toEqual([])
    })
})
