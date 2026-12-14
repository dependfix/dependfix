# 人类可读文档分层设计（M80 设计稿）

> 状态：✅ 已落地并归档（2026-12-15，M80 七原子 + MCP 能力面追加临时待办；页面正文与门禁同批上线）
> 来源：[issue #331](https://github.com/dependfix/dependfix/issues/331) + [项目确认 comment 7648978163](https://github.com/dependfix/dependfix/issues/331#issuecomment-7648978163)（2026-12-12 项目所有者确认口径）
> 范围：只约束人类文档平面（首页 / README / `docs/guide` / `docs/reference`）；`AGENTS.md`、`docs/standards`、`docs/plan`、`docs/design` 继续沿用现有规范，不因本稿改变写作口径。

## 1. 背景与目标

dependfix 的文档可审计性已经完整，但人类可读性下降：quick-start 469 行同时承担快速开始、CLI 参考、Action 参考与运维手册四种职责；文档首页 11 张卡片混入路线图、当前任务与项目规范；顶部导航把「架构设计」「路线图」放到一级入口；用户文档里出现 `M` / `AC` / `T` 编号与内部术语（收口 / 闭环 / 事实源等）。根因不是「写得少」，而是同一套文档同时服务新用户、贡献者、维护者与 AI Agent，四类读者的信息需求互相冲突。

目标：

1. 把人类文档与 Agent / 治理文档分成两个平面，平面由导航、侧栏与页面合同定义，**不做物理双树**（目录不动，避免打断 `check:docs` 的链接面与既有源码指针）。
2. 首页 / README / quick-start 按「读者任务」重组；新增 CLI、GitHub Action、平台、沙箱四篇任务页承接 quick-start 迁出内容。
3. 以 `check:human-docs`（编号 / 黑话 / quick-start 预算）与 `check-doc-size`（行数）守住页面合同。

非目标（本阶段不做）：`configuration` / `deployment` 完整拆分、5 个 how-to、3 篇排障、全量用户文档去编号、`ignoreDeadLinks: false`、全量翻译、`/project` 入口页、`llms.txt`、页面模板、`docs/` 物理重组。

## 2. 两个平面

| 平面 | 承载 | 入口 | 写作口径 |
|:--|:--|:--|:--|
| 人类文档平面 | 根 `README.md`、`docs/index.md`、`docs/guide/quick-start.md`、CLI / Action / 平台 / 沙箱任务页、`docs/reference/`、`docs/guide/{configuration,deployment,api-v1,tech-stack,auto-merge}.md` | 顶部导航（使用 / 参考 / GitHub）+ 首页三条读者路径 + 侧栏「指南」「参考」 | 页面合同 1-8；禁用 `M` / `AC` / `T` 编号与 6 个黑话词；版本历史进 CHANGELOG |
| Agent / 治理平面 | `AGENTS.md`、`docs/standards`、`docs/plan`、`docs/design`、`docs/research` | 侧栏「项目规范」「规划」「设计」「调研」；不进一级导航 | 沿用既有规范（允许阶段 / 任务编号与审计术语） |

边界：两个平面共享同一 VitePress 站点与同一个 `docs/` 目录；「平面」是信息架构约束，不是目录约束。内部文档保持公开（迁私有需同步 224 篇文档与跨链，收益低于成本，且削弱可审计性）。

## 3. 页面类型与页面合同

### 3.1 五类页面

| 类型 | 用途 | dependfix 落点 |
|:--|:--|:--|
| tutorial（教程） | 带读者走通第一件事 | `docs/guide/quick-start.md` |
| how-to（任务） | 完成一件具体任务，可跳读 | `docs/guide/{cli,github-action,platform,sandbox}.md`、`deployment.md` |
| reference（参考） | 查参数 / 字段 / 端点 | CLI 参数表、Action 输入 / 输出表、`configuration.md`、`api-v1.md`、`docs/reference/index.md` |
| explanation（解释） | 讲清概念与取舍 | 任务页的「为什么」小节、`tech-stack.md` |
| troubleshooting（排障） | 症状 → 原因 → 修复 → 验证 | 任务页「失败与修复」小节；独立排障页属 P1 |

### 3.2 页面合同（编号 1-8）

P0 的 8 篇人类文档（首页、README、参考落地页、quick-start、cli、github-action、platform、sandbox）按下列顺序组织；参考落地页与既有指南页从第 1 条起逐条对齐，允许按页面类型省略不适用条目（省略须在新页 review 时说明）。

1. **本页解决什么**：一句话任务陈述；同时写明适合谁（本地试用 / CI 接入 / 自托管运维 / 排障）。
2. **前置条件**：Node / pnpm / Docker / token 权限等硬前提；缺条件的读者在此止步并跳转安装页。
3. **最短成功路径**：首个可复制命令或最小配置块，放在页面顶部；quick-start 的首个可执行命令必须在第 20 行以内。
4. **步骤与预期结果**：每步一句动作 + 一句预期输出；失败分支留给第 6 条。
5. **验证**：读者可自证成功的命令 / 产物 / 页面（如报告目录、`/api/health`、self-check）。
6. **失败与修复**：症状 → 原因 → 处置；错误码表按「错误码 | 现象 | 根因 | 处置」。
7. **为什么**：概念、取舍与安全边界；链接到设计文档，不复制设计正文。
8. **下一步**：2-5 条后继任务链接（配置、部署、排障、参考）。

编号 1-8 只约束顺序与必备信息，不约束字数；页面长度上限见第 6 节预算。

## 4. 信息架构与入口

### 4.1 顶部导航（P0）

| 项 | 目标 | 说明 |
|:--|:--|:--|
| 使用 | `/guide/quick-start` | 人类文档平面入口 |
| 参考 | `/reference/` | 参数 / 配置 / API 参考落地页 |
| GitHub | `https://github.com/dependfix/dependfix` | 外链，不进站内路由 |

约束：nav 总数 ≤5；内部文档（design / plan / standards / research）不进一级导航；logo 点击回首页（不单列「首页」项）。P2 在 `/project` 入口页就绪后追加「项目」项。英文 nav 与 zh nav 同构，未翻译页走构建期 fallback 入口（`docs:check:fallback` 已覆盖）。

### 4.2 首页三条读者路径

首页只保留三条读者路径 + 工作原理 + 版本条（版本由 badge 提供，不写阶段叙事）：

| 读者路径 | 入口 | 覆盖场景 |
|:--|:--|:--|
| 本地跑一次扫描 / 修复 | `/guide/quick-start` → `/guide/cli` | report-only / fix / fix-and-pr、owner 批量、pnpm-audit 回退 |
| 接入 CI 自动修复 | `/guide/quick-start` → `/guide/github-action` | workflow 示例、Action 输入 / 输出、权限与 token |
| 自托管平台与隔离执行 | `/guide/platform` → `/guide/sandbox` → `/guide/deployment` | 平台部署、GitHub App 凭据、沙箱执行器 |

首页不出现 roadmap / todo / standards 卡片；「工作原理」用一段流程说明（拉取告警 → 过滤 → 修复 → 验证 → 交付 → 报告），不写阶段编号。

### 4.3 侧栏与参考区

- 侧栏保留既有「指南」「项目规范」「规划」「设计」「调研」分组；新增「参考」分组（`/reference/`）。
- 新任务页随各自原子加入「指南」分组（M80.4 / M80.5 各自 commit 内完成），避免提前加链接造成 `check:docs` 死链。
- `docs/reference/index.md` 是参考落地页：CLI / Action / 配置 / `/guide/api-v1` / 契约冻结 / 平台 / 沙箱七条入口，只做索引，不复制内容。

## 5. 范围与分期

### 5.1 P0（本期，7 原子）

| 原子 | 交付 | 页面合同覆盖 |
|:--|:--|:--|
| M80.1 | 本设计稿 + 治理索引 + en 镜像登记 | — |
| M80.2 | 首页 / README / 顶部导航 / 参考落地页 / en 首页 | 1、3、8 |
| M80.3 | quick-start ≤100 行 + en quick-start 同步 | 1-8 |
| M80.4 | CLI / GitHub Action 任务页（承接 quick-start 参数表） | 1-8 + reference |
| M80.5 | 平台 / 沙箱任务页 + deployment 沙箱指针翻转 | 1-8 + how-to |
| M80.6 | `check-guide-parity` / `check-contract-freeze` 双路径兼容层 | — |
| M80.7 | `check:human-docs` + quick-start 预算同源 | — |

### 5.2 P1（后续阶段）

`configuration` / `deployment` 拆分；5 个 top task how-to（report-only、fix-and-pr、Action、平台部署、token 配置）；3 篇排障页；`docs/guide` / `docs/reference` 全量去编号与黑话；21 条 en-US 跨 locale 断链修复与 `ignoreDeadLinks` 前缀白名单；`documentation.md` §2 / §3 / §6 同步。

### 5.3 P2（可跳过）

`/project` 入口页；`development` 入口；页面模板；`llms.txt`；全量 frontmatter；中文分词搜索。

## 6. 机检与预算

### 6.1 `check:human-docs` 扫描面

只扫 P0 人类文档：`README.md`、`docs/index.md`、`docs/reference/index.md`、`docs/guide/{quick-start,cli,github-action,platform,sandbox}.md`。

- **只扫正文散文**：剥离 frontmatter、fenced code block、inline code、URL（`https?://…`）、链接目标（`](…)`）、裸锚点（`(#…)`）与 HTML 注释后再匹配。
- **编号**：`M\d{1,3}(\.\d+)*`、`AC\d+`、`T\d{3,}` 零命中。
- **黑话**：`收口` / `闭环` / `事实源` / `原子` / `挂接` / `消费方` 零命中（六个无歧义词；`门禁` / `验收` / `对齐` / `落地` / `回归` 有技术语境，走 review + allowlist，不进阻断面）。
- **allowlist**：脚本内 `{ file, pattern, reason }` 列表，每条必须被命中（未命中即失败，防止长期沉淀）；命中时输出警告行，不静默。
- **quick-start 预算**：读取 `documentation.md §3` 的 `docs/guide/quick-start.md` 专行（复用 `parseThresholdTable`，不硬编码数字）：≤100 通过；101-120 失败；>120 失败（与 `check-doc-size` 的强制分片阻断同向）。首个可执行命令（首个 bash / sh / shell / console 代码块内第一条非空非注释行）必须 ≤20 行。

### 6.2 阈值同源

`documentation.md §3` 新增一行 `docs/guide/quick-start.md`：健康 `<= 100 行`、warning `101-120`、强制分片 `> 120 行`。`check-doc-size` 直接解析该表（不改脚本）；`check:human-docs` 复用同一解析函数（`parseThresholdTable`，从 `check-doc-size.mjs` 导入），两门禁同向、不冲突。

### 6.3 既有门禁适配（M80.6）

quick-start 的参数表迁出后，两张契约表按「zh 新页 / en quick-start 双路径」识别：

- `check-contract-freeze`：`PATHS.quickStartZh` → `docs/guide/cli.md`；`quickStartEn` 保留 `docs/i18n/en-US/guide/quick-start.md`（en 侧仍保留 CLI 参数表与 Action 输入表，作为英文参考落点）。
- `check-guide-parity`：`GUIDE_PAIRS['quick-start'].kinds` 移除 `flag` / `action-input`，新增 `cli` pair（zh `cli.md` / en quick-start / `flag`）与 `action` pair（zh `github-action.md` / en quick-start / `action-input`）；`HEADING_PAIRS` 为两个新 pair 登记标题映射，映射缺失或标题改名即 fail-closed。
- 双路径四态（旧表在 / 新表在 / 两者都在 / 都缺）由单测覆盖；「都缺」必须失败，不允许静默关闭映射守卫。

### 6.4 门禁接线

`check:human-docs` 进入 `DOC_GATES`（`scripts/run-doc-gates.mjs`）与 `.github/workflows/test.yml`，两侧集合由 `run-doc-gates.test.mjs` 双向校验；`gates:docs` 由 22 项扩为 23 项（2026-12-13 已落地）。

## 7. 决策登记

| 编号 | 决策 | 理由 |
|:--|:--|:--|
| D1 | 顶部导航 3 项（使用 / 参考 / GitHub），logo 回首页，开发 / 项目入口 P2 | 一级入口只放人类任务；内部文档降级到侧栏 |
| D2 | quick-start 预算 100 行、首个可执行命令 ≤20 行 | 80 行可行但脆弱（任何新增示例破线）；100 行留一个安全示例位 |
| D3 | 新增页先中文；本期只同步 en quick-start | 全量翻译属 1.0 后评估项；en 契约表保留在 en quick-start |
| D4 | `check:human-docs` 只扫 8 篇 P0 页 + 6 个黑话词 + allowlist | 存量 `门禁` / `验收` 有技术语境，全量治理属 P1；阻断面收窄才能长期存活 |
| D5 | `ignoreDeadLinks` 本阶段保持 `true` | 实测 116 条 dead link 中 95 条是允许的仓库源码指针；关闭需先做前缀白名单，属 P1 |
| D6 | 设计稿落 `docs/design/governance/human-readable-docs.md` | 治理专项设计惯例；阶段待办原子写满 8 要素，不写一行指针 |
| D7 | quick-start 阈值只从 `documentation.md §3` 读取 | 单一事实源；`check:human-docs` 与 `check-doc-size` 不硬编码、不各写一套 |
| D8 | zh 契约表落新页、en 契约表保留 en quick-start | en quick-start 是英文参考页的唯一落点；zh 侧按任务拆分 |

## 8. 回滚

1. 页面类回滚：revert 对应文档提交，恢复 `docs/index.md`、`README.md`、`docs/guide/quick-start.md`、`docs/.vitepress/config.ts` 原内容；治理文档不动。
2. 新页面：未发布直接删除；已发布则保留指向旧页的 stub 或从导航移除。文档站部署在 GitHub Pages，不使用 301。
3. 门禁回滚：移除 `check-human-docs.mjs`、单测、`package.json` 脚本、`DOC_GATES` 条目、`test.yml` 步骤与 `run-doc-gates.test.mjs` 对应断言；文档内容保留。
4. 回滚验证：`pnpm run gates:docs` 与 `pnpm docs:build` 通过；`wc -l docs/guide/quick-start.md` 回到原值；顶部导航无内部文档直链；`check:docs` 通过，并对改动页做路由探测（含跨 locale）确认无死链。

## 9. 风险与缓解

| 风险 | 缓解 |
|:--|:--|
| quick-start 内容迁出后丢失 | 目标页先就绪（M80.4 / M80.5 早于 M80.3），新页显式指针 + `check:docs` 兜底 |
| 表格迁移破坏 parity / contract-freeze | M80.6 双路径兼容层前置，四态单测；每个 commit 自身 `gates:docs` 绿 |
| `check:human-docs` 误报 | 只扫散文 + 剥离代码 / 链接 / 锚点 + allowlist + 单测（编号 / 黑话 / 剥离 / 预算四组用例） |
| 导航改动产生死链 | `check:docs` site-links + `docs:build`；新页链接随页面提交，不提前加 |
| 设计稿膨胀到 P1 细节 | 本稿 ≤400 行，P1 细节留给后续设计 |

## 10. 关联文档

- [文档规范 §3 文档行数阈值](../../standards/documentation.md#_3-文档行数阈值) / [§6 文档同步原则](../../standards/documentation.md#_6-文档同步原则)
- [文档治理执行规范](./doc-governance.md)
- [issue #331 项目确认口径](https://github.com/dependfix/dependfix/issues/331)
- [M80 阶段待办（归档）](../../plan/archive/todo-archive-phases-m80.md#当前阶段-m80-人类可读文档分层-提案-p0-范围-阶段优先级-p1-2026-12-13-用户指令规划)
