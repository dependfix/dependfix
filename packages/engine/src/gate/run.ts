import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { safeSummary } from '../waivers/read'
import { fetchGateAlerts, type FetchGateAlertsResult } from './fetch'
import { renderGateMarkdown } from './markdown'
import { evaluateGatePolicy } from './policy'
import { evaluateLegacyReleaseWaivers } from './legacy'
import { evaluateRepoV1Waivers } from './repo-v1'
import { reconcileGateReports, renderGateReconcileMarkdown, type GateReconcileReport } from './reconcile'
import { validateReleaseAuthorizationMetadata } from './release-auth'
import { resolveGateTokens } from './tokens'
import {
    createEmptyWaiverEvaluation,
    type GateFailOn,
    type GateLegacyFormat,
    type GateProfile,
    type GateReleaseAuthorizationMetadata,
    type GateReleaseAuthorizationRecord,
    type GateReportV1,
    type GateTokens,
    type GateWaiverEvaluation,
    type GateWaiverSource,
} from './types'

type GateCommonOptions = Omit<GateRunOptions, 'waiverSource' | 'legacyFormat'>

export interface GateRunOptions {
    profile: GateProfile
    repository: string
    workDir: string
    waiverSource: GateWaiverSource
    legacyFormat?: GateLegacyFormat
    /** 仅显式启用 release + repo-v1 受控路径时传入（默认不启用） */
    releaseRepoV1?: {
        enabled: true
        authorization: GateReleaseAuthorizationMetadata
    }
    failOn: GateFailOn
    codeScanningEnabled?: boolean
    tokens?: Pick<GateTokens, 'dependabot' | 'codeScanning'>
    env?: NodeJS.ProcessEnv
    fetchImpl?: typeof fetch
    sleep?: (ms: number) => Promise<void>
    apiBase?: string
    maxPages?: number
    perPage?: number
    timeoutMs?: number
    maxAttempts?: number
    retryDelayMs?: number
    baselinePath?: string
    baselineJson?: unknown
    baselineRoot?: string
    toolVersion: string
    generatedAt?: string
    commit?: string
    today?: Date
}

export interface GateRunResult {
    report: GateReportV1
    markdown: string
    exitCode: 0 | 1
}

export interface GateReconcileRunOptions extends GateCommonOptions {
    /** legacy 侧来源格式；'none' 用于无法机器回放旧台账的仓库（old manual Markdown）作为无豁免基线 */
    legacyFormat: GateLegacyFormat | 'none'
}

export interface GateReconcileRunResult {
    legacy: GateRunResult
    repoV1: GateRunResult
    reconcile: GateReconcileReport
    markdown: string
}

/** 执行一次只读 gate：采集 -> 豁免评估 -> 策略判定 -> Markdown 渲染（不写文件 / 不调用写 API）。 */
export async function runGate(options: GateRunOptions): Promise<GateRunResult> {
    const today = options.today ?? new Date()
    const releaseAuthorization = resolveReleaseAuthorization(options, today)
    const env = options.env ?? process.env
    const tokens = options.tokens ?? resolveGateTokens(env)
    const codeScanningEnabled = options.codeScanningEnabled ?? true
    const fetched = await fetchAlertsForOptions(options, tokens, codeScanningEnabled)
    const waiver = evaluateWaiverSource({
        waiverSource: options.waiverSource,
        legacyFormat: options.legacyFormat,
        workDir: options.workDir,
        repository: options.repository,
        alerts: fetched.alerts,
        today,
        profile: options.profile,
    })
    const baseline = loadBaseline(options)
    return finalizeGateRun({
        options,
        alerts: fetched.alerts,
        sources: fetched.sources,
        waiver,
        codeScanningEnabled,
        baseline,
        env,
        ...(releaseAuthorization ? { releaseAuthorization } : {}),
    })
}

/**
 * 只读等价双跑对账：同一告警快照分别按 legacy-release（或 none 基线）与 repo-v1 评估，
 * 不修改任何仓库台账、不调用写 API。release profile 的 repo-v1 侧仍要求显式受控授权元数据。
 */
export async function runGateReconcile(options: GateReconcileRunOptions): Promise<GateReconcileRunResult> {
    const today = options.today ?? new Date()
    const { legacyFormat, ...rest } = options
    const repoGateOptions: GateRunOptions = { ...rest, waiverSource: 'repo-v1' }
    const releaseAuthorization = resolveReleaseAuthorization(repoGateOptions, today)
    const env = options.env ?? process.env
    const tokens = options.tokens ?? resolveGateTokens(env)
    const codeScanningEnabled = options.codeScanningEnabled ?? true
    const fetched = await fetchAlertsForOptions(options, tokens, codeScanningEnabled)
    const baseline = loadBaseline(options)
    const legacyWaiver = legacyFormat === 'none'
        ? createEmptyWaiverEvaluation('none')
        : evaluateWaiverSource({
            waiverSource: 'legacy-release',
            legacyFormat,
            workDir: options.workDir,
            repository: options.repository,
            alerts: fetched.alerts,
            today,
            profile: options.profile,
        })
    const repoWaiver = evaluateWaiverSource({
        waiverSource: 'repo-v1',
        workDir: options.workDir,
        repository: options.repository,
        alerts: fetched.alerts,
        today,
        profile: options.profile,
    })
    const legacy = finalizeGateRun({
        options: { ...rest, waiverSource: legacyFormat === 'none' ? 'none' : 'legacy-release' },
        alerts: fetched.alerts,
        sources: fetched.sources,
        waiver: legacyWaiver,
        codeScanningEnabled,
        baseline,
        env,
    })
    const repoV1 = finalizeGateRun({
        options: repoGateOptions,
        alerts: fetched.alerts,
        sources: fetched.sources,
        waiver: repoWaiver,
        codeScanningEnabled,
        baseline,
        env,
        ...(releaseAuthorization ? { releaseAuthorization } : {}),
    })
    const reconcile = reconcileGateReports(legacy.report, repoV1.report)
    return {
        legacy,
        repoV1,
        reconcile,
        markdown: renderGateReconcileMarkdown(reconcile),
    }
}

async function fetchAlertsForOptions(
    options: GateCommonOptions,
    tokens: Pick<GateTokens, 'dependabot' | 'codeScanning'>,
    codeScanningEnabled: boolean,
): Promise<FetchGateAlertsResult> {
    return fetchGateAlerts({
        repo: options.repository,
        tokens,
        codeScanningEnabled,
        ...(options.apiBase ? { apiBase: options.apiBase } : {}),
        ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
        ...(options.sleep ? { sleep: options.sleep } : {}),
        ...(options.maxPages !== undefined ? { maxPages: options.maxPages } : {}),
        ...(options.perPage !== undefined ? { perPage: options.perPage } : {}),
        ...(options.timeoutMs !== undefined ? { timeoutMs: options.timeoutMs } : {}),
        ...(options.maxAttempts !== undefined ? { maxAttempts: options.maxAttempts } : {}),
        ...(options.retryDelayMs !== undefined ? { retryDelayMs: options.retryDelayMs } : {}),
    })
}

function loadBaseline(options: GateCommonOptions): { baselineKeys?: Set<string>, policyErrors: string[] } {
    const policyErrors: string[] = []
    let baselineKeys: Set<string> | undefined
    if (options.baselineJson !== undefined || options.baselinePath) {
        try {
            const baseline = options.baselineJson !== undefined
                ? options.baselineJson
                : readBaselineFile(options.baselinePath!, options.baselineRoot ?? options.workDir)
            baselineKeys = extractBaselineKeys(baseline)
        } catch (error) {
            policyErrors.push(`baseline invalid: ${safeSummary(error instanceof Error ? error.message : String(error))}`)
        }
    }
    return { ...(baselineKeys ? { baselineKeys } : {}), policyErrors }
}

function finalizeGateRun(input: {
    options: GateRunOptions
    alerts: FetchGateAlertsResult['alerts']
    sources: FetchGateAlertsResult['sources']
    waiver: GateWaiverEvaluation
    codeScanningEnabled: boolean
    baseline: { baselineKeys?: Set<string>, policyErrors: string[] }
    env: NodeJS.ProcessEnv
    releaseAuthorization?: GateReleaseAuthorizationRecord
}): GateRunResult {
    const { options } = input
    const generatedAt = options.generatedAt ?? new Date().toISOString()
    const commit = sanitizeCommit(options.commit ?? input.env.GITHUB_SHA)
    const policy = evaluateGatePolicy({
        profile: options.profile,
        failOn: options.failOn,
        repository: options.repository,
        generatedAt,
        toolVersion: options.toolVersion,
        ...(commit ? { commit } : {}),
        codeScanningEnabled: input.codeScanningEnabled,
        alerts: input.alerts,
        sources: input.sources,
        waiver: input.waiver,
        ...(input.baseline.baselineKeys ? { baselineKeys: input.baseline.baselineKeys } : {}),
        ...(input.releaseAuthorization ? { releaseAuthorization: input.releaseAuthorization } : {}),
        ...(input.baseline.policyErrors.length > 0 ? { policyErrors: input.baseline.policyErrors } : {}),
    })
    return {
        report: policy.report,
        markdown: renderGateMarkdown(policy.report),
        exitCode: policy.exitCode,
    }
}

function resolveReleaseAuthorization(options: GateRunOptions, today: Date): GateReleaseAuthorizationRecord | undefined {
    if (options.profile !== 'release' || options.waiverSource !== 'repo-v1') {
        if (options.releaseRepoV1?.enabled) {
            throw new Error('releaseRepoV1 is only valid with release profile and repo-v1 waiver source')
        }
        return undefined
    }
    const config = options.releaseRepoV1
    if (!config?.enabled) {
        throw new Error('release profile repo-v1 requires explicit releaseRepoV1.enabled and approval/audit metadata')
    }
    const validated = validateReleaseAuthorizationMetadata(config.authorization, { today, workDir: options.workDir })
    if (!validated.authorization) {
        throw new Error(`release repo-v1 authorization invalid: ${validated.reasons.join('; ')}`)
    }
    return {
        enabled: true,
        waiverSource: 'repo-v1',
        ...validated.authorization,
    }
}

function evaluateWaiverSource(input: {
    waiverSource: GateWaiverSource
    legacyFormat?: GateLegacyFormat
    workDir: string
    repository: string
    alerts: Parameters<typeof evaluateRepoV1Waivers>[0]['alerts']
    today: Date
    profile: GateProfile
}): GateWaiverEvaluation {
    if (input.waiverSource === 'none') {
        return createEmptyWaiverEvaluation('none')
    }
    if (input.waiverSource === 'repo-v1') {
        return evaluateRepoV1Waivers({
            workDir: input.workDir,
            repository: input.repository,
            alerts: input.alerts,
            today: input.today,
            mode: input.profile === 'release' ? 'release' : 'preview',
        })
    }
    if (!input.legacyFormat) {
        throw new Error('legacy-release requires legacyFormat')
    }
    if (input.legacyFormat !== 'dependfix-release' && input.legacyFormat !== 'momei-dual') {
        throw new Error(`unsupported legacyFormat: ${String(input.legacyFormat)}`)
    }
    return evaluateLegacyReleaseWaivers({
        format: input.legacyFormat,
        workDir: input.workDir,
        alerts: input.alerts,
        today: input.today,
    })
}

function readBaselineFile(pathValue: string, baseDir: string): unknown {
    const resolved = resolve(baseDir, pathValue)
    const text = readFileSync(resolved, 'utf8')
    return JSON.parse(text) as unknown
}

function extractBaselineKeys(value: unknown): Set<string> {
    if (!isPlainObject(value) || value.reportVersion !== 1 || !isPlainObject(value.alerts)) {
        throw new Error('baseline must be a reportVersion 1 gate report')
    }
    const keys = new Set<string>()
    for (const section of ['blocking', 'waived', 'reviewDue', 'nonBlocking'] as const) {
        const list = value.alerts[section]
        if (!Array.isArray(list)) {
            throw new Error(`baseline alerts.${section} must be an array`)
        }
        addBaselineKeys(list, keys)
    }
    if (Array.isArray(value.alerts.observed)) {
        addBaselineKeys(value.alerts.observed, keys)
    }
    return keys
}

function addBaselineKeys(list: unknown[], keys: Set<string>): void {
    for (const item of list) {
        if (!isPlainObject(item)) {
            continue
        }
        const source = item.source
        const alertNumber = item.alertNumber
        if ((source === 'dependabot' || source === 'code-scanning')
            && (typeof alertNumber === 'number' || typeof alertNumber === 'string')) {
            keys.add(`${source}:${alertNumber}`)
        }
    }
}

function sanitizeCommit(value: string | undefined): string | undefined {
    if (typeof value !== 'string') {
        return undefined
    }
    const trimmed = value.trim()
    return /^[0-9a-f]{7,40}$/i.test(trimmed) ? trimmed : undefined
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
}
