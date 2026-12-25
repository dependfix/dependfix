import { mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

const execFileMock = vi.hoisted(() => {
    const mock = vi.fn()
    ;(mock as unknown as Record<symbol, unknown>)[Symbol.for('nodejs.util.promisify.custom')] = mock
    return mock
})
vi.mock('node:child_process', () => ({ execFile: execFileMock }))

import {
    attachRuntimeToResult,
    fetchRemoteRuntimeDeclarationSources,
    probePlatformRuntimeVersions,
    readLocalRuntimeDeclarationSources,
    resetPlatformRuntimeProbeForTests,
    type RuntimeContentClient,
} from './runtime-declaration-probe'
import { resolveRuntimeResolution, type RuntimeResolution } from '#server/utils/runtime-declaration'

const makeContentClient = (
    handler: (path: string) => unknown,
): RuntimeContentClient & { calls: { owner: string, repo: string, path: string, ref: string, request?: { signal?: AbortSignal } }[] } => {
    const calls: { owner: string, repo: string, path: string, ref: string, request?: { signal?: AbortSignal } }[] = []
    return {
        calls,
        repos: {
            getContent: vi.fn(async (params: { owner: string, repo: string, path: string, ref: string, request?: { signal?: AbortSignal } }) => {
                calls.push(params)
                return { data: handler(params.path) }
            }),
        },
    }
}

const contentsFile = (text: string) => ({
    type: 'file',
    encoding: 'base64',
    size: Buffer.byteLength(text),
    content: Buffer.from(text, 'utf8').toString('base64'),
})

describe('runtime declaration probe (F1)', () => {
    const tempDirs: string[] = []

    afterEach(async () => {
        for (const dir of tempDirs.splice(0)) {
            await rm(dir, { recursive: true, force: true })
        }
        vi.useRealTimers()
        resetPlatformRuntimeProbeForTests()
        execFileMock.mockReset()
        vi.unstubAllEnvs()
    })

    it('reads local .nvmrc and package.json safely; missing files are null', async () => {
        const dir = await mkdtemp(join(tmpdir(), 'rt-decl-'))
        tempDirs.push(dir)
        await writeFile(join(dir, '.nvmrc'), '26.13.1\n', 'utf8')
        await writeFile(join(dir, 'package.json'), JSON.stringify({ packageManager: 'pnpm@11.17.0' }), 'utf8')

        const sources = await readLocalRuntimeDeclarationSources(dir)
        expect(sources).toMatchObject({
            status: 'ok',
            nvmrc: '26.13.1\n',
            packageJson: JSON.stringify({ packageManager: 'pnpm@11.17.0' }),
        })
        expect(sources.sourceWarnings).toBeUndefined()

        const emptyDir = await mkdtemp(join(tmpdir(), 'rt-decl-empty-'))
        tempDirs.push(emptyDir)
        expect(await readLocalRuntimeDeclarationSources(emptyDir)).toEqual({
            status: 'ok',
            nvmrc: null,
            packageJson: null,
        })
    })

    it('rejects symlinks, oversize files and directories with warning codes', async () => {
        const dir = await mkdtemp(join(tmpdir(), 'rt-decl-bad-'))
        const outside = await mkdtemp(join(tmpdir(), 'rt-decl-out-'))
        tempDirs.push(dir, outside)
        await writeFile(join(outside, 'secret.txt'), 'outside-secret', 'utf8')
        await symlink(join(outside, 'secret.txt'), join(dir, '.nvmrc'))
        await writeFile(join(dir, 'package.json'), 'x'.repeat(512 * 1024 + 1), 'utf8')

        const sources = await readLocalRuntimeDeclarationSources(dir)
        expect(sources.status).toBe('ok')
        expect(sources.nvmrc).toBeNull()
        expect(sources.packageJson).toBeNull()
        expect(sources.nvmrcRejected).toBe(true)
        expect(sources.packageJsonRejected).toBe(true)
        expect(sources.sourceWarnings).toEqual(expect.arrayContaining([
            'nvmrc-not-regular-file',
            'package-json-too-large',
        ]))
    })

    it('fetches only fixed paths from the requested ref and decodes base64 contents', async () => {
        const client = makeContentClient((path) => {
            if (path === '.nvmrc') {
                return contentsFile('26.13.1\n')
            }
            return contentsFile(JSON.stringify({ packageManager: 'pnpm@11.17.0' }))
        })
        const sources = await fetchRemoteRuntimeDeclarationSources({
            token: 'ghp_remote_secret',
            owner: 'CaoMeiYouRen',
            repo: 'momei',
            ref: 'main',
        }, client)
        expect(sources).toEqual({
            status: 'ok',
            nvmrc: '26.13.1\n',
            packageJson: JSON.stringify({ packageManager: 'pnpm@11.17.0' }),
        })
        expect(client.calls.map(({ owner, repo, path, ref }) => ({ owner, repo, path, ref }))).toEqual([
            { owner: 'CaoMeiYouRen', repo: 'momei', path: '.nvmrc', ref: 'main' },
            { owner: 'CaoMeiYouRen', repo: 'momei', path: 'package.json', ref: 'main' },
        ])
        expect(client.calls.every((call) => call.request?.signal instanceof AbortSignal)).toBe(true)
        expect(JSON.stringify(sources)).not.toContain('ghp_remote_secret')
    })

    it('treats 404 as absent file; other API errors / non-file / oversize are unavailable without leaking details', async () => {
        const missingClient = makeContentClient(() => {
            throw Object.assign(new Error('Not Found token=ghp_secret'), { status: 404 })
        })
        expect(await fetchRemoteRuntimeDeclarationSources({ token: 't', owner: 'o', repo: 'r', ref: 'main' }, missingClient))
            .toEqual({ status: 'ok', nvmrc: null, packageJson: null })

        const forbiddenClient = makeContentClient(() => {
            throw Object.assign(new Error('Forbidden token=ghp_secret'), { status: 403 })
        })
        const forbidden = await fetchRemoteRuntimeDeclarationSources({ token: 't', owner: 'o', repo: 'r', ref: 'main' }, forbiddenClient)
        expect(forbidden).toEqual({ status: 'unavailable', unavailableReason: 'github-content-unavailable' })
        expect(JSON.stringify(forbidden)).not.toContain('ghp_secret')

        const directoryClient = makeContentClient(() => [{ type: 'file' }])
        expect(await fetchRemoteRuntimeDeclarationSources({ token: 't', owner: 'o', repo: 'r', ref: 'main' }, directoryClient))
            .toEqual({ status: 'unavailable', unavailableReason: 'github-content-unavailable' })

        const hugeClient = makeContentClient(() => ({
            type: 'file',
            encoding: 'base64',
            size: 10 * 1024 * 1024,
            content: 'AAAA',
        }))
        expect(await fetchRemoteRuntimeDeclarationSources({ token: 't', owner: 'o', repo: 'r', ref: 'main' }, hugeClient))
            .toEqual({ status: 'unavailable', unavailableReason: 'github-content-unavailable' })
    })

    it('accepts GitHub base64 content with newlines up to the size limit', async () => {
        const payload = `${'a'.repeat(510 * 1024)}\n`
        const base64 = Buffer.from(payload, 'utf8').toString('base64')
        const wrapped = base64.replace(/.{1,60}/g, '$&\n')
        const client = makeContentClient((path) => {
            if (path === '.nvmrc') {
                return { type: 'file', encoding: 'base64', size: 0, content: '' }
            }
            return {
                type: 'file',
                encoding: 'base64',
                size: Buffer.byteLength(payload, 'utf8'),
                content: wrapped,
            }
        })
        const sources = await fetchRemoteRuntimeDeclarationSources(
            { token: 't', owner: 'o', repo: 'r', ref: 'main' },
            client,
        )
        expect(sources.status).toBe('ok')
        expect(sources.packageJson).toBe(payload)
    })

    it('without token or injected client returns unavailable and never performs a request', async () => {
        const client = makeContentClient(() => contentsFile('26.15.0'))
        expect(await fetchRemoteRuntimeDeclarationSources({ owner: 'o', repo: 'r', ref: 'main' }))
            .toEqual({ status: 'unavailable', unavailableReason: 'no-token' })
        expect(await fetchRemoteRuntimeDeclarationSources({ owner: 'o', repo: '', ref: 'main' }, client))
            .toEqual({ status: 'unavailable', unavailableReason: 'repository-ref-missing' })
        expect(client.calls).toHaveLength(0)
    })

    it('probes platform runtime versions via user-agent without spawning a child process', async () => {
        vi.stubEnv('npm_config_user_agent', 'pnpm/11.18.0 npm/? node/v26.15.0 linux x64')
        resetPlatformRuntimeProbeForTests()
        const runtime = await probePlatformRuntimeVersions()
        expect(runtime).toEqual({ nodeVersion: process.versions.node, pnpmVersion: '11.18.0' })
        expect(execFileMock).not.toHaveBeenCalled()
    })

    it('retries pnpm probe after failure instead of caching null forever', async () => {
        vi.useFakeTimers()
        vi.stubEnv('npm_config_user_agent', '')
        resetPlatformRuntimeProbeForTests()
        execFileMock.mockRejectedValue(new Error('spawn pnpm ENOENT'))
        expect((await probePlatformRuntimeVersions()).pnpmVersion).toBeNull()
        expect(execFileMock).toHaveBeenCalledTimes(1)
        expect((await probePlatformRuntimeVersions()).pnpmVersion).toBeNull()
        expect(execFileMock).toHaveBeenCalledTimes(1)

        vi.advanceTimersByTime(60_001)
        execFileMock.mockResolvedValue({ stdout: '11.18.0\n' })
        expect((await probePlatformRuntimeVersions()).pnpmVersion).toBe('11.18.0')
        expect(execFileMock).toHaveBeenCalledTimes(2)
    })

    it('refreshes logsDropped after appending the runtime attribution log', () => {
        const resolution = resolveRuntimeResolution({
            status: 'ok',
            nvmrc: '26.13.1',
            packageJson: JSON.stringify({ packageManager: 'pnpm@11.17.0' }),
        }, { nodeVersion: '26.15.0', pnpmVersion: '11.18.0' })
        const result: { runtime?: RuntimeResolution, logsJson?: string, logsDropped?: number } = { logsDropped: 0 }
        attachRuntimeToResult(result, resolution, {
            engineErrors: [{ stage: 'verify', category: 'PRE_EXISTING_FAILURE', message: 'pnpm install failed' }],
        }, {
            info: vi.fn(),
            toJson: () => '[{"message":"attribution"}]',
            dropped: 1,
        })
        expect(result.logsDropped).toBe(1)
        expect(result.runtime).toMatchObject({
            attribution: { kind: 'platform-runtime-deviation', tools: ['node', 'pnpm'] },
        })
    })
})
