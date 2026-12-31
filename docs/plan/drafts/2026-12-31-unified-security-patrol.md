# 统一安全巡查与本机定时任务收敛规划草案（2026-12-31）

> **状态**：规划草案；**第一阶段（影子采集、本机 SQLite 状态、影子研判建议队列）已按默认值实现（2026-12-31）**，见 [实现记录](../../design/governance/2026-12-31-unified-security-patrol-phase1.md)；**2026-12-31 后续增量**已按用户裁定完成仓库白名单（仅 caomei-auth + momei）、local-super-agent `--dispatch` 派发接线，并暂停 caomei-auth `44fd425a`、新建每日 12:30 统一安全巡查任务（momei 任务暂保留），见 [派发接线与任务接管记录](../../design/governance/2026-12-31-unified-security-patrol-dispatch-takeover.md)。第一阶段原始实现未接线派发、未创建任务；后续扩展仍须用户确认。
>
> **日期**：2026-12-31（Asia/Shanghai）。**基线**：dependfix `master` `bb1bb27a`（2026-12-30 P1 收口后），工作区仅本草案及索引改动。
>
> **关联**：[当前待办](../todo.md) · [Backlog](../backlog.md) · [通用安全门禁评估](../../design/governance/2026-12-25-generic-security-gate-feasibility.md) · [告警豁免规范 v0.2](../../design/governance/2026-12-29-dependfix-waivers-spec-v0.2.md) · [P0 实现记录](../../design/governance/2026-12-30-platform-waiver-v02-p0.md) · [P1 实现记录](../../design/governance/2026-12-30-platform-waiver-v02-p1.md) · 本机 `local-super-agent` 文档（`docs/design/05-protocols.md`、`docs/guides/dependabot-alerts.md`、`docs/guides/pr-issue-overview.md`）与 OpenChamber `scheduledTasks` 只读快照。

## 1. 目标与总体定位

**建议采纳的方向**：做一个**本机统一安全巡查与派发器（unified security patrol / dispatcher）**，用一个本机采集与派发入口收敛各仓 OpenChamber 定时任务中重复的「拉取告警 → 判断优先级 → 启动修复 → 汇总」链路。

- **不是 dependfix 的平替**：dependfix 的引擎、CLI / Action / gate、报告与修复流程继续保留；新系统**复用** dependfix 现有告警拉取 / 归一化 / report-only / gate 与修复引擎，不重写修复逻辑。
- **也不是替代全部原定时任务的叙事**：原有任务中的待办推进、周审计、issue / PR 研判、私有漏洞提交流程各有既定语义；新系统先覆盖告警采集/派发，issue / PR / 私有漏洞只做只读采集、评估与派发建议，**不直接重写原任务语义**。
- **不重复造队列**：派发队列、并发槽位、优先级/紧急通道、幂等键、重试与退避直接复用 `local-super-agent` 既有 `dispatch` / `task` 机制；项目会话继续沿用 PDTFC+ 与 dependfix 修复引擎。
- **只读采集、受控派发**：采集端不调用 GitHub 写 API、不 dismiss / comment / merge / create PR / 发版；项目会话按各自 `AGENTS.md` 与原规则执行，写操作仍受原项目授权与 Review Gate 约束。

职责分工：

| 组件 | 建议归属 | 负责 | 不负责 |
|:--|:--|:--|:--|
| 采集器（collector） | 本机 OpenChamber 单一定时任务运行一份脚本（建议版本化放在 dependfix 仓，配置/状态在本机；位置待确认） | 只读拉取纳入仓库的 Dependabot alerts + Code Scanning alerts；保存本机快照/差异；为后续 issue / PR / 私有漏洞元数据预留扩展点 | 不写 GitHub、不修代码、不决定最终修复方案、不直接创建 PR |
| 规则 / 规划器（planner） | 采集脚本或相邻模块 | 按严重级、可见性、仓库范围与严重级门槛生成派发建议与 `idempotency_key`；Critical 立即紧急派发；High / Medium 排队或记录 | 不静默扩大豁免、不把 Critical 排除、不绕过人工决策 |
| 派发器（dispatcher） | 本机 `local-super-agent` | 通过既有 `dispatch`/队列/槽位/优先级/幂等/重试派发到对应项目；保存任务关联与回执 | 不重复实现修复；不跨项目改代码；不绕过项目并发与 Review Gate |
| 执行端（project session） | 各目标仓库的 OpenChamber / local-super-agent 项目会话 | 按 PDTFC+ 定位；复用 dependfix 修复引擎 / CLI / gate；给出 `report` 与证据；必要时 `needs_human` | 不自行改写原任务边界、不自动 merge/发布、不擅自扩大范围 |
| 原各仓定时任务 | 继续保留现状，迁移后仅保留必要手动入口 | 迁移前继续按原文运行；影子运行后作为对照基线 | 本轮不改、不停用；见 §6 迁移步骤 |

## 2. 采集与本机状态

### 2.1 采集触发与范围

1. **单一本机定时入口**：由一个本机 OpenChamber 定时任务（或等效本机定时器，待用户确认）运行一份采集脚本；不在每个仓库分别创建重复采集任务。建议脚本版本化放在 dependfix 仓（例如 `scripts/security-patrol/` 或后续包内），本机只保留配置与状态；也可先本机一份验证后入库，待用户确认。
2. **一次拉取全部纳入范围仓库**：按 §5 的 owner / 可见性 / 归档 / 最近一年更新规则生成目标仓库集合。对公开仓库采集 Dependabot alerts + Code Scanning alerts；对私有仓库**只采集 Dependabot alerts**（不采集 issue、PR、私有漏洞提交，也不在其上扩展 Code Scanning，除非另行确认）。
3. **只读**：只用 GitHub GET API；token 不打印、不写日志、不进入本机快照明文；不调用 dismiss/PATCH/评论/合并/创建 PR。任何后续写操作均由目标项目在原有授权链路中执行。
4. **复用 dependfix**：复用 dependfix 现有 `NormalizedSecurityAlert` / `fetchRepoAlerts` 等拉取与归一化与 report-only/gate 能力；若现有 fetcher 尚未覆盖「公开 + 私有仓库批量枚举」或 issue/PR/advisory 元数据，只在 dependfix 内增量扩展，不另起一套抓取/归一化实现。
5. **数据源边界**：
   - 当前阶段：Dependabot alerts（open / dismissed 只读快照，保留可评估的状态信息）；Code Scanning alerts（open / dismissed，仅公开仓库）；记录源失败、分页截断、权限不足为 `unknown`/`partial`，不得当作 0 告警。
   - 后续扩展（另行确认）：私有漏洞提交 / security advisories 元数据、issue 元数据、PR 元数据；扩展前不纳入首期采集，避免首期采集把私有内容带入公共日志。
   - 凭据：建议**一份**本机凭据（细粒度 PAT 或 GitHub App，待确认范围），至少支持读取纳入仓库的 Dependabot alerts、Code Scanning alerts、仓库 metadata；后续阶段再按需增加 security advisories / issues / PR 只读权限。权限不足的仓库记录失败原因并告警，不静默跳过。

### 2.2 本机状态与快照模型

- **存储位置**：建议本机 SQLite 单文件（例如 `~/.local/share/dependfix/patrol.sqlite`，权限 `0600`；具体路径待用户确认），或等价的本地文件快照；不入 Git、不进入公开仓库。SQLite 需支持迁移与保留策略。
- **状态内容（草案）**：
  - `patrol_runs`：运行时间、owner 集合、配置摘要、计数器、错误摘要；
  - `repo_snapshots`：仓库、owner type、可见性、处理范围、筛选结果、最近更新时间、ETag/游标可选；
  - `alert_observations`：来源、alert 标识、规则/包/路径、严重级、状态（open/dismissed）、首次/最近发现、内容指纹、是否新增/关闭/变化；
  - `dispatch_records`：`idempotency_key`、`task_id`、项目、派发原因、时间、状态、最近回执；
  - `triage_records`（后续扩展）：issue / PR / 私有漏洞只读结论与派发建议（不保存不必要的敏感原文）。
- **幂等/差异**：每次运行对同一仓库/来源/告警标识计算稳定指纹（含状态、严重级、规则/位置或包/版本、更新时间）；只对新增或实质变化的告警产生新派发键；关闭/消失的告警停止后续派发；源失败/截断标记为 `partial` 并进入重试/告警，不能当作「无告警」。
- **安全与保留**：快照不存 token / header / 原始响应中非必要敏感内容；私有漏洞正文若未来接入，须单独加密或最小化裁剪、限制权限与保留期限（首期不采集）。

## 3. 通过 local-super-agent 派发与排队

### 3.1 映射与派发字段

- 需要维护 `owner/repo` 与 `local-super-agent` 已注册项目的映射（仅映射到已注册且 enabled 的项目；找不到映射时记录 `needs_mapping` 与人工待办，不自动建项目、不改配置）。
- 使用 `local-super-agent` 既有 `dispatch`（MCP 或本地 HTTP）字段，不新造一套协议：

```json
{
  "project": "项目名",
  "objective": "按 dependfix 规则处置仓库 X 的告警 ...",
  "acceptance": ["...可核验条款..."],
  "context_ref": "file:patrol/run/<run-id>.json",
  "priority": 0,
  "urgent": false,
  "importance": 0,
  "priority_reason": "patrol:...",
  "idempotency_key": "patrol:<owner/repo>:<source>:<fingerprint>",
  "max_attempts": 2,
  "deadline_minutes": 0
}
```

- **并发与排队**：使用 local-super-agent 现有槽位/项目并发与调度（当前文档：普通槽位 + 紧急预留槽，按 `urgent DESC, importance DESC, priority DESC, created_at ASC`；具体以本机运行配置为准）。不在本草案修改并发配置；Critical 走 `urgent=true` 且 `importance` 高、填写 `priority_reason`，数量多时自然排队；默认不依赖抢占，必要时再单独评估受控抢占。
- **幂等**：`local-super-agent` 的 `dispatch` 已有 `idempotency_key`（同一项目内唯一，重复调用返回已有任务）；采集端以稳定指纹生成 key 并写入 `dispatch_records`，同一告警/变化未结束时不重复派发。任务失败重试使用 `max_attempts` / 既有退避；永久错误与人工决策不无限重试。
- **上下文**：`context_ref` 指向本机只读快照/报告（建议经本机受控文件路径引用，不把 token 或私有漏洞正文塞进 prompt）；任务 `objective` 仅带必要摘要与固定规则，详情由项目会话按路径读取。
- **执行端**：项目会话继续 PDTFC+ 流程；依赖 / lockfile 修复调用 dependfix 现有修复引擎（`fix` / `fix-and-pr` / gate 等已有能力；不新造修复逻辑）；Code Scanning 与公开仓库 issue/PR 研判沿用各仓原规则。完成后通过 `report` 回报，采集端读取回执并在下次快照核对告警是否关闭。

### 3.2 严重级门槛与 waiver（草案）

| 严重级 | 处理策略 | waiver / 标记 | 阻塞与复核 |
|:--|:--|:--|:--|
| **Critical** | **必须立即修复**；`urgent=true`、紧急优先派发；不能排队等普通修复；可批量排队但不降级 | **完全禁止 waiver**（任何豁免文件、中心策略、环境变量、临时台账均不得豁免）；只能真正修复，或**有充分可复核证据的误报标记**（须保留证据、可审计；不得静默 dismiss/关闭） | 阻断/高优先；失联或无法修复须 `needs_human`，不得以 waiver 关闭 |
| **High** | 应修复；默认进入修复队列 | 仅「确实无修复方案」时可临时 waiver；**默认 60 天复核期/到期**，须带证据、维护人、到期复核；不得自动续期 | 未修复/到期前复核；无修复方案也要保留跟踪；不得用 High waiver 掩盖有修复版本的告警 |
| **Medium / Low** | 能修则修；修不了记录观察，不阻塞交付 | 不默认创建 waiver；确需记录按各仓现有低风险台账规则 | 不阻塞修复队列；可批量/低优先级派发；数量多时汇总 |
| **Unknown / 数据不足 / 源失败** | **不得当作无告警**；记为未扫描/待研判，重试或人工确认 | 禁止豁免/静默忽略 | 先补数据；失败原因与范围可追溯 |

- **统一口径**：以上门槛对 Dependabot 与 Code Scanning 同口径（Critical 永不豁免、High 仅无修复方案时可临时 waiver 且默认 60 天复核、Medium/Low 不阻塞）；Code Scanning `test-only observe` 不是 waiver。
- **与现有规范的关系**：dependfix v0.2 现有规范 `Critical 永不豁免`、High 180 天上限/30 天复审提醒与 `test-only observe` 边界不变；本草案的「High 默认 60 天复核期」是统一巡查策略的**待确认新参数**，实现前需单独明确与 `.github/dependfix-waivers.json` / `repo-v1` 字段的映射及迁移，不直接改现有代码或规则。`test-only observe` 仅是不阻断的 observe 语义，不等于 waiver；Critical 永不 observe。
- **误报标记**：Critical 的证据充分误报须有可复核依据（复现/配置/来源/版本证据、时间、确认人）；不写任何可解除 Critical 修复的普通 waiver；是否允许写入独立误报记录、是否需要人工二次确认列为待确认点。

## 4. issue / PR / 私有漏洞的边界

### 4.1 原始 OpenChamber 定时任务只读盘点（2026-12-31）

已只读检查本机 OpenChamber 项目 `scheduledTasks`（快照取自 `~/.config/openchamber/projects/*.json`；未读取/输出 token）：共 **13 个启用任务**（5 个项目）+ 2 个禁用审计任务（caomei-ui 月度深审、momei 月度深审）。原任务提示词带有时间闸门与占用检查；新方案不复制其业务语义，只收敛重复采集/派发。

| 项目 | 启用任务 | 周期（Asia/Shanghai） | 原任务职责摘要 | issue / PR / 私有漏洞边界摘要 |
|:--|:--|:--|:--|:--|
| caomei-auth | 阶段待办推进 | 每日 18:00 | 推进 `todo.md` 未阻塞原子条目，PDTFC+、Review Gate | 仅在阶段收口规划输入时读取 issue/PR/Actions；不作为日常 issue 处理任务 |
| caomei-auth | CI 失败巡检修复 | 每日 12:00 | 最近 24h CI 失败修复、漏洞报告研判、来源规则处理 open PR/issue | **明确包含私有漏洞报告 / security advisories**：`security-advisories`、Dependabot、Code Scanning、issue 线索；研判只写本地 `.session/security-triage`，禁止把报告内容写入 issue/PR/评论/远端；真漏洞先人工审查批准；Critical 必须修 |
| caomei-todo | 午间 CI 巡检修复 | 每日 12:00 | 最近 24h/HEAD CI 失败修复 | issue/PR **只巡检并报告**；外部来源不合并、不代改；不擅自改 backlog；上游 issue 只起草 |
| caomei-todo | 傍晚待办推进 | 每日 18:00 | 推进 `todo.md` 当前阶段 | 不主动处理 issue/PR |
| caomei-ui | Phase 待办推进 | 每日 18:00 | 推进 `todo.md` 当前阶段，UI 验证、Review Gate | 处理与本次改动直接相关的 issue/PR；跨仓 issue 只拟稿不提交 |
| caomei-ui | CI 与 Issue/PR 日巡检 | 每日 12:00 | CI 失败修复 + Issue/PR 日巡检 | 来源判定（OWNER/MEMBER/COLLABORATOR/机器人）；issue 默认调研，可信来源可登记 backlog；外部 issue 有证据才关闭；PR 审查后决定保留/关闭/合并；合并需可信 + 检查全绿 + Review Gate 等；dependabot patch/minor 走 Mergify |
| caomei-ui | 周审计（轻量 + 定向） | 每周五 13:00 | 安全 + UI 周审计 | 不处理 issue/PR；只审本周 diff 的敏感/UI 面 |
| dependfix | 午间 CI 与 PR 巡检修复 | 每日 12:00 | CI 失败修复 + PR/issue 处置 + 来源判定 | dependfix `github-collaboration.md`；外部 issue 只调研/反馈，可信 issue 只建议不改 backlog；PR 可信且 CI 绿可合并；dependabot/dependfix PR 优先 Mergify；评论去重；上游 issue 只起草 |
| dependfix | 傍晚待办推进 | 每日 18:00 | 推进 `todo.md` 未阻塞条目 | 阶段规划输入才读取 issue/PR；上游 issue 只起草 |
| dependfix | 午后 dependfix 扫描巡检修复 | 每日 13:00 | 通过 dependfix MCP 拉取平台最新 run/远程日志，研判问题 run，可修本仓缺陷、不可修登记 backlog | 不修改目标仓库、不代开 PR；issue/PR 仅作为 backlog/规划语境，不主动处理目标仓库 issue |
| momei | 每日待办推进 | 每日 18:00 | 推进 `todo.md` 当前阶段 | 收口/规划输入时读 issue/PR；不自行合并 PR；上游 issue 只起草 |
| momei | 每日 CI 与 issue/PR 修复 | 每日 12:00 | CI 失败修复 + issue/PR 处置 | 来源判定；OWNER issue 可评估写 backlog；外部 issue 核实后反馈，成立保留/不成立关闭；PR 无论来源都审查，合并需可信 + CI 全绿 + 非 draft + 改动简单；dependabot 走 Mergify；上游 issue 只起草 |
| momei | momei 周审计（安全 + UI） | 每周五 13:00 | 安全 + UI 周审计 | 不处理 issue/PR；只审本周 diff 与 UI 页面 |

> **原任务边界使用说明**：上表来自当前本机 OpenChamber `scheduledTasks` 原文只读快照；原提示词中「来源可信度」「合并/关闭门槛」「私有漏洞报告本地隔离」「上游 issue 只起草」「Review Gate」等规则继续作为 §4.2 的边界依据。未发现其它启用定时任务；若用户有本机其它任务或历史记录未进入上述快照，请提供后再补齐。首期新采集器不直接接管这些任务；原任务保持运行直到影子运行与用户确认。

### 4.2 新方案的 issue / PR / 私有漏洞边界

- **只评估与派发，不重写语义**：新系统可发现 issue/PR/私有漏洞元数据，生成**评估 / 研判 / 派发建议**；是否修复、是否合并/关闭、如何回复仍遵循原任务与各仓规范；首期甚至不默认派发 issue/PR 任务，先只读汇总与影子运行。
- **issue 边界（不是所有 issue 都要解决）**：
  - 默认只做只读调研与评估，不直接开工；需要修复时通过派发任务交给项目会话，以 `acceptance` 限定范围。
  - 对**迁移态 / 长期挂起 / 陈旧** issue（如 rss-impact-server 挂多年的 issue 且项目处于迁移状态）：只做简单评估、汇总或派发建议，**不默认引入新功能、不扩大重构**；只有用户确认或阻断性问题才进入修复。
  - 来源与关闭依据遵循原任务：不可信来源只读审查与反馈，关闭需可核对证据；外部 issue 进 backlog / 开工需 OWNER 审批（按项目原规范）。
- **PR 边界**：
  - 区分值得合并 / 应关闭 / 保留开放；原任务与 momei/dependfix 规范：先判来源与作者可信度，再审查 diff/检查/Review Gate；dependabot patch/minor 走 Mergify；不可信 PR 不合并、不 cherry-pick；简单机械修复可代做，复杂/行为/契约变更保留/另开 PR。
  - 新系统生成 PR 评估结论/派发建议，不自动合并、评论、关闭或绕过 Mergify/分支保护。
- **私有漏洞提交（private vulnerability reporting）边界**：
  - 当前原任务中 **caomei-auth 的每日 CI 任务明确包含** `security-advisories` 私有漏洞报告研判；其余任务原文未显式覆盖，后续是否扩展到全部公开仓库待用户确认。
  - 私有漏洞报告/安全公告内容**不得**写入 issue、PR、评论、远端分支或公开文档；研判只落本地受控记录（原 `.session/security-triage/<date>.md` 语义）；修复/披露/发布需人工审查批准；新采集器若后续接入只取必要元数据/受控存储，默认不进入公共日志与本机共享队列 prompt。
- **原始任务原文待确认清单**：若用户希望新方案改变上述边界（例如将 issue 自动修复范围扩大、将私有漏洞研判扩展到所有公开仓库、将 PR 自动合并策略变化），需明确授权并更新本草案；否则以原任务原文为准，不做语义扩张。

## 5. 仓库范围、只读盘点与候选清单

### 5.1 口径

- **Owner 范围**：个人账号 `CaoMeiYouRen`（User，id `40430746`）+ 组织 `dependfix`（Org，id `309489528`）；通过 `gh api user/orgs` 可发现的其它组织仅此 1 个，未来其它组织应可配置追加。快照未打印 token。
- **纳入条件**：`archived=false` 且最近一年内有更新（`max(updated_at, pushed_at) >= 2025-12-31T00:00:00Z`，UTC；`updated_at` 仅元数据变化、或仅近期 push 的记录在备注中标记，建议用户确认）；**公开与私有均可**。超过一年无更新视为太旧，不纳入且不派发修复（2026-12-30 已有项目因太旧放弃修复）。
- **处理范围**：
  - **公开仓库**：告警（Dependabot + Code Scanning）+ issue/PR 元数据 + 私有漏洞提交（按原任务边界；首期只告警，issue/PR/私有漏洞后续扩展）；
  - **私有仓库**：**仅 Dependabot alerts**；不采集 issue/PR/私有漏洞提交，不在私有仓库扩展 Code Scanning 巡查（如后续要扩展另确认）。
- **附加过滤（建议默认、待用户确认）**：`fork`、`disabled` 不作为修复候选（`fork` 不应由巡查器代修上游）；本次候选表不列 fork；排除统计单列。若用户要求字面纳入 fork，需单独确认。
- **排除原因**：`archived`（归档）、`old`（超过一年无更新）、`fork`/`disabled`（附加过滤）；私有仓库 ≠ 排除，但仅依赖告警处理。
- **快照方法**：`gh api --paginate "user/repos?affiliation=owner&visibility=all&per_page=100&sort=updated"` 与 `gh api --paginate "orgs/dependfix/repos?per_page=100&type=all"`，只读筛选；统计时点为 2026-12-31，结果均为**初步候选，需用户确认**。

### 5.2 统计

| Owner | 总数 | 候选-公开 | 候选-私有 | 排除-archived | 排除-old | 排除-fork（近一年公开） |
|:--|--:|--:|--:|--:|--:|--:|
| `CaoMeiYouRen`（user） | 503 | 64 | 5 | 41（公开 39 + 私有 2） | 260（公开非 fork 34 + 私有 14 + 公开 fork 212） | 133 |
| `dependfix`（org） | 1 | 1 | 0 | 0 | 0 | 0 |
| **合计** | **504** | **65** | **5** | **41** | **260** | **133** |

> 统计口径为优先级归类：private 先分候选/排除（私有 archived/old 计入排除），其余按 archived → old → fork → candidate 归类；`disabled` 仓库均为旧仓库并已落 `old` 或 `fork` 统计（近一年候选无 disabled）。候选总数 = 65 公开 + 5 私有 = **70**。

### 5.3 候选仓库清单（初步，需用户确认）

> 私有候选真实名称不写入公开草案；下表 `CaoMeiYouRen/<private-candidate-0N>` 为占位，完整私有清单在本机 gitignored `artifacts/security-patrol/2026-12-31-private-repo-candidates.md`（未入库）。

| 仓库 | owner 类型 | 可见性 | 处理范围 | 最近更新 / 最近 push（UTC） | 语言 | 备注 |
|:--|:--|:--|:--|:--|:--|:--|
| `CaoMeiYouRen/afdian-linker` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-12-22 / 2026-12-30 | TypeScript | — |
| `CaoMeiYouRen/auto-backup-database` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-10-31 / 2026-12-23 | TypeScript | — |
| `CaoMeiYouRen/auto-fix-github-security` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-03-29 / 2026-03-29 | — | — |
| `CaoMeiYouRen/auto_skland_signin` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-11-07 / 2025-05-02 | Python | 仅元数据更新 |
| `CaoMeiYouRen/better-bytes` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-10-31 / 2026-12-23 | TypeScript | — |
| `CaoMeiYouRen/caomei-auth` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-12-26 / 2026-12-30 | TypeScript | — |
| `CaoMeiYouRen/caomei-todo` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-12-06 / 2026-12-30 | TypeScript | — |
| `CaoMeiYouRen/caomei-ui` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-11-12 / 2026-12-30 | TypeScript | — |
| `CaoMeiYouRen/CaoMeiYouRen` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-10-21 / 2026-12-20 | JavaScript | — |
| `CaoMeiYouRen/caomeiyouren.github.io` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-10-31 / 2026-12-20 | JavaScript | — |
| `CaoMeiYouRen/chi-time-nlp-ts` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-10-31 / 2026-12-23 | TypeScript | — |
| `CaoMeiYouRen/cmyr-blog-v2` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-03-11 / 2024-09-14 | — | 仅元数据更新 |
| `CaoMeiYouRen/cmyr-sign` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-10-31 / 2026-12-29 | TypeScript | — |
| `CaoMeiYouRen/cmyr-skills-agents` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-11-08 / 2026-12-25 | JavaScript | — |
| `CaoMeiYouRen/cmyr-sponsor` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-10-31 / 2026-12-29 | TypeScript | — |
| `CaoMeiYouRen/cmyr-template-cli` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-11-01 / 2026-12-28 | TypeScript | — |
| `CaoMeiYouRen/commitlint-config-cmyr` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-10-31 / 2026-12-23 | TypeScript | — |
| `CaoMeiYouRen/cookie-cloudflare` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-11-01 / 2026-12-28 | TypeScript | — |
| `CaoMeiYouRen/cors-proxy-worker` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-07-25 / 2026-12-22 | TypeScript | — |
| `CaoMeiYouRen/csv-token-analytics` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-11-02 / 2026-12-05 | TypeScript | — |
| `CaoMeiYouRen/cz-conventional-changelog-cmyr` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-10-31 / 2026-12-23 | TypeScript | — |
| `CaoMeiYouRen/docker-builder` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-12-13 / 2026-12-29 | Shell | — |
| `CaoMeiYouRen/dockerhub-sync` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-11-11 / 2026-12-29 | TypeScript | — |
| `CaoMeiYouRen/electron-vite-template` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-11-10 / 2026-12-29 | Vue | — |
| `CaoMeiYouRen/eslint-config-cmyr` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-10-31 / 2026-12-24 | JavaScript | — |
| `CaoMeiYouRen/express-template` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-11-12 / 2026-12-24 | TypeScript | — |
| `CaoMeiYouRen/github-action-template` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-11-08 / 2026-12-28 | JavaScript | — |
| `CaoMeiYouRen/go-gin-template` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-08-20 / 2026-12-29 | Go | — |
| `CaoMeiYouRen/hexo-cloudflare-counter` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-10-31 / 2026-12-23 | TypeScript | — |
| `CaoMeiYouRen/hexo-custom-rss` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-08-10 / 2026-12-30 | TypeScript | — |
| `CaoMeiYouRen/hono-template` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-11-03 / 2026-12-23 | TypeScript | — |
| `CaoMeiYouRen/image-synth` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-07-25 / 2026-12-06 | TypeScript | — |
| `CaoMeiYouRen/koishi-plugin-adapter-wechaty` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-12-20 / 2026-12-20 | TypeScript | — |
| `CaoMeiYouRen/momei` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-12-17 / 2026-12-30 | TypeScript | — |
| `CaoMeiYouRen/nest-template` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-11-10 / 2026-12-29 | TypeScript | — |
| `CaoMeiYouRen/nuxt-latest-template` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-11-11 / 2026-12-29 | TypeScript | — |
| `CaoMeiYouRen/onebot-status-helper` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-10-31 / 2026-12-23 | TypeScript | — |
| `CaoMeiYouRen/picgo-plugin-optimization` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-10-31 / 2026-12-25 | TypeScript | — |
| `CaoMeiYouRen/push-all-in-cloud` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-12-17 / 2026-12-29 | TypeScript | — |
| `CaoMeiYouRen/push-all-in-one` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-12-18 / 2026-12-29 | TypeScript | — |
| `CaoMeiYouRen/python-flask-template` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-08-27 / 2026-11-16 | Python | — |
| `CaoMeiYouRen/react-vite-template` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-11-10 / 2026-12-27 | CSS | — |
| `CaoMeiYouRen/rss-image-download` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-10-31 / 2026-12-23 | TypeScript | — |
| `CaoMeiYouRen/rss-impact-next` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-12-21 / 2026-12-30 | TypeScript | — |
| `CaoMeiYouRen/rss-impact-server` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-12-26 / 2026-12-29 | TypeScript | — |
| `CaoMeiYouRen/rss-impact-web` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-11-01 / 2026-12-29 | TypeScript | — |
| `CaoMeiYouRen/rss-resources-download` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-11-07 / 2026-12-30 | TypeScript | — |
| `CaoMeiYouRen/rss-to-memos-sync` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-12-17 / 2026-12-25 | TypeScript | — |
| `CaoMeiYouRen/rsshub-never-die` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-12-30 / 2026-12-29 | TypeScript | — |
| `CaoMeiYouRen/semantic-release-cmyr-config` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-11-01 / 2026-12-24 | TypeScript | — |
| `CaoMeiYouRen/sharp-cloud-uploader` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-11-01 / 2026-12-23 | TypeScript | — |
| `CaoMeiYouRen/spring-boot-latest-template` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-12-23 / 2026-12-27 | Java | — |
| `CaoMeiYouRen/stylelint-config-cmyr` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-11-11 / 2026-12-25 | JavaScript | — |
| `CaoMeiYouRen/tauri-template` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-11-10 / 2026-12-29 | Kotlin | — |
| `CaoMeiYouRen/tinyfish-mcp` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-10-31 / 2026-12-25 | TypeScript | — |
| `CaoMeiYouRen/ts-template` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-11-09 / 2026-12-24 | JavaScript | — |
| `CaoMeiYouRen/tsdown-template` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-11-09 / 2026-12-29 | TypeScript | — |
| `CaoMeiYouRen/uni-vite2-template` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2025-11-30 / 2026-02-25 | SCSS | 近期 push / updated 旧 |
| `CaoMeiYouRen/unplugin-dynamic-import` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-07-25 / 2026-12-30 | TypeScript | — |
| `CaoMeiYouRen/video-tool` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-11-30 / 2026-11-30 | Python | — |
| `CaoMeiYouRen/vision-augment` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-10-31 / 2026-12-23 | Python | — |
| `CaoMeiYouRen/vite-latest-template` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-11-11 / 2026-12-29 | Vue | — |
| `CaoMeiYouRen/vite-plugin-swagger-typescript-api` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-10-28 / 2024-09-26 | JavaScript | 仅元数据更新 |
| `CaoMeiYouRen/vite2-vue2-template` | user | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-05-06 / 2026-07-26 | Vue | — |
| `CaoMeiYouRen/<private-candidate-01>` | user | private | 私有：仅 Dependabot alerts | 2026-10-08 / 2026-10-08 | TypeScript | — |
| `CaoMeiYouRen/<private-candidate-02>` | user | private | 私有：仅 Dependabot alerts | 2026-12-14 / 2026-12-14 | HTML | — |
| `CaoMeiYouRen/<private-candidate-03>` | user | private | 私有：仅 Dependabot alerts | 2026-12-29 / 2026-12-30 | TypeScript | — |
| `CaoMeiYouRen/<private-candidate-04>` | user | private | 私有：仅 Dependabot alerts | 2026-05-15 / 2026-05-15 | — | — |
| `CaoMeiYouRen/<private-candidate-05>` | user | private | 私有：仅 Dependabot alerts | 2026-02-16 / 2026-02-16 | TypeScript | — |
| `dependfix/dependfix` | org | public | 公开：告警 + issue/PR/私有漏洞（后续扩展） | 2026-11-12 / 2026-12-30 | TypeScript | — |

### 5.4 排除清单（概要）

- **archived（41）**：公开 39 个 + 私有 2 个（名称不写入公开稿，见本机私有清单）。公开归档：`safe-json-type-plugin-objectid`、`react-template`、`rollup-template`、`shirakami-haruka-button`、`cmyr-error-collection`、`remove-node_modules`、`tsup-template`、`rss-zero`、`uni-template`、`spring-boot-template`、`webpack-template`、`nuxt-template`、`safe-json-type`、`safe-json-type-plugins`、`vite-plugin-fast-cdn-import`、`auto-release-template`、`koa2-template`、`electron-vue-template`、`polyfill-service`、`rsshub-sync`、`vue3-template`、`react16-template`、`vue-template`、`vite3-template`、`vite2-template`、`shirakami-haruka-button-ssr`、`rss-to-dingtalk`、`bili-dynamic-forward`、`node-cq-robot`、`node-coolq-robot`、`server-chan`、`server-chan-turbo`、`ts-dingtalk-robot`、`simple-vue-webpack`、`simple-web-server`、`funny-catch-error`、`super-search-hub`、`node-short-url`、`vite-template`（均 `CaoMeiYouRen/` 前缀，省略重复前缀）。
- **old（>365 天无更新，260）**：公开非 fork 34 个：`mourning-mode`、`download-start-dash`、`wechat-official-helper`、`push-all-in-one-action`、`ns-import`、`hexo-banner`、`r2-image-uploader`、`cookie-cloud-to-env`、`screen-cloud-function`、`avue-types`、`push-all-in-ws`、`auto-daily-check-in`、`google-reader-api`、`image-video-audio-download-acceleration-script`、`typeorm-pg-test`、`changelog-test`、`v2ex_checkin`、`alpine-nodejs-minimize`、`docker-minimize`、`koishi-plugin-cmyr-bot`、`alpine-nodejs-mongodb-tools`、`alpine-nodejs`、`genshin-relation-graph`、`auto-change-file-name`、`cmyr-find-replace`、`image-hosting-01`、`custom-push-notice-action`、`push-all-in-one-action-test`、`g-signin`、`node-test`、`nuxt-cli`、`all-deps`、`bv2av`、`myCode`；私有 14 个（名称不写入公开稿，见本机私有清单）；其余 212 个为公开 fork（未逐一列名）。
- **fork（近一年公开 133，附加建议排除）**：包括大量上游镜像/复用仓库；若按字面「所属 + 公开 + 未归档 + 近一年更新」必须纳入，需用户确认后再补入候选表。旧 fork 已计入 `old` 统计。
- **私有仓库名隔离**：dependfix 为公开仓库，本草案不写入私有仓库真实名称；5 个私有候选以 `<private-candidate-0N>` 占位（对应原仓库名、日期与处理范围另存本机 gitignored 清单 `artifacts/security-patrol/2026-12-31-private-repo-candidates.md`，不入库、不 push）。若后续需要将私有清单提交到私有分支/私有文档，须用户单独确认。

## 6. 迁移与上线步骤（草案，未执行）

1. **影子运行核对**：启用新的单一定时采集器，只读拉取快照与生成派发建议；不派发修复、不改任何原定时任务、不改 OpenChamber/local-super-agent 配置；与原 13 个定时任务输出逐项核对（覆盖告警、仓库范围、issue/PR/私有漏洞边界、失败口径）。
2. **关闭各仓重复 schedule（仅留手动）**：用户确认影子结果后，逐个关闭各仓重复的 12:00 / 13:00 定时任务（保留手动触发与必要任务），保留 local-super-agent 派发排队/槽位；**不在本轮执行**。
3. **启用 local-super-agent 排队派发**：采集器接入既有 `dispatch`，先小范围（例如非生产/低风险仓库 + 人工确认）验证幂等/优先级/重试/回执，再扩大范围；Critical 走紧急通道，High/Medium 队列化。
4. **后续扩展**：先告警采集/修复派发稳定后，再扩展 issue/PR 元数据与私有漏洞提交流程（仅评估/派发，沿用原任务边界）；扩展前重新进行安全与用户确认。

## 7. 待用户确认点

| 编号 | 待确认项 | 草案建议 / 默认 | 影响 |
|:--|:--|:--|:--|
| Q1 | 采集脚本落点与运行方式：dependfix 版本化脚本 + 本机配置/状态，还是本机脚本一份？ | 倾向 dependfix 版本化（可测试/可复现），状态在本机；首期仅 OpenChamber 单一定时任务 | 影响代码归属、版本升级与回滚 |
| Q2 | 凭据范围：一份什么凭据（GitHub App / fine-grained PAT / gh auth）？是否覆盖私有仓库、后续 security advisories/issues/PR 只读权限？ | 一份最小权限只读凭据；首期只读 Dependabot + Code Scanning + metadata；扩展权限另行确认 | 私有仓库/私有漏洞数据访问与最小权限边界 |
| Q3 | 本机状态存储：SQLite 路径、保留期限、是否加密/权限、私有漏洞元数据是否进入同一库？ | SQLite 本机 0600；私有敏感内容首期不采集，后续单独隔离 | 运维、隐私、清理与备份 |
| Q4 | 原任务原文边界：已捕获 13 enabled + 2 disabled；是否有本机其它 schedule/历史记录未在快照中？ | 以已捕获原文为准；用户补充其它任务后追加 | 防止漏掉 issue/PR/私漏语义 |
| Q5 | 派发字段/项目映射：`owner/repo` 到 local-super-agent project 的映射由谁维护？`deadline_minutes`、`max_attempts`、优先级/重要度默认值？ | 只派发已注册项目；映射表配置化；Critical urgent、High 高重要度、Medium/Low 低优先级；具体值待确认 | 队列顺序、失败重试与人工可见性 |
| Q6 | 首期是否只做告警采集（不派发修复），以及是否先只对公开仓库影子运行？ | **建议先只做告警采集影子运行**；确认后启用派发，再扩展私有仓库/issue/PR/私有漏洞 | 降低误派发与敏感信息暴露风险 |
| Q7 | High 临时 waiver 60 天复核期如何与现行 `.github/dependfix-waivers.json` v0.2（180 天上限/30 天提醒）对齐？ | 本草案建议新巡逻策略默认 60 天复核/到期；实现前单独确认字段映射与现有台账迁移，不直接改现有代码 | 政策一致性与既有台账兼容 |
| Q8 | 私有仓库清单是否仅保留在本机 gitignored 清单，还是需要提交到私有分支 / 私有文档？ | **当前已拆分**：公开草案仅用 `<private-candidate-0N>` 占位，真实私有名在本机 gitignored `artifacts/security-patrol/2026-12-31-private-repo-candidates.md`；不提交公开仓 | 私有项目信息保护 |
| Q9 | fork/disabled 是否纳入候选？ | 建议默认不纳入（本草案候选表已排除）；若按字面纳入，需追加 133 个近一年 fork | 候选规模与上游镜像处理范围 |

## 8. 未决 / 风险

- 尚未实现采集器/状态 schema/派发接线；本文件不代表实现授权，也不改变现有 13 个 OpenChamber 定时任务或任何配置。
- 原任务中 caomei-auth 含私有漏洞研判，其余项目是否扩展该能力待确认；私有漏洞内容不得进入公开日志/队列 prompt。
- Critical 证据充分误报标记的审批载体、High 60 天 waive 的落地格式与审批人未定；现有 v0.2 规范及 gate 语义保持不变。
- 首次影子运行需验证 GitHub API 分页/限流/部分仓库权限失败；`updated_at` 与 `pushed_at` 的「最近一年更新」口径需用户确认（3 个仅元数据更新、1 个近期 push 但 updated 旧已标记）。
- 候选清单仅为 2026-12-31 只读快照，后续仓库新增/归档/可见性变化需重新盘点；不在本任务内修改任何 GitHub 状态。
