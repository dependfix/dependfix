import { describe, expect, it, vi } from 'vitest'
import type { Octokit } from '@octokit/rest'
import type { GateAlert } from '../gate/types'
import {
    createOctokitPatrolWaiverReader,
    evaluatePatrolRepoWaivers,
    LEGACY_EXEMPTIONS_RELATIVE_PATH,
    parseLegacySecurityAlertExemptions,
    type PatrolWaiverReader,
} from './waivers'

const NOW = new Date('2027-01-02T04:00:00.000Z')
const CAOMEI_TAR_ALERTS = [
    388, 393, 394, 395, 396, 397, 398, 399, 400, 402, 403, 404, 405,
    407, 408, 409, 410, 411, 418, 419, 420,
]
const CAOMEI_ALL_ALERTS = [20, ...CAOMEI_TAR_ALERTS, 425, 431, 432]

function ghsaFor(n: number): string {
    return `GHSA-${String(n).padStart(4, '0')}-aaaa-bbbb`
}

function readerFromFiles(files: Record<string, string | Buffer>): PatrolWaiverReader {
    return async (path) => {
        const content = files[path]
        if (content === undefined) {
            return { status: 'missing' }
        }
        return { status: 'ok', bytes: Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8') }
    }
}

function legacyCaomeiExemptions(overrides: { expiresAt?: string } = {}): Record<string, unknown> {
    return {
        version: 1,
        exemptions: [
            {
                source: 'code-scanning',
                alertNumber: 20,
                ruleId: 'js/insufficient-password-hash',
                path: 'server/utils/oauth-client-view.ts',
                category: 'false-positive',
                reason: 'manual dismiss false positive',
                tracking: 'docs/design/governance/2026-11-05-codeql-20-review.md',
                expiresAt: '2027-05-31',
            },
            ...CAOMEI_TAR_ALERTS.map((alertNumber) => ({
                source: 'dependabot',
                alertNumber,
                ghsaId: ghsaFor(alertNumber),
                package: 'tar',
                category: 'no-fix',
                reason: 'no compatible upstream fix',
                tracking: 'docs/design/governance/2026-12-07-tar-exemption-review.md',
                expiresAt: overrides.expiresAt ?? '2027-03-31',
            })),
            {
                source: 'dependabot',
                alertNumber: 425,
                ghsaId: 'GHSA-wp8c-jm64-5g84',
                package: 'parse5',
                category: 'hard-fix',
                reason: 'CJS chain blocked',
                tracking: 'docs/design/governance/2026-12-22-dependency-security-fix.md',
                expiresAt: overrides.expiresAt ?? '2027-03-31',
            },
            {
                source: 'dependabot',
                alertNumber: 431,
                ghsaId: 'GHSA-42h4-gpjh-8xhf',
                package: 'domutils',
                category: 'hard-fix',
                reason: 'cheerio incompatible',
                tracking: 'docs/design/governance/2026-12-30-domutils.md',
                expiresAt: overrides.expiresAt ?? '2027-03-31',
            },
            {
                source: 'dependabot',
                alertNumber: 432,
                ghsaId: 'GHSA-67qx-9g9r-35qr',
                package: 'domutils',
                category: 'hard-fix',
                reason: 'cheerio incompatible',
                tracking: 'docs/design/governance/2026-12-30-domutils.md',
                expiresAt: overrides.expiresAt ?? '2027-03-31',
            },
        ],
    }
}

function caomeiAlerts(): GateAlert[] {
    return CAOMEI_ALL_ALERTS.map((alertNumber): GateAlert => {
        if (alertNumber === 20) {
            return {
                source: 'code-scanning',
                alertNumber: 20,
                state: 'dismissed',
                severity: 'high',
                id: 'js/insufficient-password-hash',
                ruleId: 'js/insufficient-password-hash',
                locationPath: 'server/utils/oauth-client-view.ts',
                dismissedReason: 'false positive',
            }
        }
        const isDomutils = alertNumber === 431 || alertNumber === 432
        const isParse5 = alertNumber === 425
        let advisoryId = ghsaFor(alertNumber)
        if (isDomutils) {
            advisoryId = alertNumber === 431 ? 'GHSA-42h4-gpjh-8xhf' : 'GHSA-67qx-9g9r-35qr'
        }
        let packageName = 'tar'
        if (isDomutils) {
            packageName = 'domutils'
        } else if (isParse5) {
            packageName = 'parse5'
        }
        let installedVersion = '7.4.0'
        if (isDomutils) {
            installedVersion = '3.2.2'
        } else if (isParse5) {
            installedVersion = '7.3.0'
        }
        return {
            source: 'dependabot',
            alertNumber,
            state: 'open',
            severity: 'high',
            id: `GHSA-${alertNumber}`,
            advisoryId,
            packageName,
            packageEcosystem: 'npm',
            manifestPath: 'pnpm-lock.yaml',
            scope: 'runtime',
            installedVersion,
            patchedVersionAvailable: true,
        }
    })
}

function momeiWaiverFile(overrides: { expiresAt?: string } = {}): Record<string, unknown> {
    const expiresAt = overrides.expiresAt ?? '2027-03-31'
    return {
        schemaVersion: 2,
        waivers: [
            {
                source: 'dependabot',
                id: 'momei-allow-ghsa-42h4-gpjh-8xhf-domutils',
                ecosystem: 'npm',
                package: 'domutils',
                advisory: { ghsa: 'GHSA-42h4-gpjh-8xhf', cve: 'CVE-2026-145165' },
                scope: 'runtime',
                manifestPath: 'pnpm-lock.yaml',
                installedVersion: '3.2.2',
                category: 'mitigated',
                reason: 'parent chain incompatible with domutils 4.x',
                compensatingControls: ['4.x chain override to 4.1.2'],
                owner: 'CaoMeiYouRen',
                ticket: 'docs/design/governance/2026-12-23-domutils-allowlist-exception.md',
                approvedBy: 'CaoMeiYouRen',
                approvedAt: '2026-12-30',
                reviewBy: '2027-03-31',
                expiresAt,
            },
            {
                source: 'dependabot',
                id: 'momei-allow-ghsa-67qx-9g9r-35qr-domutils',
                ecosystem: 'npm',
                package: 'domutils',
                advisory: { ghsa: 'GHSA-67qx-9g9r-35qr', cve: 'CVE-2026-145164' },
                scope: 'runtime',
                manifestPath: 'pnpm-lock.yaml',
                installedVersion: '3.2.2',
                category: 'mitigated',
                reason: 'getFeed path not reachable',
                compensatingControls: ['getFeed not called'],
                owner: 'CaoMeiYouRen',
                ticket: 'docs/design/governance/2026-12-23-domutils-allowlist-exception.md',
                approvedBy: 'CaoMeiYouRen',
                approvedAt: '2026-12-30',
                reviewBy: '2027-03-31',
                expiresAt,
            },
            {
                source: 'code-scanning',
                id: 'momei-exc-43',
                ruleId: 'js/bad-tag-filter',
                location: 'scripts/docs/check-doc-markers.mjs',
                alertNumber: 43,
                category: 'false-positive',
                reason: 'doc lint detector not an HTML filter',
                owner: 'CaoMeiYouRen',
                ticket: 'docs/design/governance/2026-11-03-release-security-gate-dismissed-fail-closed.md',
                approvedBy: 'CaoMeiYouRen',
                approvedAt: '2026-12-30',
                reviewBy: '2027-05-15',
                expiresAt: '2027-05-15',
            },
        ],
    }
}

function momeiAlerts(): GateAlert[] {
    const domutils = (alertNumber: number, ghsa: string): GateAlert => ({
        source: 'dependabot',
        alertNumber,
        state: 'open',
        severity: 'high',
        id: ghsa,
        advisoryId: ghsa,
        packageName: 'domutils',
        packageEcosystem: 'npm',
        manifestPath: 'pnpm-lock.yaml',
        scope: 'runtime',
        installedVersion: '3.2.2',
        patchedVersionAvailable: true,
    })
    const dismissedTestAlert = (alertNumber: number): GateAlert => ({
        source: 'code-scanning',
        alertNumber,
        state: 'dismissed',
        severity: 'high',
        id: 'js/incomplete-multi-character-sanitization',
        ruleId: 'js/incomplete-multi-character-sanitization',
        locationPath: 'tests/modules/ui-library-guard-helpers.ts',
        classifications: ['test'],
        dismissedReason: 'used in tests',
    })
    return [
        domutils(319, 'GHSA-42h4-gpjh-8xhf'),
        domutils(320, 'GHSA-67qx-9g9r-35qr'),
        {
            source: 'code-scanning',
            alertNumber: 43,
            state: 'dismissed',
            severity: 'high',
            id: 'js/bad-tag-filter',
            ruleId: 'js/bad-tag-filter',
            locationPath: 'scripts/docs/check-doc-markers.mjs',
            classifications: ['documentation'],
            dismissedReason: 'false positive',
        },
        dismissedTestAlert(39),
        dismissedTestAlert(40),
        dismissedTestAlert(41),
        dismissedTestAlert(42),
        {
            source: 'dependabot',
            alertNumber: 500,
            state: 'open',
            severity: 'high',
            id: 'GHSA-unwaived',
            advisoryId: 'GHSA-unwaived',
            packageName: 'tar',
            packageEcosystem: 'npm',
            manifestPath: 'pnpm-lock.yaml',
            scope: 'runtime',
            installedVersion: '7.4.0',
            patchedVersionAvailable: true,
        },
    ]
}

describe('patrol waiver evaluation', () => {
    it('matches all 25 caomei-auth legacy exemptions and ignores expired/invalid entries', async () => {
        const alerts = caomeiAlerts()
        const file = JSON.stringify(legacyCaomeiExemptions())
        const result = await evaluatePatrolRepoWaivers({
            repo: 'CaoMeiYouRen/caomei-auth',
            alerts,
            reader: readerFromFiles({ [LEGACY_EXEMPTIONS_RELATIVE_PATH]: file }),
            now: NOW,
        })
        expect(result.file).toMatchObject({
            kind: 'security-alert-exemptions',
            status: 'valid',
            validEntries: 25,
            invalidEntries: 0,
        })
        expect(result.waived.size).toBe(25)
        expect(result.waived.get('code-scanning:20')).toMatchObject({
            waiverId: 'legacy:code-scanning:#20',
            category: 'false-positive',
            expiresAt: '2027-05-31',
        })
        expect(result.waived.get('dependabot:431')).toMatchObject({
            waiverId: 'legacy:dependabot:#431',
            category: 'hard-fix',
            expiresAt: '2027-03-31',
        })
        expect(result.observed.size).toBe(0)
        expect(result.warnings).toEqual([])

        // 过期：整批豁免失效，告警恢复为未豁免（fail-closed）
        const expired = await evaluatePatrolRepoWaivers({
            repo: 'CaoMeiYouRen/caomei-auth',
            alerts,
            reader: readerFromFiles({
                [LEGACY_EXEMPTIONS_RELATIVE_PATH]: JSON.stringify(legacyCaomeiExemptions({ expiresAt: '2026-12-31' })),
            }),
            now: NOW,
        })
        expect(expired.waived.size).toBe(1) // 仅 #20 仍有效（2027-05-31）
        expect(expired.waived.has('dependabot:431')).toBe(false)
    })

    it('parses legacy file with invalid entries ignored and invalid structure fail-closed', async () => {
        const parsed = parseLegacySecurityAlertExemptions(Buffer.from(JSON.stringify({
            version: 1,
            exemptions: [
                { source: 'dependabot', alertNumber: 1, ghsaId: 'GHSA-1234-abcd-efgh', category: 'no-fix', expiresAt: '2027-03-31' },
                { source: 'unknown', category: 'no-fix', expiresAt: '2027-03-31' },
                { source: 'dependabot', alertNumber: 2, ghsaId: 'x', category: 'bad', expiresAt: '2027-03-31' },
                { source: 'dependabot', alertNumber: 3, ghsaId: 'x', category: 'no-fix', expiresAt: '2027-13-99' },
                { source: 'dependabot', category: 'no-fix', expiresAt: '2027-03-31' },
            ],
        })))
        expect(parsed.valid).toBe(true)
        expect(parsed.entries).toHaveLength(1)
        expect(parsed.invalidEntries).toBe(4)
        expect(parsed.warnings).toHaveLength(4)

        expect(parseLegacySecurityAlertExemptions(Buffer.from('{bad'))).toMatchObject({ valid: false, entries: [] })
        expect(parseLegacySecurityAlertExemptions(Buffer.from(JSON.stringify({ version: 2, exemptions: [] }))))
            .toMatchObject({ valid: false })
        expect(parseLegacySecurityAlertExemptions(Buffer.from(JSON.stringify({ exemptions: {} }))))
            .toMatchObject({ valid: false })
    })

    it('supports ghsaId / ruleId identity and open/dismissed category binding in legacy format', async () => {
        const legacy = {
            version: 1,
            exemptions: [
                {
                    source: 'dependabot',
                    ghsaId: 'GHSA-42h4-gpjh-8xhf',
                    package: 'domutils',
                    category: 'no-fix',
                    expiresAt: '2027-03-31',
                },
                {
                    source: 'code-scanning',
                    ruleId: 'js/bad-tag-filter',
                    path: 'scripts/docs/check-doc-markers.mjs',
                    category: 'false-positive',
                    expiresAt: '2027-05-15',
                },
                {
                    source: 'dependabot',
                    alertNumber: 501,
                    ghsaId: 'GHSA-5555-open-fp01',
                    category: 'false-positive',
                    expiresAt: '2027-03-31',
                },
            ],
        }
        const alerts: GateAlert[] = [
            {
                source: 'dependabot',
                alertNumber: 431,
                state: 'open',
                severity: 'high',
                id: 'GHSA-42h4-gpjh-8xhf',
                advisoryId: 'GHSA-42h4-gpjh-8xhf',
                packageName: 'domutils',
            },
            {
                source: 'code-scanning',
                alertNumber: 43,
                state: 'dismissed',
                severity: 'high',
                id: 'js/bad-tag-filter',
                ruleId: 'js/bad-tag-filter',
                locationPath: 'scripts/docs/check-doc-markers.mjs',
            },
            {
                source: 'dependabot',
                alertNumber: 501,
                state: 'open',
                severity: 'high',
                id: 'GHSA-5555-open-fp01',
                advisoryId: 'GHSA-5555-open-fp01',
                packageName: 'pkg',
            },
        ]
        const result = await evaluatePatrolRepoWaivers({
            repo: 'CaoMeiYouRen/caomei-auth',
            alerts,
            reader: readerFromFiles({ [LEGACY_EXEMPTIONS_RELATIVE_PATH]: JSON.stringify(legacy) }),
            now: NOW,
        })
        expect(result.waived.has('dependabot:431')).toBe(true)
        expect(result.waived.has('code-scanning:43')).toBe(true)
        expect(result.waived.has('dependabot:501')).toBe(false)
    })

    it('applies .github/dependfix-waivers.json v0.2 (mitigated/false-positive/observe) and unwaived alerts stay open', async () => {
        const result = await evaluatePatrolRepoWaivers({
            repo: 'CaoMeiYouRen/momei',
            alerts: momeiAlerts(),
            reader: readerFromFiles({
                '.github/dependfix-waivers.json': JSON.stringify(momeiWaiverFile()),
            }),
            now: NOW,
        })
        expect(result.file).toMatchObject({ kind: 'dependfix-waivers', status: 'valid', validEntries: 3 })
        expect(result.waived.get('dependabot:319')).toMatchObject({
            waiverId: 'momei-allow-ghsa-42h4-gpjh-8xhf-domutils',
            category: 'mitigated',
            expiresAt: '2027-03-31',
        })
        expect(result.waived.get('dependabot:320')).toMatchObject({
            waiverId: 'momei-allow-ghsa-67qx-9g9r-35qr-domutils',
            category: 'mitigated',
        })
        expect(result.waived.get('code-scanning:43')).toMatchObject({
            waiverId: 'momei-exc-43',
            category: 'false-positive',
        })
        expect(result.waived.has('dependabot:500')).toBe(false)
        for (const alertNumber of [39, 40, 41, 42]) {
            expect(result.observed.has(`code-scanning:${alertNumber}`)).toBe(true)
        }
        expect(result.observed.has('code-scanning:43')).toBe(false)

        // 过期后 mitigated 失效；test-only observe 保持 observe
        const expired = await evaluatePatrolRepoWaivers({
            repo: 'CaoMeiYouRen/momei',
            alerts: momeiAlerts(),
            reader: readerFromFiles({
                '.github/dependfix-waivers.json': JSON.stringify(momeiWaiverFile({ expiresAt: '2026-12-31' })),
            }),
            now: NOW,
        })
        expect(expired.waived.has('dependabot:319')).toBe(false)
        expect(expired.waived.has('dependabot:320')).toBe(false)
        expect(expired.waived.has('code-scanning:43')).toBe(true)
        expect(expired.observed.has('code-scanning:39')).toBe(true)
    })

    it('prefers v0.2 file over legacy, and fails closed on read errors without fallback', async () => {
        const alerts = caomeiAlerts()
        // 共存：v0.2 有效（只有 #20）优先，legacy 的 24 条不再生效
        const v2Only20 = JSON.stringify({
            schemaVersion: 2,
            waivers: [{
                source: 'code-scanning',
                id: 'v2-exc-20',
                ruleId: 'js/insufficient-password-hash',
                location: 'server/utils/oauth-client-view.ts',
                alertNumber: 20,
                category: 'false-positive',
                reason: 'manual dismiss false positive',
                owner: 'CaoMeiYouRen',
                ticket: 'docs/design/governance/2026-11-05-codeql-20-review.md',
                approvedBy: 'CaoMeiYouRen',
                approvedAt: '2026-12-30',
                reviewBy: '2027-05-15',
                expiresAt: '2027-05-31',
            }],
        })
        const coexistence = await evaluatePatrolRepoWaivers({
            repo: 'CaoMeiYouRen/caomei-auth',
            alerts,
            reader: readerFromFiles({
                '.github/dependfix-waivers.json': v2Only20,
                [LEGACY_EXEMPTIONS_RELATIVE_PATH]: JSON.stringify(legacyCaomeiExemptions()),
            }),
            now: NOW,
        })
        expect(coexistence.file.kind).toBe('dependfix-waivers')
        expect(coexistence.waived.size).toBe(1)
        expect(coexistence.waived.has('code-scanning:20')).toBe(true)
        expect(coexistence.waived.has('dependabot:431')).toBe(false)

        // v0.2 存在但非法：fail-closed，不回退 legacy
        const invalidV2 = await evaluatePatrolRepoWaivers({
            repo: 'CaoMeiYouRen/caomei-auth',
            alerts,
            reader: readerFromFiles({
                '.github/dependfix-waivers.json': '{"schemaVersion":3,"waivers":[]}',
                [LEGACY_EXEMPTIONS_RELATIVE_PATH]: JSON.stringify(legacyCaomeiExemptions()),
            }),
            now: NOW,
        })
        expect(invalidV2.file).toMatchObject({ kind: 'dependfix-waivers', status: 'invalid' })
        expect(invalidV2.waived.size).toBe(0)
        expect(invalidV2.warnings.length).toBeGreaterThan(0)

        // 读取失败（error）同样 fail-closed 且不回退 legacy
        const failingReader: PatrolWaiverReader = async (path) => {
            if (path === '.github/dependfix-waivers.json') {
                return { status: 'error', detail: 'HTTP 500 from remote' }
            }
            return { status: 'ok', bytes: Buffer.from(JSON.stringify(legacyCaomeiExemptions())) }
        }
        const readFailed = await evaluatePatrolRepoWaivers({
            repo: 'CaoMeiYouRen/caomei-auth',
            alerts,
            reader: failingReader,
            now: NOW,
        })
        expect(readFailed.waived.size).toBe(0)
        expect(readFailed.warnings[0]).toContain('HTTP 500')

        // 两文件都缺失：无豁免、无报错
        const missing = await evaluatePatrolRepoWaivers({
            repo: 'CaoMeiYouRen/caomei-auth',
            alerts,
            reader: readerFromFiles({}),
            now: NOW,
        })
        expect(missing.file).toMatchObject({ kind: 'none', status: 'missing' })
        expect(missing.waived.size).toBe(0)
    })

    it('rejects malformed legacy identity fields and missing version', () => {
        const parsed = parseLegacySecurityAlertExemptions(Buffer.from(JSON.stringify({
            version: 1,
            exemptions: [
                {
                    source: 'dependabot',
                    ghsaId: 'GHSA-42h4-gpjh-8xhf',
                    package: 'domutils',
                    category: 'no-fix',
                    expiresAt: '2027-03-31',
                },
                {
                    source: 'dependabot',
                    ghsaId: 'not a ghsa\nInjected',
                    package: 'domutils',
                    category: 'no-fix',
                    expiresAt: '2027-03-31',
                },
                {
                    source: 'code-scanning',
                    ruleId: 'js/bad-tag-filter',
                    path: '../escape.mjs',
                    category: 'false-positive',
                    expiresAt: '2027-05-15',
                },
            ],
        })))
        expect(parsed.valid).toBe(true)
        expect(parsed.entries).toHaveLength(1)
        expect(parsed.invalidEntries).toBe(2)
        expect(parsed.warnings).toHaveLength(2)

        expect(parseLegacySecurityAlertExemptions(Buffer.from(JSON.stringify({ exemptions: [] }))))
            .toMatchObject({ valid: false })
    })

    it('accepts line-wrapped base64 Contents API payloads and rejects unknown reader status', async () => {
        const json = JSON.stringify({ version: 1, exemptions: [] })
        const base64 = Buffer.from(json).toString('base64').replace(/(.{40})/g, '$1\n')
        const client = {
            rest: {
                repos: {
                    getContent: vi.fn(async ({ path }: { path: string }) => ({
                        data: {
                            type: 'file',
                            path,
                            size: Buffer.byteLength(json),
                            encoding: 'base64',
                            content: base64,
                        },
                    })),
                },
            },
        } as unknown as Octokit
        const reader = createOctokitPatrolWaiverReader(client, 'CaoMeiYouRen/caomei-auth')
        const read = await reader(LEGACY_EXEMPTIONS_RELATIVE_PATH)
        expect(read.status).toBe('ok')

        const weird = await evaluatePatrolRepoWaivers({
            repo: 'CaoMeiYouRen/caomei-auth',
            alerts: caomeiAlerts().slice(0, 1),
            reader: (async () => ({ status: 'bogus' })) as unknown as PatrolWaiverReader,
            now: NOW,
        })
        expect(weird.waived.size).toBe(0)
        expect(weird.file).toMatchObject({ kind: 'dependfix-waivers', status: 'invalid' })
        expect(weird.warnings.length).toBeGreaterThan(0)
    })

    it('reads files via GitHub Contents API with strict validation', async () => {
        const content = Buffer.from('{"version":1,"exemptions":[]}').toString('base64')
        const client = {
            rest: {
                repos: {
                    getContent: vi.fn(async ({ path }: { path: string }) => ({
                        data: {
                            type: 'file',
                            path,
                            size: Buffer.byteLength(content),
                            encoding: 'base64',
                            content,
                        },
                    })),
                },
            },
        } as unknown as Octokit
        const reader = createOctokitPatrolWaiverReader(client, 'CaoMeiYouRen/caomei-auth')
        expect(await reader(LEGACY_EXEMPTIONS_RELATIVE_PATH)).toMatchObject({ status: 'ok' })
        expect(await reader('.github/other.json')).toMatchObject({ status: 'error' })

        const notFound = createOctokitPatrolWaiverReader({
            rest: { repos: { getContent: vi.fn(async () => { throw Object.assign(new Error('Not Found'), { status: 404 }) }) } },
        } as unknown as Octokit, 'CaoMeiYouRen/caomei-auth')
        expect(await notFound(LEGACY_EXEMPTIONS_RELATIVE_PATH)).toEqual({ status: 'missing' })

        const oversize = createOctokitPatrolWaiverReader({
            rest: {
                repos: {
                    getContent: vi.fn(async ({ path }: { path: string }) => ({
                        data: { type: 'file', path, size: 300_000, encoding: 'base64', content: 'e30=' },
                    })),
                },
            },
        } as unknown as Octokit, 'CaoMeiYouRen/caomei-auth')
        expect(await oversize(LEGACY_EXEMPTIONS_RELATIVE_PATH)).toMatchObject({ status: 'error' })

        const wrongPath = createOctokitPatrolWaiverReader({
            rest: {
                repos: {
                    getContent: vi.fn(async () => ({
                        data: { type: 'file', path: '.github/other.json', size: 2, encoding: 'base64', content: 'e30=' },
                    })),
                },
            },
        } as unknown as Octokit, 'CaoMeiYouRen/caomei-auth')
        expect(await wrongPath(LEGACY_EXEMPTIONS_RELATIVE_PATH)).toMatchObject({ status: 'error' })
    })
})

