/**
 * check-audit-cadence：审计节奏与台账机检（口径见 `docs/standards/audit.md`）。
 *
 * 校验 AGENTS.md「审计策略」表与 `docs/design/governance/audit-ledger.md`：
 * - 字段齐全、日期为 ISO、important 必须每周、evidencePath 存在；
 * - lastAudit 取台账最新记录日期，nextAudit = lastAudit + securityCadence，不得逾期；
 * - externalExposure != none 且 tier=normal 时必须有降级字段。
 *
 * 设计原则：纯函数 + CLI 入口守卫；不联网、不调用外部 API。
 * 退出码：0 通过 / 1 发现问题 / 2 参数错误。
 *
 * 用法：
 *   node scripts/check-audit-cadence.mjs
 *   node scripts/check-audit-cadence.mjs --today=2026-12-12 --json
 */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { getCliArgs, isDirectExecution } from './shared/cli.mjs'
import { isRealIsoDate, readAuditLedger } from './shared/audit-ledger.mjs'

const REPO_ROOT = join(fileURLToPath(import.meta.url), '..', '..')
export const AGENTS_REL = 'AGENTS.md'
export const AUDIT_HEADING = '## 审计策略'
export const REQUIRED_FIELDS = [
    'tier',
    'externalExposure',
    'securityCadence',
    'uiCadence',
    'confirmedBy',
    'confirmedAt',
    'evidencePath',
]
export const DOWNGRADE_FIELDS = ['downgradeApprovedBy', 'downgradeReason', 'downgradeExpiresAt']
const CADENCES = ['weekly', 'monthly']

function splitRow(line) {
    const trimmed = line.trim()
    if (!trimmed.startsWith('|')) {
        return null
    }
    return trimmed.split('|').slice(1, -1).map((cell) => cell.trim())
}

/** 解析 AGENTS.md 的「审计策略」两列表。 */
export function parseAuditPolicy(markdown) {
    const lines = markdown.split(/\r?\n/)
    const headingIndex = lines.findIndex((line) => line.trim() === AUDIT_HEADING)
    if (headingIndex === -1) {
        return { values: {}, errors: [`缺少「${AUDIT_HEADING}」章节`], line: 1 }
    }
    const values = {}
    let started = false
    let lineNumber = headingIndex + 1
    for (let index = headingIndex + 1; index < lines.length; index += 1) {
        const line = lines[index]
        if (/^##\s/.test(line.trim())) {
            break
        }
        const cells = splitRow(line)
        if (cells === null) {
            if (started && line.trim() !== '') {
                break
            }
            continue
        }
        if (cells.length < 2) {
            continue
        }
        const [key, value] = cells
        if (key === '项' || /^:?-+:?$/.test(key)) {
            continue
        }
        if (!key || !value) {
            continue
        }
        values[key] = value
        started = true
        lineNumber = index + 1
    }
    return { values, errors: [], line: lineNumber }
}

/** 校验策略字段；`evidenceExists` 由调用方注入，便于单测。 */
export function evaluateAuditPolicy({ values, evidenceExists = true }) {
    const errors = []
    for (const field of REQUIRED_FIELDS) {
        if (!values[field]) {
            errors.push(`缺少字段 ${field}`)
        }
    }
    if (values.tier && !['important', 'normal'].includes(values.tier)) {
        errors.push(`tier 非法：${values.tier}`)
    }
    if (values.securityCadence && !CADENCES.includes(values.securityCadence)) {
        errors.push(`securityCadence 非法：${values.securityCadence}`)
    }
    if (values.uiCadence && values.uiCadence !== '不适用' && !/weekly|monthly/.test(values.uiCadence)) {
        errors.push(`uiCadence 非法：${values.uiCadence}`)
    }
    if (values.tier === 'important') {
        if (values.securityCadence !== 'weekly') {
            errors.push('tier=important 时 securityCadence 必须为 weekly')
        }
        if (!values.uiCadence || !values.uiCadence.includes('weekly')) {
            errors.push('tier=important 时 uiCadence 必须包含 weekly')
        }
    }
    if (values.tier === 'normal' && values.externalExposure && values.externalExposure !== 'none') {
        for (const field of DOWNGRADE_FIELDS) {
            if (!values[field]) {
                errors.push(`externalExposure=${values.externalExposure} 降为 normal 时必须提供 ${field}`)
            }
        }
    }
    if (values.confirmedAt && !isRealIsoDate(values.confirmedAt)) {
        errors.push(`confirmedAt 不是有效 YYYY-MM-DD：${values.confirmedAt}`)
    }
    if (values.evidencePath && !evidenceExists) {
        errors.push(`evidencePath 不存在：${values.evidencePath}`)
    }
    return errors
}

/** 在 ISO 日期上加一个审计周期（weekly / monthly，月末自动收敛）。 */
export function addCadence(date, cadence) {
    if (!isRealIsoDate(date)) {
        return null
    }
    const [year, month, day] = date.split('-').map(Number)
    if (cadence === 'weekly') {
        return new Date(Date.UTC(year, month - 1, day + 7)).toISOString().slice(0, 10)
    }
    if (cadence === 'monthly') {
        const targetMonth = month
        const lastDay = new Date(Date.UTC(year, targetMonth + 1, 0)).getUTCDate()
        return new Date(Date.UTC(year, targetMonth, Math.min(day, lastDay))).toISOString().slice(0, 10)
    }
    return null
}

/**
 * 从台账最新记录推导审计状态：lastAudit = 最新日期，nextAudit = lastAudit + securityCadence。
 * 台账无记录时返回错误；周期非法时只返回 lastAudit（由策略校验报错）。
 */
export function evaluateLedgerCadence({ entries, securityCadence, today = new Date().toISOString().slice(0, 10) }) {
    const latest = [...entries].sort((left, right) => left.date.localeCompare(right.date)).at(-1)
    if (!latest) {
        return { lastAudit: null, nextAudit: null, errors: ['台账没有记录行'] }
    }
    const nextAudit = addCadence(latest.date, securityCadence)
    const errors = []
    if (latest.date > today) {
        errors.push(`台账最新记录日期 ${latest.date} 晚于 today=${today}`)
    }
    if (nextAudit && nextAudit < today) {
        errors.push(`审计已逾期：nextAudit=${nextAudit}，today=${today}`)
    }
    return { lastAudit: latest.date, nextAudit, errors }
}

/** 完整检查（测试与 CLI 共用）。 */
export function checkAuditCadence({ root, today = new Date().toISOString().slice(0, 10) } = {}) {
    const errors = []
    const policyFile = join(root, AGENTS_REL)
    let policy = { values: {}, errors: [], line: 1 }
    try {
        policy = parseAuditPolicy(readFileSync(policyFile, 'utf8'))
    } catch {
        errors.push(`${AGENTS_REL} 不存在或不可读`)
    }
    errors.push(...policy.errors.map((message) => `${AGENTS_REL}:${policy.line} ${message}`))
    const evidenceExists = Boolean(policy.values.evidencePath) && existsSync(join(root, policy.values.evidencePath))
    const policyErrors = evaluateAuditPolicy({ values: policy.values, evidenceExists })
    errors.push(...policyErrors.map((message) => `${AGENTS_REL}:${policy.line} ${message}`))

    const ledger = readAuditLedger(root)
    errors.push(...ledger.errors.map((message) => `${ledger.file}: ${message}`))
    const cadence = ledger.entries.length > 0
        ? evaluateLedgerCadence({
            entries: ledger.entries,
            securityCadence: policy.values.securityCadence,
            today,
        })
        : { lastAudit: null, nextAudit: null, errors: [] }
    errors.push(...cadence.errors.map((message) => `${ledger.file}: ${message}`))

    return {
        errors,
        values: policy.values,
        entries: ledger.entries,
        state: { lastAudit: cadence.lastAudit, nextAudit: cadence.nextAudit },
    }
}

function printHelp() {
    console.log('用法: node scripts/check-audit-cadence.mjs [--today=YYYY-MM-DD] [--json]')
}

export function main(argv = process.argv.slice(2)) {
    if (argv.includes('--help') || argv.includes('-h')) {
        printHelp()
        return 0
    }
    const args = getCliArgs(argv)
    const allowed = new Set(['--json'])
    let today = new Date().toISOString().slice(0, 10)
    for (const arg of args) {
        if (arg === '--json') {
            continue
        }
        if (arg.startsWith('--today=')) {
            today = arg.slice('--today='.length)
            continue
        }
        if (!allowed.has(arg)) {
            console.error(`[check-audit-cadence] 未知参数: ${arg}`)
            return 2
        }
    }
    if (!isRealIsoDate(today)) {
        console.error(`[check-audit-cadence] --today 不是有效 YYYY-MM-DD: ${today}`)
        return 2
    }
    const result = checkAuditCadence({ root: REPO_ROOT, today })
    if (args.includes('--json')) {
        console.log(JSON.stringify(result, null, 2))
        return result.errors.length > 0 ? 1 : 0
    }
    if (result.errors.length > 0) {
        console.error(`[check-audit-cadence] ${result.errors.length} 处问题:`)
        for (const error of result.errors) {
            console.error(`  - ${error}`)
        }
        return 1
    }
    console.log(
        `[check-audit-cadence] OK：tier=${result.values.tier} / lastAudit=${result.state.lastAudit} / nextAudit=${result.state.nextAudit ?? 'n/a'} / 台账 ${result.entries.length} 条`,
    )
    return 0
}

if (isDirectExecution(import.meta.url)) {
    process.exit(main())
}
