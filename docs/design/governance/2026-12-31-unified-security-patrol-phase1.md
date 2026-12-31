# 统一安全巡查第一阶段（影子采集与建议队列）实现记录（2026-12-31）

> **状态**：第一阶段已按 2026-12-31 草案默认值本地实现并验证；本记录原始范围为只读采集、本机状态与影子研判建议，不包含后续派发接线、issue/PR/私有漏洞扩展与既有 v0.2 waiver 规则改动。**2026-12-31 后续增量**（仓库白名单、`--dispatch` 派发接线与 caomei-auth/momei 定时任务接管）见 [派发接线与任务接管记录](./2026-12-31-unified-security-patrol-dispatch-takeover.md)；第一阶段原始实现未调用 local-super-agent 派发、未创建任务、未修改任何 OpenChamber 定时任务 / 配置、未修改 local-super-agent 配置、未修改 `AGENTS.md`、未 push / 未发布。
>
> **关联**：[规划草案](../../plan/drafts/2026-12-31-unified-security-patrol.md) · [派发接线与任务接管记录](./2026-12-31-unified-security-patrol-dispatch-takeover.md) · [告警豁免规范 v0.2](./2026-12-29-dependfix-waivers-spec-v0.2.md) · [既有只读 gate](../../../packages/engine/src/gate/fetch.ts) · 本机状态默认 `~/.local/share/dependfix/patrol.sqlite`（0600）。

## 1. 实现映射

| 范围 | 落点 | 语义 / 边界 |
|:--|:--|:--|
| 数据契约与配置 | `packages/engine/src/patrol/types.ts`、`config.ts` | 默认 owners `CaoMeiYouRen`（user）+ `dependfix`（org）、最近 365 天、排除 fork/disabled；本机配置路径 `~/.config/dependfix/patrol.json`（不存在时用默认值）；凭据解析复用 gate env 顺序，缺失时回退 `gh auth token` |
| 严重级策略与指纹 | `packages/engine/src/patrol/policy.ts` | Critical 立即修复且禁止 waiver；High 仅 Dependabot 明确无补丁时生成 60 天 waiver 候选（需人工确认）；Medium/Low 可修则修不阻塞；Unknown / 源失败进入人工研判/重试；稳定指纹 + `patrol:<repo>:<source>:<fingerprint>` 幂等键 |
| 候选枚举与过滤 | `packages/engine/src/patrol/repos.ts` | 公开仓与私有仓均枚举；当前认证用户的 owner 走 `/user/repos` 以包含私有仓；owned private 仓仅采集 Dependabot；归档 → 超龄 → fork → disabled → 候选 |
| 本机状态 | `packages/engine/src/patrol/store.ts` | `node:sqlite` 单文件；`patrol_runs` / `repo_snapshots` / `alert_observations` / `dispatch_records` / `audit_events`；文件与目录权限收紧到 0600 / 0700；schema `PRAGMA user_version=1` |
| 采集与差异 | `packages/engine/src/patrol/collector.ts` | 复用 `fetchGateAlerts` 做 Dependabot + Code Scanning 只读归一化；按仓库/来源/告警编号记录差异；源失败不关闭旧观测、不当作 0 告警；报告只写本机输出目录 |
| CLI 与入口 | `packages/engine/src/patrol/cli.ts`、`scripts/security-patrol/run.mjs`、`package.json#patrol:shadow` | `pnpm run patrol:shadow`；stdout 仅打印计数与报告路径（不打印仓库名 / 凭据 / 告警详情）；报告 JSON 0600；退出码 0=ok、2=partial、1=failed |
| 测试 | `packages/engine/src/patrol/*.test.ts` | 合成 fixture 覆盖策略、指纹/幂等、SQLite 持久化与权限、候选过滤、私有仓仅 Dependabot、差异/关闭、源失败保留旧观测、凭据脱敏与 CLI 脱敏 |

## 2. 采用的草案默认（Q1-Q9）

| 项 | 本轮默认落地 |
|:--|:--|
| Q1 落点 | 采集逻辑版本化在 dependfix `packages/engine/src/patrol`，根脚本包装 `scripts/security-patrol/run.mjs`；本地配置与 SQLite 状态在本机 |
| Q2 凭据 | 一份只读凭据：复用 `resolveGateTokens` 的既有 env 优先级（首选 `DEPENDFIX_ALERTS_TOKEN` / `GH_PAT` 等），否则调用 `gh auth token`；不打印、不写入状态/报告 |
| Q3 状态 | SQLite 默认 `~/.local/share/dependfix/patrol.sqlite`（0600）；影子报告默认 `~/.local/share/dependfix/patrol/runs/<run-id>.json`（0600）；私有仓名只允许留本机状态/本机报告，不进入公开仓库文档或 stdout |
| Q4 原任务 | 未修改 / 未停用任何 OpenChamber 定时任务与原配置 |
| Q5 映射与字段 | `knownProjects` / `projects` 映射；未命中记录 `needs_mapping`，不自动建项目；Critical `urgent=true`、importance 10、max_attempts 2；High importance 7、max_attempts 2；Medium importance 4、Low importance 2、max_attempts 1；priority 默认 0，deadline_minutes 0 |
| Q6 范围 | 仅影子采集与建议队列，不调用 `dispatch`、不创建任务 |
| Q7 High 60 天 | 作为巡查策略新参数（`waiverAllowed=true` + `waiverReviewDays=60`）仅输出候选，不改现行 v0.2 豁免语义/字段与 gate 代码；字段映射与既有台账迁移待后续单独确认 |
| Q8 私有清单 | 真实私有仓库名未写入 Git / 公开文档；影子输出文件为本机 0600 文件，CLI stdout 不输出仓库名 |
| Q9 fork/disabled | 默认不纳入（配置可开启 `includeForks` / `includeDisabled`） |

## 3. 策略与差异口径

- **Critical / High / Medium / Low / Unknown**：见 `policy.ts`；Critical 与 Unknown 均 `blocking=true`；Critical 永不 `waiverAllowed`。High 的 waiver 候选仅当来源为 Dependabot 且 `patchedVersionAvailable === false`；Code Scanning 无补丁信息时仍按 `fix-queued` 处理，不自动 waiver。
- **差异**：同一仓库/来源/告警编号按包含状态、严重级、规则/包/版本、位置、扩散原因、URL 的稳定指纹比较；未变化沿用同一幂等键，`dispatch_records` upsert 不新增键；告警从 open+dismissed 快照消失时标记 `closed` 并写审计事件；来源失败时保留旧 `alert_observations` 的 `present=true`。
- **dismissed**：记录状态与差异；dismissed Critical / High 进入 `needs-review`（`blocking=true`、禁止静默 waiver）；Medium / Low dismissed 仅 `record-only`（不进入影子条目）。
- **源失败**：每个失败来源生成 `kind=source-failure` 影子条目（`severity=unknown`、`blocking=true`、`dispatch=null`），Run 状态为 `partial`，不视为无告警。

## 4. 验证证据（本机只读运行）

- 单元测试：`pnpm exec vitest run packages/engine/src/patrol` → 7 files / 18 tests passed（策略、配置/凭据、SQLite 权限/持久化、仓库枚举私有路径、采集差异/源失败、CLI）；`pnpm --filter @dependfix/engine typecheck`、`pnpm exec eslint ... --max-warnings 10`、`pnpm --filter @dependfix/engine build` 通过。
- 真实只读影子运行（`gh auth token`，2026-12-31 本机）：列表 504 仓 / 选中 70（公开 65 + 私有 5）/ 排除 434；open 126、dismissed 16；第二次运行差异 new/changed/unchanged/closed = 0/0/142/0（验证幂等与未重复建键）；源失败 55（Code Scanning 404 无分析、Dependabot 403 未启用、Dependabot 响应状态异常等，均按 unknown 记录而非 0 告警）；影子条目 194（其中 141 个 `needs_mapping`）。运行文件与 SQLite 为 0600；扫描结果中未检出 token 形态字符串。
- 只读约束：全过程仅 `GET` GitHub API；未调用 local-super-agent / OpenChamber 接口，未创建任务或修改定时任务/配置；未改动原 13 个启用 + 2 个禁用定时任务。

## 5. 残余与待确认

- **派发接线未做**：本轮不接 `local-super-agent` `dispatch`；后续接入需另行确认映射维护方式、`deadline_minutes` / 优先级阈值与人工确认点。
- **High 60 天与现行 v0.2 对齐**：本轮只输出候选字段，未映射到 `.github/dependfix-waivers.json` / repo-v1 台账，也未改 v0.2 的 180 天上限 / 30 天提醒或 gate 语义。
- **源失败分类**：当前按草案保守记 `partial`；后续可评估区分「未启用 / 无分析」与真实权限失败，但不得静默当作 0 告警。现有 `fetchGateAlerts` 对非 open/dismissed 状态响应按 `invalid-response` 失败（本次 2 仓，作为 source-failure 记录），本阶段未修改既有 gate fetcher。
- **私有数据**：私有仓库名与本地报告均未入库；如需提交私有清单/报告到私有分支或私有文档，须另行授权。本机配置（含私有映射时）也应保持不入 Git。
- **未扩展**：issue / PR / 私有漏洞元数据采集与研判未实现；既有 13+2 个 OpenChamber 定时任务保持原状；未触发任何发布 / tag / workflow_dispatch。
