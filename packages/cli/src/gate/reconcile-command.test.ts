import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { GateReconcileReport, GateReconcileRunResult, GateReportV1 } from '@dependfix/engine'
import { parseGateReconcileArgs } from './reconcile-args'
import { resolveReconcileOutputPaths, runGateReconcileCli } from './reconcile-command'

function stubReport(): GateReportV1 {
    return {
        reportVersion: 1,
        toolVersion: '2.1.0',
        profile: 'daily',
        repository: 'owner/repo',
        generatedAt: '2026-12-29T00:00:00.000Z',
        decision: 'pass',
        exitCode: 0,
        failOn: 'none',
        codeScanningEnabled: true,
        summaryText: '[gate] summary',
        sources: [],
        counts: {
            openAlertsRaw: 0,
            dismissedAlertsRaw: 0,
            inScopeAlerts: 0,
            alertsFound: 0,
            alertsWaived: 0,
            effectiveUnfixed: 0,
            alertsBlocking: 0,
            expiredWaiverEntries: 0,
            reExposedAlerts: 0,
            invalidWaiverFiles: 0,
            invalidWaiverEntries: 0,
            duplicateWaiverMatches: 0,
            unusedWaiverEntries: 0,
            reviewDueEntries: 0,
        },
        alertsBySeverity: { critical: 0, high: 0, medium: 0, low: 0, unknown: 0 },
        alerts: { blocking: [], waived: [], reviewDue: [], observed: [], nonBlocking: [], truncated: false },
        waiver: {
            source: 'none',
            path: 'none',
            paths: [],
            present: false,
            validEntries: 0,
            invalidEntries: 0,
            files: [],
            errors: [],
            warnings: [],
        },
        errors: [],
        warnings: [],
    }
}

function stubResult(equivalent: boolean): GateReconcileRunResult {
    const report = stubReport()
    const reconcile: GateReconcileReport = {
        reconcileVersion: 1,
        repository: 'owner/repo',
        generatedAt: '2026-12-29T00:00:00.000Z',
        profile: 'daily',
        legacy: {
            decision: 'pass',
            exitCode: 0,
            waiverSource: 'legacy-release',
            legacyFormat: 'momei-dual',
            path: 'legacy',
            errors: [],
            warnings: [],
            counts: report.counts,
        },
        repoV1: {
            decision: 'pass',
            exitCode: 0,
            waiverSource: 'repo-v1',
            path: '.github/dependfix-waivers.json',
            errors: [],
            warnings: [],
            counts: report.counts,
        },
        summary: {
            alertsCompared: 0,
            equivalentAlerts: 0,
            decisionDifferences: equivalent ? 0 : 1,
            metadataDifferences: 0,
            missingInRepoV1: 0,
            falsePassInRepoV1: equivalent ? 0 : 1,
            stricterInRepoV1: 0,
            looserInRepoV1: 0,
            equivalentObserved: 0,
            missingAlertInRepoV1: 0,
            extraAlertInRepoV1: 0,
            truncated: false,
            equivalentDecision: equivalent,
        },
        metrics: [],
        alerts: [],
        diagnostics: [],
    }
    return {
        legacy: { report, markdown: '# legacy\n', exitCode: 0 },
        repoV1: { report, markdown: '# repo\n', exitCode: 0 },
        reconcile,
        markdown: '# reconcile markdown\n',
    }
}

function captureDeps() {
    const out: string[] = []
    const err: string[] = []
    return {
        out,
        err,
        stdout: (line: string) => out.push(line),
        stderr: (line: string) => err.push(line),
    }
}

describe('parseGateReconcileArgs', () => {
    let dir: string
    beforeEach(() => {
        dir = mkdtempSync(join(tmpdir(), 'dependfix-gate-reconcile-args-'))
        mkdirSync(join(dir, 'docs', 'design', 'governance'), { recursive: true })
        writeFileSync(join(dir, 'docs', 'design', 'governance', 'example.md'), '# example\n')
        writeFileSync(join(dir, 'docs', 'design', 'governance', 'audit.md'), '# audit\n')
    })
    afterEach(() => {
        rmSync(dir, { recursive: true, force: true })
    })

    it('parses daily and controlled release reconcile options', () => {
        const daily = parseGateReconcileArgs([
            '--profile', 'daily', '--repo', 'owner/repo', '--legacy-format', 'momei-dual',
            '--fail-on', 'high', '--output-dir', 'out',
        ], { env: {}, cwd: dir, now: new Date('2026-12-29T00:00:00.000Z') })
        expect(daily).toMatchObject({
            help: false,
            options: { profile: 'daily', legacyFormat: 'momei-dual', failOn: 'high', outputDir: 'out' },
        })

        const release = parseGateReconcileArgs([
            '--profile', 'release', '--repo', 'owner/repo', '--legacy-format', 'dependfix-release',
            '--release-repo-v1',
            '--release-authorized-by', 'maintainer',
            '--release-authorized-at', '2026-12-29',
            '--release-authorization-ref', 'docs/design/governance/example.md',
            '--release-audit-record', 'docs/design/governance/audit.md',
        ], { env: {}, cwd: dir, now: new Date('2026-12-29T00:00:00.000Z') })
        expect(release).toMatchObject({
            help: false,
            options: {
                profile: 'release',
                releaseRepoV1: { enabled: true, authorization: { authorizedBy: 'maintainer' } },
            },
        })
        expect(parseGateReconcileArgs(['--help'], { env: {} })).toEqual({ help: true })
    })

    it.each([
        [[], 'profile is required'],
        [['--profile', 'daily', '--repo', 'owner/repo'], 'legacy-format is required'],
        [['--profile', 'daily', '--repo', 'owner/repo', '--legacy-format', 'freeform'], 'Invalid --legacy-format'],
        [['--profile', 'release', '--repo', 'owner/repo', '--legacy-format', 'dependfix-release'], 'requires --release-repo-v1'],
        [['--profile', 'daily', '--repo', 'owner/repo', '--legacy-format', 'none', '--release-repo-v1'], 'only valid with --profile release'],
        [['--profile', 'release', '--repo', 'owner/repo', '--legacy-format', 'none', '--release-repo-v1', '--release-authorized-by', 'x'], 'requires approval/audit metadata'],
        [['--profile', 'release', '--repo', 'owner/repo', '--legacy-format', 'none', '--fail-on', 'high'], 'does not accept --fail-on'],
        [['--profile', 'release', '--repo', 'owner/repo', '--legacy-format', 'none', '--release-repo-v1', '--release-authorized-by', 'x', '--release-authorized-at', '2026-12-29', '--release-authorization-ref', 'docs/design/governance/example.md', '--release-audit-record', 'docs/design/governance/audit.md', '--no-code-scanning'], 'requires Code Scanning'],
    ])('rejects invalid args %j', (args, expected) => {
        expect(() => parseGateReconcileArgs(args, { env: {}, cwd: dir, now: new Date('2026-12-29T00:00:00.000Z') })).toThrow(expected)
    })
})

describe('runGateReconcileCli', () => {
    let workDir: string
    beforeEach(() => {
        workDir = mkdtempSync(join(tmpdir(), 'dependfix-gate-reconcile-cli-'))
    })
    afterEach(() => {
        rmSync(workDir, { recursive: true, force: true })
    })

    it('writes reconcile JSON/Markdown/summary and returns 0 when equivalent', async () => {
        const impl = vi.fn().mockResolvedValue(stubResult(true))
        const logs = captureDeps()
        const code = await runGateReconcileCli([
            '--profile', 'daily', '--repo', 'owner/repo', '--legacy-format', 'momei-dual',
            '--output-dir', 'reports', '--step-summary', 'summary.md',
        ], {
            cwd: workDir,
            env: { GITHUB_SHA: 'abc1234' },
            runGateReconcileImpl: impl as unknown as typeof import('@dependfix/engine').runGateReconcile,
            toolVersion: '2.1.0',
            now: new Date('2026-12-29T00:00:00.000Z'),
            ...logs,
        })
        expect(code).toBe(0)
        expect(logs.err).toEqual([])
        expect(impl).toHaveBeenCalledWith(expect.objectContaining({
            profile: 'daily',
            repository: 'owner/repo',
            workDir,
            legacyFormat: 'momei-dual',
            toolVersion: '2.1.0',
            commit: 'abc1234',
        }))
        expect(JSON.parse(readFileSync(join(workDir, 'reports', 'gate-reconcile.json'), 'utf8')).reconcileVersion).toBe(1)
        expect(readFileSync(join(workDir, 'reports', 'gate-reconcile.md'), 'utf8')).toBe('# reconcile markdown\n')
        expect(readFileSync(join(workDir, 'summary.md'), 'utf8')).toBe('# reconcile markdown\n\n')
    })

    it('returns 1 for decision differences, runner errors and 2 for usage or write errors', async () => {
        const differing = vi.fn().mockResolvedValue(stubResult(false))
        const logs = captureDeps()
        expect(await runGateReconcileCli([
            '--profile', 'daily', '--repo', 'owner/repo', '--legacy-format', 'none',
        ], { cwd: workDir, env: {}, runGateReconcileImpl: differing as unknown as typeof import('@dependfix/engine').runGateReconcile, ...logs })).toBe(1)
        expect(logs.out.join('\n')).toContain('# reconcile markdown')

        const failing = vi.fn().mockRejectedValue(new Error('boom'))
        expect(await runGateReconcileCli([
            '--profile', 'daily', '--repo', 'owner/repo', '--legacy-format', 'none',
        ], { cwd: workDir, env: {}, runGateReconcileImpl: failing as unknown as typeof import('@dependfix/engine').runGateReconcile, ...logs })).toBe(1)
        expect(logs.err.join('\n')).toContain('boom')

        const usageLogs = captureDeps()
        expect(await runGateReconcileCli([], { cwd: workDir, env: {}, ...usageLogs })).toBe(2)
        expect(usageLogs.err.join('\n')).toContain('profile is required')

        const helpLogs = captureDeps()
        expect(await runGateReconcileCli(['--help'], { cwd: workDir, env: {}, ...helpLogs })).toBe(0)
        expect(helpLogs.out.join('\n')).toContain('gate-reconcile')
    })

    it('resolves output paths', () => {
        const options = parseGateReconcileArgs([
            '--profile', 'daily', '--repo', 'owner/repo', '--legacy-format', 'none', '--json-out', 'x.json',
        ], { env: {}, now: new Date('2026-12-29T00:00:00.000Z') })
        expect(options.help).toBe(false)
        if (!options.help) {
            expect(resolveReconcileOutputPaths(options.options, '/work')).toEqual({ json: '/work/x.json' })
        }
    })
})
