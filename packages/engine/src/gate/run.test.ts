import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { runGate, runGateReconcile, type GateReconcileRunOptions } from './run'

const API = 'https://api.github.com'
const REPO = 'owner/repo'

function json(body: unknown): Response {
    return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
}

function dependabotHigh(number = 1): Record<string, unknown> {
    return {
        number,
        state: 'open',
        security_advisory: { ghsa_id: 'GHSA-42h4-gpjh-8xhf', severity: 'high', identifiers: [{ type: 'CVE', value: 'CVE-2026-145165' }] },
        security_vulnerability: { first_patched_version: null },
        dependency: { package: { ecosystem: 'npm', name: 'domutils' }, manifest_path: 'pnpm-lock.yaml', scope: 'runtime', version_requirement: '3.2.2' },
    }
}

function fakeFetch(): typeof fetch {
    return (async (input: RequestInfo | URL) => {
        const url = String(input)
        if (url.includes('/dependabot/alerts') && url.includes('state=open')) {
            return json([dependabotHigh()])
        }
        return json([])
    }) as typeof fetch
}

function baseOptions(workDir: string, overrides: Record<string, unknown> = {}) {
    return {
        profile: 'release' as const,
        repository: REPO,
        workDir,
        waiverSource: 'none' as const,
        failOn: 'none' as const,
        tokens: { dependabot: 'dep-token', codeScanning: 'cs-token' },
        env: {},
        fetchImpl: fakeFetch(),
        sleep: async () => undefined,
        apiBase: API,
        toolVersion: '2.1.0',
        generatedAt: '2026-12-29T00:00:00.000Z',
        today: new Date('2026-12-29T00:00:00.000Z'),
        ...overrides,
    }
}

function reconcileBaseOptions(workDir: string, overrides: Partial<GateReconcileRunOptions> & Pick<GateReconcileRunOptions, 'legacyFormat'>): GateReconcileRunOptions {
    return {
        profile: 'release',
        repository: REPO,
        workDir,
        failOn: 'none',
        tokens: { dependabot: 'dep-token', codeScanning: 'cs-token' },
        env: {},
        fetchImpl: fakeFetch(),
        sleep: async () => undefined,
        apiBase: API,
        toolVersion: '2.1.0',
        generatedAt: '2026-12-29T00:00:00.000Z',
        today: new Date('2026-12-29T00:00:00.000Z'),
        ...overrides,
    }
}

describe('runGate', () => {
    let workDir: string
    beforeEach(() => {
        workDir = mkdtempSync(join(tmpdir(), 'dependfix-gate-run-'))
    })
    afterEach(() => {
        rmSync(workDir, { recursive: true, force: true })
    })

    it('runs release profile end-to-end and never leaks tokens into report or markdown', async () => {
        const result = await runGate(baseOptions(workDir))
        expect(result.exitCode).toBe(1)
        expect(result.report.reportVersion).toBe(1)
        expect(result.report.decision).toBe('block')
        expect(result.report.counts.effectiveUnfixed).toBe(1)
        expect(result.report.sources.map((source) => source.name)).toEqual(['dependabot', 'code-scanning'])
        expect(JSON.stringify(result.report)).not.toContain('dep-token')
        expect(JSON.stringify(result.report)).not.toContain('cs-token')
        expect(result.markdown).toContain('dependfix gate 报告')
        expect(result.markdown).not.toContain('dep-token')
    })

    it('evaluates repo-v1 preview for non-release and legacy-release momei-dual', async () => {
        mkdirSync(join(workDir, '.github'), { recursive: true })
        writeFileSync(join(workDir, '.github', 'dependfix-waivers.json'), JSON.stringify({
            schemaVersion: 1,
            waivers: [{
                id: 'domutils-mitigated-2026-12',
                ecosystem: 'npm',
                package: 'domutils',
                advisory: { ghsa: 'GHSA-42h4-gpjh-8xhf', cve: 'CVE-2026-145165' },
                scope: 'runtime',
                manifestPath: 'pnpm-lock.yaml',
                installedVersion: '3.2.2',
                category: 'mitigated',
                reason: 'vulnerable path not reachable in production usage',
                compensatingControls: ['trusted input only'],
                owner: 'CaoMeiYouRen',
                ticket: 'docs/design/governance/example.md',
                approvedBy: 'CaoMeiYouRen',
                approvedAt: '2026-12-01',
                reviewBy: '2027-01-20',
                expiresAt: '2027-05-01',
            }],
        }))
        const preview = await runGate(baseOptions(workDir, { profile: 'daily', waiverSource: 'repo-v1' }))
        expect(preview.exitCode).toBe(0)
        expect(preview.report.decision).toBe('pass')
        expect(preview.report.counts.alertsWaived).toBe(1)
        expect(preview.report.waiver.source).toBe('repo-v1')

        const momeiDir = mkdtempSync(join(tmpdir(), 'dependfix-gate-run-momei-'))
        try {
            mkdirSync(join(momeiDir, '.github', 'security'), { recursive: true })
            writeFileSync(join(momeiDir, '.github', 'security', 'dependency-risk-allowlist.json'), JSON.stringify({
                version: 1,
                entries: [{
                    advisoryId: 'GHSA-42h4-gpjh-8xhf',
                    packageName: 'domutils',
                    severity: 'high',
                    reason: 'no patched release for locked chain',
                    source: 'https://github.com/advisories/GHSA-42h4-gpjh-8xhf',
                    temporaryException: 'remove when upstream patches',
                    approvedPaths: ['.>cheerio>domutils'],
                    reviewBy: '2027-03-31',
                }],
            }))
            writeFileSync(join(momeiDir, '.github', 'security', 'security-alert-exceptions.json'), JSON.stringify({ version: 2, entries: [] }))
            const legacy = await runGate(baseOptions(momeiDir, {
                waiverSource: 'legacy-release',
                legacyFormat: 'momei-dual',
            }))
            expect(legacy.exitCode).toBe(0)
            expect(legacy.report.decision).toBe('pass')
            expect(legacy.report.waiver.legacyFormat).toBe('momei-dual')
            expect(legacy.report.counts.alertsWaived).toBe(1)
        } finally {
            rmSync(momeiDir, { recursive: true, force: true })
        }
    })

    it('runs read-only dual reconciliation with legacy ledger vs repo-v1 candidates', async () => {
        mkdirSync(join(workDir, '.github'), { recursive: true })
        mkdirSync(join(workDir, 'docs', 'design', 'governance'), { recursive: true })
        writeFileSync(join(workDir, 'docs', 'design', 'governance', 'example.md'), '# example\n')
        writeFileSync(join(workDir, 'docs', 'design', 'governance', 'audit.md'), '# audit\n')
        writeFileSync(join(workDir, '.github', 'release-security-exemptions.json'), JSON.stringify({
            exemptions: [{
                source: 'dependabot',
                id: 'GHSA-42h4-gpjh-8xhf',
                severity: 'high',
                category: 'no-fix',
                target: 'domutils',
                path: 'pnpm-lock.yaml',
                reason: 'upstream has no compatible patched release available yet',
                review: 'review when patch is published',
                tracking: 'docs/design/governance/example.md',
            }],
        }))
        writeFileSync(join(workDir, '.github', 'dependfix-waivers.json'), JSON.stringify({
            schemaVersion: 2,
            waivers: [{
                source: 'dependabot',
                id: 'domutils-no-fix-2026-12',
                ecosystem: 'npm',
                package: 'domutils',
                advisory: { ghsa: 'GHSA-42h4-gpjh-8xhf' },
                scope: 'runtime',
                manifestPath: 'pnpm-lock.yaml',
                installedVersion: '3.2.2',
                category: 'no-fix',
                reason: 'upstream has no compatible patched release available yet',
                compensatingControls: ['trusted templates only'],
                owner: 'security-team',
                ticket: 'docs/design/governance/example.md',
                approvedBy: 'maintainer',
                approvedAt: '2026-12-01',
                reviewBy: '2027-01-20',
                expiresAt: '2027-05-01',
            }],
        }))
        const authorization = {
            authorizedBy: 'maintainer',
            authorizedAt: '2026-12-29',
            authorizationRef: 'docs/design/governance/example.md',
            auditRecord: 'docs/design/governance/audit.md',
        }
        const result = await runGateReconcile(reconcileBaseOptions(workDir, {
            legacyFormat: 'dependfix-release',
            releaseRepoV1: { enabled: true, authorization },
        }))
        expect(result.legacy.report.waiver.legacyFormat).toBe('dependfix-release')
        expect(result.repoV1.report.waiver.source).toBe('repo-v1')
        expect(result.repoV1.report.releaseAuthorization?.authorizedBy).toBe('maintainer')
        expect(result.reconcile.summary.equivalentDecision).toBe(true)
        expect(result.reconcile.summary.alertsCompared).toBe(1)
        expect(result.reconcile.summary.metadataDifferences).toBe(1)
        expect(result.markdown).toContain('等价双跑对账报告')

        const noneBaseline = await runGateReconcile(reconcileBaseOptions(workDir, {
            profile: 'daily',
            legacyFormat: 'none',
        }))
        expect(noneBaseline.legacy.report.waiver.source).toBe('none')
        expect(noneBaseline.reconcile.summary.equivalentDecision).toBe(false)
        expect(noneBaseline.reconcile.summary.falsePassInRepoV1).toBe(1)
        await expect(runGateReconcile(reconcileBaseOptions(workDir, { legacyFormat: 'dependfix-release' }))).rejects.toThrow('requires explicit releaseRepoV1')
    })

    it('requires explicit release repo-v1 authorization and applies release category restriction', async () => {
        mkdirSync(join(workDir, '.github'), { recursive: true })
        const waiverFile = {
            schemaVersion: 2,
            waivers: [{
                source: 'dependabot',
                id: 'domutils-no-fix-2026-12',
                ecosystem: 'npm',
                package: 'domutils',
                advisory: { ghsa: 'GHSA-42h4-gpjh-8xhf' },
                scope: 'runtime',
                manifestPath: 'pnpm-lock.yaml',
                installedVersion: '3.2.2',
                category: 'no-fix',
                reason: 'upstream has no compatible patched release available yet',
                compensatingControls: ['trusted templates only'],
                owner: 'security-team',
                ticket: 'docs/design/governance/example.md',
                approvedBy: 'maintainer',
                approvedAt: '2026-12-01',
                reviewBy: '2027-01-20',
                expiresAt: '2027-05-01',
            }],
        }
        writeFileSync(join(workDir, '.github', 'dependfix-waivers.json'), JSON.stringify(waiverFile))
        mkdirSync(join(workDir, 'docs', 'design', 'governance'), { recursive: true })
        writeFileSync(join(workDir, 'docs', 'design', 'governance', 'example.md'), '# example approval\n')
        writeFileSync(join(workDir, 'docs', 'design', 'governance', 'audit.md'), '# audit record\n')
        const authorization = {
            authorizedBy: 'maintainer',
            authorizedAt: '2026-12-29',
            authorizationRef: 'docs/design/governance/example.md',
            auditRecord: 'docs/design/governance/audit.md',
        }

        await expect(runGate(baseOptions(workDir, { waiverSource: 'repo-v1' }))).rejects.toThrow('requires explicit releaseRepoV1')
        await expect(runGate(baseOptions(workDir, {
            waiverSource: 'repo-v1',
            releaseRepoV1: { enabled: true, authorization: { ...authorization, auditRecord: 'docs/TBD.md' } },
        }))).rejects.toThrow('authorization invalid')
        await expect(runGate(baseOptions(workDir, {
            waiverSource: 'repo-v1',
            releaseRepoV1: { enabled: true, authorization: { ...authorization, auditRecord: 'docs/design/governance/missing.md' } },
        }))).rejects.toThrow('auditRecord file not found')

        const controlled = await runGate(baseOptions(workDir, {
            waiverSource: 'repo-v1',
            releaseRepoV1: { enabled: true, authorization },
        }))
        expect(controlled.exitCode).toBe(0)
        expect(controlled.report.decision).toBe('pass')
        expect(controlled.report.counts.alertsWaived).toBe(1)
        expect(controlled.report.releaseAuthorization).toEqual({ enabled: true, waiverSource: 'repo-v1', ...authorization })
        expect(controlled.markdown).toContain('受控 release repo-v1 授权')

        waiverFile.waivers[0].category = 'mitigated'
        writeFileSync(join(workDir, '.github', 'dependfix-waivers.json'), JSON.stringify(waiverFile))
        const mitigated = await runGate(baseOptions(workDir, {
            waiverSource: 'repo-v1',
            releaseRepoV1: { enabled: true, authorization },
        }))
        expect(mitigated.exitCode).toBe(0)
        expect(mitigated.report.decision).toBe('pass')
        expect(mitigated.report.counts.alertsWaived).toBe(1)
    })

    it('applies fixed test-only observe in repo-v1 path while critical test-path alert still blocks', async () => {
        mkdirSync(join(workDir, '.github'), { recursive: true })
        writeFileSync(join(workDir, '.github', 'dependfix-waivers.json'), JSON.stringify({ schemaVersion: 2, waivers: [] }))
        const csAlert = (number: number, state: 'open' | 'dismissed', severity: string, path: string, classifications?: string[]): Record<string, unknown> => ({
            number,
            state,
            rule: { id: `js/rule-${number}`, security_severity_level: severity },
            most_recent_instance: {
                location: { path },
                ...(classifications ? { classifications } : {}),
            },
        })
        const makeCsFetch = (extra: Record<string, unknown>[] = []): typeof fetch => (async (input: RequestInfo | URL) => {
            const url = new URL(String(input))
            if (url.pathname.includes('/dependabot/alerts')) {
                return json([])
            }
            const state = url.searchParams.get('state')
            const items = state === 'open'
                ? [csAlert(39, 'open', 'high', 'tests/modules/ui-library-guard-helpers.ts', ['test']), ...extra]
                : [csAlert(42, 'dismissed', 'high', 'tests/helper.ts')]
            return json(items)
        }) as typeof fetch
        const observed = await runGate(baseOptions(workDir, {
            profile: 'daily',
            failOn: 'high',
            waiverSource: 'repo-v1',
            fetchImpl: makeCsFetch(),
        }))
        expect(observed.exitCode).toBe(0)
        expect(observed.report.decision).toBe('pass')
        expect(observed.report.counts.observedAlerts).toBe(2)
        expect(observed.report.counts.observedOutOfScope).toBe(2)
        expect(observed.report.counts.alertsWaived).toBe(0)
        expect(observed.report.alerts.observed.map((item) => item.alertNumber)).toEqual([39, 42])
        expect(observed.markdown).toContain('范围外 observe 告警（observed，非豁免）（2）')

        const blocked = await runGate(baseOptions(workDir, {
            profile: 'daily',
            failOn: 'high',
            waiverSource: 'repo-v1',
            fetchImpl: makeCsFetch([csAlert(99, 'open', 'critical', 'tests/critical.test.ts', ['test'])]),
        }))
        expect(blocked.exitCode).toBe(1)
        expect(blocked.report.decision).toBe('block')
        expect(blocked.report.alerts.observed.map((item) => item.alertNumber)).toEqual([39, 42])
        expect(blocked.report.alerts.blocking.map((item) => item.alertNumber)).toEqual([99])
    })

    it('fails closed on invalid baseline and supports valid baseline newAlerts', async () => {
        const invalid = await runGate(baseOptions(workDir, { profile: 'daily', baselineJson: { reportVersion: 2 } }))
        expect(invalid.exitCode).toBe(1)
        expect(invalid.report.decision).toBe('error')
        expect(invalid.report.errors.join(' ')).toContain('baseline')

        const validBaseline = {
            reportVersion: 1,
            alerts: {
                blocking: [{ source: 'dependabot', alertNumber: 1 }],
                waived: [],
                reviewDue: [],
                nonBlocking: [],
            },
        }
        const valid = await runGate(baseOptions(workDir, { profile: 'daily', baselineJson: validBaseline }))
        expect(valid.exitCode).toBe(0)
        expect(valid.report.counts.newAlerts).toBe(0)

        const noBaseline = await runGate(baseOptions(workDir, { profile: 'daily', baselineJson: { reportVersion: 1, alerts: { blocking: [], waived: [], reviewDue: [], nonBlocking: [] } } }))
        expect(noBaseline.report.counts.newAlerts).toBe(1)
    })

    it('rejects release+repo-v1 and missing/invalid legacy format at engine boundary', async () => {
        await expect(runGate(baseOptions(workDir, { waiverSource: 'repo-v1' }))).rejects.toThrow('repo-v1')
        await expect(runGate(baseOptions(workDir, { waiverSource: 'legacy-release' }))).rejects.toThrow('legacyFormat')
        await expect(runGate(baseOptions(workDir, { waiverSource: 'legacy-release', legacyFormat: 'bad-format' }))).rejects.toThrow('unsupported legacyFormat')
    })

    it('supports skipped Code Scanning as warning and reads baseline from path', async () => {
        const baselinePath = join(workDir, 'baseline.json')
        writeFileSync(baselinePath, JSON.stringify({
            reportVersion: 1,
            alerts: { blocking: [], waived: [], reviewDue: [], nonBlocking: [] },
        }))
        const result = await runGate(baseOptions(workDir, {
            profile: 'daily',
            codeScanningEnabled: false,
            baselinePath,
        }))
        expect(result.exitCode).toBe(0)
        expect(result.report.sources.find((source) => source.name === 'code-scanning')?.kind).toBe('skipped')
        expect(result.report.warnings).toContain('code-scanning source skipped')
        expect(result.report.counts.newAlerts).toBe(1)
    })
})
