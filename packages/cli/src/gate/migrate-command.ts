import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { defineCommand } from 'citty'
import { generateMigrationCandidates, renderGateMigrationMarkdown, type GateMigrationFormat, type GateMigrationReport } from '@dependfix/engine'
import { GateUsageError } from './args'
import {
    GATE_MIGRATE_USAGE,
    gateMigrateArgsDef,
    parseGateMigrateArgs,
    type GateMigrateCliOptions,
    type GateMigrateParseResult,
} from './migrate-args'

export interface GateMigrateCliDeps {
    cwd?: string
    stdout?: (line: string) => void
    stderr?: (line: string) => void
    generateImpl?: typeof generateMigrationCandidates
    writeFile?: (path: string, content: string) => void
    appendFile?: (path: string, content: string) => void
    makeDir?: (path: string) => void
}

const SOURCE_LEDGER_PATHS: Record<GateMigrationFormat, readonly string[]> = {
    'dependfix-release': ['.github/release-security-exemptions.json'],
    'momei-dual': ['.github/security/dependency-risk-allowlist.json', '.github/security/security-alert-exceptions.json'],
    'rss-impact-server-manual': ['docs/security-waivers.md'],
}

export interface GateMigrateOutputPaths {
    json?: string
    md?: string
    stepSummary?: string
}

/** `dependfix gate-migrate` 只读候选生成入口（返回 0/1/2，不直接 process.exit；不访问网络）。 */
export async function runGateMigrateCli(rawArgs: string[], deps: GateMigrateCliDeps = {}): Promise<0 | 1 | 2> {
    const cwd = deps.cwd ?? process.cwd()
    const stdout = deps.stdout ?? ((line: string) => console.log(line))
    const stderr = deps.stderr ?? ((line: string) => console.error(line))

    let parsed: GateMigrateParseResult
    try {
        parsed = parseGateMigrateArgs(rawArgs, { cwd })
    } catch (error) {
        if (error instanceof GateUsageError) {
            stderr(`[gate-migrate] ${error.message}`)
            return 2
        }
        throw error
    }
    if (parsed.help) {
        stdout(GATE_MIGRATE_USAGE)
        return 0
    }
    const options = parsed.options
    const paths = resolveMigrateOutputPaths(options, cwd)
    const targetPaths = [paths.json, paths.md, paths.stepSummary].filter((item): item is string => item !== undefined)
    if (new Set(targetPaths).size !== targetPaths.length) {
        stderr('[gate-migrate] output paths must not point to the same file')
        return 2
    }
    const sourcePaths = SOURCE_LEDGER_PATHS[options.format].map((relative) => resolve(cwd, relative))
    if (targetPaths.some((target) => sourcePaths.includes(target))) {
        stderr('[gate-migrate] output paths must not overwrite legacy ledger source files')
        return 2
    }
    const writeFile = deps.writeFile ?? ((path: string, content: string) => writeFileSync(path, content, 'utf8'))
    const appendFile = deps.appendFile ?? ((path: string, content: string) => appendFileSync(path, content, 'utf8'))
    const makeDir = deps.makeDir ?? ((path: string) => mkdirSync(path, { recursive: true }))

    let report: GateMigrationReport
    try {
        report = (deps.generateImpl ?? generateMigrationCandidates)({
            workDir: cwd,
            format: options.format,
            ...(options.repository ? { repository: options.repository } : {}),
        })
    } catch (error) {
        stderr(`[gate-migrate] ${error instanceof Error ? error.message : String(error)}`)
        return 1
    }
    const markdown = renderGateMigrationMarkdown(report)
    try {
        if (paths.json) {
            makeDir(dirname(paths.json))
            writeFile(paths.json, `${JSON.stringify(report, null, 2)}\n`)
        }
        if (paths.md) {
            makeDir(dirname(paths.md))
            writeFile(paths.md, markdown)
        }
        if (paths.stepSummary) {
            makeDir(dirname(paths.stepSummary))
            appendFile(paths.stepSummary, `${markdown}\n`)
        }
    } catch (error) {
        stderr(`[gate-migrate] failed to write report: ${error instanceof Error ? error.message : String(error)}`)
        return 2
    }
    if (!paths.md && !paths.json) {
        stdout(markdown.trimEnd())
    } else if (!paths.md) {
        stdout(`[gate-migrate] dryRun=true writesPerformed=false candidates=${report.candidates.length} errors=${report.errors.length}`)
    }
    return report.errors.length === 0 ? 0 : 1
}

export function resolveMigrateOutputPaths(options: GateMigrateCliOptions, cwd: string): GateMigrateOutputPaths {
    const outputDir = options.outputDir ? resolve(cwd, options.outputDir) : undefined
    let json: string | undefined
    let md: string | undefined
    if (options.jsonOut) {
        json = resolve(cwd, options.jsonOut)
    } else if (outputDir) {
        json = join(outputDir, 'gate-migration.json')
    }
    if (options.mdOut) {
        md = resolve(cwd, options.mdOut)
    } else if (outputDir) {
        md = join(outputDir, 'gate-migration.md')
    }
    const stepSummary = options.stepSummary ? resolve(cwd, options.stepSummary) : undefined
    return {
        ...(json ? { json } : {}),
        ...(md ? { md } : {}),
        ...(stepSummary ? { stepSummary } : {}),
    }
}

export const gateMigrateCommand = defineCommand({
    meta: {
        name: 'gate-migrate',
        description: '旧台账 -> repo-v1 候选 dry-run 生成（只读、不写目标仓库）',
    },
    args: gateMigrateArgsDef,
    async run({ rawArgs }) {
        process.exitCode = await runGateMigrateCli(rawArgs)
    },
})
