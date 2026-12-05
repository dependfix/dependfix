# M74 平台 UI 质量整改（2026-12-05 立项 / 2026-12-05 归档）

> **归档**：2026-12-05（阶段正文自 `todo.md` 迁出；改写限于：7 处相对链接按新目录重算（`../design` → `../../design`）；进度总览的提交 / 审计 / 容量列与表下注记按实测回填）。
>
> **阶段定位**：收敛 2026-12-04 平台 UI 审计的 4 个 blocker 与 8 个 warning，并纳入同日 §3.4 复核发现的同源 F13（合计 4B + 9W）：移动端导航塌陷与横向滚动、浮层固定宽越界、亮色 / 暗色文字对比度、文档语义与 H1、触控命中区、搜索框可访问名、en-US 表头截断、首帧主题、缩放溢出与无样式源工具类；用户 2026-12-05 决策「blocker / warning 必修，suggest 入 backlog」。
>
> **收口结论**：M74.1–M74.6 六原子全部闭环，审计终态全部 Pass（M74.1 standard R1 Pass、M74.2 quick Pass、M74.3 R1–R3 Reject → R4 Pass、M74.4 R1 Reject → R2 Pass、M74.5 R1 Reject → R2 Pass、M74.6 R1–R2 Reject → R3 Pass；视觉字体修复 quick Pass）；`regression:phase-close` Review Gate Pass；推送 `07eabd4f` 后 Test（Test / E2E / Coverage / Visual）、CodeQL ×2、VitePress、Docker、TODO-to-Issue 全绿。阶段窗口 13 commits / 94 files / +1,909 −225（`b944d8d9^..07eabd4f` 实测，含规划与收口修复）。逐原子提交、容量与审计见下表；门禁读数见 [archive-log.md](archive-log.md) 的 2026-12-05 登记。
>
> **残余**：`run-detail-dialog` 的 h4 不在标题层级检查 DOM 范围；上游 `caomei-password` / DataTable 展开按钮仍依赖全局 `::after` 命中区补丁，库升级需复跑 `accessibility-details`；视觉基线依赖 WenQuanYi Zen Hei（`tests/visual/fontconfig.conf` 固定，其他字体环境需具备该字体）；`regression:phase-close` profile 不含 platform e2e，本阶段以全量单 worker 补跑覆盖；e2e 库长期累积仓库会放大 `selectorKind: all` 用例耗时（触发用例已改显式选择）。

## 当前阶段：M74 平台 UI 质量整改（2026-12-05 立项）

> **目标**：把 2026-12-04 平台 UI 审计的 4 个 blocker + 8 个 warning，加上 2026-12-05 §3.4 anchor 复核新发现 F13（同源 warning），共 4B + 9W 全部收敛，使移动端导航与浮层可用、亮色 / 暗色文字达 WCAG AA、文档语义与页面标题正确、组件可访问性与 en-US 截断达标，并把这些问题固化为可回归的 390 视觉基线、对比度守卫与静态守卫。
>
> **来源**：用户 2026-12-05 决策「把修复 UI 审计出现的问题作为下一阶段任务；blocker 和 warning 为必修项，suggest 进入 backlog」。审计证据、根因与修复方向见 [平台 UI 质量整改设计稿](../../design/governance/platform-ui-quality-remediation.md)（F01–F13 / S01–S06）。
>
> **审计结论**：`Reject`——F01 移动端导航塌陷 + 页面横向滚动、F02 浮层固定宽越界、F03 亮色文字对比度 2.15–3.76:1、F04 暗色仪表板中心值 1.72:1；原审计 warning 为 F05–F12，F13（无样式源工具类残留）为 2026-12-05 §3.4 anchor 复核新发现，按同源 warning 纳入，合计 9W。6 条 suggest（S01–S06）已登记 backlog，不在本阶段实现。
>
> **§3.4 交叉核验（2026-12-05 实测）**：
> ① 归档扫描：`rg -n "对比度|移动端|响应式|dialog-width|html lang|触控" docs/plan/archive/ docs/plan/todo-archive.md` 命中 M31（主色实底 5.47:1）、M39.2（`--caomei-dialog-width` 接线约定）、M63.1（暗色 tag 未测）等历史点状记录；无 F01–F13 的同题闭环。M73 归档残余「轮换弹窗无视觉基线 / hint 未挂 `aria-describedby`」相邻但不同题，不并入。
> ② git log：`main.scss` 最近为 `9f4da628`（导航单行 + 窄屏横向滚动 + 1440/1280 几何断言），证明 F01 是既有意图的未覆盖边界；`app.vue` / `dashboard.vue` / `use-color-mode.ts` 近 5 次提交无本批同题；`git log --all --grep` 对「对比度 / 移动端 / html lang / 骨架屏 / FOUC / 触控」无实现提交。
> ③ 代码 anchor：F01 `main.scss:45/83/114`；F02 11 处 `:style="{width}"`（行号见设计稿 §3）；F03 `_variables.scss:2/10`；F04 `dashboard.vue:323`；F05/F06 `app.vue:8-10`；F07 各页 `<h2>` 无 class + 13 处 `h2` 标签选择器 + dashboard/settings 子标题；F08 库 `.caomei-hit-target` 未覆盖的三类控件；F09 `users.vue:220`；F10 en-US `Credential` 表头 82>80；F11 `use-color-mode.ts:30` + `layouts/default.vue:19`；F12 `dashboard.vue:233`；F13（规划期新发现）`batch-runs.vue:640` / `repos/[id]/runs.vue:203`。
> ④ 决策前提：D1–D8 见下。
> ⑤ backlog 同步：新增 6 条 suggest 候选（候选评估中 3 → 9）；本阶段无 backlog 上收、无候选移除。
>
> **容量基线（逐原子交付物求和，规划轮估算；执行期以 `git diff --shortstat` 校准）**：17-24 commits / **70-76 files** / 1,330-2,240 行。逐原子 files 求和：M74.1 11 + M74.2 11-13 + M74.3 6-8 + M74.4 19 + M74.5 5-7 + M74.6 18。**类型（按主类型计数）**：🎨3（M74.1 / M74.2 / M74.3）+ 📚/♿1（M74.4）+ ♿/🌐1（M74.5）+ 🧪1（M74.6）；🚀 能力扩展缺口显式标注（必修整改占满容量，无扩展候选可上收）。
>
> **用户可达性判定（规划规范 §2.6）**：M74.1–M74.5 均为 UI（移动导航 / 浮层 / 主题 / 页面语义 / 组件可访问性）；M74.6 为 UI 回归基建（无独立用户入口，服务前述原子的验收）。
>
> **执行顺序**：M74.1 → M74.2 → M74.3 → M74.4 → M74.5 → M74.6（测试基建最后，避免基线与守卫反复重建）。
>
> **D 阶段决策点**（条目已给默认值，D 阶段确认或调整并留痕）：D1（M74.1）移动导航用菜单按钮 + `CaomeiDrawer`；D2（M74.2）浮层宽度统一走 `--caomei-dialog-width` / `--caomei-drawer-size`，不用 `:breakpoints` 多档；D3（M74.3）新增文本 token、保留现有填充色；D4（M74.4）集中路由 → 标题映射 + i18n，不用 per-page `useHead`；D5（M74.4）页面标题标签 `h2 → h1`，不引入共享 PageHeader；D6（M74.5）触控命中区用 `::after` 24×24，密码按钮可改最小尺寸；D7（M74.3）首帧主题用 `<head>` 内联脚本，不做 SSR cookie；D8（M74.2）图表先 CSS `min-width: 0`，不足再加 ResizeObserver。
>
> **前置 / 风险**：文本 token 改动全站生效 → 全页对比度复扫 + 视觉基线；浮层宽度改 CSS 变量可能被库升级回退 → 静态守卫 + 视觉基线；移动菜单引入第二导航源 → 抽导航链接配置单点；H1 改动影响 h2 标签选择器与 UA 字号 → 同步 13 处选择器 + 显式字号 / margin + 计算样式基线；390 PNG 基线跨机器抖动 → 固定 locale / timezone / reducedMotion。

### 进度总览

| 大条目 | 小条目 | 状态 | 提交 | 审计 | 容量 |
|:--|:--|:--|:--|:--|:--|
| M74.1 移动端导航与页面外壳 | 2 | ✅ 已闭环 | `f1a637f2` | standard R1 Pass（W1–W6 / S1–S3 已修） | 实际 1 commit / 13 files / +434 −105 |
| M74.2 浮层与图表响应式 | 2 | ✅ 已闭环 | `117a8df7` | quick R1 Pass（W1–W4 已修） | 实际 1 commit / 11 files / +143 −14 |
| M74.3 主题可读性与首帧 | — | ✅ 已闭环 | `6a81708a` | standard R1 Reject（B1–B3）→ R2 Reject（B1）→ R3 Reject（导航状态）→ R4 Pass | 实际 1 commit / 40 files / +266 −53 |
| M74.4 文档语义与标题层级 | 4 | ✅ 已闭环 | `50199f54`（断言对齐 `9b847845`） | standard R1 Reject（B1/W2-W4）→ R2 Pass | 实际 2 commits / 53 files / +241 −59 |
| M74.5 组件可访问性与 i18n 细节 | — | ✅ 已闭环 | `16a12343` | quick R1 Reject（B1）→ R2 Pass | 实际 1 commit / 9 files / +115 −2 |
| M74.6 回归基建与守卫 | 3 | ✅ 已闭环 | `cd507c87`（字体 `07eabd4f`、触发用例 `3ed142c6`） | standard R1 Reject（B1–B3）→ R2 Reject（RB-1/RB-2）→ R3 Pass；字体修复 quick Pass | 实际 3 commits / 50 files / +307 −17 |

> 提交 / 审计 / 容量为归档批次实测回填；逐原子 files 为各 commit 的改动文件数（跨 commit 有重叠，不作求和口径），阶段窗口以唯一 diff `git diff --shortstat b944d8d9^..07eabd4f` 校准（13 commits / 94 files / +1,909 −225，含规划 `b944d8d9` 与收口修复 `6a40548b` / `c2b0bab4` / `acc00658`）。

### M74.1 移动端导航与页面外壳（P1 🎨）

- **目标**：≤768 提供可用的移动导航，320–1440 全站无页面级横向滚动，header 在窄屏不再把 nav 压到 0 宽；同时收口 320 下页面内容（图表 / 头部操作 / 摘要网格）的溢出。
- **优先级**：P1（F01 直接影响移动端可用性；`9f4da628` 未覆盖 <768）。
- **范围**：`apps/platform/app/layouts/default.vue`（nav 链接单点 + Drawer）、`app/assets/styles/main.scss`、`i18n/locales/{zh-CN,en-US}.json`、`tests/e2e/mobile-nav.e2e.test.ts`；页面级溢出收口：`app/pages/dashboard.vue`（severity 换行 + chart min-width）、`repos.vue` / `scans.vue`（header / actions 换行）、`pr-checks.vue`（summary auto-fit）、`notifications.vue` / `settings.vue`（minmax 下限）。
- **验收标准**：
  - AC1：320 / 390 / 768 下 `documentElement.scrollWidth === clientWidth`；≥1024 时桌面 nav 仍可见且不换行。
  - AC2：390 下菜单按钮可见；打开后当前角色可见的全部导航项可达；语言切换、主题切换、退出登录仍有可达入口（Drawer 内或保留图标位）；Esc 关闭、焦点归还触发按钮、body 锁滚动。
  - AC3：admin / viewer 的导航项集合与现有一致（权限不回归）；1440 桌面形态与视觉基线不出现非预期变化。
  - AC4：导航链接配置单点（桌面 / 移动共用），新增页面不改两处。
- **不做什么**：不做路由重构、不新增页面、不改权限模型、不改变桌面导航视觉密度。
- **依赖**：F01；`9f4da628` 的窄屏滚动意图；[设计稿 §3 F01](../../design/governance/platform-ui-quality-remediation.md#f01-移动端导航塌陷与页面横向滚动-r3-r5)。
- **交付物**：3-4 commits / 11 files / 300-420 行——① 导航配置抽取 + Drawer ② 页面级溢出收口 ③ e2e 与文档回填。
- **风险与缓解**：移动菜单与桌面 nav 双源漂移 → 抽链接配置单点；Drawer 与页面滚动冲突 → Esc / 焦点 / 锁滚动用例；窄屏隐藏项被误判为权限缺失 → 角色矩阵断言。

#### M74.1.1 移动导航

- **目标**：≤768 用菜单按钮 + Drawer 承载全部导航与语言 / 主题 / 用户 / 退出入口；桌面 nav 不变。
- **验收标准**：320/390/768 菜单可开、12 项可达、Esc 关闭并归还焦点；1440 视觉基线不变。
- **交付物**：1-2 commits / 5 files / 180-240 行。
- **依赖**：D1；`9f4da628`。

#### M74.1.2 320 页面级横向滚动收口

- **目标**：dashboard severity / 图表、repos / scans header actions、pr-checks summary、notifications / settings 网格在 320 不再撑宽页面。
- **验收标准**：13 个已登录页在 320/390/768 下 `scrollWidth === clientWidth`；1440 视觉基线不变。
- **交付物**：2 commits / 6 files / 120-180 行。
- **依赖**：M74.1.1；F12 图表收缩口径。

### M74.2 浮层与图表响应式（P1 🎨）

- **目标**：所有弹窗 / 抽屉在 390 视口完整可见、footer 按钮可达；1440 维持现有宽度；仪表板在窗口缩放后不溢出。
- **优先级**：P1（F02 使小屏浮层内容不可达；`platform.md §7.4` 严格约束被 11 处违反）。
- **范围**：8 个弹窗文件（`import-repos-dialog` / `repo-form-dialog` / `repo-batch-scan-dialog` / `scan-config-dialog` / `credentials` / `schedules` / `api-keys` / `repos/[id]/runs`）、`alert-run-sidebar.vue`、`dashboard.vue`（图表收缩复核，CSS 主修复随 M74.1.2）、定向 e2e / 视觉用例、`docs/standards/platform.md §7.4` 复核。
- **验收标准**：
  - AC1：390 下 5 个代表弹窗 + 1 抽屉的 `getBoundingClientRect()` 完全落在 `0..innerWidth`、footer 按钮可点；其余 4 个实例由源码变量映射表逐条断言；1280 下代表弹窗按变量值展开。
  - AC2：1440 下弹窗宽度与现状一致（760 / 520 / 480 / 440 / 560 / 720），无意外变窄。
  - AC3：整改前以一次性 `rg` 留存 11 处 inline `width` 命中；守卫口径与负例见 M74.6 AC2，整改后 0 命中。
  - AC4：1440 → 1024 窗口缩放（不刷新、等 3s）后 `scrollWidth === clientWidth`；图表 grid 随容器收缩。
- **不做什么**：不改弹窗内容 / 表单布局、不改 caomei-ui 源码、不新增浮层、不调整 1440 的设计宽度。
- **依赖**：F02 / F12；`run-detail-dialog` / `repo-history-dialog` 的 CSS 变量正确形态；[设计稿 §3 F02](../../design/governance/platform-ui-quality-remediation.md#f02-浮层固定内联宽度导致小屏越界-r5-platform-md-§7-4-违规)。
- **交付物**：2-4 commits / 11-13 files / 100-200 行——① 8 个弹窗改 CSS 变量 ② 抽屉 + 图表收缩复核 ③ 守卫与用例。
- **风险与缓解**：CSS 变量在库升级时被回退 → 静态守卫 + 视觉基线；图表 `min-width: 0` 不足 → 保留 ResizeObserver 兜底；抽屉宽度改小影响内容密度 → 390 / 1440 双视口截图。

#### M74.2.1 弹窗宽度统一

- **目标**：8 个弹窗文件全部改用 `--caomei-dialog-width`，390 下不越界。
- **验收标准**：390 代表弹窗 + 抽屉在视口内；10 个实例的变量 / 宽度映射表完整；1280 代表弹窗宽度=760；inline `width` 0 命中。
- **交付物**：1-2 commits / 9-10 files / 60-120 行。
- **依赖**：D2；`platform.md §7.4`。

#### M74.2.2 抽屉与图表收缩复核

- **目标**：告警运行抽屉改 `--caomei-drawer-size`；复核仪表板 1440 → 1024 缩放不溢出（图表卡片 `min-width: 0` / canvas `max-width: 100%` 已在 M74.1.2 落地，必要时补 ResizeObserver）。
- **验收标准**：390 抽屉在视口内；1440 → 1024 缩放无横向溢出。
- **交付物**：1-2 commits / 2-3 files / 40-80 行。
- **依赖**：D8；F12 anchor。

### M74.3 主题可读性与首帧（P2 🎨）

- **目标**：亮色与暗色主题全部文本达 WCAG AA；暗色仪表板中心值可读；暗色偏好首帧不闪白；无样式源工具类生效。
- **优先级**：P2（F03 对比度系统性不足；F04 1.72:1；F11 每页 FOUC；F13 无样式源工具类残留，规划期同源新增）。
- **范围**：`app/assets/styles/_variables.scss`（成对明暗文本 token）、`app/assets/styles/_caomei-tokens.scss`、`app/assets/styles/main.scss`、`app/pages/dashboard.vue`、`app/composables/use-color-mode.ts`、`app/app.vue` / `nuxt.config.ts`（首帧脚本）、`tests/e2e/theme-tokens.e2e.test.ts`。
- **验收标准**：
  - AC1：light + dark 全页「token × 实际 surface」对比度 ≥4.5（正文）/ ≥3（大字与图形），覆盖 `#fff` / `#f8fafc` / `#0f172a` / `#1e293b`；守卫测试含亮色 muted 与暗色 danger 至少两个 mutation 负例。
  - AC2：dark 下 `.dashboard__chart-center-value` 计算色为 `#f1f5f9`、对比度 ≥3；删除覆盖后测试失败。
  - AC3：暗色偏好下 `<head>` 同步脚本在 hydration 前把 `<html>` 置为 `.dark` 并设 `color-scheme: dark`；Playwright 在 `domcontentloaded` 断言 class 与计算 `color-scheme`，并确认首帧无浅色闪白（若改 SSR cookie 方案则断言原始 HTML 直接带 `.dark`）。
  - AC4：`.d-block` / `.mt-1` / `.text-warning` 两处提示块级换行、有上间距、呈警告色。
- **不做什么**：不改品牌色相、不改填充色（只加文本档）、不引入第三方主题、不做全局字体替换。
- **依赖**：F03 / F04 / F11 / F13；现有 `theme-tokens.e2e` 判据；[设计稿 §4](../../design/governance/platform-ui-quality-remediation.md#_4-warning)。
- **交付物**：3-4 commits / 6-8 files / 220-360 行——① 成对文本 token + 工具类 ② 暗色死规则 + 首帧脚本 ③ light/dark 守卫测试与文档。
- **风险与缓解**：文本 token 全站影响 → light / dark 全页对比度复扫 + 1440 / 390 基线；暗色路径复用亮色单值会造成新回归 → 成对 token + 暗色守卫；内联脚本与未来 CSP 冲突 → 在文档记录 nonce 迁移条件；填充色不变，避免按钮 / 徽章回归。

### M74.4 文档语义与标题层级（P2 📚/♿）

- **目标**：`<html lang>` 随 locale 正确、每页唯一页标题、每个已登录页恰有一个 H1 且层级不跳，视觉计算样式与改动前一致。
- **优先级**：P2（F05 / F06 / F07；屏幕阅读器与浏览器历史可用性）。
- **范围**：`app/app.vue`、新增 `app/utils/page-title.ts`、`i18n/locales/{zh-CN,en-US}.json`（`pageTitles.*`）、14 个页面标题标签 `h2 → h1` + 13 处 `h2` 标签选择器同步 `h1` + 显式字号 / margin、dashboard / settings 区块标题降级（h3 → h2、h4 → h3）、定向 e2e。
- **验收标准**：
  - AC1：`/` 的 `<html lang="zh-CN">`、`/en/` 的 `<html lang="en">`；切换语言后同步更新；不误设 `dir`。
  - AC2：标题映射覆盖全部静态路由与动态路由 `/repos/:id/runs`（模式匹配或 `meta.title`）；未知路由 fallback；任何页面 `document.title` 不再出现 `dependfix · dependfix`。
  - AC3：每个已登录页有且仅有一个 H1，dashboard / settings 区块标题降级后层级不跳（H1 → H2 → H3）。
  - AC4：改动不产生视觉差异——以改动前 `getComputedStyle` 的 font-size / margin / font-weight 为基线逐页比对，并做 390 / 1440 截图对比。
- **不做什么**：不做 SEO / OG 全量、不改路由结构、不引入共享 PageHeader 组件。
- **依赖**：F05 / F06 / F07；i18n 单点声明（`platform.md §7.2`）；[设计稿 §4](../../design/governance/platform-ui-quality-remediation.md#_4-warning)。
- **交付物**：4-5 commits / 19 files（4.3 与 4.2a/b 共享 dashboard / settings，按唯一文件计）/ 290-500 行——① lang + 标题映射 + 用例 ② 列表页 H1 ③ 账户 / 详情页 H1 ④ 区块标题降级。
- **风险与缓解**：标题映射遗漏新路由 / 动态路由 → 路由清单 + `/repos/:id/runs` 用例；H1 改动被标签选择器与 UA 字号依赖 → 同步改 13 处选择器并补显式字号 / margin；`lang` 与 i18n 切换时序 → 切换后断言。

#### M74.4.1 lang 与页级标题

- **目标**：`htmlAttrs.lang` 随 locale 更新；集中路由 → 标题映射覆盖全部静态路由与 `/repos/:id/runs`。
- **验收标准**：`/` 与 `/en/` 的 lang 正确；全部静态路由与动态路由 title 唯一；未知路由 fallback。
- **交付物**：1-2 commits / 5 files / 70-120 行。
- **依赖**：D4；i18n locales。

#### M74.4.2a 列表页 H1 标签

- **目标**：dashboard / repos / scans / alerts / pr-checks / env-events / schedules 七个列表页的页面标题标签由 `h2` 改为 `h1`，同步该页 `h2` 选择器为 `h1` 并补显式字号 / margin。
- **验收标准**：每页恰一个 H1；层级不跳；计算样式与改动前一致。
- **交付物**：1 commit / 7 files / 90-150 行。
- **依赖**：D5；M74.4.1 的标题映射。

#### M74.4.2b 账户与详情页 H1 标签

- **目标**：notifications / batch-runs / credentials / api-keys / users / settings / 仓库运行详情七个页面的页面标题标签由 `h2` 改为 `h1`，同步该页 `h2` 选择器为 `h1` 并补显式字号 / margin。
- **验收标准**：每页恰一个 H1；层级不跳；计算样式与改动前一致。
- **交付物**：1 commit / 7 files / 90-150 行。
- **依赖**：M74.4.2a；D5。

#### M74.4.3 区块标题层级

- **目标**：dashboard 的 h3 → h2、h4 → h3；settings 的 h3.settings-form__title → h2；保留原 class 样式并补显式字号 / margin。
- **验收标准**：两页层级 H1 → H2 → H3 不跳；计算样式与改动前一致；无视觉漂移。
- **交付物**：1 commit / 2 files / 40-80 行。
- **依赖**：M74.4.2a（dashboard）、M74.4.2b（settings）；D5。

### M74.5 组件可访问性与 i18n 细节（P2 ♿/🌐）

- **目标**：四类关键触控目标命中区 ≥24×24；`/users` 搜索有可访问名；en-US `Credential` 表头不截断。
- **优先级**：P2（F08 / F09 / F10；移动触控与屏幕阅读器）。
- **范围**：`app/assets/styles/main.scss` / `_caomei-tokens.scss`（命中区覆盖）、`app/pages/users.vue`、`app/pages/pr-checks.vue`（PR 链接间距）、`i18n/locales/{zh-CN,en-US}.json`（列名 / aria 文案）、定向 e2e。
- **验收标准**：
  - AC1：表格分组展开 / 行展开 / 密码显示 / PR 链接的命中区 ≥24×24（`::after` 或最小尺寸，计算样式断言）。
  - AC2：`/users` 搜索框在 a11y 树有可访问名（label 或 `aria-label`），不再是无名 textbox。
  - AC3：en-US 1440 / 390 下 `Credential` 表头 `scrollWidth <= clientWidth`，或存在 `title` / 可访问提示。
  - AC4：1440 视觉基线仅出现预期的触控命中区 / 列宽变化，无布局漂移。
- **不做什么**：不改 caomei-ui 上游包、不做全站触控目标审计、不改表格列定义以外的布局。
- **依赖**：F08 / F09 / F10；`platform.md §7.5` 上游归因流程；[设计稿 §4](../../design/governance/platform-ui-quality-remediation.md#_4-warning)。
- **交付物**：2 commits / 5-7 files / 120-220 行——① 命中区与搜索标签 ② 列宽 / tooltip 与用例。
- **风险与缓解**：伪元素命中区与库升级冲突 → 记录上游并加计算样式断言；PR 链接 padding 改变行高 → 视觉基线复跑；放宽列宽挤压其他列 → 390 / 1440 en-US 双视口检查。

### M74.6 回归基建与守卫（P2 🧪）

- **目标**：把 F01–F13 固化为可回归门禁：390 视觉基线、对比度守卫、inline width 静态守卫、移动导航 / 首帧主题 e2e。
- **优先级**：P2（防止本轮问题在后续迭代静默回归；当前视觉套件只有 1440×900）。
- **范围**：`apps/platform/tests/visual/`（1 spec + 8 张 390 基线）、`tests/e2e/`（移动导航 / 浮层 / 首帧主题）、`tests/e2e/theme-tokens.e2e.test.ts`、新增 `apps/platform/scripts/check-ui-guards.mjs` + 单测、`package.json` scripts、`.github/workflows/test.yml`（静态守卫 step）、`docs/standards/testing.md §6.7` 覆盖边界。
- **验收标准**：
  - AC1：新增 8 张 390 基线（header / alerts / repos / settings 各明暗两态）在 `build` 后不带 update 连跑两遍通过；反例标定（改 token / 改宽度 / 改语言）能红。
  - AC2：守卫单测用合成 fixture（临时 `.vue`）做负例；M74.2 整改前用一次性 `rg` 留存 11 处存量命中作为基线证据（不依赖守卫已落地）；整改后 0 命中；`pnpm run check:ui-guards` 接入 Test job 在 `pnpm -r build` 之后执行（阻断）。
  - AC3：移动导航、浮层 390、首帧主题、en-US 截断 e2e 全绿；测试名与注释不含编号标记。
  - AC4：`testing.md §6.7` 的覆盖边界同步为「390 覆盖 header + alerts/repos/settings，其余页面仍为 1440」，区分双视口能力与页面覆盖范围，并登记基线维护成本。
- **不做什么**：不追求全站 320 全页基线、不引入新测试框架、不替换 Playwright。
- **依赖**：M74.1–M74.5 完成；`tests/visual/README.md` 维护协议；[设计稿 §7](../../design/governance/platform-ui-quality-remediation.md#_7-验证与守卫)。
- **交付物**：3-5 commits / 18 files / 300-500 行（含 PNG）——① 390 基线 ② 守卫脚本 + 单测 + CI 接线 ③ e2e 与文档。
- **风险与缓解**：PNG 跨机器抖动 → 固定 locale / timezone / reducedMotion，遵循 `waitForVisualStable`；静态守卫误伤 → 只匹配 `CaomeiDialog` / `CaomeiDrawer` 目标；基线维护成本 → 仅 8 张，README 记录重建协议。

#### M74.6.1 390 视觉基线

- **目标**：新增 header / alerts / repos / settings 各明暗两态共 8 张 390 基线。
- **验收标准**：`build` 后不带 update 连跑两遍通过；反例能红。
- **交付物**：1 commit / 9 files（1 spec + 8 PNG）/ 80-180 行。
- **依赖**：M74.1–M74.5 完成；`tests/visual/README.md`。

#### M74.6.2 静态与对比度守卫

- **目标**：`check-ui-guards.mjs` 拦截 inline width；对比度守卫覆盖 light / dark；接入 Test job。
- **验收标准**：合成 fixture 负例通过；11 处存量失败输出留存；整改后 0 命中；Test job 阻断。
- **交付物**：1-2 commits / 5 files（脚本 / 单测 / theme-tokens / package.json / test.yml）/ 120-200 行。
- **依赖**：M74.2 / M74.3；testing §6.9 阻断强度。

#### M74.6.3 e2e 与文档

- **目标**：移动导航、浮层 390、首帧主题、en-US 截断 e2e；同步 testing §6.7 覆盖边界。
- **验收标准**：四组 e2e 全绿；`testing.md §6.7` 写明「390 覆盖 header + alerts/repos/settings，其余页面 1440」与基线维护成本。
- **交付物**：1-2 commits / 4 files（3 e2e + testing.md）/ 100-150 行。
- **依赖**：M74.1–M74.5。
