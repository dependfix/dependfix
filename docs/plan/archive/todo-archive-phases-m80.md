# M80 人类可读文档分层（2026-12-13 立项 / 2026-12-15 归档）

> **归档**：2026-12-15（用户指令「开始归档」）。阶段正文自 `todo.md` 迁出；原文逐行保留（阶段正文无相对链接）。
>
> **阶段定位**：按 issue #331 的 P0 范围把人类文档与 Agent / 治理文档分成两个平面，按任务重组首页 / README / 顶部导航并新增 CLI / GitHub Action / 平台 / 沙箱四篇任务页；收敛 quick-start 并同步英文页；以 `check:human-docs` 与双路径门禁守住页面合同。
>
> **收口结论**：M80 七原子全部闭环；阶段窗口内追加临时待办「MCP 本地 / 远程能力面区分」由 `5d99af2a` 闭环，同窗口另含 `7d8f9f38`（mixed-instance 跳过计数按告警级累加）与巡检 / 候选登记（`b9b84d70` / `9348dd1e` / `98c1a45e` / `7b583125`）。阶段窗口 `368c7ffd^..7b583125` 首父链 **35 commits**、唯一 diff **74 files / +4287 −2242**（M80 立项 1 + 七原子 7 + 交付登记 1 + MCP 临时待办 1 + 同窗口修复与巡检登记 2 + 阶段外 Dependabot 依赖升级 20 + MCP 候选登记 3；2026-12-15 实测）。逐原子实测容量 7 commits / 40 file-touches / +1,821 −801（按七原子 commit `--numstat` 复算；原执行记录记 −799）。
>
> **审计终态**：M80 规划 R1-R3 Reject → R4 Pass；M80.1-M80.7 逐个 standard depth Pass（0 blocker；证据 `artifacts/review-gate/2026-12-13-m80-1-m80-6.md`）。追加临时待办与同窗口修复未在仓库留审计工件。
>
> **推送与 CI**：M80 七原子与交付登记已推送（`origin/master` 含 `087de94d`；Test / CodeQL ×2 / Deploy VitePress / Run TODO / Publish Docker 全 success）。同窗口本地提交 `5d99af2a` / `7d8f9f38` / `7b583125` 与归档提交待推送；归档时 `git rev-list --count HEAD ^origin/master` 实测 = 3（归档提交另计），核验命令见 [AI 协作规范 §2.P.1](../../standards/ai-collaboration.md#p-1-ahead-状态动态描述原则-避免-staleness)。
>
> **残余**：英文新页仍为中文页兜底入口（P1 翻译）；`ignoreDeadLinks` 保持 `true`（前缀白名单属 P1）；configuration / deployment 拆分、how-to 与排障页属 P1（已登记 backlog 候选「人类文档分层 P1」）；MCP 远程执行评估转远期登记；受保护 / peer-only / 多版本跳过计数仍按包级记 1 次（backlog 候选）。

## 当前阶段：M80 人类可读文档分层（提案 P0 范围；阶段优先级 P1）（2026-12-13 用户指令规划）

> **口径说明**：标题中的「提案 P0 范围」指 issue #331 的 P0 分档，**不是项目优先级 P0**；本阶段优先级为 P1（文档入口与可读性，非交付正确性 / 安全阻断）。
>
> **目标**：按 [issue #331](https://github.com/dependfix/dependfix/issues/331) 的 P0 范围，把人类文档与 Agent / 治理文档分成两个平面：首页 / README / quick-start / 顶部导航按任务重组，新增 CLI / GitHub Action / 平台 / 沙箱 4 个任务页，deployment 沙箱指针翻转，en quick-start 同步，并以 `check:human-docs` 守住页面合同。
>
> **来源**：issue #331（上游提案 `CaoMeiYouRen/cmyr-skills-agents@6f2ff6d`）；[项目确认 comment 7648978163](https://github.com/dependfix/dependfix/issues/331#issuecomment-7648978163)；backlog 候选 2026-12-12 登记（`92f84049`）；用户 2026-12-13 指令「开始规划下一阶段的任务」= **用户授权上收**。项目确认口径：P0 = 3 改（首页 / README / quick-start）+ 4 新（CLI / GitHub Action / 平台 / 沙箱）+ deployment 沙箱指针翻转 + en quick-start 同步；quick-start 预算 **≤100 行**（issue 建议 80 为参考值，项目确认 100）。
>
> **§3.4 交叉核验（2026-12-13 实测）**：
> ① `rg -n '331|人类可读文档' docs/plan/archive docs/plan/todo-archive.md` → 仅 M79 roadmap 分片 / archive-log 的候选登记，无同题实现；
> ② `git log --all --grep='331'` → 仅 `92f84049 docs(plan): 登记人类可读文档分层为 backlog 候选`；
> ③ `git log --oneline -- docs/guide/quick-start.md docs/index.md README.md docs/.vitepress/config.ts` → 仅 M79 文档 / 发布批次，无同题改造；`git log --oneline -- docs/guide/cli.md docs/guide/github-action.md docs/guide/platform.md docs/guide/sandbox.md docs/reference/index.md docs/design/governance/human-readable-docs.md` → 无输出（目标文件均不存在）；ahead 核验：`git rev-list --count HEAD..@{u}` → 0（规划轮工作区基于最新 master）；
> ④ 结论：无重复实施，候选上收成立。
>
> **基线（2026-12-13 实测；测量方 = 规划角色；命令可复算）**：
>
> - 文档总量 250 篇；`docs/guide` 12 / `docs/design` 96 / `docs/plan` 107（`find <dir> -name '*.md' | wc -l`）。
> - `wc -l docs/guide/quick-start.md docs/guide/configuration.md docs/guide/deployment.md` → 469 / 437 / 447。
> - `rg -o '\bM[0-9]{1,3}(\.[0-9]+)?\b' docs/guide | wc -l` → 35；`rg -o --no-filename '\bAC[0-9]+\b' docs/guide | wc -l` → 8；`rg -o --no-filename '\bT[0-9]{3,}\b' docs/guide | wc -l` → 5；`rg -o --no-filename '门禁|验收' docs/guide | sort | uniq -c` → 门禁 46 / 验收 17。
> - `rg -c '^\s+- title:' docs/index.md` → 11 张卡；zh nav 4 项 / en nav 3 项（`sed -n '17,27p' docs/.vitepress/config.ts`）；`gates:docs` 22 项。
> - 与 issue #331 的 2026-12-12 基线差异：docs +2 = M79 todo / roadmap 归档分片；configuration / deployment +14 / +13 = `eec75283`（Axiom 配置与部署说明）；plan 107 = issue 105 + M79 两个分片；guide M / AC 按本次统一 regex 重测 35 / 8（issue 口径 37 / 3，差异来自 M79 文档批次，本计划以 2026-12-13 实测为准）。
>
> **容量基线（逐原子交付物求和，规划轮估算；行数口径 = 新增行 insertions；M80.3 为删除密集型，`git diff --shortstat` 总变更行另计）**：阶段合计 **7 commits / 26-36 files / 1830-2680 新增行**（files 3-4+4-5+2-3+3-5+4-6+5-7+5-6；行数 300-450+180-280+200-300+300-400+250-350+300-450+300-450）。候选原估 P0 约 10 文件 / 900-1100 行 / 2-3 原子；本次重估为 7 原子，增量来自设计稿、门禁适配（parity / contract-freeze）、`check:human-docs` + `check-doc-size`、`test.yml`、参考落地页、en 同步；逐原子仍 ≤7 文件 / ≤450 行。**类型（按主类型计数）**：🛠️2（M80.1 / M80.6）+ 🎨2（M80.2 / M80.3）+ 🚀2（M80.4 / M80.5）+ 🧪1（M80.7）；满足「用户体验 ≥2 + 技术债 ≥1 + 能力扩展 ≥1 + 测试覆盖 ≥1」。
>
> **门禁原子不可拆分判据（M80.6 / M80.7）**：M80.6 是 quick-start 表格迁移前的**双路径兼容层**——`check-guide-parity` / `check-contract-freeze` 同时识别旧 quick-start 与新 CLI / Action 页，保证 M80.3 / M80.4 的每个 commit 自身 `gates:docs` 绿；拆到迁移之后会产生「迁移 commit 红、下一 commit 才绿」的中间态，违反 AI 协作规范 §1.4。M80.7 是 P0 验收门禁（页面合同 + quick-start 预算），拆到下一阶段会让 P0 交付缺少机检证据。
>
> **用户可达性判定（规划规范 §2.6）**：本阶段为文档 / README / 导航改造，不改 CLI / Action / 平台运行时；用户可达性 = 文档站入口与页面可读性，UI 原子验收以「3 条读者路径 + 导航真实目标 + 页面合同」替代运行时 UI 主路径。
>
> **执行顺序**：M80.1 → M80.6（双路径兼容层）→ M80.2 / M80.4 / M80.5（可并行）→ M80.3（目标页就绪后收敛 quick-start）→ M80.7（页面合同机检 + 预算）。
>
> **D 阶段决策点**（条目已给默认值，D 阶段确认或调整并留痕）：D1 顶部导航 3 项（使用 → `/guide/quick-start`、参考 → `/reference/`、GitHub → 外链），logo 回首页，开发 / 项目入口 P2；D2 quick-start 预算 100 行、首个可执行命令 ≤20 行；D3 新增页先中文，仅 en quick-start 同步；D4 `check:human-docs` 只扫正文散文（剥离 fenced code / inline code / URL / 锚点），黑话仅查 6 个无歧义词（收口 / 闭环 / 事实源 / 原子 / 挂接 / 消费方），`门禁` / `验收` / `对齐` / `落地` / `回归` 走 allowlist；D5 `ignoreDeadLinks` 本阶段保持 `true`，P1 清完存量死链后关闭；D6 设计稿落 `docs/design/governance/human-readable-docs.md`；D7 quick-start 预算同源于 `documentation.md §3` 专行（`≤100` / `101-120` / `>120`）：`check:human-docs` 读取该行，101-120 失败；`check-doc-size` 按同一行报告，>120 触发分片阻断（两门禁同向，不冲突）；不改 `check-doc-size.mjs`，不硬编码 100/120；D8 zh quick-start 的 CLI / Action 表迁出后，`check-contract-freeze` 的 `PATHS.quickStartZh` → `docs/guide/cli.md`、`quickStartEn` 保留 en quick-start；`check-guide-parity` 从 `GUIDE_PAIRS['quick-start'].kinds` 移除 `flag` / `action-input`，新增 `cli` pair（zh `cli.md` / en quick-start / `flag`）与 `action` pair（zh `github-action.md` / en quick-start / `action-input`），并在 `HEADING_PAIRS` 补两个 pair 的映射（或显式合法空映射）；`ACTION_INPUT_HEADINGS` 仍是标题文本，不是路径。
>
> **前置 / 风险**：`docs:check:guides` 的 zh / en H2·H3 对齐会在 quick-start 表格迁移时失败 → M80.6 前置兼容层已就绪；导航 / 新页死链 → `check:docs` + `docs:build`；quick-start 内容移出后目标页未就绪 → M80.4 / M80.5 先建目标页；`check:human-docs` 误报 → 剥离代码 / 链接 / 锚点 + allowlist + 单测；设计稿 scope creep → ≤400 行，P1 细节留到下一阶段。

### 进度总览

| 大条目 | 小条目 | 状态 | 提交 | 审计 | 容量 |
|:--|:--|:--|:--|:--|:--|
| M80.1 设计稿与页面合同 | — | [x] 完成 | `12c57055` | Pass（standard） | 1 / 3 / +172 |
| M80.2 首页 / README / 顶部导航 | — | [x] 完成 | `2522d508` | Pass（standard） | 1 / 5 / +130 |
| M80.3 quick-start 收敛 + en 同步 | — | [x] 完成 | `bd4a000b` | Pass（standard） | 1 / 6 / +106 −612 |
| M80.4 CLI / GitHub Action 任务页 | — | [x] 完成 | `8db9ea08` | Pass（standard） | 1 / 6 / +345 |
| M80.5 平台 / 沙箱任务页 + deployment 指针 | — | [x] 完成 | `1fa1e4b3` | Pass（standard） | 1 / 7 / +216 |
| M80.6 文档门禁适配 | — | [x] 完成 | `166cdcb7` | Pass（standard） | 1 / 6 / +340 |
| M80.7 页面合同机检 + quick-start 预算 | — | [x] 完成 | `f7ec8509` | Pass（standard） | 1 / 7 / +512 |

> **规划记录（2026-12-13）**：用户指令「开始规划下一阶段的任务」；候选自 backlog 上收，P0 范围按 backlog 项目确认口径（4 新页含沙箱；quick-start ≤100）。P1（configuration / deployment 拆分、5 how-to、3 排障、全量去编号、`ignoreDeadLinks: false`）留待下一阶段，不在本期范围。规划审计 R1 发现 6 blocker（阈值行提前、parity / contract-freeze 未纳入、循环依赖、`test.yml` 漏接、速查表状态、§3.4 缺证据），已按 7 原子重排。

### M80.1 设计稿与页面合同（P1 🛠️📚）

- **目标**：冻结人类文档 / Agent 治理两个平面、5 类页面合同（编号 1-8）、导航信息架构、P0 / P1 边界、扫描面与 3 条读者路径映射，落设计稿并登记索引。
- **优先级**：P1（设计先行，阻塞后续原子）。
- **范围**：新增 `docs/design/governance/human-readable-docs.md`；`docs/design/governance/index.md`；`docs/i18n/en-US/design/mirror-manifest.md`。
- **验收标准**：
  - AC1：设计稿含两个平面、5 类页面（tutorial / how-to / reference / explanation / troubleshooting）、**编号 1-8 的页面合同**、导航 IA（使用 → `/guide/quick-start`、参考 → `/reference/`、GitHub → 外链）、P0 / P1 / P2 范围、扫描面（仅正文散文，剥离 fenced code / inline code / URL / 锚点）、回滚。
  - AC2：`pnpm run gates:docs` 通过；设计索引与 mirror manifest 有登记。
  - AC3：设计稿 ≤400 行；原子总新增 ≤450 行；不含运行时源码。
- **不做什么**：不写 P0 页面正文；不改 `docs/.vitepress/config.ts`；不改门禁脚本；不加 quick-start 阈值行（M80.7 唯一负责）。
- **依赖**：issue #331；M79 已归档；backlog 候选已上收。
- **交付物**：1 commit / 3-4 files / 300-450 行。
- **风险与缓解**：设计稿过长 → 控制在 400 行内，细节引用 issue #331；与 P1 范围混淆 → 明确 P0 / P1 边界。

### M80.2 首页 / README / 顶部导航（P1 🎨）

- **目标**：首页只保留 3 条读者路径 + 工作原理 + 版本条；README 首屏按任务组织；顶部导航 ≤5 项，P0 3 项（使用 / 参考 / GitHub），内部文档不在一级导航。
- **优先级**：P1（入口痛点优先）。
- **范围**：`docs/index.md`、`README.md`、`docs/.vitepress/config.ts`、`docs/reference/index.md`（参考落地页，含 CLI / Action / configuration / `/guide/api-v1` 入口）、`docs/i18n/en-US/index.md`。
- **验收标准**：
  - AC1：首页仅 3 条读者路径 + 工作原理 + 版本条；无 roadmap / todo / standards 卡片。
  - AC2：顶部导航 3 项，均有真实目标；无内部文档直链；nav ≤5。
  - AC3：README 首屏含 3 条任务入口（如 quick-start / CLI / Action 或平台），无 `M` / `AC` / `T` / 黑话。
  - AC4：参考落地页含 `/guide/api-v1` 入口；`pnpm run gates:docs` 与 `pnpm docs:build` 通过；首页无编号 / 黑话。
- **不做什么**：不改侧栏全量；不新增 development / project 入口（P2）。
- **依赖**：M80.1。
- **交付物**：1 commit / 4-5 files / 180-280 行。
- **风险与缓解**：导航改动导致死链 → `check:docs` + `docs:build`；参考落地页空 → 先放 CLI / Action / configuration / api-v1 四条链接。

### M80.3 quick-start 收敛 + en 同步（P1 🎨）

- **目标**：quick-start ≤100 行，首个可执行命令在前 20 行；把 sandbox / rootless / K8s / GitHub App / 跨大版本内容移出；en quick-start 同步。
- **优先级**：P1（第一入口可用性）。
- **范围**：`docs/guide/quick-start.md`、`docs/i18n/en-US/guide/quick-start.md`。
- **验收标准**：
  - AC1：`wc -l docs/guide/quick-start.md` ≤100；首个可执行命令行号 ≤20。
  - AC2：`pnpm run docs:check:guides` 通过；`pnpm run gates:docs` 与 `pnpm docs:build` 通过（M80.6 兼容层已就绪）。
  - AC3：quick-start 无 `M` / `AC` / `T` / 黑话；移出内容在 M80.4 / M80.5 新页或 deployment 有落点。
- **不做什么**：不全量翻译；不改 CLI 行为；不加重写全部参考内容（迁入新页）；不加阈值行（M80.7）；不改 deployment（M80.5）。
- **依赖**：M80.1；M80.4 / M80.5（目标页先就绪）。
- **交付物**：1 commit / 2-3 files / 200-300 新增行（删除密集型，删除行另计）。
- **风险与缓解**：en / zh H2·H3 对齐失败 → M80.6 前置兼容层已就绪；内容丢失 → 目标页先就绪 + 新页指针 + `check:docs`。

### M80.4 CLI / GitHub Action 任务页（P1 🚀🎨）

- **目标**：新增 CLI 与 GitHub Action 两篇任务页，按页面合同 1-8 组织；quick-start 的 CLI / Action 参考内容迁入；CLI 参数表落 `cli.md`、Action 输入 / 输出表落 `github-action.md`，`Action 输出` 归位到正确 H2。
- **优先级**：P1（任务型入口）。
- **范围**：`docs/guide/cli.md`、`docs/guide/github-action.md`、`docs/.vitepress/config.ts`（侧栏）、`docs/guide/quick-start.md`（链接）、`docs/reference/index.md`（链接）。
- **验收标准**：
  - AC1：两页按合同 1-8；每页 ≤300 行。
  - AC2：迁移完整性——原 quick-start 的 Action 输入表（约 41 行）、Action 输出、CLI 参数表（约 73 行）均有唯一目标落点；`Action 输出` 不再挂在 `## 安全注意事项` 下；无孤立内容；新页表标题保持 `CLI 参数` / `Action 输入参数`，或同步修改 `PATHS.quickStartZhHeading` / `ACTION_INPUT_HEADINGS`，避免四态单测绿但真实抽取为空。
  - AC3：无 `M` / `AC` / `T` / 黑话；链接通过 `check:docs`；`pnpm run gates:docs` 与 `pnpm docs:build` 通过（M80.6 兼容层已就绪）。
- **不做什么**：不做 en 版；不在两处重复全量参数表（单一落点）。
- **依赖**：M80.1。
- **交付物**：1 commit / 3-5 files / 300-400 行。
- **风险与缓解**：表格迁移破坏 parity / contract-freeze → M80.6 前置兼容层已就绪；与 quick-start 重复 → 只保留最短路径，细节链到新页。

### M80.5 平台 / 沙箱任务页 + deployment 指针（P1 🚀🎨）

- **目标**：新增平台与沙箱两篇任务页；deployment 的沙箱段改为指针；为 quick-start 移出的 sandbox / rootless / K8s 内容提供落点。
- **优先级**：P1（任务型入口 + 运维边界）。
- **范围**：`docs/guide/platform.md`、`docs/guide/sandbox.md`、`docs/guide/deployment.md`、`docs/.vitepress/config.ts`（侧栏）、`docs/reference/index.md`（链接）。
- **验收标准**：
  - AC1：两页按合同 1-8；每页 ≤300 行。
  - AC2：deployment 沙箱段指向 sandbox 页；无 `M` / `AC` / `T` / 黑话。
  - AC3：`pnpm run gates:docs` 与 `pnpm docs:build` 通过。
- **不做什么**：不改部署脚本 / Dockerfile；不做 en 版；不负责 quick-start 收敛（M80.3）。
- **依赖**：M80.1。
- **交付物**：1 commit / 4-6 files / 250-350 行。
- **风险与缓解**：deployment 内容重叠 → 只保留指针 + 差异说明；沙箱页过长 → 链到既有 executor 部署文档。

### M80.6 文档门禁双路径兼容层（P1 🛠️🧪）

- **目标**：在 quick-start 表格迁移前，让 `check-guide-parity` / `check-contract-freeze` 同时识别旧 quick-start 与新 CLI / Action 页，保证 M80.3 / M80.4 的每个 commit 自身 `gates:docs` 绿；明确 en 契约表落点。
- **优先级**：P1（迁移前置；不拆到迁移之后：会产生红 commit 中间态）。
- **范围**：`scripts/docs/check-guide-parity.mjs`、`scripts/docs/check-guide-parity.test.mjs`、`scripts/docs/check-contract-freeze.mjs`、`scripts/docs/check-contract-freeze.test.mjs`、`docs/guide/contract-freeze.md`、`docs/standards/documentation.md §2`。
- **验收标准**：
  - AC1：双路径兼容——旧 quick-start 表存在时通过；新 `cli.md` / `github-action.md` 表存在时通过；两者都存在时通过；两者都缺失时失败；`pnpm run docs:check:guides` 与 `pnpm run check:contract-freeze` 在迁移前后均通过。
  - AC2：`check-contract-freeze` 的 `PATHS.quickStartZh` → `docs/guide/cli.md`、`quickStartEn` 保留 en quick-start；`check-guide-parity` 从 `GUIDE_PAIRS['quick-start'].kinds` 移除 `flag` / `action-input`，新增 `cli` / `action` pair（zh 新页 / en quick-start）并在 `HEADING_PAIRS` 补映射；`ACTION_INPUT_HEADINGS` 保持标题文本；若使用合法空映射，保留 H2/H3 数量守卫并补负例，不静默关闭映射守卫；单测覆盖旧 / 新 / 双 / 缺四态。
  - AC3：`contract-freeze.md` 与 `documentation.md §2` 的「quick-start 表 == argsDef」表述改为「zh 新页 / en quick-start 双路径」；`pnpm run gates:docs` 通过。
- **不做什么**：不改 CLI / Action 运行时；不新增门禁；不做全量 parity 重构；不删除 en quick-start 的 extra 表。
- **依赖**：M80.1。
- **交付物**：1 commit / 5-7 files / 300-450 行。
- **风险与缓解**：双路径判定过宽 → 四态单测；en 表与新页表漂移 → 契约测试同源；`HEADING_PAIRS` 映射遗漏 → 逐项列清单。

### M80.7 页面合同机检 + quick-start 预算（P1 🧪）

- **目标**：新增 `check:human-docs`，扫 P0 页面的 `M` / `AC` / `T` 与 6 个黑话词（仅正文散文，剥离代码 / 链接 / 锚点）；读取 `documentation.md §3` quick-start 专行，101-120 失败（>120 由 `check-doc-size` 分片阻断，两门禁同向）；接入 `gates:docs` 与 `test.yml`；单测覆盖 pass / warning / fail。
- **优先级**：P1（阶段末门禁；不拆到下一阶段：P0 交付需要机检证据）。
- **范围**：`scripts/check-human-docs.mjs`、`scripts/check-human-docs.test.mjs`、`scripts/run-doc-gates.mjs`、`package.json`、`.github/workflows/test.yml`、`docs/standards/documentation.md §3`。
- **验收标准**：
  - AC1：`pnpm run gates:docs` 23 项通过；`check:human-docs` 对 P0 页面 0 命中；quick-start ≤100 通过、101-120 由 `check:human-docs` 失败、>120 由 `check-doc-size` 分片阻断（`check:human-docs` 同报失败）；阈值读取 `documentation.md §3` 专行，不硬编码。
  - AC2：`run-doc-gates.test.mjs` 通过（`DOC_GATES` 与 `test.yml` 双向同集合）；`check:human-docs` 单测覆盖预算 pass / warning-fail / over-fail。
  - AC3：`check:human-docs` 单测覆盖编号 / 黑话 / 代码与链接剥离 / allowlist；阈值解析复用 `check-doc-size.mjs` 导出的 `parseThresholdTable`（或共享 helper），不复制解析逻辑；`pnpm run lint:check` 0 error；`pnpm run typecheck` 通过（脚本无 TS 变更时说明）。
- **不做什么**：不检查全量 `docs/design` / `docs/plan`；不强制 frontmatter；不做全量黑话治理（P1）；不改 `check-doc-size.mjs`；quick-start 预算阈值只从 `documentation.md §3` 读取（不硬编码）。
- **依赖**：M80.2 - M80.6（P0 页面与兼容层就绪）。
- **交付物**：1 commit / 5-6 files / 300-450 行。
- **风险与缓解**：存量页面命中 → 只扫 P0 页面 + allowlist；门禁误报 → 剥离代码 / 链接 / 锚点 + 单测；`test.yml` 集合不一致 → 定向 `run-doc-gates.test.mjs`。

### 执行记录

> 规划轮（2026-12-13）：M80 立项，7 原子待 D 阶段执行；基线、容量、类型平衡与 D 阶段决策点见上。执行期回填每个原子的提交 / 审计 / 实际容量。
>
> 执行轮（2026-12-13）：7 原子全部交付（`12c57055` / `166cdcb7` / `1fa1e4b3` / `8db9ea08` / `2522d508` / `bd4a000b` / `f7ec8509`）。实际容量 7 commits / 40 file-touches（唯一文件约 30）/ +1,821 −799（新增行在规划区间内，M80.3 为删除密集型）。审计：7 个原子逐个 standard depth，0 blocker。实测读数：quick-start 469 → 56 行、首个命令第 15 行；en quick-start 489 → 400 行（保留 CLI / Action 参考表）；首页 3 条读者路径；导航 3 项；`gates:docs` 22 → 23 项；P0 页面编号与黑话 0 命中。注入标定：quick-start 106 行时 `check:human-docs` 失败、`check-doc-size` 仅 warning；126 行时两者同时失败，还原后通过。未覆盖边界：英文新页仍为中文页兜底入口（P1 翻译）；`ignoreDeadLinks` 保持 true（deferred）；configuration / deployment 拆分属 P1。

### 追加临时待办（不占阶段条目编号）

- **MCP 本地 / 远程能力面区分（2026-12-14 用户授权追加；来源 backlog 2026-12-14 候选）**
  - **目标**：在单包内显式区分 local / platform 能力面，消除同名工具的后端歧义；不拆包、不新增远程写。
  - **范围**：`packages/mcp/src/platform.ts`（profile 解析 / 本地执行守卫）、`packages/mcp/src/index.ts`（capabilities tool + 标注）、`packages/mcp/src/tools/{capabilities,run-scan,fix-dependency,cleanup-branches,pnpm-audit.tool}.ts`、`packages/mcp/src/tools/schemas.ts`、对应测试、`packages/mcp/README*.md`、`docs/design/governance/mcp-server.md`。
  - **验收**：`DEPENDFIX_MCP_PROFILE=local|platform` 生效且兼容旧 `DEPENDFIX_MCP_BACKEND`；`capabilities` 返回 profile / 读写工具 / 平台配置（不含 key）；platform profile 下 4 个本地执行 tool 明确拒绝；`pnpm --filter @dependfix/mcp test`、`pnpm run lint:check`、`pnpm typecheck`、`pnpm run gates:docs` 通过。
  - **依赖 / 不做**：`run_scan` 工作目录隔离由 backlog 候选另行实施，本项不修改 `run-scan.ts` 的 workDir；不拆包、不新增 remote execute、不做破坏性工具重命名。
  - **风险**：`auto` + 平台配置下本地执行由「隐式可用」变为「显式拒绝」，属行为变更 → README 迁移说明 + `capabilities` 提示；旧客户端可设置 `DEPENDFIX_MCP_PROFILE=local` 恢复。
  - **容量影响**：M80 已交付、待归档；本项为追加临时待办（不占阶段条目编号），预计 1-2 commits / 约 20 files，仅占用执行预算，未触发 §3.1.1 再平衡阈值（阶段原子条目数不变）。
  - **执行记录（2026-12-14）**：由 `5d99af2a feat(mcp): 区分本地与平台能力面` 交付（33 文件 / +475 −122；含 profile 解析、`capabilities`、4 个本地执行 tool 守卫、测试与 README / 设计稿 / contract-freeze / skill 副本同步）。同窗口 `7d8f9f38 fix(engine): mixed-instance 跳过计数按告警级累加` 另修分组逐包升级 skip 分支按包级计数的问题；其余受保护 / peer-only / 多版本跳过计数登记 backlog 候选。
