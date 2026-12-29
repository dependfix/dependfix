import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { GateMigrationReport } from '@dependfix/engine'
import { parseGateMigrateArgs } from './migrate-args'
import { resolveMigrateOutputPaths, runGateMigrateCli } from './migrate-command'

function stubReport(errors: string[] = []): GateMigrationReport {
    return {
        reportVersion: 1,
        kind: 'gate-migration-candidates',
        dryRun: true,
        writesPerformed: false,
        repository: 'owner/repo',
        generatedAt: '2026-12-29T00:00:00.000Z',
        format: 'momei-dual',
        targetSchemaVersion: 2,
        sourceFiles: [],
        candidates: [],
        errors,
        warnings: [],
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

describe('parseGateMigrateArgs', () => {
    it('parses format, optional repo and output options', () => {
        expect(parseGateMigrateArgs([
            '--format', 'momei-dual', '--repo', 'owner/repo', '--output-dir', 'out', '--step-summary', 's.md',
        ], { cwd: '/work' })).toEqual({
            help: false,
            options: {
                format: 'momei-dual',
                repository: 'owner/repo',
                outputDir: 'out',
                stepSummary: 's.md',
            },
        })
        expect(parseGateMigrateArgs(['--format', 'rss-impact-server-manual'], { cwd: '/work' })).toEqual({
            help: false,
            options: { format: 'rss-impact-server-manual' },
        })
        expect(parseGateMigrateArgs(['--help'], { cwd: '/work' })).toEqual({ help: true })
    })

    it.each([
        [[], 'format is required'],
        [['--format', 'bad'], 'Invalid --format'],
        [['--format', 'momei-dual', '--repo', 'bad'], 'Invalid --repo'],
        [['--format', 'momei-dual', '--unknown', 'x'], 'Unknown option'],
        [['--format', 'momei-dual', 'positional'], 'Unexpected positional'],
        [['--format', 'momei-dual', '--format', 'dependfix-release'], 'Duplicate option'],
        [['--format'], 'requires a value'],
    ])('rejects invalid args %j', (args, expected) => {
        expect(() => parseGateMigrateArgs(args, { cwd: '/work' })).toThrow(expected)
    })

    it('resolves output paths', () => {
        const parsed = parseGateMigrateArgs(['--format', 'momei-dual', '--output-dir', 'out'], { cwd: '/work' })
        expect(parsed.help).toBe(false)
        if (!parsed.help) {
            expect(resolveMigrateOutputPaths(parsed.options, '/work')).toEqual({
                json: '/work/out/gate-migration.json',
                md: '/work/out/gate-migration.md',
            })
        }
    })
})

describe('runGateMigrateCli', () => {
    let workDir: string
    beforeEach(() => {
        workDir = mkdtempSync(join(tmpdir(), 'dependfix-gate-migrate-cli-'))
    })
    afterEach(() => {
        rmSync(workDir, { recursive: true, force: true })
    })

    it('writes dry-run migration JSON/Markdown and returns 0 on success', async () => {
        const impl = vi.fn().mockReturnValue(stubReport())
        const logs = captureDeps()
        const code = await runGateMigrateCli([
            '--format', 'momei-dual', '--repo', 'owner/repo', '--output-dir', 'reports', '--step-summary', 'summary.md',
        ], {
            cwd: workDir,
            generateImpl: impl as unknown as typeof import('@dependfix/engine').generateMigrationCandidates,
            ...logs,
        })
        expect(code).toBe(0)
        expect(impl).toHaveBeenCalledWith({ workDir, format: 'momei-dual', repository: 'owner/repo' })
        const json = JSON.parse(readFileSync(join(workDir, 'reports', 'gate-migration.json'), 'utf8'))
        expect(json.dryRun).toBe(true)
        expect(json.writesPerformed).toBe(false)
        expect(readFileSync(join(workDir, 'reports', 'gate-migration.md'), 'utf8')).toContain('dry-run')
        expect(readFileSync(join(workDir, 'summary.md'), 'utf8')).toContain('dry-run')
    })

    it('returns 1 on ledger errors/runtime errors and 2 on usage/write errors', async () => {
        const logs = captureDeps()
        const errored = vi.fn().mockReturnValue(stubReport(['ledger missing']))
        expect(await runGateMigrateCli(['--format', 'momei-dual'], {
            cwd: workDir,
            generateImpl: errored as unknown as typeof import('@dependfix/engine').generateMigrationCandidates,
            ...logs,
        })).toBe(1)
        expect(logs.out.join('\n')).toContain('dry-run')

        const failed = vi.fn().mockImplementation(() => {
            throw new Error('boom')
        })
        expect(await runGateMigrateCli(['--format', 'momei-dual'], {
            cwd: workDir,
            generateImpl: failed as unknown as typeof import('@dependfix/engine').generateMigrationCandidates,
            ...logs,
        })).toBe(1)
        expect(logs.err.join('\n')).toContain('boom')

        const usageLogs = captureDeps()
        expect(await runGateMigrateCli([], { cwd: workDir, ...usageLogs })).toBe(2)
        expect(usageLogs.err.join('\n')).toContain('format is required')

        const collisionLogs = captureDeps()
        expect(await runGateMigrateCli(['--format', 'momei-dual', '--json-out', '.github/security/dependency-risk-allowlist.json'], {
            cwd: workDir,
            generateImpl: vi.fn().mockReturnValue(stubReport()) as unknown as typeof import('@dependfix/engine').generateMigrationCandidates,
            ...collisionLogs,
        })).toBe(2)
        expect(collisionLogs.err.join('\n')).toContain('must not overwrite legacy ledger')

        const dupLogs = captureDeps()
        expect(await runGateMigrateCli(['--format', 'momei-dual', '--json-out', 'same.out', '--md-out', 'same.out'], {
            cwd: workDir,
            generateImpl: vi.fn().mockReturnValue(stubReport()) as unknown as typeof import('@dependfix/engine').generateMigrationCandidates,
            ...dupLogs,
        })).toBe(2)
        expect(dupLogs.err.join('\n')).toContain('must not point to the same file')

        const writeLogs = captureDeps()
        const writeFile = () => {
            throw new Error('disk full')
        }
        expect(await runGateMigrateCli(['--format', 'momei-dual', '--json-out', 'x.json'], {
            cwd: workDir,
            generateImpl: vi.fn().mockReturnValue(stubReport()) as unknown as typeof import('@dependfix/engine').generateMigrationCandidates,
            writeFile,
            ...writeLogs,
        })).toBe(2)
        expect(writeLogs.err.join('\n')).toContain('failed to write report')
    })

    it('prints markdown to stdout without output paths and handles help', async () => {
        const logs = captureDeps()
        const code = await runGateMigrateCli(['--format', 'momei-dual'], {
            cwd: workDir,
            generateImpl: vi.fn().mockReturnValue(stubReport()) as unknown as typeof import('@dependfix/engine').generateMigrationCandidates,
            ...logs,
        })
        expect(code).toBe(0)
        expect(logs.out.join('\n')).toContain('dependfix 豁免迁移候选报告')
        const helpLogs = captureDeps()
        expect(await runGateMigrateCli(['--help'], { cwd: workDir, ...helpLogs })).toBe(0)
        expect(helpLogs.out.join('\n')).toContain('gate-migrate')
    })
})
