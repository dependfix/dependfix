import type { GateTokens } from './types'

/**
 * gate 读取 token 的环境变量优先级（仅读 env，不接受命令行参数，避免进程列表泄漏）。
 *
 * Dependabot alerts（需要 PAT / fine-grained `Dependabot alerts: read`，Actions 的 GITHUB_TOKEN 恒 403）：
 *   DEPENDFIX_ALERTS_TOKEN（首选）> ALERTS_TOKEN > DEPENDABOT_ALERTS_TOKEN > DEPENDABOT_TOKEN
 *   > SECURITY_ALERTS_TOKEN > GH_PAT > DEPENDFIX_GITHUB_TOKEN > GH_TOKEN > GITHUB_TOKEN
 *
 * Code Scanning alerts（按现有发布门禁：Actions 用 GITHUB_TOKEN + security-events: read）：
 *   CODE_SCANNING_TOKEN > SECURITY_ALERTS_TOKEN > Actions 下的 GITHUB_TOKEN
 *   > GH_PAT > GH_TOKEN > GITHUB_TOKEN
 */
export const DEPENDABOT_TOKEN_ENV_ORDER = [
    'DEPENDFIX_ALERTS_TOKEN',
    'ALERTS_TOKEN',
    'DEPENDABOT_ALERTS_TOKEN',
    'DEPENDABOT_TOKEN',
    'SECURITY_ALERTS_TOKEN',
    'GH_PAT',
    'DEPENDFIX_GITHUB_TOKEN',
    'GH_TOKEN',
    'GITHUB_TOKEN',
] as const

export function resolveGateTokens(env: NodeJS.ProcessEnv = process.env): GateTokens {
    const dependabot = resolveFirst(env, DEPENDABOT_TOKEN_ENV_ORDER)
    const codeScanningOrder: readonly string[] = [
        'CODE_SCANNING_TOKEN',
        'SECURITY_ALERTS_TOKEN',
        ...(env.GITHUB_ACTIONS === 'true' ? ['GITHUB_TOKEN'] : []),
        'GH_PAT',
        'GH_TOKEN',
        'GITHUB_TOKEN',
    ]
    const codeScanning = resolveFirst(env, codeScanningOrder)
    return {
        dependabot: dependabot.value,
        codeScanning: codeScanning.value,
        ...(dependabot.name ? { dependabotSource: dependabot.name } : {}),
        ...(codeScanning.name ? { codeScanningSource: codeScanning.name } : {}),
    }
}

function resolveFirst(env: NodeJS.ProcessEnv, names: readonly string[]): { value: string, name?: string } {
    for (const name of names) {
        const value = env[name]
        if (typeof value === 'string' && value.trim() !== '') {
            return { value: value.trim(), name }
        }
    }
    return { value: '' }
}
