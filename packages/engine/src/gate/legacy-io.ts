import { createHash } from 'node:crypto'
import {
    closeSync,
    constants,
    fstatSync,
    lstatSync,
    openSync,
    readSync,
    realpathSync,
    type Stats,
} from 'node:fs'
import { join, sep } from 'node:path'
import { parseJsonStrict, safeSummary, WAIVER_FILE_MAX_BYTES } from '../waivers/read'

export type JsonReadResult =
    | { status: 'missing', digest?: string }
    | { status: 'invalid', error: string, digest?: string }
    | { status: 'ok', value: unknown, digest?: string }

type RawFileResult =
    | { status: 'missing' }
    | { status: 'invalid', error: string }
    | { status: 'ok', bytes: Buffer, digest: string }

/** 读取固定相对路径的 legacy JSON 台账（拒绝软链 / 非普通文件 / 超限 / 重复键 / 无效 UTF-8）。 */
export function readJsonFile(workDir: string, relativePath: string): JsonReadResult {
    const raw = readFixedFile(workDir, relativePath)
    if (raw.status !== 'ok') {
        return raw
    }
    const parsed = parseJsonStrict(raw.bytes)
    if (!parsed.ok) {
        return { status: 'invalid', error: parsed.error, digest: raw.digest }
    }
    return { status: 'ok', value: parsed.value, digest: raw.digest }
}

function readFixedFile(workDir: string, relativePath: string): RawFileResult {
    const segments = relativePath.split('/')
    let current = workDir
    try {
        for (const segment of segments.slice(0, -1)) {
            current = join(current, segment)
            let stat: Stats
            try {
                stat = lstatSync(current)
            } catch (error) {
                if (isEnoent(error)) {
                    return { status: 'missing' }
                }
                throw error
            }
            if (stat.isSymbolicLink() || !stat.isDirectory()) {
                return { status: 'invalid', error: `ledger path contains symlink or non-directory: ${segment}` }
            }
        }
        const filePath = join(current, segments[segments.length - 1]!)
        let lstat: Stats
        try {
            lstat = lstatSync(filePath)
        } catch (error) {
            if (isEnoent(error)) {
                return { status: 'missing' }
            }
            throw error
        }
        if (lstat.isSymbolicLink() || !lstat.isFile()) {
            return { status: 'invalid', error: 'ledger is not a regular file' }
        }
        if (lstat.size > WAIVER_FILE_MAX_BYTES) {
            return { status: 'invalid', error: `ledger exceeds ${WAIVER_FILE_MAX_BYTES} bytes` }
        }
        const realWorkDir = realpathSync(workDir)
        const realFile = realpathSync(filePath)
        if (!realFile.startsWith(realWorkDir + sep) || realFile !== join(realWorkDir, ...segments)) {
            return { status: 'invalid', error: 'ledger resolves outside workDir' }
        }
        const fd = openSync(filePath, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
        try {
            const stat: Stats = fstatSync(fd)
            if (!stat.isFile() || stat.size > WAIVER_FILE_MAX_BYTES) {
                return { status: 'invalid', error: 'ledger file changed or exceeds size limit' }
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
                return { status: 'invalid', error: `ledger exceeds ${WAIVER_FILE_MAX_BYTES} bytes` }
            }
            const bytes = buffer.subarray(0, offset)
            const digest = createHash('sha256').update(bytes).digest('hex')
            return { status: 'ok', bytes, digest }
        } finally {
            closeSync(fd)
        }
    } catch (error) {
        return { status: 'invalid', error: safeSummary(error instanceof Error ? error.message : String(error)) }
    }
}

export function uniqueStrings(value: unknown): string[] {
    if (!Array.isArray(value)) {
        return []
    }
    return [...new Set(value.filter((item): item is string => typeof item === 'string').map((item) => item.trim()).filter(Boolean))].sort()
}

export function normalizeReviewBy(value: unknown): string | null {
    const raw = typeof value === 'string' ? value.trim() : ''
    if (!raw) {
        return null
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
        return null
    }
    const parsed = new Date(`${raw}T00:00:00.000Z`)
    if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== raw) {
        return null
    }
    return raw
}

export function legacyKey(source: string, id: string): string {
    return `${source}:${id.trim().toUpperCase()}`
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isEnoent(error: unknown): boolean {
    return typeof error === 'object' && error !== null && 'code' in error && (error as { code?: string }).code === 'ENOENT'
}

export function utcDateString(date: Date): string {
    return date.toISOString().slice(0, 10)
}

export function addDaysUtc(date: string, days: number): string {
    const timestamp = Date.parse(`${date}T00:00:00.000Z`)
    return new Date(timestamp + days * 86_400_000).toISOString().slice(0, 10)
}
