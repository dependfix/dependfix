import { chmodSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fromPat } from '../auth'
import { fetchGateAlerts } from '../gate/fetch'
import { runPatrolShadow, type PatrolCollectorDeps } from './collector'
import {
    dispatchPatrolItems,
    resolveDispatchToken,
    type PatrolDispatchOptions,
} from './dispatch'
import {
    defaultPatrolConfigPath,
    defaultPatrolDbPath,
    defaultPatrolOutputDir,
    isAllowedGatewayUrl,
    loadPatrolConfig,
    resolvePatrolToken,
    type PatrolTokenResolution,
} from './config'
import { listPatrolRepositories } from './repos'
import { PatrolStore } from './store'
import { createOctokitPatrolWaiverReader, evaluatePatrolRepoWaivers } from './waivers'
import type {
    PatrolConfig,
    PatrolDispatchSummary,
    PatrolRepoDescriptor,
    PatrolRunReport,
} from './types'

export const PATROL_USAGE = `统一安全巡查（默认只读影子；--dispatch 经 local-super-agent 派发）

用法：
  node scripts/security-patrol/run.mjs [选项]

选项：
  --db <path>          本机 SQLite 状态路径（默认 ~/.local/share/dependfix/patrol.sqlite）
  --config <path>      本机配置 JSON（默认 ~/.config/dependfix/patrol.json；不存在则使用默认配置）
  --output-dir <path>  巡查报告输出目录（默认 ~/.local/share/dependfix/patrol/runs）
  --dispatch           将阻断级告警按项目/仓库聚合为一个任务派发到 local-super-agent（需配置 projects 映射与网关凭据）
  --dry-run            与 --dispatch 联用：只预演派发数量，不发送派发写请求（仍执行只读采集与本机状态记录）
  -h, --help           显示帮助

只读约束：GitHub 侧仅发送 GET 请求；默认不派发任何任务。--dispatch 只向本机
local-super-agent /api/v1/dispatch 写入受控任务，幂等键稳定且不代表 GitHub 写操作。
退出码：0=ok，2=partial（存在源失败或派发失败），1=failed/参数或配置错误。`

export interface PatrolCliArgs {
    help: boolean
    dbPath?: string
    configPath?: string
    outputDir?: string
    dispatch?: boolean
    dryRun?: boolean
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
    dispatchItems?: (report: PatrolRunReport, store: PatrolStore, options: PatrolDispatchOptions) => Promise<PatrolDispatchSummary>
    dispatchToken?: string
    fetchImpl?: typeof fetch
    loadWaivers?: PatrolCollectorDeps['loadWaivers']
}

export function parsePatrolArgs(argv: string[]): PatrolCliArgs {
    const result: PatrolCliArgs = { help: false }
    for (let index = 0; index < argv.length; index += 1) {
        const arg = argv[index]
        if (arg === '--help' || arg === '-h') {
            result.help = true
            continue
        }
        if (arg === '--dispatch') {
            result.dispatch = true
            continue
        }
        if (arg === '--dry-run') {
            result.dryRun = true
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
    if (result.dryRun && !result.dispatch) {
        throw new Error('--dry-run requires --dispatch')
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

    const dispatchToken = deps.dispatchToken ?? resolveDispatchToken(env)
    let dispatchGatewayUrl: string | undefined
    if (args.dispatch) {
        const envGatewayUrl = env.LOCAL_SUPER_AGENT_URL?.trim()
        dispatchGatewayUrl = config.dispatch?.gatewayUrl ?? (envGatewayUrl || 'http://127.0.0.1:4318')
        if (!isAllowedGatewayUrl(dispatchGatewayUrl)) {
            stderr('local-super-agent 网关地址无效或不允许（仅允许本机 http://127.0.0.1 / localhost / [::1]）')
            return 1
        }
        if (!args.dryRun && !dispatchToken) {
            stderr('未找到 local-super-agent 派发凭据（LOCAL_SUPER_AGENT_TOKEN / GATEWAY_SUPERVISOR_TOKEN / GATEWAY_TOKEN）')
            return 1
        }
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
    let dispatchSummary: PatrolDispatchSummary | undefined
    const token = tokenResolution.token
    const secrets = [token, dispatchToken].filter((value): value is string => Boolean(value))
    try {
        let octokit: ReturnType<ReturnType<typeof fromPat>['getOctokit']> | null = null
        const getOctokit = () => {
            octokit ??= fromPat(token).getOctokit()
            return octokit
        }
        const listRepositories = deps.listRepositories
            ?? ((patrolConfig: PatrolConfig) => listPatrolRepositories(getOctokit(), patrolConfig.owners))
        const fetchAlerts = deps.fetchAlerts
            ?? ((repo: string, options: { codeScanningEnabled: boolean }) => fetchGateAlerts({
                repo,
                tokens: { dependabot: token, codeScanning: token },
                codeScanningEnabled: options.codeScanningEnabled,
            }))
        const loadWaivers = deps.loadWaivers
            ?? ((repo: string, alerts: Parameters<NonNullable<PatrolCollectorDeps['loadWaivers']>>[1]) =>
                evaluatePatrolRepoWaivers({
                    repo,
                    alerts,
                    reader: createOctokitPatrolWaiverReader(getOctokit(), repo),
                    now: (deps.now ?? (() => new Date()))(),
                }))
        report = await runPatrolShadow(config, store, {
            token,
            listRepositories,
            fetchAlerts,
            loadWaivers,
            now: deps.now,
        })
        if (args.dispatch) {
            const dispatchItems = deps.dispatchItems ?? dispatchPatrolItems
            dispatchSummary = await dispatchItems(report, store, {
                gatewayUrl: dispatchGatewayUrl ?? 'http://127.0.0.1:4318',
                token: dispatchToken,
                timeoutMs: config.dispatch?.timeoutMs,
                includeNonBlocking: config.dispatch?.includeNonBlocking,
                allowedProjects: config.knownProjects,
                dryRun: args.dryRun,
                now: deps.now,
                fetchImpl: deps.fetchImpl,
            })
        }
    } catch (error) {
        stderr(`巡查运行失败：${redactSecrets(safeMessage(error), secrets)}`)
        return 1
    } finally {
        store.close()
    }

    let reportPath: string
    try {
        reportPath = (deps.writeReport ?? writeReportFile)(report, outputDir)
    } catch (error) {
        stderr(`无法写入巡查报告：${redactSecrets(safeMessage(error), secrets)}`)
        return 1
    }

    let modeLabel = 'shadow'
    if (dispatchSummary) {
        modeLabel = dispatchSummary.dryRun ? 'dispatch dry-run' : 'dispatch'
    }
    stdout(`patrol run (${modeLabel}): ${report.runId}`)
    stdout(`status: ${report.status}`)
    stdout(`repos listed/selected/excluded: ${report.counts.reposListed}/${report.counts.reposSelected}/${report.counts.reposExcluded} (public ${report.counts.publicSelected}, private ${report.counts.privateSelected})`)
    stdout(`alerts open/dismissed: ${report.counts.alertsOpen}/${report.counts.alertsDismissed}`)
    stdout(`diff new/changed/unchanged/closed: ${report.counts.newAlerts}/${report.counts.changedAlerts}/${report.counts.unchangedAlerts}/${report.counts.closedAlerts}`)
    stdout(`source failures: ${report.counts.sourceFailures}`)
    stdout(`alerts blocking/waived/observed: ${report.counts.blockingAlerts}/${report.counts.waivedAlerts}/${report.counts.observedAlerts}`)
    stdout(`shadow items: ${report.counts.shadowItems} (needs mapping ${report.counts.needsMapping})`)
    stdout(`report: ${reportPath}`)
    if (dispatchSummary) {
        if (dispatchSummary.dryRun) {
            stdout(`dispatch dry-run: would dispatch ${dispatchSummary.wouldDispatch} task(s) (considered ${dispatchSummary.considered} alert(s), already-dispatched ${dispatchSummary.alreadyDispatched} task(s), skipped unmapped ${dispatchSummary.skippedUnmapped} alert(s), skipped non-blocking ${dispatchSummary.skippedNonBlocking} alert(s))`)
        } else {
            stdout(`dispatch: sent ${dispatchSummary.dispatched} task(s), replayed ${dispatchSummary.replayed} task(s), already-dispatched ${dispatchSummary.alreadyDispatched} task(s), skipped unmapped ${dispatchSummary.skippedUnmapped} alert(s), skipped non-blocking ${dispatchSummary.skippedNonBlocking} alert(s), failed ${dispatchSummary.failed} task(s)`)
        }
    }

    if (report.status === 'failed') {
        return 1
    }
    if (report.status === 'partial' || (dispatchSummary && dispatchSummary.failed > 0)) {
        return 2
    }
    return 0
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

function redactSecrets(message: string, secrets: string[]): string {
    let result = message
    for (const secret of secrets) {
        result = result.split(secret).join('[redacted]')
    }
    return result
}
