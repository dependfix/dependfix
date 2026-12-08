// egress-audit.test.ts — 运行级外联审计（安装链 / 验证链共用的代理与记录）。
import { execFile } from 'node:child_process'
import { request } from 'node:http'
import { promisify } from 'node:util'
import { describe, expect, it, afterEach, vi } from 'vitest'
import {
    addEgressEntries,
    buildAuditProxyEnv,
    getEgressProxyEnv,
    getEgressProxyUrl,
    getRunEgressSnapshot,
    hasActiveEgressAudit,
    mergeNoProxy,
    parseAuditNoProxyHosts,
    resetRunEgressAuditStateForTest,
    startRunEgressAudit,
    stopRunEgressAudit,
} from './egress-audit'
import { runTrackedCommand } from './process-control'
import { runVerification } from './verification-runner'

const execFileAsync = promisify(execFile)

/** 经代理请求一个非白名单目标，返回状态码。 */
function requestViaProxy(proxyUrl: string, target: string): Promise<number> {
    return new Promise((resolve, reject) => {
        const req = request({
            host: '127.0.0.1',
            port: Number(new URL(proxyUrl).port),
            path: target,
            method: 'GET',
            headers: { host: new URL(target).host },
        }, (res) => {
            res.resume()
            resolve(res.statusCode ?? 0)
        })
        req.on('error', reject)
        req.end()
    })
}

/**
 * 清空大小写两套代理变量（无既有代理的基线）。
 *
 * `hasExistingProxy()` 同时读大写与小写键；dependfix 验证链注入审计代理时会写两套，
 * 只清大写会残留宿主小写代理 → 被判定「已有代理」而跳过注入，注入断言假红。
 * 一并清 `NO_PROXY` / `no_proxy`：宿主若直连 `*` 或测试目标域，子进程用例会绕过代理。
 */
function stubNoAmbientProxy(): void {
    for (const key of [
        'HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY',
        'http_proxy', 'https_proxy', 'all_proxy',
        'NO_PROXY', 'no_proxy',
        // 宿主若设置了操作者级豁免，用例的精确 NO_PROXY 断言会假红；一并清空。
        'DEPENDFIX_AUDIT_NO_PROXY',
    ]) {
        vi.stubEnv(key, '')
    }
}

afterEach(async () => {
    vi.unstubAllEnvs()
    await stopRunEgressAudit()
    resetRunEgressAuditStateForTest()
})

describe('startRunEgressAudit', () => {
    it('injects proxy env and records deny-by-default violations', async () => {
        stubNoAmbientProxy()
        await startRunEgressAudit()

        expect(hasActiveEgressAudit()).toBe(true)
        const proxyUrl = getEgressProxyUrl()
        expect(proxyUrl).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/)
        expect(getEgressProxyEnv()).toMatchObject({ HTTPS_PROXY: proxyUrl, NO_PROXY: expect.stringContaining('127.0.0.1') })

        const status = await requestViaProxy(proxyUrl!, 'http://blocked.invalid/path')
        expect(status).toBe(502)

        const snapshot = getRunEgressSnapshot()
        expect(snapshot?.violations.some((entry) => entry.target.includes('blocked.invalid'))).toBe(true)
        expect(snapshot?.injection).toBe('injected')
        expect((await stopRunEgressAudit())?.injection).toBe('injected')
    })

    it('does not override an existing user proxy but still collects command-output entries', async () => {
        vi.stubEnv('HTTPS_PROXY', 'http://user-proxy:3128')
        await startRunEgressAudit()

        expect(getEgressProxyUrl()).toBeUndefined()
        expect(getEgressProxyEnv()).toBeUndefined()
        addEgressEntries([{
            time: new Date().toISOString(),
            source: 'command-output',
            method: 'GET',
            target: 'https://example.com/x',
        }])
        expect(getRunEgressSnapshot()?.entries).toHaveLength(1)
        // 既有代理 → 未注入：结果必须可披露（deny-by-default 实际不生效）
        expect(getRunEgressSnapshot()?.injection).toBe('existing-proxy')
    })

    it('is disabled by DEPENDFIX_NETWORK_AUDIT=false', async () => {
        vi.stubEnv('DEPENDFIX_NETWORK_AUDIT', 'false')
        await startRunEgressAudit()
        expect(hasActiveEgressAudit()).toBe(false)
        expect(await stopRunEgressAudit()).toBeUndefined()
    })
})

describe('NODE_USE_ENV_PROXY 覆盖（真实子进程）', () => {
    it('子进程 fetch 也经审计代理，非白名单目标落违规', async () => {
        stubNoAmbientProxy()
        await startRunEgressAudit()
        const proxyUrl = getEgressProxyUrl()
        expect(proxyUrl).toBeTruthy()
        const env = { ...buildAuditProxyEnv(proxyUrl!), PATH: process.env.PATH }
        const script = 'fetch(\'http://blocked.invalid/x\').then((r) => console.log(String(r.status))).catch((e) => console.log(\'ERR\', e.cause?.code ?? e.message))'

        const { stdout } = await execFileAsync(process.execPath, ['--no-warnings', '-e', script], {
            env,
            timeout: 15_000,
        })
        // 代理 deny-by-default 直接 502（不建上游连接）；若开关失效则会尝试直连（DNS 失败）
        expect(stdout.trim()).toBe('502')
        expect(getRunEgressSnapshot()?.violations.some((entry) => entry.target.includes('blocked.invalid'))).toBe(true)
    }, 20_000)
})

describe('NO_PROXY 语义', () => {
    it('merges user entries with the audit loopback baseline (user first, deduped)', () => {
        expect(mergeNoProxy('corp.example.com, registry.internal')).toBe('corp.example.com,registry.internal,127.0.0.1,localhost,::1')
        expect(mergeNoProxy('127.0.0.1, localhost')).toBe('127.0.0.1,localhost,::1')
        expect(mergeNoProxy('')).toBe('127.0.0.1,localhost,::1')
        expect(mergeNoProxy(undefined)).toBe('127.0.0.1,localhost,::1')
    })

    it('buildAuditProxyEnv keeps the user NO_PROXY when injecting the audit proxy', () => {
        const env = buildAuditProxyEnv('http://127.0.0.1:9999', 'corp.example.com')
        expect(env.HTTPS_PROXY).toBe('http://127.0.0.1:9999')
        expect(env.NO_PROXY).toBe('corp.example.com,127.0.0.1,localhost,::1')
        expect(env.no_proxy).toBe(env.NO_PROXY)
    })
})

describe('操作者级 no-proxy 豁免（DEPENDFIX_AUDIT_NO_PROXY）', () => {
    it('accepts bare hosts and drops URL / wildcard / port / path / whitespace entries', () => {
        expect(parseAuditNoProxyHosts('api.github.com, idp.example.com'))
            .toEqual(['api.github.com', 'idp.example.com'])
        expect(parseAuditNoProxyHosts('*.example.com,https://api.github.com,api.github.com:443,api.github.com/x,,127.0.0.1,::1,fe80::1%eth0'))
            .toEqual(['127.0.0.1', '::1'])
        expect(parseAuditNoProxyHosts('API.GitHub.com,api.github.com')).toEqual(['API.GitHub.com'])
        expect(parseAuditNoProxyHosts('exa mple.com,-bad.com,bad-.com,.example.com')).toEqual([])
        expect(parseAuditNoProxyHosts(undefined)).toEqual([])
    })

    it('merges exempt hosts into NO_PROXY / no_proxy when the audit proxy is injected', async () => {
        stubNoAmbientProxy()
        vi.stubEnv('DEPENDFIX_AUDIT_NO_PROXY', 'api.github.com, bogus.example.com:443')
        await startRunEgressAudit()

        const env = getEgressProxyEnv()
        expect(env?.NO_PROXY).toBe('api.github.com,127.0.0.1,localhost,::1')
        expect(env?.no_proxy).toBe(env?.NO_PROXY)
        expect(getRunEgressSnapshot()?.exemptHosts).toEqual(['api.github.com'])
    })

    it('does not apply exempt hosts when an existing proxy suppresses injection', async () => {
        vi.stubEnv('HTTPS_PROXY', 'http://user-proxy:3128')
        vi.stubEnv('DEPENDFIX_AUDIT_NO_PROXY', 'api.github.com')
        await startRunEgressAudit()

        expect(getEgressProxyEnv()).toBeUndefined()
        expect(getRunEgressSnapshot()?.exemptHosts).toEqual([])
    })
})

describe('process-control proxy injection', () => {
    it('passes the audit proxy env to managed commands', async () => {
        stubNoAmbientProxy()
        await startRunEgressAudit()
        const proxyUrl = getEgressProxyUrl()

        const outcome = await runTrackedCommand({
            binary: process.execPath,
            args: ['-e', 'console.log(process.env.HTTPS_PROXY ?? "")'],
            cwd: process.cwd(),
            timeoutMs: 10_000,
        })

        expect(outcome.stdout.trim()).toBe(proxyUrl)
    })

    it('passes operator no-proxy exemptions to managed commands (both case variants)', async () => {
        stubNoAmbientProxy()
        vi.stubEnv('DEPENDFIX_AUDIT_NO_PROXY', 'api.github.com')
        await startRunEgressAudit()

        const outcome = await runTrackedCommand({
            binary: process.execPath,
            args: ['-e', 'console.log(process.env.NO_PROXY + "|" + process.env.no_proxy)'],
            cwd: process.cwd(),
            timeoutMs: 10_000,
        })

        const [upper, lower] = outcome.stdout.trim().split('|')
        for (const value of [upper, lower]) {
            expect(value.split(',')).toEqual(expect.arrayContaining(['api.github.com', '127.0.0.1', 'localhost']))
        }
        expect(upper).toBe(lower)
    })
})

describe('verification chain reuse', () => {
    it('reuses the run-level proxy and does not stop it', async () => {
        stubNoAmbientProxy()
        await startRunEgressAudit()

        const result = await runVerification({
            workDir: process.cwd(),
            commands: [`${process.execPath} -e "console.log('ok')"`],
            stopOnFailure: true,
        })

        expect(result.success).toBe(true)
        // 运行级审计仍在活动：验证链不得把共用代理关掉
        expect(hasActiveEgressAudit()).toBe(true)
        const snapshot = await stopRunEgressAudit()
        expect(snapshot).toBeDefined()
    })

    it('passes operator no-proxy exemptions into the verification subprocess env', async () => {
        stubNoAmbientProxy()
        vi.stubEnv('DEPENDFIX_AUDIT_NO_PROXY', 'api.github.com,idp.example.com')
        await startRunEgressAudit()

        const result = await runVerification({
            workDir: process.cwd(),
            commands: [`${process.execPath} -e "console.log(process.env.no_proxy)"`],
            stopOnFailure: true,
        })

        expect(result.success).toBe(true)
        const noProxy = result.commandResults[0].stdout.trim().split(',')
        expect(noProxy).toEqual(expect.arrayContaining([
            'api.github.com', 'idp.example.com', '127.0.0.1', 'localhost', '::1',
        ]))
    })
})
