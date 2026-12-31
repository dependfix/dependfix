import { createHash } from 'node:crypto'
import type { GateAlert } from '../gate/types'
import {
    PATROL_HIGH_WAIVER_REVIEW_DAYS,
    type PatrolConfig,
    type PatrolPolicyDecision,
    type PatrolSeverity,
    type PatrolSource,
} from './types'

export function sha256(value: string): string {
    return createHash('sha256').update(value).digest('hex')
}

/**
 * 告警内容指纹：包含仓库、来源、编号、状态、严重级与定位/版本字段，
 * 不含拉取时间与展示摘要，保证同一告警跨运行稳定、实质变化才改变。
 */
export function alertFingerprint(repo: string, alert: GateAlert): string {
    const payload = [
        repo,
        alert.source,
        alert.alertNumber,
        alert.state,
        alert.severity,
        alert.id,
        alert.advisoryId ?? '',
        alert.ruleId ?? '',
        alert.packageName ?? '',
        alert.packageEcosystem ?? '',
        alert.manifestPath ?? '',
        alert.locationPath ?? '',
        alert.installedVersion ?? '',
        alert.patchedVersionAvailable === undefined ? 'unknown' : String(alert.patchedVersionAvailable),
        alert.dismissedReason ?? '',
        alert.url ?? '',
    ]
    return sha256(JSON.stringify(payload))
}

export function alertIdempotencyKey(repo: string, source: PatrolSource, fingerprint: string): string {
    return `patrol:${repo}:${source}:${fingerprint.slice(0, 16)}`
}

export function sourceFailureFingerprint(repo: string, source: PatrolSource, state: string): string {
    return sha256(JSON.stringify([repo, source, 'source-failure', state]))
}

export function sourceFailureIdempotencyKey(repo: string, source: PatrolSource, state: string): string {
    const safeState = state.replace(/[^a-zA-Z0-9-]/g, '-').slice(0, 32) || 'unknown'
    return `patrol:${repo}:${source}:source-failure:${safeState}`
}

/**
 * 统一严重级策略：
 * - Critical 必须立即修复、禁止 waiver（仅真正修复或证据充分的误报复核）；
 * - High 应修复；仅 Dependabot 明确无修复版本时可登记临时 waiver 候选（60 天复核、需人工确认）；
 * - Medium / Low 能修则修，不阻塞、不默认 waiver；
 * - Unknown / 源失败不得当作无告警，进入人工研判/重试，禁止豁免与静默忽略。
 */
export function evaluateAlertPolicy(alert: GateAlert): PatrolPolicyDecision {
    if (alert.state === 'dismissed') {
        if (alert.severity === 'critical') {
            return {
                disposition: 'needs-review',
                blocking: true,
                urgent: false,
                priority: 0,
                importance: 9,
                maxAttempts: 2,
                waiverAllowed: false,
                waiverReviewDays: null,
                dispatchable: true,
                reason: 'dismissed critical alert requires evidence review; waivers are forbidden',
            }
        }
        if (alert.severity === 'high') {
            return {
                disposition: 'needs-review',
                blocking: true,
                urgent: false,
                priority: 0,
                importance: 7,
                maxAttempts: 2,
                waiverAllowed: false,
                waiverReviewDays: null,
                dispatchable: true,
                reason: 'dismissed high alert requires evidence review; do not silently waive while a fix may exist',
            }
        }
        return {
            disposition: 'record-only',
            blocking: false,
            urgent: false,
            priority: 0,
            importance: 0,
            maxAttempts: 0,
            waiverAllowed: false,
            waiverReviewDays: null,
            dispatchable: false,
            reason: 'dismissed alert recorded for state diff only',
        }
    }

    switch (alert.severity) {
        case 'critical':
            return {
                disposition: 'fix-immediate',
                blocking: true,
                urgent: true,
                priority: 0,
                importance: 10,
                maxAttempts: 2,
                waiverAllowed: false,
                waiverReviewDays: null,
                dispatchable: true,
                reason: 'critical open alert must be fixed immediately; waivers are forbidden',
            }
        case 'high':
            if (alert.source === 'dependabot' && alert.patchedVersionAvailable === false) {
                return {
                    disposition: 'waiver-candidate',
                    blocking: true,
                    urgent: false,
                    priority: 0,
                    importance: 7,
                    maxAttempts: 2,
                    waiverAllowed: true,
                    waiverReviewDays: PATROL_HIGH_WAIVER_REVIEW_DAYS,
                    dispatchable: true,
                    reason: 'high open alert has no available patch; temporary waiver candidate (60-day review, human confirmation required)',
                }
            }
            return {
                disposition: 'fix-queued',
                blocking: true,
                urgent: false,
                priority: 0,
                importance: 7,
                maxAttempts: 2,
                waiverAllowed: false,
                waiverReviewDays: null,
                dispatchable: true,
                reason: 'high open alert should be fixed; do not waive while a fix is available',
            }
        case 'medium':
            return {
                disposition: 'fix-optional',
                blocking: false,
                urgent: false,
                priority: 0,
                importance: 4,
                maxAttempts: 1,
                waiverAllowed: false,
                waiverReviewDays: null,
                dispatchable: true,
                reason: 'medium open alert: fix when feasible; otherwise record without blocking',
            }
        case 'low':
            return {
                disposition: 'fix-optional',
                blocking: false,
                urgent: false,
                priority: 0,
                importance: 2,
                maxAttempts: 1,
                waiverAllowed: false,
                waiverReviewDays: null,
                dispatchable: true,
                reason: 'low open alert: fix when feasible; otherwise record without blocking',
            }
        default:
            return {
                disposition: 'needs-review',
                blocking: true,
                urgent: false,
                priority: 0,
                importance: 8,
                maxAttempts: 2,
                waiverAllowed: false,
                waiverReviewDays: null,
                dispatchable: true,
                reason: 'unknown severity: treat as unassessed and require manual triage',
            }
    }
}

export function evaluateSourceFailurePolicy(source: PatrolSource, state: string): PatrolPolicyDecision {
    return {
        disposition: 'source-failure',
        blocking: true,
        urgent: false,
        priority: 0,
        importance: 8,
        maxAttempts: 2,
        waiverAllowed: false,
        waiverReviewDays: null,
        dispatchable: false,
        reason: `${source} source failed (${state}); retry or confirm manually; failures are never treated as zero alerts`,
    }
}

export function severityRank(severity: PatrolSeverity): number {
    switch (severity) {
        case 'critical':
            return 4
        case 'high':
            return 3
        case 'medium':
            return 2
        case 'low':
            return 1
        default:
            return 0
    }
}

export function patrolConfigDigest(config: PatrolConfig): string {
    const sortedProjects = Object.fromEntries(
        Object.entries(config.projects).sort(([a], [b]) => a.localeCompare(b)),
    )
    const canonical = {
        owners: config.owners.map((owner) => ({ login: owner.login, type: owner.type ?? null })),
        maxAgeDays: config.maxAgeDays,
        includeForks: config.includeForks,
        includeDisabled: config.includeDisabled,
        knownProjects: [...config.knownProjects].sort(),
        projects: sortedProjects,
        repos: config.repos ? [...config.repos].map((repo) => repo.toLowerCase()).sort() : null,
        dispatch: config.dispatch
            ? {
                gatewayUrl: config.dispatch.gatewayUrl ?? null,
                timeoutMs: config.dispatch.timeoutMs ?? null,
                includeNonBlocking: config.dispatch.includeNonBlocking ?? false,
            }
            : null,
    }
    return sha256(JSON.stringify(canonical))
}
