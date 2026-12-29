import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { generateMigrationCandidates, renderGateMigrationMarkdown } from './migrate'

describe('generateMigrationCandidates', () => {
    let workDir: string
    beforeEach(() => {
        workDir = mkdtempSync(join(tmpdir(), 'dependfix-migrate-'))
    })
    afterEach(() => {
        rmSync(workDir, { recursive: true, force: true })
    })

    it('maps dependfix-release ledger entries to partial v0.2 candidates without auto approval', () => {
        mkdirSync(join(workDir, '.github'), { recursive: true })
        writeFileSync(join(workDir, '.github', 'release-security-exemptions.json'), JSON.stringify({
            exemptions: [
                {
                    source: 'dependabot',
                    id: 'GHSA-fc5q-39xc-vjpf',
                    severity: 'high',
                    category: 'no-fix',
                    target: 'picomatch (<=4.0.7)',
                    path: 'apps/platform > picomatch',
                    reason: 'advisory patched 4.0.8 尚未发布，无法升级；属于无可用修复版本',
                    review: '4.0.8 发布后升级并移除',
                    tracking: 'docs/plan/backlog.md',
                },
                {
                    source: 'code-scanning',
                    id: 'codeql-rule-example',
                    severity: 'high',
                    category: 'false-positive',
                    target: 'js/bad-tag-filter',
                    location: 'scripts/docs/check-doc-markers.mjs',
                    path: 'scripts/docs/check-doc-markers.mjs',
                    reason: '只读文档 lint 正则，不参与 HTML 清洗或输出 sink',
                    review: '2027-05-15 复核',
                    tracking: 'docs/design/governance/example.md',
                },
            ],
        }))
        const report = generateMigrationCandidates({
            workDir,
            format: 'dependfix-release',
            repository: 'owner/repo',
            generatedAt: '2026-12-29T00:00:00.000Z',
        })
        expect(report.dryRun).toBe(true)
        expect(report.writesPerformed).toBe(false)
        expect(report.errors).toEqual([])
        expect(report.candidates).toHaveLength(2)
        const dep = report.candidates[0]!
        expect(dep.source).toBe('dependabot')
        expect(dep.candidate).toMatchObject({
            source: 'dependabot',
            package: 'picomatch',
            advisory: { ghsa: 'GHSA-fc5q-39xc-vjpf' },
            category: 'no-fix',
        })
        expect(dep.candidate).not.toHaveProperty('approvedBy')
        expect(dep.gaps.join(' ')).toContain('ecosystem')
        expect(dep.gaps.join(' ')).toContain('scope')
        expect(dep.ownerConfirmationRequired.join(' ')).toContain('approvedBy')
        expect(dep.readyForManualReview).toBe(false)

        const cs = report.candidates[1]!
        expect(cs.source).toBe('code-scanning')
        expect(cs.candidate).toMatchObject({
            source: 'code-scanning',
            ruleId: 'js/bad-tag-filter',
            location: 'scripts/docs/check-doc-markers.mjs',
            category: 'false-positive',
            ticket: 'docs/design/governance/example.md',
        })
        expect(cs.candidate).not.toHaveProperty('approvedBy')
        expect(renderGateMigrationMarkdown(report)).toContain('只读 dry-run')
    })

    it('maps momei dual ledger allowlist and exception entries with gaps', () => {
        mkdirSync(join(workDir, '.github', 'security'), { recursive: true })
        writeFileSync(join(workDir, '.github', 'security', 'dependency-risk-allowlist.json'), JSON.stringify({
            version: 1,
            entries: [{
                advisoryId: 'GHSA-jmr9-qjv8-65gv',
                packageName: 'extract-zip',
                severity: 'high',
                reason: '上游无可用补丁，依赖链被锁定；仅 devDependencies 使用，不处理不可信 zip 输入',
                source: 'https://github.com/advisories/GHSA-jmr9-qjv8-65gv',
                temporaryException: '有效至上游发布修复版本后移除',
                approvedPaths: ['.>@lhci/cli>extract-zip'],
                reviewBy: '2027-05-14',
            }],
        }))
        writeFileSync(join(workDir, '.github', 'security', 'security-alert-exceptions.json'), JSON.stringify({
            version: 2,
            entries: [{
                id: '43',
                source: 'code-scanning',
                severity: 'high',
                category: 'false-positive',
                target: 'js/bad-tag-filter',
                location: 'scripts/docs/check-doc-markers.mjs',
                reason: '原 dismiss 原因：false positive，只读文档 lint 正则不参与输出 sink，输入为仓库受信文档',
                review: '有效至 2027-05-15；规则不再报告后移除',
                expiresAt: '2027-05-15',
                tracking: 'docs/design/governance/example.md',
            }],
        }))
        const report = generateMigrationCandidates({ workDir, format: 'momei-dual', repository: 'CaoMeiYouRen/momei' })
        expect(report.errors).toEqual([])
        expect(report.candidates).toHaveLength(2)
        const allow = report.candidates[0]!
        expect(allow.candidate).toMatchObject({
            source: 'dependabot',
            package: 'extract-zip',
            advisory: { ghsa: 'GHSA-jmr9-qjv8-65gv' },
            reviewBy: '2027-05-14',
        })
        expect(allow.gaps.join(' ')).toContain('approvedPaths')
        expect(allow.gaps.join(' ')).toContain('scope')
        expect(allow.ownerConfirmationRequired.join(' ')).toContain('approvedBy')
        const exc = report.candidates[1]!
        expect(exc.candidate).toMatchObject({
            source: 'code-scanning',
            ruleId: 'js/bad-tag-filter',
            location: 'scripts/docs/check-doc-markers.mjs',
            alertNumber: 43,
            category: 'false-positive',
            expiresAt: '2027-05-15',
            reviewBy: '2027-05-15',
            ticket: 'docs/design/governance/example.md',
        })
        expect(exc.candidate).not.toHaveProperty('approvedBy')
        expect(exc.gaps.join(' ')).toContain('ruleId+location')
    })

    it('maps rss-impact-server manual markdown table conservatively with warnings', () => {
        mkdirSync(join(workDir, 'docs'), { recursive: true })
        writeFileSync(join(workDir, 'docs', 'security-waivers.md'), [
            '# 依赖安全告警豁免记录',
            '',
            '| 告警 | 严重级 | 受影响组件 | 本仓解析版本 | 状态 | reviewBy |',
            '|---|---|---|---|---|---|',
            '| `GHSA-42h4-gpjh-8xhf` / CVE-2026-145165（removeSubsets CPU） | High | `domutils`（`>=1.3.0 <=4.0.2`） | `domutils@3.2.2` | 有条件豁免（带缓解） | 2027-03-31 |',
            '| `GHSA-67qx-9g9r-35qr` / CVE-2026-145164（getFeed 媒体放大） | High | `domutils`（`>=2.8.0 <=4.0.2`） | `domutils@3.2.2` | 有条件豁免（当前路径不可达） | 2027-03-31 |',
            '',
            '## 缓解措施',
            '- 空/纯空白 HTML 直接跳过。',
        ].join('\n'))
        const report = generateMigrationCandidates({
            workDir,
            format: 'rss-impact-server-manual',
            repository: 'CaoMeiYouRen/rss-impact-server',
        })
        expect(report.errors).toEqual([])
        expect(report.warnings.join(' ')).toContain('Critical')
        expect(report.candidates).toHaveLength(2)
        const first = report.candidates[0]!
        expect(first.candidate).toMatchObject({
            source: 'dependabot',
            package: 'domutils',
            advisory: { ghsa: 'GHSA-42h4-gpjh-8xhf', cve: 'CVE-2026-145165' },
            installedVersion: '3.2.2',
            reviewBy: '2027-03-31',
            expiresAt: '2027-03-31',
            ticket: 'docs/security-waivers.md',
        })
        expect(first.candidate).not.toHaveProperty('approvedBy')
        expect(first.candidate).not.toHaveProperty('reason')
        expect(first.gaps.join(' ')).toContain('category')
        expect(first.ownerConfirmationRequired.join(' ')).toContain('approvedBy')
        expect(renderGateMigrationMarkdown(report)).toContain('docs/security-waivers.md')
    })

    it('skips test-path Code Scanning entries covered by built-in test-only observe', () => {
        mkdirSync(join(workDir, '.github', 'security'), { recursive: true })
        writeFileSync(join(workDir, '.github', 'release-security-exemptions.json'), JSON.stringify({
            exemptions: [{
                source: 'code-scanning',
                id: 'codeql-test-only',
                severity: 'high',
                category: 'false-positive',
                target: 'js/bad-tag-filter',
                location: 'tests/modules/ui-library-guard-helpers.ts',
                path: 'tests/modules/ui-library-guard-helpers.ts',
                reason: '测试路径的只读文档 lint 正则，非输出 sink，由内置 test-only observe 覆盖',
                review: '规则不再报告后移除',
                tracking: 'docs/design/governance/example.md',
            }],
        }))
        const releaseReport = generateMigrationCandidates({ workDir, format: 'dependfix-release' })
        expect(releaseReport.errors).toEqual([])
        expect(releaseReport.candidates).toHaveLength(0)
        expect(releaseReport.warnings.join(' ')).toContain('test-only observe')

        writeFileSync(join(workDir, '.github', 'security', 'dependency-risk-allowlist.json'), JSON.stringify({ version: 1, entries: [] }))
        writeFileSync(join(workDir, '.github', 'security', 'security-alert-exceptions.json'), JSON.stringify({
            version: 2,
            entries: [{
                id: '39',
                source: 'code-scanning',
                severity: 'high',
                category: 'false-positive',
                target: 'js/incomplete-multi-character-sanitization',
                location: 'tests/a.test.ts',
                reason: '测试路径告警，由内置 test-only observe 覆盖，无需写入豁免文件',
                review: '规则不再报告后移除',
                expiresAt: '2027-05-15',
                tracking: 'docs/design/governance/example.md',
            }],
        }))
        const momeiReport = generateMigrationCandidates({ workDir, format: 'momei-dual' })
        expect(momeiReport.errors).toEqual([])
        expect(momeiReport.candidates).toHaveLength(0)
        expect(momeiReport.warnings.join(' ')).toContain('test-only observe')
    })

    it('fails closed on missing or invalid legacy ledgers', () => {
        const missing = generateMigrationCandidates({ workDir, format: 'dependfix-release' })
        expect(missing.candidates).toEqual([])
        expect(missing.errors.join(' ')).toContain('missing')

        mkdirSync(join(workDir, '.github'), { recursive: true })
        writeFileSync(join(workDir, '.github', 'release-security-exemptions.json'), JSON.stringify({
            exemptions: [{
                source: 'dependabot',
                id: 'GHSA-x',
                severity: 'critical',
                category: 'no-fix',
                target: 'x',
                path: 'x',
                reason: 'x',
                review: 'x',
                tracking: 'x',
            }],
        }))
        const invalid = generateMigrationCandidates({ workDir, format: 'dependfix-release' })
        expect(invalid.candidates).toEqual([])
        expect(invalid.errors.join(' ')).toContain('critical')
        expect(invalid.sourceFiles[0]?.status).toBe('invalid')

        const missingManual = generateMigrationCandidates({ workDir, format: 'rss-impact-server-manual' })
        expect(missingManual.errors.join(' ')).toContain('docs/security-waivers.md')
    })
})
