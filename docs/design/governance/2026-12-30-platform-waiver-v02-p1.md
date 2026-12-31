# 平台 v0.2 告警豁免 P1 与验证预算夹取实现记录（2026-12-30）

> **状态**：已完成 **P1a（DB/API）+ P1b（UI/i18n/通知）+ 验证预算夹取** 并收口（实现提交 `84cb1e81..3663163f` 共 13 个，随 2026-12-30 收口提交推送 `origin/master`；未发布 / 未触发 release / 未打 tag）。`report` / `off` 的引擎预览语义保持不变（2026-12-31 起 report 模式通知/周报抑制 `waived`，见 §6）；**未实现** P2 `enforce` / 中心策略 / 审计 / 配额 / 逐仓迁移。平台 Code Scanning / `waiverMode` 仍为部署级 env-only（不新增管理面）。

## 1. 实现映射

| 范围 | 实现落点 | 语义 / 边界 |
|:--|:--|:--|
| 验证预算夹取 | `packages/engine/src/app/budget.ts`（`resolveBudgetedCommandTimeoutMs`）；`helpers/index.ts`、`app/verify-project.ts`、`app/repo-fix-finalize.ts` | 有 deadline：`min(verifyCommandTimeoutMs ?? resolveCommandTimeoutMs(), max(1000, remaining - 60000))`；无 deadline：保持仓库级覆盖 / runner 默认（不改变默认 10 分钟）；baseline、verify、quick-verify、install-probe 统一复用，修复终验在剩余预算不足时仍按默认 10 分钟启动导致 execution_timeout 丢 summary 的问题 |
| DB 模型与迁移 | `apps/platform/server/entities/scan-result.ts`；`database/migrations/4000000000000-AddScanResultWaiverColumns.ts`；`database/index.ts` | `disposition` varchar(16) NOT NULL DEFAULT `none`；`waiver_id` / `waiver_category` / `waiver_expires_at` / `waiver_review_due` / `observed_basis` / `observed_reason`；类级索引 `(repositoryId, disposition)`；迁移前缀感知、up/down 幂等、旧行默认 `none`、表缺失 no-op；沿用 migration-helpers 多后端 DDL |
| summary / report 快照 | `utils/run-summary-snapshot.ts` | `buildRunSummarySnapshot` additive 保存 `waiverReport`（仅存在评估结果时）；`RunSummary` 既有 waiver 计数字段随 summary 落库 |
| reconcile 写入 / 清除 | `services/scan-reconcile.ts`；`scan-orchestrator.service.ts` | 按 `result.waiverReport` 的首个 active match / observed 写入 waived / observed 与明细；当前 run 无对应报告时清空旧标注（不沿用旧豁免）；对字段长度 / 日期 / observe basis 做防御裁剪；`dryRun` / outcomes 口径不变 |
| API 与契约 | `services/view/alerts.ts`、`view/runs.ts`、`api/alerts/index.get.ts`、`api/v1/alerts/index.get.ts`、`schemas/api-v1-fields.ts` | `/api/alerts`、`/api/v1/alerts`（含 `disposition` 过滤）与 run 详情 / 结果 additive 暴露 `disposition`、`waiverId`、`waiverCategory`、`waiverExpiresAt`、`waiverReviewDue`、`observedBasis[]`、`observedReason`；API v1 白名单与契约测试同步 |
| UI / i18n | `app/pages/alerts.vue`、`components/alert-run-sidebar.vue`、`components/run-detail-dialog.vue`、`utils/waiver-view.ts`、`i18n/locales/{zh-CN,en-US}.json` | alerts 列表新增“豁免 / 观察”列（Tag + waiverId/观察依据数）；侧栏显示 waived 明细（id/category/expires/reviewDue）与 observed 依据/说明；运行详情结果表显示相同字段与摘要；zh/en 文案齐备；视觉基线更新 |
| 通知 / 周报规则 | `notification/waiver-policy.ts`、`high-risk.ts`、`run-notification.service.ts`、`batch-notification.service.ts`、`weekly-digest.service.ts` | 2026-12-31 起：`report` 与 `enforce` 下按 `disposition=waived` 抑制 batch/run/weekly-digest 与高危摘要；`observed` 保留、`off`/未知 fail-closed 不抑制；周报按平台 `waiverMode` 判定；API/UI 仍显示 waived 状态与审计可见性 |
| 配置面 | 沿用 P0 `platform-waiver-config.ts` | `DEPENDFIX_PLATFORM_WAIVER_MODE` / `DEPENDFIX_PLATFORM_CODE_SCANNING` 仍为 env-only；未新增管理 UI/API/DB 配置写入 |

## 2. 数据 / 接口契约（additive）

| 字段 | 类型 | 缺省 / 旧行 | 说明 |
|:--|:--|:--|:--|
| `disposition` | `none \| waived \| observed` | `none` | `waived` 仅命中有效豁免；`observed` 为固定内置 test-only observe（非豁免） |
| `waiverId` | string \| null | `null` | 豁免条目 id（截断 255） |
| `waiverCategory` | string \| null | `null` | `WaiverCategory`（截断 32） |
| `waiverExpiresAt` | `YYYY-MM-DD` \| null | `null` | 非法日期按空处理 |
| `waiverReviewDue` | boolean | `false` | 命中条目进入 30 天复审窗口 |
| `observedBasis` | JSON array（API 返回 string[]） | `[]` / `null` | 最多 5 项、每项截断 64；固定内置依据 |
| `observedReason` | text \| null | `null` | 截断 2000 |

- `/api/alerts`：新增字段与可选 `disposition` 过滤（兼容 `all`）。
- `/api/v1/alerts`：白名单新增同上字段 + `disposition` 过滤；`/api/v1/runs/{id}` 结果行同步新增。
- 旧行 / 旧 `summaryJson`：字段缺省按 `none` / `null` / `false` / `[]` 降级；`waiverReport` 缺失不报错。
- **未改** `alertsFound` / `alertsUnfixed` / `fixStatus` 语义；`report` 模式不剔除告警。

## 3. 验证与 UI 审计摘要

- 定向测试：预算夹取（`budget.test.ts` / `quick-verify-budget.test.ts` / `verify-project-timeouts.test.ts`）；迁移（`4000000000000-AddScanResultWaiverColumns.test.ts` 覆盖默认/空前缀、旧行默认 `none`、up/down 幂等、表缺失 no-op）与迁移注册链；`scan-reconcile.test.ts`（waiver/observed 写入、重复命中首条主归因、缺省清除）；`run-summary-snapshot.test.ts`；API `/api/alerts`、`/api/v1` 契约；`waiver-policy.test.ts` / `high-risk.test.ts`；`waiver-view.test.ts`。
- 浏览器（Chromium，真实构建 `.output`）：`tests/e2e/alerts-waiver.e2e.test.ts` 3 passed —— zh-CN 列表/侧栏/运行详情、暗色主题豁免卡片（非透明背景且与文本色不同）、en-US 标签，页面级横向溢出在 320/390/768/1024/1440 均不超宽。
- 视觉回归：`platform-pages.visual.test.ts` / `mobile.visual.test.ts` 共 38 passed（亮暗主题基线已更新：alerts 列表、右端列、运行抽屉、运行详情）。
- 质量门：`pnpm run lint:check`、`pnpm run lint:css:check`、`pnpm run typecheck`、`pnpm run build`、`pnpm test`、`pnpm run gates:docs`（最终证据见回执）。
- **UI 审计摘要（ui-validator，standard/deep）**：覆盖 alerts 页（zh/en × light/dark；320/390/768/1024/1440）、侧栏与运行详情；检查项=列布局/标签与文本截断、空态（旧行无标注显示 `—`）、暗色对比（tag + 卡片背景）、i18n 文案、横向溢出；阻断项 0；未覆盖边界=真机/非 Chromium 浏览器、200% 缩放、全部视口笛卡尔积，后续按周期审计补齐。证据：`tests/e2e/alerts-waiver.e2e.test.ts`、`tests/visual/__screenshots__/platform-pages.visual.test.ts/{alerts-*,alerts-run-drawer-light,run-detail-*}.png`、`artifacts/review-gate/2026-12-30-p1b-ui-notifications.md`。

## 4. 残余 / 待授权

- **P2（未授权未实现）**：`waiverMode=enforce`、管理员/组织授权、`AuditEvent`、配额、中心策略（只可收紧）、修复/PR/配额排除、逐仓迁移与 legacy 退场；2026-12-31 已实现 report 模式的 `waived` 通知/周报抑制与 report-only 豁免文件只读加载（见 `docs/design/governance/2026-12-29-dependfix-waivers-spec-v0.2.md` §4）。
- **平台配置面**：Code Scanning / `waiverMode` 仍 env-only；是否提供管理员配置/审计面待后续决策。
- **数据库后端**：迁移 DDL 复用多后端 helper 并在 SQLite 实测 up/down/旧行；MySQL / PostgreSQL 真库未在本批运行，需在对应环境做迁移冒烟。
- **真实 GitHub API**：未读取真实 `.env` / secret；未在线扫描；未修改目标仓库。

## 5. 收口、Review 与推送（2026-12-30）

- **实现提交**：`84cb1e81`（验证预算夹取）→ `3663163f`（API v1 契约与 scan_result 契约同步），共 13 个本地 Conventional Commit；随 2026-12-30 收口文档提交推送 `origin/master`（基线 `b7b7e49c`；无 `!` / `BREAKING CHANGE` / `Breaking-Review`，无 `--no-verify` / force；未触发 Release / tag / `workflow_dispatch`）。
- **独立 Review Gate（均 Pass，0 blocker）**：`artifacts/review-gate/2026-12-30-p1-timeout-clamp.md`、`artifacts/review-gate/2026-12-30-p1a-db-api.md`、`artifacts/review-gate/2026-12-30-p1b-ui-notifications.md`；文档收口与推送审计见 `artifacts/review-gate/2026-12-30-p1-closeout-push.md`。
- **质量门**：`pnpm run lint:check`、`pnpm run lint:css:check`、`pnpm run lint:md:check`、`pnpm run typecheck`、`pnpm run build`（含 platform）、`pnpm test`（566 files / 7877 passed / 3 skipped）、`pnpm run gates:docs`（23 项）、Chromium e2e（3/3）、视觉回归（38/38）全部通过；详细回执见任务报告。
- **规划同步**：本批为独立实现批次、无 M 阶段编号，不新增 `todo-archive` 分片 / 索引行；`todo.md` / `roadmap.md` / `backlog.md` / `archive-log.md` / 治理索引已同步。P2 与逐仓迁移继续保持未授权。


## 6. 2026-12-31 增量：report 模式通知抑制、report-only 豁免加载与 no-fix 语义

- **通知/摘要/周报**：`waiver-policy` 在 `report` / `enforce` 返回抑制；`high-risk` 只排除 `disposition=waived`，保留固定内置 `observed`（test-only observe，非豁免）；`batch-notification` 仅当全部子 run 显式为 report/enforce 时抑制（混合 off 保守不抑制），`run-notification` 与 `weekly-digest` 同步；`off` / 未知 fail-closed。API/UI 仍保留 waived 状态与审计可见性。
- **report-only 加载**：`packages/engine/src/waivers/remote.ts` 在 workDir 无 `.github/dependfix-waivers.json` 时经 GitHub Contents API 只读加载（固定路径、普通文件、大小上限、base64 编码校验、缺失/非法 fail-closed），`collectRepoWaivers` workDir 优先；container/sandbox report-only 均经引擎客户端走该回退。多仓 report 模式下非 workDir 仓库始终按目标仓库远端读取（不跨仓套用 workDir 本地文件，见 §7）。
- **类别与重新暴露**：`no-fix` 仅在 Dependabot `fixable=false` / `patchedVersionAvailable=false` 时匹配；出现补丁即不匹配并计入 `reExposedAlerts`；`mitigated` / `accepted-risk` 保留有效并仍受 `reviewBy` / `expiresAt` 控制；受控 release repo-v1 白名单扩展为 `no-fix` / `hard-fix` / `mitigated` / `accepted-risk`（`false-positive` 仅 dismissed）。
- **测试**：补充 `waivers/matcher.test.ts`、`waivers/app.test.ts`（remote 加载/404/超限 fail-closed）、平台 `waiver-policy.test.ts` / `high-risk.test.ts` / `trigger-notification.test.ts` / `weekly-digest.service.test.ts` 与 gate release 白名单测试。

## 7. 2026-12-31 长尾复核（report 模式与豁免抑制验证）

- **平台运行态**：只读 `/api/health` 显示部署 commit `b42a601c`、启动 `2026-12-31T14:46:25Z`；用户已确认部署环境配置 `DEPENDFIX_PLATFORM_WAIVER_MODE=report`（部署 env 未由本任务修改，平台 API 不暴露 env 值）。
- **平台数据现状**：最新平台 run 仍为 `2026-12-30T22:xxZ`（rss-impact-server `68b23de70a801108`、momei `68b23de7198016e2`，配置与豁免文件修正前），`/api/v1/alerts` 中 domutils High #370/#371、#319/#320 仍为 `disposition=none`；需新扫描写入 `disposition=waived` 后通知/高危摘要才会抑制（旧批次不追溯）。本机 CLI report-only 需显式 `--waiver-mode report` 且账号具备 Contents 读取权限。
- **多仓 CLI 修复**：`packages/engine/src/waivers/app.ts` 在 report 模式多仓/无 workDir 归属时此前直接跳过 waiver 评估，导致 `report-only --repo repoA,repoB --waiver-mode report` 的批次报告 `waived=0` 且无 `waiverReport`；已改为对非 workDir 仓库按目标仓库经 GitHub Contents API 只读加载豁免文件（仍不跨仓套用 workDir 本地文件），并补充 `waivers/app.test.ts` 回归。
- **本地 report 模式复扫证据**：`/tmp/opencode/waiver-batch-check2`（不修改目标仓库）`report-only --repo CaoMeiYouRen/rss-impact-server,CaoMeiYouRen/momei --waiver-mode report --severity-threshold all` exit 0：21 条告警、`alertsWaived=4`（全部 high：rss #370/#371、momei #319/#320，均 `category=mitigated`、`expiresAt=2027-03-31`）、`reExposedAlerts=0`、`invalidWaiverFiles=0`、`invalidWaiverEntries=0`、momei 另 1 条未命中豁免（#43 false-positive code-scanning 条目在 all 范围外/非本批 High）。平台通知/高危摘要/周报抑制与多仓/混合场景回归测试通过（`waiver-policy`/`high-risk`/`trigger-notification`/`weekly-digest`）。
- **残余**：平台远程未触发手动扫描（平台触发接口需管理员会话，未擅自改部署/代登录；平台每日定时扫描将在 `22:00 UTC` 后写入 waived 行）；本地修复与文档改动仅本地提交，不 push/不发布。
