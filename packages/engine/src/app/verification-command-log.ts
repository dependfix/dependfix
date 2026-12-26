// verification-command-log.ts — 验证命令开始 / 结束的统一日志留痕。
//
// 运行级超时（execution_timeout）时引擎没有结果可返回，平台只能从执行日志还原
// 「被中断时正在跑哪条验证命令、其超时上限是多少」。日志格式由本模块单点产出，
// 平台解析器（run-summary-snapshot.ts）按同一格式反向定位最后一条未结束的 running 行。
import type { Logger } from '@dependfix/core'

/** 验证命令日志阶段：基线 / 终验 / 逐包快速验证 / 安装复检。 */

/** 日志中命令文本上限（单行化后截断，避免日志放大与换行破坏解析）。 */
const MAX_LOGGED_COMMAND_LENGTH = 500

/** 单行化并截断命令文本：换行折叠为空格，超长截断加省略号。 */
function sanitizeCommandForLog(command: string): string {
    const singleLine = command.replace(/[\r\n]+/g, ' ').trim()
    return singleLine.length > MAX_LOGGED_COMMAND_LENGTH
        ? `${singleLine.slice(0, MAX_LOGGED_COMMAND_LENGTH - 1)}…`
        : singleLine
}
export type VerificationCommandPhase = 'baseline' | 'verify' | 'quick-verify' | 'install-probe'

/** 验证命令开始 / 结束日志回调（与 `runVerification` 的 onCommandStart / onCommandEnd 对齐）。 */
export interface VerificationCommandLog {
    onCommandStart: (command: string, timeoutMs: number) => void
    onCommandEnd: (event: { command: string, timeoutMs: number, exitCode: number, timedOut: boolean }) => void
}

/**
 * 构造验证命令留痕回调：`[verify]` 行同时记录命令、超时上限与阶段。
 *
 * 命令 / 上限同源（来自实际传给执行器的 timeoutMs）；结束行与开始行成对，
 * 平台解析时若最后一条是 finished 则不把已完成命令误报为在跑命令。
 */
export function createVerificationCommandLog(
    logger: Pick<Logger, 'info'>,
    repo: string,
    phase: VerificationCommandPhase,
): VerificationCommandLog {
    return {
        onCommandStart: (command, timeoutMs) => {
            logger.info(`[verify] ${repo}: running "${sanitizeCommandForLog(command)}" (timeout ${timeoutMs}ms, phase=${phase})`)
        },
        onCommandEnd: (event) => {
            logger.info(
                `[verify] ${repo}: finished "${sanitizeCommandForLog(event.command)}" (exit ${event.exitCode}`
                + `${event.timedOut ? ', timed out' : ''}, phase=${phase})`,
            )
        },
    }
}
