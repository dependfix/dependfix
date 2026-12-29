# dependfix 通用依赖风险检查脚本 / 包 / Action 可行性评估（2026-12-25）

> **状态**：评估完成（2026-12-25 规划草案）。**2026-12-29 授权进展**：用户裁定实施 S2 后，方案 D 的只读 `dependfix gate` CLI（reportVersion 1 / profiles / 退出码矩阵 / legacy-release 固定白名单 / repo-v1 非 release 预览）、只读 Action 与 daily/weekly/release 模板、§5.9 与 v0.1/v0.2 政策文档已落档（**仅本地提交，未 push / 未发布**）；v0.2 运行时 / `gate-reconcile` 双跑 / `gate-migrate` 候选 dry-run 与 release 受控 `repo-v1`（显式开关 + 审批/审计元数据 fail-closed）已于 2026-12-29 后续批次本地实现，默认 release 仍未切换；实际迁移 / `enforce` 未授权未实现。见 [S2 实现记录](./2026-12-29-s2-readonly-gate.md)、[v0.2 规范](./2026-12-29-dependfix-waivers-spec-v0.2.md) 与 [后续实现记录](./2026-12-29-v02-runtime-release-repo-v1-migration.md)。
>
> **代码基线**：dependfix `master` `31461b6a`（2026-12-25，工作区干净，与 `origin/master` 同步）；其他仓库脚本为 2026-12-25 只读核对快照。
>
> **推荐结论**：推荐 **方案 D（CLI 核心只读 `gate` 子命令 + 独立最小权限 Action / 可复用 workflow 模板）**。复用 `@dependfix/core` / `@dependfix/engine` 的告警模型、抓取能力与 [告警豁免文件规范 v0.1](./2026-12-25-dependfix-waivers-spec-v0.1.md)；不新建重包、不依赖平台 DB、不复用写模式根 `action.yml` 的默认 `fix-and-pr` 行为；gate 不自动修复、不建 PR、不 dismiss 告警、不改写目标仓库文件。

## 1. 现状矩阵

### 1.1 dependfix 可复用资产

| 资产 | 现状 / 可复用点 | 对通用 gate 的约束 |
|:--|:--|:--|
| npm CLI `dependfix`（`packages/cli`） | 2.0.0；`report-only` / `fix` / `fix-and-pr` / `cleanup-branches` 四模式（默认 `report-only`，`index.ts:36-41`）；`--result-json` 输出 `{exitCode, result}`（`pipeline.ts:154-168`）；Node `^22.24.0 \|\| ^24.24.0 \|\| ^26.15.0`（`packages/cli/package.json:41`） | 当前无只读门禁子命令；`report-only` 的退出码由修复/错误链路决定（`result-assembly.ts:279`），**不等于**门禁阻断语义 |
| `@dependfix/core` / `@dependfix/engine` | core 1.4.0：告警模型、过滤、报告生成、`SKIP_REASONS`；engine 2.0.0：GitHub 抓取、归一化、修复管线；CLI 依赖二者 | 可抽出 gate 纯逻辑与报告；engine 已有 octokit / zod / yaml / p-queue 等依赖，新增只读命令不必复制 fetch 实现 |
| 根 `action.yml` | composite；默认 `mode: fix-and-pr`（`action.yml:12-16`）；运行前在 action 目录 `pnpm install --frozen-lockfile` 并构建 core/engine/cli（`action.yml:165-173`）；上传报告、写 Step Summary（`action.yml:279-300`） | 默认写模式且需 `contents: write` / `pull-requests: write` 等权限；不能作为只读 gate 直接复用默认入口，需独立只读 Action 或显式只读子入口 |
| `scripts/check-release-security-alerts.mjs` | dependfix 自己的发布前门禁：Dependabot + Code Scanning open/dismissed，Critical 恒阻断、High 仅 `.github/release-security-exemptions.json` 命中放行；退出 0/1/2；无 JSON 契约；只在 `release.yml` 与本地发布器内调用 | 是现有发布门禁实现参考，不是跨仓通用脚本；不读取/不替代为 waiver v0.1 |
| `scripts/regression/run-periodic-regression.mjs` | `weekly` / `pre-release` / `phase-close` profile（`run-periodic-regression.mjs:207-272`）只含 `security:audit-deps`（`pnpm audit`）等步骤；registry 故障标 `UNKNOWN` 而非通过（`:116-207`） | 周期回归当前**没有 GitHub 告警面门禁**；通用 gate 可补位，但不能把 `pnpm audit` 结果冒充 Dependabot/Code Scanning 结果 |
| `scripts/check-audit-cadence.mjs` | 治理审计节奏台账机检（AGENTS.md 审计策略 + `audit-ledger.md`）；读本地文件，不联网 | 与依赖安全告警数据源无关；不属于本次 gate 的替代目标 |
| [告警豁免文件规范 v0.1](./2026-12-25-dependfix-waivers-spec-v0.1.md) | 固定 `.github/dependfix-waivers.json`、schema/枚举、Critical 永不豁免、scope 必填、到期/fail-closed、报告计数与 5 仓迁移映射；尚未实现读取 | gate 应复用其 schema / 策略 / 计数器；**注意** v0.1 明确静态分析源（Code Scanning）永不匹配、且该文件不是现有发布门禁台账 |
| 平台（`apps/platform`） | 已有扫描编排、沙箱执行、通知/周报与持久化 | 可作后续周期任务/通知统一入口，但通用 gate 不应以平台 DB 可用为前提 |

### 1.2 逐仓现有脚本对比

**数据源、状态与豁免台账**

| 仓库 | 现有脚本 | 数据源与状态 | 严重级 / 阻断策略 | 豁免台账与缺口 |
|:--|:--|:--|:--|:--|
| **caomei-auth** | `scripts/security/check-alerts.mjs` + `alert-policy.mjs` | Dependabot + Code Scanning；`open` + `dismissed`（过滤 `auto_dismissed`）；**Secret Scanning 无** | Critical 恒阻断、不可豁免；High 需有效未过期豁免（open：`no-fix` / `hard-fix`；dismissed：`false-positive`）；Medium/Low 非阻断；`error→high` / `warning→medium` / `note→low`，**未知严重级落 `unknown` 且非阻断** | `.github/security-alert-exemptions.json`（`version` + `exemptions[]` 25 条：24 Dependabot + 1 Code Scanning）；支持 `alertNumber` 或 `ghsaId`/`ruleId` + path 身份；`category` / `reason` / `tracking` / **`expiresAt` 必填** / `note`；无 `scope` / `owner` / `approvedBy` / `ecosystem`；过期条目不作豁免，stale 列出 |
| **momei** | `scripts/security/check-github-security-alerts.mjs` + `security-alert-gate-shared.mjs` + `security-alert-gate-policy.mjs` | Dependabot + Code Scanning；`open` + `dismissed`；**Secret Scanning 无** | 默认 `--min-severity=high`；Critical 恒阻断（含 dismissed；不允许测试路径豁免 critical）；High：open 需 `no-fix` / `hard-fix` 例外或 `dependency-risk-allowlist`，dismissed 仅 `false-positive`；**Code Scanning 测试路径 dismissed/open 可 observe**；`--transition-mode` 临时把 dismissed / source failures 降为 report-only；未知严重级直接抛错 | 双台账：`.github/security/dependency-risk-allowlist.json`（8 条：7 High + 1 Low；`advisoryId` / `packageName` / `approvedPaths` / `reviewBy` / `temporaryException` 等，`reviewBy` 由审计脚本复核）+ `.github/security/security-alert-exceptions.json`（`version:2` `entries[]`，1 条 Code Scanning `false-positive`，含 `expiresAt`）；`allowlist` 可放行 open high，不适用于 dismissed |
| **caomei-ui** | `scripts/release/check-security-alerts.mjs` | Dependabot + Code Scanning；`open` + `dismissed`（`auto_dismissed` 不查）；**Secret Scanning 无** | Critical 恒阻断（含 dismissed）；High 无有效豁免阻断；Medium/Low/note 暂缓；**未知严重级按 `high` 兜底**；Code Scanning `security_severity_level` 缺失时含 `security` 标签按 high、否则 note | `.github/security-alerts-exemptions.json`（`exemptions[]`，当前 `[]`）；字段 `source` / `id`（正整数 alert number）/ `category` / `reason` / `plannedVersion` / `tracking` / `approvedBy` / `recordedAt`；**无 `expiresAt`**；仅 high；dismissed 仅 `false-positive` 且 `reason` 必须包含 `dismissed_reason`；stale 提示 |
| **dependfix** | `scripts/check-release-security-alerts.mjs` | Dependabot + Code Scanning；`open` + `dismissed`（`auto_dismissed` 不参与）；**Secret Scanning 无** | Critical 恒阻断（含 dismissed；台账禁止登记）；High 需 `.github/release-security-exemptions.json` 命中（open：`no-fix` / `hard-fix`；dismissed：`false-positive`；Code Scanning 另需 `location` 精确匹配）；Moderate/Low 放行；**未知/无法映射严重级阻断**；stale 台账 warning 不阻断 | `.github/release-security-exemptions.json`（1 条 picomatch `no-fix`）；`source` / `id` / `severity` / `category` / `target` / `path` / `reason` / `review` / `tracking`（Code Scanning 另需 `location`）；无 `expiresAt` / `scope` / 结构化 `owner`；仅发布门禁使用 |
| **rss-impact-server** | 无自动脚本（人工台账） | **无自动数据源**；人工阅读 GitHub 告警与 Markdown 台账 | `docs/security-waivers.md` 人工描述：2 条 High domutils 有条件豁免、缓解措施、残余风险、reviewBy 2027-03-31；无机器阻断 / 无退出码 | `docs/security-waivers.md` 为 Markdown 表 + 说明；无 `scope` / `owner` / `approvedAt` / 结构化字段；CVE / GHSA、`domutils@3.2.2`、reviewBy 可读 |

**认证、失败策略、输出与触发场景**

| 仓库 | token / 权限 | fail-closed 与 fallback | 输出与退出码 | 触发场景 |
|:--|:--|:--|:--|:--|
| **caomei-auth** | Dependabot：`DEPENDABOT_TOKEN` / `--dependabot-token` → `GH_TOKEN`；Code Scanning：`CODE_SCANNING_TOKEN` / `--code-scanning-token` → `GITHUB_TOKEN` → `GH_TOKEN`；weekly 注入 `GH_TOKEN: secrets.GH_TOKEN`、`CODE_SCANNING_TOKEN: secrets.GITHUB_TOKEN`，docker gate 同源，`security-events: read`（weekly 另 `issues: write` 建追踪 Issue） | 缺 token、401/403/404、网络异常、非数组均 exit 1；**无请求超时（`requestJson` 未设 AbortSignal）；分页达到 `MAX_PAGES=20` 且仍有 `next` 时直接返回已拉取结果（无超限报错，静默截断）**；**无 audit fallback**；仅支持同时提供 `--dependabot-json` + `--code-scanning-json` 离线回放 | 控制台 Markdown、`--report=md`、`--json=json`（`passed` / counts / blocking / exempted / staleExemptions / configErrors / warnings）、Step Summary；退出 0/1（无单独 2） | `regression-weekly.yml` 每周五 12:00 UTC + `workflow_dispatch`（`scope=weekly\|release`）；`docker.yml`（push master / 手动）与 `docker-publish.yml`（手动补发）用 `--scope=release`；失败时更新追踪 Issue |
| **momei** | 单一 `SECURITY_ALERTS_TOKEN` → `GH_TOKEN` → `GITHUB_TOKEN` 同时供两类源；release/weekly 注入 `secrets.GH_TOKEN \|\| secrets.GITHUB_TOKEN` 与 `GITHUB_TOKEN`；permissions `contents: read` + `security-events: read` | 缺 Dependabot token 时回退 `pnpm audit --json --registry=https://registry.npmjs.org/` 并标 `fallback` warning（**仅 missing-token 降级为 warning**；API 错误仍保留 failure）；Code Scanning 缺失/失败阻断；支持 `--input` 快照回放；`--transition-mode` 临时降级 | 控制台 + `artifacts/review-gate/*-security-alerts.{md,json}`（上传 artifact）；`--mode=warn\|error`（默认 error，Reject exit 1）；无直接 Step Summary | `release.yml`（release job 前独立步 + `regression:pre-release` 双跑）；`regression-weekly.yml` 每周五 12:00 UTC；另有 `dependency-risk-daily.yml` 每日 00:15 UTC 跑 `pnpm audit` 日审计（`issues: write` 建/更新/关闭 issue，需 attention 时失败） |
| **caomei-ui** | 仅 `SECURITY_ALERTS_TOKEN`（PAT，Dependabot + Code Scanning 读权限）；**无 `GITHUB_TOKEN` 回退**；`security-alerts.yml` 权限仅 `contents: read` | 缺 token / 配置 / API 异常 exit 2；无 audit fallback；台账不合法 / 重复告警 / 豁免与状态不符 / 告警状态同时出现在 open 与 dismissed 均抛错返回 2 | 控制台文本或 `--json`（`repo` / `counts` / `stateCounts` / `blocking` / `exempted` / `staleExemptions`）、Step Summary；退出 0/1（阻塞）/2（配置或 API 错误） | `security-alerts.yml` 每日 01:00 UTC + push master + `workflow_dispatch`；`release.yml` 发布门禁；`regression-weekly.yml` 仅 `pnpm audit` + license 检查，不跑告警门禁 |
| **dependfix** | 按来源分离：Dependabot 优先 `DEPENDABOT_ALERTS_TOKEN` / `SECURITY_ALERTS_TOKEN` / `GH_PAT` / `GH_TOKEN` / `GITHUB_TOKEN`；Code Scanning 优先进 `CODE_SCANNING_TOKEN` / `SECURITY_ALERTS_TOKEN` / Actions `GITHUB_TOKEN` / `GH_PAT` / `GH_TOKEN` / `GITHUB_TOKEN`；`release.yml` 用 `secrets.GH_PAT` + `GITHUB_TOKEN`，权限含 `security-events: read`（同 job 另有发布写权限） | token 缺失、401/403/404、超时、429/5xx 重试耗尽、响应非数组、超 20 页、无法映射严重级、台账不合法均 exit 1（参数错误 2）；无 audit fallback；**无部分页容忍** | 首行 `[release-security] 采集时点 <UTC ISO>` + 文本汇总（无 JSON 报告契约）；退出 0/1/2 | `release.yml`：Auto version 前只读预检 + `release:publish` 前阻断（schedule 每周六 20:00 Asia/Shanghai + `workflow_dispatch`）；本地 `pnpm release:publish` 内嵌同门禁；`regression:weekly` / `pre-release` / `phase-close` 仅 `security:audit-deps`；每日 `security-auto-fix.yml` 是写模式修复 Action（默认 `fix-and-pr`），不是只读 gate |
| **rss-impact-server** | 无自动 token / 权限配置（以人工仓库审阅为准） | 无自动 fail-closed / 无 fallback | 无自动输出 / 无退出码（人工 Markdown 台账） | 无自动触发（依赖 GitHub 告警视图与人工评审；未发现安全告警 workflow） |

### 1.3 重复代码与语义差异

1. **实现重复**：4 份独立脚本（约 510 + 319 行 caomei-auth、171 + 748 + 495 行 momei、601 行 caomei-ui、26.8 KB dependfix）各自实现分页、token 解析、状态过滤、严重级映射、豁免加载与报告；另 1 份人工 Markdown 台账。无共享 schema / 报告契约。**现有脚本缺口示例**：caomei-auth 无请求超时且超 20 页静默截断；caomei-ui / dependfix 发布台账无过期语义；momei Dependabot 缺 token 可回退 `pnpm audit`；dependfix release 无 JSON 输出。
2. **严重级口径不一致**：`medium` vs GitHub `moderate` 互转；Code Scanning 无级别时 caomei-ui 用 `security` 标签→high、否则 note，momei 默认 medium，dependfix 按 `rule.severity` 映射；未知级别在 caomei-auth **不阻断**、caomei-ui **按 high**、dependfix **阻断**、momei **抛错**。
3. **豁免语义不一致**：caomei-auth 强制 `expiresAt` 过期判红；caomei-ui 无 `expiresAt` 字段；dependfix 无 `expiresAt`（`review` 文本）；momei `exceptions` 有 `expiresAt`、`allowlist` 用 `reviewBy` 且另有 `approvedPaths` / `temporaryException` / `transition-mode` / 测试路径 observe；caomei-ui 还要求 `false-positive` 的 `reason` 包含原 `dismissed_reason`。同一“High 豁免”在四仓含义不同。
4. **token 与降级模型不一致**：caomei-auth / dependfix 按源分离 token；momei / caomei-ui 单 token；momei 缺 Dependabot token 可回退 `pnpm audit` 并标 degraded；其余无 fallback；caomei-ui 缺 token 直接 exit 2。
5. **输出与退出码不一致**：0/1（caomei-auth、momei）与 0/1/2（caomei-ui、dependfix）；报告路径与 JSON 字段不同；dependfix release 门禁无 JSON；只有部分写 Step Summary / artifact；追踪 Issue 只 caomei-auth 周 workflow 与 momei 日审计 workflow 有。
6. **触发与覆盖面缺口**：dependfix 没有每日只读告警巡检（只有写模式修复 Action）；caomei-auth 无每日（周 + 发布）；caomei-ui 有每日 + push master + 发布；momei 有周 + 发布 + 独立每日 `pnpm audit`；rss-impact-server 纯人工；**五仓均未接 Secret Scanning**；所有仓库未发现统一 `release` / `daily` / `weekly` 场景语义。
7. **与豁免规范 v0.1 的差距**：现有格式不满足新 schema（缺 `scope` / `owner` / `approvedBy` / `approvedAt` / `ecosystem` 等）；v0.1 还明确 `false-positive/no-fix` 等枚举与旧枚举映射不同，且 **Code Scanning 静态分析源在 v0.1 永不匹配**——现有 caomei-auth / momei / dependfix 发布门禁却允许 Code Scanning 豁免，这是通用 gate 必须正面处理的迁移缺口（见 §4.1、§6）。

## 2. 用途定义（场景矩阵）

| 场景 / profile | 数据源与范围 | 策略与豁免 | 阻断 / 退出 | 输出 / 证据 | 权限 / 写操作 | 触发 / 频次 |
|:--|:--|:--|:--|:--|:--|:--|
| **release**（发版前门禁） | Dependabot + Code Scanning（可选扩展 Secret Scanning，v1 不接）；`open` + `dismissed`，排除 `auto_dismissed` / `fixed` / `closed`；默认阈值 high | Critical 永不豁免（含 dismissed）；**`--waiver-source` 允许 `none`（默认，无豁免）/ `legacy-release`（过渡，读取现行发布台账保持 `security.md §5.9` 唯一落点与旧门禁权威）；未经裁定不得用 `repo-v1` 以 `.github/dependfix-waivers.json` 放行 release High**；`repo-v1` 要求有效且未过期、`scope` 必填；`legacy-release` 沿用现行台账语义（字段要求按旧门禁）；Medium/Low 仅统计；无效台账文件 / 条目 fail-closed | 阻断未豁免 Critical/High 与任何源/API/未知级别失败；**不允许 audit fallback**；release 不支持 `--fail-on`（传入为配置错误 exit 2）；policy block 或 fail-closed 均 exit 1 | 必须产出 JSON 报告（decision、counts、blocking/waived、source 状态、waiver 健康度与 digest）+ Markdown + Step Summary + artifact；含采集时间与工具版本 | `contents: read` + `security-events: read`（仅用 GITHUB_TOKEN 读 Code Scanning 时需要）；Dependabot 用独立 PAT secret；**无任何写权限**；不 checkout 写操作 | 发布 workflow 在版本提升 / publish 之前的独立只读 job；tag / release 前一次；手动 `workflow_dispatch` 可重跑 |
| **daily**（每日巡检） | 同 release 的源与状态口径（默认 high；可输出低级别统计）；无基线时只能按 API `created_at` 窗口标注“窗口内新增”，有 `--baseline` 时输出相对新增 | 同 policy 语义但默认只读汇总；可用 `repo-v1` 做只读豁免预览（不用于发布放行）或迁移期旧格式预览；输出 waived / 过期 / 无效 / unused / reviewDue / 数据源状态；**不自动 dismiss 或修复** | 默认告警不阻断：无未豁免 Critical/High → `pass`/0；有未豁免告警 → `report`/0；数据源失败 / `invalidWaiverFiles>0` / 未知级别 → `error`/1；`invalidWaiverEntries>0` 记 warning 不豁免（可触发 `--fail-on`）；`--fail-on critical\|high` 命中 → `block`/1 | JSON + Markdown + Step Summary + artifact（建议 30 天）；可附可选 issue 摘要（独立步骤 / job） | gate 只读；若需自动建 issue，仅独立通知 job 申领 `issues: write`，不得给 gate job；无 `contents: write` / `pull-requests: write` | 每日定时（建议 01:00 UTC 附近，避开其他仓库高峰可错峰）+ `workflow_dispatch` |
| **weekly / phase-close**（周期回归） | open + dismissed；同 policy 语义；补充数据源可用性、趋势基线（依赖上次 artifact/平台；无则标注无基线）、waiver 健康度深查 | `repo-v1` 只读预览或迁移期旧格式预览；`weekly` / `phase-close` 默认 `report`；可用 `--fail-on critical\|high` 显式升级为阻断；不改变 release 口径 | 默认不阻断（有发现为 `report`/0；无发现为 `pass`/0）；源失败 / `invalidWaiverFiles>0` → `error`/1；`invalidWaiverEntries>0` warning 不豁免；`--fail-on` 命中 → `block`/1；`degraded` / fallback 不产生（v1 不提供） | JSON + Markdown + artifact；可输出趋势摘要（对比 baseline）；不替代 `regression:weekly` 的 `pnpm audit` | 只读；可选 issue/周期报告 job 单独写权限 | weekly：每周五 12:00 UTC；phase-close：阶段收口前手动 / 定时；可 `workflow_dispatch` |
| **PR / 临时检查** | 同 daily/release 源；可由本地 CLI 或 `workflow_dispatch` 运行 | 默认只读报告，非默认必过检查；禁止对不可信 fork PR 注入 PAT | 默认不阻断（除非显式 `--fail-on`）；缺 token 非零，不伪装通过 | 同 JSON + Markdown；可写本地输出路径 | 只读；不写 PR、不建评论（通知另设授权 job） | 手动 / 同仓 PR 的显式 workflow；不默认在 `pull_request` 上要求 secret |

**发布台账合规前置（blocker，v1 必须遵守）**：现行 [安全规范 §5.9](../../standards/security.md) 规定 `.github/release-security-exemptions.json` 是发布前 High 的**唯一登记落点**，修改判定口径 / 台账结构 / workflow 步骤须同步该节与 [review 检查点矩阵](../../../.github/skills/code-reviewer/references/code-quality-checklist.md)（须用户授权）；[豁免规范 v0.1 §1](./2026-12-25-dependfix-waivers-spec-v0.1.md) 同时声明 `.github/dependfix-waivers.json` **不是发布前豁免、不改变现行发布门禁、禁止跨台账互相替代**。因此 v1 的 `release` profile **不得**未经授权直接改用 `.github/dependfix-waivers.json` 放行 High：过渡期只能显式使用各仓现行发布台账适配器（`--waiver-source legacy-release`，固定白名单格式、保留旧门禁权威、双跑等价），或保留旧门禁阻断、新 gate 仅出报告；待用户批准修订 v0.1 边界 + `security.md §5.9` + review 检查点矩阵并定义中心授权 / 审计记录后，才可切换 `repo-v1` 豁免源。`waiverMode` 仍只控制 dependfix 修复 pipeline（默认 `off`；`enforce` 仅管理员授权、仓库不可自开）；`dependfix gate` 是独立只读命令，不改变 pipeline `waiverMode`，其豁免源由 `--waiver-source` 显式选择且 `repo-v1` 在 release 中同样受上述授权约束。

**统一红线**：所有 profile 均只做 GET 读取与本地/artifact 报告，不执行修复、不创建 PR、不 `PATCH` 告警、不改写 `.gitignore` / 目标仓库文件；`fix` / `fix-and-pr` 继续由现有 CLI / 根 Action 承担，与 gate 分离。`weekly / phase-close` 与现有 `regression` profile 是互补关系：`regression` 管 `pnpm audit`、测试、文档门禁；gate 管 GitHub 告警与豁免健康度。

## 3. 能力与架构方案对比

| 维度 | A：现有 CLI 增加只读子命令 | B：新增轻量包 `@dependfix/gate` | C：仅复用平台 / 服务 API | D：CLI 核心 + 独立最小权限 Action / workflow |
|:--|:--|:--|:--|:--|
| 依赖体积 / 安装成本 | 复用现有 CLI 依赖（octokit / zod / yaml / p-queue 等经 engine 传递），npm 安装面不变 | 若只做 fetch 需重写/依赖 engine；若依赖 core/engine 则并不更轻；另加一份发布包 | 本地无包；但需平台可访问与账号/凭据，CI 需部署运行 | CLI 复用已有包；gate Action 仅安装固定版本 CLI（或最小 bundle），无需根 Action 的完整构建链；增量最小 |
| Node 版本 / 单二进制 | 现有 engines `^22.24.0 \|\| ^24.24.0 \|\| ^26.15.0`；无单二进制（Node 运行） | 同 Node 约束；仍非单二进制，且增加一个包的兼容性矩阵 | 平台容器内 Node，本地/仓库 workflow 不能独立运行 | 同 CLI；Action 内固定 setup-node 版本；无需用户自备 Node 才能跑 Action |
| 权限隔离 / 写模式风险 | 新子命令可只读，但根 `action.yml` 默认 `fix-and-pr` 容易被误用；需在 workflow 显式权限 | 与修复链逻辑上隔离更清楚，但 Action 仍需单独权限设计 | 平台 token / 部署权限面大，且依赖平台可用性 | **可把只读 gate Action 与写模式根 Action 分开**；调用方 job 权限显式仅 read，发布 job 用 `needs` 依赖 gate，避免共享写权限 |
| 平台 DB 依赖 | 无 | 无 | **强依赖**平台 DB / API / 调度器，离线或平台故障即不能发布 | 无；平台后续可调用同一逻辑作为通知/趋势层 |
| 版本钉定 | npm `dependfix` 语义化版本；action ref 需与 CLI 版本一致 | 新包独立版本 + action 版本双维护，漂移风险高 | 平台版本决定，目标仓不可钉定 | CLI 版本 + gate Action 固定版本（推荐具体 tag / 固定 npm 版本，不使用浮动 `@main`），发布记录可追溯 |
| 跨语言项目扩展 | GitHub 告警源天然跨语言；`pnpm audit` 仅 Node | 同左；但要扩展非 Node 本地审计仍需新代码 | 受平台已支持生态限制 | 同 CLI；Dependabot / Code Scanning 跨语言，本地 audit fallback 仅 Node 且不作为 release 依据 |
| 单测 / 集成测试 / 发版成本 | 中：复用现有测试/发布链，新增子命令需回归 CLI | 高：新包 build / release / typecheck / action 适配全覆盖 | 高：平台部署 + 外部依赖 mock | 中：CLI 子命令测试 + gate Action 模板/权限负例；发版节奏与 CLI 对齐，不引入新包 |
| 结论 | 作为核心载体 | 暂不需要；除非未来明确独立发布面向非 dependfix 用户 | 不适合作为发布门禁主路径；仅作后续调度/通知层 | **推荐：D**（A 的实现 + 独立只读 Action / workflow 模板） |

**推荐落点**：纯逻辑（严重级归一、状态/豁免匹配、策略校验、报告计数）放在 `@dependfix/core` 或 engine 的可导出模块，由 `dependfix gate` 与后续平台共用；GitHub 抓取复用 engine 的 octokit 客户端；独立 `gate/action.yml`（路径示意，实现阶段定名）只读输入包括 `profile`（必填）、`code-scanning`、`dependabot-alerts-token`、`github-token`（可选默认 `github.token`）、`fail-on`（仅非 release）、`baseline`（可选）、`waiver-source`（`none` / `legacy-release` / `repo-v1`，release 的 `repo-v1` 需授权前置）、`legacy-format`（仅 `legacy-release`）、`output-dir`；Action 默认写 Step Summary 并用 `actions/upload-artifact@v7` 上传 JSON / Markdown artifact，不暴露 AI / 修复 / PR / 清理 / commit / override 参数。根 `action.yml` 保持现状；不建议在根 Action 上增加 `mode: gate` 作为主入口（默认值与权限容易混淆），若必须复用也只作为显式只读别名并加模板测试。

## 4. 通用脚本规则与契约

### 4.1 策略语义（以豁免规范 v0.1 为准，并遵守发布规范边界）

- **发布规范合规前置（release 必须满足）**：现行 [安全规范 §5.9](../../standards/security.md) 规定 `.github/release-security-exemptions.json` 是发布前 High 的**唯一登记落点**，修改判定口径 / 台账结构 / workflow 步骤须同步该节与 [review 检查点矩阵](../../../.github/skills/code-reviewer/references/code-quality-checklist.md)（须用户明确授权）；[豁免规范 v0.1 §1](./2026-12-25-dependfix-waivers-spec-v0.1.md) 也声明 `.github/dependfix-waivers.json` **不是发布前豁免、不改变现行发布门禁、禁止跨台账替代**。因此 **v1 release 不得在未获授权时直接以 `.github/dependfix-waivers.json` 放行 High**：过渡期只能使用 `--waiver-source legacy-release`（显式 legacy 格式适配当前发布台账，保留旧门禁权威并双跑）或保留旧门禁阻断、新 gate 仅出报告；切换到 `repo-v1` 必须先在 P0/P3 前置完成用户批准：修订 v0.1 边界 + `security.md §5.9` + review 检查点矩阵，并定义中心 / 管理员授权与可审计记录。`waiverMode` 仍只控制 dependfix 修复 pipeline（默认 `off`；`enforce` 仅管理员授权、仓库不可自开）；`dependfix gate` 是独立只读命令，不改变 pipeline `waiverMode`，其豁免源由 `--waiver-source` 显式选择并遵守下表授权：
  | `--waiver-source` | 语义 | 允许 profile / 授权 |
  |:--|:--|:--|
  | `none`（默认） | 不应用任何豁免；High / Critical 均按未豁免评估 | 所有 profile；release 在无豁免时阻断全部 High/Critical |
  | `legacy-release` | 迁移期读取当前仓发布台账（固定白名单格式，保留旧门禁的类别 / 状态 / Code Scanning location 语义；须 `--legacy-format`，不作为 v0.1 生效） | release / daily 双跑；旧门禁仍权威，等价验证后再切换；release 不得用其假装 v0.1 已接入 |
  | `repo-v1` | 读取 `.github/dependfix-waivers.json` 并执行 v0.1 策略 / 到期 / 安全校验 | daily / weekly / phase-close 只读预览；**release 仅在规范修订 + 中心/管理员授权并写审计记录后允许；仓库 workflow 不能自开 `enforce`** |
  | legacy 轨迹（非 release） | 旧格式 → v0.1 只读预览映射（见 §4.6） | 仅 daily / weekly / phase-close；不是 release 放行源 |
- **固定事实源（`repo-v1` 模式）**：仅从仓库根 `<workDir>/.github/dependfix-waivers.json` 读取豁免；不读任意路径 / URL / 远端；安全读取、文件级/条目级 fail-closed、原型键过滤、256 KiB / 200 条上限、`waiverFileDigest` 与计数单位全部沿用 [规范 §2–§5](./2026-12-25-dependfix-waivers-spec-v0.1.md)。`.github/dependfix.yml` 仅作运行配置，出现 `waivers` / `waiverFile` / `waiverPath` / `waiverPolicy` / `waiverMode` 等键按“忽略 + warning”，不得影响 gate。
- **Critical 永不豁免**：任何台账条目、任何 profile、任何 CLI/env 开关均不可放行 Critical（含 dismissed）；命中 Critical 时直接 block，不进入豁免匹配。
- **High 仅有效豁免**：在获准的豁免源下，仅 `severity=high` 可匹配；`repo-v1` 要求 `scope` 等字段与告警精确匹配（Dependabot 源）且 `expiresAt` 未过期；`legacy-release` 沿用现行发布门禁语义（含 Code Scanning location）；无有效条目则 block（release）。
- **Medium / Low / unknown**：Medium / Low 不阻断，仅统计与披露；`unknown` / 无法映射严重级视为**数据/策略错误** fail-closed（不沿用 caomei-auth 的“未知不阻断”）。
- **状态与 category 绑定（`repo-v1` 在 v0.1 之上的更严格约束）**：open High 仅接受 `no-fix` / `mitigated` / `hard-fix` / `accepted-risk`；dismissed High 仅接受 `false-positive` 且 reason / ticket 留痕；open 的 `false-positive` 与 dismissed 的非 `false-positive` 均不豁免（保留现有各仓防“误报条目豁免真实 open 漏洞”的语义）；`legacy-release` 保持现行各仓已批准状态语义。
- **Code Scanning 缺口（必须显式披露）**：v0.1 明确静态分析源永不匹配，因此 **Code Scanning 的 High 无法用 `.github/dependfix-waivers.json` 豁免**。过渡期 `legacy-release` 沿用现行发布台账/旧门禁可处理 Code Scanning `false-positive`（如 caomei-auth / momei 现有条目）；一旦切换到 `repo-v1`，release 下 Code Scanning Critical/High 将全部阻断，除非另立 v0.2（加 `source` / `ruleId` / `location` 精确规则）。在裁定前不得声称 v0.1 可承接 Code Scanning 豁免，也不得把旧 Code Scanning 条目静默带入新文件。
- **`scope` 与 API 缺口**：Dependabot API 的 `dependency.scope` 可能为 `null`（官方 schema 允许）；需按规范阶段 0 在 fetcher 补 `scope` / 精确 `installedVersion`，取不到则依赖 `scope` 的条目 fail-closed 不命中。
- **与 `audit.ignore` / release exemptions 的边界**：`pnpm audit.ignore` 仅是 `pnpm audit` 命令级忽略，不能作为 gate 豁免；`.github/release-security-exemptions.json`（及 caomei-auth / caomei-ui / momei 旧台账）只在显式 `legacy-release` / legacy 预览模式经固定格式适配读取，**默认不读取、不得与 `.github/dependfix-waivers.json` 互相替代**；迁移期旧门禁继续使用各自台账，直到逐仓等价验证并切换。
- **计数与健康度**：输出 `expiredWaiverEntries`、`reExposedAlerts`、`invalidWaiverFiles`、`invalidWaiverEntries`、`duplicateWaiverMatches`、`unusedWaiverEntries`、`reviewDueEntries`、`waiverFileDigest`（单位按规范 §5：文件数 / 条目数 / 告警数 / 字符串）；无效台账文件在 release / 非 release 均 fail-closed，不得当作“0 豁免继续放行”；`invalidWaiverEntries` 在 release fail-closed、非 release 记 warning 不产生豁免。

### 4.2 数据源、token、权限与 fail-closed

| 数据源 | 读取方式 | 最小权限 / token | fail-closed 判定 |
|:--|:--|:--|:--|
| Dependabot alerts | `GET /repos/{owner}/{repo}/dependabot/alerts?state=open\|dismissed&per_page=100`（跟随 `Link` 分页） | 独立 PAT：推荐 `DEPENDFIX_ALERTS_TOKEN`（Action 输入 `dependabot-alerts-token`）；fine-grained 仅 `Dependabot alerts: read`；classic 需 `security_events` / `repo`（公开仓可用 `public_repo`）；Actions 的 `GITHUB_TOKEN` 在本仓与多仓实证不可读（403） | token 缺失、401/403、404（未启用/无权限）、429/5xx 重试耗尽、超时、响应非数组、页数上限（20 页 / 2000 条）超限、字段非法 → 源失败；**不静默截断、不部分成功冒充完整** |
| Code Scanning alerts | `GET /repos/{owner}/{repo}/code-scanning/alerts?state=open\|dismissed&per_page=100` | Actions 内用 `GITHUB_TOKEN` + workflow `permissions: security-events: read`；本地可用 `CODE_SCANNING_TOKEN` / PAT（官方 REST 文档要求 `security_events` / `repo` 或 `public_repo`） | 同左；404 区分“未启用”与权限问题但均非通过；无 severity 映射规则需固定（建议：`security_severity_level` 优先，缺失按 `rule.severity` 映射 `error→high` / `warning→medium` / `note/none→low`，缺失全部字段 → fail-closed） |
| Secret Scanning alerts | 不在 v1 范围（五仓现有脚本均未覆盖） | 官方 REST（2026-12-25 访问）要求仓库管理员/组织安全经理/自定义角色，classic `repo` / `security_events` 或 `public_repo`；Actions `GITHUB_TOKEN` 可用权限未在本仓实证 | v1 不读取、不阻断；后续如接入单独设计并明确 token；不得悄悄假定无告警 |
| `pnpm audit` fallback | 仅本地 `pnpm audit --json`（可选） | 无 GitHub 权限；需可执行 pnpm 与 registry 连通 | **默认不启用**；不覆盖 dismissed、Code Scanning、Secret Scanning，且 registry 故障可被 `--ignore-registry-errors` 伪装 exit 0；release 禁止自动降级；建议 v1 不提供 fallback（未来若用户裁定启用须另立契约，不得静默、不得声称通过） |

**限流与重试（官方资料，访问 2026-12-25）**：GitHub `GITHUB_TOKEN` 主限额 1,000 请求/小时/仓库，PAT 认证 5,000 请求/小时；次级限制返回 403/429，需优先遵循 `retry-after` / `x-ratelimit-reset`，不得并发轰炸。实现要求：`per_page=100`，最多 20 页（超出 fail-closed）；每请求超时（建议 10s），429/5xx 有限重试（建议 3 次，指数退避且尊重响应头）；默认单仓串行、多仓并发 ≤1；不尝试在未确认 304 语义前缓存；不得把 token 写入日志 / JSON / artifact。现行脚本使用的 `X-GitHub-Api-Version: 2022-11-28` 与官方文档示例 `2026-03-10` 存在版本代差，实现前需固定并验证版本策略。

**Action 权限隔离**：gate job 仅 `contents: read` +（读 Code Scanning 时）`security-events: read`；Dependabot PAT 走 Secrets；不授予 `contents: write`、`pull-requests: write`、`issues: write`、`actions: write`。每日 issue 通知放独立 job，仅该 job 获 `issues: write`；release 发布 job 的写权限不得与 gate 共用一个 job（独立 job + `needs`）。

### 4.3 多仓 / 组织巡检、限流与缓存

- **优先每仓独立 workflow**：发布 gate 必须每仓独立（使用各自 PAT/secret，避免跨仓 PAT 半径）；`owner` 自动发现只作为每日/每周可选聚合（复用现有 `--owner` / `--repo-include/exclude` 语义），需显式 PAT、`max-repos` 上限与并发控制；不可让发布门禁依赖跨仓发现。
- **限流 / 分页 / 缓存**：v1 默认无持久缓存（每轮拉全量 open + dismissed），不共享 token 配额；分页超限 fail-closed；`daily` 可选 `--baseline <json>`（上次报告 artifact）做新增/消失对比，无基线时只声明 `created_at` 窗口内新增，不伪造历史趋势；趋势与跨仓汇总后续由平台承接。
- **输出不落仓库**：默认输出到 `$RUNNER_TEMP` / 显式 `--output-dir`，由 Action 上传 artifact；不得像现有 `report-only` 那样改写 `.gitignore` 或在工作区写 `dependfix-reports/`（除非用户显式指定输出目录）。

### 4.4 CLI / 参数 / env 与配置边界

建议接口（实现阶段可微调，但保持只读与最小面）：

```bash
# 发版前只读门禁（阻断）；profile 必填，禁止缺省成写模式
dependfix gate --profile release --repo owner/repo --waiver-source legacy-release --legacy-format dependfix-release --json-out gate.json --md-out gate.md
# 每日 / 周期报告（默认不因告警阻断；源失败仍非零）
dependfix gate --profile daily --repo owner/repo --waiver-source repo-v1 --baseline previous-gate.json
```

| 项 | 建议 | 边界 |
|:--|:--|:--|
| `--profile` | `release \| daily \| weekly \| phase-close`，CLI 必填（Action `profile` 必填） | 不做隐式默认，避免误把每日/发布语义混用；env `DEPENDFIX_GATE_PROFILE` 可配置 |
| `--fail-on` | 仅非 release：`none \| critical \| high`，默认 `none`；**release 传入该开关 = 配置错误 exit 2** | env `DEPENDFIX_GATE_FAIL_ON`；release 固定阻断策略，不提供降级开关 |
| `--waiver-source` | `none`（默认）\| `legacy-release` \| `repo-v1`；release 允许 `none`（不豁免，阻断全部 High/Critical）或 `legacy-release`（需 `--legacy-format`）；`repo-v1` 在 release 默认禁用；仅显式 `--release-repo-v1` + 审批 / 审计元数据的受控路径允许（2026-12-29 实现），按仓切换仍需另行授权 | 来源白名单与规则见 §4.1；不接受任意路径 / URL；仓库 workflow 不能自开 v0.1 release 豁免 |
| `--legacy-format` | 仅 `legacy-release` 或非 release legacy 预览：固定白名单（caomei-auth / momei-dual / momei-allowlist / momei-exceptions / caomei-ui / dependfix-release；momei 双台账须用预先定义的复合格式 `momei-dual`，不允许任意拼接） | 不接受自由路径；`momei-exceptions` 纯 Code Scanning 台账在 v0.1 预览不产生豁免（见 §4.6） |
| `--baseline` | 非 release 可选 JSON 基线（上次 gate report）用于新增/消失对比；不存在或格式错 → error/1 | 不伪造历史；无基线时仅用 `created_at` 窗口与全量列表 |
| `--repo` | `owner/repo`；缺省 `GITHUB_REPOSITORY`；本地可推断 | 多仓 v1 不默认放开；owner 发现作为显式可选 |
| token | 推荐 `DEPENDFIX_ALERTS_TOKEN`（Dependabot PAT）、`GITHUB_TOKEN` / `CODE_SCANNING_TOKEN`（Code Scanning） | 历史名映射：`DEPENDABOT_TOKEN` / `DEPENDABOT_ALERTS_TOKEN` / `SECURITY_ALERTS_TOKEN` / `GH_PAT` / `GH_TOKEN`（是否统一改名待用户裁定）；不进入明文参数日志，仅 env / Action input 传递 |
| `--json-out` / `--md-out` / `--output-dir` | 显式输出 JSON / Markdown；Action 自动上传 artifact 并写 Step Summary | 不默认写工作区受版本控制文件；不修改 `.gitignore` |
| 仓库配置 | 不新增仓库级 gate 配置文件；`.github/dependfix-waivers.json` 只承载豁免；`.github/dependfix.yml` 保持运行配置 | 禁止在 `.github/dependfix.yml` 放 waivers/路径/模式/gate 键；中心策略后续按豁免规范优先级实现，仓库不能自开更宽松策略 |
| 兼容参数 | 非 release 可用 legacy 预览；release 允许 `none`（默认不豁免）或 `legacy-release`（迁移过渡） | 不接受任意文件路径/URL；合法格式白名单与已知仓库路径，详见 §4.6 |

优先级（与豁免规范一致）：平台/中心显式策略（后续）> CLI > env > 默认；任何来源不可放宽 Critical 禁止、High 有效豁免条件、最长有效期与 fail-closed 规则。

### 4.5 退出码、decision 与输出契约

**profile × 状态 → decision / exitCode（唯一口径）**

| 状态 | release | daily / weekly / phase-close |
|:--|:--|:--|
| 无未豁免 Critical/High、源 OK、台账 OK | `pass` / 0 | `pass` / 0 |
| 存在未豁免 Critical/High（含 dismissed 未豁免） | `block` / 1 | 默认 `report` / 0；`--fail-on critical\|high` 命中则 `block` / 1 |
| 数据源 token 缺失 / 401/403/404 / 超时 / 429/5xx 耗尽 / 分页超限 / 未知严重级 | `error` / 1 | `error` / 1 |
| waiver 文件级失败（`invalidWaiverFiles>0`：不可读、非法 JSON、超限、根结构错、软链等；文件不存在不算失败） | `error` / 1 | `error` / 1 |
| waiver 条目级无效（`invalidWaiverEntries>0`，不产生豁免） | `error` / 1 | `report` / 0（warning；对应告警仍按未豁免，可触发 `--fail-on`） |
| 过期 / unused / reviewDue / duplicateWaiverMatches | warning；过期条目命中的 High 未豁免则 `block` / 1 | warning / `report`（或 `pass` 无其它发现）/ 0 |
| `--fail-on` 传入 release | 配置错误 exit 2（release 不支持该开关） | 合法参数，默认 `none` |
| 调用 / 配置错误（未知 profile、缺 profile、未知 flag、无法写出报告、release 下非法 legacy 源等） | exit 2 | exit 2 |

| 退出码 | 含义 |
|:--:|:--|
| `0` | `pass` 或非 release `report`（源与台账均为 `ok` / 合法；含 warning 不阻断） |
| `1` | `block`（policy 阻断）或 `error`（fail-closed：源失败、无效台账文件、release 无效条目、未知严重级等） |
| `2` | 调用 / 配置错误：未知 profile、参数缺失 / 非法、release 下 `--fail-on` 或非法 legacy 源、输出路径错误 |

- `decision` 仅 `pass | report | block | error`；v1 不提供 hidden fallback / `degraded`（未来若批准显式 fallback 须单独立项定义，不得静默启用）。`report` 仅用于非 release 有发现但不阻断；不得写成 `pass`。调用 / 配置错误（exit 2）可不产出正式报告，仅在 stderr 输出原因。
- Action 映射：任一非 0 使 job 失败；发布 job 通过 `needs: gate` 依赖 gate。JSON 写入后 `exitCode` 与进程退出码一致。

**JSON 报告契约（`reportVersion: 1`，向后兼容仅做加法）** 至少包含：

- 元数据：`reportVersion`、`toolVersion`、`profile`、`repository`、`generatedAt`（UTC ISO）、可选 `commit`（`GITHUB_SHA`）、`decision`、`exitCode`、`summaryText`。
- 严重级统一词表：`critical | high | medium | low | unknown`（API `moderate` 归一为 `medium`；JSON / Markdown / 日志不得混用 `moderate`；Code Scanning 无级别时按固定规则映射，缺全部字段 → error）。
- `sources[]`：每源 `name`（`dependabot` / `code-scanning`）、`kind`（`ok | failure | skipped`）、`state`、`detail`、分页 / 请求摘要；Secret Scanning v1 不出现或标 `skipped`；不输出 token / 请求头 / raw HTML。
- `counts`（单位严格区分，沿用规范 v0.1 命名）：`openAlertsRaw`（告警数）、`inScopeAlerts`（告警数）、`alertsWaived`（告警数）、`effectiveUnfixed`（告警数：阈值内未豁免 Critical/High，含 open 与 dismissed 未豁免）、`alertsBlocking`（告警数：当前 profile 阻断数；release 等于 `effectiveUnfixed`，非 release 默认 0 或由 `--fail-on` 阈值内未豁免计数）、`alertsFound`（告警数：阈值后含 waived，用于与 dependfix 口径对齐）、`expiredWaiverEntries`（条目数）、`reExposedAlerts`（告警数）、`invalidWaiverFiles`（文件数）、`invalidWaiverEntries`（条目数）、`duplicateWaiverMatches`（告警数）、`unusedWaiverEntries`（条目数）、`reviewDueEntries`（条目数）、`waiverFileDigest`（字符串 / 缺失）；可选 `newAlerts`（告警数，仅 baseline 比较时）。
- `alerts`：`blocking` / `waived` / `reviewDue` / `nonBlocking` 列表（按需含 `source`、`id`、`severity`、`state`、`package`、`advisory`、`url`、`waiverId`、`category`、`expiresAt`）；仅白名单字段输出；所有文本纯文本转义、禁止控制字符 / 原始 HTML / 未转义 `<` `>` / secret；URL 仅输出校验后的 `https://` 链接或仓库相对路径，不可点击注入；超量列表显式截断并注明“完整见 JSON artifact”，不得静默改计数。
- `waiver`：`source`（`none | legacy-release | repo-v1`）、`legacyFormat?`、`path`（固定文件 / 白名单旧文件）、`present`、`digest`、`counts`、`errors[]` / `warnings[]`。
- Markdown / Step Summary：状态、仓库 / 时间、数据源状态、计数表、阻断 / 豁免 / 健康度摘要、采集时间与 digest；Step Summary 不输出完整敏感明细；artifact 保留 30 天（与现有 Action 一致）。旧 `report-only` 报告字段与退出码不变。

### 4.6 旧格式迁移 / 兼容读取策略

- **默认只读新文件**：`repo-v1` 行为只读 `.github/dependfix-waivers.json`；旧格式不自动探测、不隐式回退、不合并多份台账。`--waiver-source legacy-release` 仅是按仓明确的过渡通道，不是默认行为。
- **release 过渡**：在 v0.1 边界 / `security.md §5.9` 未修订前，release 允许 `--waiver-source none`（默认，不豁免）或显式 `--waiver-source legacy-release --legacy-format <固定格式>`（沿用现发布台账口径，含 Code Scanning `location`，并保留旧门禁权威）；不得直接使用 `repo-v1`。legacy 缺失必填字段、无效 JSON、重复/冲突条目按旧门禁 fail-closed；momei 双台账使用预先定义的 `momei-dual` 复合格式（不任意拼接）；旧门禁保留至等价验证 + 至少一个发布周期 / 维护者确认（规范 §8.1）。
- **非 release 的 legacy → v0.1 预览映射**：只映射 `source=dependabot` 的 High 条目；**Code Scanning 条目恒不匹配（v0.1 静态分析源永不匹配），momei `security-alert-exceptions`（当前唯一 Code Scanning 条目）与 caomei-auth Code Scanning 条目均不进入豁免计数、仅提示保留旧门禁**；旧格式缺失 v0.1 必填字段（`ecosystem` / `scope` / `owner` / `approvedBy` / `approvedAt` / `expiresAt` / `ticket` / `category` 等）一律按条目无效处理（`invalidWaiverEntries`），**禁止合成/猜测宽松字段**；`reason` 超长等按 v0.1 规则截断改写前不迁；Markdown 台账不自动解析（rss-impact-server 人工迁移）。
- **与 `audit.ignore` / release exemptions**：兼容适配仅作迁移读，不写入、不替换 `pnpm-workspace.yaml audit.ignore` 或 `.github/release-security-exemptions.json`；迁移完成后移除 legacy 预览 / 过渡适配并更新文档。

## 5. 迁移与落地阶段

| 阶段 | 内容 | 验收 / 证据 | 非目标 / 风险控制 |
|:--|:--|:--|:--|
| **P0 契约冻结（本评估后）** | 用户裁定 §6 待定项；**先裁定是否修订豁免规范 v0.1 边界 + `security.md §5.9` + review 检查点矩阵（含 `repo-v1` release 授权/审计模型）**；冻结回执 JSON / 退出码 / profile / token 命名；只读核对各仓当前 run 与台账快照 | 决策记录 + 快照（只读命令输出，不落敏感值）；文档/backlog 同步；未获授权前 release 只能 legacy-release / 旧门禁权威 | 不改运行时、不改任何仓库 workflow；不得在未授权时打通 `repo-v1` release 放行 |
| **P1 试点对账（双跑）** | 选 **caomei-auth**（25 条豁免、双 token、周+发布）与 **caomei-ui**（空台账、单 PAT、每日+发布）；门禁以只读原型/CLI 跑 daily/report 对照旧脚本与告警快照 | 两仓各场景（pass / open High / dismissed High / expired / invalid / source error）计数、阻断集合、豁免命中逐条 diff；差异有解释；零写操作、零 secret 泄漏；旧门禁仍为权威 | 不切换 workflow、不删旧脚本、不要求新文件先落库；momei（双台账 + fallback + transition）作为第二阶段难例；Code Scanning 旧条目仅记录不改 |
| **P2 公共核心 + CLI / Action / 模板** | 抽出 `@dependfix/core` / engine 的共享 gate 纯逻辑；实现 `dependfix gate`；新增独立只读 `gate/action.yml` 与 daily / weekly / release 模板；补 schema/匹配/过期/无效/限流/权限负例单测与集成测试 | 单测 + mock API/回放夹具 + Action 模板测试（缺 token、403、分页超限、过期、无效均符合退出码）；`reportVersion: 1` 契约快照；CLI 产物冒烟；文档更新 | 不新建包（除非用户另行裁定）；不依赖平台 DB；不改变根 `action.yml` 默认写模式；release 模板在授权前使用 legacy-release 过渡 |
| **P3 逐仓替换旧脚本** | 按试点结果逐仓 PR：旧格式人工映射 + owner 确认；daily/weekly/phase-close 可先切 `repo-v1` 只读预览；release 仅在 §6 规范修订授权后切 `repo-v1`，否则保留旧门禁 / 用 `legacy-release` 双跑过渡；移除旧脚本/台账须等价验证 + 至少一个发布周期 | 每仓独立 PR 与 Review Gate；双跑差异 0 或逐条豁免说明；至少一次发布/周期 run 通过；旧门禁退出条件与回滚步骤成文 | 不批量自动迁移、不代改目标仓、不删除旧台账直到等价确认；Code Scanning 豁免未定前保留旧门禁处理该源 |
| **P4 平台通知 / 周期任务统一** | 平台调度/通知复用同一 gate 核心（读取相同 JSON 契约/语义），统一趋势与 issue/通知路由；可选跨仓 owner 巡检 | 平台侧集成测试 + 通知模板快照；与独立 CLI 结果一致；权限仍只读 + 通知分离 | 不作 v1 前置；不在本轮实现；保留 standalone 路径，平台不可用不影响发布 gate |

**最小权限 workflow 模板（示意，路径 / Secret 名实现阶段确认；Action 版本必须钉定，不用浮动 `@main`）**：

```yaml
# daily（只读；Action 自动上传 JSON/MD artifact 并写 Step Summary；issue 通知另拆 job 只给 issues: write）
on:
  schedule: [{ cron: "0 1 * * *" }]
  workflow_dispatch:
permissions:
  contents: read
  security-events: read   # 仅 code-scanning 启用时需要
jobs:
  gate:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
        with: { persist-credentials: false }
      - uses: dependfix/dependfix/gate@<pinned-version>
        with:
          profile: daily
          waiver-source: repo-v1   # 只读预览；旧格式用 legacy 预览（不用于发布放行）
          fail-on: none            # 非 release 可选 none / critical / high；baseline 可选
          dependabot-alerts-token: ${{ secrets.DEPENDFIX_ALERTS_TOKEN }}
          code-scanning: true
```

```yaml
# weekly（只读深度巡检；Action 自动上传 artifact / Step Summary；可按需 fail-on）
on:
  schedule: [{ cron: "0 12 * * 5" }]
  workflow_dispatch:
permissions:
  contents: read
  security-events: read
jobs:
  gate:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
        with: { persist-credentials: false }
      - uses: dependfix/dependfix/gate@<pinned-version>
        with:
          profile: weekly
          waiver-source: repo-v1
          fail-on: none
          dependabot-alerts-token: ${{ secrets.DEPENDFIX_ALERTS_TOKEN }}
          code-scanning: true
```

```yaml
# release：gate 独立只读 job；Action 自动上传 artifact / Step Summary；publish job 用 needs: gate 且单独授予写权限（示意，按现有发布链最小化）
on:
  workflow_call:
    secrets:
      DEPENDFIX_ALERTS_TOKEN:
        required: true
permissions: {}
jobs:
  gate:
    permissions:
      contents: read
      security-events: read
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
        with: { persist-credentials: false }
      - uses: dependfix/dependfix/gate@<pinned-version>
        with:
          profile: release
          waiver-source: legacy-release
          legacy-format: <approved-legacy-format>   # 过渡期；规范修订授权后改 repo-v1
          dependabot-alerts-token: ${{ secrets.DEPENDFIX_ALERTS_TOKEN }}
          code-scanning: true
  publish:
    needs: gate
    permissions:
      contents: write
      id-token: write
    runs-on: ubuntu-latest
    steps:
      - run: echo "在此接入现有 release / publish 步骤；gate job 不共享任何写权限"
```

**落地前置**：豁免规范 v0.1 阶段 0 的 Dependabot fetcher `scope` / 精确 `installedVersion` 字段映射；Code Scanning 豁免口径裁定；**§2 / §4.1 发布规范合规前置（v0.1 边界 + `security.md §5.9` + review 检查点矩阵修订授权及 release 授权/审计模型）**；`reportVersion: 1` 与 CLI 子命令版本；试点仓 owner 确认台账与 `approvedAt` 日期。

## 6. 风险、待用户裁定与证据

### 6.1 风险与缓解

| 风险 | 影响 | 缓解 |
|:--|:--|:--|
| 策略差异导致误阻断或误放行 | 旧门禁与 gate 结论不一致、发布被意外拦下 | P1 双跑 diff；过渡期 release 只认 `legacy-release` / 旧门禁；`false-positive` / open 状态绑定；未知严重级 fail-closed；Code Scanning 缺口单独裁定 |
| 未获授权把 v0.1 台账用于 release | 违反 `security.md §5.9`（唯一发布台账）与 v0.1 §1 边界；审计 Reject | 按 §2 / §4.1 合规前置：release v1 默认 `waiver-source legacy-release` / 旧门禁权威；改 `repo-v1` 须 P0 用户授权修订 v0.1 + §5.9 + review 检查点矩阵并定义中心授权/审计 |
| PAT 权限过大 / 泄漏 / 轮换 | 仓库数据暴露或 Dependabot 读取被利用 | 独立 fine-grained PAT 仅 `Dependabot alerts: read`；只经 secret env 传入，不进日志/JSON/artifact；每仓独立 workflow；发布 job 不共享写权限 |
| 限流 / 分页 / 超时 | 发布被阻断或数据不完整 | 分页 100 / 上限 20 页 fail-closed；尊重 `retry-after` / reset；重试上限；串行默认；不分页截断 |
| 误阻断 / 业务连续性 | 试点仓发布被 gate 误拦 | 先 report / daily 双跑；release 切换前等价验证；旧门禁保留一个发布周期；可回滚 workflow；不默认 PR 门禁 |
| audit fallback / 降级被当作通过 | dismissed / Code Scanning 漏检 | v1 不提供 fallback / degraded 决策；release 禁止；未知 flag 走 exit 2；未来若用户要求启用须另立契约，且不得输出 `pass` |
| Node / Action 依赖与供应链 | 特定 runner 版本不可用、Action 构建慢或包被投毒 | CLI 现有 engines 与 setup-node 固定版本；gate Action 固定 npm/action 版本，不浮动 ref；发布前按仓库发布规范审计；最小依赖入口 |
| 新包/多版本维护 | 版本漂移、发布成本 | 推荐不新建独立包；gate 与 CLI 同源；`reportVersion: 1` 兼容策略；版本变更走常规发布 |
| 平台依赖 / 运维成本 | 平台不可用阻断发布或增加权限面 | 方案 D 不依赖平台；平台仅后续调度/通知层；独立 CLI 可本地运行 |
| Secret Scanning 未覆盖 | 密钥泄露风险不在门禁 | v1 明确范围外；输出中显式说明未启用源；后续单独立项并核验权限，不假装无告警 |

### 6.2 待用户裁定

| 待裁定项 | 建议 |
|:--|:--|
| **发布规范修订授权（先决 blocker）**：是否修订豁免规范 v0.1 边界 + `security.md §5.9` + review 检查点矩阵，允许 release 使用 `.github/dependfix-waivers.json` | **先裁定**：未获授权前 v1 release 允许 `--waiver-source none`（默认不豁免）或显式 `legacy-release` 过渡 / 保留旧门禁权威，不得用 `repo-v1` 放行 High；若批准修订，须同步 §5.9 / 检查点矩阵并定义中心/管理员授权 + 审计记录，仓库不可自开 `enforce` |
| 是否采用方案 D（CLI 只读子命令 + 独立 Action + 模板） | 推荐 D；不新建 `@dependfix/gate` 包 |
| 是否允许 `audit` fallback / degraded | 建议 v1 不提供（默认无 fallback；release 禁止）；未来如需启用，仅非 release 显式 flag 且不得声称通过，另定契约 |
| Secret 名是否统一 | 建议统一：`DEPENDFIX_ALERTS_TOKEN`（Dependabot PAT）+ Actions `GITHUB_TOKEN` / 可选 `CODE_SCANNING_TOKEN`；旧名 `DEPENDABOT_TOKEN` / `DEPENDABOT_ALERTS_TOKEN` / `SECURITY_ALERTS_TOKEN` / `GH_PAT` / `GH_TOKEN` 在迁移期映射或逐仓改名 |
| 试点仓选择 | 建议先 **caomei-auth** + **caomei-ui**（复杂台账 vs 空台账）；momei 第二期处理双台账 / fallback / transition |
| 每日巡检是否阻断 | 建议 daily 默认只读不因告警阻断（`report`/0）；源失败 / `invalidWaiverFiles>0` 仍 fail-closed（`error`/1）；`--fail-on critical\|high` 显式开启；issue / 通知 opt-in、独立 job |
| Code Scanning 豁免承载 | **阻塞项**：v0.1 静态分析源永不匹配；需裁定 v0.2 扩展（source/ruleId/location）或迁移期保留旧门禁；`legacy-release` 过渡可保留旧 Code Scanning 语义，但 `repo-v1` 未扩展前不得静默沿用旧条目 |
| 旧格式兼容窗口 | 仅非 release 的 `repo-v1` 预览 / 过渡期 `legacy-release`、已知格式白名单；legacy→v0.1 只映射 Dependabot High、缺必填字段判条目无效、Code Scanning 恒不匹配；Markdown 不解析；等价后移除 |
| 多仓 / 组织巡检与 Secret Scanning | 发布优先每仓独立；组织级由平台后续或显式 PAT；Secret Scanning 不在 v1 |
| 中心策略载体与 `waiverMode` 默认 | 沿用豁免规范 v0.1：默认 `off`，中心显式优先，仓库不可自开 enforce；`dependfix gate` 不改变 pipeline `waiverMode`，release `repo-v1` 需 §6.2 首项授权，不放宽 Critical / 180 天 / controls |

### 6.3 证据与来源

- 本地依据（2026-12-25 只读）：`packages/cli/src/cli/index.ts:36-41`、`packages/cli/src/app/pipeline.ts:154-168`、`packages/engine/src/app/index.ts:405`、`packages/engine/src/app/result-assembly.ts:279`、`packages/core/src/report/writer.ts:19`、`action.yml:12-16,165-173,279-300`、`scripts/check-release-security-alerts.mjs`、`scripts/regression/run-periodic-regression.mjs:207-272`、`scripts/check-audit-cadence.mjs`、`docs/standards/security.md`（§5.9 发布台账唯一落点 / 同步 review 检查点矩阵要求）、`.github/skills/code-reviewer/references/code-quality-checklist.md`、[规范 v0.1](./2026-12-25-dependfix-waivers-spec-v0.1.md)（§1 非发布豁免 / 静态分析源永不匹配）、[豁免评估](./2026-12-25-alert-waiver-config-evaluation.md)。
- 跨仓只读：caomei-auth `scripts/security/check-alerts.mjs` + `alert-policy.mjs` + `.github/security-alert-exemptions.json` + `.github/workflows/{regression-weekly,docker,docker-publish}.yml`；momei `scripts/security/check-github-security-alerts.mjs` + `security-alert-gate-shared.mjs` + `security-alert-gate-policy.mjs` + 双台账 + `release.yml` / `regression-weekly.yml` / `dependency-risk-daily.yml`；caomei-ui `scripts/release/check-security-alerts.mjs` + `.github/security-alerts-exemptions.json` + `security-alerts.yml` / `release.yml`；dependfix `scripts/check-release-security-alerts.mjs` + `.github/release-security-exemptions.json` + `release.yml` / `regression-weekly.yml` / `security-auto-fix.yml`；rss-impact-server `docs/security-waivers.md`。未修改这些仓库。
- 官方资料（访问日期 2026-12-25）：[GitHub REST Dependabot alerts](https://docs.github.com/en/rest/dependabot/alerts)（端点、`state` / `scope` / `manifest_path` / `version_requirement` 字段、分页、公开预览提示）、[GitHub REST Code Scanning](https://docs.github.com/en/rest/code-scanning/code-scanning)（`open` / `dismissed` / `fixed`、`per_page<=100`、权限与 403/404/503）、[GitHub REST Secret Scanning](https://docs.github.com/en/rest/secret-scanning/secret-scanning)（`open` / `resolved`、resolution 枚举、权限与管理员/安全经理要求）、[GitHub REST rate limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api)（PAT 5,000/h、`GITHUB_TOKEN` 1,000/h/repo、403/429、`retry-after` / `x-ratelimit-reset`）、[pnpm audit](https://pnpm.io/cli/audit)（registry advisory 查询、仅 GHSA、`--audit-level`、`--ignore-registry-errors`、`audit.ignore`）。官方文档示例 API 版本为 `2026-03-10`，现有脚本固定 `2022-11-28`，实现前需核验版本策略。
- 未核实：Secret Scanning 在 Actions `GITHUB_TOKEN` 下的实际可用权限未在本仓实测；平台侧现有调度/通知接口未做代码级集成验证；跨仓实跑计数以 P1 双跑为准。

**去向**：保留为方案决策依据；实现需求登记于 [backlog 候选](../../plan/backlog.md)，进入实现阶段前需用户裁定 §6.2。
