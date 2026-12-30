import {
    parseArgs,
    type ArgsDef,
    type ParsedArgs,
} from 'citty'
import { AppError, isValidRepoIdentifier } from '@dependfix/core'
import {
    type CliConfigOverrides,
    type RuntimeMode,
    type SeverityThreshold,
    type AlertSourceKind,
    RUNTIME_MODES,
    SEVERITY_THRESHOLDS,
    ALERT_SOURCES,
    parseOverrideProtectEntries,
} from '@dependfix/engine'
// ---------------------------------------------------------------------------
// Public interfaces
// ---------------------------------------------------------------------------

export interface CliInvocation {
    mode?: RuntimeMode
    configOverrides: CliConfigOverrides
    rawArgs: string[]
    /** `--result-json` 目标文件（仅执行层消费，不进入 RuntimeConfig） */
    resultJsonPath?: string
    /** `--probe-registry` 预检目标（仅执行层消费：只读探测，不执行扫描） */
    registryProbeTarget?: string
}

// ---------------------------------------------------------------------------
// Args definition for citty
// ---------------------------------------------------------------------------

export const argsDef = {
    mode: {
        type: 'positional' as const,
        description: '运行模式：report-only, fix, fix-and-pr, cleanup-branches',
        required: false,
        default: 'report-only' as const,
    },
    repo: {
        type: 'string' as const,
        description: '目标仓库 (owner/repo)，逗号分隔多个',
        alias: ['r', 'repository', 'repositories'],
    },
    'repos-file': {
        type: 'string' as const,
        description: '从文件读取仓库列表（每行一个 owner/repo）',
    },
    owner: {
        type: 'string' as const,
        description: 'owner / org 自动发现（逗号分隔多个或多次传入），与 --repo 合并去重（显式优先）',
    },
    'repo-topics': {
        type: 'string' as const,
        description: '发现结果 topic 白名单（逗号分隔，AND 语义；仅影响 --owner 发现结果）',
    },
    'repo-include': {
        type: 'string' as const,
        description: '仓库白名单 glob（逗号分隔多个或多次传入，如 owner/*、owner/pkg-*；仅作用于发现结果）',
    },
    'repo-exclude': {
        type: 'string' as const,
        description: '仓库黑名单 glob（逗号分隔多个或多次传入；显式列表与发现结果均受约束，与 include 冲突时胜出）',
    },
    'override-protect': {
        type: 'string' as const,
        description: 'overrides 保护名单（防历史被人工移除的破坏性 override 复发），格式 "repo-glob:pkg1,pkg2;repo-glob2:pkg3"',
    },
    'repo-topics-exclude': {
        type: 'string' as const,
        description: '发现结果 topic 黑名单（逗号分隔，排除含任一指定 topic 的仓库）',
    },
    'severity-threshold': {
        type: 'string' as const,
        description: '严重级别阈值：critical, high, medium, all',
        default: 'high' as const,
    },
    'dry-run': {
        type: 'boolean' as const,
        description: '试运行模式，不实际写入文件',
        negativeDescription: '关闭试运行模式',
    },
    'create-pr': {
        type: 'boolean' as const,
        description: '创建 Pull Request',
        negativeDescription: '不创建 Pull Request',
    },
    commit: {
        type: 'boolean' as const,
        description: '修复完成后在本地当前分支直接提交（不推送、不创建 PR）',
        negativeDescription: '不自动提交（默认）',
    },
    push: {
        type: 'boolean' as const,
        description: '提交后把当前分支推到远端（仅 fix 模式，配合 --commit；不创建 PR）',
        negativeDescription: '不推送（默认；容器路径由平台接管推送）',
    },
    'cleanup-branches': {
        type: 'boolean' as const,
        description: '（fix-and-pr 模式）结束后列出已合并的 dependfix 分支到报告，不自动删除',
        negativeDescription: '不执行分支清理检查',
    },
    'cleanup-branches-auto': {
        type: 'boolean' as const,
        description: '（fix-and-pr 模式）结束后自动删除已合并/已关闭的 dependfix 分支（非交互，不删有 open PR 的分支）',
        negativeDescription: '不自动删除分支',
    },
    'github-token': {
        type: 'string' as const,
        description: 'GitHub Personal Access Token',
    },
    'alerts-token': {
        type: 'string' as const,
        description: 'Dependabot alerts 专用 token（可选，最小权限 PAT，仅 Dependabot alerts: read；缺省回退 --github-token。GITHUB_TOKEN 无法读取 Dependabot alerts）',
    },
    'alerts-source': {
        type: 'string' as const,
        description: '告警数据源：github-dependabot（默认，GitHub Dependabot alerts API）或 pnpm-audit（本地无 token 回退，扫描当前工作区 lockfile；repository 优先 --repo → git remote → local 兜底）',
    },
    'code-scanning': {
        type: 'boolean' as const,
        description: '同时拉取 Code Scanning alerts（与 Dependabot 并行，默认关闭；需要 token 具备 security-events: read，GITHUB_TOKEN 默认具备）',
        negativeDescription: '不拉取 Code Scanning alerts（默认）',
    },
    'waiver-mode': {
        type: 'string' as const,
        description: '告警豁免模式（阶段 0 仅 off 默认 / report 只读统计，支持 v0.1/v0.2 文件、Code Scanning 与 test-only observe；不改变修复 / PR / 通知 / 平台持久化）',
    },
    'code-quality': {
        type: 'boolean' as const,
        description: '同时拉取 Code Quality findings（与 Dependabot 并行，默认关闭；需要 fine-grained PAT 具备 Code quality: read，或 classic PAT 具备 repo/public_repo scope）',
        negativeDescription: '不拉取 Code Quality findings（默认）',
    },
    'allow-major-upgrade': {
        type: 'boolean' as const,
        description: '跨线告警（推荐版本跨大版本，当前线内无修复版本）显式授权自动升级：仅根 package.json 直接依赖（workspace 成员独占声明维持人工）且 lockfile 单版本的告警自动跨线升级，升级后复核脆弱实例、强制完整验证（install+lint+build+typecheck+test），失败自动回滚；间接依赖 / 多版本共存跨线告警维持人工处理。仅 CLI 可用，Action 不支持',
        negativeDescription: '不自动升级跨线告警（默认，维持人工处理）',
    },
    'rollback-granularity': {
        type: 'string' as const,
        description: '验证失败回滚粒度：unit（默认，回退最近一个已通过 probe 的变更单元并重验一次）/ repo（保持整仓 git reset --hard）',
    },
    'max-alerts-per-repository': {
        type: 'string' as const,
        description: '每个仓库最多处理的告警数',
        default: '20' as const,
    },
    'max-concurrency': {
        type: 'string' as const,
        description: '多仓库并发窗口（1-16，默认 1 保守串行；>1 可能触发 GitHub 限流）',
        default: '1' as const,
    },
    'max-retries': {
        type: 'string' as const,
        description: 'GitHub API 限流重试次数（0-10，默认 3；429/rate limit 指数退避重试）',
        default: '3' as const,
    },
    'max-backoff-ms': {
        type: 'string' as const,
        description: '限流退避单次等待上限毫秒（100-120000，默认 30000；Retry-After / reset / 指数退避均受此约束）',
        default: '30000' as const,
    },
    'max-repos': {
        type: 'string' as const,
        description: '发现规模上限：最多保留的仓库数（默认 100；0 表示不限制，负数会被拒绝；大 org 场景下防止一次性全量发现）',
        default: '100' as const,
    },
    history: {
        type: 'string' as const,
        description: '查询仓库历史运行摘要（读 dependfix-reports/index.json，倒序时间；不执行扫描）',
    },
    'result-json': {
        type: 'string' as const,
        description: '把运行结果写入指定 JSON 文件（{exitCode, result}）；沙箱执行器据此读取结果，不复用报告副产物',
    },
    'deadline-at': {
        type: 'string' as const,
        description: '运行截止时间（epoch 毫秒；平台 / 沙箱执行器注入，预算见底时停止启动新工作并回传部分结果）',
    },
    'probe-registry': {
        type: 'string' as const,
        description: '安装源连通性预检（registry URL 或 host[:port]；成功 exit 0，失败输出哨兵并 exit 3；不执行扫描）',
    },
    'upgrade-groups': {
        type: 'string' as const,
        description: '用户显式分组（覆盖自动分组），格式 "name1:pkg1,pkg2;name2:pkg3"',
    },
    'toolchain-pnpm-version': {
        type: 'string' as const,
        description: 'lockfile 修复用的 pnpm 版本（工具链固定；缺省从 package.json packageManager 解析；PIN_TOOLCHAIN 策略用 corepack pnpm@<version> 执行）',
    },
    commands: {
        type: 'string' as const,
        description: '自定义验证命令（逗号分隔），整链替换默认的 install/lint/build/typecheck/test（不做合并；默认链扩展不会自动跟随，默认链内的条目须显式保留）',
    },
    'mirror-ci-scripts': {
        type: 'boolean' as const,
        description: '把目标仓库 CI 独有的 pnpm/npm/yarn 脚本追加到验证链（默认关闭；最多 3 条、首失败即停；docker / gh / 任意 shell 只披露不执行；与 --commands 不叠加）',
        negativeDescription: '不镜像 CI 独有脚本（默认）',
    },
    'retry-failed': {
        type: 'boolean' as const,
        description: '忽略同告警尝试上限并强制再试（仅 fix-and-pr；第 3 次起默认跳过并在报告标注「人工强制」）',
        negativeDescription: '遵守同告警尝试上限（默认）',
    },
    'override-lifecycle': {
        type: 'boolean' as const,
        description: '安全驱动 overrides 生命周期清理（默认关闭；开启后只删「移除后 lockfile 无变化」的冗余条目，失败整批回滚）',
        negativeDescription: '不清理冗余 overrides（默认）',
    },
    'wait-pr-checks': {
        type: 'boolean' as const,
        description: '创建 PR 后等待 check 终态（仅 fix-and-pr；失败时默认评论失败摘要，受 per-PR / per-run 双预算约束，不改变 exit code）',
        negativeDescription: '不等待 PR check（默认）',
    },
    'close-failed-pr': {
        type: 'boolean' as const,
        description: 'check 失败且归因 self_caused 时关闭 PR 并删除分支（需同时开启 --wait-pr-checks；unknown / external_noise / pre_existing 只评论）',
        negativeDescription: '不关闭失败 PR（默认）',
    },
    verbose: {
        type: 'boolean' as const,
        description: '输出详细日志',
    },
    ai: {
        type: 'boolean' as const,
        description: '开启 AI breaking change 研判（默认关闭；需配置 AI API Key。触发范围见 --ai-trigger；dry-run 不触发、不产生费用）',
        negativeDescription: '关闭 AI 研判（默认）',
    },
    'ai-provider': {
        type: 'string' as const,
        description: 'AI 提供商：openai-compatible（默认，DeepSeek 等指定 --ai-base-url 兼容）或 anthropic',
    },
    'ai-model': {
        type: 'string' as const,
        description: 'AI 模型名（默认 deepseek-v4-flash）',
    },
    'ai-base-url': {
        type: 'string' as const,
        description: 'OpenAI 兼容端点基地址（默认 https://api.deepseek.com，与默认模型 deepseek-v4-flash 配套；使用 OpenAI 官方模型时指定 https://api.openai.com/v1 + --ai-model）',
    },
    'ai-api-url': {
        type: 'string' as const,
        description: 'Anthropic 兼容端点（仅 --ai-provider anthropic 生效；默认 https://api.anthropic.com/v1/messages，自托管/网关可显式指定）',
    },
    'ai-api-key': {
        type: 'string' as const,
        description: 'AI API Key（命令行参数优先，DEPENDFIX_AI_API_KEY 环境变量兜底；注意命令行参数会出现在进程列表/shell history，敏感环境请用 env）',
    },
    'ai-trigger': {
        type: 'string' as const,
        description: 'AI 研判触发范围：failure（升级验证失败）/ major（major 升级）/ both（默认）',
    },
} satisfies ArgsDef

// ---------------------------------------------------------------------------
// Conversion helpers
// ---------------------------------------------------------------------------

export function isRuntimeMode(value: string): value is RuntimeMode {
    return RUNTIME_MODES.includes(value as RuntimeMode)
}

export function isSeverityThreshold(value: string): value is SeverityThreshold {
    return SEVERITY_THRESHOLDS.includes(value as SeverityThreshold)
}

export function isAlertSource(value: string): value is AlertSourceKind {
    return ALERT_SOURCES.includes(value as AlertSourceKind)
}

export function appendRepositories(target: string[], value: string): void {
    for (const repository of value.split(',')) {
        const trimmed = repository.trim()

        if (!trimmed) {
            continue
        }

        if (!isValidRepoIdentifier(trimmed)) {
            throw new AppError(
                'ARGUMENT_PARSE_ERROR',
                `Invalid repository identifier: "${trimmed}". Expected format: owner/repo`,
            )
        }

        target.push(trimmed)
    }
}

export function parseCommandsFlag(value: string): string[] {
    return value
        .split(',')
        .map((cmd) => cmd.trim())
        .filter(Boolean)
}

/**
 * 严格整数字面量解析（修复：拒绝 `2.5` 被 parseInt 静默截断为 2）。
 * 仅接受 `^\d+$`；范围语义由调用方在 expected 描述中声明（config 校验兜底）。
 */
export function parseIntegerFlag(value: string, flagName: string, expected: string): number {
    const trimmed = value.trim()
    if (!/^\d+$/.test(trimmed)) {
        throw new AppError(
            'ARGUMENT_PARSE_ERROR',
            `Invalid ${flagName} value: "${value}". ${expected}`,
        )
    }
    return Number.parseInt(trimmed, 10)
}

/**
 * 归一化可重复 flag 值（citty/mri 对重复传入返回数组，单次传入返回字符串）：
 * 按逗号拆分 + 去空白 + 去空项。`--owner a,b --owner c` → ['a', 'b', 'c']。
 */
export function normalizeFlagList(value: string | string[] | undefined): string[] {
    if (value === undefined) {
        return []
    }
    const parts = Array.isArray(value) ? value : [value]
    return parts
        .flatMap((v) => v.split(','))
        .map((s) => s.trim())
        .filter(Boolean)
}

function parsedArgsToCliOverrides(parsed: ParsedArgs<typeof argsDef>): CliConfigOverrides {
    const overrides: CliConfigOverrides = {}

    // mode
    const rawMode = parsed.mode
    if (isRuntimeMode(rawMode)) {
        overrides.mode = rawMode
    }

    // repositories (from --repo / --repository)
    const repoValue = parsed.repo
    if (repoValue) {
        const repos: string[] = []
        appendRepositories(repos, repoValue)
        if (repos.length > 0) {
            overrides.repositories = repos
        }
    }

    // repos-file
    const reposFile = parsed['repos-file']
    if (reposFile) {
        overrides.reposFilePath = reposFile
    }

    // owner（自动发现；逗号分隔多个或多次传入）
    const ownerValue = normalizeFlagList(parsed.owner)
    if (ownerValue.length > 0) {
        overrides.owner = ownerValue
    }

    // repo-topics（发现结果 topic 白名单，AND 语义）
    const repoTopicsValue = normalizeFlagList(parsed['repo-topics'])
    if (repoTopicsValue.length > 0) {
        overrides.repoTopics = repoTopicsValue
    }

    // repo-include / repo-exclude / repo-topics-exclude（名单策略）
    const repoIncludeValue = normalizeFlagList(parsed['repo-include'])
    if (repoIncludeValue.length > 0) {
        overrides.repoInclude = repoIncludeValue
    }
    const repoExcludeValue = normalizeFlagList(parsed['repo-exclude'])
    if (repoExcludeValue.length > 0) {
        overrides.repoExclude = repoExcludeValue
    }
    const repoTopicsExcludeValue = normalizeFlagList(parsed['repo-topics-exclude'])
    if (repoTopicsExcludeValue.length > 0) {
        overrides.repoTopicsExclude = repoTopicsExcludeValue
    }

    // severity-threshold
    const severityThreshold = parsed['severity-threshold']
    if (isSeverityThreshold(severityThreshold)) {
        overrides.severityThreshold = severityThreshold
    }

    // deadline-at（执行层预算：上层计算绝对截止时间，引擎只消费）
    const deadlineAt = Number.parseInt(parsed['deadline-at'] ?? '', 10)
    if (Number.isFinite(deadlineAt) && deadlineAt > 0) {
        overrides.deadlineAt = deadlineAt
    }

    // dry-run (three-state: true / false / undefined)
    if (parsed['dry-run'] !== undefined) {
        overrides.dryRun = parsed['dry-run']
    }

    // create-pr (three-state: true / false / undefined)
    if (parsed['create-pr'] !== undefined) {
        overrides.createPullRequest = parsed['create-pr']
    }

    // commit (three-state: true / false / undefined)
    if (parsed.commit !== undefined) {
        overrides.commit = parsed.commit
    }

    // push (three-state: true / false / undefined)
    if (parsed.push !== undefined) {
        overrides.push = parsed.push
    }

    // cleanup-branches (three-state: true / false / undefined)
    if (parsed['cleanup-branches'] !== undefined) {
        overrides.cleanupBranches = parsed['cleanup-branches']
    }

    // cleanup-branches-auto (three-state: true / false / undefined)
    if (parsed['cleanup-branches-auto'] !== undefined) {
        overrides.cleanupBranchesAuto = parsed['cleanup-branches-auto']
    }

    // github-token
    const githubToken = parsed['github-token']
    if (githubToken) {
        overrides.githubToken = githubToken
    }

    // alerts-token
    const alertsToken = parsed['alerts-token']
    if (alertsToken) {
        overrides.alertsToken = alertsToken
    }

    // alerts-source
    const alertsSource = parsed['alerts-source']
    if (alertsSource) {
        if (!isAlertSource(alertsSource)) {
            throw new AppError(
                'ARGUMENT_PARSE_ERROR',
                `Invalid --alerts-source value: "${alertsSource}". Expected one of: ${ALERT_SOURCES.join(', ')}.`,
            )
        }
        overrides.alertSource = alertsSource
    }

    // code-scanning (three-state: true / false / undefined)
    if (parsed['code-scanning'] !== undefined) {
        overrides.codeScanningEnabled = parsed['code-scanning']
    }

    // code-quality (three-state: true / false / undefined)
    if (parsed['code-quality'] !== undefined) {
        overrides.codeQualityEnabled = parsed['code-quality']
    }

    // waiver-mode（off / report；enforce 在阶段 0 配置校验拒绝）
    const waiverMode = parsed['waiver-mode']?.trim().toLowerCase()
    if (waiverMode) {
        if (waiverMode !== 'off' && waiverMode !== 'report') {
            throw new AppError('ARGUMENT_PARSE_ERROR', '--waiver-mode must be one of: off, report')
        }
        overrides.waiverMode = waiverMode
    }

    // allow-major-upgrade (three-state: true / false / undefined; 无 env 通道，仅 CLI)
    if (parsed['allow-major-upgrade'] !== undefined) {
        overrides.allowMajorUpgrade = parsed['allow-major-upgrade']
    }

    // rollback-granularity（unit / repo；config 校验兜底）
    const rollbackGranularity = parsed['rollback-granularity']?.trim().toLowerCase()
    if (rollbackGranularity) {
        if (rollbackGranularity !== 'unit' && rollbackGranularity !== 'repo') {
            throw new AppError('ARGUMENT_PARSE_ERROR', '--rollback-granularity must be one of: unit, repo')
        }
        overrides.rollbackGranularity = rollbackGranularity
    }

    // max-alerts-per-repository
    const maxAlerts = parsed['max-alerts-per-repository']
    if (maxAlerts) {
        overrides.maxAlertsPerRepository = parseIntegerFlag(maxAlerts, '--max-alerts-per-repository', 'Expected a positive integer.')
    }

    // max-concurrency（1-16，config 校验兜底）
    const maxConcurrency = parsed['max-concurrency']
    if (maxConcurrency) {
        overrides.maxConcurrency = parseIntegerFlag(maxConcurrency, '--max-concurrency', 'Expected an integer between 1 and 16.')
    }

    // max-retries（0-10，config 校验兜底）
    const maxRetries = parsed['max-retries']
    if (maxRetries) {
        overrides.maxRetries = parseIntegerFlag(maxRetries, '--max-retries', 'Expected an integer between 0 and 10.')
    }

    // max-backoff-ms（100-120000，config 校验兜底）
    const maxBackoffMs = parsed['max-backoff-ms']
    if (maxBackoffMs) {
        overrides.maxBackoffMs = parseIntegerFlag(maxBackoffMs, '--max-backoff-ms', 'Expected an integer between 100 and 120000.')
    }

    // max-repos（发现规模上限，config 校验兜底）
    const maxRepos = parsed['max-repos']
    if (maxRepos) {
        overrides.maxRepos = parseIntegerFlag(maxRepos, '--max-repos', 'Expected a non-negative integer (0 = unlimited).')
    }

    // history（独立查询命令，不进入运行配置）
    const history = parsed.history
    if (history) {
        overrides.history = history
    }

    // verbose (three-state: true / false / undefined)
    if (parsed.verbose !== undefined) {
        overrides.verbose = parsed.verbose
    }

    // commands
    const commandsValue = parsed.commands
    if (commandsValue) {
        overrides.commands = parseCommandsFlag(commandsValue)
    }

    // mirror-ci-scripts (three-state: true / false / undefined)
    if (parsed['mirror-ci-scripts'] !== undefined) {
        overrides.mirrorCiScripts = parsed['mirror-ci-scripts']
    }

    // retry-failed (three-state: true / false / undefined)
    if (parsed['retry-failed'] !== undefined) {
        overrides.retryFailed = parsed['retry-failed']
    }

    // override-lifecycle (three-state: true / false / undefined)
    if (parsed['override-lifecycle'] !== undefined) {
        overrides.overrideLifecycle = parsed['override-lifecycle']
    }

    // wait-pr-checks / close-failed-pr (three-state)
    if (parsed['wait-pr-checks'] !== undefined) {
        overrides.waitPrChecks = parsed['wait-pr-checks']
    }
    if (parsed['close-failed-pr'] !== undefined) {
        overrides.closeFailedPr = parsed['close-failed-pr']
    }

    // upgrade-groups
    const upgradeGroups = parsed['upgrade-groups']
    if (upgradeGroups) {
        overrides.upgradeGroups = parseUpgradeGroupsFlag(upgradeGroups)
    }

    // override-protect（与 env DEPENDFIX_OVERRIDE_PROTECT 同格式；解析器与 config 同源）
    const overrideProtect = parsed['override-protect']
    if (overrideProtect) {
        overrides.overrideProtect = parseOverrideProtectEntries(
            overrideProtect,
            (message) => new AppError('ARGUMENT_PARSE_ERROR', message),
            '--override-protect',
        )
    }

    // toolchain-pnpm-version
    const toolchainPnpmVersion = parsed['toolchain-pnpm-version']
    if (toolchainPnpmVersion) {
        overrides.toolchainPnpmVersion = toolchainPnpmVersion
    }

    // AI 研判（--ai 系列；--ai-api-key 为敏感参数：CLI 参数优先、env 兜底，敏感环境建议用 env）
    if (parsed.ai !== undefined) {
        overrides.aiEnabled = parsed.ai
    }
    const aiProvider = parsed['ai-provider']
    if (aiProvider) {
        if (aiProvider !== 'openai-compatible' && aiProvider !== 'anthropic') {
            throw new AppError(
                'ARGUMENT_PARSE_ERROR',
                `Invalid --ai-provider value: "${aiProvider}". Expected "openai-compatible" or "anthropic".`,
            )
        }
        overrides.aiProvider = aiProvider
    }
    const aiModel = parsed['ai-model']
    if (aiModel) {
        overrides.aiModel = aiModel
    }
    const aiBaseUrl = parsed['ai-base-url']
    if (aiBaseUrl) {
        overrides.aiBaseUrl = aiBaseUrl
    }
    const aiApiUrl = parsed['ai-api-url']
    if (aiApiUrl) {
        overrides.aiApiUrl = aiApiUrl
    }
    const aiApiKey = parsed['ai-api-key']
    if (aiApiKey) {
        overrides.aiApiKey = aiApiKey
    }
    const aiTrigger = parsed['ai-trigger']
    if (aiTrigger) {
        if (aiTrigger !== 'failure' && aiTrigger !== 'major' && aiTrigger !== 'both') {
            throw new AppError(
                'ARGUMENT_PARSE_ERROR',
                `Invalid --ai-trigger value: "${aiTrigger}". Expected "failure", "major" or "both".`,
            )
        }
        overrides.aiTrigger = aiTrigger
    }

    return overrides
}

/**
 * 解析 `--upgrade-groups "name1:pkg1,pkg2;name2:pkg3"`。
 * 与 config 的 normalizeUpgradeGroups 保持一致（CLI 与 env 同格式）：
 * 空 entry 忽略；非空但缺冒号/组名或包列表为空 → 抛 ARGUMENT_PARSE_ERROR；
 * 原型链风险键名（__proto__ / constructor / prototype）忽略。
 */
export function parseUpgradeGroupsFlag(value: string): Record<string, string[]> {
    const result: Record<string, string[]> = {}
    for (const entry of value.split(';')) {
        if (!entry.trim()) {
            continue
        }
        const idx = entry.indexOf(':')
        if (idx <= 0) {
            throw new AppError(
                'ARGUMENT_PARSE_ERROR',
                `Invalid --upgrade-groups entry: "${entry}". Expected format: "name:pkg1,pkg2"`,
            )
        }
        const name = entry.slice(0, idx).trim()
        const pkgs = entry
            .slice(idx + 1)
            .split(',')
            .map((p) => p.trim())
            .filter(Boolean)
        if (name === '__proto__' || name === 'constructor' || name === 'prototype') {
            continue
        }
        if (!name || pkgs.length === 0) {
            throw new AppError(
                'ARGUMENT_PARSE_ERROR',
                `Invalid --upgrade-groups entry: "${entry}". Expected format: "name:pkg1,pkg2"`,
            )
        }
        result[name] = pkgs
    }
    return result
}

// ---------------------------------------------------------------------------
// Parsing API
// ---------------------------------------------------------------------------

export function parseCliArgs(rawArgs: string[]): CliInvocation {
    const parsed = parseArgs<typeof argsDef>(rawArgs, argsDef)
    const configOverrides = parsedArgsToCliOverrides(parsed)
    const resultJsonPath = parsed['result-json']?.trim() || undefined
    const registryProbeTarget = parsed['probe-registry']?.trim() || undefined

    return {
        mode: configOverrides.mode,
        configOverrides,
        rawArgs: [...rawArgs],
        ...(resultJsonPath ? { resultJsonPath } : {}),
        ...(registryProbeTarget ? { registryProbeTarget } : {}),
    }
}
