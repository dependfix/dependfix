import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { defineCommand } from 'citty'
import { runGate, type GateRunResult } from '@dependfix/engine'
import { GATE_USAGE, GateUsageError, gateArgsDef, parseGateArgs, type GateCliOptions, type GateParseResult } from './args'

export interface GateCliDeps {
    cwd?: string
    env?: NodeJS.ProcessEnv
    stdout?: (line: string) => void
    stderr?: (line: string) => void
    runGateImpl?: typeof runGate
    writeFile?: (path: string, content: string) => void
    appendFile?: (path: string, content: string) => void
    makeDir?: (path: string) => void
    toolVersion?: string
}

export interface GateOutputPaths {
    json?: string
    md?: string
    stepSummary?: string
}

/**
 * `dependfix gate` CLI 入口（只读；返回退出码 0/1/2，不直接 process.exit）。
 * 配置/调用错误（exit 2）不产出正式报告，仅 stderr 输出原因；运行期源/台账错误由 gate 报告体现（exit 1）。
 */
export async function runGateCli(rawArgs: string[], deps: GateCliDeps = {}): Promise<0 | 1 | 2> {
    const env = deps.env ?? process.env
    const cwd = deps.cwd ?? process.cwd()
    const stdout = deps.stdout ?? ((line: string) => console.log(line))
    const stderr = deps.stderr ?? ((line: string) => console.error(line))

    let parsed: GateParseResult
    try {
        parsed = parseGateArgs(rawArgs, { env, cwd })
    } catch (error) {
        if (error instanceof GateUsageError) {
            stderr(`[gate] ${error.message}`)
            return 2
        }
        throw error
    }
    if (parsed.help) {
        stdout(GATE_USAGE)
        return 0
    }
    const options = parsed.options
    const paths = resolveOutputPaths(options, cwd)
    const writeFile = deps.writeFile ?? ((path: string, content: string) => writeFileSync(path, content, 'utf8'))
    const appendFile = deps.appendFile ?? ((path: string, content: string) => appendFileSync(path, content, 'utf8'))
    const makeDir = deps.makeDir ?? ((path: string) => mkdirSync(path, { recursive: true }))

    let result: GateRunResult
    try {
        result = await (deps.runGateImpl ?? runGate)({
            profile: options.profile,
            repository: options.repository,
            workDir: cwd,
            waiverSource: options.waiverSource,
            ...(options.legacyFormat ? { legacyFormat: options.legacyFormat } : {}),
            ...(options.releaseRepoV1 ? { releaseRepoV1: options.releaseRepoV1 } : {}),
            failOn: options.failOn,
            codeScanningEnabled: options.codeScanningEnabled,
            env,
            ...(options.baselinePath ? { baselinePath: options.baselinePath } : {}),
            toolVersion: deps.toolVersion ?? resolveToolVersion(),
            ...(env.GITHUB_SHA ? { commit: env.GITHUB_SHA } : {}),
        })
    } catch (error) {
        stderr(`[gate] ${error instanceof Error ? error.message : String(error)}`)
        return 1
    }

    try {
        if (paths.json) {
            makeDir(dirname(paths.json))
            writeFile(paths.json, `${JSON.stringify(result.report, null, 2)}\n`)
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
        stderr(`[gate] failed to write report: ${error instanceof Error ? error.message : String(error)}`)
        return 2
    }

    if (!paths.md && !paths.json) {
        stdout(result.markdown.trimEnd())
    } else if (!paths.md) {
        stdout(result.report.summaryText)
    }
    return result.exitCode
}

export function resolveOutputPaths(options: GateCliOptions, cwd: string): GateOutputPaths {
    const outputDir = options.outputDir ? resolve(cwd, options.outputDir) : undefined
    let json: string | undefined
    let md: string | undefined
    if (options.jsonOut) {
        json = resolve(cwd, options.jsonOut)
    } else if (outputDir) {
        json = join(outputDir, 'gate-report.json')
    }
    if (options.mdOut) {
        md = resolve(cwd, options.mdOut)
    } else if (outputDir) {
        md = join(outputDir, 'gate-report.md')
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

export const gateCommand = defineCommand({
    meta: {
        name: 'gate',
        description: '只读安全门禁（Dependabot + Code Scanning；reportVersion 1）',
    },
    args: gateArgsDef,
    async run({ rawArgs }) {
        process.exitCode = await runGateCli(rawArgs)
    },
})
