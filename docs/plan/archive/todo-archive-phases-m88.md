# M88 平台反馈可信收口（F2 + F3）（2026-12-26 立项 / 2026-12-29 归档）

> **归档**：2026-12-29（按 [规划规范 §1.1 阶段切换闸门](../../standards/planning.md#_1-1-硬性约束) 与 [§4 阶段归档流程](../../standards/planning.md#_4-阶段归档流程) 执行）。阶段正文自 `todo.md` 迁出；原文保留，相对链接按 `archive/` 目录改指（`../design/*` → `../../design/*`）。
>
> **阶段定位**：用户 2026-12-26 决策卡 `dec_b7636f08` 选择方案 A，立项 **M88 平台反馈可信收口（F2 + F3）**；2 个原子（M88.1 F2 告警状态探测与报告口径校正 / M88.2 F3 长耗时验证预算与超时披露）+ 既有 F1 运行时声明本地交付（7 提交）。用户 2026-12-29 裁定归档 M88 并推进 S1（S1 另行实现，S2 未授权）。
>
> **收口结论**：**2/2 原子完成**——M88.1 F2（`a60cae74` + `32a77a15`，审计 `e6a7ba72` / 文案修正 `5040479f`）、M88.2 F3（`38a175fa` + `2c066bbd` + `399678b9` + `85ea6108`，文档/登记 `dce8e21e`）；F1（7 提交 `d4d55f7e`..`3dfd111f`）与上述提交已随 2026-12-26 push `dce8e21e` 进入 `origin/master`，并在随后 `4240955b` push 上通过完整 Test（Coverage/Test/Visual/E2E）、CodeQL ×2、Pages 与 Publish Docker Image（platform / sandbox / sandbox-full 双架构，Docker Hub / GHCR / ACR 跨 registry digest 一致）。
>
> **审计与验证**：F2 code-reviewer + security-guardian R1→R2 Pass（0 blocker）；F3 core+engine / platform / docs 三路并发 R1→R2 Pass（0 blocker）；全量 vitest 7567 / 7595 passed、coverage 89.98%/84%/90.67%/90.13%（排除本机 Node engines 环境用例）、定向测试、Chromium e2e、视觉回归 38×2、typecheck、root/platform lint、build、gates:docs 23 项；F1 Review Gate code-reviewer/security Pass。详见 `artifacts/review-gate/` 与 §M88.1/§M88.2 执行记录。
>
> **残余**：S1 已由用户 2026-12-29 裁定推进并在独立批次实现（见 [S1 实证](../../design/governance/2026-12-29-s1-waiver-report.md)）；S2 未授权未实施；M87.3 rootless / M87.1 self-scan 外部复验维持 blocked；issue #331 已于 2027-01-02 由所有者豁免 n=1 后关闭（completed）；`§5.9` / 豁免 v0.1 边界与旧格式发布路径待用户裁定；M88.2 真实 rss-impact-server / self-scan 平台 run 未复验、历史 run 不回填、quick-verify / 安装复检命令级超时仅日志、logs-export 归因摘要无超时明细；F1 候选已推送但真实仓复验为可选外部条件。详见 backlog「M88 归档残余（2026-12-29 登记）」。

## 阶段内容（迁出原文）

## 当前阶段：M88 平台反馈可信收口（F2 + F3）（2026-12-26 用户裁定方案 A 立项）

> **口径说明**：用户 2026-12-26 决策卡 `dec_b7636f08` 选择 **方案 A：F2+F3 → S1/S2**（见 [2026-12-26 规划评估 §6](../../design/governance/2026-12-26-next-stage-planning.md#_6-用户裁定登记-2026-12-26)）。按规划规范上收 F2 / F3 为 M88 当前阶段原子；**S1 只读豁免报告与 S2 只读 gate 均留待后续阶段另立项**（S2 受 `security.md §5.9` / v0.1 边界 / Code Scanning / 旧格式发布路径前置，本轮不实施；S1 可在 F2/F3 后先行）。保留既有 F1 本地 7 提交与规划 / 审计本地提交，不 push / 不发布 / 不触发 release / 不打 tag。
>
> **阶段优先级**：P2（F2 / F3 均为 P2）。
>
> **目标**：消除平台告警「未开启」误报（区分未配置 / token 权限 / 实际未开启 / 历史快照并展示探测时间与来源）并披露长耗时 / 超时验证命令、耗时与预算缺口；不代改目标仓库、不操作 GitHub 告警、不提高全局默认预算/门禁。
>
> **来源**：用户 2026-12-26 决策卡 `dec_b7636f08` 方案 A；[2026-12-26 规划评估](../../design/governance/2026-12-26-next-stage-planning.md) §2.2 F2/F3；[平台侧反馈登记](../../design/governance/2026-12-22-platform-side-feedback.md) §2.3（express-template 告警状态）/ §2.4（rss-impact-server 超时）；12-26 巡检 self-scan 超时样本。
>
> **规划输入（2026-12-26）**：`master` 工作区干净；本地 HEAD `ed194d6f`，`origin/master = 65849458`（本地领先 11 提交，未 push；含 F1 7 提交 `65849458..3dfd111f`、巡检登记 `bd396d06`、规划评估 `28cc5e41`、周期审计 `895b2264`、审计基线修正 `ed194d6f`）；open 告警 0；open issue #331；open PR #357；候选池上收前 8 项 / 待上收 0（F2/F3 上收后剩余 6 项）；M87 已归档；F1 已完成本地（未 push）。
>
> **§3.4 交叉核验（2026-12-26 实测）**：
> ① 归档扫描：按规范 pattern `rg -n "已闭环|不计入本批|不计入 M\d+|ahead=0.*已推" docs/plan/todo-archive.md docs/plan/archive/todo-archive-phases-m8*.md` 核验最近阶段，相关命中无 F2/F3 同题闭环；另按主题词 `rg -n "告警状态探测|ALERTS_DISABLED|长耗时仓库验证预算|超时披露" docs/plan/todo-archive.md docs/plan/archive/todo-archive-phases-m8*.md` → 0 命中（候选仅存 backlog 评估记录）。
> ② git log 核验：`git log --all --oneline --grep="告警状态探测\|长耗时仓库验证\|F2\|F3"` 仅命中规划评估 / 候选登记 / 历史无关 F2 文档编号；`git log --oneline -8 -- packages/engine/src/github/errors.ts packages/engine/src/app/repo-alerts.ts packages/engine/src/app/token-hints.ts apps/platform/server/services/view/runs.ts` 无 F2/F3 实现提交。
> ③ 代码 anchor 核对：`packages/engine/src/github/errors.ts:39` 仍按 403 文案归 `ALERTS_DISABLED`；`packages/engine/src/app/repo-alerts.ts:152-163` 仍把未启用文案直写日志 / `alertsDisabled`；`packages/engine/src/app/token-hints.ts:51-63` 仍提示「非 token 权限问题」；`apps/platform/server/services/run-failure-classify.ts:187` 只有 `execution_timeout` 映射，无长耗时 / 预算披露字段；`apps/platform/server/services/view/runs.ts` 未展示告警探测或长耗时证据。候选未落地。
> ④ 决策前提一致：用户方案 A 明确 F2/F3 先行、S1/S2 后续；F1 本地已交付未 push；无「参考 NNN 实施」类矛盾前提。
> ⑤ backlog 同步：F2 / F3 从 `候选评估中` 移出并登记 M88（候选池 8 → 6）；F1 候选保留并标注本地已实现待推送/验收；S1/S2 保留后续候选；不改发布 / 豁免边界。
>
> **容量基线（逐原子交付物求和，规划估算；行数口径 = 新增行 insertions；测量方 = 规划角色，执行期以 `git diff --shortstat` 校准）**：阶段合计 **4-6 commits / 8-13 files / 300-650 行**；逐原子 commits 2-3 + 2-3、files 4-7 + 4-6、行数 150-350 + 150-300。**类型**：🛠️🧪 F2 + 🛠️📚 F3（UI 证据按 §2.6）。
>
> **用户可达性判定（规划规范 §2.6）**：F2 为 **UI**（运行详情 / 报告新增告警状态四态、探测时间与来源、历史快照边界；验收下限：入口与权限可见、主路径、空态 / 历史 / 未知错误态、e2e / 浏览器证据，仅接口单测不算可用）；F3 为 **UI**（运行详情 / 报告新增长耗时 / 超时命令、耗时、预算 / 上限、摘要与可选仓库级配置展示；验收下限：入口位置与权限可见性、主路径、空态 / 超时错误态、e2e / 浏览器证据）。
>
> **执行顺序与首切片**：首切片 = **M88.1 F2 告警状态探测与报告口径校正**；M88.2 F3 长耗时验证预算与超时披露在其后（预算不足时先完整交付 M88.1 并在回执说明 F3 未开始）。前置无外部阻塞；真实 express-template / rss-impact-server 复验为可选外部条件，未取得时以合成 fixture 回放并标未验证。
>
> **已决决策（用户 2026-12-26）**：选择方案 A（F2+F3 → S1/S2）；M88 仅承接 F2 + F3；不实施 S2；不改 §5.9 / 豁免 v0.1 政策边界；不改告警处置 / 不 dismiss 告警。
>
> **D 阶段默认决策点（执行时确认或调整并留痕）**：
> - D25（F2）：探测只读（Dependabot 403 后以只读状态端点复核；无 token / 403 权限 / 实际未开启 / 未知 / 历史快照分别记录），日志与报告不得把权限或历史快照写成「未开启」，不调用写告警 API；不改目标仓库设置。
> - D26（F3）：长耗时 / 超时命令与预算缺口写入引擎摘要 / 平台运行详情；可选仓库级超时配置默认值不变；超时不并入 `pre-existing` 豁免，不改全局 30 分钟默认上限。
>
> **前置 / 风险**：
> - F2：GitHub 403「disabled」文案可能覆盖权限问题 → 仅以探测端点结果 + 探测时间 / 来源联合判定，不能确定的标 `unknown` / 历史快照；旧 run 不启用导致永久覆盖新结论 → 历史快照按旧 run 时间 / 来源显式展示；不修改 GitHub 告警状态。
> - F3：放宽预算可能增加资源占用 / 影响并发 → 默认仅披露、配置需显式 opt-in 且默认值不变；长耗时命令文本需截断 / 脱敏避免日志放大；不把超时标为 pre-existing 可豁免。
>
### 进度总览

| 大条目 | 小条目 | 状态 | 提交 | 审计 | 容量 |
|:--|:--|:--|:--|:--|:--|
| M88.1 F2 告警状态探测与报告口径校正 | — | [x] 完成 | `a60cae74` + `32a77a15` | code-reviewer + security-guardian Pass（R1→R2，0 blocker） | 2 code commits / 18 files / +637−65（+ docs） |
| M88.2 F3 长耗时验证预算与超时披露 | — | [x] 完成 | `38a175fa` + `2c066bbd` + `399678b9` + `85ea6108` | code-reviewer 三路并发 Pass（R1→R2，0 blocker；docs R1 Pass） | 4 code commits / 33 files / +1718−78（+ docs） |

> **规划记录（2026-12-26）**：用户裁定方案 A；上收 F2 / F3 为 M88；S1/S2 留待后续阶段，不改 §5.9 / 豁免 v0.1 与告警处置边界；执行记录与审计结果执行期回填。

### M88.1 F2 告警状态探测与报告口径校正（P2 🛠️🧪）

- **目标**：平台区分「未配置 / token 权限 403 / 实际未开启 / 历史快照」等告警状态，报告 / run 详情展示探测时间与来源；消除 express-template 旧「未开启 / 非 token 权限问题」误报，未知不写成未开启。
- **优先级**：P2。
- **范围**：`packages/core/src/report/types.ts` / `markdown-generator.ts`（告警状态 / 探测元数据报告输出）、`packages/engine/src/github/errors.ts` / `errors` 探测、`packages/engine/src/app/repo-alerts.ts` / `token-hints.ts`（403 / 未启用分流与日志）、`apps/platform/server/utils/run-summary-snapshot.ts` / `services/view/runs.ts` / `app/components/run-detail-dialog.vue`（或抽取组件）/ i18n（run 详情展示四态 / 探测时间 / 来源 / 历史快照）、对应单测 / 夹具 / e2e。不改目标仓库 / GitHub 告警 / 认证权限 / `§5.9` / 豁免 v0.1。
- **验收标准**：
  - AC1：四态矩阵（未配置 / token 权限 403 / 实际未开启 / 历史快照，另含 enabled / unknown）与 403 文案 / 探测时间 / 探测来源单测和合成 fixture 通过；无法确认时不写「未开启」。
  - AC2：express-template 旧 run / 合成回放不再输出「未开启 / 非 token 权限问题」定论，历史记录明确标历史快照，探测 api 只读且不修改仓库设置、不 dismiss / 忽略告警。
  - AC3：运行详情 / 报告展示状态、探测时间、来源与边界（旧数据/未知态可读）；UI 验收含入口与权限可见、主路径、空态 / 错误态与 Chromium e2e 或浏览器证据；`lint:check` / `typecheck` / 定向测试 / `gates:docs` 通过。
- **不做什么**：不修改 GitHub 告警状态（不 dismiss / 不忽略 / 不开设置）；不改 `security.md §5.9` / 豁免 v0.1 政策边界；不改凭据权限模型 / 认证守卫；不代改 express-template 或其他目标仓库；不把历史 403 当当前结论。
- **依赖**：`packages/engine/src/github/errors.ts`、`repo-alerts.ts`、`token-hints.ts`；`packages/core/src/report/types.ts`；平台 run summary / run detail / i18n；[平台侧反馈 §2.3](../../design/governance/2026-12-22-platform-side-feedback.md)；express-template 旧 run `68a1d3a26d8013d3` 与 12-25 新 run `68aad6c2dac013c6` 证据；GitHub API 只读复核可选。
- **交付物**：2-3 commits / 4-7 files / 150-350 行；commit 1 语义 / 探测 + 报告字段 / Markdown（`packages/core/src/report/*`、`packages/engine/src/github/alerts-status.ts` / `app/repo-alerts.ts` / `app/result-assembly.ts` + 单测）；commit 2 平台快照 / 运行详情 UI / i18n / e2e（`apps/platform/server/utils/run-summary-snapshot.ts`、`run-detail-dialog.vue` 或新组件、locale、e2e）+ 文档同步（`docs/design/governance/2026-12-26-f2-alert-status.md` 或平台侧反馈登记）。
- **风险与缓解措施**：403 文案可能掩盖 token 权限问题 → 只读探测结果 + 状态矩阵 + 未知 / 权限显式标识，不猜；旧 run 状态覆盖新结论 → 探测时间 / 来源与历史快照标签；需大改 UI / 持久化 → 先收口结构化摘要与只读展示，不引入越权写操作。
- **执行记录（2026-12-26）**：`a60cae74`（core/engine 只读探测与报告状态字段）+ `32a77a15`（platform summary / 运行详情与仓库历史 UI / i18n / e2e）；全量 `vitest run` 535 passed files / 7567 passed / 11 skipped，`test:coverage` exit 0（Statements 89.96% / Branches 83.94% / Functions 90.63% / Lines 90.11%），定向 5 files 103 passed，Chromium e2e `alerts-sidebar` 8 passed，`typecheck` / root `lint:check` / platform `lint:check` / platform `build` / `gates:docs` 23 项通过。独立 code-reviewer + security-guardian R1 Reject（仅缺全量/覆盖率证据）→ R2 Pass（0 blocker），安全结论通过；review 记录 `artifacts/review-gate/2026-12-26-f2-alert-status.md`。**规模校准**：代码/UI 实际 2 commits / 18 files / +637−65（超出规划 4-7 files / 150-350 行估算），因跨 core+engine+platform、报告/平台双入口与测试/样式必要范围；文档另计（见本提交批次）。

### M88.2 F3 长耗时验证预算与超时披露（P2 🛠️📚）

- **目标**：报告 / run 详情显式披露长耗时 / 超时验证命令、耗时、预算 / 上限缺口与归因；评估可选仓库级超时 / 跳过配置（默认值不变）；超时不并入 `pre-existing` 豁免。
- **优先级**：P2。
- **范围**：引擎验证 / 超时结果与 `RunResult` / summary / Markdown 报告字段（命令、耗时、上限、是否超时、预算缺口）、平台 `run-summary-snapshot.ts` / `view/runs.ts` / run 详情 / i18n 展示；如评估可选仓库级配置则仅加默认不变的正负例与字段，不改全局默认 30 分钟上限；对应单测 / 夹具 / e2e。不改 rss-impact-server / self-scan / 其他目标仓库。
- **验收标准**：
  - AC1：rss-impact-server（12-19/20/22）与 self-scan 12-26（`831091ms` 超时）合成样本回放显示超时命令、耗时、上限 / 预算缺口与摘要，不静默空 summary。
  - AC2：可选仓库级配置（若实现）正负例通过且默认行为 / 全局超时不变；超时不生成「预存失败可豁免」结论、不误归因为目标仓库配置。
  - AC3：报告 / 运行详情入口位置与权限可见性、主路径阅读、空态 / 超时错误态与 Chromium e2e 或浏览器证据（§2.6 UI 下限）；`lint:check` / `typecheck` / 定向测试 / `gates:docs` 通过。
- **不做什么**：不改全局 30 分钟默认上限；不代改 rss-impact-server / self-scan / 其他目标仓库；不把超时并入 `pre-existing` 豁免；不做无授权的发布 / 推送 / 变更告警状态。
- **依赖**：平台报告 / run 详情 / 执行器超时配置；rss-impact-server 三次超时证据与 self-scan 12-26 超时样本；目标仓库项目侧根因核实不阻塞（不得编造）。
- **交付物**：2-3 commits / 4-6 files / 150-300 行；commit 1 引擎摘要 / 报告超时披露（`packages/core/src/report/*`、验证结果 / summary 字段 + 单测）；commit 2 平台快照 / 运行详情 UI / i18n / e2e + 文档同步（`docs/design/governance/2026-12-26-f3-long-running.md` 或平台侧反馈登记）。
- **风险与缓解措施**：放宽预算增加资源占用 → 默认不变、只做披露 / 显式 opt-in；与既有失败归因混淆 → 保留 `environment-limited` 不豁免；命令文本过长或含敏感路径 → 截断 / 脱敏并保留最大长度限制。
- **执行记录（2026-12-26）**：`38a175fa`（core 报告契约与段落）+ `2c066bbd`（engine 超时采集 / `[verify]` 日志 / 环境受限不豁免）+ `399678b9`（platform 摘要合成 / 编排执行窗口时间 / fixtures）+ `85ea6108`（platform UI / i18n / e2e）。审计按模块三路并发（core+engine / platform / docs，standard）：R1 core+engine Reject（RG-B01 install-probe 日志误把命令文本当 repo，平台解析失配）→ 修复 + 回归用例 → R2 Pass（0 blocker）；R1 platform Reject（RG-B01 运行级取消后仍写 finished 行 / sandbox JSON 日志行未被解析致真实 execution_timeout 无法定位命令，另 RG-W01~W05）→ 修复（引擎 abort 不写 finished、JSON 日志解包、`[verify]` 正则兼容 repo 空白、命令 500 字符截断、执行窗口 startedAt / finishedAt、malformed 记录过滤、viewer e2e、fixtures `superRefine`、`<h5>` 标题）→ R2 Pass（0 blocker / 0 warning）；docs R1 Pass（W01~W04 已修）→ R2 Pass。review 记录 `artifacts/review-gate/2026-12-26-f3-long-running-{core-engine,platform,docs}.md`。验证：`lint:check` root / platform exit 0（0 error / 8 warnings）、`lint:css:check` exit 0、`typecheck` 7 项目 Done、`pnpm -r build` exit 0、`gates:docs` 23 项通过、`i18n:audit:missing` 0、定向 26 files 480 passed、Chromium e2e 3 passed（run-long-running case 13 / viewer + alerts-sidebar 详情）、全量 `pnpm test` 7595 passed / 11 skipped（唯一失败 `check-node-engines.test.mjs` 为本机 Node 26.13.1 不满足 engines ^26.15.0 的环境既有问题，非本次改动）、coverage（排除该环境用例）exit 0（Statements 89.98% / Branches 84% / Functions 90.67% / Lines 90.13%）。**规模校准**：代码 4 commits / 33 files / +1718−78（超出规划 2-3 commits / 4-6 files / 150-300 行），因跨 core+engine+platform 三模块、报告与平台双入口、执行日志契约、UI 与 e2e 测试面；审计 R1 阻塞修复后按「core / engine / platform server / platform UI」拆 4 个可独立编译代码提交，文档另计（见本提交批次）。残余：真实 rss-impact-server / self-scan 平台 run 未复验（合成样本回放；历史样本无 timeoutMs / `[verify]` 日志按建模值）；历史 run 不回填；quick-verify / 安装复检超时仅日志不进 summary records；logs-export 归因摘要暂不带超时明细（审计建议留后续）。
