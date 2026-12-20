# M85 人类文档 P2、平台隔离与回滚计数可信收口（2026-12-19 立项 / 2026-12-20 归档）

> **归档**：2026-12-20（按 [规划规范 §1.1 阶段切换闸门](../../standards/planning.md#_1-1-硬性约束) 与 [§4 阶段归档流程](../../standards/planning.md#_4-阶段归档流程) 执行）。阶段正文自 `todo.md` 迁出；原文逐行保留（相对链接按 `archive/` 目录改指：`../design/*` → `../../design/*`、`../standards/*` → `../../standards/*`、`archive/index.md` → `index.md`）。
>
> **阶段定位**：用户 2026-12-19 最终裁定 **A+B+C**（A 人类文档分层 P2 / B 平台容器执行器仓库级隔离 / C 选择性回滚计数一致性修复），E1/E2 并行、D 留 backlog、E3 只读评估；7 原子全部闭环。
>
> **收口结论**：7/7 原子闭环（M85.1-M85.3 文档 P2；M85.4 回滚计数；M85.5 E1/E2 deferred + E3 只读评估；M85.6-M85.7 平台隔离设计 + compose 静态护栏）；独立 Review Gate 执行 Round 1 Reject → 修复 → Round 2 Pass（证据 `artifacts/review-gate/2026-12-20-m85-execution.md`）。E1/E2 外部条件未就绪按 D9 保持 deferred，真实 rootless Docker / `SANDBOX_E2E_TOKEN` / `WITH_DOCKER_CLI=true` 镜像构建未证实；issue #331 保持 open 未关闭。
>
> **容量**：M85 相关 10 commits（候选规划 `7fb04630` + 立项 `80884d29` + 7 原子执行 `257cf089`..`ef0711e9` + 回填 `d9d2b4ea`；26 unique files / 逐提交合计 +1215 −105，2026-12-20 实测；2.0.0 后续 3 提交 `796db633` / `19c03d22` / `4eed8514` 为阶段外，不计入）。
>
> **推送与 CI**：M85 实现 8 提交已推送 `origin/master=d9d2b4ea`（2026-12-20；推送触发的 Test / Publish Docker Image / CodeQL ×2 / Deploy VitePress / Run TODO to Issue 共 6 个 workflow runs 全 success）；本归档文档提交待推送。
>
> **残余**：E1 人工 n=1 可用性测试与 `docs:dev` 搜索冒烟、E2 平台 self-scan 完整 lint stderr 保持 deferred；真实 rootless Docker / `SANDBOX_E2E_TOKEN` / `WITH_DOCKER_CLI=true` 镜像构建未证实；E3 `semver` moderate 建议 overrides `semver: ^7.8.6` 待用户批准；issue #331 仍未关闭，均见 `backlog.md`。

## 当前阶段：M85 人类文档 P2、平台隔离与回滚计数可信收口（2026-12-19 最终裁定 A+B+C + E1/E2 并行）

> **口径说明**：用户 2026-12-19 最终裁定下一阶段组合为 **A（人类文档分层 P2）+ B（平台容器执行器仓库级隔离）+ C（选择性回滚计数一致性修复），E1/E2 并行**（[2026-12-19-next-stage-candidates.md](../../design/governance/2026-12-19-next-stage-candidates.md)）；A 仅做 P2（P1 新增页英文全量翻译留 backlog），D（发布窗口取证）留 backlog，E3（semver moderate 只读评估）纳入 M85.5。本阶段 7 原子：M85.1-M85.3 A、M85.4 C、M85.5 E1/E2/E3、M85.6-M85.7 B；已进入执行。
>
> **阶段优先级**：P2-P3（M85.1-M85.3 文档 P2；M85.4 工程正确性 P2；M85.5 并行验证与安全评估 P3；M85.6 B 部署设计 P2；M85.7 B 安全护栏与回归 P2）。
>
> **目标**：补齐人类文档 P2 入口页、页面模板与 `llms.txt` / frontmatter / 搜索评估资产，收口 issue #331 P2 交付面（issue 状态由所有者决定）；把平台容器执行器仓库级隔离落成可部署、可验证的安全路径（默认安全 / rootless opt-in / 降级披露 / 回退）；修复选择性回滚后的 engine summary 与 alertOutcomes 计数漂移；并行推进 E1/E2/E3 验证与安全评估。
>
> **来源**：用户 2026-12-19 最终裁定 A+B+C（候选规划 D1-D5 及补充纳入 B）；backlog 候选「人类文档分层 P2 入口页、页面模板与 llms.txt」「平台容器执行器仓库级隔离部署化」「选择性回滚后 summary 与 alertOutcomes 计数漂移」上收；M84 已归档；open issue #331；M83.5 self-scan 残余与 M84 semver moderate 残余。
>
> **规划输入（2026-12-19）**：`master` 工作区干净；基线 HEAD `56f6c4c1`（本地领先 `origin/master` 3 commits，M84 归档 + 候选规划 + M85 初版立项）；open PR 0 / open issue 1（#331）；M84 已于 2026-12-19 归档；候选池 6 项（最终上收 A / B / C 3 项后 3 项）。
>
> **§3.4 交叉核验（2026-12-19 实测）**：
> ① 归档扫描：`rg -n "人类文档分层 P2|/project|llms\\.txt|页面模板|alertOutcomes.*回滚|回滚.*alertOutcomes|计数漂移" docs/plan/todo-archive.md docs/plan/archive/todo-archive-phases-*.md` → 4 行 = M82 / M83 的候选或未实现说明 3 行 + M66 `/projects` 路径误匹配 1 行；无同题闭环实施。
> ② git log 核验：`git log --all --oneline -- docs/.vitepress/config.ts packages/engine/src/app/verification-checkpoint.ts` 仅历史配置 / checkpoint 提交；`git log --all --oneline --grep="人类文档分层 P2"`、`--grep="llms.txt"`、`--grep="alertOutcomes"` 均无同题实现提交；无 P2 文档页 / 模板或回滚 alertOutcomes 修复提交。
> ③ 代码 anchor：`docs/.vitepress/config.ts:20-28` zhNav / enNav 仅 3 项，无 `/project` 或 `development` 入口；`docs/project`、`docs/development` 不存在；`docs` 下无 `*template*` 文件；`packages/engine/src/app/verification-checkpoint.ts:394-409` 的 `restoreProgressAndActions` 仅恢复 actionsLength / allErrors / progress / summary，`rg -n "alertOutcomes"` 0 命中；checkpoint 相关测试亦 0 命中 `alertOutcomes`。
> ④ 决策前提一致：用户 2026-12-19 最终选定组合 A+B+C，E1/E2 并行；A 仅 P2、D 留 backlog、E3 只读评估；M84 已归档，无「参考 NNN 实施」类矛盾前提。
> ⑤ backlog 同步：从候选评估段移除 P2 人类文档、平台容器执行器仓库级隔离、选择性回滚计数 3 条，候选池 6 → 3（双轴 3/3）；保留 en-US 设计镜像、major tag、P1 英文翻译；E1/E2 仍在待人工验收段，E3 在已知边界段由 M85.5 评估。
> ⑥ 规划前（变更前）基线：`todo.md` 21 行 / 642 字符；`roadmap.md` 126 行 / 24,981 字符；`backlog.md` 415 行 / 36,828 字符 / 候选 6 项；终态见 [archive/index.md](index.md) §4；`gates:docs` 23 项；`check:doc-governance` 阻断 0 / warning 0；open issue 1 / PR 0。
>
> **容量基线（逐原子交付物求和，规划估算；行数口径 = 新增行 insertions；测量方 = 规划角色，执行期以 `git diff --shortstat` 校准）**：阶段合计 **8-14 commits / 22-37 files / 670-1,400 行**；逐原子 commits 1-2 + 1-2 + 1-2 + 2-3 + 1-2 + 1-2 + 1、files 3-5 + 5-7 + 3-5 + 3-6 + 2-4 + 4-7 + 2-3、行数 80-160 + 100-200 + 100-220 + 150-300 + 40-100 + 150-300 + 50-120。**类型**：📚/🎨3（M85.1-M85.3 文档站 UX）+ 🛠️/🧪1（M85.4）+ 🧪1（M85.5）+ 🔍/📚1（M85.6）+ 🛡️/🧪1（M85.7）；用户 2026-12-19 已裁定最终组合，本轮不含能力扩展项；M85.4 / M85.6 / M85.7 可与文档项并行。
>
> **用户可达性判定（规划规范 §2.6）**：M85.1 / M85.2 / M85.3 为 **UI（文档站页面 / 路由 / 静态产物）**，入口 = `docs/.vitepress/config.ts` nav/sidebar + `/project` `/development` + 文档站模板页；验收 = 实际路由可达、页面合同、`docs:build` / 链接与锚点门禁（静态内容无交互空态 / 错误态）；M85.4 为 **API-only ②**（由运行 summary / 日志 / 平台 ScanResult 承载，无新增平台 UI）；M85.5 为验证型 / **API-only ②**（E1 人工验收记录、E2 平台日志、E3 CLI 审计与 backlog 记录，不新增平台 UI）；M85.6 为文档站治理/指南 **UI**（部署与沙箱排障语义，无平台界面改动）；M85.7 为 **API-only ①**（静态安全护栏测试与既有降级/镜像回归，无新增 UI）。
>
> **执行顺序**：M85.1 → M85.2 → M85.3；M85.4、M85.6、M85.7 可并行；M85.5 的 E1/E2 并行推进、E3 只读评估贯穿。
>
> **已决决策（用户 2026-12-19）**：
> - 最终组合 A+B+C；A 仅 P2（P1 英文翻译保留 backlog）；E1/E2 并行；D 留 backlog；E3 只读评估。
>
> **D 阶段默认决策点（执行时确认或调整并留痕）**：
> - D6（M85.2）：模板按 M80 设计 5 类页面各 1 个；试用页优先项目 / 开发入口或最短 how-to；不新增交互组件。
> - D7（M85.3）：`llms.txt` 若关键页可枚举 ≥20 且构建成本低则生成并入门禁，否则记录 no-go 理由与重开条件；frontmatter 与中文分词搜索只做评估，不默认全站改写或引入运行时依赖。
> - D8（M85.4）：优先快照 / 恢复 `alertOutcomes` 并与 actions / progress / summary 对齐；保留 `ROLLBACK_GRANULARITY_DEGRADED` 等审计类条目；不修改非回滚路径语义。
> - D9（M85.5）：E1/E2/E3 外部条件未就绪时记录 deferred（原因 / 责任人 / 触发条件），不声称闭环、不阻塞其他原子；不关闭 issue #331、不修改安全豁免台账、不升级依赖，未经用户批准不落地代码修改。
> - D10（M85.6）：默认部署保持 container-only + 默认镜像无 docker CLI；仓库级隔离仅 rootless socket opt-in；禁止宿主 `/var/run/docker.sock` / privileged DinD / PATH 隐藏冒充隔离；每仓选择沿用 `executorKind`/`sandboxImage`，失败回退 container 并展示原因；真实 rootless 取证缺失只登记未证实。
> - D11（M85.7）：新增静态护栏测试锁定 compose/Dockerfile 默认与 opt-in 安全不变量，不改默认镜像内容/底包/运行时；真实 sandbox e2e 条件不满足时保留 gated skip 并登记外部输入。
>
> **前置 / 风险**：
> - M85.1-M85.3：文档站 nav / 侧栏 / 跨 locale 死链与预算；每 commit 跑 `gates:docs` / `docs:build`；模板先最小合同，llms / 搜索评估只做决策不扩运行时。
> - M85.4：outcome 语义可能影响失败审计保留；先补定向回归测试并确认 snapshot vs rebuild 语义，不改非回滚路径；若牵出跨模块契约重写则退回设计先行。
> - M85.5：n=1 受试者、人工浏览器、平台 self-scan 回执与 npm advisory 属外部 / 人工依赖；未取得证据不得写绿；semver moderate 的升级 / 豁免必须另获用户批准。
> - M85.6 / M85.7：默认 compose / 镜像不得引入宿主 root socket 或提权；真实 rootless Docker 与 `SANDBOX_E2E_TOKEN` 当前不可得，需外部环境取证；静态护栏按去注释文本解析，需配反例防脆。
> - D（发布窗口）留 backlog，不占本阶段容量。

### 进度总览

| 大条目 | 小条目 | 状态 | 提交 | 审计 | 容量 |
|:--|:--|:--|:--|:--|:--|
| M85.1 `/project` 与 `development` 入口页 | — | [x] 完成 | `33a5ab92` | Pass（执行复审 Round 2） | 3 / +129 |
| M85.2 页面模板与试用 | — | [x] 完成 | `923cfb1b` | Pass（执行复审 Round 2） | 8 / +204−4 |
| M85.3 文档站 P2 评估与收口 | — | [x] 完成 | `d4b7ea4a` | Pass（执行复审 Round 2） | 3 / +48 |
| M85.4 选择性回滚计数一致性修复 | — | [x] 完成 | `257cf089` | Pass（执行复审 Round 2） | 3 / +155−4 |
| M85.5 并行验证与安全评估（E1/E2/E3） | — | [x] 完成（E1/E2 deferred） | `ef0711e9` | Pass（执行复审 Round 2） | 3 / +42 |
| M85.6 平台容器执行器仓库级隔离设计与部署方案 | — | [x] 完成（真实 rootless 未证实） | `0239e184` | Pass（执行复审 Round 2） | 6 / +80−2 |
| M85.7 容器隔离静态护栏与降级回归 | — | [x] 完成 | `d6ffd37d` | Pass（执行复审 Round 2） | 1 / +146 |

> **规划记录（2026-12-19）**：用户最终裁定 A+B+C，E1/E2 并行（[候选规划](../../design/governance/2026-12-19-next-stage-candidates.md)）；backlog 6 → 3；M85 初版 A+C 范围已补充 B 为 7 原子；执行期回填见下方各原子执行记录（2026-12-20 全部可交付原子闭环，E1/E2 按 D9 登记 deferred，阶段待归档）。

### M85.1 `/project` 与 `development` 入口页（P2 📚）

- **目标**：新增 `/project` 与 `development` 两个入口页并接入文档站导航 / 侧栏 / 首页 / README，补齐 M80 设计 P2 入口缺口。
- **范围**：`docs/.vitepress/config.ts`（nav / sidebar）；新增 `docs/project/index.md`；新增 `docs/development/index.md`；`docs/index.md` 必要时补入口链接；`README.md` 必要时补开发 / 项目入口；遵循 [human-readable-docs.md](../../design/governance/human-readable-docs.md) 页面合同与 nav 约定。
- **验收标准**：
  - AC1：`/project`、`development` 路由可构建并可从 zh 文档站导航 / 侧栏到达；`pnpm run check:docs`、`pnpm run gates:docs`、`pnpm docs:build` 全部通过。
  - AC2：两页均按 M80 页面合同组织（解决什么 / 适合谁 / 前置 / 最短路径 / 验证 / 失败修复 / 下一步或等价内容），无内部编号 / 禁用黑话回归（`check:human-docs` / review）。
  - AC3：不引入死链、跨 locale 断链或超预算长文；页面行数在文档规范健康窗口内。
- **不做什么**：不重译正文（P1 英文翻译留在 backlog）；不新增运行时功能、不改 `docs/guide` 既有内容；不引入新依赖或交互组件。
- **依赖**：M80 / M82 已归档；`human-readable-docs.md` §5.3 P2；issue #331；用户 2026-12-19 裁定 D1/D3。
- **交付物**：1-2 commits / 3-5 files / 80-160 行文档；`docs/.vitepress/config.ts`、`docs/project/index.md`、`docs/development/index.md`、必要时 `docs/index.md` / `README.md`。
- **风险与缓解**：nav / 跨 locale 链接易断 → 每次提交跑 `gates:docs` / `docs:build`；入口内容膨胀 → 按合同只留最短路径，细节链到既有 guide。
- **执行记录（2026-12-20）**：`33a5ab92` 新增 `docs/project/index.md`、`docs/development/index.md`，`docs/.vitepress/config.ts` 接入 zh 导航「项目」与 `/project/` `/development/` 侧栏；`gates:docs` 23 项 / `docs:build` 通过，产物 `docs/.vitepress/dist/{project,development}/index.html` 存在；AC1-AC3 达成。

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
- **执行记录（2026-12-20）**：`923cfb1b` 新增 `docs/development/templates/` 五类模板与索引（6 文件），`docs/development/index.md` 作为模板试用页并补模板入口，`docs/.vitepress/config.ts` 侧栏补 `/development/templates/`；`gates:docs` 23 项 / `docs:build` / `check:human-docs` 通过；AC1-AC3 达成。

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
- **执行记录（2026-12-20）**：`d4b7ea4a` 新增 `docs/design/governance/2026-12-19-docs-p2-evaluation.md`，明确 `llms.txt` 暂不生成、全量 frontmatter 暂不批量补齐、保留 VitePress 本地搜索并给出重开条件；设计索引与 en-US mirror 登记；`gates:docs` 23 项通过；AC1-AC3 达成。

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
- **执行记录（2026-12-20）**：`257cf089` checkpoint 快照/恢复 `alertOutcomes`，与 summary / actions / progress 同步退回；回归测试改用真实告警键与记录辅助并校验 `computeSummary` / `buildRunResult` 的 `alertsFixed` / `alertsUnfixed` / skipped 一致，保留 `ROLLBACK_GRANULARITY_DEGRADED`；定向测试 2 文件 / 13 passed；AC1-AC3 达成。

### M85.5 并行验证与安全评估（E1/E2/E3）（P3 🧪）

- **目标**：并行收口 E1（诊断与可用性验收/搜索冒烟）、E2（M83.5 self-scan lint 差异）、E3（semver moderate 只读评估），把外部/人工依赖转为可审计证据或明确 deferred。
- **范围**：E1 n=1 可用性测试与 `docs:dev` 搜索冒烟（按 `backlog.md`「待人工验收（真实环境，随可用性推进）」/「M82 P1 人工可用性测试与 docs:dev 搜索冒烟」）；E2 platform self-scan 回执 / 平台 lint stderr 对照（`backlog.md`「M83 平台权限与交付链路可信收口残余」）；E3 `semver` moderate `GHSA-rfgr-cjwv-66j6` 只读影响面 / 修复版本评估（写入 `backlog.md`「已知边界与 known-issue」段）；必要时更新 `docs/plan/backlog.md` / `docs/design/governance/audit-ledger.md`；不预设运行时代码改动。
- **验收标准**：
  - AC1：E1 产出受试者环境、步骤、耗时、通过 / warning / fail 结论与 `403` / `OOM` / `lockfile` / `token` 搜索前 3 结果记录；未执行时登记原因 / 责任人 / 触发条件。
  - AC2：E2 有平台 full lint stderr 与本地输出对照结论；若差异仍存则记录用户裁决（max-warnings / 镜像口径等），不把未证实 self-scan 写成绿。
  - AC3：E3 产出 advisory 影响面、修复版本与升级 / 豁免建议（只读）；安全豁免若后续采用必须另经用户批准并按 [security.md §5.9](../../standards/security.md#_5-9-发布前安全告警门禁-dependabot-alerts-code-scanning-2026-10-29-用户决策) 登记。
- **不做什么**：不关闭 issue #331（需项目所有者另行决定）；不擅自升级依赖 / 改豁免台账 / 改平台镜像或代码；不把外部条件未就绪写成通过。
- **依赖**：受试者 / 人工浏览器；平台下一次 self-scan 回执与完整日志；npm advisory 数据；用户 / 所有者裁决。E1/E2/E3 可并行，不阻塞其他原子。
- **交付物**：1-2 commits / 2-4 files / 40-100 行证据与决策记录（docs/backlog/审查记录），无运行时代码变更。
- **风险与缓解**：外部等待导致长期未结 → 明确 deferred 记录原因 / 责任人 / 触发条件，阶段归档按残余披露；self-scan 环境差异复现 → 保留原始 stderr 与本地记录，交用户裁决；advisory 无修复版本 → 只给建议，不擅自豁免。
- **执行记录（2026-12-20）**：`ef0711e9` 新增 `docs/design/governance/2026-12-20-m85-parallel-verification.md` 并在 `backlog.md` 回填：E1 缺 n=1 受试者与人工浏览器、E2 缺平台完整 lint stderr（本地非修复对照 exit 0 / 10 warnings）均登记 deferred（原因 / 责任人 / 触发条件）；E3 完成 `GHSA-rfgr-cjwv-66j6` 只读评估（仅 dev 链 `@intlify/eslint-plugin-vue-i18n>semver@7.8.5`；生产链 7.8.6 / 6.3.2 已修复；建议 overrides `semver: ^7.8.6` 待用户批准，不改依赖 / 豁免台账）；AC1-AC3 按 D9 口径达成（未写通过、未关闭 issue）。

### M85.6 平台容器执行器仓库级隔离设计与部署方案（P2 🔍📚）

- **目标**：冻结平台容器执行器仓库级隔离的部署路径、默认安全边界、opt-in 步骤、回退与降级判读，把既有 sandbox 执行器与仓库级 `executorKind` / `sandboxImage` 能力落成可复制的运维方案。
- **范围**：新增 `docs/design/governance/platform-container-isolation.md`；`docs/design/governance/index.md`；`docs/i18n/en-US/design/mirror-manifest.md`；`docs/guide/sandbox.md`；`docs/guide/deployment.md`；必要时 `docs/design/governance/platform-image-variants.md` 风险指针。
- **验收标准**：
  - AC1：设计文档冻结部署形态矩阵、默认 compose 容器形态、opt-in rootless socket、显式禁止 `docker.sock` / `privileged` / DinD / PATH 隐藏、每仓 `sandboxImage` / `executorKind` 与降级披露、回退步骤与非目标。
  - AC2：sandbox / deployment 指南给出可复制 opt-in 与回退命令、`GET /api/sandbox/self-check` 判读、每仓切换与运行详情降级可见性说明；不引入默认 compose 提权。
  - AC3：`check:docs` / `gates:docs` / `docs:build` 通过；设计索引与 mirror 登记完整；真实 rootless Docker 取证若不可得明确标记未证实。
- **不做什么**：不改镜像基础 tag / digest；不改变默认 compose 为 sandbox；不添加宿主 `docker.sock` / `privileged`；不把 PATH 隐藏当作隔离；不新增运行时依赖。
- **依赖**：现有 `Dockerfile` `WITH_DOCKER_CLI`、`docker-compose.sandbox.yml`、`SandboxExecutor` / self-check、`Repository.executorKind` / `sandboxImage`；`f773b1f1`；B 候选；真实 rootless 环境为外部项。
- **交付物**：1-2 commits / 4-7 files / 150-300 行文档。
- **风险与缓解**：文档与实现漂移 → 引用源码 / 测试 anchor，并在 M85.7 加静态护栏；部署步骤误用 root socket → 文档多处显式禁止并测试检查 compose 文件；真实环境不可得 → 以未证实登记，不伪造。
- **执行记录（2026-12-20）**：`0239e184` 新增 `docs/design/governance/platform-container-isolation.md`，同步 `docs/guide/sandbox.md`、`docs/guide/deployment.md` 回退步骤、`platform-image-variants.md` 风险指针、设计索引与 mirror；`docs:build` / `gates:docs` 23 项通过；真实 rootless Docker 与 `WITH_DOCKER_CLI=true` 镜像构建未证实并保持登记；AC1-AC3 达成。

### M85.7 容器隔离静态护栏与降级回归（P2 🛡️🧪）

- **目标**：用自动化护栏锁定容器隔离部署安全不变量，并回归既有降级 / 每仓镜像 / 配置校验路径。
- **范围**：新增 `apps/platform/docker/compose-isolation.test.mjs`（解析 `docker-compose*.yml` 与 `Dockerfile` 默认参数，断言默认 compose 无 `docker.sock` / `privileged`、sandbox override 仅 rootless socket + `profile sandbox` + `PUID` / `PGID`、`WITH_DOCKER_CLI` 默认 `false`）；核对并运行既有 sandbox 测试（`sandbox-executor` / `sandbox-self-check` / `sandbox-failover`、`scans.e2e` case 11、`repos-crud` sandbox e2e 等）；必要时同步设计验证矩阵。
- **验收标准**：
  - AC1：新静态测试通过，且默认 compose 出现宿主 `docker.sock` / `privileged` 时失败、sandbox override 出现 root socket / `privileged` 时失败、`WITH_DOCKER_CLI` 默认 `true` 时失败。
  - AC2：`sandbox_unavailable` 降级披露、每仓 `sandboxImage` / `executorKind` 校验与回显的既有定向测试 / e2e 通过并记录证据；无 rootless Docker 时明确未证实。
  - AC3：`pnpm run lint:check` / `typecheck` / 相关测试 / `build` 通过；不新增运行时依赖。
- **不做什么**：不改默认（container 执行器）或 Dockerfile 底包；不挂载宿主 socket / 不提权；不伪造真实 rootless 执行证据；不改目标仓库验证链语义。
- **依赖**：M85.6 设计口径；现有 Dockerfile / compose / sandbox 代码与测试；真实 rootless 环境 / `SANDBOX_E2E_TOKEN` 为外部输入。
- **交付物**：1 commit / 2-3 files / 50-120 行（测试 + 必要时设计验证矩阵同步）。
- **不可拆分判据**：本原子（第 7 项）与 M85.6 同属 B 平台容器执行器仓库级隔离的交付闭环——M85.6 冻结部署路径与安全边界，M85.7 用自动化护栏锁定这些不变量并回归降级路径；若拆到下一阶段，会留下「已有部署口径但无回归护栏」的可回归中间态，安全不变量可能在建档后被静默改坏，故必须与 M85.6 同阶段交付。
- **风险与缓解**：文本解析测试过脆 → 去注释 + 匹配关键键 / 路径并配反例；既有 e2e 依赖真实环境 → gated 用例缺失时记录未证实，不虚报；新测试与 CI compose config 重复 → 保留两者（静态安全断言 + YAML 语法校验）。
- **执行记录（2026-12-20）**：`d6ffd37d` 新增 `apps/platform/docker/compose-isolation.test.mjs`（6 passed，含默认/sandbox/构建参数篡改反例）；既有 sandbox 相关单测 8 文件 / 202 passed；平台 e2e `scans.e2e` case 11 与 `repos-crud` sandbox 入口 2 passed；真实 rootless 与 gated e2e 未证实；AC1-AC3 达成。

---

**残余 / 待人工验收**：M83.5 self-scan 2026-12-19 `verificationsFailed=1`、M84 semver moderate、issue #331 P1 人工验收均在 M85.5 与 `backlog.md`「待人工验收（真实环境，随可用性推进）」/「已知边界与 known-issue」跟踪；不预设关闭。
