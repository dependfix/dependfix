import type { WaiverCategory, WaiverEntry } from '@dependfix/core'
import {
    hasRiskKeyDeep,
    hasSecretPattern,
    ID_PATTERN,
    isPlainObject,
    RISK_KEYS,
    validateCategory,
    validateCompensatingControls,
    validateDates,
    validateStringField,
    validateText,
    validateTicket,
    validateWaiverEntry,
} from './validate'

const CODE_SCANNING_ALLOWED_KEYS = new Set([
    'source', 'id', 'ruleId', 'location', 'alertNumber', 'category', 'reason',
    'compensatingControls', 'owner', 'ticket', 'approvedBy', 'approvedAt', 'reviewBy', 'expiresAt',
])
const CODE_SCANNING_REQUIRED_KEYS = [
    'source', 'id', 'ruleId', 'location', 'category', 'reason',
    'owner', 'ticket', 'approvedBy', 'approvedAt', 'reviewBy', 'expiresAt',
] as const
const RULE_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._/-]{1,127}$/
const LOCATION_PATTERN = /^[A-Za-z0-9._@+/-]{1,255}$/

export interface CodeScanningWaiverEntry {
    source: 'code-scanning'
    id: string
    ruleId: string
    location: string
    alertNumber?: number
    category: WaiverCategory
    reason: string
    compensatingControls?: string[]
    owner: string
    ticket: string
    approvedBy: string
    approvedAt: string
    reviewBy: string
    expiresAt: string
}

export type RepoV1WaiverEntry = (WaiverEntry & { source: 'dependabot' }) | CodeScanningWaiverEntry

export interface RepoV1EntryValidationResult {
    entry?: RepoV1WaiverEntry
    reasons: string[]
}

/** 校验 v0.2（schemaVersion 2）单条豁免：按 source 分派 Dependabot / Code Scanning 规则。 */
export function validateRepoV1V2Entry(raw: unknown, index: number): RepoV1EntryValidationResult {
    if (!isPlainObject(raw)) {
        return { reasons: ['entry must be an object'] }
    }
    if (hasRiskKeyDeep(raw)) {
        return { reasons: ['forbidden prototype key'] }
    }
    const source = raw.source
    if (source === 'dependabot') {
        const rest: Record<string, unknown> = {}
        for (const [key, value] of Object.entries(raw)) {
            if (key !== 'source') {
                rest[key] = value
            }
        }
        const result = validateWaiverEntry(rest, index)
        if (!result.entry) {
            return { reasons: result.reasons }
        }
        return { entry: { ...result.entry, source: 'dependabot' }, reasons: [] }
    }
    if (source === 'code-scanning') {
        return validateCodeScanningEntry(raw)
    }
    return { reasons: ['source must be dependabot or code-scanning'] }
}

function validateCodeScanningEntry(raw: Record<string, unknown>): RepoV1EntryValidationResult {
    const reasons: string[] = []
    const unknownKeys = Object.keys(raw).filter((key) => !CODE_SCANNING_ALLOWED_KEYS.has(key))
    if (unknownKeys.length > 0) {
        reasons.push('unknown field')
    }
    for (const key of CODE_SCANNING_REQUIRED_KEYS) {
        if (!Object.hasOwn(raw, key) || raw[key] === undefined) {
            reasons.push(`missing ${key}`)
        }
    }
    const id = validateStringField(raw.id, { minLength: 1, maxLength: 100, pattern: ID_PATTERN }, reasons)
    if (id && RISK_KEYS.has(id)) {
        reasons.push('id forbidden value')
    }
    const ruleId = validateStringField(raw.ruleId, { minLength: 2, maxLength: 128, pattern: RULE_ID_PATTERN }, reasons)
    if (ruleId && (ruleId.includes('..') || ruleId.includes('//') || ruleId.includes('*'))) {
        reasons.push('invalid ruleId')
    }
    const location = validateStringField(raw.location, { minLength: 1, maxLength: 255, pattern: LOCATION_PATTERN }, reasons)
    if (location && (location.startsWith('/') || location.includes('..') || location.includes('//') || location.includes('*'))) {
        reasons.push('invalid location')
    }
    let alertNumber: number | undefined
    if (raw.alertNumber !== undefined) {
        if (typeof raw.alertNumber !== 'number' || !Number.isSafeInteger(raw.alertNumber) || raw.alertNumber <= 0) {
            reasons.push('alertNumber must be a positive integer')
        } else {
            alertNumber = raw.alertNumber
        }
    }
    const category = validateCategory(raw.category, reasons)
    const reason = validateText(raw.reason, 'reason', 10, 500, reasons)
    const controlsRequired = category === 'mitigated' || category === 'hard-fix'
    const compensatingControls = validateCompensatingControls(
        raw.compensatingControls,
        controlsRequired ? 'runtime' : 'development',
        reasons,
        'mitigated/hard-fix waiver requires compensatingControls',
    )
    const owner = validateText(raw.owner, 'owner', 1, 100, reasons)
    const ticket = validateTicket(raw.ticket, reasons)
    const approvedBy = validateText(raw.approvedBy, 'approvedBy', 1, 100, reasons)
    const dates = validateDates(raw, reasons)
    for (const text of [reason, owner, approvedBy, ticket, ...(compensatingControls ?? [])]) {
        if (text && hasSecretPattern(text)) {
            reasons.push('secret-like text detected')
            break
        }
    }
    if (reasons.length > 0 || !id || !ruleId || !location || !category || !reason || !owner || !ticket || !approvedBy || !dates) {
        return { reasons }
    }
    return {
        entry: {
            source: 'code-scanning',
            id,
            ruleId,
            location,
            ...(alertNumber !== undefined ? { alertNumber } : {}),
            category,
            reason,
            ...(compensatingControls ? { compensatingControls } : {}),
            owner,
            ticket,
            approvedBy,
            ...dates,
        },
        reasons: [],
    }
}

export interface RepoV1FileEntriesResult {
    entries: RepoV1WaiverEntry[]
    invalidDetails: Array<{ index: number, reasons: string[] }>
}

/** 校验 schemaVersion 2 的 waivers 数组；重复 id 涉及的全部条目无效。 */
export function validateRepoV1V2Entries(rawEntries: unknown[]): RepoV1FileEntriesResult {
    const idCounts = new Map<string, number>()
    for (const raw of rawEntries) {
        if (isPlainObject(raw) && typeof raw.id === 'string') {
            idCounts.set(raw.id, (idCounts.get(raw.id) ?? 0) + 1)
        }
    }
    const entries: RepoV1WaiverEntry[] = []
    const invalidDetails: Array<{ index: number, reasons: string[] }> = []
    rawEntries.forEach((raw, index) => {
        const result = validateRepoV1V2Entry(raw, index)
        const reasons = [...result.reasons]
        if (result.entry && isPlainObject(raw) && typeof raw.id === 'string' && (idCounts.get(raw.id) ?? 0) > 1) {
            reasons.push('duplicate id')
        }
        if (result.entry && reasons.length === 0) {
            entries.push(result.entry)
        } else {
            invalidDetails.push({ index, reasons: [...new Set(reasons)] })
        }
    })
    return { entries, invalidDetails }
}
