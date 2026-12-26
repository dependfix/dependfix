import type { Octokit } from '@octokit/rest'
import type { AlertStatusState } from '@dependfix/core'

/** 状态探测结果（只读；不修改任何告警 / 仓库设置） */
export interface AlertStatusProbeResult {
    status: AlertStatusState
    probedAt: string
    probeSource: 'vulnerability-alerts' | 'github-403-message' | 'config' | 'probe-error'
}

export interface AlertStatusProbeInput {
    source: string
    tokenConfigured: boolean
    /** 探测端点 HTTP 状态（成功响应） */
    httpStatus?: number | null
    /** 探测失败时的 HTTP 状态（RequestError.status） */
    errorStatus?: number | null
}

/**
 * 把告警源 403 / 只读探测结果归为四态 + enabled/unknown：
 * - 未配置 token → not-configured
 * - Dependabot：`GET /repos/{owner}/{repo}/vulnerability-alerts` 204/200 → enabled；
 *   404 → disabled（实际未开启）；401/403 → permission-denied（不推断为未开启）；
 *   其它错误 → unknown
 * - 其它源无只读状态端点：沿用 403 文案归类，标 github-403-message
 */
export const classifyAlertStatusProbe = (input: AlertStatusProbeInput): AlertStatusProbeResult['status'] => {
    if (!input.tokenConfigured) {
        return 'not-configured'
    }
    if (input.source !== 'dependabot') {
        return 'disabled'
    }
    if (input.httpStatus === 204 || input.httpStatus === 200) {
        return 'enabled'
    }
    if (input.httpStatus === 404 || input.errorStatus === 404) {
        return 'disabled'
    }
    if (input.httpStatus === 401 || input.httpStatus === 403 || input.errorStatus === 401 || input.errorStatus === 403) {
        return 'permission-denied'
    }
    return 'unknown'
}

const probeSourceFor = (input: Pick<AlertStatusProbeInput, 'source' | 'tokenConfigured'> & {
    errorOnly: boolean
}): AlertStatusProbeResult['probeSource'] => {
    if (!input.tokenConfigured) {
        return 'config'
    }
    if (input.source !== 'dependabot') {
        return 'github-403-message'
    }
    return input.errorOnly ? 'probe-error' : 'vulnerability-alerts'
}

/**
 * 只读探测 Dependabot 告警启用状态（`GET /repos/{owner}/{repo}/vulnerability-alerts`，5s 超时）。
 * 不调用任何写 API、不修改仓库设置。网络 / 权限 / 端点错误不阻塞主流程，返回 unknown 或 permission-denied。
 */
export const probeAlertStatus = async (params: {
    client: Octokit | null
    owner: string
    repo: string
    source: string
    tokenConfigured: boolean
    now?: Date
}): Promise<AlertStatusProbeResult> => {
    const probedAt = (params.now ?? new Date()).toISOString()
    if (!params.tokenConfigured || !params.client || params.source !== 'dependabot' || !params.owner || !params.repo) {
        const status = classifyAlertStatusProbe({
            source: params.source,
            tokenConfigured: params.tokenConfigured,
        })
        return {
            status,
            probedAt,
            probeSource: probeSourceFor({ source: params.source, tokenConfigured: params.tokenConfigured, errorOnly: false }),
        }
    }
    try {
        const response = await params.client.request('GET /repos/{owner}/{repo}/vulnerability-alerts', {
            owner: params.owner,
            repo: params.repo,
            request: { signal: AbortSignal.timeout(5_000) },
        })
        return {
            status: classifyAlertStatusProbe({
                source: params.source,
                tokenConfigured: true,
                httpStatus: response.status,
            }),
            probedAt,
            probeSource: probeSourceFor({ source: params.source, tokenConfigured: true, errorOnly: false }),
        }
    } catch (error) {
        const status = typeof (error as { status?: unknown }).status === 'number'
            ? (error as { status: number }).status
            : null
        return {
            status: classifyAlertStatusProbe({
                source: params.source,
                tokenConfigured: true,
                errorStatus: status,
            }),
            probedAt,
            probeSource: probeSourceFor({ source: params.source, tokenConfigured: true, errorOnly: status === null }),
        }
    }
}
