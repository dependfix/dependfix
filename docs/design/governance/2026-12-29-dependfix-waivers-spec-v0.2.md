# dependfix 告警豁免文件规范 v0.2（Code Scanning 扩展，2026-12-29）

> **状态**：v0.2 规范已**实现运行时读取 / 校验 / 匹配 / gate 集成 / 双跑对账与迁移候选 dry-run**（2026-12-29 后续批次，已随 `b7b7e49c` 推送 `origin/master`；见 [实现记录](./2026-12-29-v02-runtime-release-repo-v1-migration.md)）；**发布门禁仍以旧台账 / 旧门禁为权威**，release 默认仍 `none`（不自动回放 `legacy-release`，旧门禁权威），受控 `repo-v1` 路径需显式授权元数据，不自动切换发布台账；**不静默迁移**；2026-12-30 按用户裁定追加固定内置 **test-only observe（范围外观察）** 规则（非豁免、不写入豁免文件、critical 永不 observe）；平台 P0/P1（持久化 / API / UI / 通知）已收口，`waiverMode=enforce`、中心策略 / 审计 / 配额与逐仓实际迁移未实现。**2026-12-30 P0 追加**：engine app `waiverMode=report` 已切换到共享 v0.2 核心（支持 Code Scanning / dismissed false-positive / test-only observe 计数与明细），平台可通过部署级 env 受控 opt-in（默认 off；见 [P0 实现记录](./2026-12-30-platform-waiver-v02-p0.md)）。**2026-12-30 P1 追加**：`ScanResult` 豁免结构化列 + 多后端迁移、summary/reconcile、API/v1 additive 契约、alerts/run 详情 UI 与通知 report 现状已实现，随 2026-12-30 收口提交推送（见 [P1 实现记录](./2026-12-30-platform-waiver-v02-p1.md)）；配置仍 env-only，`enforce` / 中心策略 / 审计 / 逐仓迁移仍未授权。**2026-12-31 修订**：平台 `report` 模式通知/高危摘要/周报按 `disposition=waived` 抑制（`observed` 保留、`off`/未知 fail-closed 不抑制）；report-only 执行器经 GitHub Contents API 只读加载豁免文件（workDir 优先）；`no-fix` 仅在无可用修复版本时匹配，出现补丁即不匹配并计入 `reExposedAlerts` 重新暴露；`mitigated` / `accepted-risk` 可用于兼容性豁免并纳入受控 release repo-v1 白名单。
>
> **授权 / 依据**：用户 2026-12-29 裁定（Code Scanning 豁免走 v0.2；legacy-release 只读回放旧门禁台账含 Code Scanning 条目）；[告警豁免文件规范 v0.1](./2026-12-25-dependfix-waivers-spec-v0.1.md)；[S2 只读 gate 实现记录](./2026-12-29-s2-readonly-gate.md)；[通用依赖风险检查脚本 / 包 / Action 可行性评估](./2026-12-25-generic-security-gate-feasibility.md)。
>
> **范围**：在 v0.1 Dependabot 豁免格式基础上，定义 Code Scanning 静态分析来源的豁免格式、安全读取、策略 / 到期 / 审批与匹配边界；不改变 `security.md §5.9` 的 critical 禁止、High 审批原则与旧发布台账当前权威。

## 1. 定位与红线

- **固定文件 / 路径**：继续使用仓库根固定 **`.github/dependfix-waivers.json`**（UTF-8 JSON，无 BOM）；不新增第二个豁免文件、不接受任意路径 / URL / 远端引用；`.github/dependfix.yml` 仍禁止 `waivers` / `waiverMode` 等键（整键忽略 + warning，不能借此启用或扩大豁免）。
- **源扩展**：v0.2 使用 `schemaVersion: 2`，条目新增必填 `source: "dependabot" | "code-scanning"`；v0.1（`schemaVersion: 1`）文件保持 Dependabot-only 语义，不隐式承接 Code Scanning 条目。
- **v0.1 边界调整**：v0.1 中「Code Scanning 永不匹配、不迁入」的边界由本规范修订替代；v0.1 不再作为 Code Scanning 豁免的权威格式。旧条目在迁移前仍只保留在原仓旧台账中，由旧门禁继续处理；S2 `legacy-release` 仅回放固定白名单 `dependfix-release` 与 `momei-dual`，caomei-auth 旧台账与 rss-impact-server 人工 Markdown 不在白名单（由各自原旧门禁 / 人工处理）。
- **仅 High 可登记，Critical 永不豁免**：硬约束不可配置、不可豁免、不可 observe（含 dismissed）；Critical 被 dismiss 仍阻断发布；只能修复、重新扫描或下线受影响能力。Medium / Low 不进入本文件；`unknown` 严重级按 fail-closed 处理。
- **旧台账继续权威**：`.github/release-security-exemptions.json`、caomei-auth `.github/security-alert-exemptions.json`、momei 双台账等旧载体在迁移完成前仍是各仓发布门禁权威；`.github/dependfix-waivers.json` v0.2 不自动读取旧台账、不与之合并、不互相替代；**禁止静默迁移（批量转换 / 自动导入 / 跨文件回退）**。
- **无写操作**：豁免文件只用于只读判定；不改变 GitHub 告警状态、不调用 dismiss / PATCH / PR / 写 API，不替代修复。

## 2. 文件形式与安全读取

- 根结构：`{ "schemaVersion": 2, "waivers": [...] }`；`waivers` 最多 **200** 条；文件 ≤ **256 KiB**；未知顶层非风险键 warning 忽略，危险原型键（`__proto__` / `constructor` / `prototype`）整文件 fail-closed。
- 安全读取沿用 v0.1：逐段 `lstat` 拒符号链接 / 非普通文件、`O_NOFOLLOW` + `fstat` 复验、真实路径包含校验、严格 UTF-8（拒 BOM）、重复 JSON 键 / 深度上限（64）拒绝、只读 SHA-256 摘要（可读且不超限时）。
- 条目级校验：未知字段使**该条目**无效（禁止别名 / 兼容旧字段）；重复 `id` 涉及的全部条目无效；任一条目策略校验失败只废该条（不产生豁免），**文件级失败**（不可读 / 非法 JSON / 超限 / 根结构错）整文件 fail-closed。
- `.github/dependfix.yml` 若出现 `waivers` / `waiverFile` / `waiverPath` / `waiverPolicy` / `waiverMode` 等键：整键忽略并 warning，不改变豁免来源或策略。

## 3. 条目格式（schemaVersion 2）

### 3.1 公共字段

| 字段 | 必填 | 说明 / 约束 |
|:--|:--|:--|
| `source` | 是 | `dependabot` 或 `code-scanning`；决定后续字段集与匹配身份 |
| `id` | 是 | 稳定豁免条目 ID（`^[a-z0-9][a-z0-9._-]{0,99}$`，禁原型键）；全文件唯一 |
| `category` | 是 | `false-positive` / `no-fix` / `mitigated` / `hard-fix` / `accepted-risk`；与告警状态绑定（见 §4） |
| `reason` | 是 | 10–500 字符纯文本，禁控制字符 / `<>` / secret 模式；原因为何适用与边界 |
| `compensatingControls` | 条件必填 | 1–8 项、每项 1–300 字符；`mitigated` / `hard-fix`（Code Scanning）与 v0.1 runtime 条目按各自规则必填 |
| `owner` | 是 | 责任人 / 团队（1–100 字符纯文本） |
| `ticket` | 是 | 校验通过的 `https://` 链接，或仓库相对文档 `docs/...md` / `.github/...md`（可带 `#anchor`，禁占位符 / `..` / 查询参数；与 v0.1 一致）；不得写字面 secret |
| `approvedBy` | 是 | 审批人；必须真实留痕（AI 不得自行批准 / 代填） |
| `approvedAt` | 是 | UTC 真实日历日期 `YYYY-MM-DD` |
| `reviewBy` | 是 | `approvedAt <= reviewBy <= expiresAt` |
| `expiresAt` | 是 | `approvedAt < expiresAt <= approvedAt + 180 天`；到期日次日 00:00 UTC 起失效 |

- 日期、180 天上限、输出转义、secret 文本扫描、重复 / 冲突 / 未使用 / 复审提示等策略与 v0.1 一致；任何字段不可被环境变量或 `.github/dependfix.yml` 放宽。
- `dependencyPath` 仍不匹配任何数据源（fail-closed），不得借 v0.2 放开路径链猜测。

### 3.2 Dependabot 条目

- `source: "dependabot"`；字段集沿用 v0.1：`ecosystem`、`package`、`advisory`（GHSA / CVE 至少一）、`scope`（`runtime` / `development`）、可选 `manifestPath` / 精确 `installedVersion` / `dependencyPath`（恒不命中）与公共字段。
- 匹配仍仅 `source=dependabot` 且 `severity=high`；`scope` 必填、精确版本才匹配、字段缺失 fail-closed。

### 3.3 Code Scanning 条目

| 字段 | 必填 | 约束 / 语义 |
|:--|:--|:--|
| `source` | 是 | 固定 `code-scanning` |
| `id` | 是 | 公共字段；稳定豁免 ID |
| `ruleId` | 是 | CodeQL 规则 ID，精确字符串（如 `js/bad-tag-filter`、`js/insufficient-password-hash`）；`^[A-Za-z0-9][A-Za-z0-9._/-]{1,127}$`，禁通配 / 正则 / 空值 |
| `location` | 是 | 实例仓库相对路径（`most_recent_instance.location.path` 原值精确匹配）；禁前导 `/`、`..`、`//`、通配符；≤255 字符（`^[A-Za-z0-9._@+/-]{1,255}$`） |
| `alertNumber` | 否 | 正整数，仅作审计对照参考；**不参与身份与匹配**（重扫编号变化不使条目失效或误命中）；不得替代 `ruleId` + `location` |
| `category` | 是 | `false-positive` / `no-fix` / `mitigated` / `hard-fix` / `accepted-risk`；与状态绑定见 §4 |
| `reason` / `owner` / `ticket` / `approvedBy` / `approvedAt` / `reviewBy` / `expiresAt` | 是 | 公共字段约束 |
| `compensatingControls` | 条件必填 | `mitigated` / `hard-fix` 必填（1–8 项）；其余可省略 |
| 禁止字段 | — | Code Scanning 条目不接受 `ecosystem` / `package` / `advisory` / `scope` / `manifestPath` / `installedVersion` / `dependencyPath`（出现即该条目无效，防误用 Dependabot 规则或污染匹配） |

示例（仅示意，非运行时 schema 文件；其中 `owner` / `approvedBy` / `approvedAt` / `reviewBy` 为占位示意，**不构成真实审批或豁免**，迁移须 owner 确认）：

```json
{
  "schemaVersion": 2,
  "waivers": [
    {
      "source": "code-scanning",
      "id": "example-code-scanning-rule",
      "ruleId": "js/example-rule",
      "location": "src/example.ts",
      "alertNumber": 1,
      "category": "false-positive",
      "reason": "合成示例：该规则仅用于只读展示，不参与数据写入或输出 sink，路径与数据流不适用。",
      "owner": "team-security",
      "ticket": "docs/security/example-review.md",
      "approvedBy": "security-maintainer",
      "approvedAt": "2026-12-29",
      "reviewBy": "2027-05-15",
      "expiresAt": "2027-05-15"
    }
  ]
}
```

## 4. 策略与匹配语义

- **源隔离**：Code Scanning 条目仅匹配 `source=code-scanning`、`severity=high` 的告警；Dependabot 条目永不匹配 Code Scanning，反之亦然。
- **精确身份**：`ruleId` 与 `location` 必须与实时告警精确相等（大小写按原值，不做通配 / 模糊 / 同 rule 连带）；`alertNumber` 仅审计参考，不参与身份。
- **状态与 category 绑定**：`dismissed` 的 High 仅 `false-positive` 可豁免（`reason` 须写明原 dismiss 原因）；`open` 的 High 仅接受 `no-fix` / `mitigated` / `hard-fix` / `accepted-risk`（`false-positive` 不豁免 open，反之亦然）。Critical 永不匹配（含 dismissed）。**no-fix 语义**：仅在下游确认无可用修复版本时有效（Dependabot `fixable=false` / `patchedVersionAvailable=false`；未知 fail-closed 不匹配）；出现可用补丁即不再匹配、计入 `reExposedAlerts` 并让告警重新暴露。`mitigated` / `accepted-risk` 用于「有新版本但因兼容性 / 补偿控制 / 风险接受而明确豁免」等场景，仍受 `reviewBy` / `expiresAt` 控制。**release 限制**：受控 release repo-v1 白名单为 `no-fix` / `hard-fix` / `mitigated` / `accepted-risk`（`false-positive` 仅 dismissed），按仓切换仍需另行授权。
- **平台通知与 report-only 加载（2026-12-31）**：`waiverMode=report` 或 `enforce` 下，batch/run 终态通知、高危摘要与周报抑制 `disposition=waived` 的告警；`observed`（固定内置 test-only observe，非豁免）保留展示；`off` / 未知 / 缺失 mode 不抑制（fail-closed）。API/UI 仍保留 waived/observed 字段与审计可见性。平台 report-only（container/sandbox 不 clone）在 workDir 缺失 `.github/dependfix-waivers.json` 时，通过 GitHub Contents API 只读回退加载（固定路径、文件类型 / 大小 / 编码校验，缺失/非法/超限 fail-closed→不抑制告警）；workDir 存在时优先本地文件。
- **到期 / 复审**：`expiresAt` 已过条目失效且不复用；命中原过期条目的告警记 `reExposedAlerts` 并保持未豁免；`reviewBy <= 今日 + 30 天` 为 `reviewDueEntries`；重复命中记录 `duplicateWaiverMatches`，未命中有效条目记 `unusedWaiverEntries`。
- **测试路径 / test-only observe（2026-12-30 用户裁定，固定内置）**：Code Scanning 告警为**已知非 critical**（`high` / `medium` / `low`），且 `location` 位于 `tests/` 前缀、含 `.test.` / `.spec.`（大小写不敏感），或 `classifications` 含 `test` / `tests` → 归类为 **范围外 observe（test-only observe）**，不阻断发布；判定特征与 momei 旧门禁对齐（`momei` #39–#42 保持 observe）。边界：① **critical 永不 observe**（即使位于测试路径 / dismissed / 旧台账误标，仍按发布红线阻断）；② `unknown` 严重级、无法判定路径且无测试分类按 fail-closed 不 observe；③ 仅 Code Scanning 来源，Dependabot 语义不变；④ **不是豁免**：不写入 `.github/dependfix-waivers.json`、不计入 `alertsWaived` / 豁免条目 / 180 天审批统计、不改变 GitHub 告警状态，不要求修复；⑤ 规则固定内置，不得由 `.github/dependfix.yml` / 豁免文件 / 环境变量开启或放宽；⑥ 报告独立披露：`counts.observedAlerts` / `counts.observedOutOfScope` 与 `alerts.observed` 列表（含 `ruleId` / `locationPath` / `observedBasis` / `observedReason` 判定依据），与 waived / unfixed 分开，JSON / Markdown / Step Summary 同步；⑦ `gate-migrate` 跳过旧台账中测试路径 Code Scanning 条目（不生成 repo-v1 候选/缺口）；⑧ `gate-reconcile` 将双侧 observe 计为 `equivalent-observed`（不计决策差异）。
- **未知级别**：Code Scanning `security_severity_level` 优先；缺失时 `rule.severity` 映射 `error→high` / `warning→medium` / `note|none→low`；仍无法判定 → fail-closed（error）。
- **与 Critical / High 发布口径的关系**：v0.2 不扩大发布豁免；`security.md §5.9` 的 critical 禁止、High 人工批准、fail-closed 与旧台账权威保持不变。

## 5. 与旧台账的关系与逐条迁移路径

**总原则**：旧台账（含 Code Scanning 条目）在迁移完成前继续由旧门禁使用（旧门禁仍权威）；固定白名单内的旧台账（`dependfix-release` / `momei-dual`）可由 S2 `legacy-release` 只读回放，其余旧载体（caomei-auth 旧台账、rss-impact-server 人工 Markdown）不自动读取、不解析。v0.2 不自动读取、不静默转换、不合并多台账；迁移必须逐仓 PR + owner 确认 + 等价双跑。

| 现有条目（只读快照 2026-12-29） | 旧载体与字段 | v0.2 映射 | 迁移缺口 / 需 owner 确认 |
|:--|:--|:--|:--|
| **caomei-auth #20**（high，`js/insufficient-password-hash`） | `.github/security-alert-exemptions.json`：`source=code-scanning`、`alertNumber=20`、`ruleId=js/insufficient-password-hash`、`path=server/utils/oauth-client-view.ts`、`category=false-positive`、`expiresAt=2027-05-31`、`reason`（311 字符）、`tracking=docs/design/governance/2026-11-05-codeql-20-review.md` | `source=code-scanning`、`ruleId=js/insufficient-password-hash`、`location=server/utils/oauth-client-view.ts`、`category=false-positive`、`alertNumber=20`（仅参考）、`reason` 原文（≤500）、`ticket` 指向原复核文档；旧 `note`（上游 1.7.14 已支持自定义 hash 但存量哈希不可回填、故不迁移）保留在复核文档 / ticket 引用，不进入 `reason` | 需补 `owner` / `approvedBy` / `approvedAt` / `reviewBy`（owner 确认）。2027-05-31 距 2026-11-05 超过 180 天；若保留 `expiresAt=2027-05-31`，`approvedAt` 须 ≥ 2026-12-02（重新审批）或缩短 `expiresAt`/`reviewBy` 至 180 天内。旧台账在迁移前继续权威。 |
| **momei #43**（high，`js/bad-tag-filter`） | `.github/security/security-alert-exceptions.json`：`id=43`、`source=code-scanning`、`severity=high`、`category=false-positive`、`target=js/bad-tag-filter`、`location=scripts/docs/check-doc-markers.mjs`、`expiresAt=2027-05-15`、`reason`（161 字符）、`review`、`tracking=docs/design/governance/2026-11-03-release-security-gate-dismissed-fail-closed.md` | `source=code-scanning`、`ruleId=js/bad-tag-filter`、`location=scripts/docs/check-doc-markers.mjs`、`category=false-positive`、`alertNumber=43`（仅参考）、`reason` 原文、`ticket` 指向原追踪文档；旧 `review` 条件文本（有效至 2027-05-15；规则不再报告 / 口径变化后复核）映射到 `reviewBy` / `expiresAt` 与 tracking 文档说明 | 需补 `owner` / `approvedBy` / `approvedAt` / `reviewBy`（owner 确认）；`expiresAt=2027-05-15` 要求 `approvedAt` ≥ 2026-11-16（迁移审批可满足）。momei #39–#42（dismissed 测试路径）在旧门禁为 observe，不在旧 exceptions 台账；v0.2 已由内置 test-only observe 规则承接（非豁免、不写入豁免文件）。旧双台账 / 旧门禁继续权威。 |
| **rss-impact-server**（人工 Markdown） | `docs/security-waivers.md`：2 条 High `domutils` 有条件豁免（`GHSA-42h4-gpjh-8xhf` / `GHSA-67qx-9g9r-35qr`，reviewBy 2027-03-31）；Markdown 非机器台账；另 Code Scanning dismissed critical #9（`js/request-forgery`）不在人工表内 | **不自动解析 / 不自动迁移**；High domutils 若迁 v0.2 需按 v0.1 Dependabot 字段补 `ecosystem` / `package` / `advisory` / `scope` / `owner` / `ticket` / 审批与 180 天日期（≤2027-03-31 需 approvedAt ≥ 2026-10-02 或重新审批）；Critical #9 **不可豁免**，必须修复 / 复扫或下线 | 旧 Markdown 仍为人工权威；`legacy-release` 无该人工格式（只支持固定白名单 `dependfix-release` / `momei-dual`），rss-impact-server 试点以 `none` 只读对照并记录 Critical 阻断；迁移需 owner 决策与逐条确认。 |

**迁移步骤（后续阶段，不在 S2）**：
1. v0.2 运行时读取 / 校验 / 匹配、gate 整合、等价双跑与迁移候选 dry-run 已于 2026-12-29 后续批次实现并推送（`b7b7e49c`），有安全 Review Gate 证据；release 使用仍需逐仓另行授权（当前默认未切换）。
2. 逐仓 PR：owner 补全字段并按 180 天规则重新审批；新增 `schemaVersion: 2` 文件，旧台账保留；以只读双跑证明活跃 High / 阻断集合与旧门禁等价（差异逐条说明）。
3. 旧台账至少保留一个发布周期或维护者明确确认；等价验证通过后移除旧条目 / 旧台账，并同步 `security.md §5.9` 与 review 检查点矩阵。
4. 收敛 legacy 适配与旧脚本，记录移除证据；禁止批量自动迁移。

## 6. legacy-release 过渡与移除条件

- S2 `dependfix gate --waiver-source legacy-release` 仅只读回放**固定白名单**旧台账：`dependfix-release`（`.github/release-security-exemptions.json`）与 `momei-dual`（momei 双台账，预先定义复合格式）；不接受自由路径 / URL，不解析 rss-impact-server 人工 Markdown。
- `legacy-release` 保留旧门禁语义（含 Code Scanning `location`、dismissed `false-positive`、momei allowlist / defer）；momei 测试路径 observe 与 v0.2 内置 test-only observe 同源对齐（policy 统一按内置规则计数 / 披露）。**旧门禁仍为权威**，gate 结果用于并行报告与迁移验证，不替换现有发布台账 / workflow。
- `repo-v1` 默认仅允许非 release profile 只读预览；release 默认拒绝 `repo-v1`、`--fail-on`、`--baseline` 与关闭 Code Scanning。2026-12-29 实现受控路径：仅显式 `--release-repo-v1`（引擎 `releaseRepoV1.enabled`）且同时提供有效审批 / 审计元数据（审批人、审批日期、授权依据、审计记录；本地文档须真实存在）时允许 release 使用 `repo-v1`，缺失 / 非法一律 fail-closed；默认行为不变，**不自动切换发布台账**。S2 不切换发布台账；按仓切换 `repo-v1` 仍需另获明确授权（含逐仓迁移 PR、迁移后等价双跑、审批 / 审计记录）。
- **移除 legacy 适配条件**：v0.2 运行时实现并获授权；相关仓迁移 PR 完成且旧台账保留满一个发布周期或维护者确认；双跑等价验证通过；`security.md §5.9` 与 review 检查点矩阵同步更新；移除后删除对应格式白名单、测试与文档说明。

## 7. 未实现 / 待授权项

- 平台 P2 `enforce` / 中心策略 / 审计 / 配额（P1 已收口持久化 / API / UI；2026-12-31 已实现 report 模式通知/周报 `waived` 抑制与 report-only 豁免文件只读加载，`enforce` 仍未授权）。
- release **默认**切换 `repo-v1`（未授权未实现；默认仍 `none`（不自动回放 `legacy-release`）；仅提供显式受控路径，按仓切换需另行授权 + 迁移 PR + 等价双跑 + 审计记录）。
- caomei-auth #20 / momei #43 / rss-impact-server 的实际迁移 PR 与 owner 审批。
- `waiverMode=enforce`（仅管理员授权，本批不实现）。
- **已实现（2026-12-30）**：固定内置 test-only observe（范围外观察，非豁免；规则与边界见 §4；momei #39–#42 已对齐，不再列入待实现）。
