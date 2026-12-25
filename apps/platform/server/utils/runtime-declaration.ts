/**
 * 目标仓库运行时声明安全解析与失败归因（F1，纯函数、零 I/O）。
 *
 * 口径见 [平台运行时声明解析与失败归因](../design/governance/2026-12-25-platform-runtime-declaration-f1.md)：
 * - 只读取 `.nvmrc` / `engines.node` / `packageManager` 的**声明文本**，经白名单校验后解析；
 *   绝不执行 / eval / 插值仓库内容，非法输入只记 warning 并回退平台运行时。
 * - F1 不安装 / 不切换运行时：实际执行版本始终是平台运行时；解析结果同时披露
 *   「声明目标」与「平台实际」，仅当精确声明与平台版本不一致时标记 `deviation`。
 * - 范围声明（`26.x` / `>=20 <27`）只做安全语法校验并标记 `range`，不臆断是否与平台一致；
 *   归因缺少可核实声明时输出 `unknown`。
 */

export type RuntimeTool = 'node' | 'pnpm'
export type RuntimeDeclarationSource = 'nvmrc' | 'engines.node' | 'packageManager'
export type RuntimeDeclarationKind = 'exact' | 'range' | 'invalid' | 'missing' | 'unavailable'
export type RuntimeFallbackReason =
    | 'no-declaration'
    | 'invalid-declaration'
    | 'non-exact-declaration'
    | 'not-preinstalled'
    | 'declarations-unavailable'
    | 'runtime-unavailable'

export interface PlatformRuntimeVersions {
    nodeVersion: string | null
    pnpmVersion: string | null
}

/** 声明源读取结果（I/O 层填充；文本只保留白名单解析所需原文） */
export interface RawRuntimeDeclarationSources {
    status: 'ok' | 'unavailable'
    unavailableReason?: string
    nvmrc?: string | null
    packageJson?: string | null
    /** 文件被安全策略拒绝读取（符号链接 / 非普通文件 / 超限 / 读取失败）→ 按 invalid 处理而非 missing */
    nvmrcRejected?: boolean
    packageJsonRejected?: boolean
    sourceWarnings?: string[]
}

export interface RuntimeToolchainResolution {
    tool: RuntimeTool
    /** 平台实际运行时版本（当前容器镜像 / 进程探测值；null = 未探测到） */
    runtimeVersion: string | null
    /** 目标仓声明的精确版本（仅 declarationKind=exact） */
    declaredVersion: string | null
    /** 目标仓声明的范围（仅 declarationKind=range；已通过白名单校验） */
    declaredRange: string | null
    source: RuntimeDeclarationSource | null
    declarationKind: RuntimeDeclarationKind
    /** true = 未匹配声明 / 无声明 / 未读取，实际使用平台运行时（F1 不切换） */
    fallback: boolean
    fallbackReason: RuntimeFallbackReason | null
    /** 仅精确声明且平台运行时版本不同才为 true */
    deviation: boolean
}

export type RuntimeAttributionKind = 'platform-runtime-deviation' | 'target-repo-failure' | 'unknown'

export interface RuntimeFailureAttribution {
    kind: RuntimeAttributionKind
    tools: RuntimeTool[]
    reason: string
}

export interface RuntimeResolution {
    schemaVersion: 1
    declarationStatus: 'ok' | 'unavailable'
    declarationUnavailableReason?: string
    node: RuntimeToolchainResolution
    pnpm: RuntimeToolchainResolution
    /** 仅安装 / 验证类失败信号出现时写入；其余为 null */
    attribution: RuntimeFailureAttribution | null
    warnings: string[]
}

/** 失败信号子集（执行器 / 编排层可用数据） */
export interface RuntimeFailureSignals {
    error?: { code?: string | null, message?: string | null } | null
    engineErrors?: readonly { category?: string | null, message?: string | null, stage?: string | null }[] | null
}

const MAX_NVMRC_LENGTH = 256
const MAX_PACKAGE_JSON_BYTES = 512 * 1024
const MAX_RELEASE_RANGE_LENGTH = 128
const MAX_VERSION_LENGTH = 128
const MAX_RANGE_TOKENS = 12

/** 精确 semver（可选 v 前缀由调用处处理）；不含前导零 / 通配符 */
const EXACT_SEMVER_RE = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?$/
const NODE_EXACT_RE = /^v?((?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?)$/
/** `.nvmrc` 只额外接受主版本（如 `26` / `26.x`），按范围处理不臆断精确版本 */
const NODE_MAJOR_RANGE_RE = /^v?((?:0|[1-9]\d*)(?:\.(?:x|X|\*))?)$/
const SAFE_RANGE_CHARS_RE = /^[0-9vVxX*^.~<>=| -]+$/
const SAFE_RANGE_TOKEN_RE = /^(?:v|\^|~|>=|<=|>|<|=)?(?:0|[1-9]\d*)(?:(?:\.(?:0|[1-9]\d*|x|X|\*)){0,2})?(?:-[0-9A-Za-z.-]+)?$/
const PACKAGE_MANAGER_RE = /^pnpm@((?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?)(?:\+sha512\.[0-9A-Za-z]+)?$/

const INSTALL_FAILURE_CATEGORY_RE = /^(?:PRE_EXISTING_FAILURE|PRECONDITION_FAILED|VERIFICATION_FAILED|VERIFICATION_INCOMPLETE|LOCKFILE_[A-Z_]+|RESOLVE_ERROR)$/
const INSTALL_FAILURE_MESSAGE_RE = /gyp ERR!|node-gyp|prebuild-install|better-sqlite3|pnpm install|ERR_PNPM|--frozen-lockfile/i

interface ParsedDeclaration {
    kind: RuntimeDeclarationKind
    version: string | null
    range: string | null
    source: RuntimeDeclarationSource | null
    warning?: string
}

const missing = (): ParsedDeclaration => ({ kind: 'missing', version: null, range: null, source: null })
const invalid = (source: RuntimeDeclarationSource, warning: string): ParsedDeclaration => ({
    kind: 'invalid', version: null, range: null, source, warning,
})

/** 校验安全 semver 范围（仅字符白名单 + 简单比较器；绝不执行） */
export const isSafeRuntimeRange = (value: string): boolean => {
    const trimmed = value.trim()
    if (trimmed.length === 0 || trimmed.length > MAX_RELEASE_RANGE_LENGTH || !SAFE_RANGE_CHARS_RE.test(trimmed)) {
        return false
    }
    const tokens = trimmed.replace(/\|\|/g, ' ').trim().split(/\s+/)
    if (tokens.length === 0 || tokens.length > MAX_RANGE_TOKENS) {
        return false
    }
    return tokens.every((token) => token === '*' || token === 'x' || token === 'X' || SAFE_RANGE_TOKEN_RE.test(token))
}

const parseNvmrc = (raw: string | null | undefined): ParsedDeclaration => {
    if (raw === null || raw === undefined) {
        return missing()
    }
    if (raw.length > MAX_NVMRC_LENGTH) {
        return invalid('nvmrc', 'node-nvmrc-too-long')
    }
    const text = raw.replace(/^\uFEFF/, '').trim()
    if (text.length === 0 || text.length > MAX_VERSION_LENGTH || /[\r\n]/.test(text)) {
        return invalid('nvmrc', 'node-nvmrc-invalid')
    }
    const exact = NODE_EXACT_RE.exec(text)
    if (exact?.[1]) {
        return { kind: 'exact', version: exact[1], range: null, source: 'nvmrc' }
    }
    const major = NODE_MAJOR_RANGE_RE.exec(text)
    if (major?.[1]) {
        return { kind: 'range', version: null, range: major[1], source: 'nvmrc' }
    }
    return invalid('nvmrc', 'node-nvmrc-invalid')
}

const parseEnginesNode = (value: unknown): ParsedDeclaration => {
    if (value === undefined || value === null) {
        return missing()
    }
    if (typeof value !== 'string') {
        return invalid('engines.node', 'node-engines-invalid')
    }
    const text = value.replace(/^\uFEFF/, '').trim()
    if (text.length === 0 || text.length > MAX_RELEASE_RANGE_LENGTH || /[\r\n]/.test(text)) {
        return invalid('engines.node', 'node-engines-invalid')
    }
    const exact = NODE_EXACT_RE.exec(text)
    if (exact?.[1] && exact[1].length <= MAX_VERSION_LENGTH) {
        return { kind: 'exact', version: exact[1], range: null, source: 'engines.node' }
    }
    if (isSafeRuntimeRange(text)) {
        return { kind: 'range', version: null, range: text, source: 'engines.node' }
    }
    return invalid('engines.node', 'node-engines-invalid')
}

const parsePackageManager = (value: unknown): ParsedDeclaration => {
    if (value === undefined || value === null) {
        return missing()
    }
    if (typeof value !== 'string' || value.length > MAX_NVMRC_LENGTH) {
        return invalid('packageManager', 'pnpm-package-manager-invalid')
    }
    const text = value.replace(/^\uFEFF/, '').trim()
    const matched = PACKAGE_MANAGER_RE.exec(text)
    if (matched?.[1] && matched[1].length <= MAX_VERSION_LENGTH) {
        return { kind: 'exact', version: matched[1], range: null, source: 'packageManager' }
    }
    return invalid('packageManager', 'pnpm-package-manager-invalid')
}

interface ParsedPackageJson {
    enginesNode?: unknown
    packageManager?: unknown
    invalidJson: boolean
    enginesInvalidShape: boolean
}

const parsePackageJsonFields = (raw: string | null | undefined): ParsedPackageJson => {
    if (raw === null || raw === undefined) {
        return { invalidJson: false, enginesInvalidShape: false }
    }
    if (raw.length > MAX_PACKAGE_JSON_BYTES) {
        return { invalidJson: true, enginesInvalidShape: false }
    }
    let parsed: unknown
    try {
        parsed = JSON.parse(raw.replace(/^\uFEFF/, ''))
    } catch {
        return { invalidJson: true, enginesInvalidShape: false }
    }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        return { invalidJson: true, enginesInvalidShape: false }
    }
    const pkg = parsed as Record<string, unknown>
    const engines = pkg.engines
    if (engines === undefined || engines === null) {
        return { enginesInvalidShape: false, invalidJson: false, packageManager: pkg.packageManager }
    }
    if (typeof engines !== 'object' || Array.isArray(engines)) {
        return { enginesInvalidShape: true, invalidJson: false, packageManager: pkg.packageManager }
    }
    return {
        enginesInvalidShape: false,
        invalidJson: false,
        enginesNode: (engines as Record<string, unknown>).node,
        packageManager: pkg.packageManager,
    }
}

/** 选择 Node 声明：`.nvmrc` > `engines.node`（非法高优先级声明记 warning 后继续尝试下一来源） */
const resolveNodeDeclaration = (
    nvmrc: ParsedDeclaration,
    engines: ParsedDeclaration,
    warnings: string[],
): ParsedDeclaration => {
    if (nvmrc.warning) {
        warnings.push(nvmrc.warning)
    }
    if (nvmrc.kind === 'exact' || nvmrc.kind === 'range') {
        return nvmrc
    }
    if (engines.warning) {
        warnings.push(engines.warning)
    }
    if (engines.kind === 'exact' || engines.kind === 'range') {
        return engines
    }
    if (nvmrc.kind === 'invalid') {
        return { ...nvmrc, source: null }
    }
    if (engines.kind === 'invalid') {
        return { ...engines, source: null }
    }
    return missing()
}

const resolveToolchain = (
    tool: RuntimeTool,
    declaration: ParsedDeclaration,
    runtimeVersion: string | null,
    declarationStatus: RawRuntimeDeclarationSources['status'],
    warnings: string[],
): RuntimeToolchainResolution => {
    const base = {
        tool,
        runtimeVersion,
        declaredVersion: declaration.version,
        declaredRange: declaration.range,
        source: declaration.source,
        declarationKind: declaration.kind,
        deviation: false,
    }
    if (declarationStatus === 'unavailable') {
        return {
            ...base,
            source: null,
            declarationKind: 'unavailable',
            declaredVersion: null,
            declaredRange: null,
            fallback: true,
            fallbackReason: 'declarations-unavailable',
        }
    }
    if (declaration.kind === 'missing') {
        return { ...base, fallback: true, fallbackReason: 'no-declaration' }
    }
    if (declaration.kind === 'invalid') {
        return { ...base, fallback: true, fallbackReason: 'invalid-declaration' }
    }
    if (declaration.kind === 'range') {
        return { ...base, fallback: true, fallbackReason: 'non-exact-declaration' }
    }
    if (!runtimeVersion) {
        warnings.push(`${tool}-platform-runtime-unavailable`)
        return { ...base, fallback: true, fallbackReason: 'runtime-unavailable' }
    }
    if (runtimeVersion === declaration.version) {
        return { ...base, fallback: false, fallbackReason: null }
    }
    warnings.push(`${tool}-declared-version-not-preinstalled`)
    return { ...base, fallback: true, fallbackReason: 'not-preinstalled', deviation: true }
}

/**
 * 解析目标仓声明并对照平台运行时。
 * I/O 由调用方完成（本地 clone 读取 / 只读 GitHub contents 读取）；本函数不触网、不执行命令。
 */
export const resolveRuntimeResolution = (
    sources: RawRuntimeDeclarationSources,
    platform: PlatformRuntimeVersions,
): RuntimeResolution => {
    const warnings = [...(sources.sourceWarnings ?? [])]
    const nodeVersion = normalizeRuntimeVersion(platform.nodeVersion)
    const pnpmVersion = normalizeRuntimeVersion(platform.pnpmVersion)
    if (!nodeVersion) {
        warnings.push('node-platform-runtime-unavailable')
    }
    if (!pnpmVersion) {
        warnings.push('pnpm-platform-runtime-unavailable')
    }

    if (sources.status === 'unavailable') {
        const declaration = missing()
        return {
            schemaVersion: 1,
            declarationStatus: 'unavailable',
            ...(sources.unavailableReason ? { declarationUnavailableReason: sources.unavailableReason } : {}),
            node: resolveToolchain('node', declaration, nodeVersion, 'unavailable', warnings),
            pnpm: resolveToolchain('pnpm', declaration, pnpmVersion, 'unavailable', warnings),
            attribution: null,
            warnings: unique(warnings),
        }
    }

    const parsedPkg = parsePackageJsonFields(sources.packageJson)
    const packageJsonUnusable = parsedPkg.invalidJson || sources.packageJsonRejected === true
    if (parsedPkg.invalidJson) {
        warnings.push('package-json-invalid')
    }
    if (parsedPkg.enginesInvalidShape) {
        warnings.push('node-engines-invalid')
    }
    const nvmrc: ParsedDeclaration = sources.nvmrcRejected
        ? { kind: 'invalid', version: null, range: null, source: 'nvmrc' }
        : parseNvmrc(sources.nvmrc)
    let declaredNode: ParsedDeclaration
    let pnpmDeclaration: ParsedDeclaration
    if (packageJsonUnusable) {
        if (nvmrc.warning) {
            warnings.push(nvmrc.warning)
        }
        if (nvmrc.kind === 'exact' || nvmrc.kind === 'range') {
            declaredNode = nvmrc
        } else {
            const engineInvalid = invalid('engines.node', 'node-engines-invalid')
            if (engineInvalid.warning) {
                warnings.push(engineInvalid.warning)
            }
            declaredNode = { ...engineInvalid, source: null }
        }
        pnpmDeclaration = invalid('packageManager', 'pnpm-package-manager-invalid')
        if (pnpmDeclaration.warning) {
            warnings.push(pnpmDeclaration.warning)
        }
    } else {
        if (parsedPkg.enginesInvalidShape) {
            warnings.push('node-engines-invalid')
        }
        const engines = parseEnginesNode(parsedPkg.enginesNode)
        declaredNode = resolveNodeDeclaration(nvmrc, engines, warnings)
        pnpmDeclaration = parsePackageManager(parsedPkg.packageManager)
        if (pnpmDeclaration.warning) {
            warnings.push(pnpmDeclaration.warning)
        }
    }

    return {
        schemaVersion: 1,
        declarationStatus: 'ok',
        node: resolveToolchain('node', declaredNode, nodeVersion, 'ok', warnings),
        pnpm: resolveToolchain('pnpm', pnpmDeclaration, pnpmVersion, 'ok', warnings),
        attribution: null,
        warnings: unique(warnings),
    }
}

const normalizeRuntimeVersion = (value: string | null | undefined): string | null => {
    if (typeof value !== 'string') {
        return null
    }
    const trimmed = value.trim().replace(/^v(?=\d)/, '')
    return EXACT_SEMVER_RE.test(trimmed) ? trimmed : null
}

const unique = (items: string[]): string[] => [...new Set(items)]

const INSTALL_VERIFY_STAGES: ReadonlySet<string> = new Set(['fix', 'repair', 'verify'])

const failureSignalMatches = (signals: RuntimeFailureSignals): boolean => {
    const error = signals.error
    if (error && typeof error.code === 'string' && INSTALL_FAILURE_CATEGORY_RE.test(error.code)) {
        return true
    }
    const errors = signals.engineErrors ?? []
    return errors.some((item) => {
        if (typeof item.category === 'string' && INSTALL_FAILURE_CATEGORY_RE.test(item.category)) {
            return true
        }
        // 文本兜底只对安装 / 修复 / 验证阶段生效：避免提交钩子、交付错误等无关文本误触发归因
        return typeof item.message === 'string'
            && typeof item.stage === 'string'
            && INSTALL_VERIFY_STAGES.has(item.stage)
            && INSTALL_FAILURE_MESSAGE_RE.test(item.message)
    })
}

/**
 * 仅在安装 / 验证类失败信号出现时输出归因：
 * - 存在精确声明且与平台运行时不同 → `platform-runtime-deviation`（偏差工具列出）
 * - node 与 pnpm 精确声明均与平台运行时一致 → `target-repo-failure`
 * - 声明缺失 / 范围 / 未读取 / 无效 / 平台版本未知 → `unknown`（不臆断）
 */
export const attributeRuntimeFailure = (
    resolution: RuntimeResolution,
    signals: RuntimeFailureSignals,
): RuntimeFailureAttribution | null => {
    if (!failureSignalMatches(signals)) {
        return null
    }
    const tools: RuntimeTool[] = []
    if (resolution.node.deviation) {
        tools.push('node')
    }
    if (resolution.pnpm.deviation) {
        tools.push('pnpm')
    }
    if (tools.length > 0) {
        return { kind: 'platform-runtime-deviation', tools, reason: 'declared-version-differs' }
    }
    const isVerifiedMatch = (tool: RuntimeToolchainResolution): boolean => (
        tool.declarationKind === 'exact'
        && tool.runtimeVersion !== null
        && !tool.fallback
        && tool.fallbackReason === null
        && !tool.deviation
        && tool.declaredVersion === tool.runtimeVersion
    )
    if (isVerifiedMatch(resolution.node) && isVerifiedMatch(resolution.pnpm)) {
        return { kind: 'target-repo-failure', tools: [], reason: 'declarations-match-runtime' }
    }
    return {
        kind: 'unknown',
        tools: [],
        reason: resolution.declarationStatus === 'unavailable'
            ? 'declarations-unavailable'
            : 'declarations-not-verified',
    }
}

/** 运行日志单行（稳定键值对，便于 grep / 回放；不含原始声明文本） */
export const formatRuntimeResolutionLog = (resolution: RuntimeResolution): string => {
    const fmt = (tool: RuntimeToolchainResolution): string => {
        const declared = tool.declaredVersion ?? tool.declaredRange ?? 'none'
        return `${tool.tool} runtime=${tool.runtimeVersion ?? 'unknown'} declared=${declared} `
            + `source=${tool.source ?? 'platform-default'} kind=${tool.declarationKind} `
            + `fallback=${tool.fallback} deviation=${tool.deviation}`
    }
    const warnings = resolution.warnings.length > 0 ? `; warnings=${resolution.warnings.join(',')}` : ''
    return `[runtime] ${fmt(resolution.node)}; ${fmt(resolution.pnpm)}; declarations=${resolution.declarationStatus}${warnings}`
}

export const formatRuntimeAttributionLog = (attribution: RuntimeFailureAttribution): string => (
    `[runtime] failure-attribution=${attribution.kind} tools=${attribution.tools.join(',') || 'none'} reason=${attribution.reason}`
)

const isRecord = (value: unknown): value is Record<string, unknown> => (
    typeof value === 'object' && value !== null && !Array.isArray(value)
)

const RUNTIME_DECLARATION_SOURCES: ReadonlySet<string> = new Set(['nvmrc', 'engines.node', 'packageManager'])
const RUNTIME_FALLBACK_REASONS: ReadonlySet<string> = new Set([
    'no-declaration',
    'invalid-declaration',
    'non-exact-declaration',
    'not-preinstalled',
    'declarations-unavailable',
    'runtime-unavailable',
])
const RUNTIME_ATTRIBUTION_REASONS: ReadonlySet<string> = new Set([
    'declared-version-differs',
    'declarations-match-runtime',
    'declarations-not-verified',
    'declarations-unavailable',
])
const RUNTIME_DECLARATION_KINDS = ['exact', 'range', 'invalid', 'missing', 'unavailable'] as const
const MAX_PARSED_WARNINGS = 64
const MAX_PARSED_TEXT_LENGTH = 256

const isNullableBoundedString = (value: unknown): boolean => (
    value === null || (typeof value === 'string' && value.length <= MAX_PARSED_TEXT_LENGTH)
)

const isValidToolchain = (value: unknown, tool: RuntimeTool): value is RuntimeToolchainResolution => {
    if (!isRecord(value) || value.tool !== tool) {
        return false
    }
    return typeof value.declarationKind === 'string'
        && (RUNTIME_DECLARATION_KINDS as readonly string[]).includes(value.declarationKind)
        && (value.source === null || (typeof value.source === 'string' && RUNTIME_DECLARATION_SOURCES.has(value.source)))
        && typeof value.fallback === 'boolean'
        && typeof value.deviation === 'boolean'
        && isNullableBoundedString(value.runtimeVersion)
        && isNullableBoundedString(value.declaredVersion)
        && isNullableBoundedString(value.declaredRange)
        && (value.fallbackReason === null
            || (typeof value.fallbackReason === 'string' && RUNTIME_FALLBACK_REASONS.has(value.fallbackReason)))
}

const isValidAttribution = (value: unknown): value is RuntimeFailureAttribution => (
    isRecord(value)
    && typeof value.kind === 'string'
    && ['platform-runtime-deviation', 'target-repo-failure', 'unknown'].includes(value.kind)
    && Array.isArray(value.tools)
    && value.tools.every((item) => item === 'node' || item === 'pnpm')
    && typeof value.reason === 'string'
    && RUNTIME_ATTRIBUTION_REASONS.has(value.reason)
)

/** 读取落库的 runtimeJson（fail-closed：形态不符返回 null，旧行 / 无效数据按「未记录」降级） */
export const parseRuntimeResolution = (raw: string | null | undefined): RuntimeResolution | null => {
    if (!raw) {
        return null
    }
    let parsed: unknown
    try {
        parsed = JSON.parse(raw)
    } catch {
        return null
    }
    if (!isRecord(parsed) || parsed.schemaVersion !== 1
        || !isValidToolchain(parsed.node, 'node')
        || !isValidToolchain(parsed.pnpm, 'pnpm')
        || (parsed.declarationStatus !== 'ok' && parsed.declarationStatus !== 'unavailable')
        || !(
            parsed.declarationUnavailableReason === undefined
            || (typeof parsed.declarationUnavailableReason === 'string'
                && parsed.declarationUnavailableReason.length <= MAX_PARSED_TEXT_LENGTH)
        )
        || !(parsed.attribution === null || isValidAttribution(parsed.attribution))
        || !Array.isArray(parsed.warnings)
        || parsed.warnings.length > MAX_PARSED_WARNINGS
        || !parsed.warnings.every((item) => (
            typeof item === 'string' && item.length > 0 && item.length <= MAX_PARSED_TEXT_LENGTH
        ))) {
        return null
    }
    return parsed as unknown as RuntimeResolution
}
