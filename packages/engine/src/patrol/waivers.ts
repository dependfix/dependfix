import type { Octokit } from '@octokit/rest'
import type { GateAlert } from '../gate/types'
import { evaluateRepoV1Entries, type WaiverAlertView } from '../waivers/matcher'
import { evaluateTestOnlyObserve } from '../waivers/observe'
import {
    parseJsonStrict,
    parseWaiverFileBytes,
    safeSummary,
    WAIVER_FILE_MAX_BYTES,
    WAIVER_FILE_RELATIVE_PATH,
} from '../waivers/read'
import { hasRiskKeyDeep, isPlainObject } from '../waivers/validate'

/** caomei-auth 等仓库沿用的旧版告警豁免台账路径（version 1 格式）。 */
export const LEGACY_EXEMPTIONS_RELATIVE_PATH = '.github/security-alert-exemptions.json'

const ALLOWED_WAIVER_PATHS = new Set([WAIVER_FILE_RELATIVE_PATH, LEGACY_EXEMPTIONS_RELATIVE_PATH])
const MAX_LEGACY_EXEMPTION_ENTRIES = 500
const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const GHSA_ID_PATTERN = /^GHSA-[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4}$/i
const PACKAGE_PATTERN = /^[A-Za-z0-9._@+/-]{1,214}$/
const RULE_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._/-]{1,127}$/
const LEGACY_PATH_PATTERN = /^[A-Za-z0-9._@+/-]{1,255}$/

export type PatrolWaiverFileRead =
    | { status: 'ok', bytes: Buffer }
    | { status: 'missing' }
    | { status: 'error', detail: string }

export type PatrolWaiverReader = (path: string) => Promise<PatrolWaiverFileRead>

export interface PatrolWaivedAlertMatch {
    waiverId: string
    category: string
    expiresAt: string
    file: string
}

export interface PatrolObservedAlertMatch {
    basis: string[]
    reason: string
}

export interface PatrolRepoWaiverFileInfo {
    kind: 'dependfix-waivers' | 'security-alert-exemptions' | 'none'
    path: string | null
    status: 'valid' | 'invalid' | 'missing'
    validEntries: number
    invalidEntries: number
}

export interface PatrolRepoWaiverResult {
    /** alertKey (`<source>:<alertNumber>`) → 有效豁免命中 */
    waived: Map<string, PatrolWaivedAlertMatch>
    /** alertKey → 固定内置 test-only observe（非豁免） */
    observed: Map<string, PatrolObservedAlertMatch>
    file: PatrolRepoWaiverFileInfo
    warnings: string[]
}

export interface LegacyExemptionEntry {
    source: 'dependabot' | 'code-scanning'
    category: 'no-fix' | 'hard-fix' | 'false-positive'
    expiresAt: string
    alertNumber?: number
    ghsaId?: string
    packageName?: string
    ruleId?: string
    path?: string
}

export interface LegacyExemptionParseResult {
    valid: boolean
    entries: LegacyExemptionEntry[]
    invalidEntries: number
    warnings: string[]
}

export function patrolAlertKey(alert: Pick<GateAlert, 'source' | 'alertNumber'>): string {
    return `${alert.source}:${alert.alertNumber}`
}

export function emptyPatrolRepoWaiverResult(): PatrolRepoWaiverResult {
    return {
        waived: new Map(),
        observed: new Map(),
        file: { kind: 'none', path: null, status: 'missing', validEntries: 0, invalidEntries: 0 },
        warnings: [],
    }
}

/**
 * 评估单个仓库的告警豁免（只读、fail-closed）：
 * 1. 优先读取 `.github/dependfix-waivers.json`（v0.1 / v0.2，复用既有校验与匹配核心）；
 *    文件存在但非法 / 读取失败时 fail-closed，不再回退旧台账；
 * 2. 仅当 v0.2 文件缺失时读取 `.github/security-alert-exemptions.json`（version 1 旧格式）；
 * 3. 读取失败 / 缺失 / 非法一律视为无豁免并记录 warning（告警按正常策略派发）。
 * 4. 固定内置 test-only observe 始终生效（非豁免、仅归 observe 不阻断）。
 */
export async function evaluatePatrolRepoWaivers(params: {
    repo: string
    alerts: readonly GateAlert[]
    reader: PatrolWaiverReader
    now?: Date
}): Promise<PatrolRepoWaiverResult> {
    const result = emptyPatrolRepoWaiverResult()
    const today = utcDateString(params.now ?? new Date())
    const views = params.alerts.map(toWaiverAlertView)

    const v2Read = await readFileSafe(params.reader, WAIVER_FILE_RELATIVE_PATH)
    if (v2Read.status === 'ok') {
        const parsed = parseWaiverFileBytes(v2Read.bytes, params.repo)
        if (parsed.record.status === 'valid') {
            result.file = {
                kind: 'dependfix-waivers',
                path: WAIVER_FILE_RELATIVE_PATH,
                status: 'valid',
                validEntries: parsed.record.validEntries,
                invalidEntries: parsed.record.invalidEntries,
            }
            for (const warning of parsed.record.warnings ?? []) {
                result.warnings.push(safeSummary(warning))
            }
            const matchResult = evaluateRepoV1Entries({
                entries: parsed.entries,
                alerts: views,
                today: new Date(`${today}T00:00:00.000Z`),
                mode: 'preview',
                requireExplicitState: parsed.record.schemaVersion === 2,
            })
            for (const [key, info] of matchResult.matched) {
                result.waived.set(key, {
                    waiverId: info.waiverId,
                    category: info.category,
                    expiresAt: info.expiresAt,
                    file: WAIVER_FILE_RELATIVE_PATH,
                })
            }
        } else {
            result.file = {
                kind: 'dependfix-waivers',
                path: WAIVER_FILE_RELATIVE_PATH,
                status: 'invalid',
                validEntries: 0,
                invalidEntries: parsed.record.invalidEntries,
            }
            const warnings = parsed.record.warnings?.length ? parsed.record.warnings : ['invalid waiver file']
            for (const warning of warnings) {
                result.warnings.push(safeSummary(`${WAIVER_FILE_RELATIVE_PATH}: ${warning}`))
            }
        }
    } else if (v2Read.status === 'error') {
        result.file = {
            kind: 'dependfix-waivers',
            path: WAIVER_FILE_RELATIVE_PATH,
            status: 'invalid',
            validEntries: 0,
            invalidEntries: 0,
        }
        result.warnings.push(safeSummary(`${WAIVER_FILE_RELATIVE_PATH}: ${v2Read.detail}`))
    } else {
        const legacyRead = await readFileSafe(params.reader, LEGACY_EXEMPTIONS_RELATIVE_PATH)
        if (legacyRead.status === 'ok') {
            const parsed = parseLegacySecurityAlertExemptions(legacyRead.bytes)
            if (parsed.valid) {
                result.file = {
                    kind: 'security-alert-exemptions',
                    path: LEGACY_EXEMPTIONS_RELATIVE_PATH,
                    status: 'valid',
                    validEntries: parsed.entries.length,
                    invalidEntries: parsed.invalidEntries,
                }
                result.warnings.push(...parsed.warnings)
                matchLegacyExemptions(params.alerts, parsed.entries, today, result.waived)
            } else {
                result.file = {
                    kind: 'security-alert-exemptions',
                    path: LEGACY_EXEMPTIONS_RELATIVE_PATH,
                    status: 'invalid',
                    validEntries: 0,
                    invalidEntries: 0,
                }
                for (const warning of parsed.warnings) {
                    result.warnings.push(safeSummary(`${LEGACY_EXEMPTIONS_RELATIVE_PATH}: ${warning}`))
                }
            }
        } else if (legacyRead.status === 'error') {
            result.file = {
                kind: 'security-alert-exemptions',
                path: LEGACY_EXEMPTIONS_RELATIVE_PATH,
                status: 'invalid',
                validEntries: 0,
                invalidEntries: 0,
            }
            result.warnings.push(safeSummary(`${LEGACY_EXEMPTIONS_RELATIVE_PATH}: ${legacyRead.detail}`))
        }
    }

    // 固定内置 test-only observe：始终生效，非豁免；已命中豁免的告警以豁免优先
    for (const alert of params.alerts) {
        const key = patrolAlertKey(alert)
        if (result.waived.has(key)) {
            continue
        }
        const observed = evaluateTestOnlyObserve({
            source: alert.source,
            severity: alert.severity,
            locationPath: alert.locationPath,
            classifications: alert.classifications,
        })
        if (observed) {
            result.observed.set(key, { basis: observed.basis, reason: observed.reason })
        }
    }
    return result
}

async function readFileSafe(reader: PatrolWaiverReader, path: string): Promise<PatrolWaiverFileRead> {
    try {
        const value = await reader(path)
        if (!value || typeof value !== 'object' || !('status' in value)) {
            return { status: 'error', detail: 'reader returned invalid result' }
        }
        if (value.status === 'ok') {
            return value.bytes && Buffer.isBuffer(value.bytes)
                ? value
                : { status: 'error', detail: 'reader returned invalid bytes' }
        }
        if (value.status === 'missing' || value.status === 'error') {
            return value
        }
        return { status: 'error', detail: 'reader returned invalid status' }
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { status: 'error', detail: safeSummary(message) }
    }
}

function matchLegacyExemptions(
    alerts: readonly GateAlert[],
    entries: readonly LegacyExemptionEntry[],
    today: string,
    waived: Map<string, PatrolWaivedAlertMatch>,
): void {
    const active = entries.filter((entry) => entry.expiresAt >= today)
    for (const alert of alerts) {
        if (alert.severity !== 'high') {
            continue
        }
        const matches = active
            .filter((entry) => legacyEntryMatchesAlert(alert, entry))
            .sort((a, b) => legacySpecificity(b) - legacySpecificity(a))
        const primary = matches[0]
        if (!primary) {
            continue
        }
        let identity = 'unknown'
        if (primary.alertNumber !== undefined) {
            identity = `#${primary.alertNumber}`
        } else if (primary.source === 'dependabot') {
            identity = primary.ghsaId ?? 'unknown'
        } else {
            identity = primary.ruleId ?? 'unknown'
        }
        waived.set(patrolAlertKey(alert), {
            waiverId: `legacy:${primary.source}:${identity}`,
            category: primary.category,
            expiresAt: primary.expiresAt,
            file: LEGACY_EXEMPTIONS_RELATIVE_PATH,
        })
    }
}

function legacySpecificity(entry: LegacyExemptionEntry): number {
    return (entry.alertNumber !== undefined ? 2 : 0)
        + (entry.source === 'code-scanning' && entry.path ? 1 : 0)
        + (entry.source === 'dependabot' && entry.packageName ? 1 : 0)
}

function legacyEntryMatchesAlert(alert: GateAlert, entry: LegacyExemptionEntry): boolean {
    if (alert.severity !== 'high' || alert.source !== entry.source) {
        return false
    }
    if (alert.state === 'dismissed') {
        if (entry.category !== 'false-positive') {
            return false
        }
    } else if (entry.category === 'false-positive') {
        return false
    }
    if (entry.alertNumber !== undefined) {
        return alert.alertNumber === entry.alertNumber
    }
    if (entry.source === 'dependabot') {
        if (!entry.ghsaId) {
            return false
        }
        if (!alert.advisoryId || alert.advisoryId.toUpperCase() !== entry.ghsaId.toUpperCase()) {
            return false
        }
        if (entry.packageName && alert.packageName !== entry.packageName) {
            return false
        }
        return true
    }
    if (!entry.ruleId || alert.ruleId !== entry.ruleId) {
        return false
    }
    if (entry.path && alert.locationPath !== entry.path) {
        return false
    }
    return true
}

/**
 * 解析旧版 `.github/security-alert-exemptions.json`（version 1）：
 * - 文件级结构异常（非 JSON / 根非对象 / exemptions 非数组 / version 非 1）→ valid=false，fail-closed 无豁免；
 * - 单条非法（source / category / expiresAt / 身份字段缺失等）忽略并 warning，不影响其余合法条目。
 */
export function parseLegacySecurityAlertExemptions(bytes: Buffer): LegacyExemptionParseResult {
    const parsed = parseJsonStrict(bytes)
    if (!parsed.ok) {
        return { valid: false, entries: [], invalidEntries: 0, warnings: [safeSummary(parsed.error)] }
    }
    if (!isPlainObject(parsed.value)) {
        return { valid: false, entries: [], invalidEntries: 0, warnings: ['root must be an object'] }
    }
    if (hasRiskKeyDeep(parsed.value)) {
        return { valid: false, entries: [], invalidEntries: 0, warnings: ['forbidden prototype key'] }
    }
    if (parsed.value.version !== 1) {
        return { valid: false, entries: [], invalidEntries: 0, warnings: ['version must be 1'] }
    }
    const rawExemptions = parsed.value.exemptions
    if (!Array.isArray(rawExemptions)) {
        return { valid: false, entries: [], invalidEntries: 0, warnings: ['exemptions must be an array'] }
    }
    if (rawExemptions.length > MAX_LEGACY_EXEMPTION_ENTRIES) {
        return {
            valid: false,
            entries: [],
            invalidEntries: 0,
            warnings: [`exemptions exceeds ${MAX_LEGACY_EXEMPTION_ENTRIES} entries`],
        }
    }
    const entries: LegacyExemptionEntry[] = []
    const warnings: string[] = []
    let invalidEntries = 0
    rawExemptions.forEach((raw, index) => {
        const reasons: string[] = []
        const entry = validateLegacyEntry(raw, reasons)
        if (!entry || reasons.length > 0) {
            invalidEntries += 1
            if (warnings.length < 10) {
                warnings.push(safeSummary(`exemptions[${index}] invalid ignored: ${reasons.join(', ') || 'invalid'}`))
            }
            return
        }
        entries.push(entry)
    })
    return { valid: true, entries, invalidEntries, warnings }
}

function validateLegacyEntry(raw: unknown, reasons: string[]): LegacyExemptionEntry | null {
    if (!isPlainObject(raw)) {
        reasons.push('entry must be an object')
        return null
    }
    if (hasRiskKeyDeep(raw)) {
        reasons.push('forbidden prototype key')
        return null
    }
    const source = raw.source
    if (source !== 'dependabot' && source !== 'code-scanning') {
        reasons.push('invalid source')
    }
    const category = raw.category
    if (category !== 'no-fix' && category !== 'hard-fix' && category !== 'false-positive') {
        reasons.push('invalid category')
    }
    const expiresAt = typeof raw.expiresAt === 'string' ? raw.expiresAt.trim() : ''
    if (!isValidDateOnly(expiresAt)) {
        reasons.push('invalid expiresAt')
    }
    let alertNumber: number | undefined
    if (raw.alertNumber !== undefined) {
        if (typeof raw.alertNumber !== 'number' || !Number.isSafeInteger(raw.alertNumber) || raw.alertNumber <= 0) {
            reasons.push('invalid alertNumber')
        } else {
            alertNumber = raw.alertNumber
        }
    }
    const ghsaId = optionalString(raw.ghsaId)
    const packageName = optionalString(raw.package)
    const ruleId = optionalString(raw.ruleId)
    const path = optionalString(raw.path)
    if (ghsaId !== undefined && !GHSA_ID_PATTERN.test(ghsaId)) {
        reasons.push('invalid ghsaId')
    }
    if (packageName !== undefined && !PACKAGE_PATTERN.test(packageName)) {
        reasons.push('invalid package')
    }
    if (ruleId !== undefined && (!RULE_ID_PATTERN.test(ruleId)
        || ruleId.includes('..') || ruleId.includes('//') || ruleId.includes('*'))) {
        reasons.push('invalid ruleId')
    }
    if (path !== undefined && (!LEGACY_PATH_PATTERN.test(path)
        || path.startsWith('/') || path.includes('..') || path.includes('//') || path.includes('*'))) {
        reasons.push('invalid path')
    }
    if (alertNumber === undefined) {
        if (source === 'dependabot' && !ghsaId) {
            reasons.push('missing alertNumber or ghsaId')
        }
        if (source === 'code-scanning' && !ruleId) {
            reasons.push('missing alertNumber or ruleId')
        }
    }
    if (reasons.length > 0 || (source !== 'dependabot' && source !== 'code-scanning')
        || (category !== 'no-fix' && category !== 'hard-fix' && category !== 'false-positive')) {
        return null
    }
    return {
        source,
        category,
        expiresAt,
        ...(alertNumber !== undefined ? { alertNumber } : {}),
        ...(ghsaId ? { ghsaId } : {}),
        ...(packageName ? { packageName } : {}),
        ...(ruleId ? { ruleId } : {}),
        ...(path ? { path } : {}),
    }
}

function optionalString(value: unknown): string | undefined {
    if (typeof value !== 'string') {
        return undefined
    }
    const trimmed = value.trim()
    return trimmed ? trimmed : undefined
}

function isValidDateOnly(value: string): boolean {
    if (!DATE_ONLY_PATTERN.test(value)) {
        return false
    }
    const timestamp = Date.parse(`${value}T00:00:00.000Z`)
    if (!Number.isFinite(timestamp)) {
        return false
    }
    return new Date(timestamp).toISOString().slice(0, 10) === value
}

function utcDateString(date: Date): string {
    return date.toISOString().slice(0, 10)
}

function toWaiverAlertView(alert: GateAlert): WaiverAlertView {
    return {
        key: patrolAlertKey(alert),
        source: alert.source,
        state: alert.state,
        severity: alert.severity,
        packageEcosystem: alert.packageEcosystem,
        packageName: alert.packageName,
        manifestPath: alert.manifestPath,
        scope: alert.scope,
        installedVersion: alert.installedVersion,
        ghsaId: alert.advisoryId,
        cveIds: alert.cveIds,
        patchedVersionAvailable: alert.patchedVersionAvailable,
        ruleId: alert.ruleId,
        locationPath: alert.locationPath,
        classifications: alert.classifications,
    }
}

interface OctokitContentsItem {
    type?: string
    path?: string
    size?: number
    encoding?: string
    content?: string
}

/**
 * GitHub Contents API 只读读取器（固定路径白名单 + 普通文件 / 大小 / base64 校验）。
 * 404 视为缺失；其它错误、非普通文件、超限、编码不支持均按 error 返回（调用方 fail-closed）。
 */
export function createOctokitPatrolWaiverReader(client: Octokit, repository: string): PatrolWaiverReader {
    const parts = repository.split('/')
    const owner = parts.length === 2 ? parts[0] : undefined
    const repo = parts.length === 2 ? parts[1] : undefined
    return async (path: string): Promise<PatrolWaiverFileRead> => {
        if (!owner || !repo) {
            return { status: 'error', detail: 'invalid repository for remote waiver read' }
        }
        if (!ALLOWED_WAIVER_PATHS.has(path)) {
            return { status: 'error', detail: 'unsupported waiver path' }
        }
        try {
            const response = await client.rest.repos.getContent({ owner, repo, path })
            const data = response.data as OctokitContentsItem | OctokitContentsItem[] | null | undefined
            if (!data || Array.isArray(data)) {
                return { status: 'error', detail: 'remote waiver path is not a regular file' }
            }
            if (data.type !== 'file') {
                return { status: 'error', detail: 'remote waiver path is not a regular file' }
            }
            if (data.path !== path) {
                return { status: 'error', detail: 'remote waiver path mismatch' }
            }
            if (typeof data.size === 'number' && data.size > WAIVER_FILE_MAX_BYTES) {
                return { status: 'error', detail: `remote file exceeds ${WAIVER_FILE_MAX_BYTES} bytes` }
            }
            if (data.encoding !== 'base64' || typeof data.content !== 'string') {
                return { status: 'error', detail: 'remote file encoding is unsupported' }
            }
            const compact = data.content.replace(/\s+/g, '')
            const maxEncoded = Math.ceil(WAIVER_FILE_MAX_BYTES / 3) * 4
            if (compact.length > maxEncoded || !/^[A-Za-z0-9+/]*={0,2}$/.test(compact)) {
                return { status: 'error', detail: `remote file exceeds ${WAIVER_FILE_MAX_BYTES} bytes or is not valid base64` }
            }
            const bytes = Buffer.from(compact, 'base64')
            if (bytes.length > WAIVER_FILE_MAX_BYTES) {
                return { status: 'error', detail: `remote file exceeds ${WAIVER_FILE_MAX_BYTES} bytes` }
            }
            return { status: 'ok', bytes }
        } catch (error: unknown) {
            if (isNotFound(error)) {
                return { status: 'missing' }
            }
            const message = error instanceof Error ? error.message : String(error)
            return { status: 'error', detail: `remote waiver read failed: ${safeSummary(message)}` }
        }
    }
}

function isNotFound(error: unknown): boolean {
    return typeof error === 'object' && error !== null && 'status' in error
        && (error as { status?: unknown }).status === 404
}
