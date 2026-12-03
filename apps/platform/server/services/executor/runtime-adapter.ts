import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import { sanitizeString } from '../../utils/sanitize'

const execFileAsync = promisify(execFile)

/**
 * OCI runtime 抽象层。
 *
 * 设计要点（见 docs/design/governance/executor-sandbox-implementation.md §7.1 与 阶段归档（M10 决策会议结论，见 docs/plan/archive/index.md））：
 * - 接口契约按 OCI runtime 兼容设计：当前实现 `DockerAdapter` 走 Docker Engine；
 *   未来切 Sysbox 仅切换启动参数 `--runtime=sysbox-runc`，业务代码无需改动
 * - daemon 探测：注入 sandbox-executor 时先 `isAvailable()`，探测失败降级回
 *   `ContainerExecutor`（决策会议结论：并存，向后兼容）
 * - 零信任默认：网络 `none`（白名单由后续任务的应用层代理承接，不依赖 docker 网络隔离）、
 *   user 默认 `100:100`（rootless 标配；rootful daemon 上亦生效但无 user namespace 隔离）
 *
 * 安全边界：凭据通过 `-e KEY=VALUE` 注入容器进程 env，不进 cmd 字段（避免 spy/test 日志
 * 泄露）、不进 git URL（避免 exec 错误回显）。注意 `-e` 值会出现在容器 `Config.Env`
 * （`docker inspect` 可见；rootless daemon 下仅 daemon 用户可读），不要把它当作对 inspect 隐藏。
 * 当前仍走 docker CLI args，未来切 docker socket API 可换 stdin/env 注入。
 * mounts 由调用方按需提供；沙箱执行器当前不挂载宿主目录（结果经 stdout 哨兵回传）。
 */

/** 容器执行规格（OCI runtime 子集，足够 pnpm 脚本类场景） */
export interface ContainerSpec {
    /** 镜像名/ID（沙箱复用 apps/platform/Dockerfile runtime 阶段） */
    image: string
    /** 容器内用户（默认 '100:100'——rootless 标配） */
    user?: string
    /** 容器内工作目录（可由 mounts 提供映射；沙箱执行器当前使用容器私有 /tmp） */
    workDir: string
    /** bind mount 列表（可选；沙箱执行器当前不挂载宿主目录） */
    mounts?: { src: string, dst: string, readonly?: boolean }[]
    /** 环境变量（沙箱场景至少一项：GITHUB_TOKEN / GITHUB_REPOSITORY） */
    env?: Record<string, string>
    /** 内存上限 MB（缺省 2048；仓库级覆盖见 阶段归档（M10 决策会议结论，见 docs/plan/archive/index.md） Q5） */
    memoryMb?: number
    /** CPU 上限（缺省 1.0） */
    cpu?: number
    /** OCI runtime 名（缺省读 SANDBOX_RUNTIME env；未设则 'runc'） */
    runtime?: string
    /** 网络模式（沙箱默认 'none'——白名单由后续应用层代理承载） */
    network?: 'host' | 'bridge' | 'none'
    /** 执行超时（ms；默认 30 分钟——与 ContainerExecutor 对齐） */
    timeoutMs?: number
    /** 容器退出后清理（默认 true——沙箱不留存） */
    autoRemove?: boolean
}

/** stdout/stderr 流式捕获选项 */
export interface StdioOpt {
    /** 最大捕获字节数（默认 10 MiB——防恶意脚本输出轰炸；超出截断 + exitCode 标 partial） */
    maxBuffer?: number
    /**
     * 增量输出回调（stdout + stderr 合并）。
     *
     * 用途：adapter 卡死触发外层 `withTimeout` 时，调用方仍能带回已捕获的输出尾部
     * （`ContainerRunResult` 只会在正常返回时给出完整输出）。回调必须同步且不抛错。
     */
    onOutput?: (chunk: string) => void
}

/** RuntimeAdapter 统一返回（结构化，便于 sandbox-executor 组装 ScanExecutorResult） */
export interface ContainerRunResult {
    stdout: string
    stderr: string
    exitCode: number
    /** 输出被截断标记（maxBuffer 触发） */
    truncated?: boolean
}

/** daemon 探测失败原因（结构化，供自检端点与降级提示复用） */
export type RuntimeProbeReason =
    | 'docker_cli_missing'
    | 'daemon_unreachable'
    | 'socket_permission_denied'
    | 'daemon_timeout'
    | 'runtime_error'

/** daemon 探测结果（available=false 时 reason/detail 必填，便于给出可操作提示） */
export interface RuntimeProbe {
    available: boolean
    reason?: RuntimeProbeReason
    detail?: string
    serverVersion?: string
}

/** 抽象接口——任何 OCI 兼容 runtime 实现该契约即可被 sandbox-executor 复用 */
export interface RuntimeAdapter {
    /** adapter 名称（用于日志 / 调试） */
    readonly name: string
    /** 探测 daemon/runtime 可用性（不抛错，返回布尔） */
    isAvailable(): Promise<boolean>
    /** 结构化探测（可选；未实现时调用方回退 isAvailable，reason 记为 unknown） */
    probe?(): Promise<RuntimeProbe>
    /** 仅检查镜像是否已存在于本地（不拉取；可选，自检端点用于「只读」概览） */
    imagePresent?(image: string): Promise<boolean>
    /**
     * 确保镜像可用（可选能力）：本地存在直接返回 true，否则尝试拉取。
     * 未实现的 adapter（测试替身）视为「跳过预检」，由 `run` 的镜像错误兜底。
     */
    ensureImage?(image: string, options?: { timeoutMs?: number }): Promise<boolean>
    /**
     * 启动容器执行命令。
     *
     * 抛错语义：daemon 不可用 / 镜像缺失 / 启动失败 → 抛 Error（caller 决定降级路径）；
     * 命令自身失败 → 返回 ContainerRunResult 且 exitCode !== 0。
     */
    run(spec: ContainerSpec, cmd: string[], stdio?: StdioOpt): Promise<ContainerRunResult>
}

/** 超时后 SIGTERM → SIGKILL 的宽限期（让 docker CLI 把信号代理给容器）。 */
const KILL_GRACE_MS = 5_000

/** 默认配置常量（模块级读取 SANDBOX_RUNTIME env；env 变更需重启进程） */
export const SANDBOX_DEFAULTS = {
    user: '100:100',
    memoryMb: 2048,
    cpu: 1.0,
    runtime: process.env.SANDBOX_RUNTIME ?? 'runc',
    network: 'none' as const,
    timeoutMs: 30 * 60 * 1000,
    autoRemove: true,
    maxBuffer: 10 * 1024 * 1024,
}

/**
 * Docker Engine 适配器（当前实现，OCI runtime 兼容子集）。
 *
 * 适用场景：宿主机装了 Docker daemon（rootless 推荐——见 阶段归档（M10 决策会议结论，见 docs/plan/archive/index.md） Q1）。
 * 部署形态：自托管 docker-compose（决策会议结论 Q3，K8s+Helm 仅 backlog 预留）。
 *
 * 拼装规则：
 * - 凭据/环境变量走 `-e KEY=VALUE`（不进 cmd 字段；纵深防御）
 * - 资源限额走 `--memory` / `--cpus`（docker daemon 统一处理，与 cgroup v1/v2 解耦）
 * - 网络默认 `none`（沙箱场景；白名单由后续应用层代理承载）
 */
export class DockerAdapter implements RuntimeAdapter {
    readonly name = 'docker'

    constructor(private readonly options: { dockerBin?: string } = {}) {}

    /**
     * 探测 daemon 可用性：`docker info` 退出码 + ServerVersion 解析（无 server 段即未运行）。
     * 不抛错——daemon 不可用时降级回 ContainerExecutor（决策会议结论：并存）。
     *
     * 超时 5s：docker daemon 健康检查经验值（daemon 卡死多在 1-3s 内可见）。
     * maxBuffer 1 KiB：`{{.ServerVersion}}` 输出远小于此。
     */
    async isAvailable(): Promise<boolean> {
        return (await this.probe()).available
    }

    /**
     * 结构化探测：`docker info` 成功且 ServerVersion 非空即可用；失败按 errno / stderr 归类，
     * 供自检端点与「降级原因」提示给出可操作信息（不抛错）。
     *
     * 超时 5s：docker daemon 健康检查经验值（daemon 卡死多在 1-3s 内可见）。
     * maxBuffer 1 KiB：`{{.ServerVersion}}` 输出远小于此。
     */
    async probe(): Promise<RuntimeProbe> {
        try {
            const { stdout } = await execFileAsync(this.options.dockerBin ?? 'docker', ['info', '--format', '{{.ServerVersion}}'], {
                timeout: 5000,
                maxBuffer: 1024,
            })
            const version = stdout.trim()
            if (!version) {
                return { available: false, reason: 'runtime_error', detail: 'docker info 返回空 ServerVersion（daemon 未就绪）' }
            }
            // ServerVersion 存在即 daemon 运行中（rootless/rootful 都通过——本探测不区分）
            return { available: true, serverVersion: version }
        } catch (error) {
            const err = error as { code?: string | number, killed?: boolean, stderr?: string, message?: string }
            const text = `${err.stderr ?? ''} ${err.message ?? ''}`.toLowerCase()
            const detail = sanitizeString((err.stderr ?? '').trim()).slice(0, 200) || sanitizeString(err.message ?? '').slice(0, 200)
            if (err.code === 'ENOENT') {
                return { available: false, reason: 'docker_cli_missing', detail: '未找到 docker CLI' }
            }
            if (err.code === 'EACCES' || text.includes('permission denied')) {
                return { available: false, reason: 'socket_permission_denied', detail: detail || '无权限访问 docker socket' }
            }
            if (err.killed || err.code === 'ETIMEDOUT' || text.includes('timed out')) {
                return { available: false, reason: 'daemon_timeout', detail: detail || 'docker info 超时（daemon 无响应）' }
            }
            if (err.code === 'ECONNREFUSED' || text.includes('cannot connect') || text.includes('is the docker daemon running')) {
                return { available: false, reason: 'daemon_unreachable', detail: detail || '无法连接 docker daemon' }
            }
            return { available: false, reason: 'runtime_error', detail: detail || 'docker 探测失败' }
        }
    }

    /** 仅检查本地是否已有该镜像（不拉取；自检端点保持只读）。 */
    async imagePresent(image: string): Promise<boolean> {
        try {
            await execFileAsync(this.options.dockerBin ?? 'docker', ['image', 'inspect', image], { timeout: 10_000, maxBuffer: 64 * 1024 })
            return true
        } catch {
            return false
        }
    }

    /**
     * 确保镜像可用：先本地 inspect（快），缺失再 `docker pull`（限时）。
     * 拉取失败返回 false，由调用方尝试下一个镜像源；不抛错、不输出凭据。
     */
    async ensureImage(image: string, options: { timeoutMs?: number } = {}): Promise<boolean> {
        const dockerBin = this.options.dockerBin ?? 'docker'
        try {
            await execFileAsync(dockerBin, ['image', 'inspect', image], { timeout: 10_000, maxBuffer: 64 * 1024 })
            return true
        } catch {
            // 本地缺失 → 尝试拉取
        }
        try {
            await execFileAsync(dockerBin, ['pull', image], {
                timeout: options.timeoutMs ?? 300_000,
                maxBuffer: 2 * 1024 * 1024,
            })
            return true
        } catch {
            return false
        }
    }

    async run(spec: ContainerSpec, cmd: string[], stdio?: StdioOpt): Promise<ContainerRunResult> {
        const args = this.buildRunArgs(spec, cmd)
        const maxBuffer = stdio?.maxBuffer ?? SANDBOX_DEFAULTS.maxBuffer
        const timeoutMs = spec.timeoutMs ?? SANDBOX_DEFAULTS.timeoutMs
        return await new Promise<ContainerRunResult>((resolve, reject) => {
            const cp = spawn(this.options.dockerBin ?? 'docker', args, { stdio: ['ignore', 'pipe', 'pipe'] })
            const stdoutChunks: string[] = []
            const stderrChunks: string[] = []
            let stdoutBytes = 0
            let stderrBytes = 0
            let truncated = false
            let timedOut = false
            let settled = false

            const emit = (chunk: string) => {
                try {
                    stdio?.onOutput?.(chunk)
                } catch {
                    // 回调问题不影响执行结果
                }
            }
            const capture = (chunks: string[], bytes: number, data: Buffer): number => {
                const text = data.toString('utf-8')
                emit(text)
                const next = bytes + data.byteLength
                if (bytes < maxBuffer) {
                    chunks.push(text)
                } else if (!truncated) {
                    truncated = true
                }
                return next
            }

            cp.stdout?.on('data', (data: Buffer) => {
                stdoutBytes = capture(stdoutChunks, stdoutBytes, data)
            })
            cp.stderr?.on('data', (data: Buffer) => {
                stderrBytes = capture(stderrChunks, stderrBytes, data)
            })

            let forceKillTimer: NodeJS.Timeout | undefined
            const timer = setTimeout(() => {
                timedOut = true
                // SIGTERM 先给 docker CLI 代理信号的机会（容器随之中止）；宽限后 SIGKILL 兜底
                cp.kill('SIGTERM')
                forceKillTimer = setTimeout(() => cp.kill('SIGKILL'), KILL_GRACE_MS)
            }, timeoutMs)
            const clearTimers = () => {
                clearTimeout(timer)
                if (forceKillTimer) {
                    clearTimeout(forceKillTimer)
                }
            }

            cp.on('error', (error) => {
                if (settled) {
                    return
                }
                settled = true
                clearTimers()
                reject(error)
            })
            cp.on('close', (code) => {
                if (settled) {
                    return
                }
                settled = true
                clearTimers()
                resolve({
                    stdout: stdoutChunks.join(''),
                    stderr: `${stderrChunks.join('')}${timedOut ? '\n[docker] execution timeout' : ''}`,
                    // 超时包装为退出码 124（与 timeout(1) 命令一致语义）
                    exitCode: timedOut ? 124 : (code ?? 1),
                    ...(truncated ? { truncated: true } : {}),
                })
            })
        })
    }

    /**
     * 拼装 `docker run` 参数（公开便于单测 snapshot 验证——拼装 bug 在真起容器前难暴露）。
     * 测试入口：通过 `(new DockerAdapter()).buildRunArgs(spec, cmd)` 调用。
     */
    buildRunArgs(spec: ContainerSpec, cmd: string[]): string[] {
        const args: string[] = ['run']
        if (spec.autoRemove ?? SANDBOX_DEFAULTS.autoRemove) {
            args.push('--rm')
        }
        args.push('--runtime', spec.runtime ?? SANDBOX_DEFAULTS.runtime)
        args.push('--user', spec.user ?? SANDBOX_DEFAULTS.user)
        args.push('--network', spec.network ?? SANDBOX_DEFAULTS.network)
        if (spec.memoryMb ?? SANDBOX_DEFAULTS.memoryMb) {
            args.push('--memory', `${spec.memoryMb ?? SANDBOX_DEFAULTS.memoryMb}m`)
        }
        if (spec.cpu ?? SANDBOX_DEFAULTS.cpu) {
            args.push('--cpus', String(spec.cpu ?? SANDBOX_DEFAULTS.cpu))
        }
        // 挂载点（可选；沙箱执行器当前不挂载宿主目录）
        for (const mount of spec.mounts ?? []) {
            if (mount.readonly) {
                args.push('--mount', `type=bind,source=${mount.src},target=${mount.dst},readonly`)
            } else {
                args.push('--volume', `${mount.src}:${mount.dst}`)
            }
        }
        // 环境变量（独立段，便于未来切 docker socket API 时统一迁移）
        for (const [key, value] of Object.entries(spec.env ?? {})) {
            args.push('-e', `${key}=${value}`)
        }
        args.push('-w', spec.workDir)
        args.push(spec.image)
        args.push(...cmd)
        return args
    }
}

/**
 * @internal
 *
 * Spy adapter（仅供 vitest 使用）：记录 run() 调用参数 + 返回预设结果。
 *
 * **生产代码禁止导入**——sandbox-executor / scan-orchestrator 集成时应注入 `DockerAdapter`
 * 或自定义 OCI runtime 实现。本类与 `DockerAdapter` 同模块导出仅为单测便利，未来如需在
 * 跨包测试中复用，建议迁至 `apps/platform/tests/` 或 `packages/test-utils/` 独立维护。
 */
export class SpyRuntimeAdapter implements RuntimeAdapter {
    readonly name = 'spy'
    readonly calls: { spec: ContainerSpec, cmd: string[] }[] = []
    private readonly availability: boolean
    private readonly result: ContainerRunResult | Error

    constructor(options: { available?: boolean, result?: ContainerRunResult | Error } = {}) {
        this.availability = options.available ?? true
        this.result = options.result ?? { stdout: '', stderr: '', exitCode: 0 }
    }

    // eslint-disable-next-line @typescript-eslint/require-await -- interface RuntimeAdapter 契约要求 async;spy 内部同步即可
    async isAvailable(): Promise<boolean> {
        return this.availability
    }

    // eslint-disable-next-line @typescript-eslint/require-await -- 同上:契约要求 async 返回 Promise
    async probe(): Promise<RuntimeProbe> {
        return this.availability
            ? { available: true, serverVersion: 'spy' }
            : { available: false, reason: 'daemon_unreachable', detail: 'spy: daemon unavailable' }
    }

    // eslint-disable-next-line @typescript-eslint/require-await -- 同上
    async imagePresent(_image: string): Promise<boolean> {
        return this.availability
    }

    // eslint-disable-next-line @typescript-eslint/require-await -- 同上:契约要求 async 返回 Promise
    async run(spec: ContainerSpec, cmd: string[]): Promise<ContainerRunResult> {
        this.calls.push({ spec, cmd })
        if (this.result instanceof Error) {
            throw this.result
        }
        return this.result
    }
}

// SpyRuntimeAdapter 仅供测试使用，生产代码禁止导入（见上方 @internal 注释）
// 后续如需强约束，建议在 eslint.config.* 加 `no-restricted-imports` 规则限定 src 目录禁入
