# 平台细节体验与发布窗口取证（M75 设计稿）

> **状态**：2026-12-05 立项 / 2026-12-07 归档（M75；M75.1–M75.4 + 2 条追加闭环，M75.5 移入 backlog 延期项）。**来源**：用户 2026-12-05 确认「平台细节体验与发布窗口取证」阶段组合——上收 M74 留在 backlog 的 6 条 UI suggest（S01–S06）、1 条发布窗口延期项，并接入已登记的 caomei-ui 1.6.0 升级追加待办。
>
> **口径**：本稿是 M75 的唯一设计事实源。原子目标 / 验收摘要见 [todo 归档分片](../../plan/archive/todo-archive-phases-m75.md)，建议来源（S01–S06 的原始证据）见 [平台 UI 质量整改设计稿](./platform-ui-quality-remediation.md) §5。S01–S06 在 M74 归档后仍原样保留为候选，本次上收不改写原始审计证据。

## 1. 背景与范围

M74 完成 4 blocker + 9 warning 的整改后，UI 审计剩余 6 条 suggest（S01–S06，均为 P3、体验 / 无障碍类细节），以及受发布窗口阻塞的「定时发布首窗口取证」延期项（P2）。同时，caomei-ui 1.6.0 已于 2026-12-05 发布并按用户决策登记为追加临时待办（不占阶段编号）。

本阶段把 6 条 suggest 合并为 4 个 UI 原子（关联项同原子，避免同一页面基线反复重建），加 1 个发布取证原子；caomei-ui 升级以追加待办身份在阶段首位执行。

| 来源 | 处置 |
|:--|:--|
| S01 数字列右对齐与 tabular-nums | M75.1（与 S04 合并） |
| S04 表格横向滚动视觉提示 | M75.1（与 S01 合并） |
| S02 移动端视口单位与 100vh | M75.2 |
| S03 增加 skip link | M75.3（与 S05 合并） |
| S05 登录页语言切换与选择器命名 | M75.3（与 S03 合并；命名半已由 M74.1 `f1a637f2` 落地，仅保留回归断言） |
| S06 加载态骨架屏 | M75.4 |
| 延期项「定时发布启用与首窗口取证」 | M75.5 |
| caomei-ui 1.6.0 升级 | 追加临时待办（阶段首位，见 [todo 归档分片](../../plan/archive/todo-archive-phases-m75.md)） |

**范围外**（保持 backlog / 暂缓）：Axiom 日志聚合（外部账号阻塞）、en-US 设计镜像全量翻译（成本高于收益）、major tag 自动更新（用户倾向不实施）、发布构建复用取证（依赖 M75.5 读数，独立评估）、管理端代发验证邮件（需方案决策）、兼容路由物理删除（需 AI 开关迁移决策）。

## 2. 设计决策

| 编号 | 决策 | 理由 |
|:--|:--|:--|
| D1 | 数字列用 `DataTableColumn.align` + 页面 scoped `font-variant-numeric: tabular-nums`，不改 DataTable 全局默认 | 只影响数字列；全局默认会改变所有表格的排版与基线 |
| D2 | 横向滚动提示用 CSS 边缘渐变 + 状态类，观测逻辑放共享指令（`ResizeObserver` + `scroll`） | 不引入新依赖；只在 `scrollWidth > clientWidth` 时显示 |
| D3 | `100dvh` 优先、`100vh` 兜底（同一声明顺序），`100svh` 仅用于认证页首屏；若构建期把同规则重复声明裁成只剩 `dvh` / `svh`，改用 `@supports` 分区保留 `vh` 基础规则 | 旧浏览器回退 `vh`；`dvh` 解决移动端 chrome 收起 / 展开跳变；2026-12-06 实测生产包会裁掉同规则重复声明，故本批采用 `@supports` 分区 |
| D4 | skip link 放布局首个可聚焦元素，`main` 加 `id` + `tabindex="-1"`，`scroll-margin-top` 作为未来吸顶化的前瞻兜底 | 不改变视觉布局，键盘 / 屏幕阅读器可用；当前 header 为常规流，不依赖 sticky |
| D5 | 登录 / 注册页语言切换复用现有 `@nuxtjs/i18n`（`setLocale`，写 `i18n_locale` cookie 并保留当前认证页），不改语言检测优先级；已登录页选择器命名沿用 M74.1 `f1a637f2` 的实现（`label` 透传 + e2e 断言），不重复实现 | 避免第二套语言状态；`setLocale` 与 `default.vue` 既有实现一致且额外持久化偏好；表单草稿用 `useState` 跨 locale 重挂载保留，成功提交后清空 |
| D6 | 骨架屏复用 `CaomeiSkeleton`（caomei-ui 1.6 已提供），不新增自建组件 | 尺寸 / 主题 / 暗色由库承担，减少自维护面 |
| D7 | M75.5 只读取证，不实现发布 skip 条件、不引入新 registry | 构建复用取证仍在 backlog，等读数齐备后独立评估 |

## 3. 原子设计

### M75.1 表格可读性收口（S01 + S04）

- **数字列**：alerts（出现次数 / 首次发现 / 最近发现）、batch-runs（进度 / 嵌套告警数）、scans（告警数 / 已修复）、dashboard 统计数字等，列定义补 `align: 'right'`（caomei-ui 1.6 的 `DataTableAlign` 仅 `left / center / right`，无 `end`），页面 scoped 样式加 `font-variant-numeric: tabular-nums`；表头与单元格同源，避免只对齐一侧。
- **横向滚动提示**：表格容器外层新增 `table-scroll-hint` 组件（非指令），观测 `scrollWidth / clientWidth`，溢出时显示左右边缘渐变；滚动到对应端点后对应侧提示消失；暗色用主题 token；渐变高度扣除分页器高度，不覆盖每页条数选择器。
- **验收**：数字列表头与单元格右对齐且 `getComputedStyle` 含 `tabular-nums`；提示仅在溢出时出现、端点上消失、暗色可见；1440 / 390 基线只出现预期对齐变化。
- **风险**：列宽变化连带基线 → 只重建受影响页；`ResizeObserver` 泄漏 → 指令卸载时断开。
- **D 阶段留痕（2026-12-06）**：caomei-ui 1.6 的 `DataTableColumn.align` 取值为 `left / center / right`（设计稿原写 `end`，实际用 `right`）；横向提示实现为 `table-scroll-hint` 组件（非指令），渐变高度按分页器高度回退，避免覆盖每页条数选择器。数字列覆盖 alerts（出现次数 / 首末发现）、batch-runs（进度 / 嵌套告警数）、scans（告警数 / 已修复）、dashboard 统计值。

### M75.2 移动端视口单位（S02）

- `.platform`（`main.scss:60`）与 `.auth`（`main.scss:312`）的 `min-height: 100vh` 改为 `100dvh` + `100vh` 兜底；认证页首屏用 `100svh` 避免地址栏展开时内容被裁。
- **验收**：390 / 320 首屏无裁切；浏览器 chrome 变化不出现高度跳变；1440 视觉无差异；`dvh` / `svh` 不支持时回退 `vh`（`svh` 用于 `.auth` 首屏）。
- **风险**：`min-height` 与内部滚动容器叠加 → 390 实测；旧的 `100vh` 断言 → 同步更新。

### M75.3 键盘与语言可访问性（S03 + S05）

- **skip link**：布局首个可聚焦元素「跳到主内容」，默认视觉隐藏、聚焦可见；激活后焦点落到 `main`。
- **语言切换**：登录 / 注册页提供 zh / en 切换（复用 `setLocale`，保留当前页并写 `i18n_locale` cookie）。已登录页语言选择器命名已由 M74.1 `f1a637f2` 实现（`default.vue:117` / `:203` 传 `:label`，`mobile-nav.e2e.test.ts:107` 断言），本阶段只保留回归断言，不新增实现。
- **验收**：Tab 首焦点为 skip link，激活后焦点入 `main`；登录页切换语言不 404 且主题 / 表单状态保留；现有「语言」combobox 名称断言保持通过（回归）；除登录页右上角语言选择器区域的两张基线外，1440 其余视觉不变。
- **风险**：语言切换触发重挂载 → 表单草稿用 `useState` 保留；视觉隐藏方案需保证聚焦可见。
- **D 阶段留痕（2026-12-07）**：实现用 `setLocale`（非 `switchLocalePath`），与既有布局一致并写 `i18n_locale` cookie；登录 / 注册 4 个表单字段以 `useState` 草稿跨重挂载保留、成功提交后清空；登录基线变化仅 `login-{light,dark}` 右上角 3544 px（bbox 1296,16–1424,44）。

### M75.4 加载态骨架屏（S06）

- 列表 / 卡片首屏 loading 分支（当前 22 处纯文本 `common.empty.loading`）分批替换为 `CaomeiSkeleton` 结构化占位，尺寸接近真实行高；请求 <300ms 时不闪烁的策略由页面既有 loading 状态控制，不新增防抖层。
- **验收**：加载 >300ms 显示结构化占位；暗色 / 390 可用；不引入布局跳动（CLS 观测）；不改变请求与缓存策略。
- **风险**：骨架尺寸与真实内容差异造成 CLS → 按实际行高设计并元素级截图；22 处分批，避免一次全改；迁移后旧文本键保留供空态使用。
- **落地（2026-12-07）**：新增 `loading-skeleton` 组件（`CaomeiSkeleton` 行占位 + `role=status` + `aria-label`），22 处纯文本 `common.empty.loading` 全部替换（页面 / 对话框 / 侧栏 / 表单内嵌加载态）；e2e 取证 light / dark / 390 元素级截图与骨架 → 表格切换期 CLS（断言 < 0.1）；视觉 32 passed 无基线变化（骨架仅瞬时态）。

### M75.5 定时发布首窗口取证（延期项，2026-12-07 移入 backlog）

- 首个 `schedule` 窗口：2026-12-05 12:00 UTC（20:00 CST，周六）。本地 `create-release-plan.mjs --check` 于规划期实测 `has_changes=true`（platform / core / engine / dependfix minor，mcp patch），预期为**有变更轮**。
- **取证项**：schedule run 的 probe 输出；release job 的质量门与 OIDC 发布；`chore(release): x.y.z [skip ci]` 提交；版本与 tag 列表；CHANGELOG 段；构建时长与 registry 回读原始读数（供「发布构建复用取证」后续使用，不关闭该项）。
- **验收**：记录 run id、headSha、发布版本、tag、结论；有变更轮全链路成功或失败点明确；**无变更短路分支本次未触发**，登记为待后续窗口（或 dry-run 方案），不声称闭环。
- **风险**：窗口失败 / 延期 → 记录未证实，不补发；OIDC 权限异常 → 记录失败点；证据时点 → 以 run 永久链接与 commit 为准。

## 4. 执行顺序与容量

1. 追加待办：caomei-ui 1.4.0 → 1.6.0（先做，避免与 UI 原子反复重建视觉基线）。
2. M75.5 发布取证（窗口数据落地后尽快，独立于 UI）。
3. M75.1 → M75.2 → M75.4 → M75.3（视觉相关先做，a11y 最后）。

| 单元 | commits | files | 行数 |
|:--|:--|:--|:--|
| 追加 caomei-ui 1.6.0 | 约 5 | 约 40（含 31 张基线） | 约 200 |
| M75.1 | 2 | 4-8 | 80-160 |
| M75.2 | 1 | 1-2 | 10-20 |
| M75.3 | 2-3 | 5-8 | 60-120 |
| M75.4 | 2 | 6-10 | 120-220 |
| M75.5 | 1-2 | 2-4 | 80-150 |
| **合计** | 13-15 | 58-72 | 550-870 |

阶段合计超过「10 文件 / 800 行」阈值，故本设计稿为必需交付物；审计按 standard 深度分模块（deps / 样式 / 测试 / 文档）执行。

## 5. 视觉基线策略

- caomei-ui 升级：`--update-snapshots=all` 重建全部 31 张（`find apps/platform/tests/visual -name '*.png' | wc -l`），逐张归因（表头行高回退 / 日期宽度 / Button 行高）。
- 每个 UI 原子：只重建受影响页，不带 update 连跑两轮确认幂等；390 组（8 张）与 1440 组分开归因。
- 禁止「先重建再看是否绿」：先解释每个改动基线，再更新；无法归因的差异按缺陷处理。

## 6. 测试与门禁

- 新增 e2e：数字列对齐 / `tabular-nums` 计算样式；横向滚动提示的出现与端点消失；skip link 焦点链；登录页语言切换；骨架屏加载态（必要时用路由拦截延迟）。
- 基线守卫：`check-ui-guards` 若新增样式规则需同步单测；a11y 用现有 `expectHitTarget` / 可访问名断言。
- 门禁：`lint:check`、`lint:css:check`、`typecheck`、platform 单测、全量 e2e（2026-12-05 记录 271 passed / 2 skipped，执行时以实际读数为准）、visual 31×2（`find apps/platform/tests/visual -name '*.png' | wc -l` = 31）、`gates:docs`、`build`（追加批次）。

## 7. 发布窗口取证口径

- 只读取证：不修改 `.github/workflows/release.yml`，不补发版本。
- 证据落点：`docs/design/governance/release-pipeline.md` §4.8、[todo 归档分片](../../plan/archive/todo-archive-phases-m75.md) 与 [backlog 延期项](../../plan/backlog.md#延期-暂缓项)（run id / 版本 / tag / 时长）；M75.5 已转 backlog，证据闭环以该项回填为准。
- 分支覆盖：本次为有变更轮（预计覆盖 AC②）；无变更短路（AC①）登记待后续窗口或用户已批准的 dry-run 方案，不写成闭环。

## 8. 风险与边界

| 风险 | 缓解 |
|:--|:--|
| caomei-ui 1.6.0 基线大范围变化稀释回归信号 | 逐张归因 + 两轮 no-update 连跑；后续 UI 原子只重建受影响页 |
| 骨架屏引入 CLS | 固定骨架行高 / 尺寸与真实内容对齐；元素级截图复核 |
| 横向滚动提示误显示 | 以 `scrollWidth > clientWidth` 为唯一条件；端点上隐藏；暗色 token |
| 未来 header 吸顶化后焦点被遮挡 | `scroll-margin-top` 前瞻兜底 + `scrollMarginTop` 断言（当前 header 非 sticky） |
| 发布窗口失败 / 延期 | 记录未证实，不补发、不声称闭环；等待下一个窗口 |
| 自扫描 dogfood 基线红（2026-12-05 连续多次 schedule 成功后的 1 次失败） | 登记 backlog 观察项；复现时按 self-scan 环境差异排查，不在本阶段修复 |
