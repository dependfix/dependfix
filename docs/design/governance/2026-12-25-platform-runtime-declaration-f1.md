# 平台运行时声明解析与失败归因（F1，2026-12-25）

> **状态**：已实现（2026-12-25，用户选择方案 I 后的 F1 两原子）；按 §7 拆分为可独立提交批次，本地提交、未 push / 未发布。**不创建阶段编号、不改 `todo.md` / 候选池**；未改目标仓库（momei / rss-image-download）、镜像 digest、仓库配置、`max-warnings`、GitHub 告警或 `AGENTS.md`。Review Gate 记录落盘于 `artifacts/review-gate/2026-12-25-platform-runtime-f1.md`。
>
> **依据**：[下一阶段规划评估 §6 用户裁定登记](./2026-12-25-next-stage-planning.md#_6-用户裁定登记-2026-12-25)（方案 I）；[平台侧反馈登记](./2026-12-22-platform-side-feedback.md) §2.1；[规划验收矩阵](./2026-12-25-next-stage-planning.md#_2-2-推荐候选详细矩阵) F1。

## 1. 目标与边界

平台实际运行时来自镜像固定工具链（Node 26.15.0 / pnpm 11.18.0），不按目标仓库声明切换。F1 先把「目标仓声明了什么、实际用了什么、为什么失败」讲清楚：

- 安全解析目标仓 `.nvmrc` / `engines.node` / `packageManager`，披露来源、回退与平台偏差；
- run 详情 / 日志 / 落库展示解析结果，安装 / 验证类失败区分「平台运行时偏差」与「目标仓失败」，声明未核实时输出 `unknown`（不臆断）；
- **不做**：安装 / 切换 / 下载其他运行时、改默认镜像 digest、改目标仓配置、改安全边界、替用户决定仓库修复；`sandbox` / `github-action` 执行器暂不采集运行时快照（`runtimeJson = NULL` → UI 不渲染，按「未记录」处理）。

## 2. 解析设计（纯函数，`apps/platform/server/utils/runtime-declaration.ts`）

**输入来源**：仅 `.nvmrc` 与 `package.json`（不含任意其他路径 / URL）。

| 声明 | 优先级 | 允许格式 | 非法 / 不支持时 |
|:--|:--|:--|:--|
| `.nvmrc` | Node 第 1 位 | 精确 semver（可带 `v` 前缀）；主版本 `26` / `26.x` 识别为 `range` | 记 `node-nvmrc-invalid` 并尝试 `engines.node` |
| `engines.node` | Node 第 2 位 | 精确 semver（可带 `v`）或白名单范围（`>=22.24.0 <27`、`^22 \|\| ^24`、`26.x`；字符白名单 + token 上限） | 记 `node-engines-invalid`，回退平台运行时 |
| `packageManager` | pnpm 唯一 | `pnpm@<精确 semver>`（可选 `+sha512.<hash>`）；npm / yarn / 缺失 / 非法 → 回退平台默认 | 记 `pnpm-package-manager-invalid`，回退平台默认 |

**安全约束**：不 eval / 不执行 / 不插值声明内容；非法输入只记固定 warning code，不回显原文；精确版本 / 范围统一长度上限（版本 ≤128 字符、范围 ≤128 字符）；范围只做语法白名单校验，不声称匹配；`package.json` 解析失败 / 非对象 / 超 512 KiB 只降级为 invalid，不崩溃；本地读取被安全策略拒绝（符号链接 / 非普通文件 / 超限 / 读取失败）映射为 `invalid`（`nvmrcRejected` / `packageJsonRejected`），不伪装成「无声明」。本地读取用 `lstat` + `O_NOFOLLOW` 打开 + `fstat` + 同 fd 有上限读取，消除检查后替换窗口。

**回退语义（F1 始终使用平台运行时）**：`fallback=false` 仅当精确声明与平台版本**相等**；精确声明不同 → `fallbackReason=not-preinstalled` + `deviation=true`；范围 → `non-exact-declaration`；缺失 → `no-declaration`；非法 → `invalid-declaration`；声明未读取 → `declarations-unavailable`；平台版本未知 → `runtime-unavailable`（不声称偏差）。

**声明采集（`apps/platform/server/services/runtime-declaration-probe.ts`）**：
- `fix` / `fix-and-pr`：clone 后从工作树读取两个固定文件；`lstat` 拒绝符号链接 / 非普通文件，大小上限 `.nvmrc` 4 KiB、`package.json` 512 KiB。
- `report-only`：通过只读 GitHub contents API 读取默认分支两个固定路径（`ref = defaultBranch`）；无 token 时不发匿名请求（`no-token`）；404 视为文件缺失；403 / 429 / 网络 / 非普通文件 / 超限 → `unavailable`（不落错误原文，不泄 token）。每次 contents 请求附带独立 5s `AbortSignal.timeout`（Octokit v22 不识别 `request.timeout`）；base64 长度粗判容忍 GitHub 换行，解码后仍以字节上限校验。`sandbox` 不采集。
- **平台版本探测**：Node 取 `process.versions.node`；pnpm 优先 `npm_config_user_agent`，否则 `execFile('pnpm', ['--version'])`（固定参数 + 清洗 env + 3s 超时）；仅缓存成功版本，失败 60s 后允许重试（不永久缓存 `null`）。
- **失败信号**：结构化安装 / 验证 category 直接命中；文本特征只对 `stage ∈ {fix, repair, verify}` 的引擎错误生效，报告 / 取源 / 平台执行错误文本不触发归因。

## 3. 失败归因（`attributeRuntimeFailure`）

仅当存在**安装 / 验证类失败信号**（引擎 category：`PRE_EXISTING_FAILURE`、`PRECONDITION_FAILED`、`VERIFICATION_FAILED/INCOMPLETE`、`LOCKFILE_*`、`RESOLVE_ERROR`，或错误文本命中 `gyp ERR!` / `node-gyp` / `prebuild-install` / `better-sqlite3` / `pnpm install` / `ERR_PNPM` / `--frozen-lockfile`）才产生归因；超时 / clone / 提交失败等不归因，`attribution=null`：

| 条件 | `attribution.kind` |
|:--|:--|
| 任一工具精确声明 ≠ 平台版本 | `platform-runtime-deviation`（`tools` 列出 node / pnpm） |
| node 与 pnpm 精确声明均可核实且与平台版本相等（`runtimeVersion !== null` + `fallback=false`） | `target-repo-failure` |
| 声明缺失 / 范围 / 非法 / 未读取 / 平台版本未知 / 仅一侧可核实 | `unknown`（不猜测） |

**momei 回放**（合成 fixture，`.nvmrc=26.13.1`、`engines.node=26.x`、`packageManager=pnpm@11.17.0`，平台 26.15.0 / 11.18.0）：`source=nvmrc/packageManager`、`deviation=true`、归因 `platform-runtime-deviation tools=node,pnpm`。**rss-image-download** 声明未核实：回放为无声明 / 未读取 → `unknown`，不臆断平台偏差、不声称已修复。真实目标仓复验本轮未执行，标未验证。

## 4. 日志 / 落库 / 展示

- **日志**：容器执行器在 MemoryLogger 写入 `[runtime] node runtime=… declared=… source=… kind=… fallback=… deviation=…; pnpm …; declarations=ok|unavailable`；失败时追加 `[runtime] failure-attribution=<kind> tools=… reason=…`，随现有 `logsJson` 落库 / 导出。
- **落库**：`ScanRun.runtimeJson`（迁移 `3900000000000-AddScanRunRuntimeDiagnostics`，可空 text，幂等 + 前缀感知）；复用 run 时清空由本次执行重新写入；旧行 / action / sandbox 保持 `NULL`。
- **API / UI**：`GET /api/runs/[id]` 详情新增 `runtime`（解析失败 / 旧数据为 `null`）；运行详情弹窗新增「运行时解析」区块（`run-runtime-summary.vue`），显示 Node / pnpm 实际版本、声明 / 来源、回退 / 平台偏差标签与失败归因；`/api/v1` 公开字段与引擎报告契约未改动。
- **不改变**：默认镜像 digest、执行器模式判断、`max-warnings`、目标仓配置、凭据传递面、告警 / PR / 发布行为。

## 5. 测试与验证

- 单测：`server/utils/runtime-declaration.test.ts`（合法 / 缺失 / 范围 / 无效与恶意输入 / 优先级 / 回退 / 归因矩阵 / 快照解析 fail-closed）；`server/services/runtime-declaration-probe.test.ts`（本地固定路径 / 符号链接 / 超限 / 远端 contents 只读、404、403、大小、无 token 零请求）；`server/services/executor/container-executor-runtime.test.ts`（report-only 远端 / 无读取器回退 / fix 本地读取 + 日志归因）；`server/services/scan-orchestrator-runtime.test.ts`（runtime → `runtimeJson` 落库）；迁移单测；`server/api/runs/[id].get.test.ts`（详情返回 runtime）。
- 门禁：见本轮 Review Gate 记录 `artifacts/review-gate/2026-12-25-platform-runtime-f1.md` 与最终交付说明（`lint:check`、`typecheck`、定向 / 相关测试、`build`、文档门禁 / i18n 检查）。

## 6. 未覆盖与残余

- 真实 momei / rss-image-download 平台 run 复验未执行（无新回执 / 未触达生产）；仅以合成 fixture 回放，真实证据保持「未验证」。
- `sandbox` / `github-action` 不采集运行时快照；`sandbox` 镜像若被仓库自定义，其实际运行时也未探测。
- 范围声明（如 `engines.node=26.x`）不做完整 semver 求解，只识别为范围不臆断一致 / 偏差；如需范围判定另案。
- F2（告警状态探测）、F3（长耗时披露）、S1 / S2 安全治理均未在本轮实施；方案 I 其余待裁定项与边界未变。

## 7. 提交拆分（任务粒度 ≤10 文件 / ≤800 行）

按 [规划规范 §1.1](../../standards/planning.md) 任务粒度约束（实际 diff 25 文件 / ~2200 行，超过上限）拆为 7 个可独立验证的本地提交批次，均不 push：

| 批次 | 提交内容（文件） | 独立验收 |
|:--|:--|:--|
| C1 | `server/utils/runtime-declaration.ts`（纯解析 / 归因） | `lint:check` / `typecheck`；导出符号可编译 |
| C2 | `server/utils/runtime-declaration.test.ts` | 解析 / 归因单测全部通过（含 runtime-unavailable / 单侧未知 / 阶段过滤 / 长度上限 / 拒绝文件） |
| C3 | `server/services/runtime-declaration-probe.ts` + `.test.ts` + `executor/types.ts` | 本地安全读取 / 远端 contents / 超时信号 / pnpm 探测重试单测通过 |
| C4 | `server/services/executor/container-executor.ts` + `container-executor-runtime.test.ts` | report-only 注入读取、fix 本地读取、日志 + 归因接线；既有容器执行器测试通过 |
| C5 | `scan-orchestrator.service.ts` + `scan-orchestrator-runtime.test.ts`、`entities/scan-run.ts`、迁移 `3900000000000-AddScanRunRuntimeDiagnostics` + 测试、`database/index.ts`、`services/view/runs.ts`、`api/runs/[id].get.test.ts` | 迁移幂等 / 前缀；runtime → `runtimeJson` 落库；详情 API 返回 runtime |
| C6 | `app/components/run-runtime-summary.vue`、`run-detail-dialog.vue`、`i18n/locales/{zh-CN,en-US}.json`、`tests/e2e/alerts-sidebar.e2e.test.ts` | i18n / css / build；`alerts-sidebar` e2e（真实浏览器）通过 |
| C7 | `docs/design/governance/2026-12-25-platform-runtime-declaration-f1.md`、`2026-12-25-next-stage-planning.md`、`design/governance/index.md`、`docs/guide/contract-freeze.md`、`docs/i18n/en-US/design/mirror-manifest.md` | `gates:docs`（23 项）通过 |

说明：C1/C2、C3/C4 拆开是因为实现 + 测试合计超过单批 800 行；除文档外所有批次按代码依赖顺序落地，最终 HEAD 与 Review Gate 审查树一致。
