import type { PatrolStore } from './store'
import type {
    PatrolDispatchSuggestion,
    PatrolDispatchSummary,
    PatrolRunReport,
} from './types'

export interface PatrolDispatchOptions {
    gatewayUrl: string
    token?: string
    timeoutMs?: number
    includeNonBlocking?: boolean
    allowedProjects?: string[]
    dryRun?: boolean
    now?: () => Date
    fetchImpl?: typeof fetch
}

interface GatewayDispatchResponse {
    ok?: unknown
    task_id?: unknown
    status?: unknown
    replayed?: unknown
    error?: {
        code?: unknown
        message?: unknown
    }
}

/**
 * 解析 local-super-agent 派发凭据（仅内存使用，不打印/不落盘）。
 * 优先级：LOCAL_SUPER_AGENT_TOKEN → GATEWAY_TOKEN → GATEWAY_SUPERVISOR_TOKEN。
 */
export function resolveDispatchToken(env: NodeJS.ProcessEnv = process.env): string | undefined {
    for (const key of ['LOCAL_SUPER_AGENT_TOKEN', 'GATEWAY_SUPERVISOR_TOKEN', 'GATEWAY_TOKEN'] as const) {
        const value = env[key]?.trim()
        if (value) {
            return value
        }
    }
    return undefined
}

/**
 * 移除 URL 末尾的全部 `/`，保持与 `replace(/\/+$/, '')` 相同的语义。
 * 使用线性循环避免多项式回溯正则（Code Scanning js/polynomial-redos）。
 */
export function stripTrailingSlashes(value: string): string {
    let end = value.length
    while (end > 0 && value.charCodeAt(end - 1) === 47) {
        end -= 1
    }
    return value.slice(0, end)
}

export async function dispatchPatrolItems(
    report: PatrolRunReport,
    store: PatrolStore,
    options: PatrolDispatchOptions,
): Promise<PatrolDispatchSummary> {
    const summary: PatrolDispatchSummary = {
        considered: 0,
        dispatched: 0,
        replayed: 0,
        wouldDispatch: 0,
        alreadyDispatched: 0,
        skippedUnmapped: 0,
        skippedNonBlocking: 0,
        failed: 0,
        dryRun: Boolean(options.dryRun),
    }
    const baseUrl = stripTrailingSlashes(options.gatewayUrl)
    const fetchImpl = options.fetchImpl ?? fetch
    const now = options.now ?? (() => new Date())
    const timeoutMs = options.timeoutMs ?? 15_000

    for (const item of report.items) {
        if (item.kind !== 'alert' || !item.dispatch) {
            continue
        }
        if (!item.blocking && !options.includeNonBlocking) {
            summary.skippedNonBlocking += 1
            continue
        }
        const project = item.dispatch.project
        if (!project || !isAllowedProject(project, options.allowedProjects)) {
            summary.skippedUnmapped += 1
            continue
        }
        summary.considered += 1
        const record = store.getDispatchRecord(item.idempotencyKey)
        if (record?.status === 'dispatched' && record.project === project) {
            summary.alreadyDispatched += 1
            continue
        }
        if (options.dryRun) {
            summary.wouldDispatch += 1
            continue
        }

        const payload = buildDispatchPayload(item.dispatch)
        try {
            const response = await fetchImpl(`${baseUrl}/api/v1/dispatch`, {
                method: 'POST',
                headers: {
                    'content-type': 'application/json',
                    ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
                },
                body: JSON.stringify(payload),
                signal: AbortSignal.timeout(timeoutMs),
            })
            const raw = await response.text()
            const parsed = parseJsonObject(raw)
            if (!response.ok || parsed?.ok !== true || typeof parsed.task_id !== 'string' || !parsed.task_id) {
                throw new Error(describeGatewayFailure(response.status, parsed))
            }
            const at = now().toISOString()
            store.updateDispatchStatus(item.idempotencyKey, 'dispatched', at)
            store.addAuditEvent(report.runId, 'dispatch_sent', {
                idempotencyKey: item.idempotencyKey,
                taskId: parsed.task_id,
                status: typeof parsed.status === 'string' ? parsed.status : 'unknown',
                replayed: parsed.replayed === true,
            }, at)
            if (parsed.replayed === true) {
                summary.replayed += 1
            } else {
                summary.dispatched += 1
            }
        } catch (error: unknown) {
            const at = now().toISOString()
            const message = sanitizeError(error, options.token)
            store.updateDispatchStatus(item.idempotencyKey, 'dispatch_failed', at)
            store.addAuditEvent(report.runId, 'dispatch_failed', {
                idempotencyKey: item.idempotencyKey,
                error: message,
            }, at)
            summary.failed += 1
        }
    }

    return summary
}

function isAllowedProject(project: string, allowedProjects: string[] | undefined): boolean {
    if (!allowedProjects) {
        return true
    }
    const wanted = project.toLowerCase()
    return allowedProjects.some((candidate) => candidate.toLowerCase() === wanted)
}

function buildDispatchPayload(suggestion: PatrolDispatchSuggestion): Record<string, unknown> {
    const payload: Record<string, unknown> = {
        project: suggestion.project,
        objective: suggestion.objective,
        acceptance: suggestion.acceptance,
        context_ref: suggestion.context_ref,
        priority: suggestion.priority,
        urgent: suggestion.urgent,
        importance: suggestion.importance,
        priority_reason: suggestion.priority_reason,
        idempotency_key: suggestion.idempotency_key,
        max_attempts: suggestion.max_attempts,
    }
    if (suggestion.deadline_minutes > 0) {
        payload.deadline_minutes = suggestion.deadline_minutes
    }
    return payload
}

function parseJsonObject(raw: string): GatewayDispatchResponse | null {
    try {
        const parsed: unknown = JSON.parse(raw)
        return parsed && typeof parsed === 'object' ? parsed as GatewayDispatchResponse : null
    } catch {
        return null
    }
}

function describeGatewayFailure(status: number, parsed: GatewayDispatchResponse | null): string {
    const code = typeof parsed?.error?.code === 'string' ? parsed.error.code : null
    const message = typeof parsed?.error?.message === 'string' ? parsed.error.message : null
    const parts = [`gateway HTTP ${status}`]
    if (code) {
        parts.push(code)
    }
    if (message) {
        parts.push(message.slice(0, 200))
    }
    return parts.join(': ')
}

function sanitizeError(error: unknown, token: string | undefined): string {
    const message = error instanceof Error ? error.message : String(error)
    const redacted = token ? message.split(token).join('[redacted]') : message
    return redacted.slice(0, 300)
}
