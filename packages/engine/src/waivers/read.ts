import { createHash } from 'node:crypto'
import { closeSync, constants, fstatSync, lstatSync, openSync, readSync, realpathSync } from 'node:fs'
import { join, sep } from 'node:path'
import type { WaiverFileRecord, WaiverInvalidEntry } from '@dependfix/core'
import { validateWaiverEntry } from './validate'
import { validateRepoV1V2Entries, type RepoV1WaiverEntry } from './validate-v02'

/** 固定豁免文件路径（相对 workDir；v0.1/v0.2 唯一事实源） */
export const WAIVER_FILE_RELATIVE_PATH = '.github/dependfix-waivers.json'
export const WAIVER_FILE_MAX_BYTES = 256 * 1024
export const WAIVER_MAX_ENTRIES = 200

const RISK_KEYS = new Set(['__proto__', 'constructor', 'prototype'])
const ROOT_ALLOWED_KEYS = new Set(['schemaVersion', 'waivers'])
const MAX_JSON_DEPTH = 64

export interface WaiverFileReadResult {
    record: WaiverFileRecord
    entries: RepoV1WaiverEntry[]
}

/**
 * 读取并校验 `.github/dependfix-waivers.json`（只读、fail-closed）。
 *
 * 按 schemaVersion 分派：
 * - 1：v0.1 Dependabot-only 语义（字段 / 策略 / 重复 id 校验与阶段 0 一致）；
 * - 2：v0.2 Dependabot + Code Scanning 混合条目（精确 source/ruleId/location 身份）。
 *
 * 目录 / 文件符号链接、非普通文件、超限、BOM、非法 UTF-8、重复 JSON 键、
 * 根结构非法均整文件失效；单条无效只废该条。不会抛出异常（降级为 warning）。
 */
function createWaiverRecord(repository?: string): WaiverFileRecord {
    return {
        ...(repository ? { repository } : {}),
        path: WAIVER_FILE_RELATIVE_PATH,
        status: 'missing',
        validEntries: 0,
        invalidEntries: 0,
        expiredEntries: 0,
        reviewDueEntries: 0,
    }
}

/** 解析已知字节内容的豁免文件（本地读文件与 GitHub Contents API 只读加载共用校验/解析口径）。 */
export function parseWaiverFileBytes(bytes: Buffer, repository?: string): WaiverFileReadResult {
    const record = createWaiverRecord(repository)
    record.digest = createHash('sha256').update(bytes).digest('hex')
    const parsed = parseJsonStrict(bytes)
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
    const warnings: string[] = []
    const unknownRootKeys = Object.keys(root).filter((key) => !ROOT_ALLOWED_KEYS.has(key) && key !== '__proto__').slice(0, 10)
    if (unknownRootKeys.length > 0) {
        warnings.push(safeSummary(`unknown top-level keys ignored: ${unknownRootKeys.join(', ')}`))
    }
    if (root.schemaVersion === 1) {
        record.schemaVersion = 1
        return readV1Waivers(record, root, warnings)
    }
    if (root.schemaVersion === 2) {
        record.schemaVersion = 2
        return readV2Waivers(record, root, warnings)
    }
    record.status = 'invalid'
    record.warnings = [...warnings, 'schemaVersion must be 1 or 2']
    return { record, entries: [] }
}

export function readWaiverFile(workDir: string, repository?: string): WaiverFileReadResult {
    const raw = readWaiverFileBytes(workDir)
    if (raw.status === 'ok') {
        const parsed = parseWaiverFileBytes(raw.bytes ?? Buffer.alloc(0), repository)
        // 本地读取已确认 digest（大文件超限/非法读在 raw 分支处理，digest 与本地 raw 一致）
        if (parsed.record.digest && raw.digest) {
            parsed.record.digest = raw.digest
        }
        return parsed
    }
    const record = createWaiverRecord(repository)
    if (raw.status === 'missing') {
        return { record, entries: [] }
    }
    record.status = 'invalid'
    const warnings = [raw.error ?? 'unknown read error']
    // 可读普通文件即使内容无效也保留数据风险摘要；读取失败 / 非普通 / 超限时 digest 缺失
    if (raw.digest) {
        record.digest = raw.digest
    }
    record.warnings = warnings
    return { record, entries: [] }
}

function readV1Waivers(record: WaiverFileRecord, root: Record<string, unknown>, warnings: string[]): WaiverFileReadResult {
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
    const validated = root.waivers.map((rawEntry, index) => validateWaiverEntry(rawEntry, index))
    // 重复 id：涉及的所有条目均无效（fail-closed，不取前者 / 后者）
    const idCounts = new Map<string, number>()
    for (const rawEntry of root.waivers) {
        if (!isPlainObject(rawEntry) || typeof rawEntry.id !== 'string') {
            continue
        }
        idCounts.set(rawEntry.id, (idCounts.get(rawEntry.id) ?? 0) + 1)
    }
    const entries: RepoV1WaiverEntry[] = []
    const invalidDetails: WaiverInvalidEntry[] = []
    for (let index = 0; index < validated.length; index++) {
        const result = validated[index]
        const reasons = [...result.reasons]
        const rawEntry = (root.waivers as unknown[])[index]
        const duplicateId = result.entry && typeof rawEntry === 'object' && rawEntry !== null
            && idCounts.get(result.entry.id) !== undefined
            && (idCounts.get(result.entry.id) ?? 0) > 1
        if (duplicateId) {
            reasons.push('duplicate id')
        }
        if (result.entry && reasons.length === 0) {
            entries.push({ ...result.entry, source: 'dependabot' })
        } else if (reasons.length > 0) {
            invalidDetails.push({ index, reasons: [...new Set(reasons)] })
        }
    }
    record.validEntries = entries.length
    record.invalidEntries = invalidDetails.length
    if (invalidDetails.length > 0) {
        record.invalidEntryDetails = invalidDetails
        warnings.push(`${invalidDetails.length} waiver entry(ies) invalid`)
    }
    if (warnings.length > 0) {
        record.warnings = warnings
    }
    return { record, entries }
}

function readV2Waivers(record: WaiverFileRecord, root: Record<string, unknown>, warnings: string[]): WaiverFileReadResult {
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

export interface SafeReadResult {
    status: 'missing' | 'invalid' | 'ok'
    bytes?: Buffer
    digest?: string
    error?: string
}

export function readWaiverFileBytes(workDir: string): SafeReadResult {
    const githubDir = join(workDir, '.github')
    let githubStat: ReturnType<typeof lstatSync>
    try {
        githubStat = lstatSync(githubDir)
    } catch (error: unknown) {
        if (isEnoent(error)) {
            return { status: 'missing' }
        }
        return { status: 'invalid', error: `cannot inspect .github directory: ${errorSummary(error)}` }
    }
    if (!githubStat.isDirectory() || githubStat.isSymbolicLink()) {
        return { status: 'invalid', error: '.github is not a real directory (symlink / non-directory)' }
    }

    const filePath = join(githubDir, 'dependfix-waivers.json')
    let fileStat: ReturnType<typeof lstatSync>
    try {
        fileStat = lstatSync(filePath)
    } catch (error: unknown) {
        if (isEnoent(error)) {
            return { status: 'missing' }
        }
        return { status: 'invalid', error: `cannot inspect waiver file: ${errorSummary(error)}` }
    }
    if (fileStat.isSymbolicLink() || !fileStat.isFile()) {
        return { status: 'invalid', error: 'waiver file is not a regular file' }
    }
    if (fileStat.size > WAIVER_FILE_MAX_BYTES) {
        return { status: 'invalid', error: `waiver file exceeds ${WAIVER_FILE_MAX_BYTES} bytes` }
    }
    try {
        const realWorkDir = realpathSync(workDir)
        const realFile = realpathSync(filePath)
        if (!realFile.startsWith(realWorkDir + sep) || realFile !== join(realWorkDir, '.github', 'dependfix-waivers.json')) {
            return { status: 'invalid', error: 'waiver file resolves outside workDir' }
        }
    } catch (error: unknown) {
        return { status: 'invalid', error: `cannot resolve waiver path: ${errorSummary(error)}` }
    }

    let fd: number | undefined
    try {
        fd = openSync(filePath, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
        const stat = fstatSync(fd)
        if (!stat.isFile()) {
            return { status: 'invalid', error: 'waiver file fd is not a regular file' }
        }
        if (stat.size > WAIVER_FILE_MAX_BYTES) {
            return { status: 'invalid', error: `waiver file exceeds ${WAIVER_FILE_MAX_BYTES} bytes` }
        }
        const buffer = Buffer.allocUnsafe(WAIVER_FILE_MAX_BYTES + 1)
        let offset = 0
        while (offset < buffer.length) {
            const read = readSync(fd, buffer, offset, buffer.length - offset, offset)
            if (read === 0) {
                break
            }
            offset += read
        }
        if (offset > WAIVER_FILE_MAX_BYTES) {
            return { status: 'invalid', error: `waiver file exceeds ${WAIVER_FILE_MAX_BYTES} bytes` }
        }
        const bytes = buffer.subarray(0, offset)
        return {
            status: 'ok',
            bytes,
            digest: createHash('sha256').update(bytes).digest('hex'),
        }
    } catch (error: unknown) {
        return { status: 'invalid', error: `cannot read waiver file: ${errorSummary(error)}` }
    } finally {
        if (fd !== undefined) {
            closeSync(fd)
        }
    }
}

export function parseJsonStrict(bytes: Buffer): { ok: true, value: unknown } | { ok: false, error: string } {
    if (bytes.length >= 3 && bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF) {
        return { ok: false, error: 'waiver file must not contain UTF-8 BOM' }
    }
    let text: string
    try {
        text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    } catch {
        return { ok: false, error: 'waiver file is not valid UTF-8' }
    }
    if (exceedsMaxJsonDepth(text, MAX_JSON_DEPTH)) {
        return { ok: false, error: `JSON nesting exceeds ${MAX_JSON_DEPTH} levels` }
    }
    let value: unknown
    try {
        value = JSON.parse(text)
    } catch (error: unknown) {
        return { ok: false, error: `invalid JSON: ${errorSummary(error)}` }
    }
    if (hasDuplicateJsonKeys(text)) {
        return { ok: false, error: 'waiver file contains duplicate JSON keys' }
    }
    return { ok: true, value }
}

function exceedsMaxJsonDepth(text: string, maxDepth: number): boolean {
    let depth = 0
    let inString = false
    let escaped = false
    for (const ch of text) {
        if (inString) {
            if (escaped) {
                escaped = false
            } else if (ch === '\\') {
                escaped = true
            } else if (ch === '"') {
                inString = false
            }
            continue
        }
        if (ch === '"') {
            inString = true
        } else if (ch === '{' || ch === '[') {
            depth++
            if (depth > maxDepth) {
                return true
            }
        } else if (ch === '}' || ch === ']') {
            depth--
        }
    }
    return false
}

function hasDuplicateJsonKeys(text: string): boolean {
    let duplicate = false
    function skipWs(index: number): number {
        while (index < text.length && /\s/.test(text[index]!)) {
            index++
        }
        return index
    }
    function scanString(index: number): { next: number, value: string } {
        let i = index + 1
        let value = ''
        while (i < text.length) {
            const ch = text[i]!
            if (ch === '\\') {
                const esc = text[i + 1]
                if (esc === 'u') {
                    value += String.fromCharCode(Number.parseInt(text.slice(i + 2, i + 6), 16))
                    i += 6
                    continue
                }
                const map: Record<string, string> = { '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' }
                value += map[esc ?? ''] ?? esc ?? ''
                i += 2
                continue
            }
            if (ch === '"') {
                return { next: i + 1, value }
            }
            value += ch
            i++
        }
        return { next: i, value }
    }
    function scanValue(index: number): number {
        let i = skipWs(index)
        const ch = text[i]
        if (ch === '"') {
            return scanString(i).next
        }
        if (ch === '{') {
            i = skipWs(i + 1)
            if (text[i] === '}') {
                return i + 1
            }
            const keys = new Set<string>()
            while (i < text.length) {
                i = skipWs(i)
                if (text[i] !== '"') {
                    return i
                }
                const keyResult = scanString(i)
                if (keys.has(keyResult.value)) {
                    duplicate = true
                }
                keys.add(keyResult.value)
                i = skipWs(keyResult.next)
                if (text[i] === ':') {
                    i = skipWs(i + 1)
                }
                i = scanValue(i)
                i = skipWs(i)
                if (text[i] === ',') {
                    i = skipWs(i + 1)
                    continue
                }
                if (text[i] === '}') {
                    return i + 1
                }
                return i
            }
        }
        if (ch === '[') {
            i = skipWs(i + 1)
            if (text[i] === ']') {
                return i + 1
            }
            while (i < text.length) {
                i = scanValue(i)
                i = skipWs(i)
                if (text[i] === ',') {
                    i = skipWs(i + 1)
                    continue
                }
                if (text[i] === ']') {
                    return i + 1
                }
                return i
            }
        }
        while (i < text.length && !/[\s,}\]]/.test(text[i]!)) {
            i++
        }
        return i
    }
    scanValue(0)
    return duplicate
}

function hasRiskKeyAtRoot(value: Record<string, unknown>): boolean {
    return Object.keys(value).some((key) => RISK_KEYS.has(key))
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isEnoent(error: unknown): boolean {
    return typeof error === 'object' && error !== null && 'code' in error && (error as { code?: string }).code === 'ENOENT'
}

function errorSummary(error: unknown): string {
    const message = error instanceof Error ? error.message : String(error)
    return safeSummary(message)
}

export function safeSummary(text: string): string {
    const chars: string[] = []
    for (const ch of text) {
        const code = ch.codePointAt(0) ?? 0
        if (code <= 0x1F || (code >= 0x7F && code <= 0x9F)) {
            chars.push(' ')
        } else if (ch === '<') {
            chars.push('&lt;')
        } else if (ch === '>') {
            chars.push('&gt;')
        } else if (ch === '&') {
            chars.push('&amp;')
        } else {
            chars.push(ch)
        }
    }
    const sanitized = chars.join('').trim()
    return sanitized.length > 200 ? `${sanitized.slice(0, 200)}…` : sanitized
}
