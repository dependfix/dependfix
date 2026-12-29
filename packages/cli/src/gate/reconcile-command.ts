import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { defineCommand } from 'citty'
import { runGateReconcile, type GateReconcileRunResult } from '@dependfix/engine'
import { GateUsageError } from './args'
import {
    GATE_RECONCILE_USAGE,
    gateReconcileArgsDef,
    parseGateReconcileArgs,
    type GateReconcileCliOptions,
    type GateReconcileParseResult,
} from './reconcile-args'

export interface GateReconcileCliDeps {
    cwd?: string
    env?: NodeJS.ProcessEnv
    stdout?: (line: string) => void
    stderr?: (line: string) => void
    runGateReconcileImpl?: typeof runGateReconcile
    writeFile?: (path: string, content: string) => void
    appendFile?: (path: string, content: string) => void
    makeDir?: (path: string) => void
    toolVersion?: string
    now?: Date
}

export interface GateReconcileOutputPaths {
    json?: string
    md?: string
    stepSummary?: string
}

/** `dependfix gate-reconcile` 只读等价双跑对账入口（返回 0/1/2，不直接 process.exit）。 */
export async function runGateReconcileCli(rawArgs: string[], deps: GateReconcileCliDeps = {}): Promise<0 | 1 | 2> {
    const env = deps.env ?? process.env
    const cwd = deps.cwd ?? process.cwd()
    const stdout = deps.stdout ?? ((line: string) => console.log(line))
    const stderr = deps.stderr ?? ((line: string) => console.error(line))

    const now = deps.now ?? new Date()
    let parsed: GateReconcileParseResult
    try {
        parsed = parseGateReconcileArgs(rawArgs, { env, cwd, now })
    } catch (error) {
        if (error instanceof GateUsageError) {
            stderr(`[gate-reconcile] ${error.message}`)
            return 2
        }
        throw error
    }
    if (parsed.help) {
        stdout(GATE_RECONCILE_USAGE)
        return 0
    }
    const options = parsed.options
    const paths = resolveReconcileOutputPaths(options, cwd)
    const writeFile = deps.writeFile ?? ((path: string, content: string) => writeFileSync(path, content, 'utf8'))
    const appendFile = deps.appendFile ?? ((path: string, content: string) => appendFileSync(path, content, 'utf8'))
    const makeDir = deps.makeDir ?? ((path: string) => mkdirSync(path, { recursive: true }))

    let result: GateReconcileRunResult
    try {
        result = await (deps.runGateReconcileImpl ?? runGateReconcile)({
            profile: options.profile,
            repository: options.repository,
            workDir: cwd,
            legacyFormat: options.legacyFormat,
            failOn: options.failOn,
            codeScanningEnabled: options.codeScanningEnabled,
            ...(options.releaseRepoV1 ? { releaseRepoV1: options.releaseRepoV1 } : {}),
            env,
            today: now,
            toolVersion: deps.toolVersion ?? resolveToolVersion(),
            ...(env.GITHUB_SHA ? { commit: env.GITHUB_SHA } : {}),
        })
    } catch (error) {
        stderr(`[gate-reconcile] ${error instanceof Error ? error.message : String(error)}`)
        return 1
    }

    try {
        if (paths.json) {
            makeDir(dirname(paths.json))
            writeFile(paths.json, `${JSON.stringify(result.reconcile, null, 2)}\n`)
        }
        if (paths.md) {
            makeDir(dirname(paths.md))
            writeFile(paths.md, result.markdown)
        }
        if (paths.stepSummary) {
            makeDir(dirname(paths.stepSummary))
            appendFile(paths.stepSummary, `${result.markdown}\n`)
        }
    } catch (error) {
        stderr(`[gate-reconcile] failed to write report: ${error instanceof Error ? error.message : String(error)}`)
        return 2
    }

    if (!paths.md && !paths.json) {
        stdout(result.markdown.trimEnd())
    } else if (!paths.md) {
        stdout(`[gate-reconcile] equivalentDecision=${result.reconcile.summary.equivalentDecision} decisionDifferences=${result.reconcile.summary.decisionDifferences}`)
    }
    return result.reconcile.summary.equivalentDecision ? 0 : 1
}

export function resolveReconcileOutputPaths(options: GateReconcileCliOptions, cwd: string): GateReconcileOutputPaths {
    const outputDir = options.outputDir ? resolve(cwd, options.outputDir) : undefined
    let json: string | undefined
    let md: string | undefined
    if (options.jsonOut) {
        json = resolve(cwd, options.jsonOut)
    } else if (outputDir) {
        json = join(outputDir, 'gate-reconcile.json')
    }
    if (options.mdOut) {
        md = resolve(cwd, options.mdOut)
    } else if (outputDir) {
        md = join(outputDir, 'gate-reconcile.md')
    }
    const stepSummary = options.stepSummary ? resolve(cwd, options.stepSummary) : undefined
    return {
        ...(json ? { json } : {}),
        ...(md ? { md } : {}),
        ...(stepSummary ? { stepSummary } : {}),
    }
}

function resolveToolVersion(): string {
    const require = createRequire(import.meta.url)
    for (const specifier of ['../package.json', '../../package.json', '../../../package.json']) {
        try {
            const pkg = require(specifier) as { name?: string, version?: string }
            if (pkg?.name === 'dependfix' && pkg.version) {
                return pkg.version
            }
        } catch {
            // try next layout
        }
    }
    return '0.0.0-unknown'
}

export const gateReconcileCommand = defineCommand({
    meta: {
        name: 'gate-reconcile',
        description: '只读等价双跑对账（legacy-release / none 基线 vs repo-v1）',
    },
    args: gateReconcileArgsDef,
    async run({ rawArgs }) {
        process.exitCode = await runGateReconcileCli(rawArgs)
    },
})
