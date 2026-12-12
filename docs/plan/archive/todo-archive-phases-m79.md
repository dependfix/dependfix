# M79 Axiom 远程日志聚合（2026-12-10 立项 / 2026-12-12 归档）

> **归档**：2026-12-12（用户指令「开始归档」）。阶段正文自 `todo.md` 迁出；相对链接按 `archive/` 目录重算（`../design` → `../../design`）。
>
> **迁移订正**：M79.5 进度表与执行记录的审计状态按 R2 Reject → R3 Pass 实况订正（原 todo.md 记 R2 Pass 为误记）；其余正文逐行保留。
>
> **阶段定位**：在本地日志通道之上把进程级 warn / error 按「未配置零出网」闸门转发到 Axiom，并让失败运行可按 `runId` / `jobId` 检索；同时完成阶段窗口内的运行列表告警数对齐 + PR 交付列临时待办。
>
> **收口结论**：M79 六原子全部闭环；阶段窗口 `dffb7e83^..38536c72` 首父链 **16 commits**、唯一 diff **80 files / +2881 −232**（含 M79 立项 1 + M79 实现 / 收口 9 + PR 交付列临时待办 4 + 阶段外 2：`6ff039fa` 审计状态、`92f84049` #331 候选登记；2026-12-12 实测）。收口后 lint 残余 `51193701` 单独提交。包含 `38536c72` 的推送 tip `4f758993` 后 Test / CodeQL ×2 / VitePress / TODO / Docker 全绿；`fe74279f` 后 Test / CodeQL ×2 / VitePress / TODO 全绿（无 Docker）。
>
> **审计终态**：传输 / 日志 R1 Reject → R2 Pass；上下文 / 查询入口 R1 Reject → R2 Pass；文档 R1 Reject → R2 Reject（B2 状态提前）→ R3 Pass；M79 lint 收敛 quick Pass；均 0 blocker。
>
> **残余**：run-scoped 日志仅覆盖 3 边界 4 注入点（`lockRenewalFailed` / worker error / reconcile 未关联）；`AxiomTransport` 未经真实 winston 管线集成测试；单条超限丢弃、batch 字节上限、oversized fatal、close flush reject 分支未单测；deadline 使用 `Date.now`（时钟回拨未处理）；启动行未输出 Axiom 状态；`platform.md §11` 未登记 `AXIOM_*`；真实 Axiom 摄取未在 CI 触网。

## 当前阶段：M79 Axiom 远程日志聚合（2026-12-10 用户指令立项）

> **目标**：在既有本地日志通道之上，把进程级 warn / error 与关键生命周期事件按「未配置零出网」闸门转发到 Axiom，并让失败运行可按 `runId` / `jobId` 检索。
>
> **来源**：[第三方可观测性评估](../../research/2026-10-27-third-party-observability-evaluation.md) P2 候选；用户 2026-12-10 确认 Axiom 账号可用、数据集 `dependfix`，并把 `AXIOM_DATASET_NAME` / `AXIOM_API_TOKEN` 配置到本地 `.env`（**不读取、不打印、不提交**）。
>
> **§3.4 交叉核验（2026-12-10 实测）**：
> ① 归档扫描：`rg -l "Axiom|AXIOM" docs/plan/archive docs/plan/todo-archive.md` 命中 10 个文件（M49 / M66 / M70 / M72 / M73 / M76 / M78 分片与 archive-log 的评估引用），均非同题实现提交；
> ② git log：`logger.ts` 最近 `e13d9c2c`（2026-10-28 建立进程级日志通道并移除 Axiom 传输）、`observability.ts` 最近 `49fef9ce`（M65.1 可观测性运行时），均非本阶段题；
> ③ 代码 anchor：`logger.ts` 无 Axiom transport（已移除，仅留注释）；`observability.ts` 提供「未配置零出网 + 注入 sink」范式；`process-log.ts` 致命路径只用 `writeSync` + `appendFileSync`；`run-detail-dialog.vue` 已有日志区与下载入口；`shared/observability.ts` 为 env 解析范式；
> ④ 决策前提：D1-D6 见 [M79 设计稿](../../design/governance/axiom-remote-logging-m79.md#_3-设计决策)；
> ⑤ 同步面：backlog 的 Axiom 候选上收；`tech-stack.md`（zh / en）的「Axiom 仍为候选」表述、`platform-logging.md §9`（「不接入 Axiom」）与 `configuration.md` env 表随实现批次同步。
>
> **容量基线（逐原子交付物求和，规划轮估算；执行期以 `git diff --shortstat` 校准）**：阶段合计 **11 commits / 29-36 files / 660-1020 行**（逐原子 commits 求和 2+2+1+2+2+2；files 4-5+3-4+5-6+6-7+8-10+3-4；行数取各原子上 / 下界之和）。逐原子：M79.1 2 / 4-5 / 150-220；M79.2 2 / 3-4 / 120-180；M79.3 1 / 5-6 / 60-100；M79.4 2 / 6-7 / 100-150；M79.5 2 / 8-10 / 150-250；M79.6 2 / 3-4 / 80-120。**类型（按主类型计数）**：🛠️2（M79.1 / M79.3）+ 🛡️1（M79.2）+ 🎨1（M79.4）+ 📚1（M79.5）+ 🧪1（M79.6）；🛡️ 语义同时由 M79.2 / M79.6 承担。**🎨 缺口显式登记**：仅 1 项低于建议值 2，理由是本期是单特性集成（远程日志），新增第二个体验项会扩大范围且无独立用户价值；差异见 M73 先例。
>
> **用户可达性判定（规划规范 §2.6）**：M79.4 为平台 UI 可达（运行详情复制查询）；M79.1-M79.3 / M79.6 为运维与治理面（用户不直接感知）；M79.5 为文档面。
>
> **执行顺序**：M79.1 → M79.2 → M79.3 → M79.4 → M79.5 → M79.6（先闸门与采集，再接上下文，最后 UI / 文档与门禁）。
>
> **D 阶段决策点**（条目已给默认值，D 阶段确认或调整并留痕）：D1 自建 fetch 发送器（零新依赖）；D2 token 与 dataset 同时非空才启用；D3 默认只转发 warn / error；D4 仅 3 个边界共 4 处注入点（编排 2 / 执行器 1 / 队列 1）注入 `runId` / `jobId`；D5 批 50 / 5s、缓冲上限 1000 条（丢最旧 + 计数）、连续 5 次失败熔断 60s 且不重试不递归；D6 运行详情复制 APL 片段而非 URL 深链。
>
> **前置 / 风险**：Axiom 真实摄取在 CI 不触网（AC 以 stub 为准，本地可手工冒烟）；token 泄露风险 → 仅服务端 env、禁止进 public / 日志 / 快照；成本 → 只推 warn / error + 批量；ESM → 零新依赖；启动阻塞 → 发送全异步、退出前 best-effort flush ≤1.5s。

### 进度总览

| 大条目 | 小条目 | 状态 | 提交 | 审计 | 容量 |
|:--|:--|:--|:--|:--|:--|
| M79.1 Axiom 配置闸门与发送器 | — | ✅ 已完成 | d9534996 / 754e4cd9 | R1 Reject → R2 Pass（0B；W2R/W8R 残余） | 实 2 commits / 2 files / +1350 |
| M79.2 进程级日志转发 | — | ✅ 已完成 | d77099af / 994925b3 | R1 Reject → R2 Pass（0B；W7R 已关闭） | 实 2 / 8 / +383−7 |
| M79.3 run / job 关联上下文 | — | ✅ 已完成 | 7b00ca4b | R2 Pass（0B；W05 后续关闭） | 实 1 / 6 / +77−41 |
| M79.4 运行详情查询入口 | — | ✅ 已完成 | dc8686c4 / dd9078fa | R1 Reject → R2 Pass（0B；W05 已关闭） | 实 2 / 10 / +261−17 |
| M79.5 文档与部署接线 | — | ✅ 已完成 | eec75283 | 文档 R1 Reject → R2 Reject → R3 Pass | 实 1 / 10 / +95−8 |
| M79.6 门禁与验证 | — | ✅ 已完成 | 本收口 commit | 门禁证据见下 | 实 1 / 2 |

> **执行记录（2026-12-12）**
>
> - **实现提交**：M79.1 `d9534996`（闸门与发送器）/ `754e4cd9`（测试）；M79.2 `d77099af`（日志转发与致命冲刷）/ `994925b3`（测试）；M79.3 `7b00ca4b`；M79.4 `dc8686c4`（接口 / UI / clipboard）/ `dd9078fa`（测试与 e2e）；M79.5 文档批次；M79.6 本收口 commit。
> - **门禁**：`pnpm --filter @dependfix/platform test` 260 files / 3221 passed / 10 skipped；`build` 1m18s；`pnpm run typecheck` 7 项目 Done；`pnpm run lint:check` 0 error / 9 存量 warning；`gates:docs` 22 项；alerts e2e 7 passed；alerts 视觉 7 passed；`docker compose config --quiet` OK。
> - **审计**：传输 / 日志批次 R1 4B+8W+7S → R2 Pass（残余 W2R / W8R / W9R 非阻塞）；上下文 / 查询入口批次 R1 3B+5W+6S → R2 Pass（W05 已随 UI 批次关闭）；文档批次 R1 1B+3W+6S → R2 Reject（B2 状态提前）→ R3 Pass。证据见 `artifacts/review-gate/2026-12-12-m79-code.md`（本地）。
> - **残余边界**：`lockRenewalFailed` / worker error / reconcile 等 run-scoped 日志未关联；`AxiomTransport` 未经真实 winston 管线集成测试；单条超限丢弃、batch 字节上限、oversized fatal、close flush reject 分支未单测；deadline 使用 `Date.now()`（时钟回拨未处理）；启动行未输出 Axiom 状态；`platform.md §11` 未登记 `AXIOM_*`。

### M79.1 Axiom 配置闸门与发送器（P2 🛠️）

- **目标**：`AXIOM_API_TOKEN` + `AXIOM_DATASET_NAME` 同时存在时建立可注入的发送器，否则完全关闭且零出网。
- **优先级**：P2（可观测性能力；成本与安全边界优先）。
- **范围**：新增 `apps/platform/server/utils/axiom.ts`（env 解析 / 规范化 / 批量发送 / 失败计数 / 单例），单测。
- **验收标准**：
  - AC1：token 或 dataset 任一为空 → `enabled=false`，不创建发送器、不调用 `fetch`（含 logger 初始化路径）；只配一项时输出一次 warn 且不泄露取值。
  - AC2：配置齐备 → `POST https://{domain}/v1/ingest/{encodeURIComponent(dataset)}`，`Authorization: Bearer <token>`、`Content-Type: application/json`、body 为事件数组；返回 `ingested` / `failed`；数据集含特殊字符时路径编码正确。
  - AC3：`AXIOM_DOMAIN` 非法（http / 带 userinfo 如 `user:pass@host` / 带路径 / 非 443 端口 / 空）→ 回退 `api.axiom.co`；warn 只输出原因不回显原始值；`AXIOM_LOG_LEVEL` 仅接受 `warn` / `error`，其余（含 `info`）一律回退 `warn`。
  - AC4：发送失败 / 超时（默认 5000ms）只返回失败计数，不抛错、不重试。
- **不做什么**：不引入 `@axiomhq/*` 依赖；不做查询 API 代理；不做重试队列。
- **依赖**：`shared/sanitize.ts`（发送前脱敏由 M79.2 调用）；Node 原生 `fetch`。
- **交付物**：2 commits / 4-5 files / 约 150-220 行（模块 + 单测 + 设计稿 / 文档指针）。
- **风险与缓解**：域可配意味着 token 发往该域 → 文档声明运维信任面、只允许 https；半配置 → 一次 warn + 关闭，避免反复失败。

### M79.2 进程级日志转发（P2 🛡️）

- **目标**：Winston 进程级 warn / error（含致命行）进入 Axiom 缓冲并批量发送；默认关闭、失败隔离、脱敏前置。
- **优先级**：P2（安全与成本边界集中在本原子）。
- **范围**：`apps/platform/server/utils/logger.ts`（自定义 transport 注册 / 关闭时跳过）、`server/utils/process-log.ts`（致命路径 best-effort flush ≤1.5s）、单测。
- **验收标准**：
  - AC1：未配置时 logger 不注册 transport，warn / error / 致命行零出网。
  - AC2：配置后只转发 `warn` / `error`（级别由 `AXIOM_LOG_LEVEL` 覆盖）；`MemoryLogger`、`console.*`、info 默认不进入。
  - AC3：message 与 meta 经 `sanitizeDeep`；token / Authorization / URL 内嵌凭据 / cookie 不出现在 payload（mock fetch 断言）。
  - AC4：发送失败只丢弃该批 + 计数 + 限流 warn；缓冲上限 1000 条（超限丢最旧并计数）、连续 5 次失败熔断 60s；transport 自身日志带标记不递归入队；业务调用不抛错。
  - AC5：致命路径 flush 有界（≤1.5s），不改变 `exit(1)` 语义与 stderr / 错误文件落盘顺序；致命行以优先级入队（缓冲接近上限时仍优先发出）。
- **不做什么**：不改日志文件布局 / 轮转 / 级别过滤语义；不迁移 `console.*`；不改 `MemoryLogger`。
- **依赖**：M79.1；`shared/sanitize.ts`。
- **交付物**：2 commits / 3-4 files / 约 120-180 行（transport + 单测 + 注释指针）。
- **风险与缓解**：日志环路 → 自标记 + 不递归；退出延迟 → 有界 flush；成本 → 只 warn / error + 批量。

### M79.3 run / job 关联上下文（P2 🛠️）

- **目标**：失败运行与队列异常日志可按 `runId` / `jobId` 检索。
- **优先级**：P2（远程检索价值的前提）。
- **范围**：`server/utils/logger.ts`（为 `createPlatformLogger` 增加 `baseMeta` 入参或 `child`，并补 API 测试；`axiom.ts` 的 warn 走注入回调，避免循环导入）、`server/services/scan-orchestrator.service.ts`、`server/services/executor/container-executor.ts`、`server/services/queue/scan-worker.ts` 共 4 处上下文注入（编排 2 / 执行器 1 / 队列 1；目标文件已钉死，不含 `scan-queue.ts`）；单测。
- **验收标准**：
  - AC1：≥3 个边界用 logger 的 baseMeta / child 能力注入 `runId` / `repositoryId` / `jobId` / `batchRunId`（按可用字段），并保持既有调用签名兼容。
  - AC2：单测断言 child meta 落在事件 `data` 对象内并透传到 transport payload（Axiom 将 `data` 字段扁平为列，APL 直接按 `runId` / `jobId` 过滤）。
  - AC3：既有行格式与控制台语义不变（仅追加 meta 字段）；不触发 `max-lines`。
- **不做什么**：不批量改造既有日志调用；不改编排 / 执行逻辑。**已知边界**：`lockRenewalFailed` / worker `error` 事件携带多 `jobIds` / `runIds`，child 单值不适用，仍以 message JSON 保留结构化字段；`reconcileRunResult` 等其余 run-scoped 日志不在 4 处注入面内。
- **依赖**：M79.1（payload 结构）；M79.2（transport 与 logger 接口）。
- **交付物**：1 commit / 5-6 files / 约 60-100 行（logger 接口 + 4 处注入点 + 单测）。
- **风险与缓解**：改动执行链路 → 只加 meta 不改控制流；行数 → 优先复用既有 logger 变量。

### M79.4 运行详情查询入口（P2 🎨）

- **目标**：Axiom 启用时，运行详情提供「复制 Axiom 查询」，把 runId 直接变成可检索的 APL 片段。
- **优先级**：P2（用户可达面；无此入口则远程日志不可发现）。
- **范围**：`server/api/runs/[id].get.ts`（返回 `axiomQuery`）、`server/utils/axiom.ts`（查询片段构造，服务端）、`app/components/run-detail-dialog.vue`、`app/utils/clipboard.ts`（复制降级抽取）、i18n（zh / en）、服务端单测 + Playwright E2E + clipboard 纯函数单测。
- **验收标准**：
  - AC1：启用时接口返回 `axiomQuery` 且副本 `['<dataset>'] | where runId == "<runId>"`，按钮复制该片段；未启用（token / dataset 缺失）时接口返回 `null` 且按钮不渲染。
  - AC2：查询片段在服务端用 `AXIOM_DATASET_NAME` 构造；token 不下发，dataset 仅以 `axiomQuery` 片段形式随详情返回（非凭据）；前端不新增 public 配置（`NUXT_PUBLIC_*` 是运行时无条件覆盖通道，无法表达关闭态）。
  - AC3：服务端单测覆盖启用 / 未启用两态（`axiomQuery` 非空 / `null`）；UI 渲染与复制内容由 Playwright e2e 覆盖（仓库无 SFC 组件单测基建，E2E 为既有 UI 验证层）；剪贴板降级由纯函数单测覆盖；可见性沿用页面级 `middleware: 'auth'`（与运行详情其它操作一致，不新增按钮级角色）；现有视觉基线不受影响（视觉环境未配置 Axiom）。
- **不做什么**：不做 URL 深链 / 内嵌查询结果 / 图表；不改运行详情布局分区。
- **依赖**：M79.1 的配置口径；既有日志区结构。
- **交付物**：2 commits / 7-9 files / 约 120-170 行（接口字段 + 查询构造 + 按钮 + i18n×2 + 服务端单测 + E2E + clipboard 抽取与单测）。
- **风险与缓解**：复制内容含特殊字符 → 单测钉死；启用态才渲染 → 基线稳定。

### M79.5 文档与部署接线（P2 📚）

- **目标**：部署者能按文档开启 / 关闭 Axiom，并清楚出网域名、成本与凭据边界。
- **优先级**：P2（没有接线文档等于功能不可用）。
- **范围**：`apps/platform/.env.full.example`、`apps/platform/docker-compose.yml`（白名单转发）、`docs/guide/configuration.md` + en-US、`docs/guide/deployment.md` + en-US、`docs/design/governance/platform-logging.md`、`docs/guide/tech-stack.md` + en-US。
- **验收标准**：
  - AC1：`.env.full.example` 增 AXIOM 分节（默认关闭、两键齐备才启用、关闭方式、成本提示），并在文件头分组清单登记 `AXIOM_*`。
  - AC2：compose 白名单转发 `AXIOM_API_TOKEN` / `AXIOM_DATASET_NAME`，以及可选调参项 `AXIOM_DOMAIN` / `AXIOM_LOG_LEVEL` / `AXIOM_FLUSH_INTERVAL_MS` / `AXIOM_BATCH_SIZE` / `AXIOM_TIMEOUT_MS`（均为服务端直读，无 `NUXT_` 前缀）。
  - AC3：configuration 与 deployment 表 / 出网声明（`api.axiom.co`、EU 域）与关闭方式；`platform-logging.md §9`、`tech-stack.md` 的「仍为候选」表述改为已接入并指向 M79 设计稿。
  - AC4：`gates:docs` / `check:docs` / `check:doc-governance` 全绿，zh / en 同源。
- **不做什么**：不改 Axiom 侧数据集 / 保留策略；不写第三方账号操作手册。
- **依赖**：M79.1 / M79.2 的最终 env 口径。
- **交付物**：2 commits / 8-10 files / 约 150-250 行。
- **风险与缓解**：文档出现 token 示例 → 只用占位符；zh / en 漂移 → 同批提交 + parity 门禁。

### M79.6 门禁与验证（P2 🧪）

- **目标**：把「零出网 / 脱敏 / 批处理 / 失败隔离」固化为机检，防止后续回退。
- **优先级**：P2（可观测性通道的准入条件）。
- **范围**：`server/utils/axiom.test.ts`、`logger` 相关测试扩展、定向构建冒烟；必要时 `docs/standards/testing.md` 登记。
- **验收标准**：
  - AC1：未配置零出网（fetch spy 覆盖 logger 初始化 + 致命路径）；配置后 payload 结构断言。
  - AC2：脱敏矩阵（token / Authorization / URL 凭据 / cookie）逐类断言。
  - AC3：批处理（batch size / flush interval）、缓冲上限丢弃与连续失败熔断均有界断言。
  - AC4：`pnpm --filter @dependfix/platform test`、`typecheck`、`build` 通过；`pnpm run lint:check` 通过（涉样式再跑 `lint:css:check`）；`check:docs` 不受影响。
- **不做什么**：不引入真实网络测试；不放宽既有日志 / 脱敏断言。
- **依赖**：M79.1-M79.5。
- **交付物**：2 commits / 3-4 files / 约 80-120 行（用例 + 证据登记）。
- **风险与缓解**：fetch spy 泄漏到其它用例 → 每例 restore；构建耗时 → 只跑 platform 包。

### 追加临时待办（不占阶段条目编号）

#### 运行列表「告警数」对齐 + PR 交付列（2026-12-11 用户授权「方案 B」+「补 PR 列/字段」）

- **目标**：① 换行行与非换行行使用同一右锚点，徽标右缘与「告警数」列内容右缘一致；② 运行列表补 PR 交付列，平台新开 / 复用 PR、fix 分支、无交付三态可见；API 与 MCP 同步暴露 `prNumber` / `runUrl`。
- **范围**：`apps/platform/app/pages/scans.vue`（`.scans__alerts-wrap`、PR 列）、`apps/platform/app/components/run-delivery-link.vue`（新组件）、`apps/platform/app/types/platform.ts`（共享 RunView）、i18n zh/en、`server/services/view/runs.ts`（`prNumber`）、`server/schemas/api-v1-fields.ts` + `docs/guide/api-v1.md`、`server/services/executor/container-executor.ts`（交付回写）、`packages/mcp/src/tools/history.ts`、视觉 fixtures / 用例 / 三张基线。
- **验收标准**：AC1 `.scans__alerts-wrap` 使用块级 flex + `justify-content: flex-end`，`.scans__status-tags` 不受影响；AC2 视觉用例断言每个 flex 行右缘与单元格内容右缘差 ≤2px，且夹具中至少一行发生换行；AC3 PR 列覆盖 PR（#42）/ fix 分支 / 无交付三态，历史 run 仅有 PR URL 时也能从 URL 提取编号；AC4 `result.delivery` 在新开（`pr-created` + `prsOpened+1`）/ 复用（`pr-created` 不计数、`prsSkippedByFingerprint+1`）/ fix 直推（`pushed`）/ draft（`pr-created` + `prsOpened+1`）四态语义正确，且新开 / 直推保留 `commitSha`；AC5 `/api/runs`、`/api/v1/runs`、`API_V1_FIELDS.run`、`docs/guide/api-v1.md` 与 MCP `history` 的 `prNumber` / `runUrl` 一致；AC6 基线重建后无 update 连跑两遍通过，`lint:check` / `lint:css:check` / `typecheck` / platform test / MCP test / scans e2e 通过。
- **不做什么**：`/repos/{id}/runs` 兼容路由不新增 PR 列（仅复用共享 `RunView` 类型；该页无视觉基线，需独立 UI 证据后再加）。
- **风险与依赖**：基线重建必须走 `build` → `test:visual:update` → 无 update 连跑两遍；依赖 Playwright 浏览器与 `.output` 构建产物；历史 run 无 `prNumber` 时按 `runUrl` 降级。
