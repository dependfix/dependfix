import type { ArgsDef } from 'citty'
import { GATE_MIGRATION_FORMATS, type GateMigrationFormat } from '@dependfix/engine'
import { GateUsageError, parseRepoSlug } from './args'

export interface GateMigrateCliOptions {
    format: GateMigrationFormat
    repository?: string
    jsonOut?: string
    mdOut?: string
    outputDir?: string
    stepSummary?: string
}

export type GateMigrateParseResult = { help: true } | { help: false, options: GateMigrateCliOptions }

export const gateMigrateArgsDef = {
    format: {
        type: 'string' as const,
        description: `旧台账格式：${GATE_MIGRATION_FORMATS.join(' | ')}（必填）`,
    },
    repo: {
        type: 'string' as const,
        description: '可选：报告标注的目标仓库 owner/repo（只作标签，不访问网络）',
    },
    'json-out': {
        type: 'string' as const,
        description: '迁移候选 JSON 报告输出路径',
    },
    'md-out': {
        type: 'string' as const,
        description: '迁移候选 Markdown 报告输出路径',
    },
    'output-dir': {
        type: 'string' as const,
        description: '输出目录（写入 gate-migration.json / gate-migration.md）',
    },
    'step-summary': {
        type: 'string' as const,
        description: 'Step Summary 输出路径（追加 Markdown）',
    },
} satisfies ArgsDef

const VALUE_FLAGS = new Set(['format', 'repo', 'json-out', 'md-out', 'output-dir', 'step-summary'])

export const GATE_MIGRATE_USAGE = `用法：dependfix gate-migrate --format <${GATE_MIGRATION_FORMATS.join('|')}> [选项]

旧台账 -> repo-v1（schemaVersion 2）候选 dry-run 生成：只读当前工作目录的旧台账，输出候选、缺口与 owner 确认项；
不写入任何目标仓库台账、不自动迁移、不代填审批人 / 日期、不通过网络访问外部 API。
退出码：0 报告生成成功（无台账错误）；1 台账缺失 / 非法或运行错误；2 调用/配置错误。

选项：
  --format <format>     必填：${GATE_MIGRATION_FORMATS.join(' | ')}
  --repo <owner/repo>   可选：报告标注仓库（不访问网络）
  --json-out <path>     候选 JSON 输出路径
  --md-out <path>       候选 Markdown 输出路径
  --output-dir <dir>    输出目录（gate-migration.json / gate-migration.md）
  --step-summary <path> 追加 Markdown 到 Step Summary 文件
  -h, --help            显示帮助

说明：cwd 即只读快照工作目录（对 dependfix-release 读取 .github/release-security-exemptions.json；momei-dual 读取
.github/security/ 双台账；rss-impact-server-manual 读取 docs/security-waivers.md）。`

export function parseGateMigrateArgs(
    rawArgs: string[],
    context: { cwd?: string } = {},
): GateMigrateParseResult {
    const cwd = context.cwd ?? process.cwd()
    const values = new Map<string, string>()
    let help = false
    for (let index = 0; index < rawArgs.length; index += 1) {
        const arg = rawArgs[index]!
        if (arg === '--help' || arg === '-h') {
            help = true
            continue
        }
        if (!arg.startsWith('--')) {
            throw new GateUsageError(`Unexpected positional argument: ${arg}`)
        }
        const body = arg.slice(2)
        const eqIndex = body.indexOf('=')
        const name = eqIndex >= 0 ? body.slice(0, eqIndex) : body
        if (!VALUE_FLAGS.has(name)) {
            throw new GateUsageError(`Unknown option: --${name}`)
        }
        if (values.has(name)) {
            throw new GateUsageError(`Duplicate option: --${name}`)
        }
        let value: string | undefined
        if (eqIndex >= 0) {
            value = body.slice(eqIndex + 1)
        } else {
            const next = rawArgs[index + 1]
            if (next === undefined || next.startsWith('--')) {
                throw new GateUsageError(`Option --${name} requires a value`)
            }
            value = next
            index += 1
        }
        if (value.trim() === '') {
            throw new GateUsageError(`Option --${name} value must not be empty`)
        }
        values.set(name, value.trim())
    }
    if (help) {
        return { help: true }
    }
    const formatRaw = values.get('format')
    if (!formatRaw) {
        throw new GateUsageError(`--format is required (one of: ${GATE_MIGRATION_FORMATS.join(', ')})`)
    }
    if (!GATE_MIGRATION_FORMATS.includes(formatRaw as GateMigrationFormat)) {
        throw new GateUsageError(`Invalid --format: ${formatRaw} (expected ${GATE_MIGRATION_FORMATS.join(' | ')})`)
    }
    const repoRaw = values.get('repo')
    let repository: string | undefined
    if (repoRaw !== undefined) {
        const slug = parseRepoSlug(repoRaw)
        if (!slug) {
            throw new GateUsageError(`Invalid --repo: ${repoRaw} (expected owner/repo)`)
        }
        repository = slug
    }
    const options: GateMigrateCliOptions = {
        format: formatRaw as GateMigrationFormat,
        ...(repository ? { repository } : {}),
        ...optionalValue(values, 'json-out', 'jsonOut'),
        ...optionalValue(values, 'md-out', 'mdOut'),
        ...optionalValue(values, 'output-dir', 'outputDir'),
        ...optionalValue(values, 'step-summary', 'stepSummary'),
    }
    void cwd
    return { help: false, options }
}

function optionalValue(
    values: Map<string, string>,
    flag: string,
    key: keyof GateMigrateCliOptions,
): Partial<GateMigrateCliOptions> {
    const value = values.get(flag)
    return value !== undefined ? { [key]: value } as Partial<GateMigrateCliOptions> : {}
}
