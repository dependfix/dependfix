import { execFileSync } from 'node:child_process'
import type { ArgsDef } from 'citty'
import {
    GATE_FAIL_ON_VALUES,
    GATE_LEGACY_FORMATS,
    GATE_PROFILES,
    GATE_WAIVER_SOURCES,
    validateReleaseAuthorizationMetadata,
    type GateFailOn,
    type GateLegacyFormat,
    type GateProfile,
    type GateReleaseAuthorizationMetadata,
    type GateWaiverSource,
} from '@dependfix/engine'

export class GateUsageError extends Error {
    constructor(message: string) {
        super(message)
        this.name = 'GateUsageError'
    }
}

export interface GateCliOptions {
    profile: GateProfile
    repository: string
    failOn: GateFailOn
    waiverSource: GateWaiverSource
    legacyFormat?: GateLegacyFormat
    releaseRepoV1?: {
        enabled: true
        authorization: GateReleaseAuthorizationMetadata
    }
    codeScanningEnabled: boolean
    baselinePath?: string
    jsonOut?: string
    mdOut?: string
    outputDir?: string
    stepSummary?: string
}

export type GateParseResult = { help: true } | { help: false, options: GateCliOptions }

export const gateArgsDef = {
    profile: {
        type: 'string' as const,
        description: '门禁 profile：release | daily | weekly | phase-close（必填）',
    },
    repo: {
        type: 'string' as const,
        description: '目标仓库 owner/repo（缺省取 GITHUB_REPOSITORY 或 git remote origin）',
    },
    'code-scanning': {
        type: 'boolean' as const,
        description: '同时拉取 Code Scanning alerts（默认启用；release 必须启用）',
        negativeDescription: '跳过 Code Scanning alerts（仅非 release 允许）',
    },
    'fail-on': {
        type: 'string' as const,
        description: '非 release 阻断阈值：none | critical | high（默认 none；release 不接受该开关）',
    },
    'waiver-source': {
        type: 'string' as const,
        description: '豁免来源：none（默认）| legacy-release | repo-v1（repo-v1 仅非 release 只读预览）',
    },
    'legacy-format': {
        type: 'string' as const,
        description: `legacy-release 固定格式：${GATE_LEGACY_FORMATS.join(' | ')}`,
    },
    'release-repo-v1': {
        type: 'boolean' as const,
        description: '受控路径：显式允许 release profile 使用 repo-v1（必须同时提供审批 / 审计元数据）',
    },
    'release-authorized-by': {
        type: 'string' as const,
        description: '受控 release repo-v1 审批人',
    },
    'release-authorized-at': {
        type: 'string' as const,
        description: '受控 release repo-v1 审批日期（YYYY-MM-DD）',
    },
    'release-authorization-ref': {
        type: 'string' as const,
        description: '受控 release repo-v1 授权依据（https 链接或仓库相对 md 文档）',
    },
    'release-audit-record': {
        type: 'string' as const,
        description: '受控 release repo-v1 审计记录（https 链接或仓库相对 md 文档）',
    },
    baseline: {
        type: 'string' as const,
        description: '非 release 基线报告路径（reportVersion 1 gate JSON）',
    },
    'json-out': {
        type: 'string' as const,
        description: 'JSON 报告输出路径',
    },
    'md-out': {
        type: 'string' as const,
        description: 'Markdown 报告输出路径',
    },
    'output-dir': {
        type: 'string' as const,
        description: '输出目录（写入 gate-report.json / gate-report.md）',
    },
    'step-summary': {
        type: 'string' as const,
        description: 'Step Summary 输出路径（追加 Markdown）',
    },
} satisfies ArgsDef

const VALUE_FLAGS = new Set([
    'profile',
    'repo',
    'fail-on',
    'waiver-source',
    'legacy-format',
    'release-authorized-by',
    'release-authorized-at',
    'release-authorization-ref',
    'release-audit-record',
    'baseline',
    'json-out',
    'md-out',
    'output-dir',
    'step-summary',
])

export const GATE_USAGE = `用法：dependfix gate --profile <${GATE_PROFILES.join('|')}> [选项]

只读安全门禁（reportVersion: 1 JSON / Markdown / Step Summary）；不执行修复 / PR / dismiss / 写 API。

选项：
  --profile <name>         必填：${GATE_PROFILES.join(' | ')}
  --repo <owner/repo>      目标仓库（缺省 GITHUB_REPOSITORY 或 git remote origin）
  --code-scanning          启用 Code Scanning（默认启用）
  --no-code-scanning       跳过 Code Scanning（仅非 release）
  --fail-on <level>        非 release：none | critical | high（默认 none；release 禁止传入）
  --waiver-source <source> none | legacy-release | repo-v1（默认 none；release 仅 none / legacy-release）
  --legacy-format <format> ${GATE_LEGACY_FORMATS.join(' | ')}（仅 legacy-release）
  --release-repo-v1        受控允许 release 使用 repo-v1（必须同时提供以下四项审批 / 审计元数据）
  --release-authorized-by <name>       审批人
  --release-authorized-at <YYYY-MM-DD> 审批日期
  --release-authorization-ref <ref>    授权依据（https 链接或仓库相对 md）
  --release-audit-record <ref>         审计记录（https 链接或仓库相对 md）
  --baseline <path>        非 release 可选：上次 reportVersion 1 JSON 报告
  --json-out <path>        JSON 报告输出路径
  --md-out <path>          Markdown 报告输出路径
  --output-dir <dir>       输出目录（gate-report.json / gate-report.md）
  --step-summary <path>    追加 Markdown 到 Step Summary 文件
  -h, --help               显示帮助

环境变量（token，仅从 env 读取，不打印）：
  Dependabot：DEPENDFIX_ALERTS_TOKEN > ALERTS_TOKEN > DEPENDABOT_ALERTS_TOKEN > DEPENDABOT_TOKEN > SECURITY_ALERTS_TOKEN > GH_PAT > DEPENDFIX_GITHUB_TOKEN > GH_TOKEN > GITHUB_TOKEN
  Code Scanning：CODE_SCANNING_TOKEN > SECURITY_ALERTS_TOKEN > Actions GITHUB_TOKEN > GH_PAT > GH_TOKEN > GITHUB_TOKEN

退出码：0 pass/report（非 release）；1 block/error（fail-closed）；2 调用或配置错误`

export function parseGateArgs(
    rawArgs: string[],
    context: { env?: NodeJS.ProcessEnv, cwd?: string, now?: Date } = {},
): GateParseResult {
    const env = context.env ?? process.env
    const cwd = context.cwd ?? process.cwd()
    const now = context.now ?? new Date()
    const values = new Map<string, string>()
    let codeScanning: boolean | undefined
    let codeScanningSeen = false
    let noCodeScanningRequested = false
    let releaseRepoV1Seen = false
    let help = false

    for (let index = 0; index < rawArgs.length; index += 1) {
        const arg = rawArgs[index]!
        if (arg === '--help' || arg === '-h') {
            help = true
            continue
        }
        if (arg === '--code-scanning' || arg === '--no-code-scanning') {
            if (codeScanningSeen) {
                throw new GateUsageError('Duplicate/conflicting option: --code-scanning / --no-code-scanning')
            }
            codeScanningSeen = true
            if (arg === '--no-code-scanning') {
                noCodeScanningRequested = true
            }
            codeScanning = arg === '--code-scanning'
            continue
        }
        if (arg === '--release-repo-v1') {
            if (releaseRepoV1Seen) {
                throw new GateUsageError('Duplicate option: --release-repo-v1')
            }
            releaseRepoV1Seen = true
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

    const profileRaw = values.get('profile')
    if (!profileRaw) {
        throw new GateUsageError(`--profile is required (one of: ${GATE_PROFILES.join(', ')})`)
    }
    if (!GATE_PROFILES.includes(profileRaw as GateProfile)) {
        throw new GateUsageError(`Invalid --profile: ${profileRaw} (expected ${GATE_PROFILES.join(' | ')})`)
    }
    const profile = profileRaw as GateProfile

    const repository = resolveRepository(values.get('repo'), env, cwd)

    const failOnRaw = values.get('fail-on')
    if (profile === 'release' && failOnRaw !== undefined) {
        throw new GateUsageError('release profile does not accept --fail-on')
    }
    const failOn = failOnRaw ?? 'none'
    if (!GATE_FAIL_ON_VALUES.includes(failOn as GateFailOn)) {
        throw new GateUsageError(`Invalid --fail-on: ${failOn} (expected ${GATE_FAIL_ON_VALUES.join(' | ')})`)
    }

    const waiverSourceRaw = values.get('waiver-source') ?? 'none'
    if (!GATE_WAIVER_SOURCES.includes(waiverSourceRaw as GateWaiverSource)) {
        throw new GateUsageError(`Invalid --waiver-source: ${waiverSourceRaw} (expected ${GATE_WAIVER_SOURCES.join(' | ')})`)
    }
    const waiverSource = waiverSourceRaw as GateWaiverSource
    const legacyFormatRaw = values.get('legacy-format')
    if (legacyFormatRaw !== undefined && !GATE_LEGACY_FORMATS.includes(legacyFormatRaw as GateLegacyFormat)) {
        throw new GateUsageError(`Invalid --legacy-format: ${legacyFormatRaw} (expected ${GATE_LEGACY_FORMATS.join(' | ')})`)
    }
    if (waiverSource === 'legacy-release' && legacyFormatRaw === undefined) {
        throw new GateUsageError('--waiver-source legacy-release requires --legacy-format')
    }
    if (waiverSource !== 'legacy-release' && legacyFormatRaw !== undefined) {
        throw new GateUsageError('--legacy-format is only valid with --waiver-source legacy-release')
    }
    const releaseAuthInput: Record<string, string | undefined> = {
        authorizedBy: values.get('release-authorized-by'),
        authorizedAt: values.get('release-authorized-at'),
        authorizationRef: values.get('release-authorization-ref'),
        auditRecord: values.get('release-audit-record'),
    }
    const releaseAuthFlags: Record<string, string> = {
        authorizedBy: '--release-authorized-by',
        authorizedAt: '--release-authorized-at',
        authorizationRef: '--release-authorization-ref',
        auditRecord: '--release-audit-record',
    }
    const hasReleaseAuthMetadata = Object.values(releaseAuthInput).some((value) => value !== undefined)
    let releaseRepoV1: GateCliOptions['releaseRepoV1']
    if (releaseRepoV1Seen) {
        if (profile !== 'release' || waiverSource !== 'repo-v1') {
            throw new GateUsageError('--release-repo-v1 is only valid with --profile release --waiver-source repo-v1')
        }
        const missing = Object.entries(releaseAuthInput)
            .filter(([, value]) => value === undefined)
            .map(([key]) => releaseAuthFlags[key]!)
        if (missing.length > 0) {
            throw new GateUsageError(`--release-repo-v1 requires approval/audit metadata: ${missing.join(', ')}`)
        }
        const validated = validateReleaseAuthorizationMetadata({
            authorizedBy: releaseAuthInput.authorizedBy,
            authorizedAt: releaseAuthInput.authorizedAt,
            authorizationRef: releaseAuthInput.authorizationRef,
            auditRecord: releaseAuthInput.auditRecord,
        }, { today: now, workDir: cwd })
        if (!validated.authorization) {
            throw new GateUsageError(`Invalid release authorization metadata: ${validated.reasons.join('; ')}`)
        }
        releaseRepoV1 = { enabled: true, authorization: validated.authorization }
    } else {
        if (profile === 'release' && waiverSource === 'repo-v1') {
            throw new GateUsageError('release profile repo-v1 requires --release-repo-v1 with approval/audit metadata')
        }
        if (hasReleaseAuthMetadata) {
            throw new GateUsageError('release authorization metadata requires --release-repo-v1')
        }
    }

    const codeScanningEnabled = codeScanning ?? true
    if (profile === 'release' && (noCodeScanningRequested || !codeScanningEnabled)) {
        throw new GateUsageError('release profile requires Code Scanning (do not pass --no-code-scanning)')
    }
    const baselinePath = values.get('baseline')
    if (profile === 'release' && baselinePath !== undefined) {
        throw new GateUsageError('release profile does not accept --baseline')
    }

    const options: GateCliOptions = {
        profile,
        repository,
        failOn: failOn as GateFailOn,
        waiverSource,
        ...(legacyFormatRaw !== undefined ? { legacyFormat: legacyFormatRaw as GateLegacyFormat } : {}),
        ...(releaseRepoV1 ? { releaseRepoV1 } : {}),
        codeScanningEnabled,
        ...(baselinePath !== undefined ? { baselinePath } : {}),
        ...optionalValue(values, 'json-out', 'jsonOut'),
        ...optionalValue(values, 'md-out', 'mdOut'),
        ...optionalValue(values, 'output-dir', 'outputDir'),
        ...optionalValue(values, 'step-summary', 'stepSummary'),
    }
    return { help: false, options }
}

function optionalValue(values: Map<string, string>, flag: string, key: keyof GateCliOptions): Partial<GateCliOptions> {
    const value = values.get(flag)
    return value !== undefined ? { [key]: value } as Partial<GateCliOptions> : {}
}

export function resolveRepository(explicit: string | undefined, env: NodeJS.ProcessEnv, cwd: string): string {
    if (explicit !== undefined) {
        const slug = parseRepoSlug(explicit)
        if (!slug) {
            throw new GateUsageError(`Invalid --repo: ${explicit} (expected owner/repo)`)
        }
        return slug
    }
    const fromEnv = env.GITHUB_REPOSITORY ? parseRepoSlug(env.GITHUB_REPOSITORY) : null
    if (fromEnv) {
        return fromEnv
    }
    try {
        const remote = execFileSync('git', ['config', '--get', 'remote.origin.url'], {
            cwd,
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'ignore'],
        })
        const slug = parseRepoSlug(remote.trim())
        if (slug) {
            return slug
        }
    } catch {
        // fall through to usage error
    }
    throw new GateUsageError('Unable to resolve repository: pass --repo owner/repo or set GITHUB_REPOSITORY')
}

export function parseRepoSlug(value: string | undefined): string | null {
    if (typeof value !== 'string' || value.trim() === '') {
        return null
    }
    const trimmed = value.trim().replace(/\.git$/, '')
    const https = trimmed.match(/^https?:\/\/[^/]+\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/)
    if (https) {
        return `${https[1]}/${https[2]}`
    }
    const ssh = trimmed.match(/^(?:ssh:\/\/)?git@[^/:]+[:/]([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/)
    if (ssh) {
        return `${ssh[1]}/${ssh[2]}`
    }
    const plain = trimmed.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/)
    if (plain) {
        return `${plain[1]}/${plain[2]}`
    }
    return null
}
