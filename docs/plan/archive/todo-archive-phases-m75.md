# M75 平台细节体验与发布窗口取证（2026-12-05 立项 / 2026-12-07 归档）

> **归档**：2026-12-07（用户指令「开始归档」）。阶段正文自 `todo.md` 迁出；改写限于：相对链接按 `archive/` 目录重算（`../design` → `../../design`、`../standards` → `../../standards`、`../../docs/guide` → `../../guide`、`backlog.md` → `../backlog.md`）；M75.5 状态改为移入 backlog 延期项并追加处置说明。
>
> **阶段定位**：收敛 M74 归档后保留的 6 条 UI suggest（S01–S06，合并为 4 个 UI 原子）+ 1 条发布窗口延期项；追加 caomei-ui 1.6.0 升级与全局技能 / 审计节奏收口。
>
> **收口结论**：M75.1–M75.4 与两条追加待办全部闭环；M75.5 首窗口在安全门禁失败（`47560880522`，GHSA-9qc3-h48f-7h96 已修复），下一窗口未到，按用户归档指令移出至 backlog 延期项，不声称闭环。阶段窗口 `4d48ea1f^..a8907211` 实测 27 commits / 119 files / +3,655 −548（含 1.3.0 手动发布与其记录提交）；推送后 Test / E2E / Visual / Coverage / CodeQL ×2 / VitePress / Docker 全绿。
>
> **审计终态**：M75.1 standard R1 Pass → R2 Reject → R3 Pass；M75.2 quick R1 Reject → R2 Pass；M75.3 quick R1 Pass → R2 Reject → R3 Pass；M75.4 quick 批 1 Pass → 全量复审 Pass；caomei-ui 1.6.0 standard 两分区 Pass + 文档 R2 Pass；全局技能收口 quick R2 Reject → R3 Pass。
>
> **残余**：M75.5 定时发布首窗口取证（已移 backlog，等待下一窗口）；`AGENTS.md:71`「引用裸名」适用范围限定需用户授权；M75.4 骨架覆盖的 22 处已在 e2e 取证 light / dark / 390 截图与 CLS<0.1。

## 当前阶段：M75 平台细节体验与发布窗口取证（2026-12-05 确认立项）

> **目标**：收敛 M74 归档后保留的 6 条 UI suggest（表格数字列与横向滚动提示、移动端视口单位、键盘与语言可访问性、加载态骨架屏），并完成首个定时发布窗口的取证；同时在阶段首位落地已登记的 caomei-ui 1.6.0 升级，使细节体验与依赖面同步到当前状态。
>
> **来源**：用户 2026-12-05 确认「平台细节体验与发布窗口取证」组合——上收 backlog 6 条 suggest（S01–S06）与 1 条发布窗口延期项；caomei-ui 1.6.0 为同日用户授权的追加临时待办。设计与决策见 [M75 设计稿](../../design/governance/platform-ui-polish-m75.md)；S01–S06 原始证据见 [平台 UI 质量整改设计稿](../../design/governance/platform-ui-quality-remediation.md) §5。
>
> **§3.4 交叉核验（2026-12-05 实测）**：
> ① 归档扫描：`rg -n "tabular-nums|skip link|骨架屏|横向滚动提示|100dvh|登录页语言" docs/plan/todo-archive.md docs/plan/archive/todo-archive-phases-m*.md` 仅命中 M74 归档对 S01–S06 的登记说明与「无实现提交」结论，无同题闭环；
> ② git log：`tabular-nums` / `100dvh` / `skip link` / `横向滚动` 无实现提交；`main.scss` 最近为 `16a12343` / `50199f54` / `6a81708a`（M74 批），`default.vue` 最近为 `f1a637f2`（M74.1），`login.vue` 最近为 `8cc3ae09`（2026-11-13，登录页未验证与自助重发，非同题）；
> ③ 代码 anchor：S01 全仓 `tabular-nums` 0 命中；S02 `main.scss:60` / `:312` 仍为 `min-height: 100vh`（backlog 记载行号已漂移）；S03 `layouts/default.vue` 无 skip link；S04 无横向溢出提示；S05 `pages/login.vue` 无语言入口（**「语言选择器命名」半已由 M74.1 `f1a637f2` 落地**：`default.vue:117` / `:203` 传 `:label`，`mobile-nav.e2e.test.ts:107` 断言 combobox 名「语言」，不再纳入实现范围）；S06 `common.empty.loading` 22 处纯文本（`rg -c "common.empty.loading" apps/platform/app --glob '*.vue'` 合计 22）；
> ④ 决策前提：D1–D7 见 [设计稿 §2](../../design/governance/platform-ui-polish-m75.md#_2-设计决策)；
> ⑤ backlog 同步：移出 6 条 suggest 与 1 条发布窗口延期项（候选评估中 9 → 3）；发布构建复用取证保留（M75.5 读数供其后续使用）；新增 self-scan dogfood 基线红观察项。
>
> **容量基线（逐原子交付物求和，规划轮估算；执行期以 `git diff --shortstat` 校准）**：阶段合计 13-15 commits / 58-72 files / 550-870 行（含追加待办）。逐原子：M75.1 2 commits / 4-8 files / 80-160 行；M75.2 1 / 1-2 / 10-20；M75.3 2-3 / 5-8 / 60-120；M75.4 2 / 6-10 / 120-220；M75.5 1-2 / 2-4 / 80-150。**类型（按主类型计数）**：🎨3（M75.1 / M75.2 / M75.4）+ ♿/🌐1（M75.3）+ 🚀1（M75.5）；追加待办为 🛠️（依赖升级）。**技术债 / 独立测试覆盖缺口显式登记**（候选池无对应可用候选；各原子自带定向用例与视觉守卫）。
>
> **计数口径**：视觉基线 31 张由 `find apps/platform/tests/visual -name '*.png' | wc -l` 复算；`common.empty.loading` 22 处由 `rg -c` 复算；e2e 271 passed / 2 skipped 为 2026-12-05 本地全量运行记录，执行时以实际读数为准。
>
> **§3.1.1 插队容量评估**：追加待办约 5 commits / 40 files / 200 行，相对原子基线 8-10 commits / 18-32 files / 350-670 行，commits 约 50-62%、files 约 125-222%，字面命中容量阈值 2（≥ 原计划 50%）。因该批系阶段启动前用户授权且预算已计入阶段合计（13-15 / 58-72 / 550-870），结论为**暂不移出原子**、阶段维持 5 原子 + 1 追加；若执行期重新估算超过合计上限，再按 §3.1.1 再平衡并留痕。
>
> **用户可达性判定（规划规范 §2.6）**：M75.1–M75.4 均为 UI 可达（表格阅读 / 移动端首屏 / 键盘与语言 / 加载态）；M75.5 为运维取证（用户不可达，交付面为 run 证据与文档）；追加待办为 UI 依赖升级（用户可达，视觉可感知）。
>
> **执行顺序**：追加（caomei-ui 1.6.0）→ M75.5（窗口数据落地后尽快）→ M75.1 → M75.2 → M75.4 → M75.3（视觉相关先做、无障碍最后，避免基线反复重建）。
>
> **D 阶段决策点**（条目已给默认值，D 阶段确认或调整并留痕）：D1 数字列用列定义 `align` + 页面 scoped `tabular-nums`，不改 DataTable 全局默认；D2 横向滚动提示用 CSS 渐变 + 共享指令（`ResizeObserver` + `scroll`）；D3 `100dvh` 优先、`100vh` 兜底；D4 skip link 放布局首元素 + `main` 锚点 + `scroll-margin-top`；D5 语言切换复用 `setLocale`（D 阶段由 `switchLocalePath` 改为 `setLocale`，见设计稿 D5 留痕），不改检测优先级；D6 骨架屏复用 `CaomeiSkeleton`；D7 发布取证只读，不实现 skip 条件。
>
> **前置 / 风险**：caomei-ui 1.6.0 的 `reka-ui` 2.12 浮层异步化需全量 e2e 覆盖；一次性重建 31 张基线会稀释回归信号 → 逐张归因并只重建受影响页；骨架屏可能引入 CLS → 行高对齐 + 元素级截图；发布窗口失败即登记未证实，不补发、不声称闭环。

### 进度总览

| 大条目 | 小条目 | 状态 | 提交 | 审计 | 容量 |
|:--|:--|:--|:--|:--|:--|
| M75.1 表格可读性收口 | — | ✅ 已闭环 | `255c794d` | standard Pass（R1 Pass / R2 Reject / R3 Pass） | 实际 1 commit / 17 files |
| M75.2 移动端视口单位 | — | ✅ 已闭环 | `00c45be9` | quick Pass（R1 Reject → R2 Pass） | 实际 1 commit / 3 files |
| M75.3 键盘与语言可访问性 | — | ✅ 已闭环 | `766e906f` | quick Pass（R1 Pass → R2 Reject → R3 Pass） | 实际 1 commit / 11 files |
| M75.4 加载态骨架屏 | — | ✅ 已闭环 | `5fc66545` / `54c92f21` | quick Pass（批 1 + 全量复审） | 实际 2 commits / 26 files |
| M75.5 定时发布首窗口取证 | — | ⏸️ 移出至 backlog（延期，待下一窗口） | `78b4b155` | — | 计划 1-2 commits / 2-4 files / 80-150 行 |

> 状态 / 提交 / 审计由执行与归档批次回填；容量为规划轮估算。

### M75.1 表格可读性收口（P3 🎨）

- **目标**：数字列可跨行快速比对（右对齐 + 等宽数字），宽表在窄视口可感知「还有列」。
- **优先级**：P3（候选池 S01 重要 2 / 紧急 2；S04 重要 2 / 紧急 2）。
- **范围**：`apps/platform/app/pages/alerts.vue` / `batch-runs.vue` / `dashboard.vue`（数字列 `align` 与 `tabular-nums`）、`apps/platform/app/components` 内的表格容器共享样式 / 指令、`tests/e2e`（对齐与提示行为）、`tests/visual`（受影响基线）。
- **验收标准**：
  - AC1：数字列表头与单元格右对齐，`getComputedStyle` 含 `font-variant-numeric: tabular-nums`（e2e 断言）。
  - AC2：横向滚动提示仅在 `scrollWidth > clientWidth` 时显示；滚到左 / 右端点后对应侧提示消失（e2e 断言）。
  - AC3：暗色模式下提示可见且使用主题 token；1440 / 390 基线只出现预期对齐 / 渐变变化。
  - AC4：非数字列与排序 / 分页行为不变；`check-ui-guards` 与 a11y 用例通过。
- **不做什么**：不改列定义、排序、分页与筛选；不改 DataTable 全局默认密度 / 对齐；不新增依赖。
- **依赖**：S01 / S04；D1 / D2；`DataTableColumn.align` 与 `scrollWidth` 观测能力；[设计稿 §3 M75.1](../../design/governance/platform-ui-polish-m75.md#m75-1-表格可读性收口-s01-s04)。
- **交付物**：2 commits / 4-8 files / 80-160 行——① 数字列样式与列定义 ② 滚动提示组件 / 指令与测试。
- **风险与缓解**：列宽变化连带多页基线 → 只重建受影响页并逐张归因；`ResizeObserver` 泄漏 → 指令卸载时断开；提示在无溢出时误显示 → 以单一条件渲染。
- **执行记录（2026-12-06）**：`DataTableColumn.align` 取 `right`（库类型无 `end`）；alerts（出现次数 / 首末发现）、batch-runs（进度 / 嵌套告警数）、scans（告警数 / 已修复）、dashboard 统计值启用 `tabular-nums`；新增 `table-scroll-hint` 组件（溢出渐变、端点消失、按分页器高度回退）；e2e `table-readability` 4 passed、视觉 32 passed ×3；重建 10 张受影响基线（alerts 数字列、390 alerts 右缘渐变、batch-runs 进度列、scans 数字列），其余基线未动。

### M75.2 移动端视口单位（P3 🎨）

- **目标**：移动端浏览器地址栏收起 / 展开时首屏不跳变、不裁切。
- **优先级**：P3（候选池 S02 重要 2 / 紧急 2）。
- **范围**：`apps/platform/app/assets/styles/main.scss` 的 `.platform`（`:60`）与 `.auth`（`:312`，认证页首屏另用 `100svh`）；`tests/e2e` 的 390 / 320 断言；390 视觉基线。
- **验收标准**：
  - AC1：390 / 320 下首屏内容不被裁切（关键元素 boundingBox 在视口内）。
  - AC2：`min-height` 计算值使用 `dvh`（支持时）、认证页首屏使用 `svh`，均保留 `vh` 兜底；不支持 `dvh` / `svh` 的环境回退 `vh`。
  - AC3：1440 桌面视觉无差异；390 基线只出现预期的视口高度语义变化（如有）。
- **不做什么**：不改页面内容高度、滚动容器与布局结构；不引入 JS 视口测量。
- **依赖**：S02；D3；[设计稿 §3 M75.2](../../design/governance/platform-ui-polish-m75.md#m75-2-移动端视口单位-s02)。
- **交付物**：1 commit / 1-2 files / 10-20 行。
- **风险与缓解**：`min-height` 与内部滚动容器叠加 → 390 实测；旧浏览器不支持 `dvh` → 保留 `vh` 兜底并做回退断言。
- **执行记录（2026-12-06）**：实测生产构建（Lightning CSS）会裁掉同规则重复声明，故采用 `100vh` 基础规则 + `@supports (height: 100dvh|100svh)` 分块；新增 `viewport-units.e2e.test.ts`（390/320 声明与布局断言）；视觉 32 passed、无基线变更。

### M75.3 键盘与语言可访问性（P3 ♿/🌐）

- **目标**：键盘 / 屏幕阅读器用户可跳过导航直达主内容；登录 / 注册页可选择语言（语言选择器命名已由 M74.1 落地，本原子只保留回归断言）。
- **优先级**：P3（候选池 S03 重要 2 / 紧急 1；S05 重要 2 / 紧急 1）。
- **范围**：`apps/platform/app/layouts/default.vue`（skip link + `main` 锚点）、`apps/platform/app/pages/login.vue` / `register.vue`（语言切换）、`i18n/locales/{zh-CN,en-US}.json`、`tests/e2e`（焦点链 / 语言切换；命名回归沿用现有 `mobile-nav.e2e.test.ts`）。
- **验收标准**：
  - AC1：Tab 首焦点为 skip link；激活后焦点落到 `main`；`scroll-margin-top` 作为未来吸顶化的前瞻兜底（当前 header 非 sticky）。
  - AC2：登录 / 注册页可切换 zh / en，切换后仍停留当前页（不 404），表单输入与主题状态保留。
  - AC3：已登录页语言选择器的可访问名回归由 `mobile-nav.e2e.test.ts:107` 的 combobox「语言」断言覆盖（M74.1 `f1a637f2` 已实现），本原子不新增命名实现；断言失败按回归缺陷修复。
  - AC4：除登录页右上角语言选择器区域的两张基线外，1440 其余视觉不变；现有 a11y 用例全绿。
- **不做什么**：不改导航结构、语言检测优先级与路由策略；不新增语言。
- **依赖**：S03 / S05；D4 / D5；`@nuxtjs/i18n` 的 `setLocale`；[设计稿 §3 M75.3](../../design/governance/platform-ui-polish-m75.md#m75-3-键盘与语言可访问性-s03-s05)。
- **交付物**：2-3 commits / 5-8 files / 60-120 行——① skip link 与样式 ② 登录 / 注册语言切换 ③ e2e 覆盖（含现有命名断言回归）。
- **风险与缓解**：语言切换触发重挂载 → 表单草稿用 `useState` 保留；视觉隐藏方案影响可读性 → 仅聚焦可见。
- **执行记录（2026-12-07）**：`default.vue` 首元素 skip link + `main#main-content tabindex=-1`；登录 / 注册右上角语言选择器用 `setLocale`，4 个字段以 `useState` 草稿跨 locale 重挂载保留、成功提交后清空；新增 `auth-a11y.e2e.test.ts`（3 passed），登录基线仅右上角 3544 px 变化；`mobile-nav` / `document-semantics` / `accessibility-details` 回归通过。

### M75.4 加载态骨架屏（P3 🎨）

- **目标**：长请求时列表 / 卡片首屏显示结构化占位，替代一行纯文本加载态。
- **优先级**：P3（候选池 S06 重要 2 / 紧急 1）。
- **范围**：`apps/platform/app/pages` 与 `components` 中的 loading 分支（当前 22 处 `common.empty.loading`，复算命令见阶段头「计数口径」），分批覆盖高流量页；`tests/visual` / `tests/e2e` loading 态。
- **验收标准**：
  - AC1：加载超过 300ms 时显示与真实内容尺寸接近的骨架（元素级截图佐证）。
  - AC2：暗色 / 390 下骨架可见；不引入布局跳动（CLS 观测）。
  - AC3：请求完成 / 失败后正确切换到数据或空态；不改变请求与缓存策略。
  - AC4：22 处按批次覆盖，未覆盖项登记为显式残余（不以部分覆盖声称全量闭环）。
- **不做什么**：不改数据请求、缓存与防抖策略；不自建骨架组件（复用 `CaomeiSkeleton`）；不改空态文案键。
- **依赖**：S06；D6；caomei-ui 1.6 的 `CaomeiSkeleton`（追加待办先执行）；[设计稿 §3 M75.4](../../design/governance/platform-ui-polish-m75.md#m75-4-加载态骨架屏-s06)。
- **交付物**：2 commits / 6-10 files / 120-220 行。
- **风险与缓解**：骨架尺寸造成 CLS → 固定行高 / 尺寸对齐；22 处分批 → 按高流量页优先并登记残余；loading 闪烁 → 沿用页面既有 loading 判定，不加新防抖。
- **执行记录（2026-12-07）**：新增 `loading-skeleton`（CaomeiSkeleton 行占位 + `role=status`），22 处 `common.empty.loading` 全部替换（含对话框 / 侧栏 / 表单内嵌加载态）；e2e 延迟 `/api/repos` 验证「骨架 → 表格」，并取证 light / dark / 390 元素级截图与 CLS 断言（< 0.1）；视觉 32 passed（骨架仅瞬时态，无基线变更）；旧文案键保留供空态使用。

### M75.5 定时发布首窗口取证（P2 🚀）

- **目标**：取得首个 `schedule` 发布窗口的完整证据，确认定时发布链路与质量门 / OIDC 发布按设计工作。
- **优先级**：P2（候选池延期项重要 4 / 紧急 2；窗口 2026-12-05 20:00 CST）。
- **范围**：GitHub Actions run（probe / release）、release commit、版本与 tag、CHANGELOG、构建时长与 registry 回读原始读数；证据回填 `docs/design/governance/release-pipeline.md` 与 [设计稿 §7](../../design/governance/platform-ui-polish-m75.md#_7-发布窗口取证口径)。
- **验收标准**：
  - AC1：记录 schedule run 的 probe 输出与 `has_changes` 值（本次规划期本地实测 `true`）。
  - AC2：有变更轮产出 `chore(release): x.y.z [skip ci]`，质量门与 OIDC 发布成功；记录 run id、版本、tag。
  - AC3：无变更短路分支本次未触发，登记为待后续窗口（或用户已批准的 dry-run 方案），不声称闭环。
  - AC4：构建时长 / registry 回读原始读数归档，供「发布构建复用取证」后续使用（不关闭该项）。
- **不做什么**：不改 `release.yml`、不实现 skip 条件、不补发版本、不引入新 registry、不做破坏性回滚。
- **依赖**：2026-12-05 窗口；`create-release-plan.mjs --check`；[发布指南](../../guide/release.md)；[设计稿 §7](../../design/governance/platform-ui-polish-m75.md#_7-发布窗口取证口径)。
- **交付物**：1-2 commits / 2-4 files / 80-150 行（证据表 + 文档回填 + backlog 闭环）。
- **风险与缓解**：窗口失败 / 延期 → 记录未证实，不补发；OIDC 权限异常 → 记录失败点；证据时点 → 以 run 永久链接与 commit 为锚。
- **首窗口读数（2026-12-06 取证，未闭环）**：run [`47560880522`](https://github.com/dependfix/dependfix/actions/runs/47560880522)（`schedule`，headSha `f94aa3e3`，实际启动 2026-12-05T19:39Z / 2026-12-06 03:39 CST，较名义窗口延迟约 7h39m）。`Release probe` 输出「5 个包有版本变更」，`has_changes=true`（AC1 已取）；`Release` job 在 `Pre-check release security alerts` 失败：新披露 high 告警 GHSA-9qc3-h48f-7h96（`@intlify/core-base`，Dependabot #137）未登记豁免，后续质量门 / 发布步骤全部跳过。该告警已由 `bcffd768` 修复，按 D7 不补发、不声称闭环；AC2 待下一窗口（名义 2026-12-12 12:00 UTC）回填。
- **手动发布记录（2026-12-07，用户指令「周回归通过后发布」）**：Weekly Regression run [`47683363943`](https://github.com/dependfix/dependfix/actions/runs/47683363943) success；发布提交 `2cf2a161`（1.3.0），release run [`47684420367`](https://github.com/dependfix/dependfix/actions/runs/47684420367) success；tag / GitHub Release `v1.3.0`，npm `@dependfix/core` / `@dependfix/engine` / `dependfix` 1.3.0 + `@dependfix/mcp` 1.2.1，`@dependfix/platform` tag-only（1.3.0）；Docker run [`47685053870`](https://github.com/dependfix/dependfix/actions/runs/47685053870) success。本次为手动通道，不替代 schedule 首窗口取证，M75.5 仍待下一窗口。

- **归档处置（2026-12-07）**：用户指令开始归档；M75.5 因首窗口安全门禁失败、下一窗口 2026-12-12 12:00 UTC 尚未到达，仍未闭环；移入 [backlog 延期项](../backlog.md#延期-暂缓项) 继续等待，不在本归档声称闭环。手动发布 1.3.0（`47684420367`）仅作发布链验证。

### 追加临时待办（不占阶段条目编号）

#### caomei-ui 1.4.0 → 1.6.0 升级（2026-12-05，用户明确授权；追加通道）

> **状态**：✅ 已闭环（2026-12-06；commits `269f5456` / `6e93d3af` / `8e5ba0ce` / `4cd8bb9f` / `1c9403f6`；
> 实证见 [升级 §15.19](../../design/governance/caomei-ui-migration-upgrades.md#_15-19-caomei-ui-1-6-0-升级实证-2026-12-06)；
> Review Gate 两分区 standard Pass + 文档复审 Pass，工件 `artifacts/review-gate/2026-12-06-caomei-ui-1.6.0.md`）。
> 按 [规划规范 §3.1](../../standards/planning.md#_3-1-新需求默认走-评估-→-backlog-原则-hard-requirement) 追加通道处置，
> 不与 [backlog.md](../backlog.md) 重复登记，不占阶段条目编号与类型平衡。

- **评估结论（2026-12-05）**：npm pack 语义级比对 + 上游 release notes + 平台使用面扫描三方核对，
  结论为「无破坏性契约；1 处必须适配 + 1 处基线连带 + 1 处引擎级变更」。
  - **兼容面**：`Caomei*` 导出 116 → 176（删除 0）、类型导出删除 0；
    全局 token 96 → 96（变更 0），`styles/index.css` 语义零差异；
    CSS 类名 293 → 366（删除 0）；组件目录 72 → 103。
    平台已用的 Select / Dialog / Input / MultiSelect / TagsInput 运行时零差异。
  - **必须适配**：1.5.0 起 `DatePicker` 的 `max-width` 回退键由
    `--caomei-select-max-width` 改为 `--caomei-date-picker-max-width`（含时间档 15rem），
    `run-filter-bar.vue` 两个 `show-time` 日期输入会从全宽缩到 240px。
  - **基线连带**：1.5.0 恢复表头行高（`vertical-align: top`），按 1.4.0 重建的
    表格类视觉基线会整体上移约 3px。
  - **引擎变更**：`reka-ui` 2.11.0 → 2.12.0，浮层内容改为异步组件
    （上游以 body `MutationObserver` 补隔离），浮层时序 / 焦点需回归覆盖。
  - **行为改善**：非模态浮层首击穿透（可关闭 1.4.0 首击观察项）；
    Button 单行行高 1.25 修复 1px 裁字。
- **目标**：把 `caomei-ui` 从精确锁定的 `1.4.0` 升级到 `1.6.0`，在保持现有 UI 行为与
  布局预期（日期输入全宽、表格页基线可解释）的前提下完成适配、基线与文档闭环。
- **范围**：`apps/platform/package.json` + `pnpm-lock.yaml`；`_caomei-tokens.scss`
  （补 `--caomei-date-picker-max-width`）；视觉基线 31 张重建；设计稿新增 §15.19；
  backlog 浮层首击观察项收口。可选清理：`main.scss` 中与库内建 `.caomei-hit-target`
  重复的 3 组 `::after` 命中区规则。
  **不做**：不使用新增 31 个组件改造现有页面；不改主题 / 品牌色 / 既有布局口径；
  不拆 1.5.0 单独验证；不绕过 `minimumReleaseAge`（执行时该配置已自然满足）。
- **验收标准**：① `pnpm install --frozen-lockfile` 通过且 `pnpm why caomei-ui -r` 单版本 1.6.0；
  ② 扫描页两个日期时间输入保持与 1.4.0 等价的全宽（不被 240px 上限截断）；
  ③ `--update-snapshots=all` 重建后不带 update 连跑两轮全绿，改动基线逐张归因；
  ④ 全量 e2e 通过（2026-12-05 本地全量记录 271 passed / 2 skipped，执行时以实际读数为准），浮层类用例两轮稳定；
  ⑤ 单测 / `typecheck` / `lint:check` / `lint:css:check` / `build` / `gates:docs` 全绿；
  ⑥ §15.19 记录差异、命中面、基线量化与验证矩阵；⑦ backlog 观察项按结论关闭或修订。
- **依赖与风险**：1.6.0 已于 2026-12-05 10:30 UTC 发布（上游无 open issue）；
  `reka-ui` 2.12 异步浮层属中高风险，必须全量 e2e 覆盖；一次性重建 31 张基线会稀释
  下一轮视觉回归信号，须逐张归因而非「红即重建」；新增 `qrcode`（约 29 包安装面，
  未使用即摇树）、`embla-carousel-vue`、`@formkit/drag-and-drop` 仅影响安装面。
- **交付物**：约 5 commits / 约 40 files（31 张为基线 PNG）——① 依赖升级 ② 日期宽度适配
  ③ 基线重建 ④ 浮层 / e2e 适配（按实测）⑤ §15.19 与 backlog 收口；
  跨 deps / 样式 / 测试 / 文档 4 个面，按 governance 阈值补设计文档并 standard 分模块审计。

#### 全局技能去重与审计节奏（2026-12-05，用户明确授权；追加通道）

> **状态**：✅ 已闭环（2026-12-05 提交 `75532ec8` / `918efb8a` / `17cbb500` / `f94aa3e3`；
> 2026-12-06 复核 ①–⑤ 全通过，并修正 `ai-collaboration.md` 残留的旧引用口径 `b279e4bd`；
> Review Gate quick 收口复核 Pass，工件 `artifacts/review-gate/2026-12-05-global-skill-dedup-audit-cadence.md`。
> `AGENTS.md` 为受保护文件未改，其「引用裸名」同句的适用范围限定待用户授权后同步）。
> 按 [规划规范 §3.1](../../standards/planning.md#_3-1-新需求默认走-评估-→-backlog-原则-hard-requirement) 追加通道处置，
> 不与 [backlog.md](../backlog.md) 重复登记，不占阶段条目编号与类型平衡。

- **评估结论（2026-12-05）**：采纳 #305 / #304 的「部分采纳」结论；跳过项与边界见
  [落地设计](../../design/governance/global-skill-dedup-and-audit-cadence.md) §1。
- **目标**：全局技能只保留项目差异；安全 / UI 审计有固定节奏、证据台账与发版门禁。
- **范围**：`.ai/overrides/skills/*`、`.github/agents/*`、`docs/standards/{ai-governance,audit}.md`、
  `docs/design/governance/{audit-ledger,global-skill-dedup-and-audit-cadence}.md`、
  `scripts/{check-ai-governance,check-audit-cadence,check-release-audit,check-global-skills}.mjs`、
  `.github/workflows/{audit-cadence,release}.yml`。
- **验收标准**：① `pnpm run check:ai-governance` 7 条规则通过；② `pnpm run check:audit-cadence`
  通过且逾期可 exit 1；③ `pnpm run check:release-audit` 对 UI 改动 / 非 UI 改动分流正确；
  ④ 定向 vitest、`lint:md:check`、`check:docs`、`typecheck` 通过；
  ⑤ AGENTS / agent 不再出现「禁止全局同名 skill」表述。
- **不做什么**：不同步 `~/.claude/skills`；不改 M75 产品原子；不新增第二套安全扫描；
  不处理 `security-auto-fix.yml` 去留（另案）。
- **依赖与风险**：`AGENTS.md` 受保护文件已获授权；审计到期检查若接入 Test 会阻塞日常 PR → 只挂周任务；
  UI 门禁按改动面收窄，避免拖住周发布。
- **交付物**：3 commits / 18-22 files / 550-750 行（文档 + 覆盖层 + 4 个脚本与测试 + 2 个 workflow）。
- **§3.1.1 容量评估**：本批估算 files / 行数超过阶段原计划 50%，按用户「落盘并执行」指示优先完成；
  暂不移出 M75 原子（调整阶段范围需用户确认），执行后以 `git diff --shortstat` 校准，
  若影响 M75.5 发布窗口再提交再平衡候选。
