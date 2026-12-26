# F2 告警状态探测与报告口径校正（M88.1，2026-12-26）

> **状态**：已实现（2026-12-26，M88.1 F2）；本地提交，未 push / 未发布。仅只读探测与报告 / UI 口径校正；**不修改 GitHub 告警状态（不 dismiss / 不忽略 / 不开设置）**，不改 `security.md §5.9` / 豁免 v0.1 边界、不改凭据权限或认证守卫、不改目标仓库。

## 1. 目标与背景

旧实现把 GitHub 403 的 `"Dependabot alerts are disabled for this repository"` 直接显示为「未开启（非 token 权限问题）」；express-template 历史 run `68a1d3a26d8013d3` 实际 alerts 已开启、open 0，造成误报。F2 用只读探测把「实际启用状态 / token 权限 / 未配置 / 未知 / 历史快照」分开，并展示探测时间与来源。

## 2. 状态模型与只读探测

| 状态 | 判定 | 日志 / 报告语义 |
|:--|:--|:--|
| `enabled` | Dependabot 403 后 `GET /repos/{owner}/{repo}/vulnerability-alerts` 返回 204/200 | 不按未开启处理；提示可能为 token 权限 / API 差异 |
| `disabled` | 探测端点返回 404（或非 Dependabot 源沿用 403 文案） | 确认未开启（保留开启指引） |
| `permission-denied` | 探测端点返回 401/403 | 无法确认启用状态，不写未开启定论 |
| `not-configured` | 无可用 token（`alertsToken` / `githubToken` 均为空） | 未配置，无法探测 |
| `unknown` | 探测网络 / 5xx / 未知错误 | 无法确认，不写未开启定论 |
| `historical` | 旧 `alertsDisabled` 记录缺 `status` / `probedAt` / `probeSource` | 平台 UI 按历史快照提示，不作为当前「未开启」 |

- 只读端点：`GET /repos/{owner}/{repo}/vulnerability-alerts`（5s AbortSignal 超时）；只读，不调用任何写 API、不修改仓库设置。
- 记录字段：`AlertsDisabledRecord` 新增可选 `status` / `probedAt` / `probeSource`；旧数据兼容缺省。
- 日志：按状态输出 `probedAt` / `probeSource` 与状态化文案；只有 `disabled` 显示「未开启」。
- `reposWithAlertsDisabled` 仅统计 `status` 缺省或 `disabled` 的唯一仓库；`enabled` / `permission-denied` / `not-configured` / `unknown` 不伪装为未开启。

## 3. 报告 / 平台 / UI

- Core Markdown 报告：`## Alert Status` 表格列 `Repository / Source / Status / Probed At / Probe Source / Message`；旧记录 status 缺省显示 `historical`。
- 平台 summary 快照：`summaryJson.alertsStatus[]`（`repository / source / status / probedAt / probeSource`，最多 20 条；不落原始 message）。
- 运行详情：`run-alert-status.vue` 展示状态标签、探测时间、来源；旧 run 仅有 `reposWithAlertsDisabled > 0` 且无 `alertsStatus` 时只显示历史快照提示，不当作当前未开启；同步 zh-CN / en-US 文案。
- 未改动：DB 列、鉴权、`/api/v1` 字段、发布 / 豁免 / 告警处置边界。

## 4. 验收与测试证据

- 单测：`packages/engine/src/github/alerts-status.test.ts`（状态分类 204/404/401/403/无 token/网络错误/非 Dependabot）；`repo-alerts.test.ts`（403→探测 disabled / enabled / permission-denied，日志与状态记录）；`result-assembly.test.ts`（只计 confirmed disabled / legacy）；`packages/core/src/report/report-markdown.test.ts`（Alert Status 列与 historical）；`apps/platform/server/utils/run-summary-snapshot.test.ts`（alertsStatus 快照不含原始 message）。
- UI：`apps/platform/tests/e2e/alerts-sidebar.e2e.test.ts` 增加告警状态区块断言；真实浏览器证据见运行回执 / `artifacts/audits/`。
- 门禁：`lint:check` / `typecheck` / 定向与全量相关测试 / `build` / `gates:docs`（最终结果见交付回执）。

## 5. 残余与边界

- 真实 express-template 平台 run 复验未执行（无新回执）；以合成 nock / UI fixture 验证，旧 run 仅按历史快照展示，不伪造实仓结论。
- 仅 Dependabot 有独立只读状态探测端点；Code Scanning / Code Quality 沿用 403 文案分类并标 `github-403-message`。
- 不做自动修复 / 告警 dismiss / 忽略；S1/S2 未在本阶段实施。
