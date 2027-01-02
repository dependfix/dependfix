import type { GateAlertState, GateSeverity, GateSourceName } from '../gate/types'

export const PATROL_SCHEMA_VERSION = 1
export const PATROL_HIGH_WAIVER_REVIEW_DAYS = 60

export const PATROL_DEFAULT_OWNERS = [
    { login: 'CaoMeiYouRen', type: 'user' as const },
    { login: 'dependfix', type: 'org' as const },
]

export const PATROL_DEFAULT_KNOWN_PROJECTS = [
    'caomei-auth',
    'caomei-todo',
    'caomei-ui',
    'dependfix',
    'momei',
]

export type PatrolSource = GateSourceName
export type PatrolSeverity = GateSeverity
export type PatrolVisibility = 'public' | 'private'
export type PatrolOwnerType = 'user' | 'org'
export type PatrolRepoScope = 'alerts' | 'dependabot-only'
export type PatrolDisposition =
    | 'fix-immediate'
    | 'fix-queued'
    | 'fix-optional'
    | 'waiver-candidate'
    | 'needs-review'
    | 'waived'
    | 'observed'
    | 'record-only'
    | 'source-failure'
export type PatrolChangeKind = 'new' | 'changed' | 'unchanged' | 'closed' | 'source-failure'
export type PatrolRunStatus = 'ok' | 'partial' | 'failed'

export interface PatrolOwnerConfig {
    login: string
    type?: PatrolOwnerType
}

export interface PatrolDispatchConfig {
    gatewayUrl?: string
    timeoutMs?: number
    includeNonBlocking?: boolean
}

export interface PatrolConfig {
    owners: PatrolOwnerConfig[]
    maxAgeDays: number
    includeForks: boolean
    includeDisabled: boolean
    knownProjects: string[]
    projects: Record<string, string>
    repos?: string[]
    dispatch?: PatrolDispatchConfig
    dbPath?: string
    outputDir?: string
}

export interface PatrolRepoDescriptor {
    fullName: string
    ownerType: PatrolOwnerType
    visibility: PatrolVisibility
    archived: boolean
    disabled: boolean
    fork: boolean
    updatedAt: string
    pushedAt: string | null
    defaultBranch?: string
}

export interface PatrolSelectedRepo extends PatrolRepoDescriptor {
    scope: PatrolRepoScope
}

export interface PatrolExcludedCounts {
    archived: number
    old: number
    fork: number
    disabled: number
    notAllowed: number
}

export interface PatrolDispatchSummary {
    considered: number
    dispatched: number
    replayed: number
    wouldDispatch: number
    alreadyDispatched: number
    skippedUnmapped: number
    skippedNonBlocking: number
    failed: number
    dryRun: boolean
}

export interface PatrolPolicyDecision {
    disposition: PatrolDisposition
    blocking: boolean
    urgent: boolean
    priority: number
    importance: number
    maxAttempts: number
    waiverAllowed: boolean
    waiverReviewDays: number | null
    dispatchable: boolean
    reason: string
}

export interface PatrolMapping {
    project: string | null
    needsMapping: boolean
}

export interface PatrolDispatchSuggestion {
    project: string | null
    objective: string
    acceptance: string[]
    context_ref: string
    priority: number
    urgent: boolean
    importance: number
    priority_reason: string
    idempotency_key: string
    max_attempts: number
    deadline_minutes: number
}

export interface PatrolShadowItem {
    kind: 'alert' | 'source-failure'
    idempotencyKey: string
    repo: string
    ownerType: PatrolOwnerType
    visibility: PatrolVisibility
    scope: PatrolRepoScope
    source: PatrolSource
    alertNumber?: number
    alertId?: string
    advisoryId?: string
    packageName?: string
    ruleOrPackage?: string
    installedVersion?: string
    patchedVersionAvailable?: boolean
    manifestPath?: string
    locationPath?: string
    fingerprint: string
    severity: PatrolSeverity
    state?: GateAlertState
    change: PatrolChangeKind
    disposition: PatrolDisposition
    blocking: boolean
    needsHuman: boolean
    urgent: boolean
    priority: number
    importance: number
    maxAttempts: number
    waiverAllowed: boolean
    waiverReviewDays: number | null
    waiverId?: string
    waiverCategory?: string
    waiverExpiresAt?: string
    waiverFile?: string
    observedBasis?: string[]
    reason: string
    mapping: PatrolMapping
    dispatch: PatrolDispatchSuggestion | null
}

export interface PatrolSourceFailure {
    repo: string
    visibility: PatrolVisibility
    source: PatrolSource
    state: string
    detail: string
}

export interface PatrolRunCounts {
    reposListed: number
    reposSelected: number
    reposExcluded: number
    publicSelected: number
    privateSelected: number
    alertsOpen: number
    alertsDismissed: number
    newAlerts: number
    changedAlerts: number
    unchangedAlerts: number
    closedAlerts: number
    sourceFailures: number
    shadowItems: number
    needsMapping: number
    blockingAlerts: number
    waivedAlerts: number
    observedAlerts: number
}

export interface PatrolRunReport {
    schemaVersion: 1
    runId: string
    startedAt: string
    finishedAt: string
    status: PatrolRunStatus
    configDigest: string
    owners: PatrolOwnerConfig[]
    counts: PatrolRunCounts
    excluded: PatrolExcludedCounts
    items: PatrolShadowItem[]
    sourceFailures: PatrolSourceFailure[]
    errors: string[]
}

export interface PatrolStoredObservation {
    repo: string
    source: PatrolSource
    alertNumber: number
    alertId: string
    fingerprint: string
    severity: PatrolSeverity
    state: GateAlertState
    present: boolean
    changeKind: string
    firstSeenAt: string
    lastSeenAt: string
    firstSeenRunId: string
    lastSeenRunId: string
}

export interface PatrolStoredDispatch {
    idempotencyKey: string
    repo: string
    source: PatrolSource
    alertNumber: number | null
    project: string | null
    visibility: PatrolVisibility
    disposition: PatrolDisposition
    priority: number
    urgent: boolean
    importance: number
    maxAttempts: number
    priorityReason: string
    changeKind: string
    status: 'shadow_suggested' | 'needs_mapping' | 'dispatched' | 'dispatch_failed'
    payload: unknown
    createdAt: string
    updatedAt: string
    lastSeenRunId: string
}

export interface PatrolAuditEvent {
    id: number
    runId: string
    eventType: string
    detail: unknown
    createdAt: string
}

export interface PatrolRunRecord {
    runId: string
    startedAt: string
    finishedAt: string | null
    status: string
    configDigest: string
    summary: unknown
}

export function emptyPatrolCounts(): PatrolRunCounts {
    return {
        reposListed: 0,
        reposSelected: 0,
        reposExcluded: 0,
        publicSelected: 0,
        privateSelected: 0,
        alertsOpen: 0,
        alertsDismissed: 0,
        newAlerts: 0,
        changedAlerts: 0,
        unchangedAlerts: 0,
        closedAlerts: 0,
        sourceFailures: 0,
        shadowItems: 0,
        needsMapping: 0,
        blockingAlerts: 0,
        waivedAlerts: 0,
        observedAlerts: 0,
    }
}
