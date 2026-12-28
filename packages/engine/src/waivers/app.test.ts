import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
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

function makeCtx(workDir: string, waiverMode: 'off' | 'report') {
    const config = resolveRuntimeConfig({
        env: {
            GITHUB_TOKEN: 'test-token',
            DEPENDFIX_REPOSITORIES: 'owner/repo',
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

    it('aggregates report-mode counts and records without removing alerts', () => {
        const ctx = makeCtx(workDir, 'report')
        const alert = makeAlert()
        collectRepoWaivers(ctx, 'owner/repo', [alert], [alert])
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

    it('does nothing in off mode (does not read file or touch summary)', () => {
        const ctx = makeCtx(workDir, 'off')
        const alert = makeAlert()
        collectRepoWaivers(ctx, 'owner/repo', [alert], [alert])
        expect(ctx.summary.waiverMode).toBeUndefined()
        expect(ctx.summary.openAlertsRaw).toBeUndefined()
        expect(ctx.summary.alertsWaived).toBeUndefined()
        expect(ctx.summary.alertsWaivedBySeverity).toBeUndefined()
        expect(ctx.waiverResults).toEqual([])
    })

    it('skips evaluation when repository does not match workDir repo', () => {
        const ctx = makeCtx(workDir, 'report')
        const alert = makeAlert({ repository: 'other/repo' })
        collectRepoWaivers(ctx, 'other/repo', [alert], [alert])
        expect(ctx.waiverResults).toEqual([])
        expect(ctx.summary.waiverMode).toBe('report')
        expect(ctx.summary.openAlertsRaw).toBe(1)
    })

    it('logs warning on invalid file without throwing', () => {
        writeFileSync(join(workDir, '.github', 'dependfix-waivers.json'), '{"schemaVersion":2,"waivers":[]}')
        const ctx = makeCtx(workDir, 'report')
        const alert = makeAlert()
        collectRepoWaivers(ctx, 'owner/repo', [alert], [alert])
        expect(ctx.summary.invalidWaiverFiles).toBe(1)
        expect(ctx.summary.alertsWaived).toBe(0)
        expect(ctx.logger.warn).toHaveBeenCalled()
        expect(ctx.waiverResults?.[0]?.record.status).toBe('invalid')
    })
    it('counts raw/in-scope alerts for other repositories without applying workDir waiver file', () => {
        const ctx = makeCtx(workDir, 'report')
        const alert = makeAlert({ repository: 'other/repo' })
        collectRepoWaivers(ctx, 'other/repo', [alert], [alert])
        expect(ctx.summary.openAlertsRaw).toBe(1)
        expect(ctx.summary.inScopeAlerts).toBe(1)
        expect(ctx.summary.alertsWaived).toBe(0)
        expect(ctx.summary.alertsWaivedBySeverity).toEqual({})
        expect(ctx.waiverResults).toEqual([])
        expect(ctx.logger.warn).not.toHaveBeenCalled()
    })

})
