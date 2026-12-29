import type { WaiverFileRecord, WaiverInvalidEntry } from '@dependfix/core'
import {
    parseJsonStrict,
    readWaiverFile,
    readWaiverFileBytes,
    safeSummary,
    WAIVER_FILE_RELATIVE_PATH,
    WAIVER_MAX_ENTRIES,
} from '../waivers/read'
import { validateRepoV1V2Entries, type RepoV1WaiverEntry } from '../waivers/validate-v02'

const ROOT_ALLOWED_KEYS = new Set(['schemaVersion', 'waivers'])
const RISK_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

export interface RepoV1FileReadResult {
    record: WaiverFileRecord
    entries: RepoV1WaiverEntry[]
}

/**
 * 读取 repo-v1 豁免文件（.github/dependfix-waivers.json，只读 fail-closed）：
 * - schemaVersion 1：原样委托阶段 0 readWaiverFile（保持 Dependabot-only 语义不回归）；
 * - schemaVersion 2：按 v0.2 校验 Dependabot / Code Scanning 混合条目，重复 id 全废。
 * 文件级安全（软链/非普通文件/256KiB/真实路径/严格 JSON/原型键/≤200 条）与 v0.1 一致。
 */
export function readRepoV1File(workDir: string, repository?: string): RepoV1FileReadResult {
    const record: WaiverFileRecord = {
        ...(repository ? { repository } : {}),
        path: WAIVER_FILE_RELATIVE_PATH,
        status: 'missing',
        validEntries: 0,
        invalidEntries: 0,
        expiredEntries: 0,
        reviewDueEntries: 0,
    }
    const raw = readWaiverFileBytes(workDir)
    if (raw.status === 'missing') {
        return { record, entries: [] }
    }
    if (raw.status === 'invalid') {
        record.status = 'invalid'
        if (raw.digest) {
            record.digest = raw.digest
        }
        record.warnings = [raw.error ?? 'unknown read error']
        return { record, entries: [] }
    }
    record.digest = raw.digest
    const parsed = parseJsonStrict(raw.bytes ?? Buffer.alloc(0))
    if (!parsed.ok) {
        record.status = 'invalid'
        record.warnings = [parsed.error]
        return { record, entries: [] }
    }
    if (isPlainObject(parsed.value) && hasRiskKeyAtRoot(parsed.value)) {
        record.status = 'invalid'
        record.warnings = ['waiver file contains forbidden prototype key at root']
        return { record, entries: [] }
    }
    const root = parsed.value
    if (!isPlainObject(root)) {
        record.status = 'invalid'
        record.warnings = ['waiver file root must be an object']
        return { record, entries: [] }
    }
    if (root.schemaVersion === 1) {
        const v1 = readWaiverFile(workDir, repository)
        return {
            record: v1.record,
            entries: v1.entries.map((entry) => ({ ...entry, source: 'dependabot' as const })),
        }
    }
    const warnings: string[] = []
    const unknownRootKeys = Object.keys(root).filter((key) => !ROOT_ALLOWED_KEYS.has(key)).slice(0, 10)
    if (unknownRootKeys.length > 0) {
        warnings.push(safeSummary(`unknown top-level keys ignored: ${unknownRootKeys.join(', ')}`))
    }
    if (root.schemaVersion !== 2) {
        record.status = 'invalid'
        record.warnings = [...warnings, 'schemaVersion must be 1 or 2']
        return { record, entries: [] }
    }
    if (!Array.isArray(root.waivers)) {
        record.status = 'invalid'
        record.warnings = [...warnings, 'waivers must be an array']
        return { record, entries: [] }
    }
    if (root.waivers.length > WAIVER_MAX_ENTRIES) {
        record.status = 'invalid'
        record.warnings = [...warnings, `waivers exceeds ${WAIVER_MAX_ENTRIES} entries`]
        return { record, entries: [] }
    }
    record.status = 'valid'
    const validated = validateRepoV1V2Entries(root.waivers as unknown[])
    record.validEntries = validated.entries.length
    record.invalidEntries = validated.invalidDetails.length
    if (validated.invalidDetails.length > 0) {
        record.invalidEntryDetails = validated.invalidDetails.map((detail): WaiverInvalidEntry => ({ index: detail.index, reasons: detail.reasons }))
        warnings.push(`${validated.invalidDetails.length} waiver entry(ies) invalid`)
    }
    if (warnings.length > 0) {
        record.warnings = warnings
    }
    return { record, entries: validated.entries }
}

function hasRiskKeyAtRoot(value: Record<string, unknown>): boolean {
    return Object.keys(value).some((key) => RISK_KEYS.has(key))
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
}
