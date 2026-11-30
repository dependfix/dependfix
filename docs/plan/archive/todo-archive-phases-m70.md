# M70 交付回环与候选池治理（2026-11-28 规划 / 2026-11-30 归档）

> **归档**：2026-11-30（阶段正文自 `todo.md` 迁出；改写仅限「进度总览」的提交 / 容量 / 审计 / 状态四类列与表下注记按终态回填，以及分片内相对链接按新目录重算，其余正文未改）。
>
> **阶段定位**：把「失败 PR 只能人工重试」「安装探针逐包串行导致耗时」「候选池无统一排序口径」「候选池逼近字符预算」四处治理 / 成本缺口收敛，使交付回环可自动重试、验证成本可收敛、候选池排序与容量都可机检。
>
> **收口结论**：M70.1 / M70.2 / M70.3 / M70.4 四原子全部闭环。阶段窗口首父链 **45 commits**（`53fc3cf2^..731f4380`，2026-11-30 实测）；分解：规划 2（`53fc3cf2` / `0a5b447f`）+ M70.4 2（`62c49d19` / `c3b382e0`）+ M70.3 4（`e2727b15` / `f4bf3040` / `b4b7367e` / `000cbd05`）+ M70.2 8（`a7e3c057`..`8e151b7e`）+ M70.1 28（`addef079`..`dfc1294c`，含 2 次 Revert 及其回滚对象与审计返工）+ 归档基线复测 1（`731f4380`），合计 45。唯一 diff **48 文件 / +3681 −398**（`git diff --shortstat 53fc3cf2^..731f4380`；apps 21 / packages 14 / docs 11 / scripts 2）；规划容量 10-14 commits / 18-27 files / 900-1,550 行——commits ≈3.2x、文件 ≈1.8x、行数 ≈2.6-4.5x（含删除口径：4,079 ÷ 1,550 / 900），超出来源：M70.1 的 A/B1a/B1b 切片与审计返工、M70.2 的页面拆分 / e2e / i18n / 视觉基线、M70.3 的机检脚本与负向用例。窗口外另有 19 个提交（18 个 Dependabot 升级 + 1 个人工适配修复），不计入本阶段。Review Gate：M70.1 A 段 quick R1 Reject → R2 Pass、B1a quick Pass、B1b-2 Reject（回滚 `516d4d54`）、B1b-4 standard R1 Pass（5W 收口）→ quick R2 Pass；M70.2 standard R1 Reject（RG-B01 提交态自洽）→ quick R2 Pass（3W）；M70.3 standard R1 Reject（RG-B01）→ quick R2 Pass（2W / 2S）；M70.4 quick R1 / R2 / R3 Reject → R4 Pass。
>
> **残余**：M70.1 ① 合批仅覆盖常规分组路径（版本化 overrides 与成员升级为既有独立实现）② 组内混合可批 / 不可批时多一次组级验证 ③ 未按 cold / warm 分列安装读数 ④ `dependency-fixer-records.md` 40,557 字符进入健康上限 warning；M70.2 ① 同步队列模式重试仍有并发窗口（无锁，多副本需分布式锁）② 配额审计写失败可能少计一次（`console.error` 留痕）③ 仅平台创建（有来源 run）的 PR 可重试（`NO_SOURCE_RUN`）④ 配额查询无时间窗 ⑤ 前后端可重试结论集合双份定义 ⑥ 视觉基线仅 light ⑦ 容量超计划（25 files / +1100 −45）；M70.3 ② 部分候选「可复算依据」仅文字描述（待候选批量复评）③ 机检只识别 `- **` 粗体行形态；M70.4 ② 当前 9 条候选均活跃、无历史指针可压 ③ 预算口径未调整。落点：材料性边界登记 [backlog.md](../backlog.md) 的「M70 阶段残余」，其余见本分片各条目「残余」段。

## 当前阶段：M70 交付回环与候选池治理（2026-11-28 规划）

> **目标**：把「失败 PR 只能人工重试」「安装探针逐包串行导致耗时」「候选池无统一排序口径」「候选池逼近字符预算」四处治理 / 成本缺口收敛，使交付回环可自动重试、验证成本可收敛、候选池排序与容量都可机检。
>
> **来源**：M69 归档后按 `backlog.md` 既有优先级上收 4 条候选（P2 🚀 / P2 🛠️ / P2 📚 / P3 📚）：PR 回环有界重试（2026-10-30 M51.3 用户裁定延后）、升级探针合批与门禁回滚粒度联动（2026-10-19 M46.3 收口登记）、backlog 候选池双轴评分（2026-11-26 issue #284 研判登记）、backlog 容量治理（2026-11-21 issue #269 研判登记）。用户 2026-11-28 指令「M69 归档后从 backlog 规划并立项下一阶段」，故无需独立启动决策；M68 遗留发布窗口取证与 dependabot 迁移保持 backlog 登记，不纳入本阶段。
>
> **§3.4 五步交叉核验（2026-11-28 实测；已有实现只列缺口，不重复上收）**：
> ① 归档扫描：`探针合批|双轴评分|FeedbackRetryDispatcher|容量治理` 于 `docs/plan/archive/` + `todo-archive.md` 命中 4 篇分片（M39-M48 / M45 / M46 / archive-log），均为**前置设计或登记**（M46.3 回滚粒度、M51.3 PR 回环设计），无四条的原子闭环记录；
> ② `git log --all --grep`：`08f0f4fc`（平台 PR 回环反馈设计 M51.3，仅契约，无 dispatcher 实现）/ `e70af71e`（双轴评分候选登记，无规范落地）/ M46.3 系列（基线完整链与按变更单元回滚，未做探针合批）/ 容量治理仅 issue #269 研判——均无整项重复；
> ③ 代码 anchor：`packages/engine/src/fixers/dependency/` 的升级探针按包串行（无合批参数）；`docs/design/governance/pr-feedback-loop.md:117` 只有 `FeedbackRetryDispatcher` 契约，平台无「同 PR 重试」入口；`docs/standards/planning.md §2.5` 原无候选评分小节、`docs/plan/backlog.md` 候选行原无「重要 / 紧急」标签（2026-11-28 立项实测；M70.3 已落地，见其执行记录）；backlog 实测 34,844 字符（健康上限 45,000），但候选行字段规范化与历史指针仍在增长；
> ④ 决策前提：D1（M70.1）合批粒度与回退单元（batch vs probe）；D2（M70.2）重试触发面（API / UI）与配额；D3（M70.3）评分锚点与存量补录批次；D4（M70.4）拆文件 vs 复核预算 vs 字段规范化；
> ⑤ backlog 同步：上收 4 条（候选池 13 → 9、待上收 2 不变），删除上收正文；无新增候选、无阶段编号外溢。
>
> **容量基线（逐原子交付物求和，规划轮估算；行 = diff 改动量含删除；测量方 = 规划角色；执行期以 `git diff --shortstat` 校准）**：10-14 commits / 18-27 files / 900-1,550 行。**类型（按主类型计数）**：🚀1（M70.2）+ 🛠️1（M70.1）+ 📚2（M70.3 / M70.4）；类型平衡建议（UX ≥ 2）未满足——候选池现有 P2 / P3 中无 UX 类且本轮主题为交付回环与治理，用户 2026-11-28 指令按既有优先级选题，已在 roadmap 记录理由；测试覆盖随各原子同批交付。
>
> **用户可达性判定（规划规范 §2.6）**：M70.1 为 API-only ③（引擎执行链行为，报告与日志即交付面）；M70.2 为 UI + API（PR Check 详情既有入口提供「重试」按钮 + 配额提示，需组件 / 页面证据）；M70.3 / M70.4 为 API-only ③（规划规范与 backlog 机检脚本，帮助与门禁退出码即交付面）。
>
> **执行顺序**：M70.3（评分口径，最小且为 M70.4 前置）→ M70.4（容量治理）→ M70.1（探针合批）→ M70.2（跨端重试入口，最后）。
>
> **D 阶段决策点**：D1（M70.1）合批单元与失败回退语义；D2（M70.2）重试入口形态与每 PR 配额；D3（M70.3）两轴锚点与存量补录节奏；D4（M70.4）拆分方案与预算口径。
>
> **前置 / 风险**：合批不得改变「按变更单元回滚」的失败语义与验证次数披露；重试入口必须复用既有修复链与失败指纹幂等，不新增绕过门禁的通道；评分不得被读成「启动授权」；容量治理不得靠调高阈值绕过压缩。

### 进度总览

| 大条目 | 小条目 | 状态 | 提交 | 审计 | 容量 |
|:--|:--|:--|:--|:--|:--|
| M70.1 升级探针合批与门禁回滚粒度联动 | — | ✅ 已闭环（A 段助手 + B1a 抽取 + B1b 计划器/安全守卫/组内接线） | 28（`addef079`..`dfc1294c`；含 2 次 Revert 及其回滚对象与审计返工） | A 段 quick R1 Reject → R2 Pass；B1a quick Pass；B1b-2 Reject 回滚；B1b-4 standard R1 Pass（5W 收口）→ quick R2 Pass | 计划 2-3 commits / 4-6 files / 200-350 行；实际 28 commits（跨 A/B1a/B1b，含 2 次 Revert 与审计返工）；files / 行数与其他原子交错，未单列（阶段合计见归档头） |
| M70.2 PR 回环有界重试 | — | ✅ 已闭环（人工触发 + 配额；后端 / 页面 / e2e） | 8（`a7e3c057`..`8e151b7e`；含审计返工 `cffd48be` 与口径校准 `8e151b7e`） | standard R1 Reject（RG-B01 提交态自洽）→ quick R2 Pass（3W 收口） | 计划 3-4 commits / 5-8 files / 250-400 行；实际 `git diff --numstat 000cbd05..deb959c9` = 26 files / +1119 −46（含 todo 登记；纯功能批 25 files / +1100 −45） |
| M70.3 backlog 候选池双轴评分 | — | ✅ 已闭环（规范 + 9 条候选标签 + 机检门禁；AC2 依据补录转残余跟踪，AC3 于归档批次复跑） | 4（`e2727b15` / `f4bf3040` / `b4b7367e` / `000cbd05`） | standard R1 Reject（RG-B01）→ quick R2 Pass（2W / 2S） | 机检批 3 files / +237 −5；含 todo 同步 4 files / +243 −10 |
| M70.4 backlog 容量治理 | — | ✅ 已闭环 | 2（`62c49d19` / `c3b382e0`） | quick R1 Reject → R2 Reject → R3 Reject → R4 Pass | 实际 2 commits / 4 files / +13 −6（`62c49d19` 功能批；`c3b382e0` 仅 todo 登记 1 行） |

> 状态 / 提交 / 审计由执行与归档批次回填；`提交` 列填该条目自身全链 commit 区间与数量（含 docs 登记与审计返工；逐原子求和 + 规划 2 + 基线复测 1 = 阶段窗口 45），`审计` 列填 Review Gate 终态结论。

### M70.1 升级探针合批与门禁回滚粒度联动（P2 🛠️）

- **目标**：依赖升级探针从「逐包串行」收敛为可配置合批（同一变更单元一次安装 / 一次验证），失败时仍能按变更单元回滚，使单仓安装次数与验证耗时下降且失败语义不退化。
- **优先级**：P2（M46.3 已做基线完整链与按变更单元回滚，合批会改变回滚单元 / 验证次数，故需显式设计与证据）。
- **范围**：`packages/engine/src/fixers/dependency/`（探针调度与合批参数）、`packages/engine/src/app/verify-project.ts`（验证次数与报告计数）、`packages/core/src/report/`（验证次数 / 回滚单元披露）、定向 fixture。
- **验收标准**：
  - AC1：同一变更单元内多个升级合批后只执行一轮安装与一轮验证（fixture 断言命令计数）；
  - AC2：合批批次中任一包验证失败 → 整批回滚到该单元起点，报告标明回滚单元与未验证包（不得静默部分保留）；
  - AC3：`verificationSkippedByReason` 家族与既有失败基线归因零漂移（定向 engine 用例 + summary 断言）。
- **不做什么**：不改单包升级的修复策略与版本选择；不改跨 major 判定；不改 CI 对齐口径。
- **依赖**：M46.3 基线完整链与按变更单元回滚；M62 命令级 OOM 与终态分离；backlog 候选（2026-10-19 登记）。
- **交付物**：2-3 commits / 4-6 files / 200-350 行——① 合批调度 ② 报告 / 计数 ③ 用例与文档。
- **风险与缓解**：合批放大单次失败成本 → 按单元上限分批并可配置；失败归因变粗 → 报告保留逐包 attempted 结果；安装缓存干扰读数 → 记录 cold / warm 口径。

#### M70.1 执行记录（2026-11-29 闭环）

- **切片决策**：整体条目按整轮预算不可完成，拆为 A 段（合批助手 + 单测，不接线）与 B 段（接线 `applyGroupUpgrades` 的 group 循环与组外逐包、报告计数、`verificationSkippedByReason` 断言、fixture）。A 段按用户 2026-11-29 指令独立交付。
- **D1 口径（A 段已固化在助手契约）**：合批单元 = 同一 `manifestDir` 的 minor/patch 变更单元（`manifestDir` 规范化后比较）；回退单元 = 批次起点快照（含成员 manifest）；环境性失败 / 运行取消 / 预算中止短路，取消优先于环境性判定。
- **交付**：`repo-fix-batch-manifest.ts` 的 `tryBatchManifestUpgrades`（一次安装 + 起点回滚 + 三类短路 + `updates` 回传，不写计数/审计）+ 13 条单测（含一条不打桩的真实快照/恢复用例，证明成员 manifest 纳入批次起点）。
- **证据**：定向 `vitest` 13 passed；`engine/src/app` 59 files / 637 passed（A 段前基线复跑）；`lint:check` 0 error（8 存量 warning）、`typecheck`、`check:orphan-ids` 0 命中。Review Gate：quick R1 Reject（非根 manifest 回滚不成立 / `（D1）` 触发孤立编号门禁）→ 修复后 R2 Pass（含 W01-W03 与 S01-S03 收口）。
- **B1a2-1 ✅ 已完成（`d3496dca`）**：`family-upgrade.ts` 抽出 `FamilyUpgradeClassification` 类型 + 4 个纯数据构造器（`notApplicableClassification` / `blockedClassification` / `failedClassification` / `applicableClassification`）+ `classificationToAttempt`；`attemptFamilyUpgrade` 的 6 处 `not-applicable` 与 2 处 `blocked` 出口改为「构造 → 转回」，参数与调用链逐项一致；failed 路径与写盘后段未动。验收：`family-upgrade.test.ts` 15 passed（原 12 + 新 3）、`engine/src/app` 649 passed、lint/typecheck/build 通过、quick Review Gate Pass。范围边界：只动 `family-upgrade.ts` 与其单测，未接线、未改计数。
- **B1a2-2 ✅ 已完成（`e88821ae`，独立复审 Pass）**：决策段整体迁入 `classifyFamilyUpgrade`（只读、返回 `FamilyUpgradeClassification`），`attemptFamilyUpgrade` 改为「classify 后用 `status !== 'applicable'` 早退」（非 applicable 经 `classificationToAttempt` 转回）。等价性：决策段逐行对照一致、写盘只在应用段、blocked/failed 的 `action.fromVersion` 断言经变异实验证明有鉴别力。
- **W04 处置（复审遗留，已决）**：`classificationToAttempt` 对 `applicable` 的抛错分支**保留为对外契约**（由 `family-upgrade.test.ts` 用例固定），不删除；理由：调用方误传 applicable 属编程错误，显式抛错优于静默返回不完整 attempt。
- **S04 登记**：`classifyFamilyUpgrade` 暂无直接单测（靠 15 条 attempt 用例间接覆盖）；B1b 直接消费 classification 时补形状用例。
- **接线检查项（B1b 必做，来自独立审查 W01/W03）**：① **环境性失败留痕**——新批助手只回 `environmental` 标志、不写 `ENVIRONMENT_ERROR`；接线方必须在 `applied:false && environmental` 时按既有口径 `ctx.allErrors.push({category:'ENVIRONMENT_ERROR',...})`，否则环境性安装失败在报告与审计中完全无痕；② **verification checkpoint**——接线方须在调用批次前 `recordVerificationCheckpoint(...)`（与既有安装前路径同源），否则终验失败只能整仓回滚、无法定位批次检查点；③ **间接依赖排除/降级**——`isBatchEligible` 不判「包是否在目标 manifest 的 `dependencies`/`devDependencies`/`optionalDependencies` 中」，而 `applyManifestUpgrades` 对不在 manifest 的包是 **precheck 整批失败**；接线方入批前必须用 manifest 依赖集合预筛，未命中者走既有单包路径（`overrides` 回退），**不得**让间接依赖单元进入批次。
- **W04 结论（B1a2-2 后更新）**：`applicable` 抛错分支**保留为对外契约**（由 `family-upgrade.test.ts` 用例固定，见执行记录）；`failedClassification` / `applicableClassification` 已由 `classificationToAttempt` 与测试消费，不再适用「同批删除」条件。
- **B 段待办（已重切片）**：**B1a ✅ 已完成**——`upgradeAlert` 抽出具名 `buildFixAction` / `isBatchEligible`（纯重构，逐值等价、键集/键序不保证，消费方不得做形状断言）。**B1b ✅ 已完成（见下）**。

#### M70.1 B1b 执行记录（2026-11-29 闭环）

- **B1b-1/B1b-3（并发任务链交付）**：`355925be` 计划器 `planManifestUpgradeBatch`（同 manifest 单元、先命中先排除）；`cd64953d` 排除非 semver 协议声明并收敛探测异常；`3d6db915` 抽出 `classifyManifestUpgradeSafety` 供逐包与计划器共用；`16243254` / `f61916b7` / `fcd4f782` / `98a7c0cc` 补守卫用例、仓库级 `packageAlerts` 口径与根 manifest 归属。B1b-2 曾接线后被独立复审 Reject（RG-B01 绕过安全守卫 / RG-B02 零覆盖）并 revert（`516d4d54`）——本批在守卫齐备后重做。
- **B1b-4 决策（本批）**：组内 ≥2 个可批单元才启用合批（单单元行为不变）；**未入批单元一律回退既有逐包路径**，因此收敛 / 跳过的记账无需重复实现，口径天然零漂移；批次成功按 `updates` 逐单元产动作并计数（一包一次，与逐包同口径）；批次失败（安装 / 组级验证）先回滚到批次起点、日志点明成员包名，再回退逐包重试；环境性失败记 `ENVIRONMENT_ERROR` 并停止后续安装，运行取消优先且不落环境错误。
- **交付（本批）**：`repo-fix-group.ts`（分组升级步骤独立成模块，含合批接线）+ `repo-fix-group-batch.test.ts`（9 例：合批成功含载荷断言 / 失败回退 / 环境性 / 取消 / 批前预算 / helper 预算中止 / 单单元阈值 / 真实混合组 / dry-run）+ `docs/design/modules/dependency-fixer-records.md §12.20`（口径与不变量）。
- **提交粒度说明（审计 W05）**：`ffa821b6` 同时含「抽模块（重构支撑）」与「接线合批（行为变更）」，严格读法应按 §5.1.20 拆两步。选合并的理由：抽离部分已用机械 diff 证明 212 行逐字等价、中间态可独立 build / test / revert，且拆开会留下无独立价值的空迁移提交；后续同类改动仍按 §5.1.20 默认拆分。
- **AC 对应**：AC1（一次安装 + 一次验证）由助手层用例（一次 `applyManifestUpgrades`）与接线用例（`tryBatch` 一次、逐包零调用）共同锁定；AC2（整批回滚 + 报告回滚单元 / 未验证包）由助手回滚用例 + 接线告警含成员包名锁定；AC3 的 `verificationSkippedByReason` 由 `result-assembly.ts` 按仓库终验结果计算、本批不经过该链路（结构上零漂移），可断言的同族字段 `alertsSkippedByReason` 由接线用例锁定不变——审计 RG-W 已要求该口径写明，故不补伪断言。
- **证据**：engine `vitest run src/app` 64 files / 685 passed；engine 全量 138 files / 2127 passed / 1 skipped；`lint:check` 0 error（8 存量 warning，未新增）；`typecheck` 七项目通过；`pnpm -r build` 通过；`check:orphan-ids` 0 命中；`check:docs` 八类通过。
- **残余**：
  - ① 合批仅覆盖常规分组路径，版本化 overrides 与成员升级的合批为既有独立实现。
  - ② 组内同时存在可批与不可批单元时会多一次组级验证（正确性优先，未做二次合并）。
  - ③ 合批的安装耗时读数未按 cold / warm 分列（AC1 只要求一次安装事实）。
  - ④ `dependency-fixer-records.md` 因补 §12.20 达到 40,557 字符，进入健康上限 warning（阻断上限未触达）；
    后续该文档再扩写时按 §4.4 拆分分片，届时把 §12.10/§12.20 的批次历史迁出。

### M70.2 PR 回环有界重试（P2 🚀）

- **目标**：同一 PR 修复失败后可从平台「重试」入口重新触发既有修复链（有配额、有指纹幂等），不再只能人工重跑扫描。
- **优先级**：P2（2026-10-30 用户裁定延后；平台原无「同 PR 重试」入口——已由 2026-11-29 落地取代，`retryFailed` 自动配置仍不消费）。
- **范围**：`packages/engine/src/github/pr-check-watch.ts`（失败后重试调度）、`docs/design/governance/pr-feedback-loop.md §8` 的 `FeedbackRetryDispatcher` 契约落地、平台 API（`POST /api/pr-checks/{id}/retry` 或等价）+ PR Check 详情按钮 + 配额提示、i18n 双语。
- **验收标准**：
  - AC1：PR check 失败后点击「重试」只重新触发既有修复链一次，超配额返回明确拒绝原因（429 / 409）且不重复创建 PR；
  - AC2：同 PR 同失败指纹的重试有上限（与 `retry-failed` 语义一致），报告与详情展示已用 / 剩余配额；
  - AC3：组件 / 页面 e2e 覆盖「失败 → 重试 → 成功 / 配额耗尽」主路径；`lint:check` / `typecheck` / i18n 双语键齐备。
- **不做什么**：不做自动重试（仅用户显式触发）；不改 PR 创建 / 关闭语义；不绕过同告警尝试上限。
- **依赖**：`pr-feedback-loop.md §8` 契约；`pr-check-watch.ts` 既有失败判定；`retry-failed` 输入口径。
- **交付物**：3-4 commits / 5-8 files / 250-400 行——① 引擎 dispatcher ② 平台端点 ③ UI + i18n ④ 测试与文档。
- **风险与缓解**：重试风暴 → 每 PR 配额 + 指纹去重；与 CI 轮询竞态 → 复用既有 wait-pr-checks 状态机；跨组织越权 → 端点沿用 `requireRole` 与组织归属校验。

#### M70.2 执行记录（2026-11-29 闭环）

- **D2 决策（入口形态与配额）**：入口取 PR Check 列表行内按钮（失败终态 + PR 开启才渲染），端点 `POST /api/pr-checks/{id}/retry`，不新增「自动重试」通道；配额按**失败指纹 = HEAD SHA**（同一 `repositoryId + prNumber + headSha` 最多 2 次，第 3 次 429），与引擎 `REPEATED_FAILURE_ATTEMPT_LIMIT = 2` 同源；HEAD 变化即新指纹。
- **范围收敛与理由**：未改 `packages/engine/src/github/pr-check-watch.ts`——该模块是 CLI / Action 单次运行内的等待回环，平台重试只需复用既有修复链（`triggerScanForRepository` 与 `POST /api/runs/{id}/retry` 同一路径），不引入新的调度器；`retryFailed` 自动配置仍只解析不消费（保持「不做自动重试」边界）。
- **后端（`a7e3c057` / `2e6f61fe`）**：`services/pr-feedback/retry-quota.ts` 从 append-only 审计事件（`pr_check_retry`）机械复算配额，不新增表 / 迁移；`retry.ts` 按「PR 开启 → 失败结论 → 配额未耗尽 → 无进行中 run → 来源运行参数可复用」顺序准入，来源参数由服务端派生并写 `retriedFromRunId`；端点映射 `PR_CHECK_RETRY_*` 稳定错误码（配额 429），列表 / 详情回传 `retryQuota { limit, used, remaining }`。
- **页面 / e2e（`6f86633c`）**：操作列拆 `pr-check-actions` / `pr-check-retry-button`（ack 与重试逻辑下沉，页面回落到 max-lines 阈值内）；配额耗尽按钮禁用 + 专用文案；e2e 覆盖「失败 → 重试受理」与「配额耗尽」两条主路径（派发链由端点单测覆盖，页面用路由拦截固定服务端结论）；pr-checks 视觉基线重建并目检（#101 行显示重试与 0/2，已关闭 / 合并 / pending 行不显示）。
- **证据**：定向 `vitest`：retry-quota 3 + retry 8 + retry.post 5 = 16 passed；pr-checks API / view 92 + localized-error 17 + audit-events 16 全绿；`apps/platform` 全量 `vitest` 242 files / 2995 passed / 10 skipped；`typecheck` 通过；`lint:check` 0 error（8 存量 warning，未新增）；`lint:css:check` 通过；i18n `audit:missing` / `docs:check:i18n` / `lint:i18n` 通过；`playwright e2e pr-checks + env-events` 18 passed；`playwright visual pr-checks` 3 passed（基线重建后复跑）；`pnpm --filter @dependfix/platform build` 通过。
- **残余**：
  - ① 并发点击：async 队列模式由 jobId 去重兜底（第二次 merged → `in-flight`，有断言）；
    同步队列模式（`QUEUE_ENABLED=false` / 无 Redis）仍有并发窗口（无锁），多副本需分布式锁。
  - ② 配额审计写失败时执行已派发、配额可能少计一次（已 `console.error` 留痕，计数按已用次数加一回报）。
  - ③ 仅有平台创建（`ScanRun.prNumber` 非空）的 PR 可重试；dependabot 等无来源运行的 PR 返回 `PR_CHECK_RETRY_NO_SOURCE_RUN`。
  - ④ 列表配额查询按页内仓库全量拉取 `pr_check_retry` 事件（无时间窗 / limit，量级受每 HEAD ≤ 2 次约束）。
  - ⑤ 前端可重试结论集合与服务端 `FEEDBACK_FAILURE_CONCLUSIONS` 双份定义（当前一致，需同批维护）。
  - ⑥ 视觉基线仅 light 主题。
  - ⑦ 容量超计划（计划 5-8 files / 250-400 行；实际 25 files / +1100 −45）：files ≈ 3-5 倍、行数 ≈ 2.75-4.4 倍；
    超出来源为测试、i18n、视觉基线二进制与 ack / 重试两个拆分组件，属页面 max-lines 约束下的必要拆分。

### M70.3 backlog 候选池双轴评分（P2 📚 治理）

- **目标**：候选池排序从一维 P 标签迁到「重要度 × 紧急度」双轴 + 四象限建议，`P0-P3` 保留为阶段内交付优先级，消除两套未分工口径。
- **优先级**：P2（issue #284 研判；候选行无统一排序依据，阶段选题靠人工直觉）。
- **范围**：`docs/standards/planning.md §2.5`（评分小节与 P / 双轴分工）、`docs/plan/backlog.md`（候选行行内标签与快速评估结论）、候选机检（`check:docs` 或新增字段校验）。
- **验收标准**：
  - AC1：规范含两轴锚点（1-5）与四象限动作，明确「象限 ≠ 启动授权」；
  - AC2：候选行含「重要 N / 紧急 N / 建议」标签与至少一项可复算依据；存量 9 条首次补录可单批完成、此后复评按单批 ≤ 4 分批并全覆盖；
  - AC3：`check-doc-governance` 0 新增 warning、`gates:docs` 22 项；`todo.md` 不复制分数（阶段登记只写结论）。
- **不做什么**：不做 P ↔ 双轴自动换算；不改插队清单与「不自动升级」；不新增独立 standards 文件；不回改已归档阶段。
- **依赖**：issue #284 / 上游提案；`planning.md §2.5` 现状；backlog 13 → 9 条候选（本阶段上收后）。
- **交付物**：3-4 commits / 5-7 files / 250-450 行——① 规范小节 ② 候选标签与结论 ③ 机检与基线。
- **风险与缓解**：分数主观 → 锚点 + 季度复评；字符预算 → M70.4 先留容量或合并压缩；被误读为排期 → 规范显式声明。

#### M70.3 执行记录（2026-11-28 规范与标签落地；2026-11-29 机检闭环）

- **D3 决策**：两轴锚点取「重要度 = 交付正确性 / 可用性权重，紧急度 = 触发迹象强度」，象限由两轴推导并写入候选行「建议」；不做 P ↔ 双轴换算，象限不构成启动授权（规范显式声明）。**存量补录节奏**：首次补录一次性完成存量 9 条（规范已收窄为「首次补录可单批完成、复评按单批 ≤ 4」），后续复评按 ≤ 4 条/批。
- **交付**：`docs/standards/planning.md §2.5` 新增「候选池双轴评分」小节（锚点 / 象限动作 / 标签形态 / 复评节奏 / 边界）；`docs/plan/backlog.md` 9 条候选全部补 `（重要 N / 紧急 N / 建议：象限）` 标签，概览句声明 9/9 已覆盖。
- **机检闭环（`f4bf3040`）**：`scripts/check-doc-governance.mjs` 新增 `validateBacklogCandidates` 并接入 `checkDocGovernance` / `hasBlockingFindings` / `formatReport`——候选评估段逐行校验标签（轴值 1-5、象限四值、象限与两轴自洽），四类阻断：缺标签 / 标签形态不符 / 轴值越界 / 象限非法或不自洽；另有两条 fail-closed：段内出现未知三级标题、「本区 N 项」与实际候选行数不一致。`planning.md §2.5`「执行分层」同批改为「机检强制 + review 保留分数合理性判断」，`check:doc-governance` 报告新增「候选池双轴标签 9/9 条」计数行。
- **证据**：`pnpm exec vitest run scripts/check-doc-governance.test.mjs` → 56 passed（含阻断链路与越界 / 形态 / 结构漂移负向）；`pnpm exec vitest run scripts` → 60 files / 1278 passed；`node scripts/check-doc-governance.mjs` → 阻断 0（1 存量 warning）、候选 9/9；`lint:check` 0 error（8 存量 warning）；`typecheck` 七项目通过；文档门禁除 `check:orphan-ids` 外全部通过（该门禁当前被并发批次的 `packages/engine/src/app/manifest-batch-plan.lockfile.test.ts:4` 注释编号挡住，不属本条目 diff，恢复后须复跑 `gates:docs` 22 项回填 AC3）。
- **残余**：① ~~候选机检未落地~~（已由 `f4bf3040` 闭环：`check-doc-governance` 机检 + `gates:docs` 首项挂接）；② AC2「每条至少一项可复算依据」部分候选只有文字描述（如「镜像脚本只覆盖根 scripts 单一形态」仅有边界说明），依据补录待下次候选批量复评；③ 候选书写形态仅识别 `- **` 粗体行（与概览计数口径一致），新增其它形态时需同批扩机检。

### M70.4 backlog 容量治理（P3 📚 治理）

- **目标**：backlog 在字段规范化与候选增长下保持健康预算（45,000 字符上限、当前 34,844），不靠调高阈值。
- **优先级**：P3（2026-11-21 issue #269 研判；健康字符余量在 M70.3 标签扩写后会进一步收窄）。
- **范围**：`docs/plan/backlog.md`（历史指针压缩 / 段落结构）、`docs/plan/archive/index.md §4`（基线）、`docs/design/governance/doc-governance.md §4.2`（仅在方案确需调整预算时、且同源改两处）。
- **验收标准**：
  - AC1：执行「历史指针保留最近 3-4 阶段」压缩后，backlog 字符数较基线下降或持平且信息无丢失（逐条抽查）；
  - AC2：`check-doc-governance` 0 新增 warning、`gates:docs` 22 项、跨文件链接 0 死链；
  - AC3：`archive/index.md §4` 基线读数更新为实测值（`wc -l` + `--json` 字符）。
- **不做什么**：不调高 45,000 健康上限（除非同源改 `doc-governance.md §4.2` 并经用户确认）；不删除未闭环候选正文；不复制 `todo-archive` 已闭环子任务细节。
- **依赖**：M70.3 的标签落地（字符增量来源）；issue #269；`doc-governance.md §4.2` 预算定义。
- **交付物**：2-3 commits / 4-6 files / 200-350 行——① 结构与指针压缩 ② 基线同步 ③ 机检复核。
- **风险与缓解**：压缩误删证据 → 只压「已闭环动作描述」，候选 8 要素不动；读数漂移 → 全部编辑完成后复测（archive/index 流程第 7 条）。

#### M70.4 执行记录（2026-11-29 部分闭环；任务跨零点，阶段记录沿用 2026-11-28 口径）

- **D4 决策**：**不拆文件、不调预算**——实测 backlog 33,507 字符（健康上限 45,000，余量 25%），M70.3 的标签扩写仅增加约 300 字符，未触发容量风险；按规划规范 §4.4「完全闭环 → 删除」清理已闭环观察项并复测基线，替代「拆分 / 复核预算」方案（后者成本高且会削弱跨候选的可检索性）。
- **交付**：`docs/plan/backlog.md` 删除 M68 阶段残余中已闭环的 CodeQL alert #31 观察项；闭环回执已补进 [archive-log](archive-log.md) 的 M68 条目（推送后 `state=open` 空集实测），`docs/plan/archive/index.md §4` 基线刷新为实测值。
- **AC1 压缩前提枚举**：`grep -n "已闭环\|已上收" docs/plan/backlog.md` 实测 **6 行**，逐行分类：第 3 行（候选池说明 blockquote）、第 90 行（M68.4 移出候选的来源说明）、第 99 行（M43.5 早期已闭环动作说明，属候选正文的历史动作，保留依据）、第 106 行（M67.3 已闭环前置，指向 M67 归档分片——落在「最近 3-4 阶段」窗口内，按 AC1 保留）、第 140 行（平台侧尝试计数边界）、第 209 行（M59.2 残余，待人工验收段）；即窗口外的阶段级历史指针为 0 条。故**无可压对象**，本轮以「完全闭环删除 + 基线持平/下降」满足 AC1。
- **证据**：`node scripts/check-doc-governance.mjs --json` → backlog 33,507 → 33,289 字符（−218）；`wc -l` 422 → 421；`check:docs` OK、`gates:docs` 22 项、`check-doc-governance` 阻断 0（1 存量 warning）。
- **残余**：① ~~未做候选标签机检~~（已由 M70.3 的 `f4bf3040` 在 `check-doc-governance` 落地，见上方 M70.3 执行记录）；② 未做「已上收候选正文历史指针」二次压缩——当前 9 条候选均活跃，无历史指针可压；③ 预算口径未调整（未触及 `doc-governance.md §4.2`）。
