import { execSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
    addSkipped,
    alertOutcomeKey,
    createEmptyRunSummary,
    type FixAction,
    type NormalizedSecurityAlert,
} from '@dependfix/core'
import { recordSkippedAlerts } from './alert-outcomes'
import type { RepoFixCtx, RepoFixProgress } from './repo-fix'
import { recordVerificationCheckpoint } from './verification-checkpoint'
import { finalizeRepoFix } from './repo-fix-finalize'
import { buildRunResult, computeSummary } from './result-assembly'

const verifyProjectMock = vi.hoisted(() => vi.fn())
const tryLockfileRepairMock = vi.hoisted(() => vi.fn())

vi.mock('./verify-project', async (importOriginal) => {
    const actual = await importOriginal<typeof import('./verify-project')>()
    return { ...actual, verifyProject: verifyProjectMock }
})

vi.mock('./helpers', async (importOriginal) => {
    const actual = await importOriginal<typeof import('./helpers')>()
    return { ...actual, tryLockfileRepair: tryLockfileRepairMock }
})

const action = (target: string, success = true): FixAction => ({
    type: 'dependency-upgrade',
    repository: 'foo/bar',
    target,
    success,
})

const verification = (success: boolean): FixAction => ({
    type: 'verification',
    repository: 'foo/bar',
    target: 'pnpm typecheck',
    success,
})

const makeAlert = (upstreamId: string, packageName: string): NormalizedSecurityAlert => ({
    id: Number(upstreamId.split(':')[1] ?? 1),
    source: 'dependabot',
    repository: 'foo/bar',
    defaultBranch: 'main',
    severity: 'high',
    packageEcosystem: 'npm',
    packageName,
    manifestPath: 'package.json',
    ruleId: 'GHSA-test',
    summary: 'test advisory',
    htmlUrl: 'https://github.com/foo/bar/security/dependabot/1',
    fixable: true,
    fixStrategy: 'upgrade',
    recommendedVersion: '1.2.3',
    upstreamId,
})

const makeProgress = (): RepoFixProgress => ({
    alertsCount: 1,
    fixable: 1,
    fixed: 1,
    failed: 0,
    lockfileRepaired: false,
    verificationPassed: undefined,
    verificationBlocking: undefined,
    defaultBranch: 'main',
})

const makeCtx = (workDir: string): RepoFixCtx => ({
    config: { dryRun: false, rollbackGranularity: 'unit' } as never,
    workDir,
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } as never,
    runId: 'run-1',
    allAlerts: [],
    allActions: [action('first')],
    allErrors: [],
    alertsDisabled: [],
    repoResults: [],
    summary: { ...createEmptyRunSummary(), alertsFixed: 1 },
    startedAt: new Date().toISOString(),
    finishedAt: '',
    aiUsageRef: { aggregate: undefined },
    verificationCheckpoints: [],
    verificationBaseline: {},
})

describe('finalizeRepoFix selective unit rollback', () => {
    let workDir: string
    let ctx: RepoFixCtx
    let progress: RepoFixProgress

    beforeEach(() => {
        workDir = mkdtempSync(join(tmpdir(), 'dependfix-finalize-rollback-'))
        execSync('git init -q', { cwd: workDir })
        execSync('git config user.name test', { cwd: workDir })
        execSync('git config user.email test@test', { cwd: workDir })
        writeFileSync(join(workDir, 'package.json'), 'v1\n')
        execSync('git add . && git commit -qm init', { cwd: workDir })
        ctx = makeCtx(workDir)
        progress = makeProgress()
        tryLockfileRepairMock.mockResolvedValue({
            type: 'lockfile-repair', repository: 'foo/bar', target: 'pnpm-lock.yaml',
            success: true, noOp: false, durationMs: 1,
        })
    })

    afterEach(() => {
        verifyProjectMock.mockReset()
        tryLockfileRepairMock.mockReset()
        rmSync(workDir, { recursive: true, force: true })
    })

    it('skips selective rollback when the worktree was dirty before the run', async () => {
        writeFileSync(join(workDir, 'package.json'), 'v2\n')
        expect(await recordVerificationCheckpoint(ctx, 'foo/bar', progress, 'unit-first')).toBeDefined()
        ctx.allActions.push(action('second'))
        ctx.summary.alertsFixed = 2
        progress.fixed = 2
        writeFileSync(join(workDir, 'package.json'), 'v3\n')
        ctx.preExistingDirty = true
        verifyProjectMock.mockResolvedValueOnce([verification(false)])

        await finalizeRepoFix(ctx, 'foo/bar', progress)

        expect(readFileSync(join(workDir, 'package.json'), 'utf-8')).toBe('v3\n')
        expect(progress.verificationBlocking).toBe(true)
        expect(verifyProjectMock).toHaveBeenCalledTimes(1)
    })

    it('预算跳过终验 → 留 undefined + verificationSkipped（不得记为验证通过）', async () => {
        ctx.deadlineAt = Date.now() - 1
        verifyProjectMock.mockImplementationOnce(async (
            _ctx: unknown,
            _repo: unknown,
            options?: { onSkip?: (reason: 'budget') => void },
        ) => {
            options?.onSkip?.('budget')
            return []
        })

        await finalizeRepoFix(ctx, 'foo/bar', progress)

        expect(progress.verificationPassed).toBeUndefined()
        expect(progress.verificationBlocking).toBe(true)
        expect(progress.verificationSkipped).toBe('budget')
    })

    it('reverts the latest unit and preserves the earlier verified unit when retry turns green', async () => {
        const earlierAlert = makeAlert('dependabot:1', 'earlier')
        const laterAlert = makeAlert('dependabot:2', 'later')
        ctx.allAlerts = [earlierAlert]
        ctx.alertOutcomes = new Map()
        recordSkippedAlerts(ctx, [earlierAlert], 'cross-major')
        addSkipped(ctx.summary, 'cross-major', 1)
        writeFileSync(join(workDir, 'package.json'), 'v2\n')
        expect(await recordVerificationCheckpoint(ctx, 'foo/bar', progress, 'unit-first')).toBeDefined()

        // 第二个单元：动作 / 计数 / 文件 / alertOutcomes / summary 都前进；终验失败
        ctx.allActions.push(action('second'))
        ctx.summary.alertsFixed = 2
        recordSkippedAlerts(ctx, [laterAlert], 'transitive-only')
        addSkipped(ctx.summary, 'transitive-only', 1)
        progress.fixed = 2
        writeFileSync(join(workDir, 'package.json'), 'v3\n')
        verifyProjectMock
            .mockResolvedValueOnce([verification(false)])
            .mockResolvedValueOnce([verification(true)])

        await finalizeRepoFix(ctx, 'foo/bar', progress)

        expect(readFileSync(join(workDir, 'package.json'), 'utf-8')).toBe('v2\n')
        expect(progress.verificationBlocking).toBe(false)
        expect(progress.verificationPassed).toBe(true)
        expect(progress.fixed).toBe(1)
        expect([...ctx.alertOutcomes!.keys()]).toEqual([alertOutcomeKey(earlierAlert)])
        expect(ctx.alertOutcomes!.get(alertOutcomeKey(earlierAlert))).toMatchObject({
            repository: 'foo/bar',
            source: 'dependabot',
            upstreamId: 'dependabot:1',
            manifestPath: 'package.json',
            status: 'skipped',
            reason: 'cross-major',
        })
        expect(ctx.summary.alertsFixed).toBe(1)
        expect(ctx.summary.alertsSkipped).toBe(1)
        expect(ctx.summary.alertsSkippedByReason).toEqual({ 'cross-major': 1 })
        expect(Object.values(ctx.summary.alertsSkippedByReason!).reduce((sum, count) => sum + (count ?? 0), 0)).toBe(1)
        expect(ctx.allActions.map((item) => item.target)).toEqual([
            'first',
            'pnpm-lock.yaml',
            'pnpm typecheck',
        ])
        computeSummary(ctx)
        expect(ctx.summary.alertsFixed).toBe(1)
        expect(ctx.summary.alertsUnfixed).toBe(1)
        const result = buildRunResult(ctx)
        expect(result.alertOutcomes?.filter((item) => item.status === 'skipped')).toHaveLength(1)
        expect(result.alertOutcomes?.filter((item) => item.status === 'skipped')).toHaveLength(result.summary.alertsSkipped)
    })
})
