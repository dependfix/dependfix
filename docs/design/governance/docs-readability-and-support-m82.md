# 文档可读性与支持面收口设计（M82 设计稿）

> 状态：✅ 已归档（2026-12-16；M82 六原子全部闭环，阶段正文见 [todo 归档分片](../../plan/archive/todo-archive-phases-m82.md) / [roadmap 归档分片](../../plan/archive/roadmap-phases-m82.md)）
> 来源：用户 2026-12-16 方案 A 决策（人类文档分层 P1 + 平台 Web 页脚 + Node 声明支持基线同步）；[M80 设计稿](./human-readable-docs.md) §5.2 / §6；[issue #331](https://github.com/dependfix/dependfix/issues/331)（OPEN，P0 已由 M80 归档）
> 范围：人类文档边界（`docs/guide` / `docs/reference` / `docs/troubleshooting` / en-US 镜像）、平台默认布局页脚、Node `engines` 声明面与构建期门禁；不改 Agent / 治理文档平面口径（除 M82.6 的 Node 声明行）。
> 关联：[human-readable-docs.md](./human-readable-docs.md)（页面合同 1-8 / P1 分期）、[documentation.md](../../standards/documentation.md)（§2 / §3 / §6）、[planning.md](../../standards/planning.md)、[mcp-trust-observability-m81.md](./mcp-trust-observability-m81.md)（M81.2 运行镜像基座）、[platform-ui-quality-remediation.md](./platform-ui-quality-remediation.md)（语义 token）、[git.md](../../standards/git.md)（§3.9 破坏性提交）

## 1. 背景与目标

M80 已把人类文档与 Agent / 治理文档分成两个平面，落地页面合同 1-8、quick-start 预算与 `check:human-docs`（P0 扫描面）。但 M80 明确把以下内容留给 P1，导致「入口可用」之后仍有三类缺口：

1. **用户文档过长且混杂职责**：`configuration.md`（437 行）同时承担任务入口、全配置参考与平台环境变量；`deployment.md`（438 行）同时承担部署手册与 schema 漂移故障处置；5 个高频任务没有独立 how-to，3 类常见故障没有可跳读的排障页；`docs/guide` / `docs/reference` 残留阶段 / 验收 / 任务编号与 6 个内部术语，英文侧 4 篇任务页缺失且 20 条跨 locale 链接在站点渲染为死链（`ignoreDeadLinks: true` 长期吞掉告警）。
2. **平台缺少全站底部入口**：默认布局 `default.vue` 无 `<footer>`，用户无法从平台内直达 GitHub 仓库与文档站，也缺少版权许可声明。
3. **支持面声明落后于安全基线**：M81.2 已把运行镜像抬到 Node 26.15.0，但 6 个 `package.json` 的 `engines.node`、`AGENTS.md`、README / 首页徽章、用户指南、skill 副本与 `check-node-version.mjs` 的 22 / 24 线仍停在 2026-11-11 基线（`^22.23.5 || ^24.22.3 || ^26.13.1` / `22.23.5` / `24.22.3`），与 2026-12-07 安全发布三线（22.24.0 / 24.24.0 / 26.15.0）存在漂移。

目标：在不做物理双树、不删除旧 URL 的前提下，把配置 / 部署长页拆成「任务入口 + 参考表 + 排障页」，补齐 5 个 top task how-to 与 3 篇排障页，清零用户文档编号与术语，补齐 4 篇英文任务页并把 `ignoreDeadLinks` 改为源码指针 allowlist（死链门禁重新生效）；给平台加极简全站页脚；把 Node 声明与门禁统一到 2026-12-07 安全发布三线最低值。

## 2. 范围与非目标

**范围**：`docs/guide/**`、`docs/reference/**`、新增 `docs/troubleshooting/**` 与对应 en-US；`docs/.vitepress/config.ts`；`scripts/check-human-docs.mjs` 与 `scripts/run-doc-gates.mjs` / 测试；`docs/standards/documentation.md §2 / §3 / §6`；`apps/platform` 默认布局、样式与 i18n、受影响视觉基线；6 个 `package.json` 的 `engines.node`、`apps/platform/docker/check-node-version.mjs` 及单测、`AGENTS.md` 声明行、README / 首页徽章、指南、skill 副本。

**非目标**：

- 不做 `docs/` 物理重组或双目录树；不删旧 URL / 旧锚点；不做 301。
- 不新增 P2 项（`/project` 入口页、页面模板、`llms.txt`、全量译文、中文分词搜索）。
- 不全量翻译 P1 新增中文页（D3：先中文 + fallback，英文全量翻译留 backlog 候选）；M82.4.1 只补 M80 四篇任务页英文。
- 不改平台 / CLI / Action / MCP 运行时行为与平台 `/api/v1` 契约；不改登录注册独立布局；不把页脚做成 sticky / fixed。
- 不改运行镜像与 Dockerfile（M81.2 已为 26.15.0）；不回溯历史设计稿 / CHANGELOG / 测试夹具中的旧版本号。
- 不调整 n=1 人工可用性测试与 `docs:dev` 搜索冒烟（已登记 backlog 待人工验收，不阻塞本阶段门禁）。

## 3. 工作线一：人类文档分层 P1

### 3.1 URL / 锚点映射与长页拆分（M82.2）

**配置拆分（D1）**：

| 页面 | 保留 | 迁出目标 | 旧 URL / 锚点与预算 |
|:--|:--|:--|:--|
| `docs/guide/configuration.md` | 配置来源优先级、常用配置入口（最小示例 + 常见选择）、环境变量用法；Token / 全量表格 / 平台 env 仅保留定位指针 | 全配置项参考表 → `docs/reference/configuration.md`；Token 任务路径（完整权限矩阵 / PAT 创建 / 验证 / 常见问题）→ `docs/guide/token-configuration.md`；平台环境变量 → `docs/reference/platform-environment.md` | 旧页保留任务入口与指向新页的短指针；既有入站锚点全部可达（映射见下表）；主文件目标 ≤200 行（去掉重复大表后结构性下降），与 env 平价仅按 `check-guide-parity` 键位口径 |
| `docs/i18n/en-US/guide/configuration.md` | 与 zh 主文件标题 / 键位平价（中英主文件同步；标题映射更新进 `check-guide-parity` HEADING_PAIRS） | 对应新页英文走 fallback（D3，登记） | en 主文件与 zh 主文件链接可解析；保留英文旧锚点（见下表） |

**配置页既有入站锚点映射（2026-12-16 全仓 `rg` 盘点）**：

| 旧 URL / 锚点 | 入站位置 | 拆分后落点 |
|:--|:--|:--|
| `configuration.md#平台配置-apps-platform`（en `#platform-configuration-apps-platform`） | `docs/guide/deployment.md:127`、`docs/i18n/en-US/guide/deployment.md:125` | `guide/configuration.md` 保留 H2 指针标题（锚点不悬空）→ 跳 `reference/platform-environment.md`；上述入站链接改指新页 |
| `configuration.md#远程日志聚合-axiom-可选`（en `#remote-log-aggregation-axiom-optional`） | `docs/guide/deployment.md:237`、`docs/i18n/en-US/guide/deployment.md:235` | `reference/platform-environment.md` 保留同名 H3；`guide/configuration.md` 平台配置指针下保留同名 H3 短指针（旧锚点可命中）；入站链接改指新页 |
| `configuration.md#config-file`（zh H2「配置文件示例」/ en `## Config file`） | `docs/i18n/en-US/guide/quick-start.md:308` | 旧页保留「配置文件示例」/「Config file」H2 与未支持说明；en quick-start 链接保持可达 |
| `configuration.md#全部配置项`（en `#all-configuration-items`）、`#github-认证-token-权限映射`（en `#github-auth-token-permission-mapping`） | 外部书签 / 无站内入站（保留兼容） | 旧页保留同名 H2 指针（一行跳转新页），锚点不悬空 |
| `configuration.md#m4-名单策略优先级语义-t403` | 无站内入站（保留兼容） | 随参考表迁入 `reference/configuration.md` 同名标题（M82.4.2 去编号后改名时同步处理，旧锚点由旧页 stub 兜底） |

**部署拆分（D2）**：

| 页面 | 保留 | 迁出目标 | 约束 |
|:--|:--|:--|:--|
| `docs/guide/deployment.md` | 部署主链路：前置要求 / 资源规格 / 快速开始 / 镜像与版本（含镜像变体）/ 环境变量 / 探针 / 卷 / pnpm store / 日志 / 数据库初始化 / 升级 / 备份恢复 / 反代 / 沙箱执行器（可选）/ 安全注意 | schema 漂移恢复清单与故障排查 → `docs/troubleshooting/deployment.md`；运维实测记录已迁出（指针保留） | 主文件 ≤500 行；旧页保留 `## schema 漂移恢复清单（no such column）` / `## 故障排查` 短指针标题（旧锚点可达）指向 `troubleshooting/deployment.md` |
| `docs/i18n/en-US/guide/deployment.md` | 与 zh 主文件标题 / 键位平价 | 新排障页英文走 fallback | 同时修复本轮跨 locale 断链（§3.4）；保留英文旧锚点（见下表） |

**部署页既有入站锚点映射（2026-12-16 全仓 `rg` 盘点）**：

| 旧 URL / 锚点 | 入站位置 | 拆分后落点 |
|:--|:--|:--|
| `deployment.md#schema-漂移恢复清单-no-such-column`（en `#schema-drift-recovery-checklist-no-such-column`） | `docs/guide/platform.md:90`、`docs/standards/platform.md:31` | 正文迁 `troubleshooting/deployment.md`（同名标题）；`deployment.md` 保留同名短指针标题；入站链接同步改指新页 |
| `deployment.md#故障排查`（en `#troubleshooting`） | `docs/guide/platform.md:91` | 故障排查表迁 `troubleshooting/deployment.md`（同名标题）；`deployment.md` 保留同名短指针标题；入站链接改指新页 |
| `deployment.md#资源规格` / `#镜像变体-默认-slim-与-full-工具链` / `#pnpm-store-与依赖缓存` / `#日志文件` / `#沙箱执行器-可选`（en 对应 `#resource-sizing` / `#image-variants-slim-by-default-full-toolchain-on-demand` / `#pnpm-store-and-dependency-cache` / `#log-files` / `#sandbox-executor-optional`） | `docs/guide/configuration.md`、`docs/design/governance/{platform-image-variants,pnpm-store-hygiene,platform-logging}.md`、`docs/standards/platform.md`、`docs/guide/{platform,sandbox}.md`、en guide | 拆分后留在 `deployment.md` 主文件，标题形态保持不变（无死链） |

排障页统一结构：**症状（可观测信号）→ 原因 → 修复步骤（可复制命令）→ 验证（期望输出）**；`docs/troubleshooting/deployment.md` ≤200 行。

### 3.2 5 个 top task how-to 与 3 篇排障页（M82.2 / M82.3）

| 任务入口 | 落点 | 交付原子 |
|:--|:--|:--|
| report-only | 新增 `docs/guide/report-only.md`（如何只扫描不写入、报告去哪、如何验证零改动） | M82.3.1 |
| fix-and-pr | 新增 `docs/guide/fix-and-pr.md`（修复 + 验证 + 建 PR 的最短路径、权限、失败与修复） | M82.3.1 |
| Token 配置 | 新增 `docs/guide/token-configuration.md`（PAT / fine-grained / Action token 选择与最小权限） | M82.2.1 |
| 平台部署 | `docs/guide/deployment.md` 拆分后主文件（保留部署主链路并作为任务入口） | M82.2.2 |
| GitHub Action | 既有 `docs/guide/github-action.md`（补与 report-only / fix-and-pr / token 页的双向交叉链接） | M82.3.1 |

| 排障页 | 主题 | 落点 | 交付原子 |
|:--|:--|:--|:--|
| deployment | schema 漂移（`no such column`）、启动失败、权限 / 卷、镜像变体 | `docs/troubleshooting/deployment.md` | M82.2.2 |
| scan-queue | 队列未消费 / 一直 pending / orphan / 降级同步 | `docs/troubleshooting/scan-queue.md` | M82.3.2 |
| verification | 验证链失败、环境性失败与既有失败、超时 / OOM | `docs/troubleshooting/verification.md` | M82.3.2 |

导航与索引（冻结）：`docs/reference/index.md` 增列新 how-to 与 3 篇排障页；`docs/.vitepress/config.ts` 侧栏「指南」加入 `report-only` / `fix-and-pr` / `token-configuration`，「参考」加入 `reference/configuration` / `reference/platform-environment`，**新增顶层 `'/troubleshooting/'` 侧栏分组「排障」**承载 3 篇排障页（不放进「参考」下，统一形态避免 M82.2 / M82.3 漂移）；en 侧仅登记已有英文页，新 zh 页走 fallback。新页遵循 M80 页面合同 1-8（本页解决什么 / 前置 / 最短路径 / 验证 / 失败与修复 / 为什么 / 下一步）。

### 3.3 英文范围、fallback 与 4 篇任务页（M82.4.1）

- 仓库 2026-12-16 现状：`docs/i18n/en-US/guide/` 仅 4 篇（configuration / deployment / quick-start / tech-stack）。M82.4.1 新增 `cli` / `github-action` / `platform` / `sandbox` 四篇英文任务页，与 zh 页面合同一致；`check-guide-parity` 的英文键位 / 标题映射同步（`cli` / `action` pair 已在 M80.6 落地）。
- P1 新增 zh 页（`reference/configuration` / `platform-environment` / `token-configuration` / `report-only` / `fix-and-pr` / 3 篇 troubleshooting）先中文 + 构建期 fallback，英文全量翻译登记为 backlog 候选（2026-12-16 已登记）；`docs:check:fallback` 覆盖新页，`docs/i18n/en-US/design/mirror-manifest.md` 仅登记设计分片，不登记 guide 页。
- en 主文件 `configuration` / `deployment` 与 zh 主文件按标题 / 键位平价；拆分后两侧同步。

### 3.4 死链修复与 `ignoreDeadLinks` allowlist（M82.4.3）

- 2026-12-16 探针（`ignoreDeadLinks: false` 临时构建，`pnpm --filter dependfix-docs build`）实测 115 条 dead link，其中 20 条为 en-US 跨 locale / 路径层级断链，其余 95 条为允许的仓库源码指针（7 类前缀，见下表）。
- **修复 20 条 en-US 断链**：① `docs/i18n/en-US/guide/{configuration,deployment,tech-stack}.md` 指向 zh 设计稿 / release 的 13 条 → 改用 GitHub 绝对 URL（`https://github.com/dependfix/dependfix/blob/master/docs/...`，同时满足 `guide-external-links` 规则）或站点路由可解析路径；② `docs/i18n/en-US/design/governance/{index,architecture,platform-ai-integration}.md` 指向 `plan/archive/todo-archive-phases-m26/m41` 的 6 条 → 改站点根相对路径 `/plan/archive/...`（或 GitHub 绝对 URL）；③ `docs/i18n/en-US/design/mirror-manifest.md` 指回 zh `design/mirror-manifest` 的 1 条 → GitHub 绝对 URL。不改变 zh 侧语义；修复后同口径探针 20 → 0，且这 20 类目标（`design/*` / `guide/release` / `plan/archive/*`）不在 allowlist 内，任何遗漏会令构建失败。
- **`ignoreDeadLinks` 改 allowlist（前缀清单已冻结）**：VitePress 1.6.4 `shouldIgnoreDeadLink` 接收经 VitePress 归一化后的链接串（去除 `?/#` 与 `.md`/`.html`，可带前导 `./` 与多级 `../` 路径穿越）；allowlist 用**函数谓词**：先剥离前导 `./` 与连续 `../` 段得到仓库根相对路径，再按下列 7 类前缀精确匹配（拒绝 `..` 逃逸后仍不命中者、拒绝通配 `.*`/`design/`/`plan/`/`guide/` 等站点路由）。每条前缀附理由与 2026-12-16 探针命中数：

| 前缀（归一化后） | 命中 | 理由 / 代表目标 |
|:--|:--:|:--|
| `AGENTS`（精确） | 20 | 根 `AGENTS.md`（规范 / 治理文档源码指针；不进 VitePress 路由） |
| `.github/agents/` | 19 | Agent 定义（`code-auditor.agent.md` / `ui-validator.agent.md`） |
| `.github/skills/` | 33 | Skill 与 reference（`code-quality-checklist.md` / `SKILL.md` / `requirement-analyst` 等） |
| `apps/platform/` | 17 | 平台源码 / 运维资产（`tests/visual/README.md`、`.env.full.example`、`docker/entrypoint.sh`、`Dockerfile.toolchain`、`i18n/locales`） |
| `scripts/` | 4 | 脚本与说明（`commitlint/index.md`、`scripts/README.md`） |
| `.lintmdrc`（精确） | 1 | lint-md 配置（`documentation.md §2` 引用） |
| `.ai/` | 1 | 项目覆盖层（`.ai/overrides/skills/ui-validator.md`） |

  合计 95 命中；未列入前缀（含 20 条 en-US 断链目标与原 `true` 行为）一律不豁免 → `docs:build` fail-closed；负例：`design/governance/foo`、`plan/archive/foo`、`guide/bar`、`../outside` 必须构建失败（单测或构建探针覆盖）。M82.4.3 据此实现 `config.ts` 谓词并补配置单测，不再重新决定前缀集合。
- **`documentation.md` 同步（唯一负责原子与顺序）**：§3 的 `docs/troubleshooting/*.md` 阈值行（`<= 200 行` / `201-400` / `> 400` 强制分片）由 **M82.2.2** 在创建首篇排障页同批落地（早于/同于页面出现，保证 `check-doc-size` 自始计量）；§2 allowlist 口径（源码指针前缀 + 每条理由 + 负例）由 **M82.4.3** 落地；§6 英文范围 / fallback 口径由 **M82.4.1** 落地；`code-quality-checklist` 规范条款 review 检查点矩阵的严格约束挂接行（troubleshooting 阈值 / allowlist fail-closed）由 **M82.4.4** 落地，未完成则不得标记 M82.4 完成。

### 3.5 编号 / 术语清理与扫描面（M82.4.2 / M82.4.4）

- **清理目标（D5）与口径**：`docs/guide`、`docs/reference`、`docs/troubleshooting` 正文散文中 `M\d+` / `AC\d+` / `T\d{3,}` 与 6 个内部术语（`收口` / `闭环` / `事实源` / `原子` / `挂接` / `消费方`）零命中。2026-12-16 以 `check-human-docs` 同口径（`proseLines` 剥离 frontmatter / 代码块 / 行内代码 / URL / 链接目标后匹配）复测：guide + reference 中 `M` 22 / `AC` 8 / `T` 5，黑话 `闭环` 9 / `事实源` 3 / `收口` 3（`原子` / `挂接` / `消费方` 0）。**与规划基线差异**：[M82 归档分片](../../plan/archive/todo-archive-phases-m82.md) 规划段写 `M` 24（`rg` 粗测包含行内代码 / 链接目标中的编号），本设计稿的 22 为门禁同口径实测值，清理与验收以 22 为准，M82.4.2 执行前已同步 todo 文案。清理方式为改写为读者可理解的表述或指向 CHANGELOG / 发布记录指针，不改历史归档 / CHANGELOG 语义。
- **扫描面扩面（`check-human-docs`）**：保留既有 8 篇 P0 扫描文件（含 `README.md`、`docs/index.md`），再扩为「扫描文件白名单（`SCAN_FILES`，显式文件 / 目录集合）」= 既有 8 篇 + `docs/guide` 显式文件清单（覆盖全部用户面向指南 + M82.2 / M82.3 新页）+ `docs/reference/**/*.md` + `docs/troubleshooting/**/*.md`；术语 allowlist（`HUMAN_DOCS_ALLOWLIST`）仍逐条写理由且必须被命中。新增页与清理后三目录编号 / 术语零命中；单测覆盖旧 / 新 / 缺页 / allowlist 四态与扩面目录。
- **阈值表**：`documentation.md §3` 新增 `docs/troubleshooting/*.md` 行，`check-doc-size` 直接解析；guide 保持 ≤500 行健康线（`troubleshooting` 独立 ≤200 行）。

## 4. 工作线二：平台 Web 页脚（M82.5）

- **落点**：`apps/platform/app/layouts/default.vue` 在 `<main id="main-content">` 之后追加 `<footer class="platform__footer">`；样式落 `apps/platform/app/assets/styles/main.scss`（复用 `--app-text-muted` / `--app-border` 语义 token，不引新依赖、不引图标库）；i18n 键 `common.footer.*` 加入 `zh-CN` / `en-US`。
- **三组内容（D6）**：
  1. GitHub 仓库：`https://github.com/dependfix/dependfix`。
  2. 文档随 locale：`zh-CN` → `https://dependfix.cmyr.dev/`；`en-US` → `https://dependfix.cmyr.dev/en-US/`（locale 映射常量化并断言）。
  3. 版权许可：`© 2026 CaoMeiYouRen · MIT License`。
- **外链与无障碍**：外链一律 `target="_blank" rel="noopener noreferrer"`；语义 `<footer>` + `<nav>` / 链接可键盘访问；不覆盖登录 / 注册独立布局（仅默认布局）；不加版本号 / commit / issue / 备案号；不做 sticky / fixed。
- **视觉与布局**：流式布局，长页随流滚动、短页贴底（默认布局 flex 结构内）、不遮挡主体 / 分页器；1440×900 与 390 视口无横向溢出；暗色对比度用语义 token 满足可读性；受影响短页视觉基线重建后连跑两遍稳定，并另立 `test(platform)` 基线提交。

**不变量**：只读页脚不涉及空态 / 错误态 / 一次性凭据；不改登录注册独立布局；不改文档站页脚；不改变任何 API / 权限行为。

## 5. 工作线三：Node 声明支持基线同步（M82.6）

### 5.1 声明矩阵（D7）

| 面 | 位置 | 目标值 |
|:--|:--|:--|
| `engines.node` | 根 `package.json` + `packages/{cli,engine,mcp,skills}/package.json` + `apps/platform/package.json`（共 6 处） | `^22.24.0 || ^24.24.0 || ^26.15.0` |
| 构建期门禁 | `apps/platform/docker/check-node-version.mjs` | `NODE_SECURITY_BASELINE['22'] = '22.24.0'`、`['24'] = '24.24.0'`、`['26'] = '26.15.0'`；单测覆盖 22.23.5 / 24.22.3 拒绝、22.24.0 / 24.24.0 / 26.15.0 通过；smoke-test 维持通过；注释 / 失败提示公告链接指向 2026-12-07 安全发布 |
| AI 声明行 | `AGENTS.md` 运行环境行（仅改声明，已获用户 2026-12-16 授权） | Node 目标值 + 2026-12-07 安全公告基线说明 |
| 项目入口 | `README.md` 徽章、`docs/index.md`、`docs/i18n/en-US/index.md` 徽章 / 说明 | 目标值 |
| 指南 | 全部用户指南与新增任务页/英文页：`docs/guide/{quick-start,cli,platform,tech-stack,report-only,fix-and-pr}.md` 与 `docs/i18n/en-US/guide/{quick-start,cli,platform,tech-stack}.md` | 目标值；`tech-stack` 安全公告链接改 2026-12-07 公告 |
| Skill 副本 | `packages/skills/dependfix-remediator/SKILL.md` 与 `skills/dependfix-remediator/SKILL.md` | 经 `node scripts/sync-skills.mjs` 同步，无未同步差异 |

**排除清单（2026-12-16 全仓 `rg` 盘点；声明面文件集合内旧基线 100% 清零）**：

- **须更新（声明面）**：6 个 `package.json`、`AGENTS.md`、`README.md`、`docs/index.md`、`docs/i18n/en-US/index.md`、`docs/guide/{quick-start,cli,platform,tech-stack}.md`、`docs/i18n/en-US/guide/{quick-start,tech-stack}.md`、2 份 skill 副本、`apps/platform/docker/check-node-version.mjs`。
- **允许保留旧基线（排除清单）**：① 设计稿与计划历史文本（`docs/design/**`、`docs/i18n/en-US/design/**`，含新设计稿引用旧基线背景、`architecture.md` 历史架构说明）、② 规划 / 观察记录（`docs/plan/**`）、③ CHANGELOG（根 / 各包）、④ 负例 / 测试夹具（`apps/platform/docker/check-node-version.test.mjs` 拒绝用例、`scripts/create-release-plan.test.mjs`、`scripts/check-runtime-surface.test.mjs`）、⑤ `artifacts/**`（gitignored 评审 / 回归工件）、⑥ `pnpm-lock.yaml` 中第三方依赖自身的 `engines` 元数据（`@commitizen/config` / `commitizen`，不手改锁文件）。
- **验证口径**：`rg -n '22\.23\.5|24\.22\.3' . --glob '!node_modules/**' --glob '!artifacts/**'` 的剩余命中路径必须全部落在排除清单，且声明面文件集合对旧基线零命中；不改运行镜像与 Dockerfile（26.15.0 已由 M81.2 落地）；不改 26 线基线（保持 26.15.0）；不调包版本号 / CHANGELOG。

### 5.2 破坏性提交记录

`engines` 收窄属破坏性变更，已获用户 2026-12-16 方案 A 授权：独立成批 `build(deps)!: ...`，footer 写 `Breaking-Review: owner 2026-12-16 approved` 与 `BREAKING CHANGE:`（格式以 [git.md §3.9](../../standards/git.md) 为准）；文档 / AGENTS / skill 更新在后续独立提交。

## 6. 设计决策

| 编号 | 决策（默认值，D 阶段确认或调整并留痕） | 理由 / 边界 |
|:--|:--|:--|
| D1 | 配置拆分三落点：`reference/configuration.md`（全配置项）+ `guide/token-configuration.md`（Token 任务：权限矩阵 / PAT 创建 / 验证 / 常见问题）+ `reference/platform-environment.md`（平台 env）；旧 URL 与入站锚点按 §3.1 映射保留，主文件目标 ≤200 行 | 参考表与任务路径分离；不依赖 301；en 主文件同步标题 / 键位并更新 parity 标题映射 |
| D2 | 部署拆分：`deployment.md` 留部署主链路；schema 漂移与故障排查迁入 `troubleshooting/deployment.md`，运维实测改指 `deployment-ops-drills.md`；M82.3 补 `scan-queue` / `verification`；侧栏新增顶层「排障」分组 | 三篇排障页统一「症状 → 原因 → 修复 → 验证」；Troubleshooting 阈值独立 ≤200 行 |
| D3 | 英文范围：M80 四篇任务页完整英文化；configuration / deployment zh·en 主文件平价；P1 新页先中文 + fallback，英文全量翻译入 backlog；n=1 人工测试与 `docs:dev` 冒烟登记待人工验收 | 控制单阶段规模；不阻塞门禁与收口 |
| D4 | `ignoreDeadLinks` 改 VitePress 数组函数谓词 allowlist（剥离前导 `./` / `../` 后按 §3.4 七类源码指针前缀匹配），修 20 条 en-US 断链；同步 `documentation.md §2`（M82.4.3）与 §6（M82.4.1） | 新死链 fail-closed；allowlist 过宽会掩盖真断链，过窄会误红 |
| D5 | `documentation.md §3` 增 `docs/troubleshooting/*.md` 行（≤200 / 201-400 / >400，M82.2.2 同批落地）；guide ≤500；`check:human-docs` 保留 8 篇 P0 + 扩到 guide 扫描文件白名单 + reference + troubleshooting，三目录编号 / 黑话零命中 | 扫描面与清理面同源；阈值单点声明 |
| D6 | `default.vue` 的 `<main>` 后加 `<footer class="platform__footer">`（GitHub / 文档随 locale / `© 2026 CaoMeiYouRen · MIT License`）；i18n `common.footer.*`；登录注册不加；不 sticky / fixed、不加版本 / issue / 备案号 | 沿用语义 token 与既有 37 基线；页脚只读 |
| D7 | 6 处 `engines.node` = `^22.24.0 || ^24.24.0 || ^26.15.0`；`check-node-version.mjs` 22 / 24 线同步、26 线保持 26.15.0；同步 AGENTS / README / 徽章 / guide / skill；历史稿 / CHANGELOG / 夹具不追改；破坏性提交独立成批 | 声明与门禁同源；用户 2026-12-16 授权 |

## 7. 原子映射与依赖顺序

| 原子 | 决策 / 契约 | 主要交付面 |
|:--|:--|:--|
| M82.1 设计稿与契约 | 全部 | 本设计稿 + 治理索引 + en 设计镜像清单 |
| M82.2 配置 / 部署页面拆分 | D1 / D2 / D3 / D5 | M82.2.1：configuration zh/en + `reference/configuration` + `token-configuration` + `reference/platform-environment` + 索引 / 侧栏 + parity 标题映射；M82.2.2：deployment zh/en + `troubleshooting/deployment` + **`documentation.md §3` 阈值行** + 入站链接改指；两子批独立提交 |
| M82.3 任务 how-to 与排障页 | D2 / D3 / D5 | report-only / fix-and-pr / scan-queue / verification 新页 + 索引 / 侧栏「排障」分组 |
| M82.4 去编号 / 英文 / allowlist / 门禁 | D3 / D4 / D5 | M82.4.1 en-US 4 篇任务页 + `documentation.md §6`；M82.4.2 用户文档编号 / 黑话清理（同步 todo 基线 22）；M82.4.3 `config.ts` 前缀 allowlist + 20 条断链修复 + `documentation.md §2`；M82.4.4 `check-human-docs.mjs` 扩面 + 测试 + `code-quality-checklist` 检查点矩阵挂接 |
| M82.5 平台 Web 页脚 | D6 | `default.vue` / `main.scss` / i18n / 视觉基线 / e2e |
| M82.6 Node 声明基线同步 | D7 | 6 个 `package.json`（破坏性提交）、门禁脚本与测试、AGENTS / 文档 / 徽章 / skill 三批 |

执行顺序：M82.1 → M82.2 → M82.3 → M82.4 → M82.5 → M82.6（独立破坏性批次最后）。

## 8. 不变量、边界与回滚

**不变量**：

1. 旧 URL 与既有入站锚点保持可达（不依赖 301；拆分页按 §3.1 映射表保留锚点 / 指针兜底）。
2. `ignoreDeadLinks` allowlist 仅按 §3.4 冻结的七类仓库源码指针前缀放行且 fail-closed，不放行全站；每条前缀有理由与命中数，未列入前缀（含 `design/` / `plan/` / `guide/` 站点路由与 `..` 逃逸）必须构建失败。
3. P1 新页中文 + 构建期 fallback；英文全量翻译不入本期；`docs:check:fallback` 覆盖新页。
4. 平台页脚不遮挡主体 / 分页器、不 sticky / fixed、登录注册页不显示、不加版本 / issue / 备案号。
5. Node 声明只改三线基线与声明面，不改运行镜像 / Dockerfile，不回溯历史稿 / CHANGELOG / 夹具。

**回滚**：

1. 页面拆分 / 新页：revert 对应提交，恢复旧页正文与导航；已渲染旧 URL 仍有效（未删除）。
2. `ignoreDeadLinks`：恢复 `true` 前须同步撤回 `documentation.md §2 / §6` 口径并登记；不允许长期 `true` 吞告警。
3. 平台页脚：revert 布局 / 样式 / i18n 提交并重建受影响视觉基线；不影响登录注册布局。
4. Node 声明：revert 破坏性提交与后续同步提交；`check-node-version.mjs` 与 `engines` 同批复原，运行镜像不回退（26.15.0 仍满足旧声明）。

## 9. 验证矩阵

| 面 | 验证 |
|:--|:--|
| 文档拆分 / 新页 | `pnpm run gates:docs`（含 `check:docs` / `docs:build` / `docs:check:anchors` / `docs:check:fallback` / `docs:check:guides` / `docs:check:mirror`）、`lint:md:check`、`check:doc-size`、`check:doc-governance` |
| 死链 allowlist | 探针（临时 `ignoreDeadLinks: false`）20 条 en-US 断链 → 0；allowlist 配置下 `docs:build` 通过且未豁免死链失败（负例） |
| 编号 / 术语 | `pnpm run check:human-docs` 覆盖扩面后三目录零命中；单测覆盖旧 / 新 / 缺页 / allowlist 四态 |
| 平台页脚 | `pnpm --filter @dependfix/platform build`、`pnpm typecheck`、`lint:check`、`lint:css:check`、`i18n:audit:missing`、平台定向 e2e / 视觉（1440×900 与 390、暗色、短页 / 长页；受影响基线连跑两遍） |
| Node 声明 | `pnpm install --frozen-lockfile`、`pnpm run lint:check`、`pnpm typecheck`、`pnpm --filter @dependfix/platform build`、`check-node-version` 单测、`sync-skills` 无差异、`rg` 旧基线仅剩排除清单 |
| 审计 | 各原子 A 阶段按 1.3 分级（文档 / 门禁批次 standard，平台 UI / 破坏性批次 deep）；跨模块按分区并发取最严结论 |

## 10. 残余风险与关联文档

- **残余风险**：P1 新页无英文（fallback 可读但非翻译）；en-US 断链仅修 20 条、历史归档页未全面清理（allowlist 不放行 `plan/archive/*`，如归档页存在未暴露死链将以构建失败暴露）；allowlist 七类前缀由探针 95 条盘点冻结，仍可能出现未来新增源码指针需显式登记（fail-closed 会暴露）；页脚改变全站短页视觉基线数量以实测为准；Node `engines` 收窄会阻止 22.23.x / 24.22.x 用户安装（已按安全公告与用户方案 A 授权接受）。
- **关联文档**：[M80 人类可读文档分层设计](./human-readable-docs.md)、[文档规范](../../standards/documentation.md)、[规划规范](../../standards/planning.md)、[平台规范](../../standards/platform.md)（§7 语义 token / 视觉）、[M81 设计稿](./mcp-trust-observability-m81.md)（运行镜像基座）、[Git 规范](../../standards/git.md)（§3.9 破坏性提交）、[issue #331](https://github.com/dependfix/dependfix/issues/331)。
