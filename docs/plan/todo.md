# 当前阶段待办

> 本文件仅登记当前阶段活跃待办；已闭环阶段见 [todo-archive.md](todo-archive.md)，未排期 / 延期 / 远期 / 长期主线 / 已知边界见 [backlog.md](backlog.md)。

---

## 文档位置速查

| 内容类型 | 位置 |
|:--|:--|
| 当前阶段任务 | M85 人类文档 P2 与回滚计数可信收口（2026-12-19 用户裁定 A+C + E1/E2 并行；5 原子，见下） |
| 已完成阶段归档 | [todo-archive.md](todo-archive.md)（阶段索引 + [archive/](archive/) 分片；M0-M84 已归档） |
| 里程碑与阶段交付 | [roadmap.md](roadmap.md)（M85 进行中） |
| 未排期 / 延期 / 远期 / 长期主线 / 已知边界 | [backlog.md](backlog.md) |
| 历史归档索引 | [archive/index.md](archive/index.md) |

---

## 当前阶段：M85 人类文档 P2 与回滚计数可信收口（2026-12-19 用户裁定 A+C + E1/E2 并行）

> **口径说明**：用户 2026-12-19 在下一阶段候选规划（[2026-12-19-next-stage-candidates.md](../design/governance/2026-12-19-next-stage-candidates.md)）中选定推荐组合 **A（人类文档分层 P2）+ C（选择性回滚计数一致性修复），E1/E2 并行**；A 仅做 P2（P1 新增页英文全量翻译留 backlog），D（发布窗口取证）留 backlog，E3（semver moderate 只读评估）纳入 M85.5。本阶段为 P 阶段规划，尚未进入实现。
>
> **阶段优先级**：P2-P3（M85.1-M85.3 文档 P2；M85.4 工程正确性 P2；M85.5 并行验证与安全评估 P3）。
>
> **目标**：补齐人类文档 P2 入口页、页面模板与 `llms.txt` / frontmatter / 搜索评估资产，收口 issue #331 P2 交付面（issue 状态由所有者决定）；修复选择性回滚后的 engine summary 与 alertOutcomes 计数漂移；并行推进 E1/E2/E3 验证与安全评估，形成可核验的下一阶段交付。
>
> **来源**：用户 2026-12-19 裁定（候选规划 D1-D5）；backlog 候选「人类文档分层 P2 入口页、页面模板与 llms.txt」「选择性回滚后 summary 与 alertOutcomes 计数漂移」上收；M84 已归档；open issue #331；M83.5 self-scan 残余与 M84 semver moderate 残余。
>
> **规划输入（2026-12-19）**：`master` 工作区干净；基线 HEAD `852fe579`（本地领先 `origin/master` 2 commits，M84 归档 + 候选规划；本阶段立项提交另行计）；open PR 0 / open issue 1（#331）；M84 已于 2026-12-19 归档；候选池 6 项（上收 2 项后 4 项）。
>
> **§3.4 交叉核验（2026-12-19 实测）**：
> ① 归档扫描：`rg -n "人类文档分层 P2|/project|llms\\.txt|页面模板|alertOutcomes.*回滚|回滚.*alertOutcomes|计数漂移" docs/plan/todo-archive.md docs/plan/archive/todo-archive-phases-*.md` → 4 行 = M82 / M83 的候选或未实现说明 3 行 + M66 `/projects` 路径误匹配 1 行；无同题闭环实施。
> ② git log 核验：`git log --all --oneline -- docs/.vitepress/config.ts packages/engine/src/app/verification-checkpoint.ts` 仅历史配置 / checkpoint 提交；`git log --all --oneline --grep="人类文档分层 P2"`、`--grep="llms.txt"`、`--grep="alertOutcomes"` 均无同题实现提交；无 P2 文档页 / 模板或回滚 alertOutcomes 修复提交。
> ③ 代码 anchor：`docs/.vitepress/config.ts:20-28` zhNav / enNav 仅 3 项，无 `/project` 或 `development` 入口；`docs/project`、`docs/development` 不存在；`docs` 下无 `*template*` 文件；`packages/engine/src/app/verification-checkpoint.ts:394-409` 的 `restoreProgressAndActions` 仅恢复 actionsLength / allErrors / progress / summary，`rg -n "alertOutcomes"` 0 命中；checkpoint 相关测试亦 0 命中 `alertOutcomes`。
> ④ 决策前提一致：用户 2026-12-19 选定推荐组合 A+C，E1/E2 并行；A 仅 P2、D 留 backlog、E3 只读评估；M84 已归档，无「参考 NNN 实施」类矛盾前提。
> ⑤ backlog 同步：从候选评估段移除 P2 人类文档与选择性回滚计数 2 条，候选池 6 → 4（双轴 4/4）；保留 en-US 设计镜像、major tag、P1 英文翻译、平台容器执行器隔离；E1/E2 仍在待人工验收段，E3 在已知边界段由 M85.5 评估。
> ⑥ 规划前（变更前）基线：`todo.md` 21 行 / 642 字符；`roadmap.md` 126 行 / 24,981 字符；`backlog.md` 415 行 / 36,828 字符 / 候选 6 项；终态见 [archive/index.md](archive/index.md) §4；`gates:docs` 23 项；`check:doc-governance` 阻断 0 / warning 0；open issue 1 / PR 0。
>
> **容量基线（逐原子交付物求和，规划估算；行数口径 = 新增行 insertions；测量方 = 规划角色，执行期以 `git diff --shortstat` 校准）**：阶段合计 **6-11 commits / 16-27 files / 470-980 行**；逐原子 commits 1-2 + 1-2 + 1-2 + 2-3 + 1-2、files 3-5 + 5-7 + 3-5 + 3-6 + 2-4、行数 80-160 + 100-200 + 100-220 + 150-300 + 40-100。**类型**：📚/🎨3（M85.1-M85.3 文档站 UX）+ 🛠️/🧪1（M85.4）+ 🧪1（M85.5）；用户 2026-12-19 已裁定组合，本轮不含能力扩展项；M85.4 可与文档项并行。
>
> **用户可达性判定（规划规范 §2.6）**：M85.1 / M85.2 / M85.3 为 **UI（文档站页面 / 路由 / 静态产物）**，入口 = `docs/.vitepress/config.ts` nav/sidebar + `/project` `/development` + 文档站模板页；验收 = 实际路由可达、页面合同、`docs:build` / 链接与锚点门禁（静态内容无交互空态 / 错误态）；M85.4 为 **API-only ②**（由运行 summary / 日志 / 平台 ScanResult 承载，无新增平台 UI）；M85.5 为验证型 / **API-only ②**（E1 人工验收记录、E2 平台日志、E3 CLI 审计与 backlog 记录，不新增平台 UI）。
>
> **执行顺序**：M85.1 → M85.2 → M85.3；M85.4 可并行；M85.5 的 E1/E2 并行推进、E3 只读评估贯穿。
>
> **已决决策（用户 2026-12-19）**：
> - 方向 A 为主 + C 纳入；A 仅 P2（P1 英文翻译保留 backlog）；E1/E2 并行；D 留 backlog；E3 只读评估。
>
> **D 阶段默认决策点（执行时确认或调整并留痕）**：
> - D6（M85.2）：模板按 M80 设计 5 类页面各 1 个；试用页优先项目 / 开发入口或最短 how-to；不新增交互组件。
> - D7（M85.3）：`llms.txt` 若关键页可枚举 ≥20 且构建成本低则生成并入门禁，否则记录 no-go 理由与重开条件；frontmatter 与中文分词搜索只做评估，不默认全站改写或引入运行时依赖。
> - D8（M85.4）：优先快照 / 恢复 `alertOutcomes` 并与 actions / progress / summary 对齐；保留 `ROLLBACK_GRANULARITY_DEGRADED` 等审计类条目；不修改非回滚路径语义。
> - D9（M85.5）：E1/E2/E3 外部条件未就绪时记录 deferred（原因 / 责任人 / 触发条件），不声称闭环、不阻塞其他原子；不关闭 issue #331、不修改安全豁免台账、不升级依赖，未经用户批准不落地代码修改。
>
> **前置 / 风险**：
> - M85.1-M85.3：文档站 nav / 侧栏 / 跨 locale 死链与预算；每 commit 跑 `gates:docs` / `docs:build`；模板先最小合同，llms / 搜索评估只做决策不扩运行时。
> - M85.4：outcome 语义可能影响失败审计保留；先补定向回归测试并确认 snapshot vs rebuild 语义，不改非回滚路径；若牵出跨模块契约重写则退回设计先行。
> - M85.5：n=1 受试者、人工浏览器、平台 self-scan 回执与 npm advisory 属外部 / 人工依赖；未取得证据不得写绿；semver moderate 的升级 / 豁免必须另获用户批准。
> - D（发布窗口）与 B（平台执行器隔离）仍留 backlog，不占本阶段容量。

### 进度总览

| 大条目 | 小条目 | 状态 | 提交 | 审计 | 容量 |
|:--|:--|:--|:--|:--|:--|
| M85.1 `/project` 与 `development` 入口页 | — | [ ] 待办 | - | - | 1-2 / 3-5 / 80-160 |
| M85.2 页面模板与试用 | — | [ ] 待办 | - | - | 1-2 / 5-7 / 100-200 |
| M85.3 文档站 P2 评估与收口 | — | [ ] 待办 | - | - | 1-2 / 3-5 / 100-220 |
| M85.4 选择性回滚计数一致性修复 | — | [ ] 待办 | - | - | 2-3 / 3-6 / 150-300 |
| M85.5 并行验证与安全评估（E1/E2/E3） | — | [ ] 待办 | - | - | 1-2 / 2-4 / 40-100 |

> **规划记录（2026-12-19）**：用户裁定 A+C，E1/E2 并行（[候选规划](../design/governance/2026-12-19-next-stage-candidates.md)）；backlog 6 → 4；审计结果执行期回填。

### M85.1 `/project` 与 `development` 入口页（P2 📚）

- **目标**：新增 `/project` 与 `development` 两个入口页并接入文档站导航 / 侧栏 / 首页 / README，补齐 M80 设计 P2 入口缺口。
- **范围**：`docs/.vitepress/config.ts`（nav / sidebar）；新增 `docs/project/index.md`；新增 `docs/development/index.md`；`docs/index.md` 必要时补入口链接；`README.md` 必要时补开发 / 项目入口；遵循 [human-readable-docs.md](../design/governance/human-readable-docs.md) 页面合同与 nav 约定。
- **验收标准**：
  - AC1：`/project`、`development` 路由可构建并可从 zh 文档站导航 / 侧栏到达；`pnpm run check:docs`、`pnpm run gates:docs`、`pnpm docs:build` 全部通过。
  - AC2：两页均按 M80 页面合同组织（解决什么 / 适合谁 / 前置 / 最短路径 / 验证 / 失败修复 / 下一步或等价内容），无内部编号 / 禁用黑话回归（`check:human-docs` / review）。
  - AC3：不引入死链、跨 locale 断链或超预算长文；页面行数在文档规范健康窗口内。
- **不做什么**：不重译正文（P1 英文翻译留在 backlog）；不新增运行时功能、不改 `docs/guide` 既有内容；不引入新依赖或交互组件。
- **依赖**：M80 / M82 已归档；`human-readable-docs.md` §5.3 P2；issue #331；用户 2026-12-19 裁定 D1/D3。
- **交付物**：1-2 commits / 3-5 files / 80-160 行文档；`docs/.vitepress/config.ts`、`docs/project/index.md`、`docs/development/index.md`、必要时 `docs/index.md` / `README.md`。
- **风险与缓解**：nav / 跨 locale 链接易断 → 每次提交跑 `gates:docs` / `docs:build`；入口内容膨胀 → 按合同只留最短路径，细节链到既有 guide。

### M85.2 页面模板与试用（P2 📚）

- **目标**：按 M80 五类页面合同提供至少 5 个可复用页面模板，并选 1 个实际页面（或试用样例）落地验证模板可用。
- **范围**：`docs/development/templates/` 模板目录；5 个模板文件（tutorial / how-to / reference / explanation / troubleshooting 各至少 1 个）；1 个实际页面或试用页引用模板；必要时同步 `docs/.vitepress/config.ts` 侧栏 / `docs/i18n/en-US/design/mirror-manifest.md`（若新增 zh 设计/导航文件需登记）。
- **验收标准**：
  - AC1：至少 5 个模板存在，覆盖 5 类页面合同；模板均含合同要求的章节占位与使用说明（可复用）。
  - AC2：至少 1 个实际页面（或试用样例）使用该模板结构，且通过 `pnpm run check:docs` / `pnpm run gates:docs` / `pnpm docs:build`。
  - AC3：模板与试用页不触发编号 / 禁用黑话回归；不新增运行时依赖。
- **不做什么**：不为全站批量改造现有页面；不引入脚手架生成器 / 新依赖；不做 en-US 全量翻译。
- **依赖**：M85.1 入口页（模板入口可从开发 / 项目页链接）；M80 设计 §3.2 页面合同；用户 D1/D3。
- **交付物**：1-2 commits / 5-7 files / 100-200 行文档（模板 + 试用页 + 导航 / 索引）。
- **风险与缓解**：模板过度设计或无人复用 → 先最小合同占位 + 1 页试用；模板目录路由冲突 → 提交前 `check-docs` / `docs:build` 验证。

### M85.3 文档站 P2 评估与收口（P2 📚）

- **目标**：完成 M80 P2 剩余评估项：`llms.txt` 生成决策（可选实现）、全量 frontmatter 评估、中文分词搜索评估，并收口门禁与决策记录。
- **范围**：候选规划文档或相关设计文档的决策记录；若生成 `llms.txt`，相应 `scripts/` 生成脚本 / `docs/.vitepress/config.ts` / 门禁与测试；若仅评估，则只登记 no-go 理由与触发条件；不默认改动全站 frontmatter 或引入搜索依赖。
- **验收标准**：
  - AC1：`llms.txt` 有明确决策落点：若采用则生成关键页 ≥20 且纳入门禁 / 单测；若不采用则记录理由与重开条件（评估口径可复现）。
  - AC2：全量 frontmatter 与中文分词搜索各产出明确评估结论（范围 / 成本 / 风险 / 是否实施），不留下未登记的模糊项。
  - AC3：若新增脚本 / 配置，`pnpm run gates:docs`、`docs:build`、相关脚本测试通过；未引入未批准运行时依赖。
- **不做什么**：不在此原子内全量改写 frontmatter；不引入第三方搜索服务 / 分词依赖；不重译英文页；不改平台运行时。
- **依赖**：M85.1 / M85.2 入口与模板；`human-readable-docs.md` §5.3；用户 D7 默认决策。
- **交付物**：1-2 commits / 3-5 files / 100-220 行（决策记录 + 可选脚本 / 门禁 / 测试）。
- **风险与缓解**：评估转大范围改造 → 用决策记录收口，实施另立候选或后续阶段；`llms.txt` 过期 → 若生成必须接入生成 / 门禁，否则选 no-go；中文搜索评估触及 VitePress 配置 → 先做只读评估。

### M85.4 选择性回滚后 summary 与 alertOutcomes 计数一致性修复（P2 🛠️🧪）

- **目标**：修复 checkpoint 选择性回滚 / 降级整仓回滚恢复 actions / errors / progress / summary 但未恢复 `ctx.alertOutcomes` 导致的计数漂移。
- **范围**：`packages/engine/src/app/verification-checkpoint.ts`（`restoreProgressAndActions` / checkpoint 快照结构）；必要时 `packages/engine/src/app/repo-fix-finalize.ts` / `result-assembly.ts`；测试 `verification-checkpoint.test.ts`、`verification-checkpoint-degraded.test.ts`、`repo-fix-selective-rollback.test.ts`（按实际命名）。
- **验收标准**：
  - AC1：新增定向回归用例覆盖「group skip / 已通过单元后触发 selective rollback / 降级 repo rollback」，修复前复现计数漂移、修复后通过；engine 全量测试或相关定向测试通过。
  - AC2：`sum(summary.alertsSkippedByReason)` 按告警数 / 原因单位等于 `summary.alertsSkipped`；`alertOutcomes` 汇总 blocked 与 summary 一致；回滚后 `alertsFixed` / `alertsUnfixed` 与最终 actions 一致。
  - AC3：保留 `ROLLBACK_GRANULARITY_DEGRADED` 等审计类降级条目与失败审计语义；`pnpm run lint:check`、`pnpm run typecheck` 通过；不改变非回滚路径。
- **不做什么**：不重构整个 outcomes / checkpoint 模型；不改平台 UI；不改目标仓库验证链行为；不修改非回滚路径的计数口径。
- **依赖**：run `68a2cad2fd80152a` 证据；`verification-checkpoint.ts` 当前实现（L394-409）；用户 D2 纳入裁定；无外部服务。
- **交付物**：2-3 commits / 3-6 files / 150-300 行（代码 + 测试；若需设计结论写入代码注释或候选文档）。
- **风险与缓解**：snapshot vs rebuild 语义冲突 → 先写测试锁定不变量（保留审计条目 + 对齐全路径）；跨模块影响 → 仅触及 engine 并跑定向 / 全量 engine 测试；若无法复现则先补最小夹具。

### M85.5 并行验证与安全评估（E1/E2/E3）（P3 🧪）

- **目标**：并行收口 E1（诊断与可用性验收/搜索冒烟）、E2（M83.5 self-scan lint 差异）、E3（semver moderate 只读评估），把外部/人工依赖转为可审计证据或明确 deferred。
- **范围**：E1 n=1 可用性测试与 `docs:dev` 搜索冒烟（按 `backlog.md`「待人工验收（真实环境，随可用性推进）」/「M82 P1 人工可用性测试与 docs:dev 搜索冒烟」）；E2 platform self-scan 回执 / 平台 lint stderr 对照（`backlog.md`「M83 平台权限与交付链路可信收口残余」）；E3 `semver` moderate `GHSA-rfgr-cjwv-66j6` 只读影响面 / 修复版本评估（写入 `backlog.md`「已知边界与 known-issue」段）；必要时更新 `docs/plan/backlog.md` / `docs/design/governance/audit-ledger.md`；不预设运行时代码改动。
- **验收标准**：
  - AC1：E1 产出受试者环境、步骤、耗时、通过 / warning / fail 结论与 `403` / `OOM` / `lockfile` / `token` 搜索前 3 结果记录；未执行时登记原因 / 责任人 / 触发条件。
  - AC2：E2 有平台 full lint stderr 与本地输出对照结论；若差异仍存则记录用户裁决（max-warnings / 镜像口径等），不把未证实 self-scan 写成绿。
  - AC3：E3 产出 advisory 影响面、修复版本与升级 / 豁免建议（只读）；安全豁免若后续采用必须另经用户批准并按 [security.md §5.9](../standards/security.md#_5-9-发布前安全告警门禁-dependabot-alerts-code-scanning-2026-10-29-用户决策) 登记。
- **不做什么**：不关闭 issue #331（需项目所有者另行决定）；不擅自升级依赖 / 改豁免台账 / 改平台镜像或代码；不把外部条件未就绪写成通过。
- **依赖**：受试者 / 人工浏览器；平台下一次 self-scan 回执与完整日志；npm advisory 数据；用户 / 所有者裁决。E1/E2/E3 可并行，不阻塞其他原子。
- **交付物**：1-2 commits / 2-4 files / 40-100 行证据与决策记录（docs/backlog/审查记录），无运行时代码变更。
- **风险与缓解**：外部等待导致长期未结 → 明确 deferred 记录原因 / 责任人 / 触发条件，阶段归档按残余披露；self-scan 环境差异复现 → 保留原始 stderr 与本地记录，交用户裁决；advisory 无修复版本 → 只给建议，不擅自豁免。

---

**残余 / 待人工验收**：M83.5 self-scan 2026-12-19 `verificationsFailed=1`、M84 semver moderate、issue #331 P1 人工验收均在 M85.5 与 `backlog.md`「待人工验收（真实环境，随可用性推进）」/「已知边界与 known-issue」跟踪；不预设关闭。
