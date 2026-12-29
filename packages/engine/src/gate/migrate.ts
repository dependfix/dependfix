import { createHash } from 'node:crypto'
import { closeSync, constants, fstatSync, lstatSync, openSync, readSync, realpathSync, type Stats } from 'node:fs'
import { join, sep } from 'node:path'
import { safeSummary, WAIVER_FILE_MAX_BYTES } from '../waivers/read'
import { hasSecretPattern, validateTicket, validateText } from '../waivers/validate'
import { isTestOnlyCodeScanningLocation } from './observe'
import { DEPENDFIX_RELEASE_LEDGER_PATH, parseDependfixRelease } from './legacy-dependfix'
import { isPlainObject, readJsonFile } from './legacy-io'
import { MOMEI_DUAL_PATHS, parseMomeiAllowlist, parseMomeiExceptions } from './legacy-momei'

const MOMEI_ALLOWLIST_PATH = MOMEI_DUAL_PATHS[0]
const MOMEI_EXCEPTIONS_PATH = MOMEI_DUAL_PATHS[1]
const RSS_MANUAL_PATH = 'docs/security-waivers.md'
const GHSA_PATTERN = /^GHSA-[23456789cfghjmpqrvwx]{4}-[23456789cfghjmpqrvwx]{4}-[23456789cfghjmpqrvwx]{4}$/
const RULE_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._/-]{1,127}$/
const LOCATION_PATTERN = /^[A-Za-z0-9._@+/-]{1,255}$/
const INSTALLED_VERSION_PATTERN = /^[vV]?\d+(?:\.\d+)*(?:[-+][0-9A-Za-z.+-]+)?$/
const CVE_PATTERN = /^CVE-[0-9]{4}-[0-9]{4,}$/i
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/

export const GATE_MIGRATION_FORMATS = ['dependfix-release', 'momei-dual', 'rss-impact-server-manual'] as const
export type GateMigrationFormat = (typeof GATE_MIGRATION_FORMATS)[number]

export type GateMigrationCandidate = Record<string, unknown> & {
    source: 'dependabot' | 'code-scanning'
    id: string
}

export interface GateMigrationEntry {
    legacyRef: string
    source: 'dependabot' | 'code-scanning' | 'unknown'
    legacyId?: string
    candidate: GateMigrationCandidate
    mappedFields: string[]
    gaps: string[]
    ownerConfirmationRequired: string[]
    readyForManualReview: boolean
}

export interface GateMigrationSourceFile {
    path: string
    status: 'ok' | 'missing' | 'invalid' | 'unsupported'
    digest?: string
    errors?: string[]
}

export interface GateMigrationReport {
    reportVersion: 1
    kind: 'gate-migration-candidates'
    dryRun: true
    writesPerformed: false
    repository?: string
    generatedAt: string
    format: GateMigrationFormat
    targetSchemaVersion: 2
    sourceFiles: GateMigrationSourceFile[]
    candidates: GateMigrationEntry[]
    errors: string[]
    warnings: string[]
}

export interface GateMigrationOptions {
    workDir: string
    format: GateMigrationFormat
    repository?: string
    generatedAt?: string
}

/** 旧台账 -> repo-v1（schemaVersion 2）候选 dry-run 生成；只读、不写入任何文件、不代填审批人。 */
export function generateMigrationCandidates(options: GateMigrationOptions): GateMigrationReport {
    const report: GateMigrationReport = {
        reportVersion: 1,
        kind: 'gate-migration-candidates',
        dryRun: true,
        writesPerformed: false,
        ...(options.repository ? { repository: options.repository } : {}),
        generatedAt: options.generatedAt ?? new Date().toISOString(),
        format: options.format,
        targetSchemaVersion: 2,
        sourceFiles: [],
        candidates: [],
        errors: [],
        warnings: [],
    }
    if (options.format === 'dependfix-release') {
        mapDependfixRelease(options.workDir, report)
    } else if (options.format === 'momei-dual') {
        mapMomeiDual(options.workDir, report)
    } else if (options.format === 'rss-impact-server-manual') {
        mapRssManual(options.workDir, report)
    } else {
        report.errors.push(`unsupported migration format: ${String(options.format)}`)
    }
    return report
}

function mapDependfixRelease(workDir: string, report: GateMigrationReport): void {
    const read = readJsonFile(workDir, DEPENDFIX_RELEASE_LEDGER_PATH)
    if (read.status !== 'ok') {
        report.sourceFiles.push({
            path: DEPENDFIX_RELEASE_LEDGER_PATH,
            status: read.status,
            ...(read.digest ? { digest: read.digest } : {}),
            ...(read.status === 'invalid' ? { errors: [read.error] } : {}),
        })
        report.errors.push(read.status === 'missing' ? `legacy ledger missing: ${DEPENDFIX_RELEASE_LEDGER_PATH}` : read.error)
        return
    }
    const parsed = parseDependfixRelease(read.value)
    if (parsed.errors.length > 0) {
        report.sourceFiles.push({ path: DEPENDFIX_RELEASE_LEDGER_PATH, status: 'invalid', digest: read.digest, errors: parsed.errors })
        report.errors.push(...parsed.errors)
        return
    }
    report.sourceFiles.push({ path: DEPENDFIX_RELEASE_LEDGER_PATH, status: 'ok', digest: read.digest })
    const rawList = isPlainObject(read.value) && Array.isArray(read.value.exemptions) ? read.value.exemptions : []
    const usedIds = new Set<string>()
    rawList.forEach((raw, index) => {
        if (!isPlainObject(raw)) {
            return
        }
        const source = raw.source === 'code-scanning' ? 'code-scanning' : 'dependabot'
        const legacyId = String(raw.id ?? '').trim()
        const candidate: Record<string, unknown> = { source }
        const mapped: string[] = ['source']
        const gaps: string[] = []
        const owner: string[] = []
        const id = makeId(source === 'code-scanning' ? 'cs' : 'dep', legacyId, usedIds)
        candidate.id = id
        mapped.push('id')
        owner.push('id（旧台账 id 映射为稳定小写 ID，请确认）')
        if (source === 'code-scanning') {
            const locationRaw = String(raw.location ?? '').trim()
            if (isTestOnlyCodeScanningLocation(locationRaw)) {
                report.warnings.push(`跳过 ${DEPENDFIX_RELEASE_LEDGER_PATH}#exemptions[${index}] (${legacyId})：测试路径 Code Scanning 由内置 test-only observe 覆盖，不生成 repo-v1 候选`)
                return
            }
            const ruleId = String(raw.target ?? '').trim()
            if (isValidRuleId(ruleId)) {
                candidate.ruleId = ruleId
                mapped.push('ruleId')
            } else {
                gaps.push('missing or invalid ruleId (需符合 v0.2 ruleId 格式)')
            }
            const location = String(raw.location ?? '').trim()
            if (isValidLocation(location)) {
                candidate.location = location
                mapped.push('location')
            } else {
                gaps.push('missing or invalid location (需 owner 提供实例仓库相对路径)')
            }
            if (['mitigated', 'hard-fix'].includes(String(raw.category ?? ''))) {
                gaps.push('compensatingControls 需 owner 提供 1-8 项（mitigated/hard-fix 必填）')
            }
        } else {
            const packageName = extractPackageName(String(raw.target ?? ''))
            if (packageName) {
                candidate.package = packageName
                mapped.push('package')
                gaps.push(`package 由旧 target 推断为 ${packageName}（可能含版本/路径说明），需 owner 确认`)
            } else {
                gaps.push('missing package（旧台账无结构化 package 字段）')
            }
            gaps.push('ecosystem 需 owner 确认')
            gaps.push('scope（runtime/development）需 owner 确认')
            gaps.push('advisory 需 owner 确认（旧台账 id/路径非结构化 advisory）')
            gaps.push('manifestPath 需 owner 确认（旧 path 为描述性路径）')
            gaps.push('compensatingControls 未从旧台账映射，需 owner 按 category/scope 补齐（runtime 必填）')
            const advisory = advisoryFromTexts([String(raw.id ?? '')])
            if (advisory) {
                candidate.advisory = advisory
                mapped.push('advisory(ghsa/cve hint)')
                gaps.push('advisory 仅由旧 id 推测，需 owner 确认')
            }
        }
        const category = String(raw.category ?? '')
        if (['false-positive', 'no-fix', 'mitigated', 'hard-fix', 'accepted-risk'].includes(category)) {
            candidate.category = category
            mapped.push('category')
        } else {
            gaps.push('category 需 owner 确认')
        }
        const reason = checkReason(raw.reason, gaps)
        if (reason) {
            candidate.reason = reason
            mapped.push('reason')
        }
        const ticket = checkTicket(raw.tracking, 'ticket', gaps)
        if (ticket) {
            candidate.ticket = ticket
            mapped.push('ticket')
        }
        owner.push('owner（旧台账未提供，需 owner 确认）')
        owner.push('approvedBy / approvedAt（迁移需重新审批留痕，旧 approvedBy 仅参考）')
        owner.push(`reviewBy / expiresAt（旧 review 文本：${String(raw.review ?? '')}；需按 180 天规则确认日期）`)
        const legacyRef = `${DEPENDFIX_RELEASE_LEDGER_PATH}#exemptions[${index}]${legacyId ? ` (id=${legacyId})` : ''}`
        report.candidates.push({
            legacyRef,
            source,
            ...(legacyId ? { legacyId } : {}),
            candidate: candidate as GateMigrationCandidate,
            mappedFields: mapped,
            gaps: [...new Set(gaps)],
            ownerConfirmationRequired: [...new Set(owner)],
            readyForManualReview: false,
        })
    })
}

function mapMomeiDual(workDir: string, report: GateMigrationReport): void {
    const allowRead = readJsonFile(workDir, MOMEI_ALLOWLIST_PATH)
    const exceptionsRead = readJsonFile(workDir, MOMEI_EXCEPTIONS_PATH)
    let failed = false
    for (const [path, read] of [[MOMEI_ALLOWLIST_PATH, allowRead], [MOMEI_EXCEPTIONS_PATH, exceptionsRead]] as const) {
        if (read.status !== 'ok') {
            report.sourceFiles.push({
                path,
                status: read.status,
                ...(read.digest ? { digest: read.digest } : {}),
                ...(read.status === 'invalid' ? { errors: [read.error] } : {}),
            })
            report.errors.push(read.status === 'missing' ? `legacy ledger missing: ${path}` : read.error)
            failed = true
        }
    }
    if (failed) {
        return
    }
    if (allowRead.status !== 'ok' || exceptionsRead.status !== 'ok') {
        return
    }
    const allowResult = parseMomeiAllowlist(allowRead.value)
    const exceptionsResult = parseMomeiExceptions(exceptionsRead.value)
    report.sourceFiles.push({ path: MOMEI_ALLOWLIST_PATH, status: allowResult.errors.length > 0 ? 'invalid' : 'ok', digest: allowRead.digest ?? '', ...(allowResult.errors.length > 0 ? { errors: allowResult.errors } : {}) })
    report.sourceFiles.push({ path: MOMEI_EXCEPTIONS_PATH, status: exceptionsResult.errors.length > 0 ? 'invalid' : 'ok', digest: exceptionsRead.digest ?? '', ...(exceptionsResult.errors.length > 0 ? { errors: exceptionsResult.errors } : {}) })
    if (allowResult.errors.length > 0 || exceptionsResult.errors.length > 0) {
        report.errors.push(...allowResult.errors, ...exceptionsResult.errors)
        return
    }
    const usedIds = new Set<string>()
    allowResult.entries.forEach((entry, index) => {
        const gaps: string[] = []
        const owner: string[] = []
        const candidate: Record<string, unknown> = { source: 'dependabot', package: entry.packageName }
        const mapped = ['source', 'package']
        candidate.id = makeId('momei-allow', `${entry.advisoryId}-${entry.packageName}`, usedIds)
        mapped.push('id')
        owner.push('id（由 advisoryId+packageName 生成小写稳定 ID，请确认）')
        const advisory = advisoryFromTexts([entry.advisoryId, entry.reason])
        if (advisory) {
            candidate.advisory = advisory
            mapped.push('advisory')
        } else {
            gaps.push('advisory 无法从 advisoryId/原因文本确定 GHSA/CVE，需 owner 确认')
        }
        if (entry.severity !== 'high') {
            gaps.push(`旧 allowlist severity=${entry.severity}；v0.2 仅 High 可登记，需重新评估或排除`)
        }
        gaps.push('ecosystem 需 owner 确认（旧 allowlist 未结构化）')
        gaps.push('scope（runtime/development）需 owner 确认（reason 中的 devDependencies 说明仅供参考）')
        gaps.push('category 需 owner 确认（旧 allowlist 未声明；release 仅接受 open no-fix/hard-fix）')
        gaps.push('manifestPath / installedVersion 需 owner 确认（按精确版本匹配才生效）')
        gaps.push('compensatingControls 未从旧 allowlist 映射，需 owner 按 category/scope 补齐（runtime 必填）')
        if (entry.approvedPaths.length > 0) {
            gaps.push('旧 approvedPaths 不映射到 dependencyPath（v0.2 dependencyPath 恒不命中），需 owner 决定放弃路径约束或改精确包/版本')
        }
        const reason = checkReason(entry.reason, gaps)
        if (reason) {
            candidate.reason = reason
            mapped.push('reason')
        }
        if (entry.reviewBy) {
            candidate.reviewBy = entry.reviewBy
            mapped.push('reviewBy')
            gaps.push('expiresAt 需 owner 确认（应与 reviewBy/180 天上限一致）')
        } else {
            gaps.push('reviewBy / expiresAt 需 owner 确认')
        }
        gaps.push('ticket 需 owner 确认（旧 source 为 advisory 链接，temporaryException 为文本移除条件）')
        owner.push('owner', 'approvedBy / approvedAt（迁移需重新审批留痕）')
        report.candidates.push({
            legacyRef: `${MOMEI_ALLOWLIST_PATH}#entries[${index}] (advisory=${entry.advisoryId}, package=${entry.packageName})`,
            source: 'dependabot',
            legacyId: `${entry.advisoryId}:${entry.packageName}`,
            candidate: candidate as GateMigrationCandidate,
            mappedFields: mapped,
            gaps: [...new Set(gaps)],
            ownerConfirmationRequired: [...new Set(owner)],
            readyForManualReview: false,
        })
    })
    exceptionsResult.entries.forEach((entry, index) => {
        const gaps: string[] = []
        const owner: string[] = []
        const source = entry.source === 'code-scanning' ? 'code-scanning' : 'dependabot'
        const candidate: Record<string, unknown> = { source }
        const mapped = ['source']
        if (entry.source !== 'code-scanning' && entry.source !== 'dependabot') {
            gaps.push(`旧 exception source 异常（${entry.source || '空'}）；仅按 dependabot 占位，需 owner 确认`)
        }
        candidate.id = makeId('momei-exc', entry.alertNumber, usedIds)
        mapped.push('id')
        owner.push('id（旧 alertNumber 仅作审计参考，v0.2 身份为 ruleId+location）')
        if (source === 'code-scanning') {
            if (isTestOnlyCodeScanningLocation(entry.location)) {
                report.warnings.push(`跳过 ${MOMEI_EXCEPTIONS_PATH}#entries[${index}] (id=${entry.alertNumber})：测试路径 Code Scanning 由内置 test-only observe 覆盖，不生成 repo-v1 候选`)
                return
            }
            if (isValidRuleId(entry.target)) {
                candidate.ruleId = entry.target
                mapped.push('ruleId')
            } else {
                gaps.push('invalid ruleId（旧 exception target 不符合 v0.2 格式）')
            }
            if (entry.location && isValidLocation(entry.location)) {
                candidate.location = entry.location
                mapped.push('location')
            } else {
                gaps.push('missing or invalid location（旧 exception 未提供合法路径）')
            }
            if (['mitigated', 'hard-fix'].includes(entry.category)) {
                gaps.push('compensatingControls 需 owner 提供 1-8 项（mitigated/hard-fix 必填）')
            }
            const alertNumber = Number(entry.alertNumber)
            if (Number.isSafeInteger(alertNumber) && alertNumber > 0) {
                candidate.alertNumber = alertNumber
                mapped.push('alertNumber')
            }
            gaps.push('旧 exception 以 alertNumber 为身份；v0.2 以 ruleId+location 精确匹配，需 owner 复核 location 与当前告警一致')
        } else {
            gaps.push('旧 exception source 非 code-scanning，需 owner 确认字段映射（ecosystem/package/advisory/scope）')
        }
        if (['false-positive', 'no-fix', 'mitigated', 'hard-fix', 'accepted-risk'].includes(entry.category)) {
            candidate.category = entry.category
            mapped.push('category')
        } else {
            gaps.push('category 需 owner 确认')
        }
        const reason = checkReason(entry.reason, gaps)
        if (reason) {
            candidate.reason = reason
            mapped.push('reason')
        }
        const ticket = checkTicket(entry.tracking, 'ticket', gaps)
        if (ticket) {
            candidate.ticket = ticket
            mapped.push('ticket')
        }
        const expiresAt = checkDate(entry.expiresAt)
        if (expiresAt) {
            candidate.expiresAt = expiresAt
            mapped.push('expiresAt')
            candidate.reviewBy = expiresAt
            mapped.push('reviewBy')
            gaps.push(`reviewBy 暂按 expiresAt 映射，请 owner 确认（旧 review 文本：${entry.review}）`)
        } else {
            gaps.push('expiresAt / reviewBy 需 owner 确认')
        }
        owner.push('owner', 'approvedBy / approvedAt（迁移需重新审批留痕）')
        report.candidates.push({
            legacyRef: `${MOMEI_EXCEPTIONS_PATH}#entries[${index}] (id=${entry.alertNumber})`,
            source,
            legacyId: entry.alertNumber,
            candidate: candidate as GateMigrationCandidate,
            mappedFields: mapped,
            gaps: [...new Set(gaps)],
            ownerConfirmationRequired: [...new Set(owner)],
            readyForManualReview: false,
        })
    })
    if (allowResult.entries.length === 0 && exceptionsResult.entries.length === 0) {
        report.warnings.push('momei 双台账均无条目，无候选可生成')
    }
}

function mapRssManual(workDir: string, report: GateMigrationReport): void {
    const read = readFixedText(workDir, RSS_MANUAL_PATH)
    if (read.status !== 'ok') {
        report.sourceFiles.push({ path: RSS_MANUAL_PATH, status: read.status, ...(read.digest ? { digest: read.digest } : {}), ...(read.error ? { errors: [read.error] } : {}) })
        report.errors.push(read.error ?? `manual ledger unreadable: ${RSS_MANUAL_PATH}`)
        return
    }
    report.sourceFiles.push({ path: RSS_MANUAL_PATH, status: 'ok', digest: read.digest })
    report.warnings.push('人工 Markdown 台账仅作 dry-run 候选提取（legacy-release 不解析该格式；旧人工台账仍为权威，不自动迁移）')
    report.warnings.push('人工 Markdown 台账不含 Code Scanning Critical 条目（如 dismissed critical 永不豁免），需另行核对当前告警并修复 / 复扫 / 下线；不生成候选')
    const lines = read.text.split(/\r?\n/)
    let headerIndex = -1
    for (let index = 0; index < lines.length; index += 1) {
        const line = lines[index]!
        if (line.includes('|') && line.includes('告警') && line.includes('reviewBy')) {
            headerIndex = index
            break
        }
    }
    if (headerIndex < 0) {
        report.errors.push('manual ledger table header with 告警/reviewBy not found (not parsed)')
        return
    }
    const headerCells = splitTableRow(lines[headerIndex]!)
    const col = {
        alert: headerCells.findIndex((cell) => cell.includes('告警')),
        severity: headerCells.findIndex((cell) => cell.includes('严重级')),
        component: headerCells.findIndex((cell) => cell.includes('受影响组件')),
        version: headerCells.findIndex((cell) => cell.includes('解析版本')),
        status: headerCells.findIndex((cell) => cell.includes('状态')),
        reviewBy: headerCells.findIndex((cell) => cell.includes('reviewBy')),
    }
    const usedIds = new Set<string>()
    let rowCount = 0
    for (let index = headerIndex + 1; index < lines.length; index += 1) {
        const line = lines[index]!.trim()
        if (!line.startsWith('|')) {
            if (rowCount > 0) {
                break
            }
            continue
        }
        const cells = splitTableRow(line)
        if (cells.every((cell) => /^:?-+:?$/.test(cell) || cell === '') || cells[col.alert]?.includes('告警') === true) {
            continue
        }
        const alertCell = cells[col.alert] ?? ''
        const ghsa = normalizeGhsa(alertCell.match(/GHSA-[23456789cfghjmpqrvwx]{4}-[23456789cfghjmpqrvwx]{4}-[23456789cfghjmpqrvwx]{4}/i)?.[0])
        const cve = alertCell.match(/CVE-[0-9]{4}-[0-9]{4,}/i)?.[0]?.toUpperCase()
        if (!ghsa && !cve) {
            continue
        }
        const severityRaw = (cells[col.severity] ?? '').trim().toLowerCase()
        if (severityRaw === 'critical') {
            report.warnings.push(`跳过人工 Markdown critical 行（${ghsa ?? cve}）：Critical 永不豁免，须修复/复扫/下线，不生成候选`)
            continue
        }
        rowCount += 1
        const componentCell = cells[col.component] ?? ''
        const packageName = componentCell.match(/`([^`]+)`/)?.[1]?.trim()
        const severity = (cells[col.severity] ?? '').trim().toLowerCase()
        const reviewBy = checkDate(cells[col.reviewBy] ?? '')
        const versionCell = cells[col.version] ?? ''
        const versionMatch = versionCell.match(/@\s*([0-9][0-9A-Za-z.+-]*)/)?.[1]
        const gaps: string[] = []
        const owner: string[] = []
        const candidate: Record<string, unknown> = { source: 'dependabot' }
        const mapped: string[] = ['source']
        const idSeed = ghsa ?? cve ?? `${packageName ?? 'pkg'}`
        candidate.id = makeId('rss', idSeed, usedIds)
        mapped.push('id')
        owner.push('id（由 GHSA/CVE 生成小写稳定 ID，请确认）')
        if (packageName) {
            candidate.package = packageName
            mapped.push('package')
        } else {
            gaps.push('missing package（受影响组件单元格无法解析）')
        }
        const advisory: Record<string, string> = {}
        if (ghsa && GHSA_PATTERN.test(ghsa)) {
            advisory.ghsa = ghsa
        }
        if (cve && CVE_PATTERN.test(cve)) {
            advisory.cve = cve
        }
        if (Object.keys(advisory).length > 0) {
            candidate.advisory = advisory
            mapped.push('advisory')
        } else {
            gaps.push('advisory 无法解析 GHSA/CVE')
        }
        if (severity !== 'high') {
            gaps.push(`旧人工台账 severity=${severity || '未知'}；v0.2 仅 High 可登记，需重新评估`)
        }
        if (versionMatch && INSTALLED_VERSION_PATTERN.test(versionMatch)) {
            candidate.installedVersion = versionMatch
            mapped.push('installedVersion')
        } else {
            gaps.push('installedVersion 需 owner 确认（缺失或格式不符）')
        }
        if (reviewBy) {
            candidate.reviewBy = reviewBy
            candidate.expiresAt = reviewBy
            mapped.push('reviewBy', 'expiresAt')
            gaps.push('reviewBy/expiresAt 直接取自人工表；需 owner 确认是否满足 180 天审批窗口并重新审批')
        } else {
            gaps.push('reviewBy / expiresAt 需 owner 确认')
        }
        candidate.ticket = RSS_MANUAL_PATH
        mapped.push('ticket')
        gaps.push('ecosystem / scope / manifestPath 需 owner 确认（人工表仅描述生产链，未结构化）')
        gaps.push('category 需 owner 确认（人工表为有条件豁免/路径不可达；release 仅接受 open no-fix/hard-fix，mitigated 仅 preview）')
        gaps.push('reason 需 owner 从人工表的缓解措施 / 残余风险章节提炼（10-500 字符），不可自动代写')
        gaps.push('compensatingControls 需 owner 根据缓解措施补齐（runtime / mitigated / hard-fix 必填）')
        gaps.push('ticket 暂指向旧人工台账自身，迁移时需 owner 确认是否改指审批/审计文档')
        owner.push('owner', 'approvedBy / approvedAt（迁移需重新审批留痕）', 'category / scope / reason')
        report.candidates.push({
            legacyRef: `${RSS_MANUAL_PATH}#table-row[${rowCount}] (${idSeed})`,
            source: 'dependabot',
            legacyId: idSeed,
            candidate: candidate as GateMigrationCandidate,
            mappedFields: mapped,
            gaps: [...new Set(gaps)],
            ownerConfirmationRequired: [...new Set(owner)],
            readyForManualReview: false,
        })
    }
    if (rowCount === 0) {
        report.warnings.push('人工 Markdown 表未解析到豁免条目，请 owner 手工核对')
    }
}

function splitTableRow(line: string): string[] {
    const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '')
    return trimmed.split('|').map((cell) => cell.trim())
}

function makeId(prefix: string, raw: string, used: Set<string>): string {
    const base = `${prefix}-${raw}`.toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^[._-]+/, '').replace(/[-._]+$/g, '').slice(0, 96)
    let id = /^[a-z0-9]/.test(base) ? base : `x-${base}`
    let suffix = 2
    while (used.has(id)) {
        id = `${base.slice(0, 90)}-${suffix}`
        suffix += 1
    }
    used.add(id)
    return id
}

function extractPackageName(target: string): string | undefined {
    const match = target.trim().match(/^(@?[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)?)/)
    return match?.[1]
}

function advisoryFromTexts(values: string[]): Record<string, string> | undefined {
    for (const value of values) {
        const ghsa = value.match(/GHSA-[23456789cfghjmpqrvwx]{4}-[23456789cfghjmpqrvwx]{4}-[23456789cfghjmpqrvwx]{4}/i)?.[0]
        const cve = value.match(/CVE-[0-9]{4}-[0-9]{4,}/i)?.[0]
        const result: Record<string, string> = {}
        const normalized = normalizeGhsa(ghsa)
        if (normalized) {
            result.ghsa = normalized
        }
        if (cve && CVE_PATTERN.test(cve)) {
            result.cve = cve.toUpperCase()
        }
        if (Object.keys(result).length > 0) {
            return result
        }
    }
    return undefined
}

function checkReason(value: unknown, gaps: string[]): string | undefined {
    const reasons: string[] = []
    const text = validateText(value, 'reason', 10, 500, reasons)
    if (!text) {
        gaps.push('reason 需 owner 提炼为 10-500 字符纯文本（禁控制字符 / secret 模式）')
        return undefined
    }
    if (hasSecretPattern(text)) {
        gaps.push('reason 命中 secret 模式，需 owner 移除')
        return undefined
    }
    return text
}

function checkTicket(value: unknown, field: string, gaps: string[]): string | undefined {
    const reasons: string[] = []
    const ticket = validateTicket(value, reasons)
    if (!ticket) {
        gaps.push(`${field} 需 owner 指向有效 https 链接或仓库 docs/.github md（禁占位符 / ..）`)
        return undefined
    }
    return ticket
}

function checkDate(value: unknown): string | undefined {
    if (typeof value !== 'string') {
        return undefined
    }
    const trimmed = value.trim()
    const match = DATE_PATTERN.exec(trimmed)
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
    return trimmed
}

function readFixedText(workDir: string, relativePath: string): { status: 'ok', text: string, digest: string } | { status: 'missing' | 'invalid', error: string, digest?: string } {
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
                    return { status: 'missing', error: `manual ledger missing: ${relativePath}` }
                }
                throw error
            }
            if (stat.isSymbolicLink() || !stat.isDirectory()) {
                return { status: 'invalid', error: `manual ledger path contains symlink or non-directory: ${segment}` }
            }
        }
        const filePath = join(current, segments[segments.length - 1]!)
        let lstat: Stats
        try {
            lstat = lstatSync(filePath)
        } catch (error) {
            if (isEnoent(error)) {
                return { status: 'missing', error: `manual ledger missing: ${relativePath}` }
            }
            throw error
        }
        if (lstat.isSymbolicLink() || !lstat.isFile()) {
            return { status: 'invalid', error: 'manual ledger is not a regular file' }
        }
        if (lstat.size > WAIVER_FILE_MAX_BYTES) {
            return { status: 'invalid', error: `manual ledger exceeds ${WAIVER_FILE_MAX_BYTES} bytes` }
        }
        const realWorkDir = realpathSync(workDir)
        const realFile = realpathSync(filePath)
        if (!realFile.startsWith(realWorkDir + sep) || realFile !== join(realWorkDir, ...segments)) {
            return { status: 'invalid', error: 'manual ledger resolves outside workDir' }
        }
        const fd = openSync(filePath, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
        try {
            const stat = fstatSync(fd)
            if (!stat.isFile() || stat.size > WAIVER_FILE_MAX_BYTES) {
                return { status: 'invalid', error: 'manual ledger file changed or exceeds size limit' }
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
                return { status: 'invalid', error: `manual ledger exceeds ${WAIVER_FILE_MAX_BYTES} bytes` }
            }
            const bytes = buffer.subarray(0, offset)
            if (bytes.length >= 3 && bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF) {
                return { status: 'invalid', error: 'manual ledger must not contain BOM' }
            }
            const digest = createHash('sha256').update(bytes).digest('hex')
            return { status: 'ok', text: bytes.toString('utf8'), digest }
        } finally {
            closeSync(fd)
        }
    } catch (error) {
        return { status: 'invalid', error: safeSummary(error instanceof Error ? error.message : String(error)) }
    }
}

function normalizeGhsa(value: string | undefined): string | undefined {
    if (!value) {
        return undefined
    }
    const match = /^GHSA-([23456789cfghjmpqrvwx]{4})-([23456789cfghjmpqrvwx]{4})-([23456789cfghjmpqrvwx]{4})$/i.exec(value)
    if (!match) {
        return undefined
    }
    const normalized = `GHSA-${match[1]!.toLowerCase()}-${match[2]!.toLowerCase()}-${match[3]!.toLowerCase()}`
    return GHSA_PATTERN.test(normalized) ? normalized : undefined
}

function isValidRuleId(value: string): boolean {
    return RULE_ID_PATTERN.test(value) && !value.includes('..') && !value.includes('//') && !value.includes('*')
}

function isValidLocation(value: string): boolean {
    return LOCATION_PATTERN.test(value) && !value.startsWith('/') && !value.includes('..') && !value.includes('//') && !value.includes('*')
}

function isEnoent(error: unknown): boolean {
    return typeof error === 'object' && error !== null && 'code' in error && (error as { code?: string }).code === 'ENOENT'
}

export function renderGateMigrationMarkdown(report: GateMigrationReport): string {
    const lines: string[] = []
    lines.push(`# dependfix 豁免迁移候选报告（dry-run）：${report.repository ?? 'local'}`)
    lines.push('')
    lines.push(`- 格式：${report.format}；目标：schemaVersion ${report.targetSchemaVersion}；生成时间：${report.generatedAt}`)
    lines.push('- 只读 dry-run：未写入目标仓库 / 未修改任何台账 / 未调用写 API；候选需 owner 逐条确认后才可迁移')
    lines.push(`- 候选：${report.candidates.length} 条；错误：${report.errors.length}；警告：${report.warnings.length}`)
    lines.push('')
    lines.push('## 源文件')
    if (report.sourceFiles.length === 0) {
        lines.push('无。')
    } else {
        lines.push('| 文件 | 状态 | Digest | 错误 |')
        lines.push('| :-- | :-- | :-- | :-- |')
        for (const file of report.sourceFiles) {
            lines.push(`| ${escapeCell(file.path)} | ${escapeCell(file.status)} | ${escapeCell(file.digest ?? '—', 80)} | ${escapeCell(file.errors?.join('; ') ?? '—', 240)} |`)
        }
    }
    lines.push('')
    lines.push('## 候选与缺口')
    if (report.candidates.length === 0) {
        lines.push('无候选。')
    } else {
        for (const entry of report.candidates) {
            lines.push(`### ${escapeCell(entry.legacyRef, 240)}`)
            lines.push(`- 来源：${escapeCell(entry.source)}；映射字段：${escapeCell(entry.mappedFields.join(', ') || '—')}`)
            lines.push('```json')
            lines.push(JSON.stringify(entry.candidate, null, 2))
            lines.push('```')
            if (entry.gaps.length > 0) {
                lines.push('- 缺口 / 待补：')
                for (const gap of entry.gaps) {
                    lines.push(`  - ${escapeCell(gap, 400)}`)
                }
            }
            if (entry.ownerConfirmationRequired.length > 0) {
                lines.push('- owner 确认项：')
                for (const item of entry.ownerConfirmationRequired) {
                    lines.push(`  - ${escapeCell(item, 300)}`)
                }
            }
            lines.push('')
        }
    }
    lines.push('## 错误与警告')
    if (report.errors.length === 0 && report.warnings.length === 0) {
        lines.push('无。')
    } else {
        for (const error of report.errors) {
            lines.push(`- ERROR：${escapeCell(error, 400)}`)
        }
        for (const warning of report.warnings) {
            lines.push(`- WARN：${escapeCell(warning, 400)}`)
        }
    }
    lines.push('')
    lines.push('> 说明：本报告只读生成；不自动迁移、不写入目标仓库；approvedBy/owner/审批日期必须由 owner 人工确认，AI 不得代填。')
    lines.push('')
    return lines.join('\n')
}

function escapeCell(value: unknown, maxLength = 300): string {
    const raw = typeof value === 'string' ? value : String(value ?? '')
    let stripped = ''
    for (const char of raw) {
        const code = char.codePointAt(0) ?? 0
        stripped += code <= 0x1F || (code >= 0x7F && code <= 0x9F) ? ' ' : char
    }
    const cleaned = stripped.replace(/\s+/g, ' ').trim()
    const truncated = Array.from(cleaned).length > maxLength ? `${Array.from(cleaned).slice(0, maxLength - 1).join('')}…` : cleaned
    return truncated.replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\[/g, '\\[').replace(/\]/g, '\\]').replace(/`/g, '\\`')
}

