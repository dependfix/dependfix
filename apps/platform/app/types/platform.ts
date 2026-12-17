/**
 * 平台前后端共享类型（app 侧视图类型，与 server/api 返回结构对齐）。
 */

/**
 * PR Check 关注集视图（`Repository.prCheckFocus` 的 JSON 解析结果；null = 未配置）。
 * 语义见 docs/design/governance/pr-build-deploy-signals.md §9。
 */
export interface PRCheckFocusView {
    providers: string[]
    names: string[]
    kinds: ('check' | 'status' | 'deployment')[]
}

/** 仓库视图（server/api/repos 返回结构；日期经 Nuxt 序列化为 ISO 字符串） */
export interface RepoView {
    id: string
    owner: string
    name: string
    platform: string
    defaultBranch: string
    packageManager: string
    credentialId: string | null
    credentialName: string | null
    actionWorkflowFile: string | null
    executorKind: string
    /** 仓库级沙箱镜像（null = 平台 SANDBOX_IMAGE / SANDBOX_IMAGE_REPO + TAG，默认三源候选） */
    sandboxImage: string | null
    note: string | null
    tags: string[]
    /**
     * 仓库级自定义验证命令（空数组 = 走引擎默认验证链；见 docs/standards/platform.md §3.8）。
     * 安全：等价于远程命令执行面，写入门槛 admin / org_admin，变更登记 audit_event。
     */
    verifyCommands: string[]
    /** PR Check 告警关注集（null = 未配置 = 全量只报警不阻断；见设计稿 §9） */
    prCheckFocus: PRCheckFocusView | null
    /** Provider 日志富化：Vercel 项目 id（null = 不启用；见设计稿 §3.12） */
    vercelProjectId: string | null
    /** Provider 日志富化：Cloudflare account id（null = 不启用） */
    cloudflareAccountId: string | null
    /** Provider 日志富化：Cloudflare Worker tag（与 account id 成对配置） */
    cloudflareWorkerTag: string | null
    /** 仓库级执行上限（毫秒；null = 继承全局，见 repo-execution-limits.md） */
    executionTimeoutMs: number | null
    /** 仓库级验证命令超时（毫秒；null = 继承全局） */
    verifyCommandTimeoutMs: number | null
    /** 仓库级安装超时（毫秒；null = 继承全局） */
    installTimeoutMs: number | null
    /** 仓库级 clone 超时（毫秒；null = 继承全局） */
    cloneTimeoutMs: number | null
    /** 仓库级跨大版本升级授权（默认关闭；开启后仍走完整验证与失败回滚） */
    allowMajorUpgrade: boolean
    /** 基线红交付载体（默认 skip；issue / draft 复用引擎指纹与草稿 PR 能力） */
    baselineRedCarrier?: 'skip' | 'issue' | 'draft'
    /** AI 研判开关（todo.md §M26.1 + M25.2a 实体扩展；与 POST /api/repos/[id]/ai-config 联动） */
    aiEnabled: boolean
    /** AI 研判触发范围（failure / major / both） */
    aiTrigger: 'failure' | 'major' | 'both'
    lastScanAt: string | null
    /** 当前会话是否可写此仓库（admin / org_admin 恒 true；repo_admin 按关联；viewer / 未分配 false） */
    canWrite: boolean
    createdAt: string
    updatedAt: string
}

/** provider 原生构建日志富化结果（服务端已解析；null = 未采集 / 未启用） */
export interface PRCheckProviderLogsView {
    available: boolean
    provider: string
    tail?: string
    truncated?: boolean
    reason?: string
    status?: number
    fetchedAt: string
}

/** 凭据视图（server/api/credentials 返回结构，token 永不返回）
 *
 * GitHub App 路径（type='github-app'）下额外包含 appId / installationId / botLogin 公开信息。
 */
export interface CredentialView {
    id: string
    name: string
    type: 'classic-pat' | 'fine-grained-pat' | 'github-app' | 'vercel-token' | 'cloudflare-token'
    note: string | null
    lastUsedAt: string | null
    createdAt: string
    updatedAt: string
    hasToken: boolean
    /** GitHub App 路径：公开信息（明文） */
    appId?: string
    /** GitHub App 路径：公开信息 */
    installationId?: string
    /** GitHub App 路径：bot 用户名（可选） */
    botLogin?: string | null
}

/** 全局角色（与 server guard.ts Role 对齐；前端只读消费） */
export type Role = 'admin' | 'org_admin' | 'repo_admin' | 'viewer'

/** 用户管理视图（server/api/users 返回结构）
 * _roleRank 是前端排序键派生字段（由 withRoleRank 注入），不入库，
 * 仅供迁移前的 `<Column sortable field="_roleRank">` 业务语义排序使用。 */
export interface UserView {
    id: string
    email: string
    name: string | null
    image: string | null
    role: Role | null
    banned: boolean
    banReason: string | null
    emailVerified: boolean
    createdAt: string
    updatedAt: string
    _roleRank?: number
}

/** 仓库选择策略（与 server ScheduleSelectorKind 对齐） */
export type ScheduleSelectorKind = 'all' | 'organization' | 'tag' | 'explicit'

/** 计划业务类型（与 server ScheduleKind 对齐：scan=定时批量扫描 / pr-check=PR Check 状态监测） */
export type ScheduleKind = 'scan' | 'pr-check'

/**
 * 手动触发返回（与 server `ScheduleTriggerResult` 判别联合对齐）。
 * 服务端新增 `kind` 时须同步此处——前端 `trigger()` 按此联合分支消费。
 */
export type ScheduleTriggerResult = { kind: 'scan', batchRunId: string, repositoryCount: number }
    | { kind: 'pr-check', processed: number, errors: number, skipped?: boolean }

/** 定时计划视图（server/api/schedules 返回结构） */
export interface ScheduleView {
    id: string
    name: string
    kind: ScheduleKind
    cron: string
    timezone: string | null
    selectorKind: ScheduleSelectorKind
    selectorJson: string | null
    mode: string
    severityThreshold: string
    enabled: boolean
    lastTriggeredAt: string | null
    lastBatchRunId: string | null
    createdAt: string
    updatedAt: string
}

/** 批量运行状态（与 server BatchRunStatus 对齐） */
export type BatchRunStatus = 'running' | 'completed' | 'failed'

/** 跨仓库聚合统计（BatchRun.summaryJson 形状） */
export interface BatchRunSummary {
    alertsTotal: number
    severityCounts: Record<string, number>
    fixedCount: number
}

/** 批量运行视图（server/api/batch-runs 返回结构；列表为存储值，详情为实时聚合值）。
 * updatedAt 用于前端增量 reconcile：仅当服务端 updatedAt 与本地不同时替换行引用，
 * 避免迁移前的 DataTable 整表 reconcile 引发屏闪。
 * _statusRank 是前端排序键派生字段（由 withStatusRank 注入），不入库，
 * 仅供迁移前的 `<Column sortable field="_statusRank">` 业务语义排序使用。 */
export interface BatchRunView {
    id: string
    source: 'scheduled' | 'manual'
    scheduleId: string | null
    mode: string
    severityThreshold: string
    repositoryCount: number
    finishedCount: number
    completedCount: number
    failedCount: number
    pendingCount: number
    summary: BatchRunSummary | null
    status: BatchRunStatus
    finishedAt: string | null
    createdAt: string
    updatedAt: string
    /** 续跑来源批次 id（「继续执行未完成项」派生批次；原始批次为 null） */
    resumedFromBatchRunId?: string | null
    /** 可续跑子项数（failed + transient 或 dispatched，按仓库去重且限当前组织）；0 时入口禁用 */
    resumableCount?: number
    _statusRank?: number
}

/** 批量运行下属 ScanRun（详情 runs 数组元素，与 /api/runs 视图同构） */
export interface BatchRunRun {
    id: string
    repositoryId: string
    owner: string | null
    name: string | null
    mode: string
    severityThreshold: string
    executorKind: string
    status: string
    startedAt: string | null
    finishedAt: string | null
    runUrl: string | null
    summary: Record<string, unknown> | null
    error: { code: string, message: string } | null
}

/** `/api/runs` 列表视图（scans 页运行列表；含平台交付 PR 字段） */
export interface RunView {
    id: string
    repositoryId: string
    owner: string | null
    name: string | null
    mode: string
    severityThreshold: string
    executorKind: string
    status: string
    startedAt: string | null
    finishedAt: string | null
    runUrl: string | null
    prNumber: number | null
    summary: Record<string, unknown> | null
    /** 运行结果可信度：环境性失败计数（旧数据 / B 模式为 null） */
    environmentalFailureCount: number | null
    error: { code: string, message: string } | null
    failureCode: string | null
    failureStage: string | null
    failureKind: string | null
}

/** API key 列表视图（只含前缀与元数据，不含明文 / 哈希） */
export interface ApiKeyView {
    id: string
    name: string | null
    prefix: string | null
    start: string | null
    enabled: boolean
    scopes: string[]
    createdAt: string
    expiresAt: string | null
    /** 7 天内到期（服务端判定，列表展示提示） */
    expiresSoon?: boolean
    /** 轮换宽限期截止时间（仅被轮换的旧 key） */
    graceEndsAt?: string
    /** 宽限期是否已结束（旧 key 在守卫侧与列表均按失效处理） */
    graceExpired?: boolean
    /** 本 key 由哪个 key 轮换而来（仅新 key） */
    rotatedFrom?: string
    lastRequest: string | null
}
