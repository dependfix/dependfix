import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { GateSourceStatus } from '../gate/types'
import { parsePatrolArgs, runPatrolCli } from './cli'
import type { PatrolCollectorDeps } from './collector'
import type { PatrolRepoDescriptor } from './types'

const TOKEN = 'cli-secret-token'
const tempDirs: string[] = []

function workspace(): { dir: string, configPath: string, dbPath: string, outputDir: string } {
    const dir = mkdtempSync(join(tmpdir(), 'patrol-cli-'))
    tempDirs.push(dir)
    const configPath = join(dir, 'patrol.json')
    writeFileSync(configPath, JSON.stringify({
        knownProjects: ['dependfix'],
        projects: { 'CaoMeiYouRen/demo-public': 'dependfix' },
    }))
    return { dir, configPath, dbPath: join(dir, 'state', 'patrol.sqlite'), outputDir: join(dir, 'runs') }
}

function repo(fullName: string, visibility: 'public' | 'private' = 'public'): PatrolRepoDescriptor {
    return {
        fullName,
        ownerType: 'user',
        visibility,
        archived: false,
        disabled: false,
        fork: false,
        updatedAt: '2026-12-20T00:00:00Z',
        pushedAt: '2026-12-25T00:00:00Z',
    }
}

const okSources: GateSourceStatus[] = [
    { name: 'dependabot', kind: 'ok', state: 'ok', detail: 'ok' },
    { name: 'code-scanning', kind: 'ok', state: 'ok', detail: 'ok' },
]

afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
        rmSync(dir, { recursive: true, force: true })
    }
})

describe('patrol CLI', () => {
    it('parses options and rejects unknown arguments', () => {
        expect(parsePatrolArgs(['--db', '/tmp/a.sqlite', '--config', '/tmp/c.json', '--output-dir', '/tmp/out']))
            .toEqual({ help: false, dbPath: '/tmp/a.sqlite', configPath: '/tmp/c.json', outputDir: '/tmp/out' })
        expect(parsePatrolArgs(['-h'])).toEqual({ help: true })
        expect(() => parsePatrolArgs(['--unknown'])).toThrow('unknown argument')
        expect(() => parsePatrolArgs(['--db'])).toThrow('missing value')
    })

    it('runs a local-only shadow collection and keeps private names and token out of stdout', async () => {
        const ws = workspace()
        const out: string[] = []
        const err: string[] = []
        const fetchAlerts: PatrolCollectorDeps['fetchAlerts'] = async (name) => {
            if (name === 'CaoMeiYouRen/demo-public') {
                return {
                    alerts: [{
                        source: 'dependabot',
                        alertNumber: 1,
                        state: 'open',
                        severity: 'critical',
                        id: 'GHSA-1',
                        packageName: 'pkg',
                        patchedVersionAvailable: true,
                    }],
                    sources: okSources,
                }
            }
            return {
                alerts: [{
                    source: 'dependabot',
                    alertNumber: 2,
                    state: 'open',
                    severity: 'high',
                    id: 'GHSA-2',
                    packageName: 'pkg-private',
                    patchedVersionAvailable: true,
                }],
                sources: [okSources[0], { name: 'code-scanning', kind: 'skipped', state: 'disabled', detail: 'disabled' }],
            }
        }

        const code = await runPatrolCli([
            '--config', ws.configPath,
            '--db', ws.dbPath,
            '--output-dir', ws.outputDir,
        ], {
            env: {},
            stdout: (line) => out.push(line),
            stderr: (line) => err.push(line),
            now: () => new Date('2026-12-31T00:00:00.000Z'),
            resolveToken: () => ({ token: TOKEN, source: 'fixture' }),
            listRepositories: async () => [
                repo('CaoMeiYouRen/demo-public'),
                repo('CaoMeiYouRen/private-fixture', 'private'),
            ],
            fetchAlerts,
        })

        expect(code).toBe(0)
        expect(err).toEqual([])
        const output = out.join('\n')
        expect(output).toContain('status: ok')
        expect(output).toContain('shadow items: 2')
        expect(output).not.toContain(TOKEN)
        expect(output).not.toContain('CaoMeiYouRen/demo-public')
        expect(output).not.toContain('CaoMeiYouRen/private-fixture')

        const reportPath = out.find((line) => line.startsWith('report: '))?.slice('report: '.length)
        expect(reportPath).toBeTruthy()
        expect(statSync(reportPath!).mode & 0o777).toBe(0o600)
        expect(statSync(ws.dbPath).mode & 0o777).toBe(0o600)
        const report = JSON.parse(readFileSync(reportPath!, 'utf8'))
        expect(report).toMatchObject({
            status: 'ok',
            counts: { reposSelected: 2, shadowItems: 2 },
        })
        expect(JSON.stringify(report)).not.toContain(TOKEN)
        expect(report.items[0]).toMatchObject({ urgent: true, disposition: 'fix-immediate' })
    })

    it('returns partial on source failures and failed when credentials are missing', async () => {
        const ws = workspace()
        const out: string[] = []
        const err: string[] = []
        const partial = await runPatrolCli([
            '--config', ws.configPath,
            '--db', ws.dbPath,
            '--output-dir', ws.outputDir,
        ], {
            env: {},
            stdout: (line) => out.push(line),
            stderr: (line) => err.push(line),
            now: () => new Date('2026-12-31T00:00:00.000Z'),
            resolveToken: () => ({ token: TOKEN, source: 'fixture' }),
            listRepositories: async () => [repo('CaoMeiYouRen/private-fixture', 'private')],
            fetchAlerts: async () => ({
                alerts: [],
                sources: [{
                    name: 'dependabot',
                    kind: 'failure',
                    state: 'http-403',
                    detail: `HTTP 403 ${TOKEN}`,
                }],
            }),
        })
        expect(partial).toBe(2)
        expect(out.join('\n')).toContain('status: partial')
        expect(out.join('\n')).not.toContain('CaoMeiYouRen/private-fixture')
        expect(out.join('\n')).not.toContain(TOKEN)
        expect(err).toEqual([])

        const missingOut: string[] = []
        const missingErr: string[] = []
        const missing = await runPatrolCli([], {
            env: {},
            stdout: (line) => missingOut.push(line),
            stderr: (line) => missingErr.push(line),
            resolveToken: () => ({ token: '', source: 'none' }),
        })
        expect(missing).toBe(1)
        expect(missingErr.join('\n')).toContain('未找到可用的只读 GitHub 凭据')
        expect(missingOut).toEqual([])
    })

    it('prints help and rejects explicit missing config', async () => {
        const helpOut: string[] = []
        expect(await runPatrolCli(['--help'], { stdout: (line) => helpOut.push(line), env: {} })).toBe(0)
        expect(helpOut.join('\n')).toContain('patrol.sqlite')

        const err: string[] = []
        const ws = workspace()
        const code = await runPatrolCli(['--config', join(ws.dir, 'missing.json')], {
            env: {},
            stderr: (line) => err.push(line),
            resolveToken: () => ({ token: TOKEN, source: 'fixture' }),
        })
        expect(code).toBe(1)
        expect(err.join('\n')).toContain('patrol config file not found')
    })
})

