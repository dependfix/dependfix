import { describe, expect, it } from 'vitest'
import type { RunResult } from '@dependfix/core'
import { buildRunSummarySnapshot } from './run-summary-snapshot'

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
})
