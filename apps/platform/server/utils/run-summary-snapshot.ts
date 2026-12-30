// run-summary-snapshot.ts — 运行摘要快照（summaryJson）的单一构造入口。
//
// 摘要落库除了引擎的 RunSummary，还需带上「平台侧可见」的外联审计摘要：
// - `networkViolations`：被 deny-by-default 拦截的条数（引擎已写；这里兜底补齐）
// - `networkViolationTargets`：最多 20 条最小化目标（host[:port]，不含查询串），供运行详情 / 导出披露
// - `delivery`：交付的 branch / commitSha / PR（引擎自包含或平台接管写入；PR 地址仍走 runUrl 列）；无交付记录时不写
// - `deliverySkipCarriers`：基线红载体的可跳转链接（issue / 草稿 PR）；无载体时不写
// 不新增 DB 列（summary 是 JSON 快照），因此不触发 DB 契约清单变更。

import {
    buildVerificationTimeoutRecord,
    redactNetworkTarget,
    type RunResult,
    type RunSummary,
    type VerificationTimeoutRecord,
    type WaiverReport,
} from '@dependfix/core'
import { DEFAULT_EXECUTION_TIMEOUT_MS } from './execution-limits'
import { parseLogEntries } from './memory-logger'

/** 摘要里附带的外联目标（最小化：source / method / host）。 */
export interface RunSummaryNetworkTarget {
    source: string
    method: string
    target: string
}

/** 摘要里附带的交付记录（最小化：状态 / 执行方 / 分支 / 提交）。 */
export interface RunSummaryDelivery {
    status: string
    deliveredBy: string
    branch?: string
    commitSha?: string
}

/** 基线红交付载体的最小可跳转信息（运行详情链接用）。 */
export interface RunSummaryDeliverySkipCarrier {
    kind: 'issue' | 'draft-pr'
    number: number
    url: string
    repositories: string[]
}

export type RunSummarySnapshot = RunSummary & {
    networkViolationTargets?: RunSummaryNetworkTarget[]
    delivery?: RunSummaryDelivery
    deliverySkipCarriers?: RunSummaryDeliverySkipCarrier[]
    /** 告警源只读探测状态（F2）：旧 run 无此字段，按历史快照展示而非当前「未开启」 */
    alertsStatus?: RunSummaryAlertStatus[]
    /** 验证命令超时披露：命令 / 耗时 / 上限 / 预算缺口（最多 10 条） */
    verificationTimeoutRecords?: VerificationTimeoutRecord[]
    /** 运行级执行超时披露：引擎被平台超时终止、无 result 时的合成快照 */
    executionTimeout?: RunSummaryExecutionTimeout
    /** 告警豁免报告快照（additive；仅 waiverMode=report/enforce 且存在评估结果时写入） */
    waiverReport?: WaiverReport
}

/** 运行级执行超时披露（`execution_timeout`，引擎无 result 时的合成摘要；不伪造告警计数）。 */
export interface RunSummaryExecutionTimeout {
    code: 'execution_timeout'
    /** 执行上限（毫秒；run 的 executionTimeoutMs，缺省回退全局默认 30 分钟） */
    limitMs: number
    /** 实际运行耗时（毫秒；startedAt → finishedAt，无法计算时为 null） */
    durationMs: number | null
    /** 超出上限的耗时（毫秒）= max(0, durationMs - limitMs)；无法计算时为 null */
    gapMs: number | null
    /** 被中断时正在运行的验证命令（从日志 `[verify]` 行还原；无法确定时为 null） */
    command: string | null
    /** 该命令的生效超时上限（毫秒；日志未记录时为 null） */
    commandTimeoutMs: number | null
    /** 该命令所属阶段（baseline / verify / quick-verify / install-probe；日志未记录时为 null） */
    phase: string | null
}

/** 平台运行详情展示的告警源状态（不含原始 message / token / 路径细节） */
export interface RunSummaryAlertStatus {
    repository: string
    source: string
    status: string
    probedAt: string | null
    probeSource: string | null
}

/** 单次运行最多落库的外联目标条数（详情 / 导出的展示上限，完整列表仍在报告 JSON）。 */
const MAX_TARGETS = 20

/**
 * 构造落库的 summary 快照。
 *
 * 无违规时原样返回引擎摘要；有违规时补齐计数与最小化目标列表。
 */
export function buildRunSummarySnapshot(
    result: Pick<RunResult, 'summary' | 'networkViolations' | 'delivery' | 'deliverySkips' | 'alertsDisabled' | 'verificationTimeouts' | 'waiverReport'>,
): RunSummarySnapshot {
    const violations = result.networkViolations ?? []
    const timeoutRecords: VerificationTimeoutRecord[] = []
    for (const raw of Array.isArray(result.verificationTimeouts) ? result.verificationTimeouts : []) {
        if (!raw || typeof raw !== 'object') {
            continue
        }
        const record = buildVerificationTimeoutRecord(raw as VerificationTimeoutRecord)
        if (!record.repository || !record.command) {
            continue
        }
        timeoutRecords.push(record)
        if (timeoutRecords.length >= 10) {
            break
        }
    }
    const alertsStatus: RunSummaryAlertStatus[] = (result.alertsDisabled ?? []).slice(0, 20).map((record) => ({
        repository: record.repository,
        source: record.source,
        status: record.status ?? 'historical',
        probedAt: record.probedAt ?? null,
        probeSource: record.probeSource ?? null,
    }))
    const delivery = result.delivery
        ? {
            status: result.delivery.status,
            deliveredBy: result.delivery.deliveredBy,
            ...(result.delivery.branch ? { branch: result.delivery.branch } : {}),
            ...(result.delivery.commitSha ? { commitSha: result.delivery.commitSha } : {}),
        }
        : undefined
    const deliverySkipCarriers: RunSummaryDeliverySkipCarrier[] = []
    for (const record of result.deliverySkips ?? []) {
        const { issue, draftPr } = record.carrier
        if (issue) {
            deliverySkipCarriers.push({
                kind: 'issue',
                number: issue.number,
                url: issue.htmlUrl,
                repositories: [...record.repositories],
            })
        } else if (draftPr) {
            deliverySkipCarriers.push({
                kind: 'draft-pr',
                number: draftPr.number,
                url: draftPr.htmlUrl,
                repositories: [...record.repositories],
            })
        }
    }
    if (violations.length === 0 && !delivery && deliverySkipCarriers.length === 0
        && alertsStatus.length === 0 && timeoutRecords.length === 0 && !result.waiverReport) {
        return result.summary
    }
    return {
        ...result.summary,
        ...(alertsStatus.length > 0 && { alertsStatus }),
        ...(timeoutRecords.length > 0 && { verificationTimeoutRecords: timeoutRecords }),
        ...(violations.length > 0 && {
            networkViolations: violations.length,
            networkViolationTargets: violations.slice(0, MAX_TARGETS).map((entry) => ({
                source: entry.source,
                method: entry.method,
                target: redactNetworkTarget(entry.target),
            })),
        }),
        ...(delivery && { delivery }),
        ...(deliverySkipCarriers.length > 0 && { deliverySkipCarriers }),
        ...(result.waiverReport && { waiverReport: result.waiverReport }),
    }
}

/** `[verify] <repo>: running "<command>" (timeout <N>ms, phase=<phase>)` 日志行（单点格式，见引擎 verification-command-log.ts） */
const VERIFY_RUNNING_PATTERN = /^\[verify\] .+?: running "(.*)" \(timeout (\d+)ms, phase=([a-z-]+)\)$/
/** `[verify] <repo>: finished "<command>" (exit <code>[, timed out], phase=<phase>)` */
const VERIFY_FINISHED_PATTERN = /^\[verify\] .+?: finished ".*" \(exit -?\d+(?:, timed out)?, phase=([a-z-]+)\)$/
const MAX_DISCLOSED_COMMAND_LENGTH = 500

/** 命令文本展示截断（与 buildVerificationTimeoutRecord 同口径）。 */
function capCommand(command: string): string {
    return command.length > MAX_DISCLOSED_COMMAND_LENGTH
        ? `${command.slice(0, MAX_DISCLOSED_COMMAND_LENGTH - 1)}…`
        : command
}

/**
 * 取日志条目的可解析消息文本：container 的 MemoryLogger 直接存 message；
 * sandbox 的 `buildLogsJson` 把 CLI 非 TTY JSON 行包装为整行 message，这里解包
 * JSON 载荷的 `message` 字段（解析失败按原文处理）。
 */
function resolveLogMessage(message: string): string {
    const trimmed = message.trim()
    if (!trimmed.startsWith('{')) {
        return message
    }
    try {
        const parsed = JSON.parse(trimmed) as { message?: unknown }
        return typeof parsed.message === 'string' ? parsed.message : message
    } catch {
        return message
    }
}

/** 运行级超时时正在执行的验证命令（从 `[verify]` 日志还原）。 */
export interface LastVerificationCommand {
    command: string
    timeoutMs: number
    phase: string | null
}

/**
 * 反向扫描执行日志，返回被中断时仍在运行的验证命令。
 *
 * 规则：取最后一条 `[verify]` 行——若是 `running` 即返回（无配对 finished 说明
 * 命令未走完，符合运行级超时现场）；若是 `finished` 说明最后一条命令已结束，
 * 返回 null（不把已完成命令误报为在跑命令）。同一条消息重复 / 脏数据按不匹配忽略。
 */
export function extractLastRunningVerificationCommand(
    logsJson: string | null | undefined,
): LastVerificationCommand | null {
    for (const entry of parseLogEntries(logsJson).slice().reverse()) {
        const message = resolveLogMessage(entry.message)
        if (!message.startsWith('[verify]')) {
            continue
        }
        const running = VERIFY_RUNNING_PATTERN.exec(message)
        if (running) {
            const command = running[1]?.trim()
            const timeoutMs = Number(running[2])
            if (!command || !Number.isFinite(timeoutMs) || timeoutMs <= 0) {
                return null
            }
            return { command, timeoutMs, phase: running[3] ?? null }
        }
        if (VERIFY_FINISHED_PATTERN.test(message)) {
            return null
        }
    }
    return null
}

/** 时间值（Date / ISO 字符串 / 毫秒）→ epoch 毫秒；无效返回 undefined。 */
function toEpochMs(value: Date | string | number | null | undefined): number | undefined {
    if (value === null || value === undefined) {
        return undefined
    }
    const ms = value instanceof Date ? value.getTime() : new Date(value).getTime()
    return Number.isFinite(ms) ? ms : undefined
}

/**
 * 构造运行级执行超时（`execution_timeout`）的合成摘要快照。
 *
 * 引擎被平台超时终止时没有 `RunResult`，历史实现留下 `summaryJson = null`（结果完全空白）。
 * 本函数用 run 自身事实（执行上限列 + startedAt / finishedAt + 执行日志里的最后一条
 * running 验证命令）拼出可读披露；**不伪造 alertsFound / verificationsPassed 等业务计数**。
 */
export function buildExecutionTimeoutSummary(input: {
    executionTimeoutMs?: number | null
    startedAt?: Date | string | null
    finishedAt?: Date | string | null
    logsJson?: string | null
}): { executionTimeout: RunSummaryExecutionTimeout } {
    const requestedLimit = input.executionTimeoutMs
    const limitMs = typeof requestedLimit === 'number' && Number.isFinite(requestedLimit) && requestedLimit > 0
        ? requestedLimit
        : DEFAULT_EXECUTION_TIMEOUT_MS
    const started = toEpochMs(input.startedAt)
    const finished = toEpochMs(input.finishedAt)
    const durationMs = started !== undefined && finished !== undefined && finished >= started
        ? finished - started
        : null
    const gapMs = durationMs !== null ? Math.max(0, durationMs - limitMs) : null
    const running = extractLastRunningVerificationCommand(input.logsJson)
    const executionTimeout: RunSummaryExecutionTimeout = {
        code: 'execution_timeout',
        limitMs,
        durationMs,
        gapMs,
        command: running ? capCommand(running.command) : null,
        commandTimeoutMs: running?.timeoutMs ?? null,
        phase: running?.phase ?? null,
    }
    return { executionTimeout }
}
