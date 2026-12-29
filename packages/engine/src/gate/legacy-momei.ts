import { createHash } from 'node:crypto'
import { createEmptyWaiverEvaluation, gateAlertKey, type GateAlert, type GateWaiverEvaluation, type GateWaiverFileInfo } from './types'
import {
    addDaysUtc,
    isPlainObject,
    normalizeReviewBy,
    readJsonFile,
    uniqueStrings,
    type JsonReadResult,
} from './legacy-io'

export const MOMEI_DUAL_PATHS = [
    '.github/security/dependency-risk-allowlist.json',
    '.github/security/security-alert-exceptions.json',
] as const

const MOMEI_ALLOWLIST_PATH = MOMEI_DUAL_PATHS[0]
const MOMEI_EXCEPTIONS_PATH = MOMEI_DUAL_PATHS[1]
const MOMEI_SEVERITIES = new Set(['info', 'note', 'low', 'warning', 'moderate', 'medium', 'high', 'error', 'critical'])
const REVIEW_DUE_DAYS = 30

export interface MomeiAllowlistEntry {
    advisoryId: string
    packageName: string
    severity: string
    reason: string
    source: string
    temporaryException: string
    approvedPaths: string[]
    reviewBy?: string
}

export interface MomeiExceptionEntry {
    alertNumber: string
    category: 'no-fix' | 'hard-fix' | 'false-positive'
    expiresAt: string
    location?: string
    reason: string
    review: string
    severity: string
    source: string
    target: string
    tracking: string
}

/**
 * legacy-release 适配：只读回放 momei 双台账（allowlist + exceptions）的旧门禁语义：
 * - dismissed high：仅有效 exceptions 的 false-positive（并校验 dismissed reason / target / location）可放行；
 * - open high：先匹配 high allowlist（advisoryId + packageName + severity）；不命中时仅
 *   open Dependabot 无可用补丁（defer）可由有效 exceptions 的 no-fix / hard-fix 放行；
 *   open Dependabot 有补丁（immediate-fix）与 open Code Scanning 非测试路径不接受 exceptions；
 * - momei 测试路径 Code Scanning 告警按旧口径 observe（不阻断）。
 * 任一旧台账缺失 / 非法 / 条目校验失败按旧门禁 throw 语义 fail-closed（invalidWaiverFiles）。
 */
export function evaluateMomeiDual(workDir: string, alerts: readonly GateAlert[], today: string): GateWaiverEvaluation {
    const evaluation = createEmptyWaiverEvaluation('legacy-release', 'momei-dual')
    evaluation.waiver.path = `${MOMEI_ALLOWLIST_PATH} + ${MOMEI_EXCEPTIONS_PATH}`
    evaluation.waiver.paths = [MOMEI_ALLOWLIST_PATH, MOMEI_EXCEPTIONS_PATH]

    const allowRead = readJsonFile(workDir, MOMEI_ALLOWLIST_PATH)
    const exceptionsRead = readJsonFile(workDir, MOMEI_EXCEPTIONS_PATH)
    const allowlistFile = toFileInfo(MOMEI_ALLOWLIST_PATH, allowRead)
    const exceptionsFile = toFileInfo(MOMEI_EXCEPTIONS_PATH, exceptionsRead)
    evaluation.waiver.files = [allowlistFile, exceptionsFile]
    evaluation.waiver.present = allowRead.status !== 'missing' || exceptionsRead.status !== 'missing'
    evaluation.waiver.digest = combinedDigest([allowRead.digest, exceptionsRead.digest])

    const fileErrors: string[] = []
    let invalidFiles = 0
    let invalidEntries = 0
    const allowlistParsed = allowRead.status === 'ok' ? parseMomeiAllowlist(allowRead.value) : { entries: [], errors: [] }
    const exceptionsParsed = exceptionsRead.status === 'ok' ? parseMomeiExceptions(exceptionsRead.value) : { entries: [], errors: [] }
    const fileChecks: Array<{ path: string, read: JsonReadResult, errors: string[], file: GateWaiverFileInfo }> = [
        { path: MOMEI_ALLOWLIST_PATH, read: allowRead, errors: allowlistParsed.errors, file: allowlistFile },
        { path: MOMEI_EXCEPTIONS_PATH, read: exceptionsRead, errors: exceptionsParsed.errors, file: exceptionsFile },
    ]
    for (const check of fileChecks) {
        if (check.read.status === 'missing') {
            invalidFiles += 1
            const message = `legacy ledger missing: ${check.path}`
            fileErrors.push(message)
            check.file.errors = [message]
        } else if (check.read.status === 'invalid') {
            invalidFiles += 1
            fileErrors.push(check.read.error)
            check.file.errors = [check.read.error]
        } else if (check.errors.length > 0) {
            invalidFiles += 1
            invalidEntries += check.errors.length
            check.file.status = 'invalid'
            check.file.errors = [...check.errors]
            fileErrors.push(...check.errors)
        }
    }
    if (invalidFiles > 0) {
        evaluation.invalidFiles = invalidFiles
        evaluation.invalidEntries = invalidEntries
        evaluation.errors.push(...fileErrors)
        evaluation.waiver.errors = [...fileErrors]
        return evaluation
    }

    const allowlist = allowlistParsed.entries
    const exceptions = exceptionsParsed.entries
    evaluation.waiver.validEntries = allowlist.length + exceptions.length
    const usedAllowlist = new Set<number>()
    const usedExceptions = new Set<number>()
    const reviewThreshold = addDaysUtc(today, REVIEW_DUE_DAYS)
    evaluation.expiredEntries = exceptions.filter((entry) => !isExceptionActive(entry, today)).length

    for (const alert of alerts) {
        if (alert.severity !== 'high') {
            continue
        }
        const key = gateAlertKey(alert)
        const bucket = momeiBucket(alert)
        if (bucket === 'observe') {
            if (alert.source === 'code-scanning') {
                evaluation.observed.add(key)
            }
            continue
        }
        if (bucket === 'dismissed-high') {
            const hit = findException(alert, exceptions, today, true, ['false-positive'])
            if (hit) {
                evaluation.matched.set(key, matchFromException(hit.entry, reviewThreshold))
                usedExceptions.add(hit.index)
            } else if (findException(alert, exceptions, today, false, ['false-positive'])) {
                evaluation.reExposedAlerts += 1
            }
            continue
        }
        const allowlistHits: number[] = []
        if (alert.source === 'dependabot' && alert.advisoryId && alert.packageName) {
            allowlist.forEach((entry, index) => {
                if (allowlistEntryMatches(alert, entry)) {
                    allowlistHits.push(index)
                }
            })
        }
        if (allowlistHits.length > 0) {
            const primaryIndex = allowlistHits[0]!
            const primary = allowlist[primaryIndex]!
            evaluation.matched.set(key, {
                waiverId: `momei-allowlist:${primary.advisoryId}:${primary.packageName}`,
                ...(primary.reviewBy ? { reviewDue: primary.reviewBy <= reviewThreshold } : {}),
            })
            if (allowlistHits.length > 1) {
                evaluation.duplicateMatches += 1
            }
            for (const hit of allowlistHits) {
                usedAllowlist.add(hit)
            }
            continue
        }
        if (bucket === 'defer') {
            const hit = findException(alert, exceptions, today, true, ['no-fix', 'hard-fix'])
            if (hit) {
                evaluation.matched.set(key, matchFromException(hit.entry, reviewThreshold))
                usedExceptions.add(hit.index)
            } else if (findException(alert, exceptions, today, false, ['no-fix', 'hard-fix'])) {
                evaluation.reExposedAlerts += 1
            }
        }
    }

    const dueExceptions = exceptions.filter((entry) => isExceptionActive(entry, today) && entry.expiresAt <= reviewThreshold).length
    const dueAllowlist = allowlist.filter((entry) => entry.severity === 'high' && entry.reviewBy !== undefined && entry.reviewBy <= reviewThreshold).length
    evaluation.reviewDueEntries = dueExceptions + dueAllowlist
    const unusedAllowlist = allowlist.filter((entry, index) => entry.severity === 'high' && !usedAllowlist.has(index)).length
    const unusedExceptions = exceptions.filter((entry, index) => isExceptionActive(entry, today) && !usedExceptions.has(index)).length
    evaluation.unusedEntries = unusedAllowlist + unusedExceptions
    return evaluation
}

function momeiBucket(alert: GateAlert): 'observe' | 'dismissed-high' | 'immediate-fix' | 'defer' {
    if (alert.state === 'dismissed') {
        if (alert.source === 'code-scanning' && isTestOnlyCodeScanning(alert)) {
            return 'observe'
        }
        return alert.severity === 'high' ? 'dismissed-high' : 'observe'
    }
    if (alert.state !== 'open') {
        return 'observe'
    }
    if (alert.source === 'dependabot') {
        return alert.patchedVersionAvailable ? 'immediate-fix' : 'defer'
    }
    if (isTestOnlyCodeScanning(alert)) {
        return 'observe'
    }
    return alert.severity === 'critical' || alert.severity === 'high' ? 'immediate-fix' : 'defer'
}

function isTestOnlyCodeScanning(alert: GateAlert): boolean {
    const pathValue = (alert.locationPath ?? '').trim().toLowerCase()
    if (pathValue.startsWith('tests/') || pathValue.includes('.test.') || pathValue.includes('.spec.')) {
        return true
    }
    const classifications = (alert.classifications ?? []).map((item) => item.toLowerCase())
    return classifications.includes('test') || classifications.includes('tests')
}

function allowlistEntryMatches(alert: GateAlert, entry: MomeiAllowlistEntry): boolean {
    return Boolean(alert.advisoryId)
        && entry.advisoryId === alert.advisoryId
        && entry.packageName === alert.packageName
        && entry.severity === alert.severity
}

function findException(
    alert: GateAlert,
    exceptions: readonly MomeiExceptionEntry[],
    today: string,
    active: boolean,
    allowedCategories: readonly string[],
): { entry: MomeiExceptionEntry, index: number } | null {
    for (let index = 0; index < exceptions.length; index += 1) {
        const entry = exceptions[index]!
        if (isExceptionActive(entry, today) !== active) {
            continue
        }
        if (!allowedCategories.includes(entry.category)) {
            continue
        }
        if (entry.source !== alert.source || entry.alertNumber !== String(alert.alertNumber)) {
            continue
        }
        const expectedTarget = alert.source === 'dependabot' ? alert.packageName : alert.ruleId
        if (!expectedTarget || entry.target !== expectedTarget) {
            continue
        }
        if (alert.source === 'code-scanning') {
            if (!alert.locationPath || entry.location !== alert.locationPath) {
                continue
            }
        }
        if (alert.state === 'dismissed') {
            if (!alert.dismissedReason || !entry.reason.toLowerCase().includes(alert.dismissedReason.toLowerCase())) {
                continue
            }
        }
        return { entry, index }
    }
    return null
}

function matchFromException(entry: MomeiExceptionEntry, reviewThreshold: string): { waiverId: string, category: string, expiresAt: string, reviewDue: boolean } {
    return {
        waiverId: `momei-exception:${entry.source}:${entry.alertNumber}`,
        category: entry.category,
        expiresAt: entry.expiresAt,
        reviewDue: entry.expiresAt <= reviewThreshold,
    }
}

function isExceptionActive(entry: MomeiExceptionEntry, today: string): boolean {
    return Date.parse(entry.expiresAt) >= Date.parse(today)
}

export function parseMomeiAllowlist(value: unknown): { entries: MomeiAllowlistEntry[], errors: string[] } {
    const errors: string[] = []
    if (!isPlainObject(value)) {
        return { entries: [], errors: ['momei allowlist root must be an object'] }
    }
    let rawEntries: unknown[] | null = null
    if (Array.isArray(value.entries)) {
        rawEntries = value.entries
    } else if (Array.isArray(value.allowlist)) {
        rawEntries = value.allowlist
    }
    if (!rawEntries) {
        return { entries: [], errors: ['momei allowlist must contain entries array'] }
    }
    const entries: MomeiAllowlistEntry[] = []
    rawEntries.forEach((raw, index) => {
        const prefix = `allowlist[${index}]`
        if (!isPlainObject(raw)) {
            errors.push(`${prefix} must be an object`)
            return
        }
        const advisoryId = String(raw.advisoryId ?? '').trim()
        const packageName = String(raw.packageName ?? raw.package ?? '').trim()
        const reason = String(raw.reason ?? '').trim()
        const source = String(raw.source ?? '').trim()
        const temporaryException = String(raw.temporaryException ?? raw.temporary_basis ?? '').trim()
        const approvedPaths = uniqueStrings(raw.approvedPaths)
        const severityRaw = String(raw.severity ?? '').trim().toLowerCase()
        const reviewBy = normalizeReviewBy(raw.reviewBy)
        const problems: string[] = []
        if (!advisoryId || !packageName || !reason || !source || !temporaryException || approvedPaths.length === 0) {
            problems.push(`${prefix} missing required field or approvedPaths`)
        }
        if (!MOMEI_SEVERITIES.has(severityRaw)) {
            problems.push(`${prefix}.severity unsupported: ${severityRaw}`)
        } else if (severityRaw === 'critical') {
            problems.push(`${prefix}.severity must not be critical`)
        }
        if (raw.reviewBy !== undefined && raw.reviewBy !== null && String(raw.reviewBy).trim() !== '' && reviewBy === null) {
            problems.push(`${prefix}.reviewBy invalid date`)
        }
        if (problems.length > 0) {
            errors.push(...problems)
            return
        }
        entries.push({
            advisoryId,
            packageName,
            severity: severityRaw,
            reason,
            source,
            temporaryException,
            approvedPaths,
            ...(reviewBy ? { reviewBy } : {}),
        })
    })
    return { entries: errors.length > 0 ? [] : entries, errors }
}

export function parseMomeiExceptions(value: unknown): { entries: MomeiExceptionEntry[], errors: string[] } {
    if (!isPlainObject(value) || !Array.isArray(value.entries)) {
        return { entries: [], errors: ['momei exceptions root must be an object with entries array'] }
    }
    if (value.version !== undefined && value.version !== 2) {
        return { entries: [], errors: [`unsupported momei exceptions version: ${String(value.version)}`] }
    }
    const errors: string[] = []
    const entries: MomeiExceptionEntry[] = []
    value.entries.forEach((raw, index) => {
        const prefix = `exceptions[${index}]`
        if (!isPlainObject(raw)) {
            errors.push(`${prefix} must be an object`)
            return
        }
        const source = String(raw.source ?? '').trim()
        const alertNumber = String(raw.id ?? raw.alertNumber ?? '').trim()
        const reason = String(raw.reason ?? '').trim()
        const review = String(raw.review ?? raw.temporaryException ?? '').trim()
        const expiresAt = String(raw.expiresAt ?? '').trim()
        const target = String(raw.target ?? '').trim()
        const tracking = String(raw.tracking ?? '').trim()
        const location = String(raw.location ?? '').trim()
        const severity = String(raw.severity ?? '').trim().toLowerCase()
        const category = String(raw.category ?? '').trim().toLowerCase()
        const problems: string[] = []
        if (!source || !alertNumber || !reason || !review) {
            problems.push(`${prefix} missing required field`)
        }
        if (severity !== 'high') {
            problems.push(`${prefix}.severity must be high`)
        }
        if (!['no-fix', 'hard-fix', 'false-positive'].includes(category)) {
            problems.push(`${prefix}.category unsupported: ${category}`)
        }
        if (!target) {
            problems.push(`${prefix}.target is required`)
        }
        if (!tracking) {
            problems.push(`${prefix}.tracking is required`)
        }
        if (!expiresAt) {
            problems.push(`${prefix}.expiresAt is required`)
        } else if (Number.isNaN(Date.parse(expiresAt))) {
            problems.push(`${prefix}.expiresAt invalid`)
        }
        if (source === 'code-scanning' && !location) {
            problems.push(`${prefix}.location is required for code-scanning`)
        }
        if (problems.length > 0) {
            errors.push(...problems)
            return
        }
        entries.push({
            alertNumber,
            category: category as MomeiExceptionEntry['category'],
            expiresAt,
            ...(source === 'code-scanning' ? { location } : {}),
            reason,
            review,
            severity,
            source,
            target,
            tracking,
        })
    })
    return { entries: errors.length > 0 ? [] : entries, errors }
}

function toFileInfo(path: string, read: JsonReadResult): GateWaiverFileInfo {
    if (read.status === 'ok') {
        return { path, status: 'valid', ...(read.digest ? { digest: read.digest } : {}) }
    }
    if (read.status === 'missing') {
        return { path, status: 'missing' }
    }
    return { path, status: 'invalid', ...(read.digest ? { digest: read.digest } : {}), errors: [read.error] }
}

function combinedDigest(digests: Array<string | undefined>): string | undefined {
    if (digests.some((digest) => !digest)) {
        return undefined
    }
    const hash = createHash('sha256')
    for (const digest of digests) {
        hash.update(`${digest}\n`)
    }
    return hash.digest('hex')
}
