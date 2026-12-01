# 平台执行模型隔离设计（设计先行稿）

> 状态：✅ 已落地（2026-10-09 M38 闭环归档；选型 2026-10-08：方案 ①′ 独立 worker 进程 + 方案 ③ 已落地；见 §3.1 实现路径调整）
>   **追加（2026-10-17）**：§8 执行超时与运行级取消——把「超时」从「放弃等待」升级为「请求取消 + 有界宽限期」，并登记资源口径
> 提出：2026-10-06（生产运行日志根因分析）
> 范围：`apps/platform`（队列执行拓扑 / 执行器路由）；不触碰引擎修复与验证业务语义
> 关联：[executor-sandbox.md §7.2 / §7.4 / §7.8](./executor-sandbox-implementation.md)、[platform.md §3.3 / §10](../../standards/platform.md)、`apps/platform/server/services/queue/scan-worker.ts`、`apps/platform/server/services/executor/container-executor.ts`、`docs/plan/roadmap.md` §M38

## 1. 背景与问题

### 1.1 现象（生产日志）

平台在生产运行中出现 BullMQ 锁续期失败：

- `could not renew lock`
- `Missing lock (code -2)`

后果链：job 的锁过期 → BullMQ 判定 job 为 *stalled* → job 被移回 waiting 重新派发（或达到 `maxStalledCount` 后判 failed）。由于平台扫描 job 的 processor 内含不可重入的执行副作用（clone / 安装 / 修复 / push），stalled 重排存在**重复执行**风险。同一时段可观测到 `stale-cleanup` 的 5 分钟节拍漂移 2~3 倍，指向同一根因（主进程 event loop 被占满）。

### 1.2 现状拓扑（As-Is）

```text
HTTP 触发 / 定时计划触发
      │
      ▼
scan-queue.add(jobId = scan-<repositoryId>)   [scan-queue.ts]
      │  (Redis)
      ▼
平台主进程 in-process Worker                    [queue.service.ts:85-89 → scan-worker.ts:56-62]
  defaultProcessor(data, jobName)
      │
      ▼
  runScanForRepository()                        [scan-orchestrator.service.ts]
      │
      ▼
  ContainerExecutor.execute()                   [container-executor.ts:222]
      │
      ▼
  await withTimeout(app.run(), this.timeoutMs)  [container-executor.ts:284；默认 30 分钟]
      │
      ▼
  引擎同步执行（execSync / execFileSync ×18）    [见 §1.3 清单]
```

关键事实：in-process Worker 与 Nitro 应用**共享同一 event loop**；BullMQ 的锁续期由该 event loop 上的定时器驱动。

### 1.3 根因链（逐环可复现证据）

| # | 环节 | 证据锚点 |
|:--|:--|:--|
| 1 | Worker 在主进程 event loop 运行 processor，未启用 sandbox，未显式配置 `lockDuration` | `apps/platform/server/services/queue/scan-worker.ts:56-62`（示意：`new Worker(SCAN_QUEUE_NAME, async (job) => ..., { connection, concurrency })`；实际带泛型实参 `Worker<ScanWorkerJobData>`） |
| 2 | processor 同步链路直达引擎执行 | `scan-worker.ts:32-49` → `scan-orchestrator.service.ts` `runScanForRepository` |
| 3 | 引擎执行在进程内 `await`，最长窗口 30 分钟 | `container-executor.ts:284`（`await withTimeout(app.run(), this.timeoutMs)`） |
| 4 | 引擎内部含 18 处**同步**子进程调用，阻塞 event loop | `rg -n "execSync\(\|execFileSync\(" packages/engine/src --glob '!*.test.ts'` = 18 处：`fixers/dependency/overrides-io.ts:22`、`fixers/pnpm/index.ts:81/144/337`、`github/pr-creator.ts:189/193/224/225/245/739/755/758/767`、`app/helpers.ts:636/637`、`runners/verification-gate.ts:34`、`config/index.ts:758`、`fixers/dependency/index.ts:783` |
| 5 | BullMQ 锁续期由主进程定时器驱动（默认 `lockRenewTime=15s` / `lockDuration=30s`） | `bullmq@^6.3.11` 默认值；event loop 被步骤 4 占满时续期定时器延后执行 |
| 6 | 续期请求晚于锁 TTL → Redis 拒绝续期 → job 被判 stalled 重排 | 现象 `could not renew lock` / `Missing lock (code -2)` |
| 7 | 同一 event loop 阻塞旁证：周期任务节拍漂移 | `apps/platform/server/plugins/stale-cleanup.ts:124`（示意：`setInterval(() => { void runStaleCleanupOnce() }, intervalMs)`，默认 5 分钟，实测漂移 2~3 倍） |

> **可复现口径**：步骤 1/3/7 为静态代码锚点（行号以本稿提交时的 `HEAD` 为准）；步骤 4 用上方 `rg` 命令复算；步骤 5 见 BullMQ 官方 [Stalled Jobs](https://docs.bullmq.io/guide/workers/stalled-jobs) 与 [Sandboxed processors](https://docs.bullmq.io/guide/workers/sandboxed-processors) 文档。

### 1.4 影响面

- **正确性**：stalled 重排可能重复执行扫描 / 修复链路（副作用链：clone → install → fix → commit → push → PR）。
- **可观测性**：运行状态出现非预期翻转（running → stalled 重排 → 二次执行）。
- **旁路**：同进程其他周期任务（`stale-cleanup` / 批次对账 / 备份）节拍漂移，放大孤儿判定与对账延迟。
- **覆盖范围**：`scan` 与 `scheduled-scan` 两类 job 同链路受影响。

## 2. 方案设计

### 2.1 方案 ①：BullMQ sandboxed processor

**机制**：Worker 的 processor 参数由内联函数改为**独立 processor 文件路径**，BullMQ 通过 Node 子进程（默认 `spawn`，可选 `useWorkerThreads`）加载并执行 processor；job 的 bookkeeping（含锁续期）保留在主进程 event loop。主进程不再承载业务同步调用，锁续期定时器按时执行。

**官方依据**：BullMQ 文档 [Sandboxed processors](https://docs.bullmq.io/guide/workers/sandboxed-processors) 明确将此列为 CPU 密集 job 的推荐形态——"When your workers perform CPU-heavy operations, they will inevitably keep the NodeJS event loop busy, which prevents BullMQ from doing job bookkeeping such as extending job locks, ultimately leading to 'stalled' jobs. Since sandboxed workers run the processor in a different process than the bookkeeping code, they will not result in stalled jobs as easily as standard workers."

**落地要点**：

1. 新增 processor 入口文件（形如 `module.exports = async (job) => {...}`），承载现有 `defaultProcessor` 的 `job.name` 分发逻辑（`scan` / `scheduled-scan`）。
2. processor 子进程需要独立初始化应用上下文：TypeORM 数据源（SQLite/PostgreSQL）、Redis 连接、`@dependfix/engine` 导入。BullMQ 为每个 Worker 实例复用同一个子进程池，故初始化成本为**每 Worker 一次**而非每 job 一次。
3. Nitro `.output` 自包含产物下 `processorFile` 的定位：需 build 期确保该文件进入产物，并在 runtime 用绝对路径传入（`pathToFileURL` 兼容形态见官方文档 URL Support 一节）。
4. 日志与错误跨进程回传（子进程 stdout/stderr 收敛到平台日志；job 返回值需可序列化——`ScanJobData` 为纯 JSON，满足）。
5. worker 超时语义需与 `ContainerExecutor` 内层 30 分钟超时统一，避免双超时。

**风险**：

- Nitro 打包路径解析是本方案最大不确定点，需在 D 阶段前置实证（见 §5 验证计划）。
- 子进程需重新建立 DB / Redis 连接（连接数 +2 至 +3；单容器部署可接受）。
- BullMQ 的 sandboxed TTL 机制存在已知边界（官方 [Timeout for Sandboxed processors](https://docs.bullmq.io/patterns/timeout-for-sandboxed-processors) 明确指出：若 processor 因无限循环**完全**占满 event loop，TTL 定时器同样不会触发）——但本场景 processor 在子进程内，其 event loop 阻塞不影响主进程 bookkeeping，故不构成锁续期失败路径。

**隔离强度**：中（隔离 BullMQ processor 执行层；覆盖 `scan` + `scheduled-scan`）。

### 2.2 方案 ②：独立子进程执行引擎（复用 ScanExecutor 抽象）

**机制**：新增一个进程隔离执行器（暂称 `ProcessExecutor`，与 `ContainerExecutor` 并列实现 `ScanExecutor` 契约），把 `app.run()` 放到 `spawn` 的独立 node 子进程中执行，通过 IPC（stdio NDJSON / `process.send`）回传 `ScanExecutorResult`。主进程 worker processor 仍为 `await executor.execute()`——等待的是子进程完成（异步），主进程 event loop 不被阻塞。

**落地要点**：

1. 需要**自包含 subprocess 入口**（可执行 bundle），能在 runtime 镜像中直接运行引擎。当前 runtime 镜像自 2026-10-02 起仅含 Nuxt `.output`、不再随附 workspace `node_modules`；[executor-sandbox.md §7.2](./executor-sandbox-implementation.md) 已登记"独立沙箱真实执行落地时须提供自包含入口（自包含 CLI bundle），不得依赖 workspace `node_modules`"这一缺口——`SandboxExecutor.buildCmd` 目前即为占位实现。
2. 序列化协议：`ScanExecutorContext` → 子进程（凭据经 env / stdin，不进 argv）；`ScanExecutorResult`（含 `result` / `logsJson`）→ 主进程。
3. 执行器路由接入 `scan-orchestrator.service.ts` 的 `resolveExecutorKind` 分支。
4. 幂等兜底：子进程异常退出时主进程需将 run 归入 `execution_failed`（复用既有错误分类）。

**风险**：

- 自包含入口是本方案的最大落地障碍（与 M10 独立沙箱共享同一缺口），实现成本与不确定性高于方案 ①。
- 每 job 一次 spawn 的冷启动成本（引擎 bundle 加载）。
- 与方案 ① 相比隔离更彻底（引擎崩溃不影响平台主进程），但本阶段收益增量有限。

**隔离强度**：强（引擎完全独立进程）。

**演进价值**：与 `SandboxExecutor` 演进方向及未来"独立 worker 进程 / 多容器"拓扑对齐。

### 2.3 方案 ③：缓解（提高 lockDuration + 注册 stalled/error 监听）

**机制**：显式提高 Worker `lockDuration`（例如对齐最长执行窗口 30 分钟）+ 调整 `lockRenewTime`；注册 `worker.on('stalled')` / `worker.on('error')` 监听并输出结构化告警，暴露问题而非静默。

**落地要点**：仅改 `scan-worker.ts` 的 Worker 选项与事件监听；配套单测。

**局限（治标）**：

- event loop 阻塞本身未解决——`stale-cleanup` 节拍漂移、其他定时器延迟仍然存在。
- `lockDuration` 提至 30 分钟后，真崩溃 / 容器重启时 job 的 stalled 检测窗口同倍拉长，恢复变慢。
- 若单次 event loop 阻塞超过 `lockDuration`，续期失败仍会发生；BullMQ 官方不推荐把 `lockDuration` 提到远超单 job 时长。
- 与 M38 目标（消除锁续期失败根因）不符，仅作止血与观测补强。

**隔离强度**：无（仅参数与观测）。

### 2.4 对比矩阵

| 维度 | ① sandboxed processor | ② 独立子进程引擎 | ③ 缓解 |
|:--|:--|:--|:--|
| 治本（锁续期根因） | ✅ | ✅ | ❌ 治标 |
| 隔离强度 | 中 | 强 | 无 |
| 改动面（估算） | 4-6 文件 | 8-12 文件 | 1-2 文件 |
| 与既有抽象契合 | 中（新增 processor 入口文件） | 高（复用 `ScanExecutor` 契约） | 高（Worker 选项） |
| Nitro `.output` 兼容风险 | 中（processorFile 路径需实证） | 高（自包含入口缺口） | 无 |
| 覆盖范围 | `scan` + `scheduled-scan` | container 执行路径 | 全部（仅参数） |
| 冷启动成本 | 每 Worker 一个子进程（复用） | 每 job 一次 spawn | 无 |
| 多容器 / 独立 worker 拓扑兼容 | ✅ | ✅（更强） | ✅ |
| 上线速度 | 中 | 慢 | 快 |
| 风险 | 中 | 中高 | 低 |

## 3. 推荐路径

**建议以方案 ① 为主线，方案 ③ 作为阶段内即时止血与观测补强，方案 ② 作为长期演进候选登记 backlog。**

理由：

1. 方案 ① 是 BullMQ 官方对"CPU 密集 job 导致 stalled"的推荐解，直接消除"主进程 event loop 被业务同步调用占满"这一根因；改动面可控（processor 入口 + Worker 构造 + 打包路径），且覆盖 `scan` / `scheduled-scan` 两类 job。
2. 方案 ③ 改动最小，可在 ① 落地前先止血，并补齐当前完全缺失的 `stalled` / `error` 观测（**无论 D1 选哪个方案，该项观测都应落地**——它把"静默锁过期"变成"可告警事件"）。
3. 方案 ② 的隔离强度与演进价值最高，但其依赖的自包含 subprocess 入口与 M10 独立沙箱共享同一未闭环缺口（runtime 镜像不含 workspace `node_modules`），作为本阶段主线的落地风险过高。建议在 ① 落地并验证后，将其作为独立候选重新评估（届时可与独立 worker 进程拓扑一并切片）。

> **决策留白**：若用户更看重"引擎崩溃不影响平台主进程"的强隔离，或希望一步到位对齐未来多容器拓扑，可改选方案 ② 为主线、方案 ① 降级为过渡；两者在"消除锁续期失败"上等效，差异在隔离层级与实现成本。

### 3.1 实现路径调整（2026-10-08 前置实证后）

**背景**：2026-10-08 用户裁定方案 ① 为主线后，D 阶段前置实证（§5.1「打包路径实证」）在本仓库的 Nitro 构建体系下**未能通过**——方案 ① 无法原样落地。据实证结论，经用户再次裁定改用**方案 ①′（独立 worker 进程）**。

**实证结论（4 条硬事实，均可复现）**：

1. **Nitro 产物是单 server bundle**：平台业务代码（含 `createScanWorker` / `runScanForRepository`）全部内联进 `chunks/nitro/nitro.mjs`，无稳定可指向的 processor 模块。
   - 复现：`rg -l "createScanWorker" apps/platform/.output/server/`
2. **导入平台产物会顶层启动 HTTP server**，故产物不能作为纯模块加载（无法当作 BullMQ processor 入口）。
   - 复现：`apps/platform/.output/server/chunks/nitro/nitro.mjs` 顶层 `server.listen(...)`；`.output/server/index.mjs` 仅 `export { aF as default } from './chunks/nitro/nitro.mjs'`
3. **BullMQ sandboxed processor 要求 processor 文件 `export default fn`**，而 Nitro 不提供"额外入口"机制。
   - 复现：`bullmq/dist/esm/classes/child-processor.js`（`const { default: processorFn } = await import(processorFile)`）
4. **`packages/cli/dist` 不自包含**：`bin.mjs` external 了 `@dependfix/core`，当前产物不能直接放进 runtime 镜像（runtime 镜像只含 `.output`）当子进程入口。

**因此方案 ① 原样落地需**「额外构建链」（复刻 Nitro alias / `#imports` shim / runtimeConfig 解析）或「processor 薄壳 + 平台 exec 模式」（每个 job 起一个完整平台进程，会 listen + 跑全套 plugins），成本远超本稿 §2.4 预估。

**调整后路径（方案 ①′：独立 worker 进程）**：

- **拓扑**：同一镜像启动**两个进程**——HTTP 进程（`NUXT_IN_PROCESS_WORKER=false`，不消费队列）与队列 worker 进程（`NUXT_IN_PROCESS_WORKER=true`）。扫描在 worker 进程执行，**HTTP 进程的 event loop 完全不承载引擎同步调用**，锁续期不再被阻塞。
- **开关**：entrypoint 新增 `DEPENDFIX_QUEUE_WORKER=1`（默认 0，向后兼容）；启用时主进程强制 `NUXT_QUEUE_ENABLED=true` + `NUXT_IN_PROCESS_WORKER=false`，worker 进程 `NUXT_QUEUE_ENABLED=true` + `NUXT_IN_PROCESS_WORKER=true`。
- **worker 进程 HTTP 监听收敛**：经 `NITRO_UNIX_SOCKET` 收敛到容器内 socket（不占端口、不对外暴露），避免与主进程端口冲突。
- **降级语义不变**：Redis 不可用时两进程各自按既有矩阵降级 `sync`（可用性优先）；`auto` 模式与开发环境不受影响（不设开关即保持现状）。
- **与方案 ① 的差异**：隔离层级从"BullMQ processor 子进程"变为"独立 Node 进程"。根因（主进程 event loop 被引擎同步调用占满 → 锁续期失败）**同样消除**，且**无需新增任何构建产物**（CI / Docker 构建链不变，仅 entrypoint 启两进程），并与 `queue-mode.ts` 既有 `inProcessWorker` 开关天然契合。

**残余边界（登记，不阻断）**：

- 两进程共享 SQLite（多进程写）——依赖既有 WAL + `busy_timeout`（M23.1 落地）；需运行期验证。
- worker 进程会重复启动周期插件（`stale-cleanup` / 启动期备份），均为幂等操作，代价为重复查询。**实施结果（2026-10-16）**：周期清理与部署产物版本戳已按进程角色收敛为 HTTP 主进程单点执行——入口向两进程分别注入 `DEPENDFIX_ROLE`（worker / server），worker 侧据此跳过 HTTP-only 插件；worker 侧仅保留两进程共用的启动期数据源引导；启动期备份的双份副作用（保留窗口减半）登记为已知边界。口径见 [本文档 §9](#_9-队列执行进程隔离-运行时形态)。
- worker 进程崩溃后由 entrypoint 看护循环自动重启（M40.4 落地，指数退避 + 连续重启上限，口径见 [本文档 §9](#_9-队列执行进程隔离-运行时形态)）；连续重启超上限后由 `stale-cleanup` 兜底。

## 4. 决策点（待用户裁定）

| 编号 | 决策点 | 备选 | 建议 |
|:--|:--|:--|:--|
| D1 | 本阶段主线方案 | ① / ② / ③ / 组合 | ①（③ 同行止血） |
| D2 | ③ 是否作为阶段内先行止血条目 | 是 / 否 | 是（独立小条目，先落地观测） |
| D3 | ① 的 runtime 形态 | `spawn` / `useWorkerThreads` | `spawn`（默认；`useWorkerThreads` 作可配项） |
| D4 | processor 子进程应用上下文初始化时机 | 每 Worker 一次 / 每 job | 每 Worker 一次（BullMQ 复用子进程） |
| D5 | 方案 ② 的登记去向 | backlog 候选 / 本阶段实施 | backlog 候选（本阶段不实施） |

## 5. 验证计划（D 阶段前置，供方案 ① 用）

1. **打包路径实证**：构建 `apps/platform/.output` 后确认 processor 入口文件存在且可被 runtime 绝对路径定位；若 Nitro 未自动纳入，确认显式 copy / build 配置方案。
2. **锁续期复现与消除对照**：本地 Redis + 构造长时同步阻塞（模拟 `pnpm install` 级阻塞）→ 旧形态复现 `Missing lock`；新形态（sandboxed processor）同期无续期失败。作为方案 ① 的核心验收证据。
3. **端到端回归**：`scan` + `scheduled-scan` 两条链路在 sandboxed processor 下结果与落库字段与现状一致（复用既有 e2e / 单测）。
4. **观测补强验收**：`stalled` / `error` 事件在触发时产生结构化日志与告警。

## 6. 不做什么

- 不改引擎修复 / 验证业务语义。
- 不改 `/api/runs` 等接口契约。
- 不做执行器整体重构。
- 不把引擎全部同步调用改异步（大范围改造，改由进程隔离兜底）。
- 不在本阶段内改动 M37 交付面。
- 不引入本设计未选定的新执行后端。

## 7. 关联文档

- [executor-sandbox.md](./executor-sandbox.md)：§3 接口契约；[沙箱执行器设计与推送机制分片](./executor-sandbox-implementation.md)：§7.2 镜像策略（自包含入口缺口）/ §7.4 执行器并存路由 / §7.8 降级状态机契约
- [platform.md](../../standards/platform.md)：§3.3 迁移与数据库口径 / §10 运行时与部署
- 代码锚点：`apps/platform/server/services/queue/queue.service.ts`、`scan-worker.ts`、`scan-queue.ts`、`apps/platform/server/services/executor/container-executor.ts`、`apps/platform/server/plugins/stale-cleanup.ts`
- 规划：`docs/plan/roadmap.md` §M38（2026-10-09 已闭环归档，见 [M38](../../plan/archive/todo-archive-phases-m38.md#m38-平台执行模型隔离-m38-1-m38-6-全部已闭环-2026-10-09-归档)）+ [platform.md §10.5 / §10.6](../../standards/platform.md)

## 8. 执行超时与运行级取消（2026-10-17）

### 8.1 症状与证据链

- **症状**：定时批次中大量「有可修告警 / 已修复 0」的仓库在运行列表显示为**已完成**；部分仓库整轮耗时 40 分钟以上。
- **证据（2026-10-16 生产批次，39 仓 / 4 小时 41 分）**：
  - 内核日志 `journalctl -k` 在该窗口内 **41 次** `Out of memory: Killed process … (MainThread)`（UID 1000、`anon-rss` 0.70–1.06 GB），时间戳与引擎日志行**同秒对齐**（例：`10:11:57` ↔ 逐包安装日志、`11:30:29` ↔ 修复前基线 `pnpm lint`、`14:41:26` ↔ 基线安装）。
  - `MainThread` 为 Node 主线程名（本机实测 `/proc/self/comm`），即引擎 spawn 的安装 / 构建 / 测试进程。
  - 63 次「版本化 override 探针」中 **47 次既无成功也无失败留痕**，全部落在环境性安装失败的仓库上（留痕缺口已由 [演进分片 §12.8](../modules/dependency-fixer-evolution.md#_12-8-升级失败取证留痕与安装失败证据-2026-10-16) 同源的 `recordUpgradeFailure` 补齐）。
- **根因链（三环）**：
  1. 引擎内长命令走**同步**子进程 API → 阻塞平台事件循环 → 执行超时定时器与队列锁续期一起停摆（实测超时定时器比设定值晚约 **9.5 分钟**才触发）；
  2. 执行超时只 `Promise.race`（放弃等待、不中断底层工作）→ 平台清理工作目录后引擎仍在写盘，**僵尸安装进程**继续占用内存；
  3. 单仓安装次数被**逐包应用**放大（= 可修包数 K，大仓实测 7–8 次），与 ① ② 叠加 → 僵尸进程与后续仓库争抢 4 GB 内存 → 级联 OOM。

### 8.2 契约（五条，生效面 = 引擎 + 平台）

1. **超时先请求取消**：超时到达时先调用引擎 `abort()`（终止已登记子进程树 + 置位取消标记 + 写 `ABORTED` 审计条目），再抛专属超时错误；取消回调自身抛错不得掩盖超时判定。
2. **取消后不再启动新工作**：仓库边界、验证链每条命令、以及每个安装类命令（受管的取消前置守卫，返回 `started: false`）三重短路；被跳过的仓库显式计数并汇总，不静默。
3. **中止结论独立上报**：安装 / 锁文件修复在取消下的收尾类别为 `ABORTED`（计入非零退出码），**不得**伪装成 `ENVIRONMENT_ERROR`——后者的语义是"不归因目标仓库"，混用会掩盖中止事实。
4. **取消后不交付**：跳过本地提交与 PR 创建（工作区处于"部分修复 + 未完整验证"状态）。
5. **有界宽限期**：平台在清理工作目录前等待引擎落定（缺省 10 秒，可经容器执行器构造参数收窄），并留一条区分"已落定 / 未落定"的日志。
6. **命令落定有界**：安装 / 验证命令不再只等 `close`。直接子进程 `exit` 后等待 stdio 关闭的宽限期为 `STREAM_CLOSE_GRACE_MS`（2 秒）；孙进程仍持有 stdout/stderr 时主动 destroy 管道并用已捕获输出落定。超时路径在终止进程树后同样启动该兜底——否则 `close` 可能被逃逸孙进程无限延后（实测 5 分钟安装超时拖到 12 分钟）。

### 8.3 单次修复的安装预算（合批后）

1 次修复前基线链 + **至多 1 次合批安装**（可修包 ≥ 2 时把 K 次压到 1 次；失败回退逐包最坏 K+1 次）+ 1 次修复后验证链 + 锁文件修复链**最坏 7 次安装类调用**（1 次 frozen 诊断 + ≤3 次策略命令 + ≤3 次策略后 frozen 校验）。合批语义见 [dependency-fixer-records.md §12.10](../modules/dependency-fixer-records.md#_12-10-安装类命令的超时口径与版本化-overrides-合批-2026-10-17)。

**快速失败收敛（2026-10-18）**：上述最坏次数只在"环境可装、单个 override 有问题"时才有归因价值。以下三条短路把环境性失败的预算压到常数级：① pristine 安装基线失败 → 跳过依赖安装链（版本化 overrides / 跨线 / 成员 / 分组），lockfile repair 与修复后验证照常启动（repair 未改文件且无成功升级时，终验按 0 写入跳过，见 [dependency-fixer-records.md §12.9](../modules/dependency-fixer-records.md#_12-9-验证链与既有失败基线-默认链-既有失败归因-零告警按需采样)）；② 合批安装以信号 / 超时失败 → 跳过逐包重试（记 `ENVIRONMENT_ERROR`，不归因）；③ 逐包安装以信号 / 超时失败 → 记录该包后立即停止本仓库剩余安装尝试。普通 exit 1 仍保留逐包回退，用于隔离单个坏 override。

### 8.4 资源口径与部署建议（2026-10-17 用户裁定：仅观测，不改默认注入；2026-10-21 补启动 / 运行期信号）

**规格分列（不再用「1GB 即可」误导单容器部署）**

- **控制面最低**：1 CPU / 1 GB —— 仅 UI / API / 队列生产，不执行安装与验证。
- **执行面建议**：≥ 2 CPU / **8 GB** —— 默认单容器（`QUEUE_WORKER=1` 仍与 HTTP 同容器）内执行 clone / 安装 / 验证；单次安装常驻约 1 GB 量级，**4 GB 已验证会 OOM**。需要隔离时把 worker 拆到独立主机（compose 预留 `worker` 段）。
- 队列并发保持 1（`DEFAULT_SCAN_CONCURRENCY`，单机同时至多一个引擎运行）。
- 如需硬上限，用**容器内存限制**而非在命令上注入堆大小（后者会把偶发 OOM 换成对大仓构建的确定性误杀）。本批次**不自动调高**任何容器限制、不生成 K8s 资源模板。
- `DEPENDFIX_INSTALL_TIMEOUT_MS`（缺省 5 分钟，越界 / 非法回退默认）可按部署算力调整；权威登记见 `apps/platform/.env.full.example` + [平台配置指南](../../guide/configuration.md)。

**启动期观测（只读、不阻断）**

- Nitro 插件 `server/plugins/resource-probe.ts` 在 HTTP 与 worker 两个进程都执行，输出单行：
  `[resource] role=worker plane=execution memoryLimit=4.0 GiB source=cgroup-v2 hostTotal=16.0 GiB concurrency=1 recommended=8.0 GiB status=low`。
- 上限优先读 cgroup v2 `memory.max`，回退 v1 `memory/memory.limit_in_bytes`；无限制 / 不可读时回退宿主 `os.totalmem()` 并标记 `source=host` / `limitReason`。
- 执行面低于 8 GB / 纯控制面低于 1 GB → `warn` 提示提高容器 / 宿主内存或拆分 worker；**不阻断启动**。
- **同步降级例外**：Redis 不可用 / 入队失败时 HTTP 进程会降级为同步执行（`scan-trigger.service.ts`），此时它不再是「纯控制面」，同样需要执行面 8 GB 规格；启动探测无法预知该运行时降级，部署时应按执行面准备。

**运行期采集（Linux cgroup；其他平台显式降级）**

- 容器执行器在 `execute()` 包装层启动 `startResourceMonitor()`：每 5 秒采样 `memory.current` 跟踪峰值，执行前后读取 `memory.events` 的 `oom_kill` 计数增量；cgroup v1 对应 `memory.usage_in_bytes` / `memory.oom_control`。
- 落库 `scan_run` 四列：
  - `memory_max_bytes` bigint NULL：cgroup 上限；无限制 / 不可读为 NULL（`limitReason`）。
  - `peak_rss_bytes` bigint NULL：执行窗口 `memory.current` 采样峰值（cgroup working set，**含页缓存**，不是单进程 RSS）。
  - `oom_killed` boolean NULL：`oom_kill` 计数增加为 true，未增加为 false，不可采集为 **NULL**（不得推断 false）。
  - `resource_json` text NULL：`source` / `samples` / `degradedReason` / `limitReason` / `sigkillDetected`。
- 非 Linux、无 cgroup、权限不足、字段缺失一律写 NULL + `degradedReason`；**不伪造 0**。B 模式（github-action）/ sandbox 执行器未接入采集时写 `executor does not collect resource usage: <kind>`。
- 归因边界：容器 cgroup 的 `oom_kill` 只覆盖 cgroup 限额触发的 OOM；**宿主级 OOM（未设容器 memory limit）不保证增加该计数**。此时结合 `resource_json.sigkillDetected`（引擎错误文本中的 SIGKILL）与宿主 `journalctl -k`；不把 SIGKILL 单独断言为 OOM。**注意**：引擎自身的安装 / 验证超时也会渲染 `signal SIGKILL, timed out`，因此 `sigkillDetected=true` 不能反推 OOM。
- 采集开销：只读小文件 + 5 秒定时器（`unref`），不进入引擎热路径；启动监控不改变安装 / 验证命令与堆参数。

### 8.5 不做什么

- 不把引擎迁出平台进程（子进程化改造成本远超本批次粒度，登记为残余候选）。
- 不在默认命令上注入 `--child-concurrency` / 堆上限（见 §8.4 末条）。
- 不改验证链条数与顺序、不改 `execution_timeout` 的状态机分类口径。
- 不改锁文件修复策略链的语义（仅将其纳入统一超时与取消面）。
- **覆盖边界（2026-10-30 更新）**：本契约的"长命令"已覆盖安装 / 锁文件修复 / 验证三类 + **交付类 git 调用**（分支切换、提交、推送、整仓回滚、checkpoint 建立与恢复）——后者改经 `github/git-run.ts` 的受管异步执行（进程登记 / 进程树终止 / abort 前置守卫），弱网 push 与提交不再阻塞事件循环。仍保持同步的是**短状态查询**，例如 `git rev-parse --git-dir` / `git rev-parse --git-common-dir` / `git diff --quiet` / `git remote get-url origin`（非穷举；`git status` 已随交付链改为异步）。它们通常毫秒级返回，且处在门禁判定路径上（改成异步需要把判定链整体异步化，收益不成比例）。

**预算接口契约（M51.5 b）**

- 预算由**上层计算**为绝对截止时间：平台执行器在构造引擎 config 时注入 `deadlineAt = now + timeoutMs`（`RuntimeConfig.deadlineAt`，epoch ms）；引擎只消费不解析，CLI 本地运行不设置 ⇒ 不限预算。
- 引擎把 `deadlineAt` 暴露为 `AppContext.deadlineAt`，并在**启动新工作前**检查剩余预算：剩余 ≥ `MIN_STEP_BUDGET_MS`（1 分钟）才启动；命中即跳过并写一条 `BUDGET_EXHAUSTED` 审计（跳过类白名单，不影响 exit code）。
- 检查点：修复前基线采样、lockfile repair（含选择性回滚后的重做）、合批版本化 overrides、逐包（多版本 / 分组内 / 成员 / 跨线）、修复后验证。
- **交付口径**：预算只跳过**未开始**的工作；已经跑完并全绿的终验按结果交付。若**终验本身**被预算跳过，则视为「未验证」——`verificationPassed` 保持 `undefined`、`RepositoryResult.verificationSkipped = 'budget'`，门禁**不交付**且**不回滚**（保留已通过单元供人工复核），不写 `VERIFICATION_FAILED`。该字段另有 `no-write` 原因（本次无写入、无交付内容，语义见 [dependency-fixer-records.md §12.9](../modules/dependency-fixer-records.md#_12-9-验证链与既有失败基线-默认链-既有失败归因-零告警按需采样)），两者按原因可区分。
- 预算与取消互不替代：预算只减少"启动新工作"，取消仍会终止在跑进程树。预算跳过属跳过类白名单（不参与 exit code / 不驱动仓库失败）；取消以 `ABORTED` 记录并可计入非零退出码（运行级，不归因具体仓库）。
- **破坏性变更（0.x 内部 API）**：交付链导出的 `createFixBranch` / `stageAndCommit` / `pushBranch` / `commitStaged` / `stageScopedChanges` / `listChangedPaths` / `computeCommitScope` / `ensureGitConfig` / `branchExists` / `rollbackChanges` / `enforceVerificationGate` / `recordVerificationCheckpoint` / `commitLocalChanges` / `skipDeliveryForInstallFailure` / `rollbackForSkippedDelivery` 由同步改为异步；外部消费者必须 `await`（未 await 时 `Promise` 恒真，TypeScript 不报错）。发布说明需标注该项。
- 时钟与窗口：预算按**墙钟** epoch ms 计算（依赖宿主时钟单调性，NTP 回跳会让引擎晚于平台超时停手）；窗口只覆盖引擎 `run()`（clone 与平台交付的 push / PR 不在其中），单次总墙钟上限约为 `timeoutMs + clone + delivery`。

### 8.6 残余与观察项

- 引擎子进程化（彻底消除"引擎与平台同进程"的阻塞面）—— 未立项。
- 取消发生时工作区可能残留**部分修复**（未提交；平台侧随运行目录处置消失——落定即删除，未落定移入 `_pending` 到期清理；CLI 就地运行场景需人工 `git restore`）。
- 宽限期内的引擎落定与否只写日志（含成因分类，见下方「未落定成因按两段判读」条），未落库为结构化字段（如需按 run 统计"僵尸率"，需补信号）。
- **宽限期结束仍未落定时不再当场清理工作目录**（2026-11-13）：执行器记录取消时刻的在管子进程数 / 最后受管命令 / 取消原因，工作目录移入 `_pending/{runId}`（reason=`execution_timeout_unsettled`，24h）延迟清理，消除"写 / 删并发"窗口；绝对超长悬挂由 `_pending` 保留期与既有清扫兜底，不引入无限宽限。
- **未落定成因按两段判读、四类结果（2026-11-18）**：`describeUnsettledRun` 追加「诊断分类」与「运行期句柄」两句。第一段看取消时刻在管的受管子进程；第二段比对**运行起点（引擎启动前）**与宽限期结束的活动句柄快照（`process.getActiveResourcesInfo()`）。四类结果：`在管子进程`（取消时刻 N 个，已请求终止——该读数取取消当刻，不读作"宽限期结束仍在跑"）/ `未 settle 句柄`（无在管受管子进程但句柄净增，典型为孙进程继承了 `stdout` / `stderr` 管道——`exit` 已到而 `close` 未到）/ `无法归类（句柄采集不可用）`（探针不可用，不得读作零增量）/ `无法归类`（无子进程、无新增句柄，疑为未返回的异步等待）。句柄读数是**按类型净差**（同型"旧的关闭 + 新的泄漏"相抵，Node 不提供句柄身份）且为**进程级口径**（平台与引擎同进程，可能含平台自身连接与并发运行），只作分流线索、不作因果断言。**仍只写执行日志**，且仅覆盖容器执行器路径（`sandbox-executor` 无宽限期、无该诊断），未落库为结构化字段。
- **未落定根因（2026-11-19 取证并修复）**：2026-11-13 momei 生产样本（`6875bb2e09401dec`）——收尾最后一条业务日志到 abort 空窗 5m20s、在管受管子进程 0 个、最后受管命令 `git rev-parse --abbrev-ref HEAD`，定位到 `finishRunEgressAudit → audit.stop()`：**CONNECT 隧道 upgrade 后被移出 `server.closeAllConnections()` 的追踪集，但仍计入 net server 连接数**——`server.close()` 要等它结束、`closeAllConnections()` 又关不到它，回调于是永不触发（整轮运行被拖到运行级上限才 abort）。修复：审计代理登记隧道两端 socket，`stop()` 先 `destroy()` 再关闭；关闭动作统一走 `closeServerBounded`（兜底上限 2s + 超时 warn），防任何未知句柄再次无界挂起。本地确定性复现：隧道存活时旧实现 `stop()` 不落定、修复后 0ms 落定。
- **无日志空窗的定点手法（2026-11-19 M62.6）**：收尾后长时间无输出、随后被运行级上限砍断时，先按**最后一条受管命令**定点——受管命令的登记顺序就是主流程里程碑，空窗落在该命令之后、下一条业务日志之前的 await 段（受管命令给出区间上界，不唯一到首个 await）；再用最小探针（本地服务 + 隧道 + 计时）判定开关，比等生产复现快一个量级。
- 短状态查询（`git rev-parse` / `git diff --quiet` / `git remote get-url`，非穷举）仍为同步调用：极慢的巨型仓库下仍可能造成秒级事件循环停顿（非分钟级）。
- 混合运行（同一 workDir 内 A 仓预算跳过终验 + B 仓真实验证失败）：存在真实失败时按失败路径整仓回滚，预算跳过仓随之回滚（真实失败优先，不回滚会留下未声明的坏改动）；「跳过不回滚」只适用于**全部**失败仓库都是预算跳过的情况。
- 预算跳过终验时**不交付也不回滚**：已完成的修复留在工作区（平台删运行目录、CLI 由用户复核），报告记 `verificationSkipped`；平台运行详情已展示「验证跳过」与原因（2026-11-09 起）。0 写入跳过（`no-write`）不阻断其他仓库交付，也不回滚。
- 单条交付 git 命令的上限固定 5 分钟，不随剩余预算收缩（剩余不足时仍可能「启动合规、执行中被平台砍断」）。
- 取消态下的回滚被前置守卫拦下（不启动子进程）：工作区保持"部分修复"状态，由调用方清理（平台删运行目录；CLI 用户自行 `git restore` / `git reset`），日志显式说明且不记 `ROLLBACK_FAILED`。
- 预算粒度是「步骤」而非「命令」：`MIN_STEP_BUDGET_MS` 只保证"启动时还有 1 分钟"，单条命令仍可能超出剩余预算并被平台超时中止（此时按 `execution_timeout` 收尾）。
- 平台侧只注入 `deadlineAt`，未做仓库级 / 分阶段预算（登记为 backlog 候选，避免与执行器超时耦合）。

### 8.7 执行子进程环境硬化（2026-11-21，M64.1）

- **问题**：平台与引擎同进程，受管命令缺省 `spawn` 继承 `process.env`——平台自身的 `NUXT_*` / `BETTER_AUTH_*` / `AUTH_*` / `DATABASE_*` / `SMTP_*` / `DEPENDFIX_AI_*` 会进入目标仓库可见的执行环境（安全规范 §5.3「平台密钥不进执行进程」的既有暴露面）。
- **单一事实源**：`packages/engine/src/runners/env-hardening.ts` 的 `sanitizeCommandEnv` 与 `process-control.ts` 的 `resolveTrackedCommandEnv`（后者只做 merge + 调用前者）（拒绝前缀 / 保留清单的**唯一权威声明**见 [安全规范 §5.3](../../standards/security.md)，本节不复述清单）。受管命令**恒返回过滤后的 env**（不再以 `undefined` 表示继承），继承路径同样被清洗。
- **覆盖面**：受管命令（安装 / 修复 / 交付 git）、验证链（`verification-runner` 的 `buildSpawnEnv`）、平台容器执行器与 platform-delivery 自身派生的 `git`，以及 `pnpm audit` / registry 发现 / 短状态查询等直接 `spawn/exec` 调用点，均经同一函数；新增命令应复用该入口，否则会形成绕过面。
- **证据面**：`TrackedCommandResult.envFilteredKeys`（单命令）、`RunResult.envHardening` / `summary.envFilteredKeys`（运行级增量，只记计数不记键名）；markdown 报告 `## Environment Hardening` 与平台运行详情「环境硬化」均按计数披露。
- **计数口径**：进程级累计计数器 + `DependfixApp` 构造期基线，运行级取增量；生产默认扫描并发 1，并发 >1 时增量是下界近似（另一次运行的过滤会计入本次）。
- **边界**：只约束平台进程的继承面，不清洗目标仓库自带的同名变量；`NPM_TOKEN` / `NODE_AUTH_TOKEN` 刻意不过滤（私有 registry 安装所需，取舍见安全规范 §5.3）；沙箱执行器的容器 env 注入模型不变，容器内 CLI 的过滤随 bundle 生效。

---

## 9. 队列执行进程隔离（运行时形态）

> 2026-11-08 从 [平台规范 §10.6](../../standards/platform.md) 迁入（文档预算治理）：本节是该运行时形态的**唯一权威声明**，平台规范只保留要点摘要与指针。迁入内容未改语义（双进程形态 / 进程角色与 HTTP-only 插件 / 向后兼容 / 崩溃自愈 / 信号处置顺序 / 已知边界）。

## 9. 队列执行进程隔离（运行时形态）

- **形态与监听收敛**：容器部署**默认**启动双进程（`DEPENDFIX_QUEUE_WORKER=1`，由 `docker/entrypoint.sh` 实现）——独立 worker 进程 `NUXT_IN_PROCESS_WORKER=true` 消费队列，HTTP 进程 `=false` 不消费；扫描执行完全在 worker，**HTTP 进程 event loop 不被阻塞**，从根上消除锁续期失败（锁参数与观测见 10.5）。worker 的 Nitro HTTP 监听经 `NITRO_UNIX_SOCKET`（默认 `/tmp/dependfix-queue-worker.sock`）收敛，不占端口、不对外暴露。**迁移唯一执行者**：worker 侧 `DATABASE_MIGRATIONS_RUN=false`，迁移只由主进程执行。**Redis 不可用**：两进程各自按 [§10.4](../../standards/platform.md#_10-4-队列模式自动降级必须含「消费者维度」) 降级 `sync`。
- **进程角色与 HTTP-only 插件**：入口向两进程分别注入 `DEPENDFIX_ROLE`（worker 子进程 `worker` / HTTP 主进程 `server`；单进程形态由入口归一化为 `server`，外部误设 `worker` 不生效），worker 侧据此**跳过 HTTP-only 插件**——`stale-cleanup`（周期清理：30s 首跑 + 5min 节拍）、`build-info`（版本戳，见 10.7）、`weekly-digest`（周汇总）与 `observability`（HTTP 错误钩子，M65.1）。判定由 `server/utils/process-role.ts` 单点实现（两份插件清单为单一事实源，单测锁定「插件目录内每个插件都已分类」）。**非 HTTP-only**：`database-bootstrap` 两进程均保留——worker 自身依赖数据源引导，且迁移唯一执行者已由 `DATABASE_MIGRATIONS_RUN=false` 隔离；`queue-consumer` 是消费端唯一启动点（`inProcessWorker=true` 时初始化消费者，HTTP 主进程 no-op）——**不得**依赖 HTTP-only 插件的副作用初始化队列；`resource-probe` 两进程均保留——worker 需要输出执行面内存 / 并发探测（只读、不阻断）；`logger` 亦两进程共用（见 10.9）。**缺省与回退**：单进程形态归一化为 `server`；未设置（本地 `pnpm dev` / 直连产物）与 `=server` 行为一致；未识别值按 `server` 处理并告警（fail-safe：宁可多跑一次幂等清理）。**为何不用 `IN_PROCESS_WORKER` 作判据**：双进程 worker 与单进程形态都是 `true`（`false` 的是 HTTP 主进程，语义相反）。机检落点：`process-role.test.ts`（三态）+ `server/plugins/*.test.ts`（注册守卫）+ `docker/entrypoint.test.mjs`（角色注入）。
- **向后兼容与回退**：入口层不设 `DEPENDFIX_QUEUE_WORKER` 时默认 `0`（单进程）；compose 默认 `QUEUE_WORKER=1`，设 `0` 回退；`NUXT_QUEUE_ENABLED=false` 时入口跳过 worker 并 warn；本地 `pnpm dev` / 直接 `node .output/server/index.mjs` 不经 entrypoint，仍用进程内 worker。
- **崩溃自愈（看护循环）**：entrypoint 以看护子 shell 托管 worker——异常退出按指数退避自动重启（1s 起翻倍、封顶 30s，记录退出码 / 次数 / 时间）；连续快速失败超上限（5 次）后**转为慢重试**（`DEPENDFIX_QUEUE_WORKER_SLOW_RETRY_SECONDS`，缺省 300s，日志降噪），**不得永久停止重启**——`stale-cleanup` 只能改 DB、不能消费队列，worker 永久退出会让所有任务无声挂起；**HTTP 主进程始终继续服务**；稳定运行 60s 后快速计数与慢重试状态归零；容器停止（TERM / INT）时终止看护循环与 worker。**退避等待必须可被信号打断**：用 `sleep N & wait $!`（前台 `sleep` 会阻塞 trap，容器 `docker stop` 宽限内被 SIGKILL 成 137，破坏约定的 143 退出语义），并以真实 `sleep` + `TERM` 计时用例锁定。
- **信号处置顺序**：双进程形态下，容器停止（TERM / INT）的转发 trap **必须**先于「启动子进程」与「输出就绪行」安装（本条为**严格约束**，已登记 [review 检查点矩阵](../../../.github/skills/code-reviewer/references/code-quality-checklist.md#规范条款-review-检查点矩阵-严格约束逐条挂接)）。就绪行是外部观测方（容器编排 / 健康检查 / 行为测试）唯一的同步点，落在 trap 安装之前的信号按默认处置直接终止 PID 1——看护循环与 worker 因此失去父进程，观测方读到的也是 signal 终止而非约定的 143 退出码；主进程尚未启动（`MAIN_PID` 未赋值）时无主进程可转发，应直接退出（看护进程仍由 `stop_queue_worker` 兜底）而非吞掉停止信号后照旧启动。机检落点为 `apps/platform/docker/entrypoint.test.mjs` 的源码顺序断言。
- **已知边界**：① 两进程共享 SQLite（WAL + `busy_timeout` 由 DataSource 初始化落地）；② **插件面已按进程角色收敛**：worker 侧不再重复启动 HTTP-only 插件（周期清理 / 版本戳），仅保留两进程共用的启动期数据源引导与资源探测（判定与清单见上「进程角色与 HTTP-only 插件」）；③ 连续快速重启超上限后转慢重试（消费者不会永久消失，见 [队列僵尸任务终结与去重键释放设计](./queue-stale-recovery.md)）；④ **空库 / 升级窗口时序**——消费端随 worker 启动即就绪；空库或迁移进行中若残留历史 job，job 会先失败并按队列重试预算（默认 3 次 / 指数退避）重试，迁移完成后即成功；⑤ **入口脚本前导段**（`run_platform` 之前的权限 / 路径校验）无 trap，此窗口 TERM / INT 按默认处置终止 PID 1，但子进程尚未创建，无孤儿面；⑥ **子进程启动窗口**——trap 已生效但 pid 变量尚未捕获的极窄窗口内 TERM / INT 无变量可转发（仅 pid 文件兜底），短暂孤儿化由容器运行时随 PID 1 退出回收；⑦ **备份只由 HTTP 主进程执行**（worker 跳过），且走在线备份 API 覆盖 WAL 未 checkpoint 数据（[EP-16](./engineering-practice-notes.md)）；预留多容器拓扑不在本次实测面内（入口单进程路径会把角色归一化为 server）。

- **迁入补充**：`lockDuration` / `lockRenewTime` 的取值口径见本节 §9.1（2026-11-09 自平台规范 §10.5 迁入），本节其余内容只承载进程形态与插件分类。

### 9.1 队列锁参数与观测

- in-process Worker **必须**显式配置 `lockDuration` / `lockRenewTime`（`SCAN_WORKER_LOCK_OPTIONS`，见 `server/services/queue/scan-worker.ts`），不得依赖 BullMQ 隐式默认（30 秒）——引擎同步子进程会阻塞 event loop 使续期定时器延后，易触发 `could not renew lock` / `Missing lock`，job 被判 stalled 重排（存在重复执行风险）。
- **取值口径**：`lockDuration` 取平台执行**封顶值** `resolveExecutionCeilingMs()`（缺省 60 分钟，可经 `DEPENDFIX_MAX_EXECUTION_TIMEOUT_MS` 覆盖，范围 30 分钟–4 小时），`lockRenewTime` 取其一半；两处口径**同源联动**（单测锁定该对齐关系），env 变更需重启进程。
- **为何取封顶而非全局默认**：仓库级执行上限可高于全局默认（见 [repo-execution-limits.md](./repo-execution-limits.md)），锁若按全局默认会被长预算运行耗到被判 stalled；代价是崩溃恢复窗口随封顶变长（`lockRenewTime` 取半缓解）。
- **锁问题观测**：Worker **必须**注册 `stalled` / `lockRenewalFailed` / `error` 事件并输出结构化日志（`[scan-worker] {json}`）；`stalled` / `lockRenewalFailed` 载荷含 `jobId` 并经注入的 `queue.getJob` 补全 `runId`（未解析显式 `null`）；`error` 载荷无 job 上下文（由配对的 `lockRenewalFailed` 承载）。
- **同根因去重**：LockManager 续期失败会同时 emit `lockRenewalFailed` 与 `error`（message 前缀 `could not renew lock for job`）——`error` 日志须标 `duplicateOf: 'lockRenewalFailed'` 供聚合去重（与平台规范 §6.1「同一根因不重复告警」同思路）。
