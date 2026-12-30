# S1 告警豁免只读报告实现记录（2026-12-29）

> **状态**：已实现（2026-12-29，S1 / 豁免规范 v0.1 阶段 0）；已随 `b7b7e49c` 推送 `origin/master`（2026-12-30），未发布 / 未触发 release / 未打 tag。仅实现 `waiverMode=off|report` 只读解析、匹配与报告口径；**不实施 `enforce`、S2、旧格式适配、平台持久化 / 通知 / UI 变更**；不改 `security.md §5.9` / 豁免 v0.1 政策边界，不调用 GitHub dismiss / PATCH，不修改目标仓库。
>
> **2026-12-30 更新**：app / pipeline 已切换到 engine `waivers` 共享 v0.2 核心（支持 Code Scanning / dismissed false-positive / test-only observe），平台受控 opt-in 默认 `off`；P1 持久化 / API / UI / 通知已收口（见 [P1 实现记录](./2026-12-30-platform-waiver-v02-p1.md)），P2 `enforce` 仍未实现（见 [P0 实现记录](./2026-12-30-platform-waiver-v02-p0.md)）。
>
> **依据**：用户 2026-12-29 裁定「归档 M88 并推进 S1」；[告警豁免文件规范 v0.1](./2026-12-25-dependfix-waivers-spec-v0.1.md)；[2026-12-26 规划评估 §2.2 S1 切片](./2026-12-26-next-stage-planning.md#_2-2-推荐候选切片与验收)。

## 1. 范围与映射

| 切片 | 实现 |
|:--|:--|
| Dependabot 字段补齐 | `NormalizedSecurityAlert` 新增可选 `scope` / `installedVersion`；`fetchDependabotAlerts` 仅在 `dependency.scope ∈ {runtime, development}` 与 `dependency.version_requirement` 为精确版本时映射（范围 / 通配 / 缺失 / 未知不猜测，匹配侧 fail-closed） |
| 配置与优先级 | `RuntimeConfig.waiverMode`（默认 `off`）；`DEPENDFIX_WAIVER_MODE` / `--waiver-mode` 支持 `off` / `report`（CLI > env > 默认）；`enforce` 在阶段 0 配置校验明确拒绝；`.github/dependfix.yml` 内 `waivers` / `waiverFile` / `waiverPath` / `waiverPolicy` / `waiverMode` 整键忽略并 warning（仓库不能自开模式） |
| 文件读取安全 | 固定 `<workDir>/.github/dependfix-waivers.json`；逐段 `lstat` 拒绝 `.github` / 文件符号链接与非普通文件；`O_NOFOLLOW` + `fstat` 复验；≤256 KiB 限量读取；严格 UTF-8（拒 BOM）；严格 JSON + 重复键检测；根 / 条目风险原型键 fail-closed；≤200 条；只读 SHA-256 摘要（可读且 ≤256 KiB 时，即使内容无效也保留） |
| 条目校验 | 字段白名单 / 必填 / 正则（id / ecosystem / package / advisory GHSA/CVE / scope / manifestPath / installedVersion / dependencyPath / category）；未知字段 → 该条无效；重复 id 涉及全部条目无效；真实 UTC 日历日期 + `approvedAt < expiresAt`、`approvedAt <= reviewBy <= expiresAt`、≤180 天；`runtime` 必填 `compensatingControls`；reason/owner/approvedBy 文本规则；ticket 链接 / 仓库文档路径白名单、禁占位符 / `..` / 查询参数；secret-like 文本命中条目无效；错误摘要不含原始内容 / 截断 ≤200 |
| 匹配 | 仅 `source=dependabot` 且 `severity=high`；ecosystem / package / scope 精确相等；`manifestPath` / `installedVersion` 填写则必须精确匹配（缺失 / 范围 fail-closed）；advisory 规范化大写交集与同类型冲突规则；`dependencyPath` v0.1 恒不命中；过期条目失效、命中过期条目的告警记 `reExposedAlerts`；`reviewDueEntries` 为有效未过期且 `reviewBy <= 今日 + 30 天`（含 overdue）；同告警多命中保留全部明细并按显式约束维度 / id 排序主归因；`unusedWaiverEntries` 按有效未过期未命中计数；`duplicateWaiverMatches` 按告警计数 |
| 报告口径 | `waiverMode=off`：不读文件、不新增字段、输出与现状一致；`waiverMode=report`：`RunSummary` 新增 `openAlertsRaw` / `inScopeAlerts` / `alertsWaived` / `alertsWaivedBySeverity` / `expiredWaiverEntries` / `reExposedAlerts` / `invalidWaiverFiles` / `invalidWaiverEntries` / `duplicateWaiverMatches` / `unusedWaiverEntries` / `reviewDueEntries` / `waiverFileDigest` / `waiverMode`，`RunResult.waiverReport` 输出逐仓文件与命中明细；Markdown 追加 Summary 行与 `## Waiver Report` 段；**不剔除告警**（would-waive 预览），不改变 `alertsFound` / `alertsUnfixed` / 修复 / PR / 通知 / 平台持久化 |
| 仓库归属 | 豁免文件仅作用于 `workDir` 对应仓库（优先 git remote 推断；单仓配置回退 `repositories[0]`）；多仓且无法确认时不做跨仓匹配 |

## 2. 明确不做 / 残余

- 不实现 `enforce` 分流、`alertsSkippedByReason.waived`、`effectiveUnfixed`、平台 `ScanResult.waiverId` / 通知 / 周报口径（阶段 1 另行授权）。
- 不读取 / 迁移任何旧台账格式（caomei-auth `.github/security-alert-exemptions.json`、momei allowlist、rss-impact-server Markdown）；不修改任何目标仓库。
- 不实现 S2 只读 gate / Action / legacy-release；不改 `security.md §5.9`、豁免规范 v0.1 边界、AGENTS.md。
- `dependencyPath` 保留字段 v0.1 恒不命中；`pnpm-audit`（无 scope）与静态分析源永不匹配；真实仓 `report` 模式对账与 `enforce` 均待后续授权 / 外部验证。
- 多仓同一 workDir 无 remote 时无法归属文件，按跳过处理（不跨仓套用）。
- 测试覆盖本地临时 fixture 与文件系统安全负例；未对真实 GitHub 告警 API 做在线验证（未读取真实 secret / .env）。

## 3. 验证与审查

- 定向测试：core report `waivers-section` 2 passed；engine waivers / config / fetcher / repo-config 7 files / 167 passed；CLI 3 files / 118 passed；contract-freeze / design-mirror 48 passed；docs 修复后复跑通过。
- 全量 `pnpm test`（Node 26.15.0）：542 passed files / 3 skipped；7648 passed / 11 skipped，exit 0。
- 其它门禁：`pnpm typecheck` 7 个项目 Done；`pnpm run build` exit 0；`pnpm run lint:check` 0 error（root 10 warnings / platform 8 warnings，均既有）；`pnpm run lint:css:check` exit 0；`pnpm run lint:md:check` exit 0；`check:docs` / `check:orphan-ids` / `gates:docs` 最终通过（见归档/回执证据）。
- 独立 Review Gate（code-reviewer + security 视角）：`artifacts/review-gate/2026-12-29-s1-waiver-report.md` R1 **Reject**（2 blocker：JSON 深嵌套栈溢出 / 精确版本正则过宽）→ 修复（迭代深度 64 限制 + 深度 fail-closed + 精确版本正则收紧 + 多仓汇总 / 转义 / 负例补强）→ R2 **Pass**（0 blocker）。
- 提交记录（本地 7 个代码提交）：`4ed6b80b`（core 报告契约与 Summary/Markdown 字段）、`f10b4b6c`（Dependabot scope/精确版本映射）、`e051ff71`（读取与校验）、`b8e8581a`（匹配/过期复审统计 + 读取校验测试）、`6fbd8131`（waiverMode=off|report 配置与禁用键防护）、`1e71d35c`（report 模式摘要与报告接入）、`4a3b4f19`（CLI 默认配置测试断言对齐）。

## 4. 后续阶段（未授权）

- 阶段 1 `enforce`：修复 / 配额分流、`SKIP_REASONS.waived`、平台持久化 / 通知 / 周报口径与审计事件；需管理员授权。
- S2 只读 gate 与 legacy-release：已于 2026-12-29 获用户授权并实现（已随 `b7b7e49c` 推送；见 [S2 实现记录](./2026-12-29-s2-readonly-gate.md)）；`enforce`、release `repo-v1` 切换与 v0.2 运行时仍待后续授权。
- 试点仓迁移须逐仓 PR 与 owner 确认；本轮不自动迁移。
