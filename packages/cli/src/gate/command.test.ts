import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { GateRunResult } from '@dependfix/engine'
import { parseGateArgs } from './args'
import { resolveOutputPaths, runGateCli } from './command'

function stubResult(overrides: Partial<GateRunResult> = {}): GateRunResult {
    const report = {
        reportVersion: 1 as const,
        toolVersion: '2.1.0',
        profile: 'daily' as const,
        repository: 'owner/repo',
        generatedAt: '2026-12-29T00:00:00.000Z',
        decision: 'pass' as const,
        exitCode: 0 as const,
        failOn: 'none' as const,
        codeScanningEnabled: true,
        summaryText: '[gate] owner/repo profile=daily decision=pass exit=0',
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
            source: 'none' as const,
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
    return {
        report,
        markdown: '# gate markdown\n',
        exitCode: 0,
        ...overrides,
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

describe('parseGateArgs', () => {
    it('parses valid release/non-release options and rejects unsafe config combinations', () => {
        const release = parseGateArgs(['--profile', 'release', '--repo', 'owner/repo', '--waiver-source', 'none'], { env: {} })
        expect(release).toMatchObject({ help: false, options: { profile: 'release', repository: 'owner/repo', waiverSource: 'none', failOn: 'none', codeScanningEnabled: true } })

        const daily = parseGateArgs([
            '--profile=daily',
            '--repo', 'owner/repo',
            '--fail-on', 'high',
            '--waiver-source', 'repo-v1',
            '--no-code-scanning',
            '--baseline', 'prev.json',
            '--output-dir', 'out',
        ], { env: {} })
        expect(daily).toMatchObject({
            help: false,
            options: {
                profile: 'daily',
                failOn: 'high',
                waiverSource: 'repo-v1',
                codeScanningEnabled: false,
                baselinePath: 'prev.json',
                outputDir: 'out',
            },
        })

        const legacy = parseGateArgs(['--profile', 'weekly', '--repo', 'owner/repo', '--waiver-source', 'legacy-release', '--legacy-format', 'momei-dual'], { env: {} })
        expect(legacy).toMatchObject({ options: { waiverSource: 'legacy-release', legacyFormat: 'momei-dual' } })
    })

    it.each([
        [[], 'profile is required'],
        [['--profile', 'bogus', '--repo', 'owner/repo'], 'Invalid --profile'],
        [['--profile', 'release', '--repo', 'owner/repo', '--fail-on', 'none'], 'does not accept --fail-on'],
        [['--profile', 'release', '--repo', 'owner/repo', '--waiver-source', 'repo-v1'], 'requires --release-repo-v1'],
        [['--profile', 'release', '--repo', 'owner/repo', '--no-code-scanning'], 'requires Code Scanning'],
        [['--profile', 'release', '--repo', 'owner/repo', '--baseline', 'b.json'], 'does not accept --baseline'],
        [['--profile', 'daily', '--repo', 'owner/repo', '--waiver-source', 'legacy-release'], 'requires --legacy-format'],
        [['--profile', 'daily', '--repo', 'owner/repo', '--legacy-format', 'momei-dual'], 'only valid with --waiver-source legacy-release'],
        [['--profile', 'daily', '--repo', 'owner/repo', '--waiver-source', 'legacy-release', '--legacy-format', 'freeform'], 'Invalid --legacy-format'],
        [['--profile', 'daily', '--repo', 'not-a-repo'], 'Invalid --repo'],
        [['--profile', 'daily', '--repo', 'owner/repo', '--unknown', 'x'], 'Unknown option'],
        [['--profile', 'daily', '--repo', 'owner/repo', '--fail-on'], 'requires a value'],
        [['--profile', 'daily', '--repo', 'owner/repo', 'positional'], 'Unexpected positional'],
        [['--profile', 'daily', '--profile', 'weekly', '--repo', 'owner/repo'], 'Duplicate option'],
        [['--profile', 'daily', '--repo', 'owner/repo', '--code-scanning', '--code-scanning'], 'Duplicate/conflicting option'],
        [['--profile', 'release', '--repo', 'owner/repo', '--no-code-scanning', '--code-scanning'], 'Duplicate/conflicting option'],
        [['--profile', 'daily', '--repo', 'owner/repo', '--no-code-scanning', '--code-scanning'], 'Duplicate/conflicting option'],
    ])('rejects invalid args %j', (args, expected) => {
        expect(() => parseGateArgs(args, { env: {} })).toThrow(expected)
    })

    it('requires explicit release repo-v1 flag plus complete approval/audit metadata', () => {
        const dir = mkdtempSync(join(tmpdir(), 'dependfix-gate-auth-'))
        mkdirSync(join(dir, 'docs', 'design', 'governance'), { recursive: true })
        writeFileSync(join(dir, 'docs', 'design', 'governance', 'example.md'), '# example\n')
        writeFileSync(join(dir, 'docs', 'design', 'governance', 'audit.md'), '# audit\n')
        try {
            const base = [
                '--profile', 'release', '--repo', 'owner/repo', '--waiver-source', 'repo-v1',
                '--release-repo-v1',
                '--release-authorized-by', 'maintainer',
                '--release-authorized-at', '2026-12-29',
                '--release-authorization-ref', 'docs/design/governance/example.md',
                '--release-audit-record', 'docs/design/governance/audit.md',
            ]
            const parsed = parseGateArgs(base, { env: {}, cwd: dir, now: new Date('2026-12-29T00:00:00.000Z') })
            expect(parsed).toMatchObject({
                help: false,
                options: {
                    profile: 'release',
                    waiverSource: 'repo-v1',
                    releaseRepoV1: {
                        enabled: true,
                        authorization: {
                            authorizedBy: 'maintainer',
                            authorizedAt: '2026-12-29',
                            authorizationRef: 'docs/design/governance/example.md',
                            auditRecord: 'docs/design/governance/audit.md',
                        },
                    },
                },
            })
            expect(() => parseGateArgs(base.slice(0, 8), { env: {}, cwd: dir, now: new Date('2026-12-29T00:00:00.000Z') })).toThrow()
            expect(() => parseGateArgs([
                '--profile', 'release', '--repo', 'owner/repo', '--waiver-source', 'repo-v1',
                '--release-repo-v1', '--release-authorized-by', 'maintainer', '--release-authorized-at', '2026-12-29',
            ], { env: {}, cwd: dir, now: new Date('2026-12-29T00:00:00.000Z') })).toThrow(/requires approval\/audit metadata/)
            expect(() => parseGateArgs([
                '--profile', 'daily', '--repo', 'owner/repo', '--waiver-source', 'repo-v1', '--release-repo-v1',
            ], { env: {}, cwd: dir, now: new Date('2026-12-29T00:00:00.000Z') })).toThrow(/only valid with --profile release/)
            expect(() => parseGateArgs([
                '--profile', 'daily', '--repo', 'owner/repo', '--release-authorized-by', 'x',
            ], { env: {}, cwd: dir, now: new Date('2026-12-29T00:00:00.000Z') })).toThrow(/requires --release-repo-v1/)
            expect(() => parseGateArgs([
                '--profile', 'release', '--repo', 'owner/repo', '--waiver-source', 'repo-v1',
                '--release-repo-v1',
                '--release-authorized-by', 'maintainer',
                '--release-authorized-at', '2999-01-01',
                '--release-authorization-ref', 'docs/design/governance/example.md',
                '--release-audit-record', 'docs/design/governance/audit.md',
            ], { env: {}, cwd: dir, now: new Date('2026-12-29T00:00:00.000Z') })).toThrow(/not be in the future/)
            expect(() => parseGateArgs([
                '--profile', 'release', '--repo', 'owner/repo', '--waiver-source', 'repo-v1',
                '--release-repo-v1',
                '--release-authorized-by', 'maintainer',
                '--release-authorized-at', '2026-12-29',
                '--release-authorization-ref', 'docs/TBD.md',
                '--release-audit-record', 'docs/design/governance/audit.md',
            ], { env: {}, cwd: dir, now: new Date('2026-12-29T00:00:00.000Z') })).toThrow(/Invalid release authorization metadata/)
        } finally {
            rmSync(dir, { recursive: true, force: true })
        }
    })

    it('resolves repo from GITHUB_REPOSITORY or git remote and handles help', () => {
        expect(parseGateArgs(['--profile', 'daily'], { env: { GITHUB_REPOSITORY: 'env-owner/env-repo' } })).toMatchObject({
            options: { repository: 'env-owner/env-repo' },
        })
        const dir = mkdtempSync(join(tmpdir(), 'dependfix-gate-repo-'))
        try {
            execFileSync('git', ['init', '-q'], { cwd: dir })
            execFileSync('git', ['remote', 'add', 'origin', 'git@github.com:git-owner/git-repo.git'], { cwd: dir })
            expect(parseGateArgs(['--profile', 'daily'], { env: {}, cwd: dir })).toMatchObject({
                options: { repository: 'git-owner/git-repo' },
            })
            expect(parseGateArgs(['--help'], { env: {} })).toEqual({ help: true })
        } finally {
            rmSync(dir, { recursive: true, force: true })
        }
    })
})

describe('runGateCli', () => {
    let workDir: string
    beforeEach(() => {
        workDir = mkdtempSync(join(tmpdir(), 'dependfix-gate-cli-'))
    })
    afterEach(() => {
        rmSync(workDir, { recursive: true, force: true })
    })

    it('writes JSON / Markdown / Step Summary and passes effective options to gate runner', async () => {
        const runGateImpl = vi.fn().mockResolvedValue(stubResult())
        const logs = captureDeps()
        const code = await runGateCli([
            '--profile', 'release',
            '--repo', 'owner/repo',
            '--output-dir', 'reports',
            '--step-summary', 'summary.md',
        ], {
            cwd: workDir,
            env: { GITHUB_SHA: 'abc1234' },
            runGateImpl: runGateImpl as unknown as typeof import('@dependfix/engine').runGate,
            toolVersion: '2.1.0',
            ...logs,
        })
        expect(code).toBe(0)
        expect(logs.err).toEqual([])
        expect(runGateImpl).toHaveBeenCalledWith(expect.objectContaining({
            profile: 'release',
            repository: 'owner/repo',
            workDir,
            waiverSource: 'none',
            failOn: 'none',
            codeScanningEnabled: true,
            toolVersion: '2.1.0',
            commit: 'abc1234',
        }))
        const json = JSON.parse(readFileSync(join(workDir, 'reports', 'gate-report.json'), 'utf8'))
        expect(json.reportVersion).toBe(1)
        expect(readFileSync(join(workDir, 'reports', 'gate-report.md'), 'utf8')).toBe('# gate markdown\n')
        expect(readFileSync(join(workDir, 'summary.md'), 'utf8')).toBe('# gate markdown\n\n')
    })

    it('prints markdown to stdout without outputs and passes non-release flags', async () => {
        const runGateImpl = vi.fn().mockResolvedValue(stubResult({ exitCode: 1, report: { ...stubResult().report, decision: 'block', exitCode: 1 } }))
        const logs = captureDeps()
        const code = await runGateCli([
            '--profile', 'daily',
            '--repo', 'owner/repo',
            '--fail-on', 'high',
            '--waiver-source', 'legacy-release',
            '--legacy-format', 'dependfix-release',
            '--no-code-scanning',
            '--baseline', 'prev.json',
        ], {
            cwd: workDir,
            env: {},
            runGateImpl: runGateImpl as unknown as typeof import('@dependfix/engine').runGate,
            ...logs,
        })
        expect(code).toBe(1)
        expect(runGateImpl).toHaveBeenCalledWith(expect.objectContaining({
            profile: 'daily',
            failOn: 'high',
            waiverSource: 'legacy-release',
            legacyFormat: 'dependfix-release',
            codeScanningEnabled: false,
            baselinePath: 'prev.json',
        }))
        expect(logs.out.join('\n')).toContain('# gate markdown')
    })

    it('passes explicit release repo-v1 approval/audit metadata to the runner', async () => {
        mkdirSync(join(workDir, 'docs', 'design', 'governance'), { recursive: true })
        writeFileSync(join(workDir, 'docs', 'design', 'governance', 'example.md'), '# example\n')
        writeFileSync(join(workDir, 'docs', 'design', 'governance', 'audit.md'), '# audit\n')
        const runGateImpl = vi.fn().mockResolvedValue(stubResult())
        const logs = captureDeps()
        const code = await runGateCli([
            '--profile', 'release',
            '--repo', 'owner/repo',
            '--waiver-source', 'repo-v1',
            '--release-repo-v1',
            '--release-authorized-by', 'maintainer',
            '--release-authorized-at', '2026-12-29',
            '--release-authorization-ref', 'docs/design/governance/example.md',
            '--release-audit-record', 'docs/design/governance/audit.md',
        ], {
            cwd: workDir,
            env: {},
            runGateImpl: runGateImpl as unknown as typeof import('@dependfix/engine').runGate,
            ...logs,
        })
        expect(code).toBe(0)
        expect(runGateImpl).toHaveBeenCalledWith(expect.objectContaining({
            profile: 'release',
            waiverSource: 'repo-v1',
            releaseRepoV1: {
                enabled: true,
                authorization: {
                    authorizedBy: 'maintainer',
                    authorizedAt: '2026-12-29',
                    authorizationRef: 'docs/design/governance/example.md',
                    auditRecord: 'docs/design/governance/audit.md',
                },
            },
        }))
    })

    it('returns 2 for usage/output errors and 1 for runner exceptions', async () => {
        const logs = captureDeps()
        expect(await runGateCli([], { cwd: workDir, env: {}, ...logs, stdout: logs.stdout, stderr: logs.stderr })).toBe(2)
        expect(logs.err.join('\n')).toContain('profile is required')

        const writeFailure = captureDeps()
        const code = await runGateCli(['--profile', 'daily', '--repo', 'owner/repo', '--json-out', 'x.json'], {
            cwd: workDir,
            env: {},
            runGateImpl: vi.fn().mockResolvedValue(stubResult()) as unknown as typeof import('@dependfix/engine').runGate,
            writeFile: () => {
                throw new Error('disk full')
            },
            ...writeFailure,
        })
        expect(code).toBe(2)
        expect(writeFailure.err.join('\n')).toContain('failed to write report')

        const runnerError = captureDeps()
        const failed = await runGateCli(['--profile', 'daily', '--repo', 'owner/repo'], {
            cwd: workDir,
            env: {},
            runGateImpl: vi.fn().mockRejectedValue(new Error('boom')) as unknown as typeof import('@dependfix/engine').runGate,
            ...runnerError,
        })
        expect(failed).toBe(1)
        expect(runnerError.err.join('\n')).toContain('boom')
    })

    it('renders help and resolves output paths consistently', async () => {
        const logs = captureDeps()
        expect(await runGateCli(['--help'], { cwd: workDir, env: {}, ...logs })).toBe(0)
        expect(logs.out.join('\n')).toContain('dependfix gate --profile')
        const parsed = parseGateArgs(['--profile', 'daily', '--repo', 'owner/repo'], { env: {} })
        expect(parsed.help).toBe(false)
        if (!parsed.help) {
            expect(resolveOutputPaths(parsed.options, '/tmp/x')).toEqual({})
        }
        const paths = resolveOutputPaths({
            profile: 'daily',
            repository: 'owner/repo',
            failOn: 'none',
            waiverSource: 'none',
            codeScanningEnabled: true,
            outputDir: 'out',
            jsonOut: 'custom.json',
            stepSummary: 'summary.md',
        }, '/tmp/x')
        expect(paths).toEqual({
            json: '/tmp/x/custom.json',
            md: '/tmp/x/out/gate-report.md',
            stepSummary: '/tmp/x/summary.md',
        })
    })

    it('supports env token priority without exposing token in outputs', async () => {
        writeFileSync(join(workDir, 'prev.json'), '{}')
        const runGateImpl = vi.fn().mockResolvedValue(stubResult())
        const logs = captureDeps()
        await runGateCli(['--profile', 'weekly', '--repo', 'owner/repo', '--json-out', 'gate.json'], {
            cwd: workDir,
            env: { DEPENDFIX_ALERTS_TOKEN: 'secret-alerts-token', GH_TOKEN: 'secret-gh-token' },
            runGateImpl: runGateImpl as unknown as typeof import('@dependfix/engine').runGate,
            ...logs,
        })
        expect(logs.out.join('\n')).not.toContain('secret-alerts-token')
        expect(readFileSync(join(workDir, 'gate.json'), 'utf8')).not.toContain('secret-alerts-token')
    })
})
