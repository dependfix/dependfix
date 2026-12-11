/**
 * 审计台账解析（`docs/design/governance/audit-ledger.md`）。
 *
 * 台账表头固定为 `日期 / 范围 / 深度 / 结论 / blocker / 证据 / 备注`；
 * `check-audit-cadence` 与 `check-release-audit` 共用本模块，保证口径一致。
 *
 * 设计原则：纯函数 + 固定错误格式，便于 vitest 直接覆盖。
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

export const AUDIT_LEDGER_REL = 'docs/design/governance/audit-ledger.md'
export const LEDGER_HEADER = ['日期', '范围', '深度', '结论', 'blocker', '证据', '备注']
export const AUDIT_SCOPES = ['security', 'ui', 'both']
export const AUDIT_DEPTHS = ['quick', 'standard', 'deep']
export const AUDIT_RESULTS = ['pass', 'reject']
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/

/** 真实存在的 YYYY-MM-DD（拒绝 2026-13-01 这类格式合法但日历非法的日期）。 */
export function isRealIsoDate(value) {
    if (!ISO_DATE_RE.test(value)) {
        return false
    }
    const [year, month, day] = value.split('-').map(Number)
    const date = new Date(Date.UTC(year, month - 1, day))
    return date.getUTCFullYear() === year
        && date.getUTCMonth() === month - 1
        && date.getUTCDate() === day
}

/** UI 审计范围（用户界面相关记录）。 */
export function isUiScope(scope) {
    return scope === 'ui' || scope === 'both'
}

/** 安全审计范围。 */
export function isSecurityScope(scope) {
    return scope === 'security' || scope === 'both'
}

function splitRow(line) {
    const trimmed = line.trim()
    if (!trimmed.startsWith('|')) {
        return null
    }
    return trimmed.split('|').slice(1, -1).map((cell) => cell.trim())
}

function isSeparator(cells) {
    return cells.every((cell) => /^:?-+:?$/.test(cell))
}

/**
 * 解析台账 Markdown。
 * @returns {{ entries: Array<{date: string, scope: string, depth: string, result: string, blockers: number, evidence: string, notes: string, line: number}>, errors: string[] }}
 */
export function parseAuditLedger(markdown) {
    const lines = markdown.split(/\r?\n/)
    const errors = []
    const headerIndex = lines.findIndex((line) => {
        const cells = splitRow(line)
        return cells !== null && cells.length >= LEDGER_HEADER.length && LEDGER_HEADER.every((header, index) => cells[index] === header)
    })
    if (headerIndex === -1) {
        return { entries: [], errors: ['台账缺少固定表头（日期 / 范围 / 深度 / 结论 / blocker / 证据 / 备注）'] }
    }
    const entries = []
    for (let index = headerIndex + 1; index < lines.length; index += 1) {
        const cells = splitRow(lines[index])
        if (cells === null) {
            if (lines[index].trim() === '') {
                continue
            }
            break
        }
        if (isSeparator(cells)) {
            continue
        }
        if (cells.length < LEDGER_HEADER.length) {
            errors.push(`第 ${index + 1} 行列数不足（需要 ${LEDGER_HEADER.length} 列）`)
            continue
        }
        const [date, scope, depth, result, blockersRaw, evidence, notes = ''] = cells
        if (!isRealIsoDate(date)) {
            errors.push(`第 ${index + 1} 行日期不是有效 YYYY-MM-DD：${date}`)
        }
        if (!AUDIT_SCOPES.includes(scope)) {
            errors.push(`第 ${index + 1} 行范围非法：${scope}`)
        }
        if (!AUDIT_DEPTHS.includes(depth)) {
            errors.push(`第 ${index + 1} 行深度非法：${depth}`)
        }
        if (!AUDIT_RESULTS.includes(result)) {
            errors.push(`第 ${index + 1} 行结论非法：${result}`)
        }
        if (!/^\d+$/.test(blockersRaw)) {
            errors.push(`第 ${index + 1} 行 blocker 不是非负整数：${blockersRaw}`)
        }
        if (!evidence) {
            errors.push(`第 ${index + 1} 行缺少证据指针`)
        }
        entries.push({
            date,
            scope,
            depth,
            result,
            blockers: /^\d+$/.test(blockersRaw) ? Number(blockersRaw) : 0,
            evidence,
            notes,
            line: index + 1,
        })
    }
    if (entries.length === 0) {
        errors.push('台账没有记录行')
    }
    return { entries, errors }
}

/** 读取仓库内台账；文件缺失时返回空记录 + 错误。 */
export function readAuditLedger(root) {
    const file = join(root, AUDIT_LEDGER_REL)
    try {
        return { file, ...parseAuditLedger(readFileSync(file, 'utf8')) }
    } catch {
        return { file, entries: [], errors: [`台账不存在或不可读：${AUDIT_LEDGER_REL}`] }
    }
}

function byDate(entries) {
    return [...entries].sort((left, right) => left.date.localeCompare(right.date))
}

/**
 * 取满足范围与起始日期的最新记录。
 * @param {Array} entries
 * @param {{ scope?: 'ui'|'security', since?: string }} options
 */
export function latestAuditEntry(entries, { scope, since } = {}) {
    let matchesScope = () => true
    if (scope === 'ui') {
        matchesScope = isUiScope
    } else if (scope === 'security') {
        matchesScope = isSecurityScope
    }
    const filtered = entries.filter((entry) => matchesScope(entry.scope) && (!since || entry.date >= since))
    return byDate(filtered).at(-1) ?? null
}
