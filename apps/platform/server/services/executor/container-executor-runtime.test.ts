import 'reflect-metadata'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RunResult } from '@dependfix/core'
import type { ScanExecutorContext } from './types'

/**
 * ContainerExecutor 运行时声明解析接线（F1）：
 * - report-only 经注入的只读读取器获取声明；无读取器 / 无 token 时回退 unavailable（不发网络）
 * - fix 类从 clone 后工作树安全读取声明（不访问远端）
 * - 结果携带 runtime 快照 + logsJson 写入解析行；安装类失败写入偏差归因日志
 */
const childProcessMock = vi.hoisted(() => {
    const execFile = vi.fn()
    ;(execFile as unknown as Record<symbol, unknown>)[Symbol.for('nodejs.util.promisify.custom')] = execFile
    return { execFile, execFileSync: vi.fn(), execSync: vi.fn() }
})

vi.mock('node:child_process', () => childProcessMock)

const dependfixAppMock = vi.hoisted(() => vi.fn())
vi.mock('@dependfix/engine', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@dependfix/engine')>()
    return { ...actual, DependfixApp: dependfixAppMock }
})

import { ContainerExecutor } from './container-executor'

const baseConfig: ScanExecutorContext['config'] = {
    mode: 'report-only',
    severityThreshold: 'high',
    repositories: ['owner-a/repo-b'],
    dryRun: false,
    createPullRequest: false,
    commit: false,
    cleanupBranches: false,
    cleanupBranchesAuto: false,
    githubToken: 'ghp_test',
    alertSource: 'github-dependabot',
    codeScanningEnabled: false,
    codeQualityEnabled: false,
    allowMajorUpgrade: false,
    maxAlertsPerRepository: 20,
    maxConcurrency: 1,
    maxRetries: 3,
    maxBackoffMs: 30_000,
    maxRepos: 100,
}

const installFailureResult = (): RunResult => ({
    alerts: [],
    actions: [],
    errors: [{
        repository: 'owner-a/repo-b',
        stage: 'verify',
        category: 'PRE_EXISTING_FAILURE',
        message: 'Pre-existing failure: pnpm install --frozen-lockfile — gyp ERR! not ok (better-sqlite3@13.2.0)',
    }],
    summary: { alertsFound: 0, alertsFixed: 0, alertsFailed: 0, environmentalFailures: 1 },
    startedAt: new Date().toISOString(),
    finishedAt: new Date().toISOString(),
} as unknown as RunResult)

const makeCtx = (mode: ScanExecutorContext['config']['mode']): ScanExecutorContext => ({
    runId: 'run-1',
    repository: { owner: 'owner-a', name: 'repo-b', defaultBranch: 'main', packageManager: 'pnpm' },
    config: { ...baseConfig, mode },
    credential: { token: 'ghp_test' },
    workDir: '/tmp/runs/run-1',
})

const platformRuntime = { nodeVersion: '26.15.0', pnpmVersion: '11.18.0' }
const momeiDeclarations = {
    status: 'ok' as const,
    nvmrc: '26.13.1\n',
    packageJson: JSON.stringify({ engines: { node: '26.x' }, packageManager: 'pnpm@11.17.0' }),
}

let tempRoot: string

beforeEach(async () => {
    vi.clearAllMocks()
    dependfixAppMock.mockReset()
    dependfixAppMock.mockImplementation(function (this: { run: ReturnType<typeof vi.fn> }) {
        this.run = vi.fn().mockResolvedValue({ result: installFailureResult(), exitCode: 1 })
    } as never)
    childProcessMock.execFile.mockReset()
    childProcessMock.execFile.mockResolvedValue({ stdout: 'aaa\n', stderr: 'Cloning into \'.\'...' })
    tempRoot = join(tmpdir(), `c-exec-rt-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`)
    await mkdir(tempRoot, { recursive: true })
})

afterEach(async () => {
    await rm(tempRoot, { recursive: true, force: true })
})

describe('ContainerExecutor runtime declaration resolution', () => {
    it('report-only reads declarations via injected reader, logs resolution and attributes install failure to platform deviation', async () => {
        const readRemote = vi.fn(async () => momeiDeclarations)
        const executor = new ContainerExecutor({
            workRoot: tempRoot,
            timeoutMs: 10_000,
            platformRuntime,
            readRemoteRuntimeDeclarations: readRemote,
        })

        const result = await executor.execute(makeCtx('report-only'))

        expect(childProcessMock.execFile).not.toHaveBeenCalled()
        expect(readRemote).toHaveBeenCalledWith({
            token: 'ghp_test',
            owner: 'owner-a',
            repo: 'repo-b',
            ref: 'main',
        })
        expect(result.runtime).toMatchObject({
            schemaVersion: 1,
            declarationStatus: 'ok',
            node: {
                runtimeVersion: '26.15.0',
                declaredVersion: '26.13.1',
                source: 'nvmrc',
                deviation: true,
                fallbackReason: 'not-preinstalled',
            },
            pnpm: {
                runtimeVersion: '11.18.0',
                declaredVersion: '11.17.0',
                source: 'packageManager',
                deviation: true,
                fallbackReason: 'not-preinstalled',
            },
            attribution: {
                kind: 'platform-runtime-deviation',
                tools: ['node', 'pnpm'],
            },
        })
        expect(result.logsJson).toContain('node runtime=26.15.0 declared=26.13.1 source=nvmrc')
        expect(result.logsJson).toContain('failure-attribution=platform-runtime-deviation tools=node,pnpm')
    })

    it('report-only without remote reader keeps attribution unknown (no guessing, no request)', async () => {
        const executor = new ContainerExecutor({
            workRoot: tempRoot,
            timeoutMs: 10_000,
            platformRuntime,
        })

        const result = await executor.execute(makeCtx('report-only'))

        expect(result.runtime).toMatchObject({
            declarationStatus: 'unavailable',
            declarationUnavailableReason: 'remote-reader-not-configured',
            node: { declarationKind: 'unavailable', fallbackReason: 'declarations-unavailable' },
            pnpm: { declarationKind: 'unavailable', fallbackReason: 'declarations-unavailable' },
            attribution: { kind: 'unknown', reason: 'declarations-unavailable' },
        })
        expect(result.logsJson).toContain('failure-attribution=unknown')
    })

    it('fix mode reads .nvmrc / package.json from the cloned work tree without remote reader call', async () => {
        const readRemote = vi.fn(async () => momeiDeclarations)
        const workDir = join(tempRoot, 'run-1')
        await mkdir(workDir, { recursive: true })
        await writeFile(join(workDir, '.nvmrc'), '26.13.1\n', 'utf8')
        await writeFile(join(workDir, 'package.json'), momeiDeclarations.packageJson, 'utf8')
        dependfixAppMock.mockImplementation(function (this: { run: ReturnType<typeof vi.fn> }) {
            this.run = vi.fn().mockResolvedValue({
                result: { ...installFailureResult(), errors: [], summary: { alertsFound: 0, alertsFixed: 0, alertsFailed: 0 } },
                exitCode: 0,
            })
        } as never)
        const executor = new ContainerExecutor({
            workRoot: tempRoot,
            timeoutMs: 10_000,
            platformRuntime,
            readRemoteRuntimeDeclarations: readRemote,
        })

        const result = await executor.execute(makeCtx('fix'))

        expect(readRemote).not.toHaveBeenCalled()
        expect(result.runtime?.node).toMatchObject({
            declaredVersion: '26.13.1',
            source: 'nvmrc',
            deviation: true,
        })
        expect(result.runtime?.pnpm.declaredVersion).toBe('11.17.0')
        expect(result.runtime?.attribution).toBeNull()
        expect(result.logsJson).toContain('[runtime] node runtime=26.15.0 declared=26.13.1 source=nvmrc')
    })
})
