import { describe, expect, it } from 'vitest'
import type { RunResult } from '@dependfix/core'
import {
    buildExecutionTimeoutSummary,
    buildRunSummarySnapshot,
    extractLastRunningVerificationCommand,
} from './run-summary-snapshot'

const summary = {
    repositoriesScanned: 1,
    alertsFound: 2,
    alertsFixable: 1,
    alertsFixed: 0,
    alertsFailed: 0,
} as RunResult['summary']

describe('buildRunSummarySnapshot', () => {
    it('returns the engine summary untouched when there is no violation', () => {
        expect(buildRunSummarySnapshot({ summary, networkViolations: [] })).toBe(summary)
    })

    it('adds the violation count and redacted targets (query strings stripped)', () => {
        const snapshot = buildRunSummarySnapshot({
            summary,
            networkViolations: [
                { time: 't', source: 'proxy', method: 'CONNECT', target: 'https://evil.example.com/x?token=secret', violation: true },
                { time: 't', source: 'command-output', method: 'GET', target: 'https://cdn.example.com/a/b', violation: true },
            ],
        })

        expect(snapshot.networkViolations).toBe(2)
        expect(snapshot.networkViolationTargets).toEqual([
            { source: 'proxy', method: 'CONNECT', target: 'evil.example.com' },
            { source: 'command-output', method: 'GET', target: 'cdn.example.com' },
        ])
        expect(JSON.stringify(snapshot)).not.toContain('token=secret')
    })

    it('caps the stored target list', () => {
        const violations = Array.from({ length: 30 }, (_, index) => ({
            time: 't',
            source: 'proxy' as const,
            method: 'CONNECT',
            target: `host-${index}.example.com:443`,
            violation: true,
        }))
        const snapshot = buildRunSummarySnapshot({ summary, networkViolations: violations })
        expect(snapshot.networkViolationTargets).toHaveLength(20)
        expect(snapshot.networkViolations).toBe(30)
    })

    it('adds the self-contained delivery record (branch + commit)', () => {
        const snapshot = buildRunSummarySnapshot({
            summary,
            networkViolations: [],
            delivery: {
                deliveredBy: 'engine',
                status: 'pushed',
                branch: 'dependfix/auto-fix-abcd1234',
                commitSha: 'deadbeefcafe',
            },
        })
        expect(snapshot.delivery).toEqual({
            status: 'pushed',
            deliveredBy: 'engine',
            branch: 'dependfix/auto-fix-abcd1234',
            commitSha: 'deadbeefcafe',
        })
    })

    it('omits the delivery key when the result carries none', () => {
        expect(buildRunSummarySnapshot({ summary, networkViolations: [] })).toBe(summary)
    })

    it('adds jump links for baseline-red carriers only', () => {
        const snapshot = buildRunSummarySnapshot({
            summary,
            networkViolations: [],
            deliverySkips: [
                {
                    repositories: ['o/r'],
                    failingCommands: ['pnpm install --frozen-lockfile'],
                    carrier: {
                        mode: 'issue',
                        issue: { number: 7, htmlUrl: 'https://github.com/o/r/issues/7', created: true, fingerprint: 'abc' },
                    },
                },
                {
                    repositories: ['o/r'],
                    failingCommands: ['pnpm install --frozen-lockfile'],
                    carrier: {
                        mode: 'draft',
                        draftPr: { number: 8, htmlUrl: 'https://github.com/o/r/pull/8' },
                    },
                },
                {
                    repositories: ['o/r'],
                    failingCommands: ['pnpm install --frozen-lockfile'],
                    carrier: { mode: 'skip' },
                },
            ],
        })

        expect(snapshot.deliverySkipCarriers).toEqual([
            { kind: 'issue', number: 7, url: 'https://github.com/o/r/issues/7', repositories: ['o/r'] },
            { kind: 'draft-pr', number: 8, url: 'https://github.com/o/r/pull/8', repositories: ['o/r'] },
        ])
    })

    it('persists waiverReport additive snapshot when present', () => {
        const waiverReport = {
            mode: 'report' as const,
            files: [{
                repository: 'o/r', path: '.github/dependfix-waivers.json', status: 'valid' as const,
                validEntries: 1, invalidEntries: 0, expiredEntries: 0, reviewDueEntries: 0,
            }],
            matches: [],
        }
        const snapshot = buildRunSummarySnapshot({ summary, networkViolations: [], waiverReport })
        expect(snapshot.waiverReport).toEqual(waiverReport)
        expect(JSON.stringify(snapshot)).toContain('dependfix-waivers.json')
    })

    it('adds alert status probes with probe metadata and no raw message', () => {
        const snapshot = buildRunSummarySnapshot({
            summary,
            networkViolations: [],
            alertsDisabled: [
                {
                    repository: 'foo/bar',
                    source: 'dependabot',
                    message: 'Dependabot alerts are disabled for this repository.',
                    status: 'permission-denied',
                    probedAt: '2026-12-26T00:00:00.000Z',
                    probeSource: 'probe-error',
                },
                { repository: 'foo/baz', source: 'dependabot', message: 'legacy' },
            ],
        })
        expect(snapshot.alertsStatus).toEqual([
            {
                repository: 'foo/bar',
                source: 'dependabot',
                status: 'permission-denied',
                probedAt: '2026-12-26T00:00:00.000Z',
                probeSource: 'probe-error',
            },
            {
                repository: 'foo/baz',
                source: 'dependabot',
                status: 'historical',
                probedAt: null,
                probeSource: null,
            },
        ])
        expect(JSON.stringify(snapshot)).not.toContain('Dependabot alerts are disabled')
    })

    it('keeps pr-created delivery minimal (no prUrl in the snapshot)', () => {
        const snapshot = buildRunSummarySnapshot({
            summary,
            networkViolations: [],
            delivery: {
                deliveredBy: 'engine',
                status: 'pr-created',
                branch: 'dependfix/auto-fix-abcd1234',
                commitSha: 'deadbeefcafe',
                prUrl: 'https://github.com/o/r/pull/7',
                prNumber: 7,
            },
        })
        expect(snapshot.delivery).toEqual({
            status: 'pr-created',
            deliveredBy: 'engine',
            branch: 'dependfix/auto-fix-abcd1234',
            commitSha: 'deadbeefcafe',
        })
        expect(JSON.stringify(snapshot)).not.toContain('pull/7')
    })

    it('ignores malformed verificationTimeout records instead of throwing', () => {
        const snapshot = buildRunSummarySnapshot({
            summary: { ...summary, verificationTimeouts: 1 },
            networkViolations: [],
            verificationTimeouts: [
                { repository: 'o/r', command: null, durationMs: 1 },
                null,
                { repository: 'o/r', command: 'pnpm test', durationMs: 'bad' },
            ] as never,
        })
        expect(snapshot.verificationTimeoutRecords).toEqual([{
            repository: 'o/r',
            command: 'pnpm test',
            durationMs: 0,
        }])
    })

    it('caps the timed-out command text in executionTimeout at 500 chars', () => {
        const longCommand = `pnpm test ${'x'.repeat(600)}`
        const snapshot = buildExecutionTimeoutSummary({
            executionTimeoutMs: 1_800_000,
            startedAt: '2026-12-26T00:00:00.000Z',
            finishedAt: '2026-12-26T00:30:00.000Z',
            logsJson: JSON.stringify([{
                timestamp: '2026-12-26T00:00:00.000Z',
                level: 'info',
                message: `[verify] o/r: running "${longCommand}" (timeout 600000ms, phase=verify)`,
            }]),
        })
        expect(snapshot.executionTimeout.command).toHaveLength(500)
        expect(snapshot.executionTimeout.command?.endsWith('…')).toBe(true)
    })

    it('copies verification timeout records with derived budget gap', () => {
        const snapshot = buildRunSummarySnapshot({
            summary: { ...summary, verificationTimeouts: 1 },
            networkViolations: [],
            verificationTimeouts: [{
                repository: 'CaoMeiYouRen/rss-impact-server',
                command: 'pnpm test',
                durationMs: 699_819,
                timeoutMs: 600_000,
            }],
        })
        expect(snapshot.verificationTimeouts).toBe(1)
        expect(snapshot.verificationTimeoutRecords).toEqual([{
            repository: 'CaoMeiYouRen/rss-impact-server',
            command: 'pnpm test',
            durationMs: 699_819,
            timeoutMs: 600_000,
            gapMs: 99_819,
        }])
    })
})

describe('extractLastRunningVerificationCommand', () => {
    const logs = (messages: string[]) => JSON.stringify(messages.map((message, index) => ({
        timestamp: `2026-12-26T00:00:0${index}.000Z`,
        level: 'info',
        message,
    })))

    it('returns the last unfinished running command with its applied timeout', () => {
        const logsJson = logs([
            '[verify] CaoMeiYouRen/rss-impact-server: running "pnpm test" (timeout 600000ms, phase=baseline)',
            '[verify] CaoMeiYouRen/rss-impact-server: finished "pnpm test" (exit 1, timed out, phase=baseline)',
            '[verify] CaoMeiYouRen/rss-impact-server: running "pnpm test" (timeout 600000ms, phase=verify)',
        ])
        expect(extractLastRunningVerificationCommand(logsJson)).toEqual({
            command: 'pnpm test',
            timeoutMs: 600_000,
            phase: 'verify',
        })
    })

    it('unwraps sandbox JSON log lines (buildLogsJson keeps raw stdout lines as message)', () => {
        const logsJson = JSON.stringify([{
            timestamp: '2026-12-26T00:00:00.000Z',
            level: 'info',
            message: JSON.stringify({
                ts: '2026-12-26T00:00:00.000Z',
                level: 'info',
                logger: 'dependfix',
                message: '[verify] CaoMeiYouRen/dependfix: running "pnpm lint" (timeout 900000ms, phase=verify)',
            }),
        }])
        expect(extractLastRunningVerificationCommand(logsJson)).toEqual({
            command: 'pnpm lint',
            timeoutMs: 900_000,
            phase: 'verify',
        })
    })

    it('returns null when the last verification command already finished (no stale attribution)', () => {
        const logsJson = logs([
            '[verify] foo/bar: running "pnpm lint" (timeout 600000ms, phase=verify)',
            '[verify] foo/bar: finished "pnpm lint" (exit 0, phase=verify)',
        ])
        expect(extractLastRunningVerificationCommand(logsJson)).toBeNull()
    })

    it('returns null for missing / malformed logs', () => {
        expect(extractLastRunningVerificationCommand(null)).toBeNull()
        expect(extractLastRunningVerificationCommand('not-json')).toBeNull()
        expect(extractLastRunningVerificationCommand('[{"message":"hello"}]')).toBeNull()
    })
})

describe('buildExecutionTimeoutSummary — 合成样本回放', () => {
    const running = (repo: string, command: string, timeoutMs: number, phase: string) =>
        `[verify] ${repo}: running "${command}" (timeout ${timeoutMs}ms, phase=${phase})`
    const logs = (messages: string[]) => JSON.stringify(messages.map((message, index) => ({
        timestamp: `2026-12-26T00:00:0${index}.000Z`,
        level: 'info',
        message,
    })))

    it('rss-impact-server 12-19 / 12-20：execution_timeout 合成摘要含超时命令、30 分钟上限与缺口', () => {
        const startedAt = '2026-12-19T00:00:00.000Z'
        const finishedAt = '2026-12-19T00:30:00.600Z'
        for (const sample of [
            { repo: 'CaoMeiYouRen/rss-impact-server', runId: '68a4146a01001ce6', logsJson: logs([running('CaoMeiYouRen/rss-impact-server', 'pnpm test', 600_000, 'verify')]) },
            { repo: 'CaoMeiYouRen/rss-impact-server', runId: '68a55e010640104b', logsJson: logs([running('CaoMeiYouRen/rss-impact-server', 'pnpm test', 600_000, 'verify')]) },
        ]) {
            const snapshot = buildExecutionTimeoutSummary({
                executionTimeoutMs: 1_800_000,
                startedAt,
                finishedAt,
                logsJson: sample.logsJson,
            })
            expect(snapshot.executionTimeout).toEqual({
                code: 'execution_timeout',
                limitMs: 1_800_000,
                durationMs: 1_800_600,
                gapMs: 600,
                command: 'pnpm test',
                commandTimeoutMs: 600_000,
                phase: 'verify',
            })
            // 不静默空 summary：至少带执行超时披露
            expect(JSON.stringify(snapshot)).toContain('executionTimeout')
        }
    })

    it('rss-impact-server 12-22：已完成 run 的记录回放展示 699819ms 超时、上限与缺口', () => {
        const snapshot = buildRunSummarySnapshot({
            summary: {
                ...summary,
                alertsFound: 0,
                alertsFixed: 0,
                verificationsPassed: 4,
                verificationsFailed: 1,
                verificationTimeouts: 1,
            },
            networkViolations: [],
            verificationTimeouts: [{
                repository: 'CaoMeiYouRen/rss-impact-server',
                command: 'pnpm test',
                durationMs: 699_819,
                timeoutMs: 600_000,
            }],
        })
        expect(snapshot.verificationTimeouts).toBe(1)
        expect(snapshot.verificationTimeoutRecords).toEqual([{
            repository: 'CaoMeiYouRen/rss-impact-server',
            command: 'pnpm test',
            durationMs: 699_819,
            timeoutMs: 600_000,
            gapMs: 99_819,
        }])
    })

    it('dependfix self-scan 12-26：已完成 run 的记录回放展示 831091ms 超时、上限与缺口', () => {
        const snapshot = buildRunSummarySnapshot({
            summary: {
                ...summary,
                alertsFound: 0,
                alertsFixed: 0,
                verificationsPassed: 1,
                verificationsFailed: 1,
                verificationTimeouts: 1,
            },
            networkViolations: [],
            verificationTimeouts: [{
                repository: 'CaoMeiYouRen/dependfix',
                command: 'pnpm lint',
                durationMs: 831_091,
                timeoutMs: 600_000,
            }],
        })
        expect(snapshot.verificationTimeouts).toBe(1)
        expect(snapshot.verificationTimeoutRecords).toEqual([{
            repository: 'CaoMeiYouRen/dependfix',
            command: 'pnpm lint',
            durationMs: 831_091,
            timeoutMs: 600_000,
            gapMs: 231_091,
        }])
    })

    it('falls back to the 30-minute default limit and keeps unknown fields as null', () => {
        const snapshot = buildExecutionTimeoutSummary({
            executionTimeoutMs: null,
            startedAt: null,
            finishedAt: null,
            logsJson: null,
        })
        expect(snapshot.executionTimeout).toEqual({
            code: 'execution_timeout',
            limitMs: 1_800_000,
            durationMs: null,
            gapMs: null,
            command: null,
            commandTimeoutMs: null,
            phase: null,
        })
    })
})
