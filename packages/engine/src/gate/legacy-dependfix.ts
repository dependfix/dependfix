import { createEmptyWaiverEvaluation, gateAlertKey, type GateAlert, type GateWaiverEvaluation, type GateWaiverFileInfo } from './types'
import { isPlainObject, legacyKey, readJsonFile } from './legacy-io'

export const DEPENDFIX_RELEASE_LEDGER_PATH = '.github/release-security-exemptions.json'

export interface DependfixReleaseEntry {
    source: 'dependabot' | 'code-scanning'
    id: string
    category: 'no-fix' | 'hard-fix' | 'false-positive'
    location?: string
}

/**
 * legacy-release 适配：只读回放 dependfix 现行发布台账 `.github/release-security-exemptions.json`。
 * 语义与 `scripts/check-release-security-alerts.mjs` 一致：critical 不可登记、high 需按状态匹配
 * category、Code Scanning 按实例 location 精确匹配；文件缺失 / 非法 / 重复条目 fail-closed。
 */
export function evaluateDependfixRelease(workDir: string, alerts: readonly GateAlert[]): GateWaiverEvaluation {
    const evaluation = createEmptyWaiverEvaluation('legacy-release', 'dependfix-release')
    evaluation.waiver.path = DEPENDFIX_RELEASE_LEDGER_PATH
    evaluation.waiver.paths = [DEPENDFIX_RELEASE_LEDGER_PATH]
    const read = readJsonFile(workDir, DEPENDFIX_RELEASE_LEDGER_PATH)
    evaluation.waiver.present = read.status !== 'missing'
    if (read.digest) {
        evaluation.waiver.digest = read.digest
    }
    const file: GateWaiverFileInfo = {
        path: DEPENDFIX_RELEASE_LEDGER_PATH,
        status: read.status === 'ok' ? 'valid' : read.status,
        ...(read.digest ? { digest: read.digest } : {}),
        ...(read.status === 'invalid' ? { errors: [read.error] } : {}),
    }
    evaluation.waiver.files = [file]
    if (read.status !== 'ok') {
        evaluation.invalidFiles = 1
        const message = read.status === 'missing' ? `legacy ledger missing: ${DEPENDFIX_RELEASE_LEDGER_PATH}` : read.error
        evaluation.errors.push(message)
        evaluation.waiver.errors = [...evaluation.errors]
        file.errors = [message]
        if (read.status === 'missing') {
            file.status = 'missing'
        }
        return evaluation
    }

    const parsed = parseDependfixRelease(read.value)
    if (parsed.errors.length > 0) {
        evaluation.invalidFiles = 1
        evaluation.invalidEntries = parsed.errors.length
        evaluation.errors.push(...parsed.errors)
        evaluation.waiver.errors = [...evaluation.errors]
        file.status = 'invalid'
        file.errors = [...parsed.errors]
        return evaluation
    }
    evaluation.waiver.validEntries = parsed.entries.length

    const used = new Set<number>()
    for (const alert of alerts) {
        if (alert.severity !== 'high') {
            continue
        }
        const hits: number[] = []
        parsed.entries.forEach((entry, index) => {
            if (dependfixEntryMatches(alert, entry)) {
                hits.push(index)
            }
        })
        if (hits.length === 0) {
            continue
        }
        const primaryIndex = hits[0]!
        const primary = parsed.entries[primaryIndex]!
        evaluation.matched.set(gateAlertKey(alert), {
            waiverId: primary.id,
            category: primary.category,
        })
        if (hits.length > 1) {
            evaluation.duplicateMatches += 1
        }
        for (const hit of hits) {
            used.add(hit)
        }
    }
    evaluation.unusedEntries = parsed.entries.length - used.size
    return evaluation
}

export function parseDependfixRelease(value: unknown): { entries: DependfixReleaseEntry[], errors: string[] } {
    const errors: string[] = []
    if (!isPlainObject(value) || !Array.isArray(value.exemptions)) {
        return { entries: [], errors: ['legacy ledger must be an object with exemptions array'] }
    }
    const entries: DependfixReleaseEntry[] = []
    const required = ['source', 'id', 'severity', 'category', 'target', 'path', 'reason', 'review', 'tracking']
    const seen = new Set<string>()
    value.exemptions.forEach((raw, index) => {
        const prefix = `exemptions[${index}]`
        if (!isPlainObject(raw)) {
            errors.push(`${prefix} must be an object`)
            return
        }
        for (const field of required) {
            if (typeof raw[field] !== 'string' || raw[field].trim() === '') {
                errors.push(`${prefix}.${field} must be a non-empty string`)
            }
        }
        const source = typeof raw.source === 'string' ? raw.source : ''
        if (source !== 'dependabot' && source !== 'code-scanning') {
            errors.push(`${prefix}.source must be dependabot or code-scanning`)
        }
        if (raw.severity === 'critical') {
            errors.push(`${prefix}.severity must not be critical (critical cannot be waived)`)
        } else if (raw.severity !== 'high') {
            errors.push(`${prefix}.severity must be high`)
        }
        const category = typeof raw.category === 'string' ? raw.category : ''
        if (!['no-fix', 'hard-fix', 'false-positive'].includes(category)) {
            errors.push(`${prefix}.category must be no-fix / hard-fix / false-positive`)
        }
        const location = typeof raw.location === 'string' ? raw.location : ''
        if (source === 'code-scanning' && location.trim() === '') {
            errors.push(`${prefix}.location is required for code-scanning`)
        }
        const id = String(raw.id ?? '').trim()
        const identity = location.trim() !== '' ? `${legacyKey(source, id)}:${location}` : legacyKey(source, id)
        if (seen.has(identity)) {
            errors.push(`${prefix} duplicates an earlier exemption identity`)
        }
        seen.add(identity)
        if ((source === 'dependabot' || source === 'code-scanning')
            && ['no-fix', 'hard-fix', 'false-positive'].includes(category) && raw.severity === 'high' && id) {
            entries.push({
                source,
                id,
                category: category as DependfixReleaseEntry['category'],
                ...(source === 'code-scanning' ? { location } : {}),
            })
        }
    })
    return { entries: errors.length > 0 ? [] : entries, errors }
}

function dependfixEntryMatches(alert: GateAlert, entry: DependfixReleaseEntry): boolean {
    if (alert.source !== entry.source || alert.severity !== 'high') {
        return false
    }
    if (legacyKey(entry.source, entry.id) !== legacyKey(alert.source, alert.id)) {
        return false
    }
    const dismissed = alert.state === 'dismissed'
    if ((entry.category === 'false-positive') !== dismissed) {
        return false
    }
    if (alert.source === 'code-scanning') {
        return entry.location === (alert.locationPath ?? '')
    }
    return true
}
