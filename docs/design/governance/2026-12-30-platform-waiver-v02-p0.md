# 平台 v0.2 告警豁免 P0 实现记录（2026-12-30）

> **状态**：已完成 P0 实现并推送（提交 `fc6d38f4..b7b7e49c`，随 `b7b7e49c` 进入 `origin/master`；未发布 / 未触发 release / 未打 tag）。范围：engine `waivers` 共享核心、告警模型 / fetcher 字段与 open+dismissed 只读快照、app `waiverMode=report` 的 v0.2 报告口径、平台受控 opt-in 与 Action 透传。**默认行为不变**（`waiverMode=off`、Code Scanning 默认关闭）；P1 持久化 / API / UI / 通知与验证预算夹取见 [P1 实现记录](./2026-12-30-platform-waiver-v02-p1.md)，P2 `enforce` / 中心策略 / 审计未实现。

## 1. P0 实现映射

| 范围 | 实现落点 | 语义 / 边界 |
|:--|:--|:--|
| 共享核心 | `packages/engine/src/waivers/read.ts`、`validate-v02.ts`、`matcher.ts`、`observe.ts`；`gate/repo-v1-file.ts` / `gate/observe.ts` 保留薄兼容出口 | `readWaiverFile` 按 `schemaVersion` 分派：1 保持 v0.1 Dependabot-only（拒绝 Code Scanning 字段）；2 支持 Dependabot + Code Scanning 混合条目。`evaluateRepoV1Entries` 统一 gate / app 的 open-dismissed category 绑定、ruleId+location 精确匹配、过期 / 复审 / 重复 / unused / reExposed 统计；`evaluateTestOnlyObserve` 固定内置（critical / unknown 永不 observe）；文件安全读取 / fail-closed 语义不变，无写 API |
| 告警模型 / fetcher | `packages/core/src/alerts/index.ts`；`packages/engine/src/github/{dependabot,code-scanning}-fetcher.ts` | `NormalizedSecurityAlert` 新增可选 `state` / `dismissedReason` / `classifications` / `locationPath`；Dependabot 映射 state + dismissed_reason；Code Scanning 映射 state + dismissed_reason + location + `most_recent_instance.classifications`。默认仍只拉 open；Code Scanning 默认关闭，仅显式 opt-in |
| open+dismissed 只读快照 | `packages/engine/src/app/repo-alerts.ts`（`fetchWaiverAlertSnapshot`）；`repo-report.ts` / `repo-fix.ts` 接线 | 仅 `waiverMode=report` 且 `github-dependabot` 源时补拉 Dependabot dismissed，Code Scanning opt-in 时补拉其 dismissed；结果单独传给 waiver 评估，不修改 / 不污染修复用 open 告警集；失败按既有 per-source 语义隔离并记录错误；`off` 不发额外请求 |
| app report / summary | `packages/engine/src/waivers/evaluate.ts`、`app.ts`、`remote.ts`；`packages/core/src/report/{waivers,run-summary,waivers-section}.ts`；`app/repo-report.ts`、`repo-fix.ts`、`result-assembly.ts` | report 模式支持 v2 文件并输出与 gate 对齐的字段：`dismissedAlertsRaw` / `observedAlerts` / `observedOutOfScope`（summary），`WaiverReport.observed`、`WaiverMatchRecord` 的 `source` / `state` / `ruleId` / `locationPath`；Markdown 同步 Observed 表与 v0.2 匹配列。不剔除引擎告警 / 不改修复 / PR；2026-12-31 起平台 report-only 通过 `remote.ts`（GitHub Contents API，workDir 优先）只读加载豁免文件，通知/周报按 `disposition=waived` 抑制（`observed` 保留）；`off` 输出不变；v1 字段与语义兼容 |
| 配置 / Action | `action.yml` 新增 `waiver-mode` input 并透传给 CLI；`packages/cli/src/cli/index.ts` 帮助文案更新 | `waiverMode` 仍只有 `off` / `report`（`enforce` 继续被配置校验与 CLI 拒绝）；`.github/dependfix.yml` 仍不能自开 waiver / 模式 |
| 平台受控接通 | `apps/platform/server/utils/platform-waiver-config.ts`；`scan-orchestrator.service.ts` / `sandbox-executor.ts` / `action-trigger-executor.ts` | 平台级 env（默认关闭）：`DEPENDFIX_PLATFORM_WAIVER_MODE`（兼容 `DEPENDFIX_WAIVER_MODE`，仅 `off` / `report`；`enforce` / 非法值 fail-closed 回退 `off` 并告警）、`DEPENDFIX_PLATFORM_CODE_SCANNING`（兼容 `DEPENDFIX_CODE_SCANNING`，仅 `true` / `1` 显式 opt-in）。不新增 DB / API / UI 配置写入；凭据 token 需具备 `security-events: read`（fine-grained 的 Code scanning alerts: read），不硬编码 secret；Action 执行器透传 `code-scanning` / `waiver-mode` inputs |

## 2. 口径与不变量

- **gate / app 单一匹配实现**：gate 与 app 均映射为 `WaiverAlertView` 后调用 `evaluateRepoV1Entries`；不再各自维护一套匹配逻辑，避免 observe / dismissed / 过期语义漂移。
- **状态与 category 绑定**：open 仅 `no-fix` / `mitigated` / `hard-fix` / `accepted-risk`（app 与受控 gate release 共用白名单；2026-12-31 起 release 允许 `mitigated` / `accepted-risk`），dismissed 仅 `false-positive`；Critical 永不匹配、永不 observe。`no-fix` 仅无可用补丁时匹配（见 v0.2 规范 §4）。
- **test-only observe 非豁免**：不写入豁免文件、不计入 `alertsWaived` / 豁免条目，独立披露 `observedAlerts` / `observedOutOfScope` 与 `obs basis / reason`；规则固定内置，不可由仓库配置 / 豁免文件 / env 放宽。
- **默认不变**：`waiverMode=off` 不读文件、不补拉 dismissed、不输出 waiver 字段；平台未配置 env 时 `waiverMode=off`、`codeScanningEnabled=false`；前端 / DB / 通知 / API v1 均未改动。
- **快照隔离**：waiver 评估使用 open+dismissed 合并视图；`ctx.allAlerts`、修复 / 配额 / 报告告警列表仍仅基于 open 告警集。

## 3. 测试与验证

- 新增 / 更新：`waivers/v02.test.ts`（v2 混合、Code Scanning open/dismissed 绑定、observe、v1 隔离、invalid fail-closed）、`read.test.ts` / `app.test.ts`（schemaVersion 2 与 v3 负例）、`repo-alerts.test.ts`（off 不请求 / dismissed 快照 / opt-in / 失败隔离）、fetcher 测试（state / dismissedReason / classifications / locationPath）、平台 `platform-waiver-config.test.ts`、orchestrator / action / sandbox 透传测试。
- 验证命令：定向 Vitest、`pnpm run lint:check`、`pnpm run typecheck`、`pnpm run build`、`pnpm run test`、`pnpm run gates:docs`；独立 Review Gate（含安全视角）见本地 `artifacts/review-gate/` 与回执。

## 4. 残余 / 待后续授权

- **P1（已由 2026-12-30 P1 记录实现，见 [P1 实现记录](./2026-12-30-platform-waiver-v02-p1.md)）**：`ScanResult` 持久化列与多后端迁移、scan reconcile 写入、API / API v1 白名单、alerts / run 详情 UI、i18n、通知 / 周报口径（2026-12-30 初版 report 保持现状；2026-12-31 起 report 抑制 `waived`，见 P1 记录 §6）。
- **P2（未做）**：`waiverMode=enforce`（管理员 / 组织授权、`AuditEvent`、配额、中心策略只可收紧、修复/PR 排除；2026-12-31 已实现 report 模式通知/周报 `waived` 抑制）、逐仓迁移与 legacy 退场。
- **待裁定**：平台 Code Scanning 启用范围与凭据权限模型、平台 `waiverMode` 配置粒度 / 默认、report 模式通知语义、enforce 授权 / 审计 / 配额载体、`action.yml` 是否随发版更新消费者 workflow、P0/P1/P2 实施顺序。
- 未执行真实 GitHub API 在线扫描 / 未读取 `.env` 或真实 secret；未修改目标仓库。
