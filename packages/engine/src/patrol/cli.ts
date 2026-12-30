import { chmodSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fromPat } from '../auth'
import { fetchGateAlerts } from '../gate/fetch'
import { runPatrolShadow, type PatrolCollectorDeps } from './collector'
import {
    defaultPatrolConfigPath,
    defaultPatrolDbPath,
    defaultPatrolOutputDir,
    loadPatrolConfig,
    resolvePatrolToken,
    type PatrolTokenResolution,
} from './config'
import { listPatrolRepositories } from './repos'
import { PatrolStore } from './store'
import type { PatrolConfig, PatrolRepoDescriptor, PatrolRunReport } from './types'

export const PATROL_USAGE = `统一安全巡查影子运行（只读）

用法：
  node scripts/security-patrol/run.mjs [选项]

选项：
  --db <path>          本机 SQLite 状态路径（默认 ~/.local/share/dependfix/patrol.sqlite）
  --config <path>      本机配置 JSON（默认 ~/.config/dependfix/patrol.json；不存在则使用默认配置）
  --output-dir <path>  影子报告输出目录（默认 ~/.local/share/dependfix/patrol/runs）
  -h, --help           显示帮助

只读：仅发送 GitHub GET 请求；不派发 local-super-agent 任务、不改任何定时任务或配置。
退出码：0=ok，2=partial（存在源失败），1=failed/参数或配置错误。`

export interface PatrolCliArgs {
    help: boolean
    dbPath?: string
    configPath?: string
    outputDir?: string
}

export interface PatrolCliDeps {
    env?: NodeJS.ProcessEnv
    stdout?: (line: string) => void
    stderr?: (line: string) => void
    now?: () => Date
    listRepositories?: (config: PatrolConfig, token: string) => Promise<PatrolRepoDescriptor[]>
    fetchAlerts?: PatrolCollectorDeps['fetchAlerts']
    resolveToken?: (env: NodeJS.ProcessEnv) => PatrolTokenResolution
    writeReport?: (report: PatrolRunReport, outputDir: string) => string
}

export function parsePatrolArgs(argv: string[]): PatrolCliArgs {
    const result: PatrolCliArgs = { help: false }
    for (let index = 0; index < argv.length; index += 1) {
        const arg = argv[index]
        if (arg === '--help' || arg === '-h') {
            result.help = true
            continue
        }
        if (arg === '--db' || arg === '--config' || arg === '--output-dir') {
            const value = argv[index + 1]
            if (!value || value.startsWith('--')) {
                throw new Error(`missing value for ${arg}`)
            }
            index += 1
            if (arg === '--db') {
                result.dbPath = value
            } else if (arg === '--config') {
                result.configPath = value
            } else {
                result.outputDir = value
            }
            continue
        }
        throw new Error(`unknown argument: ${arg}`)
    }
    return result
}

export async function runPatrolCli(argv: string[], deps: PatrolCliDeps = {}): Promise<number> {
    const env = deps.env ?? process.env
    const stdout = deps.stdout ?? ((line: string) => {
        process.stdout.write(`${line}\n`)
    })
    const stderr = deps.stderr ?? ((line: string) => {
        process.stderr.write(`${line}\n`)
    })

    let args: PatrolCliArgs
    try {
        args = parsePatrolArgs(argv)
    } catch (error) {
        stderr(`参数错误：${safeMessage(error)}`)
        return 1
    }
    if (args.help) {
        stdout(PATROL_USAGE)
        return 0
    }

    const configPath = args.configPath ?? defaultPatrolConfigPath()
    const configExplicit = Boolean(args.configPath)
    let config: PatrolConfig
    try {
        config = loadPatrolConfig(configPath, { required: configExplicit })
    } catch (error) {
        stderr(safeMessage(error))
        return 1
    }

    const tokenResolution = (deps.resolveToken ?? resolvePatrolToken)(env)
    if (!tokenResolution.token) {
        stderr('未找到可用的只读 GitHub 凭据（请配置 DEPENDFIX_ALERTS_TOKEN / GH_PAT 等环境变量，或先 gh auth login）')
        return 1
    }

    const dbPath = args.dbPath ?? config.dbPath ?? defaultPatrolDbPath()
    const outputDir = args.outputDir ?? config.outputDir ?? defaultPatrolOutputDir()

    let store: PatrolStore
    try {
        store = new PatrolStore(dbPath)
    } catch (error) {
        stderr(`无法打开本机巡查状态库：${safeMessage(error)}`)
        return 1
    }

    let report: PatrolRunReport
    const token = tokenResolution.token
    try {
        const listRepositories = deps.listRepositories
            ?? ((patrolConfig: PatrolConfig) => listPatrolRepositories(fromPat(token).getOctokit(), patrolConfig.owners))
        const fetchAlerts = deps.fetchAlerts
            ?? ((repo: string, options: { codeScanningEnabled: boolean }) => fetchGateAlerts({
                repo,
                tokens: { dependabot: token, codeScanning: token },
                codeScanningEnabled: options.codeScanningEnabled,
            }))
        report = await runPatrolShadow(config, store, {
            token,
            listRepositories,
            fetchAlerts,
            now: deps.now,
        })
    } catch (error) {
        stderr(`巡查运行失败：${safeMessage(error).split(token).join('[redacted]')}`)
        return 1
    } finally {
        store.close()
    }

    let reportPath: string
    try {
        reportPath = (deps.writeReport ?? writeReportFile)(report, outputDir)
    } catch (error) {
        stderr(`无法写入影子报告：${safeMessage(error)}`)
        return 1
    }

    stdout(`patrol shadow run: ${report.runId}`)
    stdout(`status: ${report.status}`)
    stdout(`repos listed/selected/excluded: ${report.counts.reposListed}/${report.counts.reposSelected}/${report.counts.reposExcluded} (public ${report.counts.publicSelected}, private ${report.counts.privateSelected})`)
    stdout(`alerts open/dismissed: ${report.counts.alertsOpen}/${report.counts.alertsDismissed}`)
    stdout(`diff new/changed/unchanged/closed: ${report.counts.newAlerts}/${report.counts.changedAlerts}/${report.counts.unchangedAlerts}/${report.counts.closedAlerts}`)
    stdout(`source failures: ${report.counts.sourceFailures}`)
    stdout(`shadow items: ${report.counts.shadowItems} (needs mapping ${report.counts.needsMapping})`)
    stdout(`report: ${reportPath}`)

    if (report.status === 'ok') {
        return 0
    }
    return report.status === 'partial' ? 2 : 1
}

export function writeReportFile(report: PatrolRunReport, outputDir: string): string {
    mkdirSync(outputDir, { recursive: true, mode: 0o700 })
    const reportPath = join(outputDir, `${report.runId}.json`)
    writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 })
    chmodSync(reportPath, 0o600)
    return reportPath
}

function safeMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error)
}
