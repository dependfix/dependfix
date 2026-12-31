import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Octokit } from '@octokit/rest'
import { createEmptyRunSummary, type Logger, type NormalizedSecurityAlert } from '@dependfix/core'
import type { AppContext } from '../app/helpers'
import { resolveRuntimeConfig } from '../config'
import { collectRepoWaivers } from './app'

const WAIVER = {
    id: 'domutils-mitigated-2026-12',
    ecosystem: 'npm',
    package: 'domutils',
    advisory: { ghsa: 'GHSA-42h4-gpjh-8xhf' },
    scope: 'runtime',
    manifestPath: 'pnpm-lock.yaml',
    installedVersion: '3.2.2',
    category: 'mitigated',
    reason: 'vulnerable path is not reachable in production',
    compensatingControls: ['trusted templates only'],
    owner: 'CaoMeiYouRen',
    ticket: 'docs/design/governance/example.md',
    approvedBy: 'CaoMeiYouRen',
    approvedAt: '2026-12-01',
    reviewBy: '2027-01-20',
    expiresAt: '2027-05-01',
}

function makeAlert(overrides: Partial<NormalizedSecurityAlert> = {}): NormalizedSecurityAlert {
    return {
        id: 101,
        source: 'dependabot',
        repository: 'owner/repo',
        defaultBranch: 'main',
        severity: 'high',
        packageEcosystem: 'npm',
        packageName: 'domutils',
        manifestPath: 'pnpm-lock.yaml',
        ruleId: 'GHSA-42h4-gpjh-8xhf',
        summary: 'domutils vulnerability',
        htmlUrl: 'https://github.com/owner/repo/security/dependabot/101',
        fixable: false,
        fixStrategy: null,
        recommendedVersion: '',
        ghsaId: 'GHSA-42h4-gpjh-8xhf',
        cveIds: [],
        scope: 'runtime',
        installedVersion: '3.2.2',
        upstreamId: 'dependabot:101',
        ...overrides,
    }
}

function makeCtx(workDir: string, waiverMode: 'off' | 'report', repositories = 'owner/repo') {
    const config = resolveRuntimeConfig({
        env: {
            GITHUB_TOKEN: 'test-token',
            DEPENDFIX_REPOSITORIES: repositories,
            DEPENDFIX_WAIVER_MODE: waiverMode,
        },
    })
    const logger = {
        debug: vi.fn(),
        info: vi.fn(),
        warn: vi.fn(),
        error: vi.fn(),
    } as unknown as Logger
    const ctx = {
        config,
        workDir,
        logger,
        summary: createEmptyRunSummary(),
        waiverResults: [],
    } as unknown as AppContext
    return ctx
}

describe('collectRepoWaivers', () => {
    let workDir: string
    beforeEach(() => {
        workDir = mkdtempSync(join(tmpdir(), 'dependfix-waiver-app-'))
        mkdirSync(join(workDir, '.github'), { recursive: true })
        writeFileSync(join(workDir, '.github', 'dependfix-waivers.json'), JSON.stringify({
            schemaVersion: 1,
            waivers: [WAIVER],
        }))
    })
    afterEach(() => {
        rmSync(workDir, { recursive: true, force: true })
    })

    it('aggregates report-mode counts and records without removing alerts', async () => {
        const ctx = makeCtx(workDir, 'report')
        const alert = makeAlert()
        await collectRepoWaivers(ctx, 'owner/repo', [alert], [alert])
        expect(ctx.summary.waiverMode).toBe('report')
        expect(ctx.summary.openAlertsRaw).toBe(1)
        expect(ctx.summary.inScopeAlerts).toBe(1)
        expect(ctx.summary.alertsWaived).toBe(1)
        expect(ctx.summary.expiredWaiverEntries).toBe(0)
        expect(ctx.summary.unusedWaiverEntries).toBe(0)
        expect(ctx.summary.reviewDueEntries).toBe(1)
        expect(ctx.waiverResults).toHaveLength(1)
        expect(ctx.waiverResults?.[0]?.matches).toHaveLength(1)
        expect(ctx.logger.warn).not.toHaveBeenCalled()
    })

    it('does nothing in off mode (does not read file or touch summary)', async () => {
        const ctx = makeCtx(workDir, 'off')
        const alert = makeAlert()
        await collectRepoWaivers(ctx, 'owner/repo', [alert], [alert])
        expect(ctx.summary.waiverMode).toBeUndefined()
        expect(ctx.summary.openAlertsRaw).toBeUndefined()
        expect(ctx.summary.alertsWaived).toBeUndefined()
        expect(ctx.summary.alertsWaivedBySeverity).toBeUndefined()
        expect(ctx.waiverResults).toEqual([])
    })

    it('skips evaluation when repository does not match workDir repo', async () => {
        const ctx = makeCtx(workDir, 'report')
        const alert = makeAlert({ repository: 'other/repo' })
        await collectRepoWaivers(ctx, 'other/repo', [alert], [alert])
        expect(ctx.waiverResults).toEqual([])
        expect(ctx.summary.waiverMode).toBe('report')
        expect(ctx.summary.openAlertsRaw).toBe(1)
    })

    it('logs warning on invalid file without throwing', async () => {
        writeFileSync(join(workDir, '.github', 'dependfix-waivers.json'), '{"schemaVersion":3,"waivers":[]}')
        const ctx = makeCtx(workDir, 'report')
        const alert = makeAlert()
        await collectRepoWaivers(ctx, 'owner/repo', [alert], [alert])
        expect(ctx.summary.invalidWaiverFiles).toBe(1)
        expect(ctx.summary.alertsWaived).toBe(0)
        expect(ctx.logger.warn).toHaveBeenCalled()
        expect(ctx.waiverResults?.[0]?.record.status).toBe('invalid')
    })
    it('counts raw/in-scope alerts for other repositories without applying workDir waiver file', async () => {
        const ctx = makeCtx(workDir, 'report')
        const alert = makeAlert({ repository: 'other/repo' })
        await collectRepoWaivers(ctx, 'other/repo', [alert], [alert])
        expect(ctx.summary.openAlertsRaw).toBe(1)
        expect(ctx.summary.inScopeAlerts).toBe(1)
        expect(ctx.summary.alertsWaived).toBe(0)
        expect(ctx.summary.alertsWaivedBySeverity).toEqual({})
        expect(ctx.waiverResults).toEqual([])
        expect(ctx.logger.warn).not.toHaveBeenCalled()
    })


    it('loads each target repository remote waiver file in multi-repo report mode without reusing workDir file', async () => {
        const ctx = makeCtx(workDir, 'report', 'owner/repo,other/repo')
        const alert = makeAlert({ repository: 'other/repo' })
        const content = Buffer.from(JSON.stringify({ schemaVersion: 1, waivers: [WAIVER] })).toString('base64')
        const getContent = vi.fn(async () => ({
            data: {
                type: 'file',
                path: '.github/dependfix-waivers.json',
                size: Buffer.byteLength(content),
                encoding: 'base64',
                content,
            },
        }))
        const client = { rest: { repos: { getContent } } } as unknown as Octokit
        await collectRepoWaivers(ctx, 'other/repo', [alert], [alert], { client })
        expect(getContent).toHaveBeenCalledWith({
            owner: 'other',
            repo: 'repo',
            path: '.github/dependfix-waivers.json',
        })
        expect(ctx.summary.alertsWaived).toBe(1)
        expect(ctx.waiverResults).toHaveLength(1)
        expect(ctx.waiverResults?.[0]?.record.repository).toBe('other/repo')
        expect(ctx.waiverResults?.[0]?.matches).toHaveLength(1)
    })

    it('fail-closes foreign-repo remote waiver read failures and 404 in multi-repo mode', async () => {
        const ctx = makeCtx(workDir, 'report', 'owner/repo,other/repo')
        const alert = makeAlert({ repository: 'other/repo' })
        const badClient = {
            rest: {
                repos: {
                    getContent: vi.fn(async () => ({
                        data: {
                            type: 'file',
                            path: '.github/other.json',
                            size: 2,
                            encoding: 'base64',
                            content: 'e30=',
                        },
                    })),
                },
            },
        } as unknown as Octokit
        await collectRepoWaivers(ctx, 'other/repo', [alert], [alert], { client: badClient })
        expect(ctx.summary.alertsWaived).toBe(0)
        expect(ctx.summary.invalidWaiverFiles).toBe(1)
        expect(ctx.waiverResults?.[0]?.record.repository).toBe('other/repo')
        expect(ctx.logger.warn).toHaveBeenCalled()

        const missingCtx = makeCtx(workDir, 'report', 'owner/repo,other/repo')
        const missingClient = {
            rest: {
                repos: {
                    getContent: vi.fn(async () => {
                        throw Object.assign(new Error('Not Found'), { status: 404 })
                    }),
                },
            },
        } as unknown as Octokit
        await collectRepoWaivers(missingCtx, 'other/repo', [alert], [alert], { client: missingClient })
        expect(missingCtx.summary.alertsWaived).toBe(0)
        expect(missingCtx.summary.invalidWaiverFiles).toBe(0)
        expect(missingCtx.waiverResults?.[0]?.record.status).toBe('missing')
    })

    it('uses workDir waiver file first and does not call remote fallback', async () => {
        const ctx = makeCtx(workDir, 'report')
        const alert = makeAlert()
        const getContent = vi.fn()
        const client = { rest: { repos: { getContent } } } as unknown as Octokit
        await collectRepoWaivers(ctx, 'owner/repo', [alert], [alert], { client })
        expect(ctx.summary.alertsWaived).toBe(1)
        expect(getContent).not.toHaveBeenCalled()
    })

    it('falls back to GitHub Contents API when workDir waiver file is missing', async () => {
        rmSync(join(workDir, '.github'), { recursive: true, force: true })
        const ctx = makeCtx(workDir, 'report')
        const alert = makeAlert()
        const content = Buffer.from(JSON.stringify({ schemaVersion: 1, waivers: [WAIVER] })).toString('base64')
        const getContent = vi.fn(async () => ({
            data: {
                type: 'file',
                path: '.github/dependfix-waivers.json',
                size: Buffer.byteLength(content),
                encoding: 'base64',
                content,
            },
        }))
        const client = { rest: { repos: { getContent } } } as unknown as Octokit
        await collectRepoWaivers(ctx, 'owner/repo', [alert], [alert], { client })
        expect(getContent).toHaveBeenCalledWith({
            owner: 'owner',
            repo: 'repo',
            path: '.github/dependfix-waivers.json',
        })
        expect(ctx.summary.alertsWaived).toBe(1)
        expect(ctx.waiverResults?.[0]?.record.status).toBe('valid')
        expect(ctx.waiverResults?.[0]?.matches).toHaveLength(1)
    })

    it('fail-closes remote waiver read errors and oversized remote content without hiding alerts', async () => {
        rmSync(join(workDir, '.github'), { recursive: true, force: true })
        const ctx = makeCtx(workDir, 'report')
        const alert = makeAlert()
        const getContent = vi.fn(async () => ({
            data: {
                type: 'file',
                path: '.github/dependfix-waivers.json',
                size: 300_000,
                encoding: 'base64',
                content: 'e30=',
            },
        }))
        const client = { rest: { repos: { getContent } } } as unknown as Octokit
        await collectRepoWaivers(ctx, 'owner/repo', [alert], [alert], { client })
        expect(ctx.summary.alertsWaived).toBe(0)
        expect(ctx.summary.invalidWaiverFiles).toBe(1)
        expect(ctx.logger.warn).toHaveBeenCalled()
    })

    it('treats remote 404 as missing waiver file and keeps alerts visible', async () => {
        rmSync(join(workDir, '.github'), { recursive: true, force: true })
        const ctx = makeCtx(workDir, 'report')
        const alert = makeAlert()
        const getContent = vi.fn(async () => {
            throw Object.assign(new Error('Not Found'), { status: 404 })
        })
        const client = { rest: { repos: { getContent } } } as unknown as Octokit
        await collectRepoWaivers(ctx, 'owner/repo', [alert], [alert], { client })
        expect(ctx.summary.alertsWaived).toBe(0)
        expect(ctx.waiverResults?.[0]?.record.status).toBe('missing')
    })

    it('fail-closes remote waiver file that is not a regular file at the expected path', async () => {
        rmSync(join(workDir, '.github'), { recursive: true, force: true })
        const ctx = makeCtx(workDir, 'report')
        const alert = makeAlert()
        const getContent = vi.fn(async () => ({
            data: {
                type: 'file',
                path: '.github/other.json',
                size: 2,
                encoding: 'base64',
                content: 'e30=',
            },
        }))
        const client = { rest: { repos: { getContent } } } as unknown as Octokit
        await collectRepoWaivers(ctx, 'owner/repo', [alert], [alert], { client })
        expect(ctx.summary.alertsWaived).toBe(0)
        expect(ctx.summary.invalidWaiverFiles).toBe(1)
        expect(ctx.logger.warn).toHaveBeenCalled()
    })
})
