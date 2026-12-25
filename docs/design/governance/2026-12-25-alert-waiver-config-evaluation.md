# dependfix 告警忽略 / 豁免配置可行性与方案评估（2026-12-25）

> **状态**：评估完成、仅规划草案；**未实现读取逻辑、未改扫描 / 通知 / 修复行为、未改任何 GitHub 告警或仓库配置**。已登记 [backlog 候选](../../plan/backlog.md)；阶段上收与实现需用户另行决策。
>
> **后续（2026-12-25）**：规范 v0.1 已落档于 [dependfix 告警豁免文件规范 v0.1](./2026-12-25-dependfix-waivers-spec-v0.1.md)。两者不一致时以规范 v0.1 为准（`category` 最终枚举 `false-positive / no-fix / mitigated / hard-fix / accepted-risk`，旧 `upstream-no-fix` 映射为 `no-fix`；`.github/dependfix.yml` 不承载 waivers / 路径 / `waiverMode`；固定文件 `.github/dependfix-waivers.json` 增加普通文件 / 256 KiB / 原型链风险键预筛要求）。本评估保留为背景与方案比较记录。
>
> **代码基线**：`master`（`cacc856e`，2026-12-25，工作区干净，与 `origin/master` 同步）；代码事实以本仓当前源码为准。
>
> **动因**：2026-12-25 告警批次只读核查发现 5 仓 32 条 open High 中 28 条为仓库已登记的受控豁免 / 上游无修复阻塞，但 dependfix 拉取后仍全部按「未修复高危」进入报告、通知与平台统计；各仓豁免载体已出现至少 3 种形态（`.github/security-alert-exemptions.json`、`.github/security/dependency-risk-allowlist.json`、`docs/security-waivers.md`）。

## 1. 现状核实（代码与配置）

### 1.1 配置加载、校验与仓库级设置

| 层 | 现状 | 证据 |
|:--|:--|:--|
| 运行时配置 | `resolveRuntimeConfig` 合并 CLI 覆盖 > 环境变量 > 默认值；`validateRuntimeConfig` 校验 token、仓库列表、模式、截断上限等；当前**没有**按告警的忽略、豁免或白名单字段 | `packages/engine/src/config/index.ts:817`；`packages/engine/src/config/validation.ts:32` |
| 已有告警范围控制 | 仅严重级别阈值 `severityThreshold`（默认 `high`）、单仓上限 `maxAlertsPerRepository`（默认 20）、`allowMajorUpgrade`（默认 false）与 overrides 保护 / 生命周期；没有 GHSA / 包 / 路径 / scope 级过滤 | `packages/engine/src/config/index.ts`（`DEFAULT_RUNTIME_CONFIG`）；`packages/core/src/filters/alert-filter.ts:72`、`:127` |
| 平台仓库级设置 | `Repository` 实体已有 `verifyCommands`（`:142`）、`prCheckFocus`（`:157`）、`allowMajorUpgrade`（`:212`）、`baselineRedCarrier`（`:224`）与执行超时列；无告警豁免列 | `apps/platform/server/entities/repository.ts:142`、`:157`、`:212`、`:224`；`apps/platform/server/schemas/repository.ts` |
| 平台扫描编排 | 扫描请求携带 `severityThreshold`，仓库级 `verifyCommands` / `allowMajorUpgrade` 注入执行器；`maxAlertsPerRepository` 固定 20 | `apps/platform/server/services/scan-orchestrator.service.ts:421-444` |
| 仓库自身豁免 | 各仓自建，非 dependfix 消费面：caomei-auth `.github/security-alert-exemptions.json`（25 条：24 条 Dependabot + 1 条 code-scanning；Dependabot 条目含 alertNumber / ghsaId / package / category / expiresAt，文件无 severity 字段，High 由 open 告警 API 判定）、momei `.github/security/dependency-risk-allowlist.json`（含 advisoryId / packageName / severity / approvedPaths / reviewBy）、rss-impact-server `docs/security-waivers.md`（Markdown 表 + 缓解说明） | 2026-12-25 只读核查（各仓 master 实际文件 + open 告警 API；见 §6） |

**结论**：当前 `severityThreshold` 只是粗粒度漏斗，无法表达「同仓同严重级但仅某些 GHSA / 包 / 路径 / 版本已受控豁免」；各仓豁免仅用于各自的发布 / 审计门禁，dependfix 不读取它们。

### 1.2 告警拉取、字段可用性与分析链路

1. `fetchRepoAlerts`（`packages/engine/src/app/repo-alerts.ts:47`）并行拉取 Dependabot（另有可选 Code Scanning / Code Quality），归一化为 `NormalizedSecurityAlert`（`packages/core/src/alerts/index.ts:15`）。当前模型有 `source` / `repository` / `severity` / `packageEcosystem` / `packageName` / `manifestPath` / `ghsaId` / `cveIds` / `dependencyType` / `vulnerableRange` / `dependencyPath` 等；**没有** `scope`（dev/runtime）、`installedVersion`、Dependabot 侧依赖链；`dependencyPath` 仅由 pnpm-audit 源填充（`string[]`，见 `pnpm-audit-fetcher.ts:442`）。
2. **字段 ↔ 数据源可用性**（决定 schema 可匹配维度，未知一律 fail-closed）：

| 维度 | 当前 alert 模型 | Dependabot 源 | pnpm-audit 源 | 需补的能力 |
|:--|:--|:--|:--|:--|
| 仓库 / 包 / 严重级 / GHSA / CVE | 已有 | 已有（`ghsaId` + `cveIds`） | `ghsaId` / `cveIds` 有则映射 | 无需新增 |
| ecosystem | `packageEcosystem` | 已有 | 有（npm 等） | 无需新增 |
| manifest 路径 | `manifestPath` | 已有 | 仅当前目录 lockfile | 无需新增 |
| 直接 / 传递 | `dependencyType`（`dependabot-fetcher.ts:116` 由 `dependency.relationship` 映射为 direct/indirect → direct/transitive） | 已有 | 待核对（无则 null） | 不新增 `relationship` 字段 |
| scope（runtime / development） | **无** | API 有 `dependency.scope`，fetcher 未读取 | 无 | `dependabot-fetcher` 增 `scope`（可选）；pnpm-audit 无则该约束不匹配 |
| installedVersion | **无** | API `dependency.version_requirement`（如 `2.8.0`；若返回范围则非精确版本） | 无 | fetcher 仅当值为精确版本时写入；范围 / 缺失 → 版本约束条目 fail-closed |
| dependencyPath（链） | 仅 pnpm-audit `dependencyPath: string[]` | 无 | 有（多路径数组，任一命中） | Dependabot 链暂不支持：带 `dependencyPath` 的条目在 Dependabot 源不匹配；后续可评估 lockfile 链解析 |
| advisory 内部 id | 无独立字段（`ruleId` 对 Dependabot 即 GHSA，对 pnpm-audit 可能是内部 ID） | GHSA / CVE 足够 | GHSA / CVE 足够 | schema 仅用 GHSA / CVE，不引入 `advisoryId` |

3. report-only（`packages/engine/src/app/repo-report.ts:17`）与 fix（`packages/engine/src/app/repo-fix.ts:272` `fetchRepoFixInputs`）共用同一前置链：`filterAlerts(severityThreshold)` → `prioritizeAlerts` → `limitAlerts(maxAlertsPerRepository)` → 写入 `ctx.allAlerts` / 仓库结果。
4. fix 管线随后按 manifest 分区（`partitionSubmanifestAlerts`）、同告警连续失败跳过（`applyRepeatedFailureSkips`）、升级 / 验证 / 交付与 PR 创建；不可修复 / 跳过的告警按 `skipped` / `failed` / `converged` 等 `alertOutcomes` 回写。汇总在 `result-assembly.ts:90-95`：`alertsFound = allAlerts.length`；`alertsUnfixed = allAlerts.length − fixed − converged`；`alertsSkippedByReason` 需满足 `sum === alertsSkipped`（`packages/core/src/report/types.ts:13`）。
5. 平台把结果落为 `ScanResult`（按 `repositoryId + upstreamId` 唯一；`fixStatus` 为 `not-tried` / `failed` / `skipped` / `success` / `converged` 等，`supersededAt IS NULL` 为活跃）与运行摘要 `summaryJson`（`alertsFound`、`alertsUnfixed`、`alertsTruncatedBySeverity`、`alertsConverged` 等）。
6. 通知层：批次终态 `notifyBatchTerminal` 调 `queryUnfixedSecurityAlerts`（`apps/platform/server/services/notification/batch-notification.service.ts:32`、`high-risk.ts:193`），按 `severity ∈ [critical, high] + fixStatus ∈ [not-tried, failed, skipped] + supersededAt IS NULL` 聚合；周报 `queryActiveUnfixedHighRisk`（`high-risk.ts:203`）同源。模板把 `summary.alertsConverged` 展示为「本地已满足（converged）」的 `exempted`，**不是告警豁免**；截断数另由 `summaryJson.alertsTruncatedBySeverity` 展示。

### 1.3 要接入「已知误报 / 受控豁免」的切入点

| 流程 | 切入点 | 影响 |
|:--|:--|:--|
| 告警归一化 | `dependabot-fetcher.ts` 增 `scope`（来自 `dependency.scope`）与可选精确 `installedVersion`（`dependency.version_requirement` 为精确版本时）；`NormalizedSecurityAlert` 增可选字段；`dependencyType` 已有不重复加 | 才可按 dev/runtime 与精确版本匹配；缺失则依赖该约束的条目 fail-closed |
| 配置解析与匹配 | 新模块（建议 `packages/core/src/waivers/`：schema 校验、策略校验、匹配纯函数）供 CLI / Action / 平台共用；不把匹配塞进 `filterAlerts` | 匹配 / 过期 / 无效配置回执可单测；`waiverMode=off` 完全绕过 |
| 抓取入口 | report / fix 共用链：`severityThreshold` 过滤 → 豁免归类（有效 / 过期 / 无效）→ 仅对未豁免 actionable 做 `prioritizeAlerts` + `limitAlerts`；waived 单列保留用于计数与报告 | 豁免不占 `maxAlertsPerRepository` 配额；有效未修复口径统一 |
| 修复规划 | `planRepoFixAlerts` / `runCodeScanningFixes` 前已无豁免项（waived 在入口分流） | 不写 overrides、不发起 PR、不消耗尝试次数；终态 `skipped` 原因 `waived` 计入 `alertsSkippedByReason` |
| 报告 | `packages/core/src/report/` 增原始终数 / 豁免 / 过期 / 无效 / 有效未修复与明细段；`RunSummary` 增字段（见 §3.5） | 兼容旧字段；旧 summary 缺新字段时展示层回退 0 |
| 平台持久化 | `ScanResult` 增 `waiverId` / `waiverExpiresAt`（或 `waiverJson`）列并迁移；旧行 NULL = 未豁免 | 通知 / 列表 / 周报可按同一口径排除 waived 并保留原始行 |
| 通知 | `high-risk.ts` 的未修复查询排除已豁免行；批次 / 周报模板单列 `waived` 与过期 / 无效 warning | 有效未修复驱动高危通知；不把豁免计入「未修复高危」主计数 |
| 平台 API / UI | 告警列表、运行详情、汇总卡增「有效未修复 / 豁免 / 过期」字段与筛选（阶段 2 评估） | 仅 additiv API；走契约冻结更新与迁移 |

## 2. 可选方案对比

| 维度 | A 中心化 dependfix 配置 | B 仓库级 dependfix 配置文件 | C 复用 / 统一各仓现有豁免文件 | D 混合：仓库级标准豁免 + 中心策略 |
|:--|:--|:--|:--|:--|
| 形态 | 平台 / dependfix 中央文件或 DB，按仓库 / 规则维护 | 各仓固定路径（如 `.github/dependfix-waivers.json`） | 直接读取 caomei-auth JSON、momei allowlist、rss-impact-server Markdown 等 | 固定仓库级标准文件作豁免来源；中央独立策略约束上限与禁止项；紧急豁免独立台账 |
| 45 仓可维护性 | 中高：改一处；但与目标仓代码审查分离 | 中：每仓提交小文件，随依赖 PR / 安全修复一起演进；可复制模板 | 低：3 种以上结构、语义各异，Markdown 需解析，容易漂移 | 中高：仓库侧自治 + 中心统一治理；迁移期只需适配层 |
| 权限 / 审计 | 中心管理员权限即可静默豁免多仓，审计依赖平台日志 | 走各仓 PR / CODEOWNERS / 分支保护，变更有仓库内审计历史 | 复用既有审计，但字段语义不统一（alertNumber 与 advisoryId 等） | 仓库级变更走仓库 PR；中心策略 / 紧急台账走平台管理员并写审计 |
| 配置漂移 | 目标仓升级修复或删除依赖后中心条目易残留 | 与目标仓 lockfile / 公告同仓，可被 CI 检查 unused / expired | 仓内已有，但 dependfix 需要读各仓路径与字段，易与仓内门禁语义错位 | 兼顾；中心策略明确上限，减少各仓自行放宽 |
| 永久静默风险 | 高（若没有强制到期 / 通知） | 中（靠 schema 强制 expiresAt + 平台复核告警） | 中高（rss-impact-server 的 `docs/security-waivers.md` 是 prose，无法可靠机检字段） | 低（强制到期 + 权限约束 + 中心策略禁止 Critical / 超期 fail-closed） |
| 结论 | 不适合作为唯一事实源（绕过仓库评审） | 适合作为豁免事实源 | 仅适合作为迁移期只读适配（阶段 1），不建议长期作为唯一格式 | **推荐** |

**推荐：D（混合）**。理由：豁免本质上是目标仓库对残余风险的自有决策，应由仓库 PR 留痕并随其代码演进（B 的优点）；同时 45 仓批量治理需要统一上限、审计口径、紧急处置与禁止 Critical 豁免等中心约束（补 A 的治理能力）。C 仅作过渡：阶段 1 可只读解析已知 JSON 结构映射为内部模型，Markdown prose 不在第一阶段解析，避免臆测。

## 3. 推荐方案详细设计（D）

### 3.1 配置位置与优先级

1. **仓库级标准豁免（唯一事实源）**：`.github/dependfix-waivers.json`（JSON，UTF-8；随默认分支读取；平台执行器在目标仓 clone 后读取，CLI / Action 在本地 checkout 读取）。
2. **中心策略（独立文件 / 平台设置，不含逐仓豁免清单）**：只定义全局上限与禁止项，schema 为 `policy.json`（见 §3.3）：`maxWaiverDays`、`allowHighWaivers`、`allowCriticalWaivers`（只读固定 `false`，出现 `true` 判策略非法）、`requireRuntimeControls`、`requireTicket`、`reviewDueDays` 等。CLI / Action 用 `--waiver-policy <path>` / `DEPENDFIX_WAIVER_POLICY`（缺省用内置默认策略，**不是无策略**）；平台侧可由组织配置或部署级策略文件提供。
3. **中心紧急豁免（独立台账，可选）**：单独文件 / 表 `emergency-waivers.json`，字段同仓库条目并额外必填 `approvedBy` + `secondApprover` + `approvalNote` + `expiresAt`（≤7 天）；仅允许显式 `repositories` 精确列表（禁止 `*` / glob）；是否启用及是否强制双人审批由用户裁定（默认 `emergencyWaiversEnabled=false`，双人审批建议默认开启）。**紧急台账与策略文件分离**，避免策略配置被用作静默放行面。
4. **优先级与合并**：`内置默认策略 < 仓库级豁免 < 显式启用后的中心紧急条目`。仓库级条目只在自身仓库生效且须通过策略校验；启用后的中心紧急条目按显式 `repositories` 覆盖匹配但只能收紧条件（不得放宽 Critical 禁止 / 最长有效期）；策略超限 / 禁止 → 条目失效并 warning；策略不能把仓库已删除 / 过期的条目重新激活。
5. **与现有配置的关系**：`severityThreshold`、`maxAlertsPerRepository`、`allowMajorUpgrade` 保持原语义（先阈值，再豁免归类）；`audit.ignore`、`.github/release-security-exemptions.json` 是仓库自身依赖审计 / 发布门禁配置，**不复用、不写入、不作为豁免数据源**。
6. **运行时开关**：新增 `waiverMode: 'off' | 'report' | 'enforce'`（默认 `off`；CLI / env / 平台仓库级可设）。`off` 完全不读文件、行为与现状逐字节一致；`report` 解析并在报告披露，不改变修复与通知计数；`enforce` 才分流修复与「有效未修复」口径。平台侧可另行设 `waiverPolicy` 覆盖默认策略。

### 3.2 Schema（仓库级豁免 `.github/dependfix-waivers.json`）

```json
{
  "schemaVersion": 1,
  "waivers": [
    {
      "id": "domutils-momei-removeSubsets-2026-12-25",
      "ecosystem": "npm",
      "package": "domutils",
      "advisory": { "ghsa": "GHSA-42h4-gpjh-8xhf", "cve": "CVE-2026-145165" },
      "scope": "runtime",
      "manifestPath": "pnpm-lock.yaml",
      "category": "upstream-no-fix",
      "reason": "mjml/cheerio 链仍依赖 domutils 2.8.0/3.2.2，3.x 无补丁且 4.x 与 cheerio 不兼容",
      "compensatingControls": [
        "removeSubsets 仅由 css-select 多根查询经受控 mjml/juice 邮件模板触达，不接受不可信外部 HTML"
      ],
      "owner": "CaoMeiYouRen",
      "ticket": "https://github.com/CaoMeiYouRen/momei/issues/123",
      "approvedBy": "CaoMeiYouRen",
      "approvedAt": "2026-12-25",
      "reviewBy": "2027-03-31",
      "expiresAt": "2027-03-31"
    }
  ]
}
```

> 示例以 momei domutils 残余告警（GHSA-42h4 = removeSubsets CPU）为参照，字段值为格式演示；`installedVersion` / `dependencyPath` 为可选约束，见下。中英文不混用字段值；`reason` / 控制项禁止写入任何 token / 密钥。

字段规则（防滥用）：

- `schemaVersion` 必填且仅接受 `1`；`waivers` 必填数组（可空）。
- `id` 必填、仓库内唯一，匹配 `^[a-z0-9][a-z0-9._-]{0,99}$`；`ecosystem` 必填；`package` 必填且为**精确包名**（禁止 `*`、正则、范围、`@scope/*` 通配）。
- `advisory` 必填对象，至少一个精确 `ghsa` 或 `cve`（均为字面量，GHSA 大写 `GHSA-...` / CVE 大写 `CVE-...` 规范化；禁止通配）。匹配谓词：已填标识中至少一个与告警同类型标识相等（GHSA 对 `ghsaId`、CVE 对 `cveIds`）；双方都拥有的类型必须相等，否则视为冲突不匹配；告警缺少某类型标识（如仅 `ghsaId` 无 `cveIds`）时该类型不参与冲突判定，waiver 仅填该缺失类型则不命中；不填写的类型不约束。
- **`scope` 必填**：`runtime` 或 `development`；告警源未提供 `scope` / 值为未知时，任何豁免条目均**不匹配**（fail-closed，避免省略绕过 runtime 管控）。
- `installedVersion` 可选，**精确版本**（禁止范围）；仅当告警源提供精确版本（Dependabot `dependency.version_requirement` 为精确值，或未来 lockfile 解析）且完全相等时匹配；源无精确版本或不相等 → 不匹配（fail-closed）。Dependabot 返回范围（如 `^3.2.2`）时不视为精确匹配。
- `manifestPath` 可选，仓库内相对路径（禁止绝对路径、`..` 与 glob）。
- `dependencyPath` 可选，Dependabot 源不支持（带该约束在 Dependabot 告警上不匹配）；pnpm-audit 源 `dependencyPath: string[]` 中任一精确链相等即命中（不区分顺序语义按源提供原样）。
- **匹配维度全部 AND**；未填写的可选维度不加限制，但 `scope` 必填。`ecosystem + package + advisory 至少一项 + scope + expiresAt` 为最小必填集合。禁用 `severity: all`、`package: "*"`、空 `reason` 等宽泛规则；静态分析源（`code-scanning` / `code-quality`）**永不被本 schema 匹配**（显式规则，不论 package 名是否巧合）。
- `category` 必填枚举：`false-positive` / `upstream-no-fix` / `accepted-risk` / `mitigated` / `hard-fix`。
- `reason` 必填（10–500 字符）；`scope=runtime` 时 `compensatingControls` 必填至少 1 条（默认策略 `requireRuntimeControls=true` 对所有 category 生效；每项 1–300 字符，不匹配空串）；开发 scope 可省略。自由文本进入日志 / 报告前走脱敏并做 secret 模式扫描（命中即条目无效）。
- `owner` 必填（≤100 字符）；`ticket` 必填（仅 `https://...` URL 或 `owner/repo#123` 形式；**禁止 `none:` 之类的占位**；无工单时需中心策略 `requireTicket=false` 且仍填写决策文档链接，默认 `requireTicket=true`）；`approvedBy` 必填；`approvedAt` 必填 `YYYY-MM-DD`。
- `reviewBy` 与 `expiresAt` 必填 `YYYY-MM-DD`（UTC 日界），`reviewBy <= expiresAt`；条目有效期 `approvedAt < expiresAt` 且不得超过策略 `maxWaiverDays`（默认 180 天，可配）。
- 禁止字段：任何 token / secret / password / 私钥 / HTML / 脚本片段；未知字段使**该条目**无效并 warning（不连带同文件其它条目，见 §3.3）。

### 3.3 中心策略默认与覆盖

默认策略（未提供策略文件时生效，阶段 0 / 1 即强约束）：

| 字段 | 默认 | 语义 |
|:--|:--|:--|
| `allowCriticalWaivers` | `false` | Critical 一律拒绝豁免（条目无效，不生效） |
| `allowHighWaivers` | `true` | High 可豁免但受其它约束 |
| `requireRuntimeControls` | `true` | `scope=runtime` 必须 `compensatingControls` 非空 |
| `requireTicket` | `true` | 必须有效 ticket / 决策链接（禁止占位符） |
| `maxWaiverDays` | `180` | `expiresAt - approvedAt` 超过即条目无效 |
| `reviewDueDays` | `30` | `reviewBy` 距今 ≤ N 天标记 `review-due` warning |
| `emergencyWaiversEnabled` | `false` | 启用独立紧急台账（显式仓库列表、≤7 天；启用时默认要求双审批，待用户确认） |

- 策略只能**收窄**或**显式授权**（例如把 `maxWaiverDays` 降到 90；开启紧急台账需管理员配置）；`allowCriticalWaivers` 在 schema 中只读固定 `false`，策略文件出现 `true` 视为策略非法（fail-closed，不能放宽 Critical）；若需应急须人工 dismiss GitHub 告警并独立审批，不走本机制。
- 策略层不提供按仓库的逐条豁免；需要紧急处置时走独立紧急台账（默认关闭，启用后才生效）。

### 3.4 匹配、冲突与优先级

1. **文件级解析**：读取仓库 `.github/dependfix-waivers.json`。文件缺失 = 无豁免；JSON 语法错误 / 根结构非法 / `schemaVersion` 不支持 → **整文件失效**（fail-closed：不豁免任何告警，记 `invalidWaiverFiles` + warning，不阻断抓取）。
2. **条目级校验**：根结构合法后逐条 schema + 策略校验；**单条无效只废该条**（记 `invalidWaiverEntries` + warning 及位置），其余合法条目继续生效；未知字段、缺必填、超策略、Critical 均落此级。
3. **匹配**：对经过阈值过滤的告警，按 §3.2 规则 AND 匹配；多条同时命中：按「已填约束维度更多者优先」确定主归因，其余记 `duplicateWaiverMatches` warning；主归因不改变匹配集合与豁免结论（该告警只要命中任一有效条目即豁免，冲突仅用于审计）。
4. **过期**：`expiresAt` 当日 UTC 已过 → 不生效，记 `expiredWaiverEntries` 计数（条目数）并在告警上记 `reExposedAlerts`（该告警此前可由该条目豁免、现重新计入有效未修复）；`reviewBy` 临近记 `review-due`（条数，不改变生效状态）。
5. **未命中**：条目本次未匹配任何抓取告警 → 记 `unusedWaiverEntries` info（可选 warning），提示清理，不产生豁免效果。
6. **与修复关系**：`enforce` 下已豁免告警不进入 `prioritizeAlerts` / `limitAlerts` / 修复规划 / PR；不占配额、不写 override、不触发尝试计数 / 复跑；计入 `alertsSkippedByReason.waived`。`report` 模式下仅标注与计数，不剔除（用于灰度观测）。
7. **重新暴露**：豁免过期、条目被删除、告警版本超出 `installedVersion`、或 advisory 标识不再匹配 → 下一轮告警回到有效未修复并进入正常修复 / 通知；不会因历史豁免记录被静默。

### 3.5 与 GitHub 告警状态、现有计数及报告口径

- **红线**：豁免仅是 dependfix 本地的归类 / 修复规划 / 报告通知口径；**绝不**调用 GitHub Dependabot alerts API 的 dismiss / PATCH，不改仓库 `audit.ignore` / `.github/release-security-exemptions.json`，不降低 `severityThreshold` 默认值；GitHub 侧 open 告警继续独立存在。
- **计数口径（单位固定）**：

| 名称 | 单位 | 定义 |
|:--|:--|:--|
| `openAlertsRaw` | 告警数 | 上游返回的 open 告警总数（阈值过滤前，含阈值外；新字段，报告 / 摘要可选输出） |
| `inScopeAlerts` | 告警数 | `filterAlerts(severityThreshold)` 后的告警数 |
| `alertsWaived` | 告警数 | `inScopeAlerts` 中命中有效豁免的告警数（`alertsWaivedBySeverity` 同单位分拆） |
| `effectiveUnfixed` | 告警数 | 未豁免且在范围内未修复的告警数；与 `alertsUnfixed` 同值（`enforce` 下 `alertsUnfixed` 不包含 waived） |
| `alertsFound` | 告警数 | 沿用现有定义（阈值 / 优先级 / 限流后集合）：`限流后未豁免告警数 + 已豁免告警数`，**包含 waived**（见兼容对照） |
| `expiredWaiverEntries` | 条目数 | 已过 `expiresAt` 的条目数（不是告警数） |
| `reExposedAlerts` | 告警数 | 本轮因过期 / 失效豁免重新进入有效未修复的告警数 |
| `invalidWaiverEntries` | 条目数 | 条目级 schema / 策略无效的条目数 |
| `invalidWaiverFiles` | 文件数 | 仓库豁免文件整体解析 / 根结构失败数（0 或 1 每仓） |
| `duplicateWaiverMatches` | 告警数 | 同告警命中 >1 条有效豁免的告警数 |
| `unusedWaiverEntries` | 条目数 | 有效但本轮未命中任何告警的条目数 |
| `reviewDueEntries` | 条目数 | `reviewBy` 进入提醒窗口的条目数 |

- **现有字段兼容对照（重要）**：

| 字段 | `waiverMode=off` / `report` | `waiverMode=enforce`（目标） |
|:--|:--|:--|
| `RunSummary.alertsFound` | 与现状一致（`allAlerts.length`，阈值 + 限流后） | `= 限流后的未豁免告警数 + 已豁免告警数`（即阈值后 in-scope 剔除 actionable 截断；**包含 waived**），与现状定义（阈值 / 限流后集合）最接近；`openAlertsRaw` 另记阈值前总数 |
| `RunSummary.alertsUnfixed` | 与现状一致 | `= 未豁免 actionable 数 − fixed − converged`（`alertsUnfixed` 语义继续为「需要处理的未修复」；不含 waived） |
| `RunSummary.alertsSkipped` / `alertsSkippedByReason` | 不变 | 新增 `waived` 原因（`SKIP_REASONS` 登记）；`sum(skippedByReason) === alertsSkipped` 保持；waived 计入 skipped 但不计入 unfixed |
| `alertsTruncated` | 不变 | 仅对未豁免 actionable 限流（waived 不占 `maxAlertsPerRepository` 配额，也不计入 truncated） |
| `alertsConverged` / 通知 `exempted` | 不变（本地已满足语义） | 不变；**不复用**给 waiver；周报 / 通知新增独立 `waived` 计数与过期 / 无效 warning |
| `alertsWaived` / `alertsWaivedBySeverity` | 新增（`report` 可显示 would-waive） | 新增；单位告警数 |

  > 实现要求（确定性约束）：`result-assembly` 必须同步写入 `alertsUnfixed = unwaived limited − fixed − converged` 与 `alertsFound = unwaived limited + waived`，并补不变式单测（含 `alertsSkippedByReason.waived`）；旧 summary 无新字段时展示层回退旧公式。

- **通知 / 报告**：批次 `security_critical` / `security_high` 以有效未修复告警为输入；若有效未修复为 0 但存在 `alertsWaived > 0`，默认不发送高危未修复告警（可按配置发送含「已豁免 N / 临近到期 M」摘要，避免噪音）；周报展示 `有效未修复 / 已豁免 / 已过期重新暴露 / 无效配置`，并保留 `converged` 独立行。报告明细每项展示 `waiverId`、category、owner、ticket、expiresAt、匹配依据；无豁免时输出与现状一致。
- **失败 / 到期 / 无效的可观测**：每次运行将 `waiverMode`、`openAlertsRaw`、`alertsWaived`、`effectiveUnfixed`、`expiredWaiverEntries`、`reExposedAlerts`、`invalidWaiverFiles`、`invalidWaiverEntries`、`duplicateWaiverMatches`、`unusedWaiverEntries` 写入 `summaryJson` 与平台 `AuditEvent`（操作者、仓库、文件路径、匹配 / 无效摘要）；CLI / Action 输出 warning，不修改 GitHub 状态。
- **敏感信息**：schema 禁止密钥字段；`reason` / `compensatingControls` / `ticket` 进入日志前走现有 `output-sanitizer` 与 secret 模式检测（命中即该条无效并 warning），日志不打印 token 值。

### 3.6 平台 API / UI（是否需要）

- **阶段 0 / 1 不需要**新增 API / UI；只读配置 + 报告字段（`summaryJson` 增量）即可，旧数据向后兼容。
- 阶段 2 视需要增加：告警列表 / 运行详情的「已豁免 / 过期」筛选与标记、run 摘要卡展示；仓库级 `waiverMode` 可放 Repository JSON 列（admin / org_admin 权限 + `AuditEvent`），**不对普通用户提供任意豁免写接口**。
- 公开 API v1 增字段按契约冻结流程（`scripts/check-api-v1-contract.mjs`、`docs/guide/api-v1.md`）只增不改；任何改变既有分页 / 字段语义的改动需单独评审。

## 4. 实施阶段与测试计划

### 4.1 阶段路线

| 阶段 | 范围 | 交付与门禁 |
|:--|:--|:--|
| 阶段 0：只读解析 + 报告展示 | 新增 waiver schema / policy 解析与匹配纯函数；`waiverMode=report` 读取 `.github/dependfix-waivers.json`，报告 / `summaryJson` 输出 `openAlertsRaw` / `inScoped` / `alertsWaived` / `effectiveUnfixed` / `expired` / `invalid` / `reviewDue` 等；不改变修复 / 通知 / 平台持久化行为 | 新增单元（schema、匹配、过期、无效、fail-closed、静态分析不匹配、兼容快照）；默认 `off`；docs 更新；无需 DB / API 变更 |
| 阶段 1：仓库标准豁免生效（报告 + 通知口径） | `waiverMode=enforce` 分流修复 / PR / 配额；`ScanResult` 增豁免列并迁移；通知 / 周报按有效未修复与独立 waived 展示；可选只读适配旧 JSON（caomei-auth / momei 形态）标记 deprecated；rss-impact-server Markdown 不自动解析 | 适配夹具 + 链路集成测试（report-only / fix / PR 不发 / 配额）；通知 / 周报模板与快照；`check:api-v1-contract`（若改 API）；灰度单仓 / 单组织开启 |
| 阶段 2：中心策略与严格失效 | 独立策略文件 / 部署配置强制上限；独立紧急台账（可选）；过期自动复现强约束；平台 UI/API 只读展示与仓库级开关；审计事件落地；旧格式适配退场计划 | 策略负例（Critical、超期、缺 ticket / controls）、权限 / 审计测试、过期边界、旧 `waiverMode=off` 快照回归；发布门禁与文档同步 |
| 阶段 3：策略审计与指标 | 周期性豁免盘点（到期 / 过期 / unused / 无效 / 回归暴露）、周报指标、运营巡检；不自动 dismiss / 不改 GitHub 告警 | 指标单测 + 模板快照 + 周报 / 巡检记录 |

**向后兼容**：默认 `waiverMode=off` 最终输出与现状一致；新增 summary 字段 additive，旧值缺省按 0 / 旧公式回退；旧平台行无豁免列视为未豁免；旧豁免格式仅阶段 1 只读适配，不改仓库原有文件。

### 4.2 测试计划（最低矩阵）

- **schema / 解析**：合法文件；JSON 损坏 / 根结构 / `schemaVersion` 非法（整文件失效）；单条缺 id / ecosystem / package / advisory / scope / reason / owner / ticket / approvedBy / approvedAt / expiresAt / reviewBy；未知字段；通配 `*` / 正则 / 范围 / `..` 路径；重复 id；`reviewBy > expiresAt`；`expiresAt <= approvedAt`；超 `maxWaiverDays`；Critical 条目；缺 runtime controls；`ticket` 占位 / 非法；reason / controls 含 secret 模式；空 waivers 合法；静态分析源永不被匹配。
- **匹配**：仓库不匹配；ecosystem / package / GHSA / CVE 交集与同类型冲突；scope 缺失 / 未知源不匹配；精确 `installedVersion` 匹配 / 范围值 fail-closed / 缺失 fail-closed；`manifestPath`；pnpm-audit `dependencyPath` 数组任一命中、Dependabot 无链不匹配；多条命中选最具体 + duplicate 计数。
- **过期 / 复核**：UTC 日界当天生效 / 次日过期；过期条目失效 + `expiredWaiverEntries` 与 `reExposedAlerts` 分别计数；`reviewBy` 30 日提醒；时间注入（不依赖真实时钟）。
- **链路集成**：report-only 计数（raw / inScope / waived / effective / truncated / skippedByReason 不变式）；fix 模式 waived 不进入分区 / 尝试次数 / PR / override 且不占配额；`alertsFound` 含 waived、`alertsUnfixed` 不含 waived、`alertsSkippedByReason.waived` 与 `sum === alertsSkipped`；批次 / 周报按 effective 统计且 `exempted` 仍仅 converged。
- **平台 / 迁移**：`ScanResult` 新列旧行兼容；查询排除 waived；`supersededAt` 刷新交互；平台 API 合同（若有）；多仓夹具（caomei-auth / momei / rss-impact-server 形态）与跨仓同名不串用；`waiverMode=off` 输出快照逐字节不变。
- **防误放行回归**：同包不同 GHSA / 同 GHSA 不同 scope / 同包 dev vs runtime / 过期后版本差异不得命中；mock 断言不调用 GitHub dismiss / PATCH；不读写 `audit.ignore` / `.github/release-security-exemptions.json`；策略非法 fail-closed 零豁免。
- **文档 / 门禁**：`lint:md:check`、`check:docs`、`docs:check:mirror`、`check:doc-size`、`check:doc-governance`、`check:orphan-ids`、`docs:build`、`docs:check:anchors`、`docs:check:fallback`、`git diff --check`；代码阶段补齐 lint / typecheck / 定向与全量 test / build / Review Gate。

## 5. 风险与待用户裁定

| 待裁定项 | 选项 / 建议 |
|:--|:--|
| 豁免事实源位置 | 推荐 `.github/dependfix-waivers.json`（仓库级）为唯一事实源；中心仅独立策略上限 + 可选独立紧急台账；是否允许平台 DB 直接写豁免需用户决定 |
| 是否允许豁免 High / Critical | 建议 **Critical 一律禁止豁免**（硬约束）；High 允许但须 `scope + reason + owner + ticket + 到期 <=180 天`，runtime 必须补偿控制；如需更严（90 天）由策略设定 |
| 最长豁免期与策略默认 | 建议默认 180 天（`reviewDue` 30 天）；是否按组织 / 仓下调；`approvedAt < expiresAt <= approvedAt + maxWaiverDays` |
| 中心紧急豁免启用与审批 | 建议 `emergencyWaiversEnabled=false` 默认不启用；启用时建议强制 `approvedBy` + `secondApprover` 双人审批（该要求与启用与否待用户确认） |
| 谁能修改与如何审计 | 仓库文件走 PR / CODEOWNERS；中心策略仅 admin / org_admin 并写 `AuditEvent`；紧急台账（若启用）操作者 + 双审批 + 独立审计事件 |
| 是否读取各仓现有不同格式 | 建议阶段 1 仅只读适配既有 JSON（caomei-auth / momei），标注 deprecated；rss-impact-server Markdown 豁免表不自动解析；是否接受适配旧格式请用户确认 |
| 是否阻止对被豁免告警的修复尝试 | 建议 `enforce` 下默认跳过（不写 override / PR）；`report` 模式仅观测；是否允许「继续修复但报告豁免」需用户确认 |
| 报告 / 通知默认口径 | 建议有效未修复驱动高危通知，`waived` / 过期 / 无效单列；是否在有效未修复为 0 时仍发摘要需确认 |
| 平台 API / UI 范围 | 阶段 0/1 仅报告字段；阶段 2 再评估 UI 筛选与仓库级 `waiverMode` 开关；v1 API 增量须契约评审 |

## 6. 证据与边界

- 现状代码依据：`packages/engine/src/config/index.ts:817`、`validation.ts:32`；`packages/engine/src/app/repo-alerts.ts:47`、`repo-report.ts:17`、`repo-fix.ts:272`、`result-assembly.ts:90-95`；`packages/core/src/filters/alert-filter.ts:72`、`:127`；`packages/core/src/alerts/index.ts:15`；`packages/engine/src/github/dependabot-fetcher.ts:116`；`packages/engine/src/alerts/pnpm-audit-fetcher.ts:442`；`apps/platform/server/services/notification/high-risk.ts:90`、`:193`、`:203`；`batch-notification.service.ts:32`；`apps/platform/server/entities/repository.ts:142`、`:157`、`:212`、`:224`；`apps/platform/server/services/scan-orchestrator.service.ts:421-444`。
- 真实仓库豁免形态：2026-12-25 批次只读核查（`gh api repos/CaoMeiYouRen/<repo>/dependabot/alerts?state=open&per_page=100 --paginate`；caomei-auth 24 条 open High 均对应 `.github/security-alert-exemptions.json` 的 alertNumber；momei allowlist domutils 2 条与 open High #319/#320 对应；rss-impact-server `docs/security-waivers.md` 对应 #370/#371）；未改动这些仓。
- 未覆盖 / 本轮边界：未实现读取逻辑、未改任何运行时 / 平台行为 / 依赖 / 配置、未改 GitHub 告警 / issue / PR；`AGENTS.md` 未授权不改，后续实现如涉及项目级策略或审计口径再按流程申请；待用户裁定后再进入阶段实现与 Review Gate。
