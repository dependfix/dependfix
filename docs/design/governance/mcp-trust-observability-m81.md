# MCP 可信与运行观测收口设计（M81 设计稿）

> 状态：✅ 已归档（2026-12-16；M81 六原子全部闭环，阶段正文见 [todo 归档分片](../../plan/archive/todo-archive-phases-m81.md) / [roadmap 归档分片](../../plan/archive/roadmap-phases-m81.md)）
> 来源：backlog 4 条候选（2026-12-14 登记）+ Runtime Surface Weekly run `49318978690` 失败 + 用户 2026-12-15 决策「A 可信与可观测收口 + 运行面安全基座并入」
> 范围：MCP 本地执行工作目录隔离、MCP `history` 状态与失败字段、验证失败日志摘要、引擎跳过计数按告警级收敛、运行镜像 Node 安全基座
> 关联：[mcp-server.md](./mcp-server.md)（§2.1 能力面 / §4.2 `run_scan` 口径）、[platform-public-api.md](./platform-public-api.md)（§6.4 日志 digest 契约）、[override-protect-policy.md](./override-protect-policy.md)、[run-failure-taxonomy.md](./run-failure-taxonomy.md)、[runtime-surface-weekly-scan.md](./runtime-surface-weekly-scan.md)

## 1. 背景与目标

M81 收口两类问题：

1. **MCP 本地执行可信度**：`run_scan` 的 fix / fix-and-pr 当前以 `process.cwd()` 为 `workDir`，在 MCP 启动目录直接安装 / 修复 / 验证，会污染用户工作区或误改其它仓库；`history` 的 platform 输出缺少失败字段，远程巡检只能看到「运行过」而看不出失败原因；验证失败仅在 error 动作里带摘要，warn 日志与平台日志 digest 只有命令级结论；同包多条 advisory 命中受保护 / peer-only / 多版本 override 时，跳过计数只记 1 条，导致巡检出现「未解释的未修复」。
2. **运行面安全基座**：平台运行镜像固定 Node 26.13.1，低于 2026-12-07 安全发布 26.15.0，Runtime Surface Weekly 报 high finding。

目标：在不改变既有 report-only 语义、旧客户端字段兼容、脱敏 / 长度上限与保护策略判定的前提下，让 MCP 本地执行隔离可清理、远程巡检可读、验证失败可区分「目标仓库真实红」与「环境差异」、跳过计数与告警级 `alertsUnfixed` 同口径；同时把运行镜像与构建期门禁抬到 26 线安全基线。

## 2. 范围与非目标

**范围**：`apps/platform/Dockerfile` 与构建期 Node 门禁；`packages/mcp` 的 `run_scan` / `history`；`packages/engine` 的验证失败 warn 与跳过计数四处；`apps/platform/shared/log-digest.ts` 仅测试与必要的模板归一校验；相关 zh / en 文档与设计稿。

**非目标**：

- 不实现 MCP remote execute / 写端点，不改 `fix_dependency` 的 `workDir` 参数语义。
- 不改 report-only 的扫描路径与耗时行为；不向目标仓库额外写入。
- 不新增平台 `/api/v1` 字段清单项，不改本地 `history` 输出语义。
- 不保留完整 stdout / stderr，不改 RunResult / summaryJson schema，不引入 AI 日志研判，不改 logsJson 采集与丢弃逻辑。
- 不改保护策略判定本身（`matchesOverrideProtect`）、不改跳过原因枚举、不改家族 / 多版本语义。
- 不改 `package.json` engines / `AGENTS.md` 声明基线（D5，由 M82.6 承接）。
- 不展开 B「人类文档分层 P1」（由 M82.2-M82.4 承接）。

## 3. 行为契约

### 3.1 运行面 Node 基座与构建期门禁（M81.2）

- 平台运行镜像基座固定为 `docker.io/library/node:26.15.0-alpine@sha256:<manifest list digest>`，digest 覆盖 `linux/amd64` + `linux/arm64`（2026-12-18 起回归 `caomeiyouren/alpine-nodejs:26.15.0-alpine3.23`，现行见 [platform-image-variants.md §3.3](./platform-image-variants.md#_3-3-基座回归与-npm-保留-2026-12-18)）。
- 构建期 `check-node-version.mjs --min-line=26` 按 26 线基线 `26.15.0` 断言（低于即 fail build）；22 / 24 线基线不动。失败提示与镜像冒烟注释同步 2026-12 安全发布公告。
- `deployment` 中英文镜像 tag 与 Dockerfile 一致；`check:runtime-surface` 无 finding 后回填周检 run 回执。现有回执已闭环（Runtime Surface Weekly run `49484740220` success，Node v26.15.0 / Alpine 3.25.0，无 finding），回退 M81.2 时须同步撤销该回执。

### 3.2 MCP `run_scan` 工作目录隔离（M81.3）

- **触发面**：仅 local profile 的 `fix` / `fix-and-pr`；`report-only` 不 clone、不改变既有行为与耗时。
- **隔离生命周期**：在 `os.tmpdir()` 下 `mkdtemp` 创建 `dependfix-mcp-*` 临时目录 → 以 GitHub token 浅克隆目标仓库到该目录（分支取仓库默认分支，depth 1）→ `DependfixApp` 的 `workDir` 指向隔离目录 → 运行结束（成功 / 失败 / 异常）在 `finally` 彻底清理临时目录。

| 步骤 | 行为 | 失败形态 |
|:--|:--|:--|
| 1 准备目录 | `mkdtemp(join(os.tmpdir(), 'dependfix-mcp-'))` | 目录创建失败 → `ok: false` 结构化错误，无残留 |
| 2 克隆 | 浅克隆 `owner/repo` 默认分支，复用 `GITHUB_TOKEN`；超时受既有命令超时约束 | 仓库不可达 / 克隆失败 / 超时 → 脱敏错误并清理目录 |
| 3 执行 | `DependfixApp({ workDir: 隔离目录, reportOutputDir: 既有配置 })` | 运行异常 → 走既有 `toToolError`，仍清理目录 |
| 4 清理 | `finally` 递归移除临时目录（含 `.git` 与安装产物） | 清理失败不掩盖步骤 2 / 3 的原始错误 |

- **变更边界**：安装、修复、验证、变更文件与 `.gitignore` 收尾均只作用于隔离目录；MCP 启动目录不产生仓库文件写入（报告仍按 `DEPENDFIX_MCP_REPORT_DIR` 或默认 `./dependfix-reports` 输出）。`reportOutputDir` 继续遵循既有配置，不写入隔离仓库。`fix` 模式本地提交随临时目录清理丢弃，持久交付使用 `fix-and-pr`。
- **凭据与错误**：复用 `GITHUB_TOKEN`，凭据经 git 环境配置（GitHub 主机作用域 `http.https://github.com/.extraheader`，不写入 clone URL 或命令行参数，与平台执行器既有约定一致）注入，不进日志或错误文本；交付类 git 命令（push / ls-remote）由引擎以同一 `config.githubToken` 凭据环境注入，仅作用于 GitHub origin，不写入 `.git/config`、不暴露给目标仓库安装 / 验证脚本；GitHub App 的 Octokit 托管占位 token 不注入 git 凭据。克隆失败、仓库不可达、缺 token 返回 `{ ok: false, error }` 结构化错误（脱敏），并保证临时目录清理；单测覆盖失败错误文本脱敏与清理。
- **跨平台**：路径用 `os.tmpdir()` + `mkdtemp` 拼接，不假设 POSIX 分隔符；清理失败不掩盖主错误。
- **不变量**：不新增 `work_dir` 显式参数（D1）；不写入目标仓库（PR 仅按 `fix-and-pr` 既有交付链）；旧调用签名与返回结构不变。

### 3.3 MCP `history` 状态与失败字段（M81.4）

- remote（platform）`history` 的每条 run 增加四个可选字段：`status`、`failureCode`、`failureStage`、`failureKind`，取值对齐平台 `/api/v1/runs`。

| 字段 | 平台类型 / 取值 | 缺失或 `null` 时 |
|:--|:--|:--|
| `status` | `pending / running / completed / failed / dispatched / degraded` | `undefined`（JSON 省略） |
| `failureCode` | 归一化码字符串（如 `clone_timeout`、`engine_delivery_failed`） | `undefined`（JSON 省略） |
| `failureStage` | `source / clone / install / fix / verify / deliver / runtime / cleanup / unknown` | `undefined`（JSON 省略） |
| `failureKind` | `transient / deterministic / unknown` | `undefined`（JSON 省略） |

- 缺字段或 `null` 一律映射为 `undefined`（JSON 序列化省略），不映射 `null`、不报错（D2）；旧平台不返回这些字段时行为退化为现有输出。
- local 后端输出字段与既有行为不变；平台 v1 字段清单与四字段取值不改；旧客户端忽略新增可选字段。

### 3.4 验证失败日志摘要与失败用例（M81.5）

- `pre-existing` 与 `environment-limited` 两处验证失败 warn 日志在保留原前缀的前提下追加 `formatVerificationError` 摘要（`exit code N` 或超时说明 + 截断后的 stdout / stderr 尾部）。
- 摘要复用既有清洗链（`sanitizeString` / 执行层脱敏），并按 UTF-8 字节截断到不超过 1.5 KB（为 warn 前缀留余量，低于 log-digest 单条 2 KB 上限，D3）；不得泄露 token / URL 内嵌凭据。
- 平台 grouped / raw digest 的 `sample` 随日志文本携带首个失败用例名或退出码，不再只有命令级 warning；摘要长度不得导致 `errorTruncated` 误置为 true。
- 现有日志 digest 契约测试不回归；不保留完整输出。

| 落点 | 当前日志 | 目标日志 |
|:--|:--|:--|
| `verify-project.ts` pre-existing 分支 | 只含命令与豁免原因 | 保留前缀 + `— ${error}` 摘要（含退出码 / 输出尾部） |
| `verify-project.ts` environment-limited 分支 | 只含超时 / OOM / 终止未确认说明 | 保留前缀 + `— ${error}` 摘要 |
| 平台 digest grouped | `sample` 仅命令级 warning | `sample` 含首个失败用例名或退出码（清洗后截断） |
| 平台 digest raw | 清洗后日志文本 | 同清洗通道，摘要不超过 1.5 KB |

### 3.5 跳过计数按告警级收敛（M81.6）

- 同包多条 advisory 命中受保护（override-protect / 家族锁步）、peer-only 或多版本 override 保护时，`alertsSkipped` 与 `alertsSkippedByReason` 均按同包相关告警数累加；`recordSkippedAlerts` 明细逐条记录对应告警，不再只代表 1 条。
- 计数同源不变量：`alertsUnfixed <= alertsSkipped + alertsTruncated`，且 `sum(alertsSkippedByReason) === alertsSkipped`。单告警既有行为不变。
- 四处接线：`override-protect.ts` 的 `handleOverrideProtection` 支持数量（调用方传入同包相关告警数）；`family-upgrade.ts` 的 `blockedAttempt`；`upgrade-alert.ts` 的 override-protected / peer-only 分支；`repo-fix.ts` 的多版本 override 保护循环（按 `packageAlerts` 累加并补明细）。

| 接线点 | 当前计数 | 目标计数 |
|:--|:--|:--|
| `override-protect.ts` `handleOverrideProtection` | `addSkipped(..., 'override-protected')` 恒 1 | 接收 count；override / versioned-override 调用方传同包相关告警数 |
| `family-upgrade.ts` `blockedAttempt` | `addSkipped` 1 + `recordSkippedAlerts([alert])` | 同包相关告警数 + 逐条明细 |
| `upgrade-alert.ts` override-protected / peer-only | 恒 1 + 单 alert | 同受保护 / peer-only 的同包相关告警数 + 逐条明细 |
| `repo-fix.ts` 多版本 override 保护循环 | 按首个触发 alert 记 1 | 按 `packageAlerts` 累加并补逐条明细 |

- 同包相关告警集合按 `packageName` 收集（与 mixed-instance 同形）；`family-upgrade` / `upgrade-alert` 须先确认同包多 advisory 是否同受保护再定计数，仅触发告警受保护时按 1 计（D4）。
- 不改 group 路径既有的 mixed-instance / cross-major 修复行为与保护策略判定。

## 4. 设计决策

| 决策 | 结论（默认值，执行期确认或调整并留痕） | 理由 / 边界 |
|:--|:--|:--|
| D1（M81.3） | fix / fix-and-pr 自动 `mkdtemp` clone 目标仓库，report-only 不 clone；不额外暴露显式 `work_dir` 参数（留作可选） | 隔离默认生效，避免调用方遗漏；新增参数扩大本地执行面，本期不引入 |
| D2（M81.4） | history 缺失字段映射为 `undefined`（JSON 省略），不映射 `null` | 保持旧客户端兼容与「字段缺失」语义一致；不把缺失伪装成空值 |
| D3（M81.5） | 复用 `formatVerificationError` / `summarizeVerificationOutput`；按 UTF-8 字节截断到 ≤1.5 KB（留前缀余量，低于 log-digest 单条 2 KB 上限），必要时调整截断 helper | 复用既有格式与脱敏链，避免双份实现；长度余量防止 `errorTruncated` 误置 |
| D4（M81.6） | 同包相关告警集合按 `packageName` 收集（与 mixed-instance 同形）；`family-upgrade` / `upgrade-alert` 先确认同包多 advisory 是否同受保护再定计数 | 避免把未受保护的告警误计为跳过；单告警路径保持原行为 |
| D5（M81.2） | 仅抬运行镜像与构建期门禁（26 线 26.15.0，22 / 24 线基线不动）并同步 deployment 文档；engines / AGENTS / 用户文档声明基线不在本阶段（由 M82.6 承接，破坏性变更需用户确认） | 本周检 finding 只覆盖运行镜像；声明面变更属破坏性变更，需单独决策 |

## 5. 原子映射与依赖顺序

| 原子 | 决策 / 契约 | 主要交付面 |
|:--|:--|:--|
| M81.1 设计稿与接口契约 | 全部 | 本设计稿 + 治理索引 + en 设计镜像清单 |
| M81.2 运行镜像 Node 基座抬升 | 3.1 / D5 | Dockerfile、check-node-version 脚本与单测、smoke-test、deployment zh / en |
| M81.4 MCP history 状态与失败字段 | 3.3 / D2 | `packages/mcp/src/tools/history.ts` 与测试、remote-backend 测试、README（按需） |
| M81.6 跳过计数按告警级收敛 | 3.5 / D4 | `override-protect.ts`、`family-upgrade.ts`、`upgrade-alert.ts`、`repo-fix.ts` 与测试 |
| M81.3 MCP run_scan 工作目录隔离 | 3.2 / D1 | `run-scan.ts`、新增 clone helper、测试、文档指针 |
| M81.5 验证失败日志摘要与失败用例 | 3.4 / D3 | `verify-project.ts`、verification-runner helper、`log-digest.ts` 相关测试、platform 测试 |

执行顺序：M81.1 → M81.2 → M81.4 → M81.6 → M81.3 → M81.5（M81.1 冻结契约；M81.2 先清周检 finding；M81.3 克隆面较大，M81.5 跨引擎 / 平台最后）。

## 6. 边界、不变量与回滚

**不变量**：

1. report-only 不 clone、不写盘、不改变既有行为；M81.3 只影响 fix / fix-and-pr。
2. 旧客户端字段兼容：M81.4 只新增可选字段，不改现有键与本地后端输出。
3. 脱敏与长度上限：M81.5 摘要复用既有清洗链且不超过 1.5 KB，日志 digest 仍按 2 KB / 64 KB / 200 组上限收敛。
4. 保护策略不变：M81.6 只改计数与明细，不改 `matchesOverrideProtect` 判定与跳过原因枚举；`sum(alertsSkippedByReason) === alertsSkipped`。
5. 运行面基线只抬 26 线：22 / 24 线基线、engines、用户文档支持面不变。

**回滚**：各原子独立可回滚。M81.3 失败时临时目录已在 `finally` 清理，不遗留目标仓库改动；M81.4 字段可选，回退实现即回到旧输出；M81.5 只追加日志文本，回退不影响 schema；M81.6 回退需恢复计数与明细同源关系；M81.2 回退 Dockerfile 与门禁会恢复周检 finding，需同步撤销周检回执。

## 7. 验证矩阵

| 原子 | 定向验证 | 门禁 / 构建 |
|:--|:--|:--|
| M81.1 | 设计稿行数 ≤400、索引与镜像清单登记一致 | `pnpm run gates:docs`、`lint:md:check` |
| M81.2 | `check-node-version` 单测（26.13.1 拒绝 / 26.15.0 通过）、smoke-test 断言 | `pnpm run check:docs`、Docker 构建 / runtime-surface 回执 |
| M81.4 | history 四字段齐全 / 缺字段 / null 降级 / local 不变；`pnpm --filter @dependfix/mcp test` | `pnpm run lint:check`、`pnpm typecheck` |
| M81.6 | 四处多 advisory 形态与单 advisory 回归；`pnpm --filter @dependfix/engine test`（定向） | `pnpm run lint:check`、`pnpm typecheck` |
| M81.3 | clone / 清理 / 失败结构化错误 / report-only 不变；`pnpm --filter @dependfix/mcp test` | `pnpm run lint:check`、`pnpm typecheck`、`pnpm -r build`（引擎对外部） |
| M81.5 | 引擎 warn 摘要 / 脱敏 / 截断单测；平台 digest 断言与 `errorTruncated` 不误置 | `pnpm --filter @dependfix/engine test`（定向）、platform 相关测试、`lint:check`、`typecheck` |

## 8. 文档与残余风险

**同步面**：`mcp-server.md`（§4.2 工作目录口径、`history` 输出字段说明）、`docs/guide/deployment.md` 与 en-US 镜像（M81.2 镜像 tag）、`packages/mcp/README.md` / `README.en-US.md`（必要时）、`run-failure-taxonomy.md`（若失败字段消费口径需补充）、`api-v1.md` 不改（四字段已在平台字段清单）。

**残余风险**：

- 克隆成本与凭据面：每次 fix / fix-and-pr 增加一次浅克隆；凭据经 git 环境配置注入且不写入 clone URL，错误文本需脱敏；临时目录清理失败属 best-effort。
- 日志摘要可能放大日志条数但受 1.5 KB 上限约束；摘要内容依赖失败命令输出质量，首个失败用例名解析不保证所有测试框架都命中。
- 同包多 advisory 是否同受保护需在 D4 实证；未证实前按保守口径只计触发告警。
- 运行面周检回执已由 run `49484740220` 闭环；回退 M81.2 时 finding 会复现，须同步撤销回执。
