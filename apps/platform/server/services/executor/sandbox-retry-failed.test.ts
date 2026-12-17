import { describe, expect, it } from 'vitest'
import type { RuntimeConfig } from '@dependfix/engine'
import type { ScanExecutorContext } from './types'
import { SandboxExecutor } from './sandbox-executor'
import { SpyRuntimeAdapter } from './runtime-adapter'

/**
 * 沙箱命令拼装：显式强制重试（retryFailed）透传 `--retry-failed`。
 *
 * 独立成文件的原因：`sandbox-executor.test.ts` 已达 test 文件 max-lines 上限（1000），
 * 新增断言放此处避免新增存量 warning。
 */
const baseConfig: RuntimeConfig = {
    mode: 'fix-and-pr',
    severityThreshold: 'high',
    repositories: ['owner-a/repo-b'],
    dryRun: false,
    createPullRequest: true,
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

const makeCtx = (config: RuntimeConfig): ScanExecutorContext => ({
    runId: 'run-sandbox-retry',
    repository: { owner: 'owner-a', name: 'repo-b', defaultBranch: 'main' },
    config,
    credential: { token: 'ghp_test' },
    workDir: '/tmp/runs/run-sandbox-retry',
})

const buildScript = (config: RuntimeConfig): string =>
    new SandboxExecutor({ runtimeAdapter: new SpyRuntimeAdapter() }).buildCmd(makeCtx(config)).join(' ')

describe('SandboxExecutor --retry-failed passthrough', () => {
    it('fix-and-pr + retryFailed=true 传入 --retry-failed', () => {
        expect(buildScript({ ...baseConfig, retryFailed: true })).toContain('--retry-failed')
    })

    it('未设置或 false 不传 --retry-failed', () => {
        expect(buildScript(baseConfig)).not.toContain('--retry-failed')
        expect(buildScript({ ...baseConfig, retryFailed: false })).not.toContain('--retry-failed')
    })

    it('report-only 即使 retryFailed=true 也不传 --retry-failed', () => {
        expect(buildScript({ ...baseConfig, mode: 'report-only', retryFailed: true })).not.toContain('--retry-failed')
    })

    it('fix 模式（不建 PR）即使 retryFailed=true 也不传 --retry-failed', () => {
        expect(buildScript({ ...baseConfig, mode: 'fix', retryFailed: true })).not.toContain('--retry-failed')
    })
})
