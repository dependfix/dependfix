# M79 Axiom 远程日志聚合设计

> **状态**：已归档（2026-12-12；M79.1-M79.6 全部闭环，阶段正文见 [todo 归档分片](../../plan/archive/todo-archive-phases-m79.md) / [roadmap 归档分片](../../plan/archive/roadmap-phases-m79.md)）
> **定位**：跨模块专项设计（platform server / app / docs / 部署）。阶段 6 原子：传输层与配置闸门、进程级日志转发、run / job 关联上下文、运行详情查询入口、文档与部署接线、门禁与验证。
> **来源**：[第三方可观测性评估](../../research/2026-10-27-third-party-observability-evaluation.md) P2 候选（2026-10-27 已决策「本地日志统一优先、Axiom 后续增量」）；M49 追加待办已交付本地日志通道（`platform-logging.md`）；M65.1 Sentry 已按「未配置即零出网」模式落地，本阶段沿用同一闸门范式。

## 1. 背景与现状

- **本地通道已就绪**：`server/utils/logger.ts`（Winston + 文件轮转 + 脱敏 + 进程角色隔离）自 2026-10-28 起承载全部进程级日志；运行级 `MemoryLogger` 只进控制台与 `ScanRun.logsJson`。
- **Axiom 传输层已移除**：2026-10-28 移除 `require('@axiomhq/winston')`（依赖未声明 + ESM 产物下 `require` 不可用），设计稿明确「后续接入按动态 `import()` 重写、默认关闭」。
- **可借鉴的闸门范式**：Sentry 通道（`server/utils/observability.ts`）以「DSN 为空 → 不初始化、不登记 sink、入口 no-op」实现零出网，并有注入式 sink 供单测 stub。
- **数据面**：Axiom 账号可用，数据集 `dependfix`；凭据以 `AXIOM_DATASET_NAME` / `AXIOM_API_TOKEN` 配置在本地 `.env`（**不得读取、打印或提交**；仓库只更新 `.env.full.example` 的占位说明）。

## 2. 范围与非目标

**范围**：进程级日志的 warn / error 与关键生命周期事件远程转发、按 `runId` / `jobId` 可检索、运行详情复制查询、配置与部署文档、门禁。

**非目标**：

- 不迁移 `console.*`（2026-12-10 实测 135 处 / 35 文件，`rg -o "console\.(log|warn|error|info|debug)" apps/platform/server --glob '!**/*.test.ts'`；仍走 stdout，按批次治理）；不改变运行级 `MemoryLogger` 与 `logsJson`。
- 不做日志级别以下的常规 `info` 全量上报（默认 `warn`，可配）。
- 不引入 `@axiomhq/*` 依赖、不做 Axiom 查询代理 / 看板嵌入 / 告警规则托管。
- 不改 Sentry 通道与 `/api/health` 的 liveness 独立性（源码文本守卫仍锁定）。
- 不重写既有消息 + meta 格式，不引入结构化日志规范。

## 3. 设计决策

| 决策 | 结论 | 理由 / 边界 |
|:--|:--|:--|
| D1 传输实现 | 自建 fetch 发送器（Node 原生 `fetch`），不引入 `@axiomhq/*`；`POST https://{domain}/v1/ingest/{encodeURIComponent(dataset)}`，`Authorization: Bearer`，body 为 `{ time, data }` 事件数组 | 官方 REST 契约（Context7 `/axiomhq/docs`）已核实；零新依赖即绕开 2026-10-28 的 ESM `require` 事故；发送器可注入 stub，单测不触网 |
| D2 配置闸门 | `AXIOM_API_TOKEN` 与 `AXIOM_DATASET_NAME` **同时非空**才启用；任一缺失 → `enabled=false`、不建发送器、零出网；只配一项时输出一次 warn（不泄露取值） | 与 Sentry「空 DSN 即关闭」同范式；避免半配置反复失败与静默丢弃 |
| D3 采集面 | 只转发进程级 `warn` / `error`（含致命行）与既有生命周期事件；级别可由 `AXIOM_LOG_LEVEL` 覆盖（默认 `warn`）；`MemoryLogger` 与 `console.*` 不接入 | 控制成本与噪声；运行级日志已有 `logsJson`，双写会造成体积翻倍 |
| D4 关联上下文 | 关键边界使用 `logger.child({ runId, repositoryId, jobId, batchRunId })` 注入，仅改 3 个边界共 4 处注入点（编排 2 / 执行器 1 / 队列 1；`scan-orchestrator.service.ts` / `container-executor.ts` / `scan-worker.ts`）；字段落事件 `data` 对象，Axiom 扁平为列后 APL 直接用 `runId` / `jobId` 过滤 | 满足「按 runId / jobId 检索」的最小充分面；避免 100+ 调用点扩散 |
| D5 失败与 flush | 批量缓冲（默认 50 条 / 5s）+ 单次超时 5s + 缓冲上限 1000 条（超限丢最旧并计数）；连续 5 次失败熔断 60s；发送失败只丢弃该批并计数、限流 warn（不递归入队）；进程退出前 best-effort flush ≤1.5s | 观测故障不得升级为业务故障；递归入队会形成日志风暴 |
| D6 查询入口 | 运行详情接口（`GET /api/runs/[id]`）在启用时返回 `axiomQuery`（服务端用 dataset 生成 APL 片段，含 `where runId == "<runId>"`），前端仅在非空时显示「复制 Axiom 查询」；token 不下发浏览器，dataset 仅以查询片段形式随详情返回（非凭据） | 不做 URL 深链编码（Axiom 查询页参数非稳定契约）；启用态必须由服务端判定——`NUXT_PUBLIC_*` 是运行时无条件覆盖通道，无法表达「token 缺失即关闭」，故不采用 public 配置 |

## 4. 配置面

| 变量 | 必填 | 默认 | 说明 |
|:--|:--:|:--|:--|
| `AXIOM_API_TOKEN` | ✅（启用时） | 空 | Bearer token；仅服务端读取，禁止进 `runtimeConfig.public`、日志与错误消息 |
| `AXIOM_DATASET_NAME` | ✅（启用时） | 空 | 目标数据集（当前 `dependfix`） |
| `AXIOM_DOMAIN` | — | `api.axiom.co` | 摄取域名；允许带 `https://` 或裸域，**拒绝** http / userinfo（`user:pass@`）/ 带路径 / 非 443 端口 / 非法主机；EU 边缘可用 `api.eu.axiom.co`。信任面：token 只会发往该域，值由运维控制，等同凭据信任边界 |
| `AXIOM_LOG_LEVEL` | — | `warn` | 仅接受 `warn` / `error`（`info` 及任何其它值视为非法并 warn 回退 `warn`） |
| `AXIOM_FLUSH_INTERVAL_MS` | — | `5000` | 批量刷新间隔 |
| `AXIOM_BATCH_SIZE` | — | `50` | 单批上限 |
| `AXIOM_TIMEOUT_MS` | — | `5000` | 单次请求超时 |

前端不读取任何 Axiom 配置：运行详情接口按服务端设置返回 `axiomQuery`（未启用 / token 缺失时为 `null`），避免 `NUXT_PUBLIC_*` 无条件覆盖导致的「死按钮」。`axiomQuery` 内含 dataset 名称（APL 必需，非凭据）；token 从不下发。

## 5. 原子映射

| 原子 | 决策 | 主要交付面 |
|:--|:--|:--|
| M79.1 Axiom 配置闸门与发送器 | D1 / D2 | `server/utils/axiom.ts` + 单测 |
| M79.2 进程级日志转发 | D3 / D5 | Winston transport 接线、致命路径 flush、脱敏 + 单测 |
| M79.3 run / job 关联上下文 | D4 | logger 的 baseMeta / child 接口 + 3 个边界共 4 处注入点（编排 2 / 执行器 1 / 队列 1）+ 单测 |
| M79.4 运行详情查询入口 | D6 | `GET /api/runs/[id]` 增 `axiomQuery`（服务端自行构造查询片段）+ `run-detail-dialog` 按钮 + 服务端单测 + Playwright E2E + clipboard 纯函数单测 |
| M79.5 文档与部署接线 | D2 | `.env.full.example`、compose 白名单、configuration / deployment / platform-logging / tech-stack（zh+en） |
| M79.6 门禁与验证 | 全部 | 零出网 / 脱敏 / 批处理 / 失败隔离用例，构建与定向回归 |

## 6. 依赖与顺序

1. M79.1（闸门与发送器；独立）。
2. M79.2（依赖 M79.1；日志接线：transport 注册与致命路径 flush）。
3. M79.3（依赖 M79.2；logger 的 baseMeta / child 接口 + 3 个边界共 4 处注入点）。
4. M79.4（依赖 M79.1 的配置口径；查询片段构造 + 服务端接口 + 前端按钮）。
5. M79.5（依赖 M79.1 / M79.2 的最终 env 口径）。
6. M79.6（最后，汇总门禁证据）。

## 7. 测试与门禁

- M79.1：token / dataset 任一缺失零出网；配置后 URL / 头 / body 断言；非法 domain / level 回退。
- M79.2：默认只发 warn / error；脱敏矩阵（token / Authorization / URL 凭据 / cookie）；发送失败丢弃计数且不抛；`MemoryLogger` 不接入。
- M79.3：child meta 透传到 payload；run 失败 / worker 异常行可按 runId / jobId 检索。
- M79.4：服务端启用 / 未启用两态返回（`axiomQuery` 非空 / `null`）；前端仅在非空时渲染；复制内容含数据集与 runId；token 不下发；视觉基线不受影响（视觉环境未配置 Axiom）。
- M79.5：`gates:docs` / `check:docs` / `check:doc-governance` 全绿，zh / en 同源。
- M79.6：`pnpm --filter @dependfix/platform test`、`typecheck`、`pnpm --filter @dependfix/platform build`。

## 8. 风险与残余

- **成本**：只推 warn / error + 批量，避免日志量放大；数据集保留策略由 Axiom 侧配置，不在本阶段托管。
- **凭据面**：token 仅服务端 env，前端不读取任何 Axiom 配置（启用态由接口返回的 `axiomQuery` 表达）；日志 / 错误消息 / 单测快照均不得出现 token 原文；`AXIOM_DOMAIN` 可配意味着「token 发往该域」，属运维可控信任面，文档需显式说明。
- **ESM 与启动**：零新依赖、`fetch` 为运行时内置；发送完全异步，启动路径不 await 首次 flush。
- **噪声与环路**：发送器自身的 warn 带 `axiomTransport: true` 标记，不进入转发缓冲。
- **未证实边界**：Axiom 真实摄取在 CI 不触网（仅本地手工冒烟），AC 以 stub 断言为准；EU 边缘域名行为按官方文档，不做实机验证。
