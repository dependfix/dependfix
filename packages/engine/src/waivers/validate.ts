import type { WaiverAdvisory, WaiverCategory, WaiverEntry } from '@dependfix/core'

export const RISK_KEYS = new Set(['__proto__', 'constructor', 'prototype'])
export const ALLOWED_KEYS = new Set([
    'id', 'ecosystem', 'package', 'advisory', 'scope', 'manifestPath', 'installedVersion',
    'dependencyPath', 'category', 'reason', 'compensatingControls', 'owner', 'ticket',
    'approvedBy', 'approvedAt', 'reviewBy', 'expiresAt',
])
export const REQUIRED_KEYS = [
    'id', 'ecosystem', 'package', 'advisory', 'scope', 'category', 'reason',
    'owner', 'ticket', 'approvedBy', 'approvedAt', 'reviewBy', 'expiresAt',
] as const
export const ID_PATTERN = /^[a-z0-9][a-z0-9._-]{0,99}$/
const ECOSYSTEM_PATTERN = /^[a-z0-9][a-z0-9-]{0,31}$/
const PACKAGE_PATTERN = /^[A-Za-z0-9@][A-Za-z0-9@/_.+-]{0,213}$/
const GHSA_PATTERN = /^GHSA-[23456789cfghjmpqrvwx]{4}-[23456789cfghjmpqrvwx]{4}-[23456789cfghjmpqrvwx]{4}$/
const CVE_PATTERN = /^CVE-[0-9]{4}-[0-9]{4,}$/
const MANIFEST_PATH_PATTERN = /^(?!\/)(?!.*\.\.)(?!.*\/\/)(?!.*\*)[A-Za-z0-9._/-]+$/
const INSTALLED_VERSION_PATTERN = /^[vV]?\d+(?:\.\d+)*(?:[-+][0-9A-Za-z.+-]+)?$/
const DEPENDENCY_PATH_PATTERN = /^[^>\s]+(?:>[^>\s]+)*$/
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/
export const TICKET_PATTERN = /^(?!(?:.*\.\.))(https:\/\/(?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,}(?:\/[A-Za-z0-9._/-]+)?|(?:docs|\.github)\/[A-Za-z0-9._/-]+\.md)(?:#[A-Za-z0-9._-]+)?$/
export const PLACEHOLDER_PATTERN = /\b(?:none|tbd|todo|placeholder|n\/a|na|tba)\b/i
export const SECRET_PATTERNS: readonly RegExp[] = [
    /-----BEGIN [A-Z ]*PRIVATE KEY-----/i,
    /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/,
    /\bgithub_pat_[A-Za-z0-9_]{20,}\b/,
    /\bnpm_[A-Za-z0-9]{20,}\b/,
    /\bAKIA[0-9A-Z]{16}\b/,
    /\b(?:password|passwd|secret|token|api[_-]?key)\s*[:=]\s*\S{8,}/i,
]
export const CATEGORIES: readonly WaiverCategory[] = ['false-positive', 'no-fix', 'mitigated', 'hard-fix', 'accepted-risk']
const MAX_WAIVER_DAYS = 180

export interface WaiverEntryValidationResult {
    entry?: WaiverEntry
    reasons: string[]
}

/**
 * 单条豁免 schema + 策略校验（fail-closed）。
 * 任一错误只使该条无效，原因汇总不含原始敏感字段内容。
 */
export function validateWaiverEntry(raw: unknown, _index: number): WaiverEntryValidationResult {
    const reasons: string[] = []
    if (!isPlainObject(raw)) {
        return { reasons: ['entry must be an object'] }
    }
    if (hasRiskKeyDeep(raw)) {
        return { reasons: ['forbidden prototype key'] }
    }
    const unknownKeys = Object.keys(raw).filter((key) => !ALLOWED_KEYS.has(key))
    if (unknownKeys.length > 0) {
        reasons.push('unknown field')
    }
    for (const key of REQUIRED_KEYS) {
        if (!Object.hasOwn(raw, key)) {
            reasons.push(`missing ${key}`)
        }
    }

    const id = validateStringField(raw.id, { minLength: 1, maxLength: 100, pattern: ID_PATTERN }, reasons)
    const ecosystem = validateStringField(raw.ecosystem, { minLength: 1, maxLength: 32, pattern: ECOSYSTEM_PATTERN }, reasons)
    const packageName = validateStringField(raw.package, { minLength: 1, maxLength: 214, pattern: PACKAGE_PATTERN }, reasons)
    if (id && RISK_KEYS.has(id)) {
        reasons.push('id forbidden value')
    }
    if (ecosystem && RISK_KEYS.has(ecosystem)) {
        reasons.push('ecosystem forbidden value')
    }
    if (packageName && RISK_KEYS.has(packageName)) {
        reasons.push('package forbidden value')
    }
    const advisory = validateAdvisory(raw.advisory, reasons)
    const scope = raw.scope === 'runtime' || raw.scope === 'development' ? raw.scope : undefined
    if (raw.scope !== undefined && !scope) {
        reasons.push('scope must be runtime or development')
    }
    const manifestPath = raw.manifestPath === undefined
        ? undefined
        : validateStringField(raw.manifestPath, { minLength: 1, maxLength: 255, pattern: MANIFEST_PATH_PATTERN }, reasons)
    const installedVersion = raw.installedVersion === undefined
        ? undefined
        : validateStringField(raw.installedVersion, { minLength: 1, maxLength: 64, pattern: INSTALLED_VERSION_PATTERN }, reasons)
    const dependencyPath = validateDependencyPath(raw.dependencyPath, reasons)
    const category = validateCategory(raw.category, reasons)
    const reason = validateText(raw.reason, 'reason', 10, 500, reasons)
    const compensatingControls = validateCompensatingControls(raw.compensatingControls, scope, reasons)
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

    if (reasons.length > 0 || !id || !ecosystem || !packageName || !advisory || !scope || !category || !reason || !owner || !ticket || !approvedBy || !dates) {
        return { reasons }
    }

    return {
        entry: {
            id,
            ecosystem,
            package: packageName,
            advisory,
            scope,
            ...(manifestPath ? { manifestPath } : {}),
            ...(installedVersion ? { installedVersion } : {}),
            ...(dependencyPath ? { dependencyPath } : {}),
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

export function validateStringField(
    value: unknown,
    rule: { minLength: number, maxLength: number, pattern: RegExp },
    reasons: string[],
): string | undefined {
    if (typeof value !== 'string') {
        if (value !== undefined) {
            reasons.push('invalid string field')
        }
        return undefined
    }
    if (value.length < rule.minLength || value.length > rule.maxLength || !rule.pattern.test(value)) {
        reasons.push('invalid string field')
        return undefined
    }
    return value
}

function validateAdvisory(value: unknown, reasons: string[]): WaiverAdvisory | undefined {
    if (!isPlainObject(value)) {
        if (value !== undefined) {
            reasons.push('advisory must be an object')
        }
        return undefined
    }
    const keys = Object.keys(value)
    if (keys.some((key) => key !== 'ghsa' && key !== 'cve')) {
        reasons.push('advisory has unknown field')
    }
    const result: WaiverAdvisory = {}
    if (Object.hasOwn(value, 'ghsa')) {
        const ghsa = value.ghsa
        if (typeof ghsa !== 'string' || !GHSA_PATTERN.test(ghsa)) {
            reasons.push('invalid advisory.ghsa')
        } else {
            result.ghsa = ghsa
        }
    }
    if (Object.hasOwn(value, 'cve')) {
        const cve = value.cve
        if (typeof cve !== 'string' || !CVE_PATTERN.test(cve)) {
            reasons.push('invalid advisory.cve')
        } else {
            result.cve = cve
        }
    }
    if (!result.ghsa && !result.cve) {
        reasons.push('advisory requires ghsa or cve')
        return undefined
    }
    return result
}

function validateDependencyPath(value: unknown, reasons: string[]): string[] | undefined {
    if (value === undefined) {
        return undefined
    }
    if (!Array.isArray(value) || value.length < 1 || value.length > 20) {
        reasons.push('dependencyPath must be 1-20 items')
        return undefined
    }
    const items: string[] = []
    for (const item of value) {
        if (typeof item !== 'string' || item.length < 1 || item.length > 512 || !DEPENDENCY_PATH_PATTERN.test(item)) {
            reasons.push('invalid dependencyPath item')
            return undefined
        }
        items.push(item)
    }
    return items
}

export function validateCategory(value: unknown, reasons: string[]): WaiverCategory | undefined {
    if (typeof value === 'string' && CATEGORIES.includes(value as WaiverCategory)) {
        return value as WaiverCategory
    }
    if (value !== undefined) {
        reasons.push('invalid category')
    }
    return undefined
}

export function validateText(value: unknown, field: string, minLength: number, maxLength: number, reasons: string[]): string | undefined {
    if (typeof value !== 'string') {
        if (value !== undefined) {
            reasons.push(`invalid ${field}`)
        }
        return undefined
    }
    if (value.length < minLength || value.length > maxLength || !isSafeText(value) || value.trim().length === 0) {
        reasons.push(`invalid ${field}`)
        return undefined
    }
    return value
}

export function validateCompensatingControls(value: unknown, scope: unknown, reasons: string[], missingMessage = 'runtime waiver requires compensatingControls'): string[] | undefined {
    if (value === undefined) {
        if (scope === 'runtime') {
            reasons.push(missingMessage)
        }
        return undefined
    }
    if (!Array.isArray(value) || value.length < 1 || value.length > 8) {
        reasons.push('compensatingControls must be 1-8 items')
        return undefined
    }
    const controls: string[] = []
    for (const item of value) {
        const text = validateText(item, 'compensatingControls', 1, 300, reasons)
        if (!text) {
            return undefined
        }
        controls.push(text)
    }
    return controls
}

export function validateTicket(value: unknown, reasons: string[]): string | undefined {
    if (typeof value !== 'string' || value.length < 1 || value.length > 500) {
        if (value !== undefined) {
            reasons.push('invalid ticket')
        }
        return undefined
    }
    if (!TICKET_PATTERN.test(value) || value === '-' || PLACEHOLDER_PATTERN.test(value)) {
        reasons.push('invalid or placeholder ticket')
        return undefined
    }
    if (hasSecretPattern(value)) {
        reasons.push('ticket contains secret-like text')
        return undefined
    }
    return value
}

export function validateDates(raw: Record<string, unknown>, reasons: string[]): Pick<WaiverEntry, 'approvedAt' | 'reviewBy' | 'expiresAt'> | undefined {
    const approvedAt = parseDate(raw.approvedAt)
    const reviewBy = parseDate(raw.reviewBy)
    const expiresAt = parseDate(raw.expiresAt)
    if (!approvedAt || !reviewBy || !expiresAt) {
        if (raw.approvedAt !== undefined || raw.reviewBy !== undefined || raw.expiresAt !== undefined) {
            reasons.push('invalid or non-calendar date')
        }
        return undefined
    }
    if (approvedAt >= expiresAt) {
        reasons.push('approvedAt must be before expiresAt')
    }
    if (reviewBy < approvedAt || reviewBy > expiresAt) {
        reasons.push('reviewBy must be between approvedAt and expiresAt')
    }
    const days = (expiresAt - approvedAt) / 86_400_000
    if (days > MAX_WAIVER_DAYS) {
        reasons.push(`expiresAt exceeds ${MAX_WAIVER_DAYS} days from approvedAt`)
    }
    if (reasons.some((reason) => reason.includes('date') || reason.includes('approvedAt') || reason.includes('reviewBy') || reason.includes('expiresAt'))) {
        return undefined
    }
    return {
        approvedAt: raw.approvedAt as string,
        reviewBy: raw.reviewBy as string,
        expiresAt: raw.expiresAt as string,
    }
}

function parseDate(value: unknown): number | undefined {
    if (typeof value !== 'string') {
        return undefined
    }
    const match = DATE_PATTERN.exec(value)
    if (!match) {
        return undefined
    }
    const year = Number(match[1])
    const month = Number(match[2])
    const day = Number(match[3])
    const date = new Date(Date.UTC(year, month - 1, day))
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
        return undefined
    }
    return date.getTime()
}

function isSafeText(value: string): boolean {
    for (const ch of value) {
        const code = ch.codePointAt(0) ?? 0
        if (code <= 0x1F || (code >= 0x7F && code <= 0x9F) || ch === '<' || ch === '>') {
            return false
        }
    }
    return true
}

export function hasRiskKeyDeep(value: unknown, depth = 0): boolean {
    if (depth > 64) {
        return true
    }
    if (Array.isArray(value)) {
        return value.some((item) => hasRiskKeyDeep(item, depth + 1))
    }
    if (!isPlainObject(value)) {
        return false
    }
    return Object.keys(value).some((key) => RISK_KEYS.has(key) || hasRiskKeyDeep(value[key], depth + 1))
}

export function hasSecretPattern(value: string): boolean {
    return SECRET_PATTERNS.some((pattern) => pattern.test(value))
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
}
