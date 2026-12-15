// workdir.ts — MCP 本地执行的隔离工作目录：在系统临时目录浅克隆目标仓库，结束后清理。
//
// 设计见 docs/design/governance/mcp-trust-observability-m81.md §3.2：
// - 仅 fix / fix-and-pr 使用隔离目录；report-only 不 clone。
// - 凭据经 git 环境配置（http.extraheader）注入，不写入 clone URL 或命令行参数。
// - 克隆失败 / 运行异常都必须清理临时目录，错误文本经脱敏后返回。
import { execFile } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { buildGitCredentialEnv, sanitizeCommandEnv, sanitizeOutput } from '@dependfix/engine'

const execFileAsync = promisify(execFile) as (
    file: string,
    args: string[],
    options: { env?: NodeJS.ProcessEnv, timeout?: number, maxBuffer?: number },
) => Promise<{ stdout: string, stderr: string }>

export const ISOLATED_WORKDIR_PREFIX = 'dependfix-mcp-'
export const CLONE_TIMEOUT_MS = 120_000

export interface IsolatedWorkspace {
    workDir: string
    cleanup: () => Promise<void>
}

export interface CloneExecOptions {
    env: NodeJS.ProcessEnv
    timeout: number
}

export type CloneExec = (
    file: string,
    args: string[],
    options: CloneExecOptions,
) => Promise<{ stdout?: string, stderr?: string }>

export interface CreateIsolatedWorkspaceOptions {
    execFileImpl?: CloneExec
    cloneUrl?: string
    tempRoot?: string
    baseEnv?: NodeJS.ProcessEnv
    timeoutMs?: number
}

const defaultExec: CloneExec = async (file, args, options) => {
    const { stdout, stderr } = await execFileAsync(file, args, {
        env: options.env,
        timeout: options.timeout,
        maxBuffer: 1024 * 1024,
    })
    return { stdout, stderr }
}

/** git 凭据经环境配置注入（http.extraheader），不写入 URL / 命令行参数。 */
export const buildCloneEnv = (
    token: string,
    baseEnv: NodeJS.ProcessEnv = sanitizeCommandEnv(process.env).env,
): NodeJS.ProcessEnv => buildGitCredentialEnv({ username: 'x-access-token', token }, baseEnv)

const extractGitFatal = (stderr: string): string | undefined => {
    const fatalLines = stderr
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => /^(fatal|error):/i.test(line))
    return fatalLines.length > 0 ? fatalLines.join('\n') : undefined
}

const formatCloneError = (error: unknown, token: string): string => {
    const record = error && typeof error === 'object'
        ? error as { stderr?: unknown, message?: unknown }
        : {}
    let raw: string
    if (typeof record.stderr === 'string' && record.stderr.trim().length > 0) {
        raw = extractGitFatal(record.stderr) ?? record.stderr.trim()
    } else {
        raw = error instanceof Error ? error.message : String(error)
    }
    const sanitized = sanitizeOutput(raw)
        .replace(/(Authorization:\s*(?:basic|token|bearer)\s+)\S+/gi, '$1***')
    return token.length > 0 ? sanitized.split(token).join('***') : sanitized
}

/** 创建隔离临时目录并把目标仓库浅克隆进去；失败时清理目录并抛结构化错误。 */
export const createIsolatedWorkspace = async (
    repo: string,
    token: string,
    options: CreateIsolatedWorkspaceOptions = {},
): Promise<IsolatedWorkspace> => {
    const root = options.tempRoot ?? tmpdir()
    const workDir = await mkdtemp(join(root, ISOLATED_WORKDIR_PREFIX))
    const cleanup = async (): Promise<void> => {
        try {
            await rm(workDir, { recursive: true, force: true, maxRetries: 2, retryDelay: 100 })
        } catch {
            // 清理失败属 best-effort，不掩盖主流程结果
        }
    }
    const cloneUrl = options.cloneUrl ?? `https://github.com/${repo}.git`
    const exec = options.execFileImpl ?? defaultExec
    try {
        await exec('git', ['clone', '--depth', '1', cloneUrl, workDir], {
            env: buildCloneEnv(token, options.baseEnv),
            timeout: options.timeoutMs ?? CLONE_TIMEOUT_MS,
        })
        return { workDir, cleanup }
    } catch (error) {
        await cleanup()
        throw new Error(`克隆目标仓库失败（${repo}）：${formatCloneError(error, token)}`)
    }
}
