# dependfix 告警豁免文件规范 v0.1（2026-12-25）

> **状态**：**v0.1 规范草案（已初步敲定）**；阶段 0 只读解析 + `waiverMode=report` 报告已于 2026-12-29 实现（见 [S1 实现记录](./2026-12-29-s1-waiver-report.md)）。`enforce` / 旧格式自动迁移 / 中心策略未实现；S2 只读 gate / legacy-release 已于 2026-12-29 按用户裁定实现（仅本地提交，见 [S2 记录](./2026-12-29-s2-readonly-gate.md)）；未修改任何目标仓库、未豁免 / 关闭任何 GitHub 告警。
>
> **实现状态说明（2026-12-29）**：§1 / §4 / §8.1 / §9 中「未实现 / 待实施阶段 0 / 当前无此字段 / 负例测试待实现」等为 2026-12-25 草案阶段的历史表述；阶段 0 已按 S1 实现（仅 `off` / `report`，`enforce` / 中心策略仍待后续阶段）。
>
> **v0.2 边界调整（2026-12-29 用户授权修订）**：Code Scanning 静态分析来源的豁免格式 / 策略 / 边界已移交 [告警豁免文件规范 v0.2](./2026-12-29-dependfix-waivers-spec-v0.2.md) 承载（`schemaVersion: 2`、`source=code-scanning`、`ruleId+location` 精确匹配、180 天审批与到期）；本文 §3.1 / §4「Code Scanning 永不匹配」与 §8「code-scanning 不迁入」为 v0.1 历史边界，**不再由 v0.1 承载 Code Scanning 条目**。v0.2 运行时 / 双跑 / 迁移候选 dry-run 已于 2026-12-29 后续批次在本地实现，2026-12-30 追加固定内置 test-only observe（范围外观察，非豁免，critical 永不 observe）；见 [v0.2 实现记录](./2026-12-29-v02-runtime-release-repo-v1-migration.md)。迁移前旧 Code Scanning 条目仍只保留在各仓旧台账并由旧门禁继续处理；S2 `legacy-release` 仅对固定白名单 `dependfix-release` 与 `momei-dual` 提供只读回放，caomei-auth 旧台账与 rss-impact-server 人工 Markdown 不在白名单（由各自原旧门禁 / 人工处理）；不静默迁移、不切换发布台账。S1/S2 实现见 [S1 记录](./2026-12-29-s1-waiver-report.md) / [S2 记录](./2026-12-29-s2-readonly-gate.md)。
>
> **范围**：dependfix 接入仓库的告警豁免文件格式、读取安全、匹配与失效语义、报告口径、迁移路线；不改变仓库原有安全门禁、不改 `.github/dependfix.yml` 现有语义。
>
> **依据**：[告警忽略 / 豁免配置可行性与方案评估](./2026-12-25-alert-waiver-config-evaluation.md)（2026-12-25，推荐方案 D）与 2026-12-25 对实际仓库台账的只读调研（见 §8）。非运行时参考：[草案 JSON Schema](./dependfix-waivers.schema.v0.1.json)、[示例文件](./dependfix-waivers.v0.1.example.json)。

## 1. 定位与红线

- **唯一事实源 / 路径**：仓库根目录固定 **`.github/dependfix-waivers.json`**（UTF-8 JSON，无 BOM）。每个仓库至多一个；不支持其他路径、URL、远端引用或分支切换。
- **不内嵌进 `.github/dependfix.yml`**：后者只保留运行配置（现有 `overrideProtect` 语义不变）；不得在其中指定豁免文件路径 / URL、内嵌 `waivers` / `waiverPolicy` 或设置 `waiverMode`。`.github/dependfix.yml` 若出现 `waivers` / `waiverFile` / `waiverPath` / `waiverPolicy` / `waiverMode` 等禁用键：**整键忽略并 warning，不产生任何豁免或模式效果**（实现须加负例测试）。
- **模式控制与优先级**：`waiverMode ∈ {off, report, enforce}`，默认 `off`。优先级固定为：**平台 / 中心显式配置（部署策略或平台仓库级设置）> CLI 参数 > 环境变量 > 默认 `off`**。任何层级都不可放宽 Critical 禁止、180 天上限与 runtime 补偿控制；`enforce` 仅在管理员显式授权下开启并写 `AuditEvent`（仓库自身不能开启 `enforce`）。
- **仅 High 可登记**：**Critical 永不豁免**（硬约束，不可配置开启）；Medium / Low 不进入本台账；匹配时非 `high`（含 `critical` / `medium` / `low` / `unknown`）告警一律不命中。
- **只影响 dependfix 口径**：豁免只用于 dependfix 归类、修复规划（默认跳过）、报告与通知计数；**不调用 GitHub API dismiss / 修改告警状态**；不复用、不写入 `pnpm-workspace.yaml` `audit.ignore`、`.github/release-security-exemptions.json` 或仓库原有发布门禁台账。
- **与发布门禁台账边界**：本文件不是发布前安全告警豁免（[安全规范 §5.9](../../standards/security.md)）；不改变现有发布门禁口径与台账，禁止跨台账互相替代。后续实现前如需同步 `docs/standards/security.md` 或技能覆盖层（`security-guardian`）表述，须另获用户授权。
- **不改其他仓库 / 不写运行代码**：本版仅规范；各仓旧台账在本轮保持原样，迁移见 §8（逐仓 PR，另行授权）。

## 2. 文件形式与安全读取

| 项 | 规则 |
|:--|:--|
| 路径 | `<workDir>/.github/dependfix-waivers.json`（仅相对工作区根的精确固定路径） |
| 目录 / 软链防护 | 不信任中间目录：逐段核验（`openat` + `O_NOFOLLOW` 或对每段 `lstat` 且拒绝软链，并校验解析后路径仍在 `workDir` 内）；任一段为符号链接 / 非目录 → 文件级 fail-closed |
| 文件类型 / size | 打开后对 fd 做 `fstat` 校验普通文件（拒目录 / 设备 / FIFO / 软链）；**≤ 256 KiB**；**限量读取**（最多读 256 KiB + 1 字节判超限，避免先整读造成内存 / DoS / TOCTOU 窗口） |
| 编码 | 严格 UTF-8（fatal 解码，非法字节整文件无效）；**拒绝 UTF-8 BOM** |
| JSON 解析 | 严格 JSON（无注释、无尾随逗号）；**必须检测重复键**（用能报告重复键的解析器或预扫描，`JSON.parse` 的后者覆盖不可接受）；解析失败整文件无效 |
| 错误摘要 | 日志仅含文件名、错误类型 / 位置与最多 200 字符摘要；不回显整段文件内容 / 源码 / token |
| 原型链风险键 | 在 schema 解析前递归检查 `__proto__` / `constructor` / `prototype`：**条目对象内命中 → 该条目无效**；**根对象或 `waivers` 顶层键命中 → 整文件无效**；任何索引必须使用 `Map` / `Object.create(null)` / `Object.hasOwn`，不得用普通对象下标访问未净化键 |
| 缺失 / 降级 | 文件不存在 = 无豁免（`debug` 日志）；文件级读取 / 解析 / 结构 / 超限 / 非普通文件失败 → **整文件 fail-closed**（零豁免 + warning，不中断抓取 / 修复其它逻辑） |
| 状态记录 | 每轮记录文件路径、读取状态、有效 / 无效计数、到期 / 待复审 / 未使用计数；只要能读取到普通文件 ≤256 KiB（即使 JSON 无效）即计算 SHA-256 摘要（`waiverFileDigest`），读取失败 / 非普通文件 / 超限时记为缺失 |

顶层结构：`{ "schemaVersion": 1, "waivers": [ ... ] }`。`schemaVersion` 必须精确为 `1`；`waivers` 必须为数组（可为空数组，最多 **200 条**；超过 200 条整文件无效并计入 `invalidWaiverFiles`）。顶层未知键（非风险键）记 warning 并忽略（不产生豁免效果）；顶层 `__proto__` / `constructor` / `prototype` 为文件级失败。

## 3. 字段、枚举与校验

字段见 [草案 JSON Schema](./dependfix-waivers.schema.v0.1.json) 与示例 [dependfix-waivers.v0.1.example.json](./dependfix-waivers.v0.1.example.json)（示例为格式演示，字段值参照 momei 场景，非真实告警快照）。**schema 只做结构 / 语法校验**；真实日历日期、相对顺序、180 天上限、仅 High / Critical 禁止、secret / 文本 / 占位校验等由运行时策略校验执行（下表标注）。

| 字段 | 必填 | 结构 / 约束（schema 或策略） | 说明 |
|:--|:--|:--|:--|
| `id` | 是 | `^[a-z0-9][a-z0-9._-]{0,99}$`；禁止值 `__proto__` / `constructor` / `prototype`（schema + 策略）；仓内唯一（策略） | 重复 `id` 涉及的所有条目均无效并 warning（fail-closed，单测固化） |
| `ecosystem` | 是 | `^[a-z0-9][a-z0-9-]{0,31}$`；禁止风险值；小写 | 与告警 `packageEcosystem` 精确相等 |
| `package` | 是 | 1–214 字符；`^[A-Za-z0-9@][A-Za-z0-9@/_.+-]{0,213}$`；禁止风险值 | 精确包名，禁止 `*`、`?`、正则、范围、空白、`@scope/*` 通配 |
| `advisory` | 是 | 对象，至少含 `ghsa` 或 `cve`；`ghsa` 仅大写 `GHSA-xxxx-xxxx-xxxx`，`cve` 仅大写 `CVE-YYYY-NNNN+`（schema 只收大写） | 告警侧标识在比对前统一 `toUpperCase()`；迁移文件时先规范化；禁止通配 / 前缀 |
| `scope` | 是 | `runtime` \| `development`（schema） | 告警源必须提供精确 scope；**不可省略**；缺失 / 未知不匹配 |
| `manifestPath` | 否 | ≤255 字符；仓库相对 POSIX 路径，禁止绝对路径、`..`、`//`、glob | 与告警 `manifestPath` 精确相等 |
| `installedVersion` | 否 | 1–64 字符；精确版本字符串 `^[A-Za-z0-9v][A-Za-z0-9.+_-]{0,63}$` | 不做 semver 解析 / 范围判断；与数据源返回的精确版本字符串逐字比较（兼容 npm / pip / go 形态）；源返回范围 / 缺失 → 不匹配（fail-closed） |
| `dependencyPath` | 否 | 精确链数组 1–20 项、每项 ≤512 字符、`>` 分隔非空段（允许单段） | **v0.1 保留字段但无支持源**（同时具备 scope 与依赖链的源不存在）：**带该字段的条目在 v0.1 一律不命中（fail-closed）**，阶段 0 不实现链匹配；待未来源能力补齐再启用 |
| `category` | 是 | `false-positive` \| `no-fix` \| `mitigated` \| `hard-fix` \| `accepted-risk` | 见 §3.1 枚举语义与旧值映射 |
| `reason` | 是 | 10–500 字符；单行纯文本（无 C0/C1 控制字符、无 `<` / `>`、非纯空白） | 禁止 token / 密钥 / 私钥 / HTML / 脚本 / Markdown 原始标签；secret 模式扫描命中整条无效（策略） |
| `compensatingControls` | `runtime` 必填 | 1–8 项、每项 1–300 字符；同 `reason` 纯文本规则 | `runtime` 所有 category 均必填（schema if/then + 策略）；`development` 可省略；空串 / 纯空白无效 |
| `owner` | 是 | 1–100 字符；纯文本非空白、无控制字符 / `<>` | 责任人或团队 |
| `ticket` | 是 | ≤500 字符；`https://<域名>/<路径>`（无 userinfo / 引号 / 括号 / 尖括号 / `?` 查询参数 / 控制字符；域名含点，路径仅 `A-Za-z0-9._/-`）或仓库相对文档路径 `docs/...md` / `.github/...md`（可带 `#anchor`）；schema 拒绝 `..` 穿越 | 策略禁止占位符（大小写不敏感、按词边界匹配 `none` / `TBD` / `-` 等，避免误伤含 `none` 子串的合法路径）与 token / 敏感查询参数；输出渲染前仅对通过校验的 ticket 生成链接 |
| `approvedBy` | 是 | 1–100 字符；同 `reason` 纯文本规则 | 审批人；必须真实留痕 |
| `approvedAt` | 是 | `YYYY-MM-DD`（schema 仅格式；策略校验真实 UTC 日历日期） | 审批日期 |
| `reviewBy` | 是 | `YYYY-MM-DD`（同上） | 复审日期；`approvedAt <= reviewBy <= expiresAt` |
| `expiresAt` | 是 | `YYYY-MM-DD`（同上） | 到期日；`approvedAt < expiresAt` 且 `expiresAt <= approvedAt + 180 天` |

- **日期规则（策略校验）**：全部按 UTC 日界，必须为真实日历日期（拒绝 `2026-02-31`）；`approvedAt < expiresAt`、`approvedAt <= reviewBy <= expiresAt`、`expiresAt - approvedAt <= 180 天`；任一不满足 → 该条目无效（覆盖所有顺序关系，包括 `approvedAt > reviewBy`）。`expiresAt` 当日 23:59:59 UTC 前有效，次日 00:00:00 UTC 起失效。
- **输出安全**：规范字段（`reason` / `compensatingControls` / `owner` / `approvedBy` / `package` / `ticket` 等）在 Markdown 报告、平台 UI、通知模板与日志中必须经统一转义 / 结构化渲染（HTML 转义 + 仅对校验通过的 `https://` ticket 或仓库相对文档链接生成链接；日志去除控制字符 / ANSI）；secret 模式扫描仅作附加防线，不替代上述校验，命中即条目无效并 warning。
- **禁止别名**：新文件不接受旧字段别名（`alertNumber` / `packageName` / `advisoryId` / `expires` / `review` / `tracking` / `note` 等）；旧格式只在迁移阶段转换，不进入新文件运行时匹配。
- **额外禁止字段**：任何 token / secret / password / 私钥 / 凭据；任何未知键使该**条目**无效（防拼写错误静默放行）；顶层未知非风险键 warning 忽略。
- **重复 `id`**：涉及的所有条目无效并 warning（不取前者 / 后者）。
- **额外长度**：`reason` 10–500、`compensatingControls` 项 1–300、`ticket` ≤500、`owner`/`approvedBy` ≤100、`package` ≤214、`ecosystem` ≤32、`manifestPath` ≤255、`installedVersion` ≤64、`dependencyPath` 项 ≤512。

### 3.1 `category` 最终枚举与旧值映射

| 新枚举 | 语义 | 旧值 / 草案映射 |
|:--|:--|:--|
| `false-positive` | 告警不适用于本仓实际使用面（组件未使用 / 漏洞代码不可达） | `false-positive` → 同名；code-scanning 的 `false-positive` **不迁移**（静态分析源不走本文件） |
| `no-fix` | 上游无可用修复版本 / 无兼容升级路径（事实原因；残余风险由 owner 确认） | `no-fix`、评估草案 `upstream-no-fix` → `no-fix` |
| `mitigated` | 含有效补偿控制（隔离 / 输入限制 / 并发超时 / 路径不可达但仍保留漏洞组件） | 评估草案 `mitigated`；rss-impact-server「有条件豁免（带缓解 / 当前路径不可达）」按证据归入 `mitigated` 或 `false-positive`（owner 确认） |
| `hard-fix` | 不以升级版本关闭告警的已实施修复（pnpm patch 回移、定向 override、代码改写等，Dependabot 仍按 semver 报 open） | `hard-fix` → 同名；`reason` / `ticket` 须写验证证据 |
| `accepted-risk` | 存在修复路径但本阶段不升级 / 风险由 owner 接受（非上游无解）；须审批与到期日 | 评估草案 `accepted-risk` |

## 4. 数据源能力与匹配语义

**v0.1 源能力矩阵**（实现阶段 0 必须补齐标注项，否则 `scope` 必填会使对应源零命中）：

| 源 | `scope` | 精确 `installedVersion` | `dependencyPath` | v0.1 是否参与豁免匹配 |
|:--|:--|:--|:--|:--|
| `github-dependabot` | 待实施阶段 0 在 fetcher 映射 `dependency.scope`（当前 `NormalizedSecurityAlert` 无此字段） | 待映射 `dependency.version_requirement`，且仅当值为精确版本时写入 | 不支持（无依赖链） | **是**（仅补字段后） |
| `pnpm-audit` | 无 | 无 | 有（`string[]`） | **否**（无 scope，按必填 `scope` 规则不匹配） |
| `code-scanning` / `code-quality` | 不适用 | 不适用 | 不适用 | **永不匹配** |

- **阶段 0 实现范围必须包含**：`dependabot-fetcher` 增 `scope`（来自 `dependency.scope`）与条件性精确 `installedVersion`（`dependency.version_requirement`）；`NormalizedSecurityAlert` 增可选字段；对应单测。**不补齐则 report 模式无法对 Dependabot 告警做有效对账**。
- **候选预处理**：仅 `severity === 'high'` 的告警可匹配；Critical 永不匹配（即使字段命中也不生效并记 warning）；Medium / Low / unknown 不匹配；静态分析源永不匹配。
- **AND 语义**：文件所在仓库必须命中；`ecosystem`、`package`、`scope` 必须精确匹配；`advisory` 按下方规则；可选字段 `manifestPath` / `installedVersion` / `dependencyPath` 若填写必须匹配（`dependencyPath` 在 v0.1 恒不匹配）。任何已填字段缺失 / 未知数据源能力 → 不匹配（fail-closed）。
- **advisory 谓词**：告警 `ghsaId` / `cveIds[]` 与 waiver 标识先 `toUpperCase()` 规范化；已填标识至少一个命中对应类型；双方都拥有的类型必须相等（waiver 填写的 `cve` 必须属于告警 `cveIds[]`；告警 `cveIds` 为空数组与缺失同按「缺失」处理，不构成冲突）；告警缺少某类型标识时该类型不参与冲突判定，但 waiver 仅填该缺失类型则不命中。
- **重复 / 冲突**：同告警命中多条有效条目 → 全部保留审计，主归因取「显式填写的约束维度更多」者（并列取 `id` 字典序最小），记 `duplicateWaiverMatches`（告警数）warning；不改变豁免结论。
- **静默失效 / 到期**：`expiresAt` 已过 → 条目失效，记 `expiredWaiverEntries`（条目数）；本轮仍被该过期条目匹配到的告警不豁免、计入有效未修复并记 `reExposedAlerts`（告警数）。`reviewDueEntries`（条目数）= 有效且未过期条目中 `reviewBy <= 今日 + 30 天` 的条目（含 `reviewBy` 已过但未到期的 overdue 条目；warning，不改变生效）。
- **未使用条目**：有效且未过期条目本轮未命中任何告警 → `unusedWaiverEntries`（条目数，warning / info），提示清理。
- **与修复 / 配额关系**：`enforce` 下有效豁免告警在 `prioritizeAlerts` / `limitAlerts` 之前分流，**不占 `maxAlertsPerRepository` 配额**，不进入修复规划 / override / PR / 尝试计数；`RunSummary` 写入 `SKIP_REASONS.waived`（实施须同步 `SKIP_REASONS` 枚举、平台排序 / 文案 / i18n）并保持 `sum(alertsSkippedByReason) === alertsSkipped`。`report` 模式仅标注与计数、不剔除；`off` 模式完全不读文件。

## 5. 报告与通知口径

| 名称 | 单位 | 定义 / 口径 |
|:--|:--|:--|
| `openAlertsRaw` | 告警数 | 上游拉取的 open 告警总数（阈值过滤前，含阈值外） |
| `inScopeAlerts` | 告警数 | `filterAlerts(severityThreshold)` 之后、豁免前的告警数 |
| `alertsWaived` | 告警数 | `inScopeAlerts` 中命中有效未过期豁免的 High 告警数（`alertsWaivedBySeverity` 同单位；`report` 模式为 would-waive 预览，不剔除） |
| `effectiveUnfixed` | 告警数 | `enforce` 下有效未修复（未豁免、未修复、未 converged）；与 `alertsUnfixed` 同值；`report` 模式不输出该替代值（沿用原 `alertsUnfixed`） |
| `alertsFound` | 告警数 | `enforce` 下 = 限流后未豁免告警数 + 已豁免告警数（阈值后；不含 actionable 截断，**包含 waived**） |
| `alertsUnfixed` | 告警数 | `enforce` 下 = 限流后未豁免告警数 − **告警级已修复数**（`fixedAlertCount`，`isAlertFixedByActions`，非 action 级 `alertsFixed`）− `alertsConverged`（不含 waived） |
| `alertsTruncated` / `alertsTruncatedBySeverity` | 告警数 | 仅对未豁免 actionable 限流（waived 不占配额、不计截断） |
| `expiredWaiverEntries` | 条目数 | schema / 策略有效但 `expiresAt` 已过的条目数（不与 invalid 双计） |
| `reExposedAlerts` | 告警数 | 本轮因过期条目仍匹配当前告警而重新计入有效未修复的告警数（不依赖历史快照；文件删除 / 整文件失效不产生 reExposed，因无可匹配条目；如需「前次已豁免后消失」审计由平台历史对比另计） |
| `invalidWaiverFiles` | 文件数 | 文件级失败数（每仓 0/1）：路径 / 中间目录软链、非普通文件、普通读取 / IO 失败、超 256 KiB、非法 UTF-8 / BOM、JSON 解析 / 重复键失败、根结构 / schemaVersion / `waivers` >200、根级风险键 |
| `invalidWaiverEntries` | 条目数 | 条目级失败数（schema / 策略 / 未知键 / 重复 id 的全部涉及条目 / secret 或文本规则 / 超 180 天 / 日期非法或顺序不符 / 缺 runtime controls） |
| `duplicateWaiverMatches` | 告警数 | 同告警命中多条有效豁免的告警数 |
| `unusedWaiverEntries` | 条目数 | 有效未过期但本轮未命中任何告警的条目数 |
| `reviewDueEntries` | 条目数 | 有效未过期且 `reviewBy <= 今日 + 30 天` 的条目数（含 overdue，见 §4） |
| `waiverFileDigest` | 字符串 | 文件可读且 ≤256 KiB 时的原始字节 SHA-256（含无效 JSON / schema 失败文件，便于审计）；不存在 / 不可读 / 超限为缺失 |

**模式 × 字段可用性**：

| 字段 / 行为 | `off` | `report` | `enforce` |
|:--|:--|:--|:--|
| 读取文件 / 新增字段 | 否（输出与现状一致） | 是（仅新增诊断与 `alertsWaived` would-waive 预览） | 是 |
| `alertsFound` 集合 / `alertsUnfixed` 公式 | 现状不变 | **不变**（与原输出一致） | 按上表新公式（`alertsFound` 含 waived；`alertsUnfixed` 不含 waived，告警级 fixed） |
| `alertsWaived` / 诊断计数 / `waiverFileDigest` | 不输出 | 输出（`alertsWaived` 为预览） | 输出（实际豁免） |
| `effectiveUnfixed` / `SKIP_REASONS.waived` / 修复分流 | 无 | 不输出 / 不剔除 | 输出 / 生效 |

- 兼容：`waiverMode=off` 输出与原行为逐字节等价；`report` 不改计数；旧 `summaryJson` 缺新字段按 0 / 旧公式回退；`alertsConverged` 与通知 `exempted` 继续仅表示「本地已满足」，**不复用**为 waived。实现 `enforce` 时须同步 `result-assembly` 公式、`SKIP_REASONS`（新增 `waived`）与不变式单测。
- 批次 / 周报：有效未修复驱动 `security_critical` / `security_high` 通知；`alertsWaived`、过期 / 无效 / 待复审独立摘要披露；报告明细展示 `waiver.id`、category、owner、ticket（校验后转义渲染）、expiresAt 与匹配依据。
- 状态红线：豁免不改变 GitHub open 告警状态；平台 `ScanResult` 保留原始行并新增 `waiverId` / `waiverExpiresAt`（或等价 JSON）标记，通知查询排除已豁免行；旧行 NULL 等价未豁免。

## 6. 策略默认值与安全边界

- 内置默认策略（`report` / `enforce` 时强制）：仅 High；Critical 禁止；`scope` 必填；`runtime` 所有 category 必须 `compensatingControls`；`ticket` 必填且禁占位；最长 180 天；`reviewDueDays=30`；单文件 ≤256 KiB / ≤200 条。中心策略后续只能**收紧**（缩短有效期、提高审批要求等），不可放宽 Critical 禁止 / 180 天上限。
- 紧急豁免台账 / 中心逐仓豁免清单不在 v0.1 范围（后续单独设计并默认关闭）；`waiverMode=enforce` 仅管理员显式授权并写 `AuditEvent`；任何来源开启 `enforce` 时仍受上述默认策略约束。
- 敏感信息：文件内禁止任何密钥 / token / 凭据；`reason` / `compensatingControls` / `owner` / `approvedBy` / `ticket` 经纯文本校验 + secret 模式扫描 + 输出转义；日志摘要截断 ≤200 字符且不回显检出内容。

## 7. 借鉴主流方案（已核实一手来源）

| 来源（访问日期 2026-12-25） | 核实到的做法 | 借用到本规范 | 不照搬 |
|:--|:--|:--|:--|
| [OpenVEX spec v0.2.0](https://github.com/openvex/spec/blob/main/OPENVEX-SPEC.md) / [README](https://github.com/openvex/spec) | 机器可读 `status`（`affected` / `not_affected` / `fixed` / `under_investigation`）、`not_affected` 需机器可读 `justification`（如 `vulnerable_code_not_in_execute_path` / `inline_mitigations_already_exist`）或 `impact_statement`；漏洞 `name` + `aliases`；文档时间戳 / 版本；purl 标识；VEX 与 SBOM 可分离 | 机器可读分类（`category` + `compensatingControls`）与自由文本 `reason` 分层；GHSA/CVE 双标识；时间戳 / 版本 / 到期语义；不绑定 SBOM | 不采用 JSON-LD、`@context`、purl / 哈希产品树；本仓粒度是 lockfile 告警条目而非整份 SBOM |
| [OSV-Scanner Configuration](https://google.github.io/osv-scanner/configuration/) | 仓库内 `osv-scanner.toml`；`[[IgnoredVulns]]` 以漏洞 ID 忽略，可选 `effectiveUntil`、`reason`；忽略 ID 同时覆盖其 aliases；`PackageOverrides` 支持 ecosystem / group / name 与 regex；非法 regex 配置加载报错 | 仓库内版本化文件 + ID 级忽略 + 到期 / 原因 + 配置校验 fail-fast | 不提供按包名 / 正则 / group 的宽泛忽略；不忽略整个 package / 许可检查；采用 JSON 严格键校验 |
| [Grype README](https://github.com/anchore/grype) | 官方说明支持 OpenVEX 用于过滤 / 增强扫描结果 | 佐证 VEX / 到期 + 证据驱动的豁免已是生态实践 | 未照搬其 CLI 参数 / VEX 消费实现 |

**本轮未能核实**：Trivy `.trivyignore.yaml`、Snyk `.snyk`、CycloneDX VEX 官方页面抓取失败，**未作为规范依据**；实现前如需对齐字段应补核一手资料。

## 8. 从现有仓库台账迁移（2026-12-25 实仓盘点）

> 基于本机检出与 GitHub open 告警只读快照（2026-12-25）。映射为**建议**，逐仓迁移前须 owner 确认待定字段；本轮不自动迁移任何文件。旧 log 中多版本 / 长文 / 无 scope 条目属于阻塞项，不得直接批量转换。

| 仓库 / 现有载体 | 实况（2026-12-25） | 新规范映射 / 缺口 |
|:--|:--|:--|
| **caomei-auth** `.github/security-alert-exemptions.json` | `version` + `exemptions[]` 25 条：24 条 Dependabot（21 tar `no-fix` + parse5 #425 `hard-fix` + domutils #431/#432 `hard-fix`）+ 1 条 code-scanning `false-positive`；字段 `source/alertNumber/ghsaId/package/category/reason/tracking/expiresAt/note`（部分含 `path`）；无 `scope`/`owner`/`approvedBy`/`approvedAt`/`ecosystem`/精确 `installedVersion`；文件无 severity | 24 条 Dependabot High 可迁：丢弃 `alertNumber`；`category`：`no-fix` → `no-fix`、`hard-fix` → `hard-fix`；`expiresAt` 保留；`tracking` → `ticket`；补 `ecosystem: npm`；**`scope` 必须逐条取 GitHub 告警 API 的实际 `dependency.scope`（tar / parse5 / domutils 不可假设 runtime；若 API 返回 `development` 则填 development，不因构建期用途填 runtime；取不到则该条不可登记）**；`manifestPath` 取告警 API `dependency.manifest_path`（旧 `path` 多数为 pnpm-lock.yaml，缺失如 #388 也以 API 为准）；`installedVersion` 仅在 API 提供精确值时填；`reason` 合并必要 `note` 摘要；`owner`/`approvedBy`/`approvedAt`/`reviewBy` 由维护者确认（`reviewBy <= expiresAt`）。**code-scanning #20 不迁**（静态分析源永不匹配，保留原文件） |
| **momei** `.github/security/dependency-risk-allowlist.json` | `version` + `entries[]` 8 条（7 High + 1 Low `deepmerge`）；字段 `advisoryId/packageName/severity/reason/source(advisory URL)/temporaryException/approvedPaths[]/reviewBy`；7 条 High 中 6 条 `reason` 超过 500 字符（最长约 1300）；无 `expiresAt`/`scope`/`owner`/`approvedBy`/`approvedAt`/`category` | 仅 7 条 High 可迁（Low 不迁）：`advisoryId` → `advisory.ghsa`（大写），`packageName` → `package`；**`reason` 不可原样保留，须摘要重写至 10–500 字符**（详细缓解 / 残余风险拆到 `compensatingControls`，每项 ≤300，最多 8 项）；`category` 按事实判 `no-fix` / `mitigated` / `hard-fix`（owner 确认）；**`approvedPaths[]` 不可映射**（v0.1 `dependencyPath` 无支持源且带该字段 fail-closed）：暂时只能省略并接受路径精度下降，或在保留旧台账 / 后继实现链解析后再迁（明确列为阻塞缺口）；`temporaryException` 摘要并入 `reason` 或 `ticket`；`source`（advisory URL）不是 ticket，需补 issue / 文档路径；`scope` 需由告警 API 逐条确认；`installedVersion` 仅精确时填；`reviewBy` 若保留 2027-05-14，则 `approvedAt` 必须 ≥ 2026-11-15 才能满足 180 天上限（**不可沿用更早的首次登记日期而直接设 `expiresAt=reviewBy`**）；`expiresAt` 取 `<= approvedAt+180` 且 `>= reviewBy` 的日期（或同步调整 `reviewBy`）；`owner`/`approvedBy`/`approvedAt` 由 owner 确认 |
| **momei** `.github/security/security-alert-exceptions.json` | `version:2` + `entries[]`（1 条 code-scanning `false-positive`，含 `expiresAt` / `tracking` / `review`） | **不迁入本文件**（静态分析源永不匹配）；由仓库 Code Scanning 门禁继续使用 |
| **dependfix** `.github/release-security-exemptions.json` | 1 条 picomatch `no-fix`（`source: dependabot`, `id: GHSA-fc5q-39xc-vjpf`, `category: no-fix`, `target: picomatch (<=4.0.7)`, `path` 文字链, `reason`, `review`, `tracking` 指向 backlog, `approvedBy: CaoMeiYouRen (2026-11-18)`）；无 `expiresAt`/`scope`/`owner`/`approvedAt` 结构化字段 | 该文件是**发布前安全门禁台账**，v0.1 不复用；如本仓也要被 dependfix 识别，另建一条：`package: picomatch`（从 `target` 拆精确名）、`advisory.ghsa`、`category: no-fix`、`reason` 原文（≤500）、`ticket` 指向现有复核文档 / backlog、`scope` 按告警 API、`approvedAt` 由 owner 确认（最早不得早于 `expiresAt - 180 天`；若引用 2026-11-18 则 `expiresAt <= 2027-05-17`）、`owner`/`approvedBy` 补齐；原发布台账保留到期移除条件不变 |
| **caomei-ui** `.github/security-alerts-exemptions.json` | 当前 `{ "exemptions": [] }`（空数组，无活跃豁免；文件无 `expiresAt` 字段设计） | 当前**无需迁移**；未来若有条目必须补全 schema 必填（含 `expiresAt` / `scope` / `owner` / `ticket` / `approvedAt`）；空文件可在统一迁移时删除或改为指向新文件 |
| **rss-impact-server** `docs/security-waivers.md` | 人工 Markdown：2 条 High domutils（`GHSA-42h4-gpjh-8xhf` / `GHSA-67qx-9g9r-35qr`，domutils 3.2.2，reviewBy 2027-03-31，表 + 缓解措施 + 残余风险）；无结构化 `package`/`scope`/`category`/`owner`/`ticket`/`approvedAt` | 人工迁为 2 条：`package: domutils`、`ecosystem: npm`、`manifestPath: pnpm-lock.yaml`、`scope: runtime`（以告警 API 为准）、`category`: `GHSA-42h4-gpjh-8xhf` 建议 `mitigated`（受控输入 / worker 限制），`GHSA-67qx-9g9r-35qr` 建议 `mitigated` 或 `false-positive`（路径不可达，owner 确认）；`compensatingControls` 取原文缓解摘要（每项 ≤300）；`reason` 10–500；`ticket` 指向 `docs/security-waivers.md` 或新决策文档；`owner`/`approvedBy`/`approvedAt` 补全；`expiresAt = reviewBy = 2027-03-31`；迁移验证后 Markdown 保留为解释文档（事实源移入 JSON） |
| **stylelint-config-cmyr** | 无台账文件；使用 `pnpm-workspace.yaml` 定向 override `htmlparser2@9.1.0>domutils: 4.1.2` + `SECURITY.md` 说明 | **不登记豁免**（实际修复而非残余风险豁免）；保留 override + SECURITY.md，待 Dependabot 重扫确认告警关闭 |

**通用缺口**：旧台账均缺 `ecosystem` / `scope` / `owner` / `approvedBy` / `approvedAt` / 新 `category` 结构；`alertNumber` / `target` 文本 / `source` advisory URL / `approvedPaths` / `tracking` 语义不同；部分 `reason` 超长 / 存在多版本路径。迁移须逐条核对当前 open 告警并由 owner 确认，禁止批量猜测。

### 8.1 分阶段迁移路线

| 阶段 | 内容 | 约束 / 出口 |
|:--|:--|:--|
| **规范 v0.1（本轮）** | 本规范 + 草案 schema / 示例 + 评估文档链接；backlog 记录 | 仅文档，不改运行时 / 目标仓 |
| **实现阶段 0** | **先补 Dependabot fetcher `scope` 与条件精确 `installedVersion` 映射（含单测）**；只读解析 `.github/dependfix-waivers.json` + `waiverMode=report`，在报告 / summary 输出计数与无效 / 过期明细；**不读取旧格式** | 默认 `off`；`report` 不改变修复 / 通知；按 §2-§5 安全 / fail-closed 测试与 Review Gate；仅 `/tmp/opencode` 临时验证 |
| **试点对账** | 选 1–2 仓（建议 caomei-auth 或 momei）创建等价新文件，在 `report` 模式对照旧台账 / open 告警逐条核对（验证 scope / 版本 / 过滤条件，产出漏报 / 误放行核对记录） | 旧台账仍为仓库门禁权威；对账记录入库 / PR；不切 enforce |
| **实现阶段 1** | 启用 `waiverMode=enforce`；逐仓 PR 迁移（新增 `.github/dependfix-waivers.json`，旧门禁台账保留到等价验证完成 + 至少一个发布周期 / 维护者确认）；平台持久化 / 通知口径按 §5 更新；若需要旧格式过渡，**仅白名单格式只读适配且必须经过与新规范相同的 schema / 策略校验（scope 必填、180 天、Critical 禁止、到期 / 无效口径一致），禁止绕过约束**，标 deprecated 并定移除条件 | 每仓独立 Review Gate；旧文件移除须等价验证通过；不自动迁移脚本 |
| **后续收敛** | 活跃仓迁移完成后移除只读适配与旧重复载体，更新安全规范 / 门禁文档；`rss-impact-server` Markdown 转解释文档；`stylelint-config-cmyr` 类已修仓不建豁免；同步 `docs/standards/security.md` / 技能覆盖层（另获授权） | 不一刀切迁移 45 仓；保留历史迁移记录与复核条件 |

## 9. 与 `.github/dependfix.yml` 的边界

- `.github/dependfix.yml` 继续仅承载目标仓库运行配置（当前 `overrideProtect`；读取 / 优先级 / 降级矩阵见 [修复器演进分片 §12.7](../modules/dependency-fixer-evolution.md#_12-7-目标仓库专属配置-github-dependfix-yml-c85)）。
- **禁止**在 `.github/dependfix.yml` 内嵌 `waivers` / `waiverPolicy`、指定豁免文件路径或 URL、设置 `waiverMode`。出现禁用键时按「忽略该键 + warning」处理，不改变现有 `overrideProtect` 解析与降级语义；实现阶段 0 必须新增对应负例测试（仓库文件无法借此自开 `enforce`）。
- 豁免只从固定 `.github/dependfix-waivers.json` 读取；仓库自开 `waiverMode=enforce` 在 v0.1 不支持。

## 10. 待实现 / 政策确认项

1. 中心策略载体（部署策略文件 / 平台组织设置）及 `waiverMode` 是否长期默认 `off`（v0.1 固定默认 `off`、`enforce` 需管理员授权；后续是否给仓库自开能力待定）。
2. 存量迁移 `approvedAt` 取法（首次审批日 / owner 确认日）与 `reviewBy` 是否允许重设；`expiresAt <= approvedAt + 180 天` 硬上限保持不变。
3. `accepted-risk` / `hard-fix` 的审批门槛（是否需双人审批或特定角色）。
4. `rss-impact-server` 两条 domutils 的 `category` 归属（`mitigated` vs `false-positive`，owner 确认）。
5. 旧格式只读适配是否需要（若需要，窗口与移除条件）；试点仓选择。
6. 后续是否同步 `docs/standards/security.md` §5.9、`.ai/overrides/skills/security-guardian.md` 与 `AGENTS.md` 文档清单（本轮未授权未改）。
7. `dependencyPath` 何时启用（需解决 scope + 依赖链同源能力；在此之前相关旧台账条目暂不迁移路径约束）。

## 11. 变更记录与参考

- **v0.1（2026-12-25）**：初版规范草案；固定路径、schema / 枚举、Critical 永不豁免、安全读取、匹配 / 失败语义、报告口径、借鉴原则、现有 5 仓 + stylelint 映射与分阶段路线。
- **来源（访问日期均 2026-12-25）**：
  - OpenVEX Specification v0.2.0：`https://github.com/openvex/spec/blob/main/OPENVEX-SPEC.md`；OpenVEX README：`https://github.com/openvex/spec`
  - OSV-Scanner Configuration：`https://google.github.io/osv-scanner/configuration/`
  - Grype README：`https://github.com/anchore/grype`
  - 未能抓取核实（不作为依据）：Trivy 文档、Snyk 文档、CycloneDX VEX 官方页
- **相关文档**：[告警忽略 / 豁免配置评估](./2026-12-25-alert-waiver-config-evaluation.md)、[安全规范](../../standards/security.md)、[规划规范](../../standards/planning.md)、[backlog 候选](../../plan/backlog.md)
