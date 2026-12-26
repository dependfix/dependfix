// verification-timeouts.ts — 验证超时披露。
//
// 与 `commandOomKills`（命令级 OOM）并列但语义不同：超时属于 environment-limited，
// 不构成既有失败豁免证据；报告与平台运行详情需披露超时命令、耗时、上限与预算缺口
// （缺口 = max(0, durationMs - timeoutMs)）。从 markdown-generator.ts 拆出：
// 该文件已贴 max-lines 上限（新增本段时触顶），同时承载既有 Command OOM 段落渲染。
import type { FixAction } from './types'

/** 验证超时事实（引擎 RunResult.verificationTimeouts 与平台 summary 快照共用形状）。 */
export interface VerificationTimeoutRecord {
    repository: string
    command: string
    /** 实际耗时（毫秒；超时命令的 durationMs） */
    durationMs: number
    /** 生效的单命令超时上限（毫秒；旧结果未记录时缺省） */
    timeoutMs?: number
    /** 超出上限的耗时（毫秒）= max(0, durationMs - timeoutMs)；timeoutMs 缺省时缺省 */
    gapMs?: number
}

/** 单条命令原文上限（报告 / 快照展示用，避免超长命令文本放大载荷）。 */
const MAX_COMMAND_LENGTH = 500

/**
 * 由超时事实构造披露记录（gap 口径单点计算，报告 / 平台 / UI 同源）。
 */
export function buildVerificationTimeoutRecord(input: {
    repository: string
    command: string
    durationMs?: number
    timeoutMs?: number
}): VerificationTimeoutRecord {
    const durationMs = typeof input.durationMs === 'number' && Number.isFinite(input.durationMs) && input.durationMs >= 0
        ? Math.round(input.durationMs)
        : 0
    const timeoutMs = typeof input.timeoutMs === 'number' && Number.isFinite(input.timeoutMs) && input.timeoutMs > 0
        ? Math.round(input.timeoutMs)
        : undefined
    const repository = typeof input.repository === 'string' ? input.repository : ''
    const command = typeof input.command === 'string' ? input.command : ''
    return {
        repository,
        command: command.length > MAX_COMMAND_LENGTH ? `${command.slice(0, MAX_COMMAND_LENGTH - 1)}…` : command,
        durationMs,
        ...(timeoutMs !== undefined ? { timeoutMs, gapMs: Math.max(0, durationMs - timeoutMs) } : {}),
    }
}

/** 转义 Markdown 表格中的 `\` 与 `|` 与换行。 */
function escapeMd(text: string): string {
    return text.replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ')
}

/** 行内代码片段转义：剥离反引号（避免命令文本提前闭合代码段）。 */
function escapeCode(text: string): string {
    return escapeMd(text).replace(/`/g, '')
}

/**
 * 追加 `## Verification Timeouts` 段：因超时被终止的验证命令。
 *
 * 超时是 environment-limited（环境受限），不得渲染成既有失败豁免或验证通过；
 * 上限 / 缺口缺省（旧结果）时显示 `—`，不编造数值。
 */
export function appendVerificationTimeoutsSection(
    sections: string[],
    records: readonly VerificationTimeoutRecord[],
    total?: number,
): void {
    if (records.length === 0) {
        return
    }
    sections.push(
        '## Verification Timeouts',
        '',
        '> 下列验证命令因**超时**被终止（environment-limited）：超时不构成既有失败豁免证据，',
        '> 运行可能已完成但该命令按失败处理；预算缺口 = 最大(0, 耗时 − 上限)。',
        '',
        '| Repository | Command | Duration | Limit | Budget gap |',
        '|------------|---------|----------|-------|------------|',
    )
    for (const record of records) {
        const limit = record.timeoutMs !== undefined ? `${record.timeoutMs}ms` : '—'
        const gap = record.gapMs !== undefined ? `${record.gapMs}ms` : '—'
        sections.push(
            `| \`${escapeMd(record.repository)}\` | \`${escapeCode(record.command)}\` | ${record.durationMs}ms | ${limit} | ${gap} |`,
        )
    }
    if (typeof total === 'number' && total > records.length) {
        sections.push('', `> 另有 ${total - records.length} 条超时记录未列出（见 JSON 报告）。`)
    }
    sections.push('')
}

/**
 * 追加 `## Command OOM` 段：被 OOM 杀死的**命令**（命令级，非运行级 cgroup OOM）。
 *
 * 分层理由：运行级 `oomKilled` 由执行器 cgroup 计数得出（执行窗口内有进程被 OOM 杀），
 * 与「运行被 OOM 终止」不是同一事实；命令级 OOM 常出现在 `completed` 运行里，
 * 写成「OOM 终止」会让离线复盘误判交付结论。命令级 OOM 不改变运行失败率；
 * `preExisting` 列区分「修复前基线即 OOM」与本次改动引入，避免把既有问题算成回归。
 */
export function appendCommandOomSection(sections: string[], actions: FixAction[]): void {
    const oomActions = actions.filter((action) => action.oomKilled === true)
    if (oomActions.length === 0) {
        return
    }
    sections.push(
        '## Command OOM',
        '',
        '> 下列命令判定为**命令级 OOM**（SIGKILL / 退出码 137 / 堆错误文本）：运行终态仍可能是 `completed`，',
        '> 不得读成「运行 OOM 终止」；该命令的验证结论按失败处理，但不改变运行失败率。',
        '',
        '| Repository | Command | Pre-existing |',
        '|------------|---------|--------------|',
    )
    for (const action of oomActions) {
        sections.push(`| \`${escapeMd(action.repository)}\` | \`${escapeCode(action.target)}\` | ${action.preExisting ? 'yes' : '—'} |`)
    }
    sections.push('')
}
