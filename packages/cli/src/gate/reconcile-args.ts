import type { ArgsDef } from 'citty'
import {
    GATE_FAIL_ON_VALUES,
    GATE_LEGACY_FORMATS,
    GATE_PROFILES,
    validateReleaseAuthorizationMetadata,
    type GateFailOn,
    type GateProfile,
    type GateReleaseAuthorizationMetadata,
} from '@dependfix/engine'
import { GateUsageError, resolveRepository } from './args'

export const GATE_RECONCILE_LEGACY_FORMATS = [...GATE_LEGACY_FORMATS, 'none'] as const
export type GateReconcileLegacyFormat = (typeof GATE_RECONCILE_LEGACY_FORMATS)[number]

export interface GateReconcileCliOptions {
    profile: GateProfile
    repository: string
    legacyFormat: GateReconcileLegacyFormat
    failOn: GateFailOn
    codeScanningEnabled: boolean
    releaseRepoV1?: {
        enabled: true
        authorization: GateReleaseAuthorizationMetadata
    }
    jsonOut?: string
    mdOut?: string
    outputDir?: string
    stepSummary?: string
}

export type GateReconcileParseResult = { help: true } | { help: false, options: GateReconcileCliOptions }

export const gateReconcileArgsDef = {
    profile: {
        type: 'string' as const,
        description: '对账 profile：release | daily | weekly | phase-close（必填）',
    },
    repo: {
        type: 'string' as const,
        description: '目标仓库 owner/repo（缺省取 GITHUB_REPOSITORY 或 git remote origin）',
    },
    'legacy-format': {
        type: 'string' as const,
        description: `legacy 侧格式：${GATE_RECONCILE_LEGACY_FORMATS.join(' | ')}`,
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
    'release-repo-v1': {
        type: 'boolean' as const,
        description: '受控路径：显式允许 release profile 的 repo-v1 对账侧使用受控语义（必须同时提供审批 / 审计元数据）',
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
    'json-out': {
        type: 'string' as const,
        description: '对账 JSON 报告输出路径',
    },
    'md-out': {
        type: 'string' as const,
        description: '对账 Markdown 报告输出路径',
    },
    'output-dir': {
        type: 'string' as const,
        description: '输出目录（写入 gate-reconcile.json / gate-reconcile.md）',
    },
    'step-summary': {
        type: 'string' as const,
        description: 'Step Summary 输出路径（追加 Markdown）',
    },
} satisfies ArgsDef

const VALUE_FLAGS = new Set([
    'profile',
    'repo',
    'legacy-format',
    'fail-on',
    'release-authorized-by',
    'release-authorized-at',
    'release-authorization-ref',
    'release-audit-record',
    'json-out',
    'md-out',
    'output-dir',
    'step-summary',
])

export const GATE_RECONCILE_USAGE = `用法：dependfix gate-reconcile --profile <${GATE_PROFILES.join('|')}> --legacy-format <format> [选项]

只读等价双跑对账：同一告警快照分别按 legacy 台账与 repo-v1 豁免评估，逐条解释差异 / 漏报 / 误放行；不修改任何台账 / 不调用写 API。
退出码：0 决策等价；1 存在决策差异或运行错误；2 调用/配置错误。

选项：
  --profile <name>         必填：${GATE_PROFILES.join(' | ')}
  --repo <owner/repo>      目标仓库（缺省 GITHUB_REPOSITORY 或 git remote origin）
  --legacy-format <format> 必填：${GATE_RECONCILE_LEGACY_FORMATS.join(' | ')}
  --code-scanning          启用 Code Scanning（默认启用）
  --no-code-scanning       跳过 Code Scanning（仅非 release）
  --fail-on <level>        非 release：none | critical | high（默认 none；release 禁止传入）
  --release-repo-v1        受控允许 release 对账的 repo-v1 侧（必须同时提供以下四项审批 / 审计元数据）
  --release-authorized-by <name>       审批人
  --release-authorized-at <YYYY-MM-DD> 审批日期
  --release-authorization-ref <ref>    授权依据（https 链接或仓库相对 md）
  --release-audit-record <ref>         审计记录（https 链接或仓库相对 md）
  --json-out <path>        对账 JSON 输出路径
  --md-out <path>          对账 Markdown 输出路径
  --output-dir <dir>       输出目录（gate-reconcile.json / gate-reconcile.md）
  --step-summary <path>    追加 Markdown 到 Step Summary 文件
  -h, --help               显示帮助`

export function parseGateReconcileArgs(
    rawArgs: string[],
    context: { env?: NodeJS.ProcessEnv, cwd?: string, now?: Date } = {},
): GateReconcileParseResult {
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
            noCodeScanningRequested = arg === '--no-code-scanning'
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

    const legacyFormatRaw = values.get('legacy-format')
    if (!legacyFormatRaw) {
        throw new GateUsageError(`--legacy-format is required (one of: ${GATE_RECONCILE_LEGACY_FORMATS.join(', ')})`)
    }
    if (!GATE_RECONCILE_LEGACY_FORMATS.includes(legacyFormatRaw as GateReconcileLegacyFormat)) {
        throw new GateUsageError(`Invalid --legacy-format: ${legacyFormatRaw} (expected ${GATE_RECONCILE_LEGACY_FORMATS.join(' | ')})`)
    }
    const legacyFormat = legacyFormatRaw as GateReconcileLegacyFormat

    const failOnRaw = values.get('fail-on')
    if (profile === 'release' && failOnRaw !== undefined) {
        throw new GateUsageError('release profile does not accept --fail-on')
    }
    const failOn = failOnRaw ?? 'none'
    if (!GATE_FAIL_ON_VALUES.includes(failOn as GateFailOn)) {
        throw new GateUsageError(`Invalid --fail-on: ${failOn} (expected ${GATE_FAIL_ON_VALUES.join(' | ')})`)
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
    let releaseRepoV1: GateReconcileCliOptions['releaseRepoV1']
    if (releaseRepoV1Seen) {
        if (profile !== 'release') {
            throw new GateUsageError('--release-repo-v1 is only valid with --profile release')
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
        if (profile === 'release') {
            throw new GateUsageError('release profile reconcile requires --release-repo-v1 with approval/audit metadata')
        }
        if (hasReleaseAuthMetadata) {
            throw new GateUsageError('release authorization metadata requires --release-repo-v1')
        }
    }

    const codeScanningEnabled = codeScanning ?? true
    if (profile === 'release' && (noCodeScanningRequested || !codeScanningEnabled)) {
        throw new GateUsageError('release profile requires Code Scanning (do not pass --no-code-scanning)')
    }

    const options: GateReconcileCliOptions = {
        profile,
        repository,
        legacyFormat,
        failOn: failOn as GateFailOn,
        ...(releaseRepoV1 ? { releaseRepoV1 } : {}),
        codeScanningEnabled,
        ...optionalValue(values, 'json-out', 'jsonOut'),
        ...optionalValue(values, 'md-out', 'mdOut'),
        ...optionalValue(values, 'output-dir', 'outputDir'),
        ...optionalValue(values, 'step-summary', 'stepSummary'),
    }
    return { help: false, options }
}

function optionalValue(
    values: Map<string, string>,
    flag: string,
    key: keyof GateReconcileCliOptions,
): Partial<GateReconcileCliOptions> {
    const value = values.get(flag)
    return value !== undefined ? { [key]: value } as Partial<GateReconcileCliOptions> : {}
}
