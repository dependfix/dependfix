import { vi, describe, expect, it, beforeEach } from 'vitest'

/**
 * 平台交付链路测试（planFixAndPrDelivery / deliverFixAndPr / pushFixBranchWithCredential）。
 *
 * Mock 策略：
 * - child_process: vi.hoisted + Symbol.for('nodejs.util.promisify.custom') 标记为 Promise 风格
 *   （与 container-executor-cleanup.test.ts 一致）
 * - @dependfix/engine: vi.hoisted + vi.importActual，保留其它导出
 *   （与 container-executor-pr.test.ts 原模式一致）
 */

const childProcessMock = vi.hoisted(() => {
    const m: {
        execFile: ReturnType<typeof vi.fn>
        execFileSync: ReturnType<typeof vi.fn>
        execSync: ReturnType<typeof vi.fn>
    } = {
        execFile: vi.fn(),
        execFileSync: vi.fn(),
        execSync: vi.fn(),
    }
    ;(m.execFile as unknown as Record<symbol, unknown>)[Symbol.for('nodejs.util.promisify.custom')] = m.execFile
    return m
})

vi.mock('node:child_process', () => childProcessMock)

const engineMock = vi.hoisted(() => ({
    buildPrTitle: vi.fn(),
    closeSupersededPRs: vi.fn(),
    computeFixAndPrPlan: vi.fn(),
    computeFixFingerprint: vi.fn(),
    createGitHubClient: vi.fn(),
    createPullRequest: vi.fn(),
    updatePullRequest: vi.fn(),
    fetchDefaultBranch: vi.fn(),
    findDependfixOpenPR: vi.fn(),
    generatePRBody: vi.fn(),
    deliverSkipIssue: vi.fn(),
}))

vi.mock('@dependfix/engine', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@dependfix/engine')>()
    return {
        ...actual,
        buildPrTitle: engineMock.buildPrTitle,
        closeSupersededPRs: engineMock.closeSupersededPRs,
        computeFixAndPrPlan: engineMock.computeFixAndPrPlan,
        computeFixFingerprint: engineMock.computeFixFingerprint,
        createGitHubClient: engineMock.createGitHubClient,
        createPullRequest: engineMock.createPullRequest,
        updatePullRequest: engineMock.updatePullRequest,
        fetchDefaultBranch: engineMock.fetchDefaultBranch,
        findDependfixOpenPR: engineMock.findDependfixOpenPR,
        generatePRBody: engineMock.generatePRBody,
        deliverSkipIssue: engineMock.deliverSkipIssue,
    }
})

const {
    attachBaselineRedIssueCarriers,
    deliverFixAndPr,
    planFixAndPrDelivery,
    pushFixBranchWithCredential,
    shouldPlatformDeliver,
    classifyPushFailure,
    PlatformDeliveryError,
} = await import('./platform-delivery')

import type { DependfixOpenPR } from '@dependfix/engine'
import type { RunResult } from '@dependfix/core'
import type { Octokit } from '@octokit/rest'

beforeEach(() => {
    childProcessMock.execFile.mockReset()
    engineMock.buildPrTitle.mockReset()
    engineMock.closeSupersededPRs.mockReset()
    engineMock.computeFixAndPrPlan.mockReset()
    engineMock.computeFixFingerprint.mockReset()
    engineMock.createGitHubClient.mockReset()
    engineMock.createPullRequest.mockReset()
    engineMock.updatePullRequest.mockReset()
    engineMock.fetchDefaultBranch.mockReset()
    engineMock.findDependfixOpenPR.mockReset()
    engineMock.generatePRBody.mockReset()
    engineMock.deliverSkipIssue.mockReset()
})

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const minimalResult = {
    runId: 'run-1',
    startedAt: '2026-08-20T00:00:00.000Z',
    finishedAt: '2026-08-20T00:01:00.000Z',
    config: { mode: 'fix-and-pr' as const, repositories: ['o/r'], dryRun: false },
    summary: {
        repositoriesScanned: 1,
        alertsFound: 1,
        alertsFixable: 1,
        alertsFixed: 1,
        alertsUnfixed: 0,
        alertsFailed: 0,
        alertsSkipped: 0,
        alertsSkippedByReason: {},
        alertsConverged: 0,
        environmentalFailures: 0,
        alertsTruncated: 0,
        alertsTruncatedBySeverity: {},
        lockfileRepairs: 0,
        verificationsPassed: 0,
        verificationsFailed: 0,
    },
    repositories: [],
    alerts: [],
    actions: [{
        type: 'dependency-upgrade',
        repository: 'o/r',
        target: 'lodash@4.17.21',
        fromVersion: '4.17.20',
        toVersion: '4.17.21',
        isMajor: false,
        success: true,
        durationMs: 1000,
    }],
    errors: [],
} as unknown as RunResult

function makeOctokit() {
    return { rest: { pulls: { list: vi.fn() } } } as unknown as Octokit
}

// ---------------------------------------------------------------------------
// planFixAndPrDelivery
// ---------------------------------------------------------------------------

describe('planFixAndPrDelivery', () => {
    it('skips when same-fingerprint PR exists (幂等交付)', async () => {
        engineMock.computeFixFingerprint.mockReturnValue('abc12345')
        const sameContentPR: DependfixOpenPR = { number: 100, htmlUrl: 'https://github.com/o/r/pull/100', headRef: 'dependfix/auto-fix-abc12345' }
        engineMock.findDependfixOpenPR.mockResolvedValue([sameContentPR])
        engineMock.computeFixAndPrPlan.mockReturnValue({ action: 'skip', sameContentPR, supersedePRs: [] })

        const plan = await planFixAndPrDelivery(makeOctokit(), 'o', 'r', minimalResult)

        expect(plan.fingerprint).toBe('abc12345')
        expect(plan.branchName).toBe('dependfix/auto-fix')
        expect(plan.action).toBe('skip')
        expect(plan.sameContentPR).toBe(sameContentPR)
    })

    it('forwards update action with fixed branch name when plan decides update', async () => {
        engineMock.computeFixFingerprint.mockReturnValue('new12345')
        const openPR: DependfixOpenPR = {
            number: 60,
            htmlUrl: 'https://github.com/o/r/pull/60',
            headRef: 'dependfix/auto-fix',
            fingerprint: 'old12345',
        }
        engineMock.findDependfixOpenPR.mockResolvedValue([openPR])
        engineMock.computeFixAndPrPlan.mockReturnValue({ action: 'update', updatePR: openPR, supersedePRs: [] })

        const plan = await planFixAndPrDelivery(makeOctokit(), 'o', 'r', minimalResult)

        expect(plan.branchName).toBe('dependfix/auto-fix')
        expect(plan.action).toBe('update')
        expect(plan.updatePR).toBe(openPR)
    })

    it('creates when different-fingerprint PRs exist (返回 supersede 列表)', async () => {
        engineMock.computeFixFingerprint.mockReturnValue('new12345')
        const oldPR: DependfixOpenPR = { number: 50, htmlUrl: 'https://github.com/o/r/pull/50', headRef: 'dependfix/auto-fix-old67890' }
        engineMock.findDependfixOpenPR.mockResolvedValue([oldPR])
        engineMock.computeFixAndPrPlan.mockReturnValue({ action: 'create', supersedePRs: [oldPR] })

        const plan = await planFixAndPrDelivery(makeOctokit(), 'o', 'r', minimalResult)

        expect(plan.fingerprint).toBe('new12345')
        expect(plan.action).toBe('create')
        expect(plan.supersedePRs).toEqual([oldPR])
    })

    it('degrades to create path when findDependfixOpenPR fails (网络/API 错)', async () => {
        // 关键降级契约：list 失败不阻塞交付，假设无 open PR 继续 create
        // （GitHub createPullRequest 在 head 已存在时返回 422，兜底归为 pr_creation_failed）
        engineMock.computeFixFingerprint.mockReturnValue('abc12345')
        engineMock.findDependfixOpenPR.mockRejectedValue(new Error('API rate limit exceeded'))
        engineMock.computeFixAndPrPlan.mockReturnValue({ action: 'create', supersedePRs: [] })

        const warnSpy = vi.fn()
        const logger = { debug() { /* noop */ }, info() { /* noop */ }, warn: warnSpy, error() { /* noop */ } }

        const plan = await planFixAndPrDelivery(makeOctokit(), 'o', 'r', minimalResult, logger)

        expect(plan.action).toBe('create')
        expect(plan.supersedePRs).toEqual([])
        expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('findDependfixOpenPR 失败'))
    })
})

// ---------------------------------------------------------------------------
// pushFixBranchWithCredential
// ---------------------------------------------------------------------------

describe('pushFixBranchWithCredential', () => {
    it('pushes branch with token via http.extraheader (CWE-200: token 不进 argv)', async () => {
        // ls-remote（无同名分支）→ push
        childProcessMock.execFile
            .mockResolvedValueOnce({ stdout: '', stderr: '' })
            .mockResolvedValueOnce({ stdout: '', stderr: 'To https://github.com/owner-a/repo-b.git\n' })
        await pushFixBranchWithCredential('dependfix/auto-fix-abc12345', '/tmp/test', 'ghp_SUPERSECRETTOKEN')

        expect(childProcessMock.execFile).toHaveBeenCalledTimes(2)
        const [, , pushOpts] = childProcessMock.execFile.mock.calls[1] as unknown as [string, string[], Record<string, unknown>]
        const pushArgs = childProcessMock.execFile.mock.calls[1]![1] as string[]
        // 签名隔离：push 前置 `-c push.gpgSign=false`，避免宿主 push.gpgSign 污染
        expect(pushArgs.slice(0, 2)).toEqual(['-c', 'push.gpgSign=false'])
        // hooks 隔离：`push --no-verify` 须紧邻 push 子命令（commit 侧同一事实源口径）
        expect(pushArgs.slice(pushArgs.indexOf('push'), pushArgs.indexOf('push') + 2)).toEqual(['push', '--no-verify'])
        // 关键断言：token 走 http.extraheader（base64 basic auth），不进 argv
        expect(pushArgs).toContain('http.extraheader=Authorization: basic eC1hY2Nlc3MtdG9rZW46Z2hwX1NVUEVSU0VDUkVUVE9LRU4=')
        // 关键反断言：明文 token 不能出现在 argv 中（-c 形式是 base64，不算泄露）
        expect(pushArgs.join(' ')).not.toContain('ghp_SUPERSECRETTOKEN')
        // 反断言：URL/argv 也不能含 token（防 URL 注入型泄露）
        expect(pushArgs.find((a) => a.includes('https://') && a.includes('@'))).toBeUndefined()
        expect(pushOpts.cwd).toBe('/tmp/test')
        // 无同名分支 → 不带 force-with-lease
        expect(pushArgs.some((a) => a.startsWith('--force-with-lease='))).toBe(false)
    })

    it('uses --force-with-lease for an existing dependfix branch (stale closed-PR branch)', async () => {
        const remoteSha = '9313c86b400acfef9a45c3eb3a959a5c26c2de5c'
        childProcessMock.execFile
            .mockResolvedValueOnce({ stdout: `${remoteSha}\trefs/heads/dependfix/auto-fix-dc580638\n`, stderr: '' })
            .mockResolvedValueOnce({ stdout: '', stderr: 'To https://github.com/o/r.git\n' })

        await pushFixBranchWithCredential('dependfix/auto-fix-dc580638', '/tmp/test', 't')

        expect(childProcessMock.execFile).toHaveBeenCalledTimes(2)
        const lsArgs = childProcessMock.execFile.mock.calls[0]![1] as string[]
        expect(lsArgs).toEqual([
            '-c',
            'http.extraheader=Authorization: basic eC1hY2Nlc3MtdG9rZW46dA==',
            'ls-remote',
            'origin',
            'refs/heads/dependfix/auto-fix-dc580638',
        ])
        const pushArgs = childProcessMock.execFile.mock.calls[1]![1] as string[]
        const lease = `--force-with-lease=refs/heads/dependfix/auto-fix-dc580638:${remoteSha}`
        const leaseIdx = pushArgs.indexOf(lease)
        expect(leaseIdx).toBeGreaterThan(pushArgs.indexOf('--no-verify'))
        expect(leaseIdx).toBeLessThan(pushArgs.indexOf('origin'))
    })

    it('uses --force-with-lease for an existing fixed branch (dependfix/auto-fix)', async () => {
        const remoteSha = 'ab12cd34ef567890ab12cd34ef567890ab12cd34'
        childProcessMock.execFile
            .mockResolvedValueOnce({ stdout: `${remoteSha}\trefs/heads/dependfix/auto-fix\n`, stderr: '' })
            .mockResolvedValueOnce({ stdout: '', stderr: 'To https://github.com/o/r.git\n' })

        await pushFixBranchWithCredential('dependfix/auto-fix', '/tmp/test', 't')

        expect(childProcessMock.execFile).toHaveBeenCalledTimes(2)
        const pushArgs = childProcessMock.execFile.mock.calls[1]![1] as string[]
        expect(pushArgs).toContain(`--force-with-lease=refs/heads/dependfix/auto-fix:${remoteSha}`)
    })

    it('does not query or force a lookalike dependfix/ branch', async () => {
        childProcessMock.execFile.mockResolvedValue({ stdout: '', stderr: 'To https://github.com/o/r.git\n' })

        await pushFixBranchWithCredential('dependfix/auto-fix-custom', '/tmp/test', 't')

        expect(childProcessMock.execFile).toHaveBeenCalledTimes(1)
        const pushArgs = childProcessMock.execFile.mock.calls[0]![1] as string[]
        expect(pushArgs).not.toContain('ls-remote')
        expect(pushArgs.some((a) => a.startsWith('--force-with-lease='))).toBe(false)
    })

    it('falls back to a normal push when ls-remote fails (no silent force)', async () => {
        childProcessMock.execFile
            .mockRejectedValueOnce(new Error('network down'))
            .mockResolvedValueOnce({ stdout: '', stderr: 'To https://github.com/o/r.git\n' })

        await pushFixBranchWithCredential('dependfix/auto-fix-abc12345', '/tmp/test', 't')

        expect(childProcessMock.execFile).toHaveBeenCalledTimes(2)
        const pushArgs = childProcessMock.execFile.mock.calls[1]![1] as string[]
        expect(pushArgs.some((a) => a.startsWith('--force-with-lease='))).toBe(false)
    })

    it('does not query or force a non-dependfix branch (default-branch push keeps non-fast-forward semantics)', async () => {
        childProcessMock.execFile.mockResolvedValue({ stdout: '', stderr: 'To https://github.com/o/r.git\n' })

        await pushFixBranchWithCredential('master', '/tmp/test', 't')

        expect(childProcessMock.execFile).toHaveBeenCalledTimes(1)
        const pushArgs = childProcessMock.execFile.mock.calls[0]![1] as string[]
        expect(pushArgs).not.toContain('ls-remote')
        expect(pushArgs.some((a) => a.startsWith('--force-with-lease='))).toBe(false)
    })

    it('连接失败按网络类细分（push_failed_network，可重试）', async () => {
        childProcessMock.execFile.mockRejectedValue(new Error('Failed to connect to github.com:443'))
        let caught: unknown
        try {
            await pushFixBranchWithCredential('b', '/tmp', 't')
        } catch (err) {
            caught = err
        }
        expect(caught).toBeInstanceOf(PlatformDeliveryError)
        expect(caught).toMatchObject({ code: 'push_failed_network', branchPushed: false })
    })

    it('非快进拒绝细分（push_failed_non_fast_forward）', async () => {
        childProcessMock.execFile.mockRejectedValue(new Error('! [rejected]        main -> main (non-fast-forward)'))
        let caught: unknown
        try {
            await pushFixBranchWithCredential('main', '/tmp', 't')
        } catch (err) {
            caught = err
        }
        expect(caught).toMatchObject({ code: 'push_failed_non_fast_forward' })
    })

    it('凭据被拒细分（push_failed_auth）', async () => {
        childProcessMock.execFile.mockRejectedValue(new Error('remote: Invalid username or password.'))
        let caught: unknown
        try {
            await pushFixBranchWithCredential('main', '/tmp', 't')
        } catch (err) {
            caught = err
        }
        expect(caught).toMatchObject({ code: 'push_failed_auth' })
    })

    it('未命中白名单文本保持 push_failed（unknown，不猜）', async () => {
        childProcessMock.execFile.mockRejectedValue(new Error('fatal: something unexpected happened'))
        let caught: unknown
        try {
            await pushFixBranchWithCredential('main', '/tmp', 't')
        } catch (err) {
            caught = err
        }
        expect(caught).toMatchObject({ code: 'push_failed' })
    })
})

// ---------------------------------------------------------------------------
// deliverFixAndPr
// ---------------------------------------------------------------------------

describe('deliverFixAndPr', () => {
    it('skips push + create when plan.action=skip (同内容 PR 幂等)', async () => {
        const sameContentPR: DependfixOpenPR = { number: 100, htmlUrl: 'https://github.com/o/r/pull/100', headRef: 'dependfix/auto-fix-abc12345' }
        const result = await deliverFixAndPr({
            owner: 'o',
            repo: 'r',
            branchName: 'dependfix/auto-fix-abc12345',
            token: 't',
            workDir: '/tmp',
            result: minimalResult,
            plan: { fingerprint: 'abc12345', branchName: 'dependfix/auto-fix-abc12345', action: 'skip', sameContentPR, supersedePRs: [] },
            octokit: makeOctokit(),
        })
        expect(result).toEqual({ runUrl: sameContentPR.htmlUrl, prNumber: 100, skipped: true })
        // 关键：未走 push / create / close supersede
        expect(childProcessMock.execFile).not.toHaveBeenCalled()
        expect(engineMock.createPullRequest).not.toHaveBeenCalled()
        expect(engineMock.closeSupersededPRs).not.toHaveBeenCalled()
    })

    it('skip path closes coexisting supersede PRs while keeping the fixed branch', async () => {
        const sameContentPR: DependfixOpenPR = {
            number: 100,
            htmlUrl: 'https://github.com/o/r/pull/100',
            headRef: 'dependfix/auto-fix-abc12345',
        }
        const oldPR: DependfixOpenPR = {
            number: 50,
            htmlUrl: 'https://github.com/o/r/pull/50',
            headRef: 'dependfix/auto-fix-old67890',
        }
        engineMock.closeSupersededPRs.mockResolvedValue(undefined)

        const result = await deliverFixAndPr({
            owner: 'o',
            repo: 'r',
            branchName: 'dependfix/auto-fix',
            token: 't',
            workDir: '/tmp',
            result: minimalResult,
            plan: { fingerprint: 'abc12345', branchName: 'dependfix/auto-fix', action: 'skip', sameContentPR, supersedePRs: [oldPR] },
            octokit: makeOctokit(),
        })

        expect(result).toEqual({ runUrl: sameContentPR.htmlUrl, prNumber: 100, skipped: true })
        expect(engineMock.closeSupersededPRs).toHaveBeenCalledWith(
            expect.objectContaining({ keepBranchRef: 'dependfix/auto-fix' }),
            expect.anything(),
            'o',
            'r',
            [oldPR],
        )
    })

    it('skip path tolerates supersede close failure with warn', async () => {
        const sameContentPR: DependfixOpenPR = {
            number: 100,
            htmlUrl: 'https://github.com/o/r/pull/100',
            headRef: 'dependfix/auto-fix',
            fingerprint: 'abc12345',
        }
        const oldPR: DependfixOpenPR = {
            number: 50,
            htmlUrl: 'https://github.com/o/r/pull/50',
            headRef: 'dependfix/auto-fix-old67890',
        }
        engineMock.closeSupersededPRs.mockRejectedValue(new Error('close failed'))
        const warnSpy = vi.fn()

        const result = await deliverFixAndPr({
            owner: 'o',
            repo: 'r',
            branchName: 'dependfix/auto-fix',
            token: 't',
            workDir: '/tmp',
            result: minimalResult,
            plan: { fingerprint: 'abc12345', branchName: 'dependfix/auto-fix', action: 'skip', sameContentPR, supersedePRs: [oldPR] },
            octokit: makeOctokit(),
            logger: { debug() { /* noop */ }, info() { /* noop */ }, warn: warnSpy, error() { /* noop */ } },
        })

        expect(result.skipped).toBe(true)
        expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('关 supersede PR 失败'))
    })

    it('pushes + creates PR when plan.action=create + no supersede', async () => {
        // ls-remote（无同名分支）→ push
        childProcessMock.execFile
            .mockResolvedValueOnce({ stdout: '', stderr: '' })
            .mockResolvedValueOnce({ stdout: '', stderr: 'To https://github.com/o/r.git\n' })
        engineMock.fetchDefaultBranch.mockResolvedValue('main')
        engineMock.buildPrTitle.mockReturnValue('chore(deps): auto fix')
        engineMock.generatePRBody.mockReturnValue('body')
        engineMock.createPullRequest.mockResolvedValue({ number: 200, htmlUrl: 'https://github.com/o/r/pull/200' })

        const result = await deliverFixAndPr({
            owner: 'o',
            repo: 'r',
            branchName: 'dependfix/auto-fix-abc12345',
            token: 'ghp_TEST',
            workDir: '/tmp',
            result: minimalResult,
            plan: { fingerprint: 'abc12345', branchName: 'dependfix/auto-fix-abc12345', action: 'create', supersedePRs: [] },
            octokit: makeOctokit(),
        })

        expect(result).toEqual({ runUrl: 'https://github.com/o/r/pull/200', prNumber: 200, skipped: false })
        expect(childProcessMock.execFile).toHaveBeenCalledTimes(2) // ls-remote + push
        expect(engineMock.createPullRequest).toHaveBeenCalledWith(expect.objectContaining({
            owner: 'o', repo: 'r', headBranch: 'dependfix/auto-fix-abc12345', baseBranch: 'main',
        }))
        expect(engineMock.closeSupersededPRs).not.toHaveBeenCalled()
        expect(engineMock.generatePRBody).toHaveBeenCalledWith(minimalResult, [], [], 'abc12345')
    })

    it('updates existing fixed-branch PR in place when plan.action=update', async () => {
        childProcessMock.execFile
            .mockResolvedValueOnce({ stdout: 'remote-sha\trefs/heads/dependfix/auto-fix\n', stderr: '' })
            .mockResolvedValueOnce({ stdout: '', stderr: 'To https://github.com/o/r.git\n' })
        engineMock.buildPrTitle.mockReturnValue('t')
        engineMock.generatePRBody.mockReturnValue('b')
        engineMock.updatePullRequest.mockResolvedValue({ number: 60, htmlUrl: 'https://github.com/o/r/pull/60' })
        const openPR: DependfixOpenPR = {
            number: 60,
            htmlUrl: 'https://github.com/o/r/pull/60',
            headRef: 'dependfix/auto-fix',
            fingerprint: 'old12345',
        }

        const result = await deliverFixAndPr({
            owner: 'o',
            repo: 'r',
            branchName: 'dependfix/auto-fix',
            token: 't',
            workDir: '/tmp',
            result: minimalResult,
            plan: { fingerprint: 'abc12345', branchName: 'dependfix/auto-fix', action: 'update', updatePR: openPR, supersedePRs: [] },
            octokit: makeOctokit(),
        })

        expect(result).toEqual({ runUrl: 'https://github.com/o/r/pull/60', prNumber: 60, skipped: false, updated: true })
        expect(engineMock.createPullRequest).not.toHaveBeenCalled()
        expect(engineMock.fetchDefaultBranch).not.toHaveBeenCalled()
        expect(engineMock.updatePullRequest).toHaveBeenCalledWith({
            octokit: expect.anything(),
            owner: 'o',
            repo: 'r',
            pullNumber: 60,
            title: 't',
            body: 'b',
        })
        expect(engineMock.generatePRBody).toHaveBeenCalledWith(minimalResult, [], [], 'abc12345')
    })

    it('writes attempt markers into PR body (only executed alerts)', async () => {
        childProcessMock.execFile
            .mockResolvedValueOnce({ stdout: '', stderr: '' })
            .mockResolvedValueOnce({ stdout: '', stderr: 'To https://github.com/o/r.git\n' })
        engineMock.fetchDefaultBranch.mockResolvedValue('main')
        engineMock.buildPrTitle.mockReturnValue('t')
        engineMock.generatePRBody.mockReturnValue('body')
        engineMock.createPullRequest.mockResolvedValue({ number: 201, htmlUrl: 'https://github.com/o/r/pull/201' })
        const trackedResult = {
            ...minimalResult,
            actions: [{
                type: 'dependency-upgrade',
                repository: 'o/r',
                target: 'lodash',
                success: true,
                durationMs: 10,
            }],
            attemptTracking: [
                { repository: 'o/r', packageName: 'lodash', key: '0123456789abcdef', attempt: 2, status: 'attempt' },
                { repository: 'o/r', packageName: 'skipped-pkg', key: 'fedcba9876543210', attempt: 1, status: 'skipped' },
            ],
        } as unknown as RunResult

        await deliverFixAndPr({
            owner: 'o',
            repo: 'r',
            branchName: 'dependfix/auto-fix',
            token: 't',
            workDir: '/tmp',
            result: trackedResult,
            plan: { fingerprint: 'abc12345', branchName: 'dependfix/auto-fix', action: 'create', supersedePRs: [] },
            octokit: makeOctokit(),
        })

        expect(engineMock.generatePRBody).toHaveBeenCalledWith(
            trackedResult,
            [],
            [{ key: '0123456789abcdef', n: 2 }],
            'abc12345',
        )
    })

    it('throws pr_creation_failed with branchPushed when updatePullRequest fails', async () => {
        childProcessMock.execFile.mockResolvedValue({ stdout: '', stderr: 'To https://github.com/o/r.git\n' })
        engineMock.buildPrTitle.mockReturnValue('t')
        engineMock.generatePRBody.mockReturnValue('b')
        engineMock.updatePullRequest.mockRejectedValue(new Error('update denied'))
        const openPR: DependfixOpenPR = {
            number: 60,
            htmlUrl: 'https://github.com/o/r/pull/60',
            headRef: 'dependfix/auto-fix',
            fingerprint: 'old12345',
        }

        let caught: unknown
        try {
            await deliverFixAndPr({
                owner: 'o',
                repo: 'r',
                branchName: 'dependfix/auto-fix',
                token: 't',
                workDir: '/tmp',
                result: minimalResult,
                plan: { fingerprint: 'abc12345', branchName: 'dependfix/auto-fix', action: 'update', updatePR: openPR, supersedePRs: [] },
                octokit: makeOctokit(),
            })
        } catch (err) {
            caught = err
        }
        expect(caught).toBeInstanceOf(PlatformDeliveryError)
        expect(caught).toMatchObject({ code: 'pr_creation_failed', branchPushed: true })
        expect((caught as Error).message).toBe('更新 PR 失败：update denied')
    })

    it('creates a draft PR when draft carrier is requested', async () => {
        childProcessMock.execFile
            .mockResolvedValueOnce({ stdout: '', stderr: '' })
            .mockResolvedValueOnce({ stdout: '', stderr: 'To https://github.com/o/r.git\n' })
        engineMock.fetchDefaultBranch.mockResolvedValue('main')
        engineMock.buildPrTitle.mockReturnValue('t')
        engineMock.generatePRBody.mockReturnValue('b')
        engineMock.createPullRequest.mockResolvedValue({ number: 201, htmlUrl: 'https://github.com/o/r/pull/201' })

        const result = await deliverFixAndPr({
            owner: 'o',
            repo: 'r',
            branchName: 'dependfix/auto-fix-abc12345',
            token: 't',
            workDir: '/tmp',
            result: minimalResult,
            plan: { fingerprint: 'abc12345', branchName: 'dependfix/auto-fix-abc12345', action: 'create', supersedePRs: [] },
            octokit: makeOctokit(),
            draft: true,
        })

        expect(result).toEqual({ runUrl: 'https://github.com/o/r/pull/201', prNumber: 201, skipped: false })
        expect(engineMock.createPullRequest).toHaveBeenCalledWith(expect.objectContaining({ draft: true }))
    })

    it('throws pr_creation_failed when createPullRequest 失败（分支已推）', async () => {
        childProcessMock.execFile.mockResolvedValue({ stdout: '', stderr: 'To https://github.com/o/r.git\n' })
        engineMock.fetchDefaultBranch.mockResolvedValue('main')
        engineMock.buildPrTitle.mockReturnValue('t')
        engineMock.generatePRBody.mockReturnValue('b')
        engineMock.createPullRequest.mockRejectedValue(new Error('Validation Failed: title too long'))

        let caught: unknown
        try {
            await deliverFixAndPr({
                owner: 'o',
                repo: 'r',
                branchName: 'b',
                token: 't',
                workDir: '/tmp',
                result: minimalResult,
                plan: { fingerprint: 'a', branchName: 'b', action: 'create', supersedePRs: [] },
                octokit: makeOctokit(),
            })
        } catch (err) {
            caught = err
        }
        expect(caught).toBeInstanceOf(PlatformDeliveryError)
        expect(caught).toMatchObject({ code: 'pr_creation_failed', branchPushed: true })
    })

    it('closes supersede PRs after successful create (best-effort 失败不影响主交付)', async () => {
        childProcessMock.execFile.mockResolvedValue({ stdout: '', stderr: 'To https://github.com/o/r.git\n' })
        engineMock.fetchDefaultBranch.mockResolvedValue('main')
        engineMock.buildPrTitle.mockReturnValue('t')
        engineMock.generatePRBody.mockReturnValue('b')
        engineMock.createPullRequest.mockResolvedValue({ number: 200, htmlUrl: 'https://github.com/o/r/pull/200' })
        engineMock.closeSupersededPRs.mockResolvedValue(undefined)

        const oldPR: DependfixOpenPR = { number: 50, htmlUrl: 'https://github.com/o/r/pull/50', headRef: 'dependfix/auto-fix-old67890' }
        const result = await deliverFixAndPr({
            owner: 'o',
            repo: 'r',
            branchName: 'dependfix/auto-fix',
            token: 't',
            workDir: '/tmp',
            result: minimalResult,
            plan: { fingerprint: 'a', branchName: 'dependfix/auto-fix', action: 'create', supersedePRs: [oldPR] },
            octokit: makeOctokit(),
        })

        expect(result.runUrl).toBe('https://github.com/o/r/pull/200')
        expect(engineMock.closeSupersededPRs).toHaveBeenCalledWith(
            expect.objectContaining({ allErrors: expect.any(Array), keepBranchRef: 'dependfix/auto-fix' }),
            expect.anything(),
            'o',
            'r',
            [oldPR],
        )
    })

    it('supersede 失败不阻断主交付（warn 即可，runUrl 仍为新 PR）', async () => {
        childProcessMock.execFile.mockResolvedValue({ stdout: '', stderr: 'To https://github.com/o/r.git\n' })
        engineMock.fetchDefaultBranch.mockResolvedValue('main')
        engineMock.buildPrTitle.mockReturnValue('t')
        engineMock.generatePRBody.mockReturnValue('b')
        engineMock.createPullRequest.mockResolvedValue({ number: 200, htmlUrl: 'https://github.com/o/r/pull/200' })
        engineMock.closeSupersededPRs.mockRejectedValue(new Error('close failed'))

        const warnSpy = vi.fn()
        const result = await deliverFixAndPr({
            owner: 'o',
            repo: 'r',
            branchName: 'b',
            token: 't',
            workDir: '/tmp',
            result: minimalResult,
            plan: { fingerprint: 'a', branchName: 'b', action: 'create', supersedePRs: [{ number: 50, htmlUrl: 'u', headRef: 'h' }] },
            octokit: makeOctokit(),
            logger: { debug() { /* noop */ }, info() { /* noop */ }, warn: warnSpy, error() { /* noop */ } },
        })

        expect(result.runUrl).toBe('https://github.com/o/r/pull/200') // 主交付成功
        expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('关 supersede PR 失败'))
    })
})

describe('shouldPlatformDeliver（双路径守卫）', () => {
    it('delivers when the result carries no delivery record (存量 / report-only)', () => {
        expect(shouldPlatformDeliver({})).toBe(true)
    })

    it('delivers when the engine left delivery to the platform', () => {
        expect(shouldPlatformDeliver({
            delivery: { deliveredBy: 'platform', status: 'none', branch: 'main' },
        })).toBe(true)
    })

    it('skips when the engine already pushed a branch', () => {
        expect(shouldPlatformDeliver({
            delivery: { deliveredBy: 'engine', status: 'pushed', branch: 'dependfix/auto-fix-abcd1234' },
        })).toBe(false)
    })

    it('skips when the engine already created a PR', () => {
        expect(shouldPlatformDeliver({
            delivery: {
                deliveredBy: 'engine',
                status: 'pr-created',
                branch: 'dependfix/auto-fix-abcd1234',
                prUrl: 'https://github.com/o/r/pull/9',
                prNumber: 9,
            },
        })).toBe(false)
    })
})

// ---------------------------------------------------------------------------
// classifyPushFailure（推送失败粗分类）
// ---------------------------------------------------------------------------

describe('classifyPushFailure', () => {
    it('按关键短语白名单分类四态', () => {
        expect(classifyPushFailure('! [rejected] main -> main (fetch first)')).toBe('non-fast-forward')
        expect(classifyPushFailure('error: failed to push some refs to https://github.com/o/r.git')).toBe('non-fast-forward')
        // force-with-lease 过期同样以 [rejected] 呈现
        expect(classifyPushFailure('! [rejected] main -> main (stale info)')).toBe('non-fast-forward')
        expect(classifyPushFailure('remote: Permission denied (publickey).')).toBe('auth')
        expect(classifyPushFailure('fatal: could not read Username for https://github.com: terminal prompts disabled')).toBe('auth')
        expect(classifyPushFailure('fatal: unable to access: Could not resolve host: github.com')).toBe('network')
        expect(classifyPushFailure('error: RPC failed; HTTP 502 curl 22')).toBe('network')
        expect(classifyPushFailure('The requested URL returned error: 503')).toBe('network')
        expect(classifyPushFailure('fatal: the remote end hung up unexpectedly')).toBe('network')
        expect(classifyPushFailure('fatal: something unexpected happened')).toBe('unknown')
        expect(classifyPushFailure('')).toBe('unknown')
    })

    it('非网络语境的三位数 / ssl 字样不误判为网络', () => {
        expect(classifyPushFailure('error: src refspec release-517 does not match any')).toBe('unknown')
        expect(classifyPushFailure(`couldn't find remote ref pull/503/head`)).toBe('unknown')
        expect(classifyPushFailure('ssl-config lint failed')).toBe('unknown')
    })

    it('优先级：同时含 rejected 与 403 时判非快进（先于凭据）', () => {
        expect(classifyPushFailure('! [rejected] main -> main (fetch first)\nremote: HTTP 403')).toBe('non-fast-forward')
    })
})

describe('attachBaselineRedIssueCarriers', () => {
    it('按引擎指纹补 issue 载体并替换 skip 记录', async () => {
        const result = {
            ...minimalResult,
            deliverySkips: [{
                repositories: ['o/r'],
                failingCommands: ['pnpm install --frozen-lockfile'],
                carrier: { mode: 'skip' as const },
            }],
            summary: { ...minimalResult.summary, deliverySkipIssues: 0 },
        } as RunResult
        engineMock.deliverSkipIssue.mockResolvedValue({
            repositories: ['o/r'],
            failingCommands: ['pnpm install --frozen-lockfile'],
            carrier: {
                mode: 'issue',
                issue: { number: 7, htmlUrl: 'https://github.com/o/r/issues/7', created: true, fingerprint: 'abc' },
            },
        })

        const created = await attachBaselineRedIssueCarriers({ octokit: makeOctokit(), result })

        expect(created).toBe(1)
        expect(engineMock.deliverSkipIssue).toHaveBeenCalledWith(expect.objectContaining({
            owner: 'o',
            repo: 'r',
            repositories: ['o/r'],
            failingCommands: ['pnpm install --frozen-lockfile'],
        }))
        expect(result.deliverySkips?.[0]?.carrier.mode).toBe('issue')
        expect(result.deliverySkips?.[0]?.carrier.issue?.number).toBe(7)
        expect(result.summary.deliverySkipIssues).toBe(1)
    })

    it('无 skip 记录时不请求 issue API', async () => {
        const created = await attachBaselineRedIssueCarriers({ octokit: makeOctokit(), result: minimalResult })

        expect(created).toBe(0)
        expect(engineMock.deliverSkipIssue).not.toHaveBeenCalled()
    })
})
