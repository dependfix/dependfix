import type { Octokit } from '@octokit/rest'
import type { WaiverFileRecord } from '@dependfix/core'
import {
    parseWaiverFileBytes,
    safeSummary,
    WAIVER_FILE_MAX_BYTES,
    WAIVER_FILE_RELATIVE_PATH,
    type WaiverFileReadResult,
} from './read'

/**
 * report-only 平台执行器不 clone 目标仓库时，从 GitHub Contents API 只读加载
 * `.github/dependfix-waivers.json`。返回值与本地读取同口径；404 返回 null（按缺失处理，
 * 不抑制任何告警），其它错误 / 非普通文件 / 超限 / 编码不支持一律 invalid（fail-closed）。
 */
export async function fetchRemoteWaiverFile(
    client: Octokit | null | undefined,
    repository: string,
): Promise<WaiverFileReadResult | null> {
    if (!client) {
        return null
    }
    const [owner, name] = repository.split('/')
    if (!owner || !name) {
        return invalidWaiverResult('invalid repository for remote waiver file read', repository)
    }
    try {
        const response = await client.rest.repos.getContent({
            owner,
            repo: name,
            path: WAIVER_FILE_RELATIVE_PATH,
        })
        const data = response.data
        if (Array.isArray(data) || data.type !== 'file') {
            return invalidWaiverResult('remote waiver path is not a regular file', repository)
        }
        if (data.path !== WAIVER_FILE_RELATIVE_PATH) {
            return invalidWaiverResult('remote waiver path mismatch', repository)
        }
        if (typeof data.size === 'number' && data.size > WAIVER_FILE_MAX_BYTES) {
            return invalidWaiverResult(`remote waiver file exceeds ${WAIVER_FILE_MAX_BYTES} bytes`, repository)
        }
        if (data.encoding !== 'base64' || typeof data.content !== 'string') {
            return invalidWaiverResult('remote waiver file encoding is unsupported', repository)
        }
        const maxEncoded = Math.ceil(WAIVER_FILE_MAX_BYTES / 3) * 4
        if (data.content.length > maxEncoded + 4) {
            return invalidWaiverResult(`remote waiver file exceeds ${WAIVER_FILE_MAX_BYTES} bytes`, repository)
        }
        const bytes = Buffer.from(data.content, 'base64')
        if (bytes.length > WAIVER_FILE_MAX_BYTES) {
            return invalidWaiverResult(`remote waiver file exceeds ${WAIVER_FILE_MAX_BYTES} bytes`, repository)
        }
        return parseWaiverFileBytes(bytes, repository)
    } catch (error) {
        if (hasStatus(error, 404)) {
            return null
        }
        const message = error instanceof Error ? error.message : String(error)
        return invalidWaiverResult(`remote waiver file read failed: ${safeSummary(message)}`, repository)
    }
}

function hasStatus(error: unknown, status: number): boolean {
    return typeof error === 'object' && error !== null && 'status' in error
        && (error as { status?: unknown }).status === status
}

function invalidWaiverResult(warning: string, repository?: string): WaiverFileReadResult {
    const record: WaiverFileRecord = {
        ...(repository ? { repository } : {}),
        path: WAIVER_FILE_RELATIVE_PATH,
        status: 'invalid',
        validEntries: 0,
        invalidEntries: 0,
        expiredEntries: 0,
        reviewDueEntries: 0,
        warnings: [safeSummary(warning)],
    }
    return { record, entries: [] }
}
