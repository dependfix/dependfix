# 平台 UI 质量整改（M74 设计稿）

> **状态**：2026-12-05 立项（M74）。**来源**：用户 2026-12-05 决策——把 2026-12-04 UI 审计发现的问题作为下一阶段任务；**blocker + warning 必修，suggest 入 backlog**。
>
> **计数口径**：2026-12-04 原审计为 **4 blocker + 8 warning**；2026-12-05 规划期 §3.4 代码 anchor 复核新增 **F13**（无样式源工具类残留，warning），按同源 UI 质量问题纳入本阶段 → 本阶段必修 **4 blocker + 9 warning**。
>
> **审计快照**：`master` @ `edb973c8` 的 `.output` 构建产物（2026-12-04 20:36 构建），独立 SQLite（`data/ui-audit.sqlite`）+ 视觉 fixtures；Chromium 真实渲染。
>
> **口径**：本稿是 M74 的唯一设计事实源；原子目标与验收摘要见 [todo 归档分片](../../plan/archive/todo-archive-phases-m74.md)，finding 证据 / 根因 / 修复方向以本稿章节为准。`ui-validator` 技能使用全局 canonical 版本，项目差异见 [.ai/overrides/skills/ui-validator.md](../../../.ai/overrides/skills/ui-validator.md)（版本不锁，期望上游 commit 记录在 override）。

## 1. 审计口径

### 1.1 环境与命令

- 服务：`node .output/server/index.mjs`，端口 3201，`DATABASE_SYNCHRONIZE=true`，`NUXT_QUEUE_ENABLED=false`，`NUXT_PUBLIC_GITHUB/GOOGLE_AVAILABLE=true`。
- 数据：`tests/visual/helpers/fixtures.ts` 的 `VISUAL_FIXTURES`（3 仓库 / 4 运行 / 9 告警 / 5 PRCheck），经 `POST /api/e2e/fixtures` 注入。
- 浏览器：Chrome DevTools MCP，`deviceScaleFactor=1`，`reducedMotion=reduce`；视口 320 / 360 / 390 / 430 / 480 / 520 / 560 / 600 / 640 / 700 / 768 / 1024 / 1280 / 1366 / 1440。
- 证据：整页 / 视口截图 + `getComputedStyle` 数值 + a11y 树 + 控制台。截图留在审计会话临时目录（未入库），关键数值固化在本稿。

### 1.2 覆盖矩阵

| 维度 | 覆盖 |
|:--|:--|
| 页面 | dashboard / repos / scans / alerts / pr-checks / env-events / schedules / notifications / batch-runs / credentials / api-keys / users / settings + login / register |
| 主题 | light（全页）/ dark（全页） |
| 语言 | zh-CN（全页）/ en-US（1440 全页；390 抽 repos / import / api-keys / alerts drawer） |
| 状态 | 有数据 / 空态 / 浮层打开与关闭 / Tab 焦点 / Esc / 焦点归还 / body 滚动锁 |
| 浮层 | 导入仓库弹窗（760）、API 密钥创建弹窗（440）、告警运行抽屉（560） |

### 1.3 未覆盖边界

- 加载 / 错误 / 成功全状态（只覆盖了文本加载态与空态）；Toast；其余浮层逐个；200% 缩放；Firefox / WebKit；RTL（产品只支持 zh / en）；超长文案压测。
- 视觉回归套件当前只有 **1440×900** 单视口（`playwright.visual.config.ts`），因此移动端缺陷无基线可拦截——这是本轮问题的流程根因之一。

## 2. 结论与计数

**结论：Reject**（4 blocker + 9 warning + 6 suggest；原审计 4B+8W + 规划期同源 F13）。

| 级别 | 数量 | 编号 |
|:--|:--:|:--|
| blocker | 4 | F01–F04 |
| warning | 9 | F05–F13 |
| suggest | 6 | S01–S06（入 backlog） |

## 3. blocker

### F01 移动端导航塌陷与页面横向滚动（R3/R5）

**实测**

| 视口 | `documentElement.scrollWidth / clientWidth` | `.platform__nav` clientWidth | 结果 |
|--:|:--|--:|:--|
| 320 | 544 / 320 | 0 | 页面级横向滚动 +224 |
| 390 | 544 / 390 | 0 | 页面级横向滚动 +154；导航不可见 |
| 520 | 544 / 520 | 0 | +24；导航不可见 |
| 560 | 560 / 560 | 0 | 导航不可见（无横向滚动） |
| 600 | 600 / 600 | 32 | 仅剩 32px 滚动条带 |
| 768 | 768 / 768 | 200 | 可横向滚动但极窄 |
| 1024+ | 等于视口 | 456+ | 正常 |

**根因**：`main.scss:45` 的 header 单行 flex 不换行；`main.scss:83` 的 nav 允许 `flex-shrink` 且 `min-width: 0`；`main.scss:114` 的 actions 内容固定约 387px（语言选择器 136 + 主题按钮 + 用户 109 + 退出 40 + 间距）。窄屏时 nav 先被压到 0，随后 actions 把文档撑宽。`9f4da628`（2026-11-24）只做了「导航单行 + 窄屏横向滚动」与 1440/1280 几何断言，未覆盖 <768。

**修复**：≤768 提供移动导航（菜单按钮 + Drawer，复用现有 nav 链接），窄屏 actions 收敛（隐藏用户名、语言选择器移入菜单或保留图标位）；header 允许两行或显式 `min-width` 约束，保证页面无横向滚动。

**验收信号**：320 / 390 / 768 下 `documentElement.scrollWidth === clientWidth`；390 下菜单按钮可开合、全部导航项可达，且语言切换 / 主题切换 / 退出登录仍有入口；菜单打开时焦点陷阱与 Esc 关闭。

### F02 浮层固定内联宽度导致小屏越界（R5 + `platform.md §7.4` 违规）

**实测（390 视口）**：导入弹窗 760px（left **-185**）；告警抽屉 560px（left **-170**）；API 密钥创建弹窗 440px（left **-25**）。左侧内容不可达，body 已锁滚动，用户无法通过滚动看到被裁部分。

| 文件 | 行 | 宽度 |
|:--|--:|--:|
| `components/import-repos-dialog.vue` | 291 | 760px |
| `components/repo-form-dialog.vue` | 544 | 520px |
| `components/repo-batch-scan-dialog.vue` | 45 | 480px |
| `components/scan-config-dialog.vue` | 82 | 480px |
| `components/alert-run-sidebar.vue` | 86 | 560px（Drawer） |
| `pages/credentials.vue` | 383 | 480px |
| `pages/schedules.vue` | 500 | 560px |
| `pages/api-keys.vue` | 362 / 435 / 496 | 440 / 440 / 520px |
| `pages/repos/[id]/runs.vue` | 262 | 720px |

**根因**：inline `:style="{width}"` 恒高于库侧 `width: min(90vw, var(--caomei-dialog-width, 480px))`，使 `min(90vw)` 与 `:breakpoints` 都失效。`platform.md §7.4` 已把「用 `--caomei-dialog-width`，不用 inline width」列为严格约束；`run-detail-dialog` / `repo-history-dialog` 已是正确形态（390 下自动收为 351px）。

**修复**：全部改 `--caomei-dialog-width` / `--caomei-drawer-size`（或 `:breakpoints`）；新增静态守卫禁止 `CaomeiDialog` / `CaomeiDrawer` 上出现 inline width。

**验收信号**：390 下每个浮层完整落在视口内、footer 按钮可点；1440 下宽度与现状一致；静态守卫 0 命中。

### F03 亮色主题文字对比度系统性不足（D3/A7）

| 角色 | 实测 | 要求 |
|:--|--:|--:|
| 导航未激活 `#94a3b8` on `#f8fafc` | 2.45 | 4.5 |
| 导航激活 `#14b8a6` on `#f8fafc` | 2.38 | 4.5 |
| 全局链接 / PR 链接 `#14b8a6` on `#fff` | 2.49 | 4.5 |
| `.text-muted`、muted 筛选标签、空态 `#94a3b8` | 2.56 | 4.5 |
| `.text-danger #ef4444` | 3.76 | 4.5 |
| `.text-success #22c55e` | 2.28 | 4.5 |
| `.text-warning #f59e0b`（修复 F13 后） | 2.15 | 4.5 |

**根因**：`_variables.scss:2` 的 `$color-primary`（teal-500）直接用于文字；`_variables.scss:10` 的 `$color-text-muted`（slate-400）用于导航与表单标签；语义色按「填充色」标定，未提供文本档。暗色档复用同一批变量（`_caomei-tokens.scss:60` 的 `--caomei-color-text-muted`、`main.scss:31` 的 `a`、`main.scss:228-234` 的语义文本），不能只换亮色值。

**修复**：新增成对的文本语义 token，保留现有填充色不变——亮色：muted `#475569`（`#f8fafc` 7.24）、链接与激活态 `#0f766e`（5.23）、danger `#b91c1c`（6.18）、success `#15803d`（4.79）、warning `#b45309`（4.80）；暗色：muted `#94a3b8`（`#1e293b` 5.71）、链接 `#5eead4`（9.89）或 `#14b8a6`（5.88）、danger `#f87171`（5.29）、success `#22c55e`（6.42）、warning `#f59e0b`（6.81）。`a` / `.text-*` 与 `--caomei-color-text-muted` 必须按明暗分档，禁止把亮色单值复用到暗色路径。

**验收信号**：对比度守卫按「token × 实际 surface」覆盖 light `#fff` / `#f8fafc` 与 dark `#0f172a` / `#1e293b`，正文 ≥4.5、大字与图形 ≥3；light / dark 全页低对比命中 0。

### F04 暗色仪表板修复率中心值不可读（D3）

**实测**：`修复率 22%` 为 `rgb(51,65,85)` on `rgb(15,23,42)` = **1.72:1**（24px 大字要求 3:1）。

**根因**：`dashboard.vue:323` 在 `<style scoped>` 顶层使用 `@include dark-mode`，编译为 `.dark :scope .dashboard__chart-center-value[data-v-…]`；`:scope` 使规则永不匹配（产物 CSS 已复核）。这是全仓唯一一处顶层用法。

**修复**：把暗色覆盖嵌回 `.dashboard` 块（生成 `.dark .dashboard__chart-center-value`）；补暗色计算色断言。

**验收信号**：暗色下中心值计算色为 `#f1f5f9`，对比度 ≥3；mutation 删除覆盖后测试失败。

## 4. warning

### F05 `<html lang>` 缺失（A1/I8）

`/` 与 `/en/` 的 `<html lang>` 均为 null，`dir` 也未声明；登录 / 注册 / 全部已登录页一致。`app.vue` 只有 title 类 `useHead`，未接 `useLocaleHead` / `htmlAttrs.lang`。修复：按 `locale` 绑定 `htmlAttrs.lang`，语言切换后同步更新。

### F06 全站标题重复且无页级标题（A1）

`app.vue:8-10` 的 `titleTemplate` 把 `dependfix` 再拼一次，所有页面 `document.title` 都是 `dependfix · dependfix`；SPA 切换页面不更新。修复：集中路由 → 标题映射 + i18n `pageTitles.*`，`titleTemplate` 对 `dependfix` 特判。

### F07 已登录页无 H1（A1）

全部已登录页首标题为 H2（登录 / 注册为 H1），标题层级从 2 起。**不是单纯换标签**：13 个页面用标签选择器 `&__header h2` / `h2` 只重置 margin（`users.vue:332`、`alerts.vue:597` 等），且全仓无全局 `h1` 字号规则（当前 h2 为 UA 1.5em）→ 直接改 h1 会放大字号并让 margin 规则失效；dashboard（h3→h4）与 settings（h3）在 h2 下还有子标题，改 h1 后会出现 h1 → h3 跳级。

修复：页面标题改 H1，同时把 13 处标签选择器同步改 `h1`，并补显式 `font-size`（保持 1.5em / 24px）与 margin；dashboard / settings 的区块标题降一级（h3 → h2，h4 → h3），保留原 class 样式；以改动前 `getComputedStyle` 的 font-size / margin / font-weight 为基线逐页比对。

### F08 触控目标低于 24×24（R6）

| 控件 | 实测 | 备注 |
|:--|--:|:--|
| 表格分组展开 `.row-group-toggle` | 14×14 | 无 hit-target 扩展 |
| 表格行展开 `.row-expander` | 14×14 | 无 hit-target 扩展 |
| 密码显示 `.caomei-password__toggle` | 13×13 | 上游组件，登录 / 设置页 |
| PR 链接 `.pr-checks__pr-link` | 38×16 | 行内独立链接 |

对照：`.caomei-hit-target::after` 会给 sort / checkbox / switch 提供 24×24，属正常。修复：项目侧补 `::after` 命中区或最小尺寸；上游问题按 `platform.md §7.5` 归因流程登记。

### F09 `/users` 搜索框无可访问名（A4）

`users.vue:220` 的 `CaomeiInput` 只有 placeholder（Search email / name），无 label / aria-label；a11y 树为无名 textbox。修复：补 `aria-label` 或可见 label。

### F10 en-US 表头截断无提示（I2/I3）

en-US `/repos` 的 `Credential` 表头文本 82px > 可视 80px，`text-overflow: ellipsis` 且无 `title` / 可访问名。修复：放宽列或补 tooltip；用 390 / 1440 en-US 基线锁定。

### F11 暗色偏好首帧 FOUC（D7）

`use-color-mode.ts:30` 的 `initColorMode` 由 `layouts/default.vue:19` 在 `onMounted` 调用；SSR HTML 无 `.dark`、无 `color-scheme`，暗色用户每次加载先亮后暗。修复：`<head>` 内联预水合脚本，在首帧前读取 localStorage / `prefers-color-scheme` 并设置 class + `color-scheme`。

### F12 窗口缩放后仪表板溢出（R3）

1440 → 1024 拖动窗口（不刷新，等 3s）后 `scrollWidth 1224 / clientWidth 1024`，图表 grid 仍 `592px 592px`；刷新后正常。根因：图表卡片的 min-content 由 canvas inline width 决定，缺少 `min-width: 0` / canvas `max-width: 100%`。修复：卡片 `min-width: 0`，canvas `max-width: 100%`，必要时监听容器尺寸调用 chart resize。

### F13 无样式源定义的工具类残留（模板复制遗留）

`batch-runs.vue:640` 与 `repos/[id]/runs.vue:203` 使用 `class="d-block mt-1 text-warning"`，但 `.d-block` / `.mt-1` / `.text-warning` 在 app 与 caomei-ui 中均未定义（lockfile 无 primeflex / bootstrap，`git log -S` 无定义）；这些是 Bootstrap 风格类名，属模板复制遗留而非 PrimeVue 迁移残留。影响：警告提示不换行、无上间距、无警告色。**2026-12-05 §3.4 anchor 复核新发现**（原审计 8 warning 未列），按同源 UI 质量问题纳入本阶段。修复：定义缺失工具类或改用 scoped 样式；纳入 F03 的语义文本 token 批次。

## 5. suggest（入 backlog）

| ID | 内容 | 依据 |
|:--|:--|:--|
| S01 | 表格数字列右对齐 + `tabular-nums` | 全仓无 `tabular-nums`；告警数 / 出现次数 / 已修复均左对齐 |
| S02 | `min-height: 100vh` → `dvh` | `main.scss:41/171`；移动端浏览器 chrome 会裁切 |
| S03 | 增加 skip link | 12 个导航链接后才是主内容 |
| S04 | 表格横向滚动视觉提示 | 390 下 `.caomei-data-table` 内部滚动，无渐隐 / 箭头提示 |
| S05 | 登录页语言切换 + 语言选择器命名 | 登录页只有主题按钮；语言 combobox 的可访问名是当前值 |
| S06 | 加载态骨架屏 | 22 处 `common.empty.loading` 为纯文本加载态 |

## 6. 整改原子映射

| 原子 | finding | 修复面 | 验收信号 |
|:--|:--|:--|:--|
| M74.1 | F01、F12（图表 min-width 部分） | 移动导航（菜单 + Drawer）、窄屏 actions、320 页面级溢出收口 | 320/390/768 无页面横向滚动；导航全项可达；语言 / 主题 / 退出可达；Esc / 焦点归还 |
| M74.2 | F02、F12（缩放复核） | 8 个弹窗文件 + 抽屉 + 图表缩放复核 | 390 浮层在视口内；1440 不变；静态守卫 0 命中；缩放无溢出 |
| M74.3 | F03、F04、F11、F13 | 文本 token、暗色死规则、首帧脚本、缺失工具类 | 对比度守卫全绿；暗色中心值 ≥3；首帧（hydration 前）`.dark` 生效；工具类生效 |
| M74.4 | F05、F06、F07 | `lang`、页级标题、H1 + 选择器 / 字号、区块标题降级 | `/` 与 `/en/` 的 lang 正确；title 唯一；每页恰一个 H1 且不跳级；计算样式与改动前一致 |
| M74.5 | F08、F09、F10 | 触控命中区、搜索标签、en-US 列宽 | 命中区 ≥24×24；搜索框有可访问名；en-US 表头不截断 |
| M74.6 | 全部 | 390 视觉基线、对比度 / 静态守卫、移动端 e2e | 新基线连跑两遍通过；守卫有负例标定 |

## 7. 验证与守卫

1. **390 视觉基线**：新增 8 张——header light / dark、alerts light / dark、repos light / dark、settings light / dark；其余页面仍为 1440 基底。双视口能力与页面覆盖范围分开表述。基线维护按 [测试规范 §6.7](../../standards/testing.md#_6-7-视觉回归-截图识别层-apps-platform)。
2. **对比度守卫**：扩展现有 `tests/e2e/theme-tokens.e2e.test.ts` 或新增同型用例，按「token × 实际 surface」覆盖 light `#fff` / `#f8fafc` 与 dark `#0f172a` / `#1e293b`，判据 ≥4.5 / ≥3（不锁色值）；mutation 至少覆盖亮色 muted 与暗色 danger 两项。
3. **静态守卫**：新增 `apps/platform/scripts/check-ui-guards.mjs` 扫描 `CaomeiDialog` / `CaomeiDrawer` 上的 inline `width` / `min-width` / `max-width`（含带引号 kebab 键）；单测用合成 fixture（临时 `.vue`）做负例，并在 M74.2 修复前用一次性 `rg` 留存 11 处存量命中作为基线证据（清单留存于 commit `117a8df7` 改动（11 文件）；M74.6 落地时 `rg` 实测 0 命中）；接入 Test job 在 `pnpm -r build` 之后执行（阻断），不留「或」。
4. **移动导航 e2e**：320 / 390 下菜单可开、全部链接可达、Esc 关闭、焦点归还。
5. **首帧主题**：断言 `<head>` 含同步脚本，且 Playwright 在 `domcontentloaded`（hydration 前）读到 `<html class="dark">` 与 `color-scheme: dark`；若改用 SSR cookie 方案，则断言原始 HTML 直接带 `.dark`。
6. **en-US 截断**：在 1440 / 390 下断言 `Credential` 表头 `scrollWidth <= clientWidth` 或存在 `title`；动态路由 `/repos/:id/runs` 的标题走模式匹配或 `meta.title`，不得只依赖通用 fallback。

## 8. 非目标与边界

- 不重做设计系统、不更换组件库、不调整品牌色相；只补文本档与响应式行为。
- 不改 caomei-ui 上游包；密码按钮 / 表格展开按钮等上游问题用项目覆盖或按 §7.5 登记。
- 不做全站 320 全页基线；只对 header 与三个代表页建 390 基线。
- 不把审计截图入库；证据以本稿数值 + M74.6 的自动化断言为准。
- 不顺手扩展 backlog 的 6 条 suggest（S01–S06），它们只登记、不在本阶段实现。

## 9. 残余风险

- 文本 token 改动会影响所有 muted / 链接 / 语义文本，需 light / dark 全页复扫；已用「保留填充色、成对文本档」降低回归面。
- 390 基线增加二进制维护成本；仅 8 张，接受。
- F11 内联脚本与 CSP / SSR 注入方式相关；若后续引入严格 CSP，需改为 nonce 方案。
- F12 若 Chart.js 仍不响应容器收缩，需补 ResizeObserver 调用 `chart.resize()`；以 1440→1024 实测为准。
- 上游 `caomei-password` / DataTable 展开按钮的命中区覆盖可能与库升级冲突，需在升级回归中复查。

## 10. 参考

- [UI Validator agent](../../../.github/agents/ui-validator.agent.md)（项目特化；执行细则使用全局 `ui-validator` skill）
- [平台规范 §7.4](../../standards/platform.md#_7-4-caomei-ui-接线约定)（dialog width 严格约束）
- [测试规范 §6.7](../../standards/testing.md#_6-7-视觉回归-截图识别层-apps-platform)（视觉回归口径）
- [caomei-ui 迁移主档](./caomei-ui-migration.md)（token 与组件接线背景）
