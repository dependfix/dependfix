# caomei-ui 迁移：版本升级实证（§15.14-§15.23）+ 上游问题归因（§17）

## 15.14 caomei-ui 0.5.0 升级实证（M34.2，2026-10-01）

> **升级动机**：用户报告弹窗（`CaomeiDialog`）内 Select 展开时下拉面板「被裁剪 / 层级错误」；同时触发 backlog 延期项「caomei-ui 0.x → 1.0 升级回归」恢复条件①（用户指定目标版本 = `0.5.0`）。本节省略迁移期（§15.1-§15.13）历史正文，只记录 0.3.0 → 0.5.0 的增量差异、复核结论与**视觉门禁两条盲区轴（色阈值 / 面积预算）的实证**。

**1）版本与差异口径**

- `apps/platform/package.json`：`caomei-ui` `0.3.0` → `0.5.0`（精确锁定；`pnpm-lock.yaml` 同步）。
- 上游 `reka-ui` 在 0.3.0 / 0.4.0 / 0.5.0 三版均为 `2.10.4`（三版 tarball `package.json` 实测）→ **浮层引擎（Popper）无版本变化**，差异只能来自 caomei 自身。
- 差异口径：`npm pack caomei-ui@{0.3.0,0.4.0,0.5.0}` 后对 `dist` 做**剥 `[data-v-*]` 与文件名 hash 的语义级比对**（该仓库无 GitHub releases / tags，`CHANGELOG.md` 不在发布文件内）。
  > **方法论教训**：首次比对用 `grep -o "[^}]*}" | tr ';' '\n' | sort -u` 做归一化，**掩盖了同名规则的取值差异**（如 `z-index` 行），一度得出「Select CSS 逐字节相同」的错误结论；A 阶段审计以语义级比对推翻。后续同类核对一律用语义级 strip + 全文本 diff，不得用行集合 sort -u 近似。
- 语义级比对结果：77 个 CSS 文件规范名中 **17 个存在真实语义差异**（另有 1 个 `auto-complete/..._scoped.css` 仅 `@keyframes` 名内嵌 scope hash 变化，不属语义变更；其余为 hash 重命名）。

**2）变更清单（按性质分类 + 对 dependfix 的影响判定）**

| 类别 | 变更 | 平台使用面 | 影响判定 |
| :--- | :--- | :--- | :--- |
| **契约（破坏性）** | 表单外壳修饰类由 `caomei-select--{sm,md,lg,disabled,invalid}` 改挂 `caomei-field--*`；同批涉及 `input` / `textarea` / `input-number`（平台未引用） | `admin.e2e.test.ts` 2 处断言 | **已适配**：断言改 `caomei-field--disabled`（原生 `toBeDisabled()` 保留，语义不变） |
| **契约（破坏性）** | `Select` 触发器根类新增 `.caomei-field` 基类；`.caomei-select__field--{size}` 与 `.caomei-select--clearable` 保留 | 平台样式未引用旧修饰类（`rg` 复扫 0 命中） | 无额外适配 |
| **层级（本批动机）** | `Select` 面板 `z-index` 由 `--caomei-z-overlay`（1000）改为 `var(--caomei-select-z-index, var(--caomei-z-dropdown))`（1050）；**同批修复 `auto-complete` / `multi-select` 面板（1000 → 1050）与 `color-picker` 面板（`--caomei-z-modal` → dropdown 档）** | `CaomeiAutoComplete`（schedules 时区选择器）/ `CaomeiMultiSelect`（schedules 仓库多选）/ `CaomeiSelect`（弹窗内 8 处） | **正向**：模态内浮层不再依赖 DOM 顺序（详见第 3 条） |
| **视觉（色值）** | `tag` / `message` / `badge` 的 `--soft` 底色 `color-mix(... 12%)` → `8%`（库内注释：12% 时 primary 文本仅 4.37:1 < AA，8% ≥ 4.5:1） | `CaomeiTag` 53 处、`CaomeiMessage` 39 处、Badge | **正向（对比度）**：接受上游口径，平台不覆盖 |
| **视觉（色值）** | `switch` 拇指背景 fallback `--caomei-color-bg` → `--caomei-color-primary-foreground`；`toast` 强调色 fallback `--caomei-color-neutral-solid` → `--caomei-color-text-muted`（`color` 同步补 fallback） | Switch 4 处、Toast 全局 | 低风险；由视觉基线复核覆盖（见第 4 条） |
| **视觉（外壳）** | `input` / `textarea` / `input-number` / `select` 的边框 / 圆角 / 高度 / 焦点 / 非法态样式抽为共享 `.caomei-field` 基类 + 新增 `--caomei-field-*` token（**既有 token 值零变更**：145 个共有 token 无删改）；`styles/index.css` 新增 `[data-preset="minimal"]` 挂载选择器（与 `:root` 同批声明，默认预设下取值不变） | 全部表单控件 | 视觉等价性见第 4 条（`dialog-import-repos` 基线有 Δ≤23 的细微差异；受控 A/B 显示字段区确有小幅渲染变化，判定为外壳取值差异，非缺陷） |
| **新能力** | `Select` 新增 `#value` 插槽（自定义触发器展示）；`Button` 新增 `iconOnly` / `iconPosition`；新增 `CaomeiRichTextEditor`；`DataTable` 新增 `--caomei-data-table-pagination-justify` 钩子（默认值不变） | 未使用 / 未启用 | 无影响；`#value` 可恢复 `import-repos-dialog` owner badge，**不在本批范围**（属交互变更） |
| **a11y / 透传** | 新增 `_shared/panel-idref.js`（面板 id 注册进 Reka combobox 上下文，消除 `aria-controls` 空引用 / 时序漂移）；`auto-complete` / `multi-select` / `dropdown-menu-trigger` / `stepper-*` / `select-group` / `calendar-panel` 的 aria 接线；`color-picker` / `date-picker` 的 `disabled` 透传 | 可达 | 正向（可访问性），无行为契约破坏 |
| **供应链** | 新增传递依赖 `@vavt/cm-extension@2.0.0`（RichTextEditor 用，其 optional peer `md-editor-v3 ^7.1.0` 未安装）；`pnpm-lock.yaml` 另含与本次升级无直接关系的传递解析漂移 `source-map-js 1.2.1→1.2.2`、`ohash 2.0.11→2.0.12` | 未使用 RichTextEditor | 来源为 caomei-ui 自有仓库；平台未启用该组件，不引入新运行时路径；lockfile 漂移为同批 `pnpm install` 副产物 |

> **公开组件口径**（回应审计 RG-W1，原「47 → 48」不可复现）：以 `index.d.ts` 的 `as Caomei*` 导出计 **80 → 81**（推荐口径，可直接复现）；以 `dist/components/` 子目录数计 **48 → 49**（该目录下 `*.vue.d.ts` 文件数为 79 → 80）。三者均只 +1（`CaomeiRichTextEditor`），无移除 / 改名。

**3）层级缺陷的根因、修复与升级前取证**

- **机制**：Reka 的 `PopperContent` 会把面板元素的计算 `z-index` 镜像到 popper 定位包裹层（`contentZIndex.value = window.getComputedStyle(contentElement).zIndex`，`node_modules/reka-ui/dist/Popper/PopperContent.js`）→ **面板 CSS 的 z 档位就是实际层叠档位**。
- **0.3.0（缺陷态）**：面板 z = `--caomei-z-overlay` = **1000**，与模态遮罩同级、**低于** `.caomei-dialog__content` 的 `--caomei-z-modal` = **1001**；面板与模态同处根层叠上下文时，谁能压住对方**取决于 DOM 顺序**（门户在遮罩之后插入才侥幸可见）——即「层级错误」。
- **0.5.0（修复态）**：面板 z 提升到 `--caomei-z-dropdown` = **1050** > 1001；库内注释原文：「层级：面板必须高于模态内容（`.caomei-dialog__content` 等，`--caomei-z-modal`），否则在 Dialog / Drawer 内打开的 Select 会被模态卡片盖住（面板为 popper 挂到 body，与模态同处根层叠上下文，只能靠 z-index 分胜负）」。
- **升级前取证**（同一用例临时降回 0.3.0 运行）：`layerZ=1000` / `dialogZ=1001` → 断言「面板层 z 未高于弹窗内容 z」**失败**；升级后 `layerZ=1050` / `dialogZ=1001` → **通过**。截图 `artifacts/review-gate/m34.2/before-*.png` / `after-*.png`（gitignored）。
- **未复现项（结论修正）**：「面板被裁剪」在扫描场景（弹窗内首个 Select、弹窗底部 Select 向上翻转）均不成立——面板经 `SelectPortal` 挂到 body、`position: fixed`，无「真裁剪祖先」（`body` 的 `overflow: hidden` 属外壳常态且其矩形完整容纳面板）。故用户可见缺陷的实际轴是**层级（z 序）**，且该轴已由 0.5.0 修复，**未触发「提上游 issue」分支**。
- 「同一用例在缺陷态下仅 z 序断言失败、其余四项几何断言均成立」已由 0.3.0 降级复跑固化——即四项几何断言是**环境不变量守卫**（防止未来改用非 portal 实现或引入裁剪容器），唯一**缺陷检出断言**是 `layerZ > dialogZ`。

**4）视觉基线复核（testing.md §6.7 内容核验口径）+ 阈值盲区第二次实证**

强制全量重建基线（`--update-snapshots=all`）后与 0.3.0 期基线逐像素比对，**9 张全部变化**：

| 基线 | 差异像素 | 占比 | maxΔ | bbox | 归因 |
| :--- | ---: | ---: | ---: | :--- | :--- |
| alerts-light.png | 91526 | 7.06% | 244 | (278,207)-(1111,789) | 主体为 severity / source Tag 的 `--soft` 底色（12%→8%）；**`maxΔ 244` 来自其中的 `CaomeiSwitch` 拇指**（`--caomei-switch-thumb-bg` fallback 由 `--caomei-color-bg` → `--caomei-color-primary-foreground` = 亮色 `#0b0b0d`，bbox `(844,207)-(859,222)` 约 14px 实心圆） |
| alerts-dark.png | 91508 | 7.06% | 29 | (278,207)-(1111,789) | 同上（暗色档；暗色 `primary-foreground` 与 `bg` 差异小于亮色，故 maxΔ 较小） |
| alerts-right-light.png | 88544 | 14.77% | 11 | (0,72)-(822,506) | 同上（元素级补拍） |
| alerts-right-dark.png | 88529 | 14.77% | 11 | (0,72)-(822,506) | 同上（元素级补拍） |
| pr-checks-light.png | 25916 | 2.00% | 11 | (497,387)-(1034,634) | 状态 / 结论 Tag 的 `--soft` 底色 |
| repos-light.png | 23814 | 1.84% | 10 | (418,212)-(1035,345) | 标签列 Tag 的 `--soft` 底色 |
| repos-dark.png | 23844 | 1.84% | 9 | (418,212)-(1035,345) | 同上（暗色档） |
| login-light.png | 13864 | 1.07% | 236 | (527,561)-(912,596) | **陈旧基线追平（非升级引入）**：旧基线（M32.5 生成）仍是 teal-600，而 0.3.0 下主按钮**已是 teal-700**（`before-dialog-select-open.png` 实测 teal-700 2245 px / teal-600 0 px）→ M33.9 的 `--caomei-button-bg` 覆盖本就生效，只是当次因阈值盲区未被基线捕获；本批 `=all` 重建时追平 |
| dialog-import-repos-light.png | 2466 | 0.75% | 23 | (16,155)-(743,190) | 弹窗内表单字段 / Select 触发器外壳（field-shell 抽取后取值细微变浅） |
| **合计** | **450011** | — | — | — | — |

- **受控 A/B 佐证**（同一用例、同一状态、仅库版本不同）：`artifacts/review-gate/m34.2/before-dialog-select-open.png`（0.3.0）vs `after-dialog-select-open.png`（0.5.0）逐像素比对 **30322 px 差异 / maxΔ 242（单通道；三通道和为 564，与上表口径统一取单通道）/ bbox (418,212)-(1035,612)**（表体标签列 + 弹窗字段区）——与上表归因一致：升级确实带来渲染差异，而其中 tag 色值与字段外壳两类差异均**低于视觉阈值**，只会在强制重建时显形。
- **基线处置**：接受上述变更（soft 底 8% 有对比度依据；字段外壳差异为壳层取值、非缺陷）→ **9 张基线已按 0.5.0 渲染重建入库**；其中 `login-light.png` 属补追 M33.9 的既有色改，其余以 tag 色值变更为主。
- **第二条盲区轴（同批实证，独立于色阈值）**：`alerts-light` 的 Switch 拇指色差远超色阈值（pixelmatch colorDelta ≈ 3×10⁴ ≫ 1408.6），却仍被 **`maxDiffPixels: 200` 面积预算**吞掉（该图非抗锯齿差异像素实测 **164 ≤ 200**）→ 即「少面积 × 高色差」变更同样可逃逸门禁。两条轴（色阈值 / 面积预算）**已由 M34.3 闭环**（`threshold` 0.2 → 0.1、`maxDiffPixels` 200 → 100），口径与取证见 [测试规范 §6.7](../../standards/testing.md#_6-7-视觉回归-截图识别层-apps-platform)。
- **为什么此前 CI / 本地全绿**（`threshold: 0.2` 盲区实证）：pixelmatch 的 `maxDelta = 35215 × 0.2² = 1408.6`，而 `#0d9488 → #0f766e` 的 delta ≈ 308、Tag `12% → 8%` 合成色差约 Δ(9,4,4)（delta 更小）、字段外壳差异更小 → **全部低于阈值被判「同色」**，故失真基线仍持续通过。这是 [测试规范 §6.7](../../standards/testing.md) 登记的容差盲区，本批给出**两次实证**：① M33.9 主按钮 teal-600 → teal-700 **被吞**（铁证：0.3.0 下 `before-*.png` 实测已渲染 teal-700 2245 px / teal-600 0 px，而旧基线仍是 teal-600 且当时 CI 全绿）；② 本批 soft 底色 12% → 8% 同样被吞。**盲区可吞掉整块实底按钮（385×35）的色值变更**，灵敏度议题**已由 M34.3 闭环**（同口径色对 `#52525b → #0f766e` 实测 6407-6412 差异像素：0.2 档 0 超阈被吞，0.1 档 5935 超阈检出），口径见 [测试规范 §6.7](../../standards/testing.md#_6-7-视觉回归-截图识别层-apps-platform)。
- **方法论教训（本批踩坑，已回填上文第 1 条）**：`--update-snapshots` 不带 `=all` 时**只重写判定为「不匹配」的基线**；在盲区内判定为匹配 → 基线不被重写 → 由此对比得到的「零差异」是**假证据**（本次一度据此得出「视觉零漂移」的错误结论，后经 A 阶段审计质疑 + 元素级探针 + `=all` 强制重建推翻）。§6.7 口径必须用 `--update-snapshots=all` 强制重建后再逐像素 diff。
- **基线陈旧性推论**：因盲区长期吞掉色值变更，本仓既有基线可能混入「陈旧未追平」项（login-light.png 即为此类）——重建后的 9 张基线以 0.5.0 渲染为唯一参考，后续色值类改动仍需按 §6.7 主动核验，不能只依赖绿色门禁。

**5）验证矩阵（M34.2 收口）**

| 检查 | 命令 | 结果 |
| :--- | :--- | :--- |
| Lint | `pnpm lint` | 通过（0 error） |
| Typecheck | `pnpm typecheck`（platform `nuxt typecheck` + cli / mcp `tsc --noEmit`） | 全 Done，0 error |
| 单测 | `pnpm --filter @dependfix/platform test` | 1353 passed / 7 skipped / 0 failed |
| e2e | `TMPDIR=/dev/shm pnpm --filter @dependfix/platform test:e2e` | 175 passed / 0 failed（含类名适配后 admin 组 18/18） |
| 视觉回归 | `pnpm --filter @dependfix/platform test:visual`（重建基线后连跑两遍） | 9 passed ×2，二次运行零漂移 |
| 新增防复发用例 | `apps/platform/tests/visual/dialog-select-layer.visual.test.ts` | 2 例：弹窗内首个 Select、弹窗底部翻转 Select；断言 = 门户到 body + 面板在视口内 + 命中自身 + 无真裁剪祖先 + **面板层 z > 弹窗内容 z** |

**6）观察与遗留**

- 全量顺序运行首轮曾出现 2 例 `api-i18n`（POST /api/repos 重复仓库）语言断言失败：该组为**纯 API 用例、不加载客户端组件库**，升级不可能影响其语义；单文件 7/7 与二次全量 175/175 通过 → 判为共享 SQLite 状态导致的**顺序偶发**，已登记 [backlog §已知边界](../../plan/backlog.md)。
- `_caomei-tokens.scss` 暗色档假设「库基础预设 `--caomei-color-primary-foreground` = `#0b0b0d`（实测 13.29:1）」经 0.5.0 复核**未变**，注释已同步为已复核状态。
- **视觉阈值盲区**（可吞色值变更）不在本批范围 → **已由 M34.3 闭环**（`threshold` 0.2 → 0.1 / `maxDiffPixels` 200 → 100）；本批为其提供了第二条实证与量化基线差异。
- `Select` 的 `#value` 槽可恢复 owner badge（M31.4 因 0.3.0 无该槽而放弃）——登记为后续 UX 候选（不在 M34 范围）。

## 15.15 caomei-ui 0.6.0 升级回归实证（插队热修，2026-10-12）

> **背景（反例记录）**：`a86ac42 build(deps): bump caomei-ui from 0.5.0 to 0.6.0`（dependabot，2026-10-11）**只改 `apps/platform/package.json` + `pnpm-lock.yaml`**，未按 §15.14 口径做迁移实证与门禁回归 → master 的 `Test` job 自该批次起持续失败（CI run `38249528660`：`E2E` 与 `Visual Regression` 两个 job 均失败）。本节的结论之一是**流程性**的：0.6.0 并非纯样式增量，含 2 处**断言级契约变化**。

**1）变更清单（平台命中面 + 处置）**

| 类别 | 变更（0.6.0 实测） | 平台命中点 | 处置 |
| :--- | :--- | :--- | :--- |
| **契约（断言级）** | `DataTable` 在 `sort-mode="multiple"` 下**所有可排序列**都渲染 `.caomei-data-table__sort-index`；未参与排序者带 `--reserved` 修饰符且文本为空（源码 `sortIndexLabel(key)`：`sortState(key) ? String(sortIndex(key)) : ""`）。目的：排序时列宽不再跳动 | `platform-pages.visual.test.ts` 的 `alerts 分组与多列排序` 断言 `toHaveCount(2)` 失败（保留占位使计数 > 2） | **已适配**：断言限定 `:not(.caomei-data-table__sort-index--reserved)` |
| **视觉（占位，全表页）** | 同批 `DataTable` 的**排序图标**也改为全列渲染：未排序列表头渲染 `.caomei-data-table__sort-icon--reserved`（库内 `visibility: hidden` 占位），0.5.0 仅在排序列表头渲染图标 | 全部使用 `DataTable` 的页面（含**单列排序**的 `repos`，其不渲染 `sort-index`，故 `repos-*` 两张基线的唯一变更源就是本项） | **已接受**：库侧 UX 改进（表头不再因排序状态改变布局），不覆盖样式 |
| **视觉（token）** | `dialog` 内容容器底色由 `--caomei-color-bg` 改为 `--caomei-color-bg-elevated`（dist CSS 实测 `background: var(--caomei-color-bg-elevated)`） | `dark-mode.e2e.test.ts` 断言 `contentBackground === rgb(15, 23, 42)`（旧 `bg` 暗色档）失败，实测 `rgb(30, 41, 59)` | **已适配**：期望值改 `rgb(30, 41, 59)`（暗色 elevated `#1e293b`），守卫意图（暗色 ≠ light 近白底 `#f8fafc`）不变；注释同步 |
| **视觉（浮层 / 表体）** | 同批 `Drawer` / `Popover` 背景 `bg → bg-elevated`、`Popover` 圆角 `radius-md → radius-lg`、`Tabs` 列表 overflow / 分隔线重写 | 视觉基线 | **已重建**（10 张，见第 2 条） |

**2）视觉门禁回归与基线处置**

- `--update-snapshots=all` 强制重建 → 11 用例全绿；随后**不带 update 复跑 11 passed**（幂等确认）。
- **变更基线 10 张**：`alerts-light` / `alerts-dark` / `alerts-right-light` / `alerts-right-dark`（表头排序图标与序号保留占位）/ `repos-light` / `repos-dark`（仅排序**图标**保留占位，见上表第 2 行）/ `pr-checks-light`（同 alerts）/ `dialog-import-repos-light`（弹窗内容底色 `bg → bg-elevated`）/ `dialog-select-open-light` / `dialog-select-open-dark`（面板底色 `bg-elevated` + 圆角 `radius-lg`）；`login-light` 未变（该页仅用 `Button` / `Card` / `Input` / `Message` / `Password`，0.6.0 对其只有 `.d.ts` 差异）。
- **逐基线量化（内容核验口径，对应 [测试规范 §6.7](../../standards/testing.md#_6-7-视觉回归-截图识别层-apps-platform) 的「重建 + 逐像素 diff」）**：

| 基线 | 差异像素（门禁口径 / 严格口径） | 严格口径占比 | maxΔ | bbox | 归因 |
| :--- | :--- | ---: | ---: | :--- | :--- |
| alerts-light.png | 35713 / 77355 | 5.04% | 255 | (927,294)-(1392,1016) | 表头排序图标 + 序号保留占位 |
| alerts-dark.png | 36144 / 77425 | 5.05% | 240 | (927,294)-(1392,1016) | 同上 |
| alerts-right-light.png | 用例在整页截图断言处即中止 / 127897 | 14.88% | 255 | (0,7)-(1098,729) | 同上（元素级补拍，随 `=all` 一并重建） |
| alerts-right-dark.png | 同上 / 128095 | 14.91% | 240 | (0,7)-(1098,729) | 同上 |
| repos-light.png | 6201 / 16613 | 1.28% | 216 | (265,255)-(1040,419) | 排序**图标**保留占位（单列排序页，无 `sort-index`） |
| repos-dark.png | 6755 / 16729 | 1.29% | 226 | (265,255)-(1040,419) | 同上 |
| pr-checks-light.png | 11767 / 28707 | 2.22% | 224 | (255,357)-(1217,638) | 表头排序图标 + 序号保留占位 |
| dialog-import-repos-light.png | 未超阈（用例判通过）/ 275248 | 84.23% | **7** | (0,0)-(759,429) | 弹窗内容底色 `bg → bg-elevated`（亮色 `#ffffff` → `#f8fafc`：每通道仅差 3-7 → **低色差大面积的典型阈值盲区**） |
| dialog-select-open-light.png | 2752 / 238298 | 18.39% | 122 | (265,107)-(1040,792) | 面板底色 `bg-elevated` + 圆角 `radius-lg`（门户面板 + 遮罩叠色） |
| dialog-select-open-dark.png | 3075 / 239352 | 18.47% | 124 | (265,107)-(1040,792) | 同上 |

  - **口径说明**：**门禁口径** = Playwright 报出的差异像素数（pixelmatch，`threshold` 见 [测试规范 §6.7](../../standards/testing.md#_6-7-视觉回归-截图识别层-apps-platform)）；**严格口径** = 本次一次性脚本按「任一通道绝对差 > 0」统计（含抗锯齿等亚阈值差异，故恒 ≥ 门禁口径），`maxΔ` / `bbox` 同取该口径。两列并列给出，既保留门禁判定值又给出完整差异面。
  - **结论**：10 张基线与 0.6.0 语义变更面**一一对应**，无越界变更；`dialog-import-repos-light` 属「低色差 + 大面积」盲区实证（`maxΔ=7` 而覆盖 84% 面积，门禁仍判通过）——与 §15.14 第 4 条登记的盲区轴同源。
- **门禁判定与处置**：9 张需 `=all` 重建追平（7 张经门禁判失败并取得差异值；`alerts-right-*` 2 张因用例在整页截图断言处即中止而未进入该断言，其严格口径 127,897 / 128,095 px、`maxΔ` 255 / 240 远超预算）；仅 `dialog-import-repos-light` 落在**颜色阈值内**（`maxΔ=7`）故门禁原判通过（但字节已变，`=all` 一并追平）→ **本批一律使用 `=all`**，不依赖「不匹配才重写」的默认行为（该默认行为在盲区内会产出「零差异」假证据，见 §15.14 第 4 条方法论教训）。

**3）回归验证矩阵（本批收口）**

| 检查 | 命令 | 结果 |
| :--- | :--- | :--- |
| 定向 e2e（适配前复现） | `playwright test tests/e2e/dark-mode.e2e.test.ts` | 修复前 1 failed（3 次重试全败）→ 修复后 2 passed |
| 全量 e2e | `playwright test --workers=1` | **189 passed / 0 failed** |
| 视觉回归 | `playwright test --config=playwright.visual.config.ts`（`=all` 重建 + 复跑） | 11 passed ×2，零漂移 |

**4）防复发约束（流程结论）**

- **依赖升级批次的合并门禁**：口径以 [development.md §5.1.34 ③](../../standards/development.md) 为准；本批为其实证反例：`a86ac42` 只改两文件 → CI run `38249528660` 的 `Test` job（`E2E` + `Visual Regression`）持续红，直至下一阶段规划期的环境核对才暴露。
- 排序占位（`--reserved`）与浮层底色（`bg-elevated`）属**库侧契约与设计口径**，平台侧只适配**断言与基线**，不加样式覆盖（沿用 [platform.md §7.4](../../standards/platform.md#_7-4-caomei-ui-接线约定) 接线约定与 §7.5 上游归因流程）。
- **视觉覆盖边界（已知边界，至 0.6.0 批次为止）**：视觉最小集（M32.5 边界）不覆盖 `Drawer` / `Tabs` / `Popover` / `Toast` 的落点页（`schedules` / `scans` / `alert-run-sidebar`），故 0.6.0 对这些组件的浮层类变更**不受像素守卫**（仅由 e2e 行为断言兜底）→ 已登记 [backlog 候选](../../plan/backlog.md)（浮层类组件视觉覆盖扩面）。**本条已被 §15.16 第 5 条更新**：M45.5 / M50.4 之后 Drawer / Toast / schedules / scans / settings / notifications 均有基线，仍未覆盖的只剩 `Tabs` 切换态与 `Popover`。

## 15.16 caomei-ui 1.0.0-rc.1 升级实证（2026-10-31）

> **背景**：M52 阶段的**追加临时待办**（用户 2026-10-30 授权，按 [规划规范 §3.1](../../standards/planning.md#_3-1-新需求默认走-评估-→-backlog-原则-hard-requirement) 不占阶段条目编号）——平台组件库升到 `next` 通道的 `1.0.0-rc.1`，消费其主题 token 拆分与组件行为修复，并在视觉 / 行为门禁上留下可审计证据。发布时刻 2026-10-30T07:18:39Z（距执行已超 `minimumReleaseAge: 60` 分钟窗口）；`latest` 仍为 0.7.0。**0.7.0（上游 2026-10-20 发布）于 2026-10-25 升级，当时只改依赖与 lockfile、未留实证**，本节一并补齐版本史。

**1）版本与差异口径**

- `apps/platform/package.json`：`caomei-ui` `0.7.0` → `1.0.0-rc.1`（精确锁定）；`pnpm-lock.yaml` 仅版本条目与一处传递依赖去重（`std-env` 4.2.0 → 4.3.0），未改动任何显式钉定。`pnpm i --frozen-lockfile` 通过，`pnpm why caomei-ui` 单版本。
- 包清单：`peerDependencies` / `dependencies` / `exports`（13 键）/ `peerDependenciesMeta` / `sideEffects` 与 0.7.0 **键值一致**（仅 `peerDependencies` 键序不同）；`engines.node` 由 `>=20` 提到 `>=22`（当时本仓 `^22.23.4 || ^24.22.1` 满足；2026-11-19 起 `^22.23.5 || ^24.22.3 || ^26.13.1` 仍满足）。
- 公开 API：`index.d.ts` 的 `as Caomei*` 导出 **95 → 95**（集合相同）、`dist/components/` 子目录 **57 → 57**；`index.d.ts` 差异仅新增 `import "./components/*/index.js"` 副作用导入（**additive，无删除**）。
- 语义级比对（沿用 §15.14 口径）：`npm pack` 两版 → 剥 `[data-v-*]`、`_scoped_<hash>` 文件名哈希、`_lang` 后缀、空白与声明分隔后逐文件比较 → **CSS 87 个规范文件 / 35 个语义变化**；**JS 仅 `data-table/data-table.js` 与 10 个 locale 文件**（共 11 个 JS 文件）有语义变化，其余（button / select / switch / dialog / tags-input 等）仅 scope 哈希重命名。
- 行为变化（`data-table` + locale）：① 表头全选改用 `getIsAllPageRowsSelected` / `toggleAllPageRowsSelected`（**作用域从「全部行」收窄到「当前页」**）；② `lazy` 且未传 `rowKey` 时告警，且翻页数据变化会重置非受控选择 / 展开；③ 根容器常驻 `tabindex="0"`，有 `caption` 时补 `role="group"` + `aria-label`（键盘可进入横向滚动区，WCAG 2.1.1）；④ `selectAll` 文案 `全选` → `全选当前页`（zh-CN / en-US 同步）。
- token 变化（基础预设 `:root`）：新增文本角色 `--caomei-color-{primary,success,warning,danger,neutral}-text` 与 `--caomei-color-control-border`；`--caomei-field-border-color` 改用 `control-border`；亮色 `text-muted` `#6b7280` → `#686f78`；新增 `sakura` / `forest` / `ink` 预设（**未采纳**）。组件侧把 Tag / Badge / Message / Tabs / Toast / Select 指示器 / Paginator / 表格 loading 的文本色从 `primary` 迁到 `-text`，Switch / Checkbox / 次级按钮 / 分页控件 / 浮层触发器的边框从 `border` 迁到 `control-border`，并新增按钮 hover / active 反馈（`color-mix` 派生，不新增冻结 token）。

**2）平台命中面与处置**

| 类别 | 变更 | 平台命中点 | 处置 |
| :--- | :--- | :--- | :--- |
| **token（错配）** | 亮色档 `--caomei-color-primary-text` 是预设**静态值** `#1d4ed8`（蓝），不随平台把 `primary` 改为 teal-600 联动 | Tag / Badge / Message / Tabs / Toast 的文本色（全站可见） | **已覆盖**：`_caomei-tokens.scss` 亮色档钉 `teal-700 #0f766e`（8% teal soft 底上 4.97:1，达 AA）；暗色档显式钉 `#5eead4`（与平台暗色主色一致，10.19:1），不依赖预设的 `var()` 间接解析 |
| **token（采纳 + 暗色抬档）** | `control-border` 加深控件边界（亮 `#e2e8f0` → `#8a8b8d`、暗 `#334155` → `#67676a`） | 输入框 / 选择器 / 复选框 / 开关 / 次级按钮 / 分页 / 浮层触发器 | **亮色沿用上游** `#8a8b8d`（3.41:1 / 3.26:1）；**暗色本地抬档** `#7b8494`：上游单值在平台更亮的 elevated（`#1e293b`）只有 2.59:1，抬档后 page 4.74:1 / elevated 3.88:1（详见 §15.17 第 2 条）。均较旧值（1.23 / 1.18 / 1.72 / 1.41）显著改善 |
| **token（排除）** | 亮色 `text-muted` 微调；三个新预设 | 平台 `theme` 已覆盖 `text-muted`；未启用预设 | 无影响；不采纳 `sakura` / `forest` / `ink` |
| **行为（DataTable）** | 全选作用域收窄到当前页；`lazy` 缺 `rowKey` 告警 + 状态重置；根容器 `tabindex` | 全站仅 `repos` 使用 `selection-mode="multiple"`（客户端分页 10/25/50）；`scans` 的 `lazy` 表已传 `row-key="id"`；`repo-history-dialog` 未传，但无选择 / 展开列，不触发告警、无行级状态可重置 | **已适配**（§15.17 第 1 条）：表头保持上游「当前页」语义；「全选全部筛选结果」改由表格上方选择栏 `全选全部（N）` / `清空选择` 承载，e2e 锁定「表头=当页、选择栏=全筛选结果、跨页保持」。两处 `lazy` 表均不触发上游告警 |
| **视觉（按钮状态）** | 新增 hover / active 反馈（实底向 `neutral-solid` 混合、次级 / ghost 向文字色混合） | 全部按钮；**截图会把「鼠标停留」一起拍下** | **接受**：截图前 `page.click()` 的指针位置保留在控件上 → 基线中出现 hover 态（`pr-checks-toast-light` 的 neutral 实底 `#52525b → #50515b` 即此因），属真实交互态，不是噪声 |
| **断言级契约** | 0.6.0 的排序占位（`--reserved`）/ 浮层底色等断言契约 | — | **本轮 0 处需要改期望值**：排序角标断言、暗色弹窗背景断言、`caomei-field--*` 断言均原样通过（不变绿凑数，见第 4 条） |

**3）视觉基线复核（`--update-snapshots=all` 重建 + 逐像素 diff）**

- 重建：`pnpm test:visual:update --update-snapshots=all` → 20 passed；随后**不带 update 连跑两遍** 20 passed ×2（幂等）。
- 逐基线量化（口径同 §15.15：**门禁口径** = Playwright pixelmatch 报数；**严格口径** = 任一通道绝对差 > 0；`maxΔ` / `bbox` 取严格口径）：

| 基线 | 门禁口径 / 严格口径 | 严格占比 | maxΔ | bbox | 归因 |
| :--- | :--- | ---: | ---: | :--- | :--- |
| alerts-light.png | 6131 / 19158 | 1.25% | 99 | (137,14)-(1164,1006) | 控件边框（开关 / 分页）+ Tag 文本角色（success / warning / danger / primary / neutral） |
| alerts-dark.png | 2104 / 2622 | 0.17% | 72 | (137,14)-(1164,236) | 仅控件边框（暗色 `-text` 与旧 `primary` 同值，文本零变化；边框含 §15.17 抬档） |
| alerts-right-light.png | ≈3856 / 12621（估算，见下） | 1.47% | 85 | (0,101)-(798,719) | **元素级补拍只含 Tag / 文本角色**（该图内 `control-border` 颜色对 0 命中）：neutral / success / primary / warning 文本色 + 抗锯齿合成色 |
| alerts-right-dark.png | 0 / 0 | 0.00% | 0 | — | 暗色元素级补拍无变化（`-text` 与旧值同源；无控件边框元素）；严格口径 0 ⇒ 门禁口径必为 0，非估算 |
| repos-light.png | 17527 / 188426 | 14.54% | 245 | (120,14)-(1319,523) | **含 §15.17 选择栏的版面变化**（表格整体下移 36 px）+ 复选框 / 分页边框 + neutral / primary 文本色 |
| repos-dark.png | 29071 / 188453 | 14.54% | 233 | (120,14)-(1319,523) | 同上 + 暗色控件边框抬档 |
| pr-checks-light.png | 1870 / 6392 | 0.49% | 99 | (144,14)-(1295,844) | 控件边框 + 结论 Tag 文本角色 |
| pr-checks-toast-light.png | 1494 / 6580 | 0.51% | 99 | (144,14)-(1295,691) | 同 pr-checks + **按钮 hover 反馈**（neutral 实底混合） |
| dialog-import-repos-light.png | 4320 / 4548 | 1.39% | 99 | (16,79)-(743,268) | 弹窗内表单字段 / 复选框边框（`control-border`） |
| dialog-select-open-light.png | 16242 / 107352 | 8.28% | 134 | (120,14)-(1319,753) | **含选择栏版面变化**（该用例在 `/repos` 打开弹窗，背景页下移）+ 弹窗表单边框 |
| dialog-select-open-dark.png | 16647 / 107350 | 8.28% | 128 | (120,14)-(1319,753) | 同上 + 暗色控件边框抬档 |
| scans-run-detail-light.png | 2086 / 10470 | 0.81% | 85 | (131,14)-(1302,823) | 控件边框 + warning / primary 文本角色 |
| notifications-light.png | 5830 / 8438 | 0.64% | 99 | (137,14)-(1302,565) | 控件边框（开关 / 输入）+ warning 文本角色 |
| notifications-dark.png | 5828 / 6492 | 0.49% | 72 | (655,14)-(1302,565) | 仅控件边框（含抬档） |
| settings-light.png | 10467 / 12003 | 0.57% | 99 | (137,14)-(1302,1327) | 表单字段边框（纵向 1473px 整页基线的中段）+ 文本角色 |
| settings-dark.png | 10330 / 11692 | 0.55% | 72 | (137,14)-(1302,1327) | 仅控件边框（含抬档） |
| schedules-form-layer-light.png | 7210 / 13423 | 1.04% | 99 | (456,14)-(1319,717) | 弹窗内全部表单字段 / 选择器边框 |
| schedules-form-layer-dark.png | 6691 / 13394 | 1.03% | 72 | (456,14)-(1164,717) | 同上（暗色档；抬档后边框色差超过 `threshold`，门禁口径由 348 升至 6691） |
| alerts-run-drawer-light.png | 4559 / 14391 | 1.11% | 55 | (137,170)-(1073,741) | 抽屉内控件边框 + neutral 文本角色（含遮罩合成色） |
| login-light.png | 1576 / 1728 | 0.13% | 99 | (527,431)-(912,544) | 登录表单字段边框 |

  - **口径说明**：**严格口径 / 门禁口径的对比基准统一为 0.7.0 基线**（上一次升级前的 `git` 版本），非 rc.1 首版重建。`alerts-right-*` 因用例在整页截图断言处即中止而未进入元素级断言，门禁口径取本批一次性脚本的 pixelmatch 复刻实现（同 `threshold: 0.1` / `includeAA: false`）；该实现与 Playwright 报数逐一核对 **18 张**（其中 13 张完全一致、5 张偏差 1-4 px），故估算值可信。
  - **结论**：20 张基线中 **19 张变化 / 1 张（`alerts-right-dark`）零变化**；差异来源分三层且均已登记——① `control-border` 与 `-text` 角色迁移（全表）；② 按钮 hover 状态（`pr-checks-toast-light`）；③ **§15.17 新增选择栏的版面变化**（仅 `repos-*` 与 `dialog-select-open-*`，表格整体下移 36 px）。20 张图像尺寸与上一版逐张一致（无因位移导致的尺寸变化）。`schedules-form-layer-dark` 在抬档前（上游 `#67676a`）门禁 348、抬档后 6691——说明边框色差跨越了 `threshold`，颜色轴与面积轴的关系符合 [测试规范 §6.7](../../standards/testing.md#_6-7-视觉回归-截图识别层-apps-platform) 的既有结论。

**4）回归验证矩阵（本批收口）**

| 检查 | 命令 | 结果 |
| :--- | :--- | :--- |
| 锁定 / 解析 | `pnpm i --frozen-lockfile` / `pnpm why caomei-ui -r` | 通过；单版本 `1.0.0-rc.1` |
| 构建 | `pnpm -r build` | 全绿（platform 37.6 MB，41.8s） |
| Typecheck | `pnpm typecheck` | 7 包 Done，0 error |
| Lint | `pnpm lint` | 0 error（3 条存量 warning） |
| 全量 e2e | `TMPDIR=/dev/shm pnpm test:e2e` | **211 passed / 0 failed**（含新增 3 例），1-2 flaky 均重试通过（见第 5 条） |
| 视觉回归 | `pnpm test:visual:update --update-snapshots=all` + 两轮 `pnpm test:visual` | 20 passed → 20 passed ×2（门禁口径无失败、无超预算；`.last-run` 与基线落盘同批自洽） |
| 定向 e2e（DataTable 重点面） | `playwright test repos-crud / table-filters / scans / pr-checks --workers=1` | **28 passed**（受控多选 / 客户端分页 / 两处 `lazy` 翻页 / 行展开 / 运行详情） |
| 新增守卫 | `playwright test tests/e2e/theme-tokens.e2e.test.ts` | 4 passed（文本角色 2 + 控件边界对比度 2）；**mutation 实测**：亮色 `primary-text` 改回 `#1d4ed8` → 失败（暗色边框的 mutation 属后续抬档批次，见 §15.17 第 2 条） |
| 全选适配守卫 | `playwright test tests/e2e/repos-select-all.e2e.test.ts` | 1 passed（含刷新一致性与筛选不变量）；**mutation 实测**：`selectAllFiltered` 改为只取首页 → 失败（Expected 12 / Received 10）；删除刷新后重映射 → 失败（Expected 10 / Received 0） |
| 文档值核验 | 一致性 / 对比度脚本 | 新文本角色：亮 `#0f766e` 在 8% teal soft 底 4.97:1、白底 5.47:1；暗 `#5eead4` 在 8% soft 底 10.19:1 / 深底 12.07:1 |

- **断言未凑绿**：本轮 e2e 无一处需改期望值；新增的 `tests/e2e/theme-tokens.e2e.test.ts` 断言的是「文本角色跟随平台主色」这一**契约**（token 值 + `/scans` 激活 Tab 的实际计算色），而非像素快照。

**5）观察与遗留**

- **e2e flaky 与本升级无关，分属两条存量问题**：① **Select 首次点击族**（M50.4 残留，`tests/visual` 侧已用 `openSelectPanel` 兜底、e2e 侧未覆盖）——本轮出现 `scan-config`（扫描偏好 Select 面板项点击超时）与 `schedules`（计划类型选择器），`--repeat-each=2` 可复现；② **列表刷新时序**（M49.2a 登记的「平台 e2e 偶发等待超时」）——前一轮出现 `repos-crud`「删除后列表行未出现」。全部重试通过（首轮 207 / 收口 211，均 0 failed），不随本批修复，避免混入主题。
- **暗色控件边界已抬档**：见 §15.17 第 2 条（`#7b8494`，elevated 3.88:1）；上游单值按自家暗面标定，属消费方面色差异，不构成上游缺陷。
- **rc 通道风险与回滚**：`1.0.0-rc.1` 为预发布版本，精确钉定 + 单版本解析；回滚路径 `pnpm --filter @dependfix/platform add caomei-ui@0.7.0 --save-exact`（回滚后须按本节口径重建基线）。若仓内出现 rc.2，需重新过 `minimumReleaseAge` 窗口（口径见 [安全规范 §5.2](../../standards/security.md#_5-依赖与供应链安全-dependency-supply-chain-security) 与 [开发规范 §5.1.57](../../standards/development.md)），窗口内的精确豁免边界同源。
- **表头全选语义已适配并加守卫**：表头保持上游「当前页」；跨页全选由选择栏承载，`repos-select-all.e2e.test.ts` 锁定（见 §15.17 第 1 条）。
- **基线跨运行非字节稳定**（**2026-10-31 M52.4 订正**：该结论的取证方法有误——不带值的 `--update-snapshots` 在比较通过时不写盘，故「连续重建字节相同」不成立；M52.4 用 `=all` 重新取证，并修复 update 路径的落帧不稳定。现行口径见 [visual/README.md](../../../apps/platform/tests/visual/README.md)「运行间确定性取证」；下述 ≤26 px 噪声在当前构建下未再复现，`dialog-select-open-dark` 仍有 1/10 概率出现 99 px 边缘窄带差异）：连续 `=all` 重建（同版本、同构建产物）在个别基线间存在 **≤26 px / maxΔ 1** 的亚像素抗锯齿噪声（本轮观察到 `scans-run-detail-light` 26 px、`schedules-form-layer-dark` 1 px；其余基线在相邻两次重建间逐字节相同）；差异远低于门禁（≤100 px 且色差阈值内），故不影响判定，但说明「字节稳定」不成立。该两图与 `dialog-select-open-dark` 一并作为 M52.4「视觉确定性与覆盖率」的取证对象。
- **视觉基线的「hover 态」口径**：新按钮状态反馈使「点击后指针停留」成为基线的一部分。本批按真实交互态接受（不移动鼠标规避），后续新增截图用例需注意同一用例内点击顺序会影响 hover 归属。
- **视觉覆盖边界**：本节表格自身已含 `Drawer`（`alerts-run-drawer-light`）与 `Toast`（`pr-checks-toast-light`），M45.5 / M50.4 之后 `schedules` / `scans` / `settings` / `notifications` 亦有基线；**仍未覆盖**的是 `Tabs` 切换态与 `Popover`（无落点页），由 e2e 行为断言兜底。M52.4 会补 pr-checks 归因标签守卫与 `dialog-select-open-dark` 确定性取证。

## 15.17 caomei-ui 1.0 全选语义适配与暗色控件边界微调（2026-10-31 追加）

> **背景**：§15.16 收口后按用户 2026-10-31 裁定处理两个遗留项——① 检查是否有表格依赖「跨页全选」并做适配；② 暗色 `control-border` 是否微调、是否需向上游反馈。

**1）全选语义适配（`repos` 页）**

- **检查结论**：全站仅 `repos` 使用 `selection-mode="multiple"`（`rg` 实测 1 处，无 `single` 用法）；其余表页均无选择列——`pr-checks` / `batch-runs` 含 `expander` 列，`scans` / `repo-history-dialog` 是 `lazy` 表（后者也无 `expander`），故都不受全选语义影响。另 `import-repos-dialog` 的「全选」是**自建 checkbox + 自建分页列表**（选 `selectableFilteredRepos` 全集合），不经 DataTable 语义，同样不受影响。
- **功能缺口**：`repos` 是客户端分页（10 / 25 / 50），表头全选只覆盖当前页；「批量扫描全部筛选结果」需逐页点击（或先把每页调到 50）。受控 `selectedRows` 按 row id 跨页保持，故逐页勾选可用但成本随页数线性增长。
- **适配（不改上游行为）**：表头保持 1.0 语义（当前页）；卡片内表格上方新增选择栏——`已选 {selected} 条，当前筛选 {total} 条`（`role="status"`，计数变化对读屏可感知）+ `全选全部（N）` / `清空选择`（按钮按状态显隐：已选 > 0 才显示「清空选择」，未全选且总数 > 0 才显示「全选全部」；筛选结果为 0 但仍有已选时只保留清空入口，避免出现误导性的「全选全部（0）」）。`selectAllFiltered` 以整集合替换（与 DataTable「回写当前过滤集合」的既有语义一致）；选中判定按 id 比对（`selectedRows` 可能含被筛选隐藏的行）。
- **落地拆分**：选择栏为独立组件 `app/components/repo-selection-bar.vue`（纯展示 + 两个 emit），状态与动作抽到 `app/composables/use-repo-selection.ts`（`isAllFilteredSelected` 按 id 判定、`remapSelectionById` 刷新重映射、`useRepoSelection` 组合式），既避免 `repos.vue` 越过 `max-lines: 800`，也让判定可单测。
- **刷新一致性（审计衍生）**：库内受控选择按**对象引用**解析，而保存 / 删除后的 `fetchData()` 会换新对象 → 原先会出现「已选 N 条但无行勾选」。现于刷新后按 id 重映射已选集合（已删除行自然移出），选择栏计数与勾选态保持一致。
- **守卫**：`tests/e2e/repos-select-all.e2e.test.ts` 自建 12 条仓库并清理——断言「表头全选 = 10 条」「第 2 页未被波及」「翻页保持已选」「全选全部（12）覆盖两页」「编辑保存触发刷新后计数与勾选态一致」「筛选收窄不清空已选」「筛选为 0 时保留清空入口、不渲染全选全部（0）」「清空后选择栏收起」，并加版面守卫（选择栏底边不高于表格顶边）；单测 `tests/unit/use-repo-selection.test.ts` 8 例（按 id 判定 / 缺行 / 空集合 / 含隐藏行 / 全选替换与清空 / 刷新重映射三种）。**mutation 实测**：`selectAllFiltered` 改为只取首页 → e2e 失败（Expected 12 / Received 10）；删除刷新后重映射 → e2e 失败（Expected 10 / Received 0）。
- **视觉**：`repos-*` 与 `dialog-select-open-*` 基线因选择栏整体下移重建（§15.16 表内已标注）。隔离 token 变化、**只看版面位移**（对比 rc.1 首版基线）：repos-light **14.36%**（纯位移）/ repos-dark 14.54%、dialog-select-open light **7.64%**（纯位移）/ dark 8.28%——**暗色档两项 = 位移 + 第 2 条的边框抬档**（rc.1 首版不含该覆盖），故恒高于同页亮色档；**合计口径（基准 = 0.7.0 基线）见 §15.16 表**。

**2）暗色控件边界微调**

- **上游标定**：`--caomei-color-control-border` 暗色为单值 `#67676a`，在库自身 surface 上达标——bg `#0b0b0d` 3.49:1、elevated `#17171a` 3.17:1。
- **平台缺口**：平台暗色 surface 更亮（page `#0f172a`、elevated `#1e293b`）→ 原值在 elevated 只有 **2.59:1**，低于 WCAG 1.4.11 的 3:1（page 面 3.17:1 达标）。
- **处置**：暗色档抬到 `#7b8494`（page **4.74:1** / elevated **3.88:1**），亮色档保持上游 `#8a8b8d`（3.41 / 3.26）。取值落在平台 slate 明暗档内，不是新品牌色。
- **守卫**：`theme-tokens.e2e.test.ts` 新增两例，判据是「token 与**实际 surface** 的 WCAG 对比度 ≥ 3:1」（不锁色值）；**mutation 实测**：删除暗色覆盖 → 2.5948:1 → 失败。
- **上游反馈结论**：**不是上游缺陷**（库自身两档 surface 均 ≥ 3.17:1），属「单值 token + 消费方自定义更亮暗面」的约束；本批不提交 issue，改为在本文登记该约束（换更亮 / 更深的 dark surface 需重算）。若后续要推动 surface-aware 默认值，可另开 enhancement。

**3）验证（追加批次）**

| 检查 | 命令 / 范围 | 结果 |
| :--- | :--- | :--- |
| 构建 / typecheck / lint | `pnpm -r build` / `pnpm typecheck` / `pnpm lint` | 全绿 / 7 包 0 error / 0 error（3 存量 warning） |
| 全量 e2e | `TMPDIR=/dev/shm pnpm test:e2e` | **211 passed / 0 failed**，1-2 flaky 重试通过（`repos-crud` 创建、`scan-config` Select） |
| 定向 | `repos-select-all` / `theme-tokens` / `use-repo-selection` 单测 / `repos-crud` ×3 | 1 passed / 4 passed / 8 passed（181 文件 2381 passed）/ 30 passed（flaky 未复现） |
| 视觉 | `=all` 重建 + 两轮 `test:visual` | 20 passed ×3；相对 rc.1 首版重建 8 张（repos ×2、dialog-select ×2、4 张暗色边框） |
| mutation | 3 项 | 3/3 击杀（全选作用域、刷新重映射、暗色边框对比度） |
| 文档 | `pnpm gates:docs` | 16 项 OK |

**4）剩余边界**

- 选择栏只服务 `repos`；若后续新增多选表，可把「筛选集合全选」提取为 composable。
- `全选全部` 是整集合替换：被筛选隐藏的已选行会被移出（与 DataTable 回写语义一致，已在页面注释记录）。
- 暗色 elevated 若继续调亮需重算 `control-border`；调深则对比度只升不降。

## 15.18 caomei-ui 1.4.0 升级实证（2026-11-22）

> **背景**：用户直接指示手动升级（按 [规划规范 §3.1](../../standards/planning.md#_3-1-新需求默认走-评估-→-backlog-原则-hard-requirement) 的追加通道，不分配阶段编号）。dependabot 版本更新默认带 **3 天冷却**且本仓为周更：`1.3.0` 于 2026-11-14 发布，11-16 定时运行只升到已满冷却的 `1.2.0`；`1.4.0` 于 2026-11-21 发布。本批把 `1.3.0` + `1.4.0` 一并升级，避免再等两轮周更；本批已闭环，证据即本节，不另登记临时待办。

**1）版本与差异口径**

- `apps/platform/package.json`：`caomei-ui` `1.2.0` → `1.4.0`（精确锁定）；`pnpm why caomei-ui -r` 单版本；`pnpm install --frozen-lockfile` 通过。
- 传递依赖：`reka-ui` 2.10.4 → 2.11.0、`@tanstack/vue-table` / `@tanstack/table-core` 9.2.4 → 9.3.1；`reka-ui` 2.11.0 同时把 `@floating-ui/vue` 从 1.1.11 提到 **2.0.1（major）**并移除 `vue-demi` 0.14.10——浮层定位链的实质变更（与 Select 面板 / Popover 行为同源，已由视觉与 e2e 覆盖）。其余 lock 变化仅为 peer 解析连带（如 `@nuxtjs/i18n` 快照中的 rollup 归一），无显式钉定改动；`conventional-changelog-cmyr-config` 已回退到原解析，不随本批升级。
- 包清单：`engines.node`（`>=22`）/ `peerDependencies` / `peerDependenciesMeta` / `sideEffects` / `exports`（13 键）与 1.2.0 **键值一致**。
- 公开 API：`dist/index.d.ts` 190 → 233 行（additive，无删除导出）；`dist/components/` 目录 **58 → 72**，新增 14 个组件目录（ActionSheet / BackTop / Cascader / Cell / Descriptions / Empty / InputOTP / Popconfirm / Rating / Result / Tabbar / TimePicker / Timeline / Transfer）。
- 语义级比对（沿用 §15.14 口径：剥 `data-v-*`、scoped 文件名哈希、长 hash 与空白后逐文件比较）：**CSS 89 → 114 文件**（新增 25 / 语义变化 60）；**JS 145 → 180 文件**（新增 35 / 语义变化 65）。locale 仍 21 个文件，zh-CN 仅新增键（新组件文案），既有键无改动。

**2）平台命中面与处置**

| 类别 | 变更 | 平台命中点 | 处置 |
| :--- | :--- | :--- | :--- |
| **布局（表头）** | 可排序表头文本改由 `CaomeiTooltipText` 承接（`inline-block` 可测量盒） | 所有可排序 DataTable 的表头：高度 **+3px**，表体 / 分页整体下移；`alerts` 整页 1065 → 1068，`alerts-right-*` 737 → 740 | **接受**（上游内建提示接线的布局口径），23 张基线同批重建 |
| **布局（分页器）** | `CaomeiPaginator` 每页条数选择器宽 6rem → **5rem**、控件高度固定 32px | 所有带分页的表格页 | **接受**（库侧尺寸统一），随基线重建 |
| **DataTable 能力** | 新增 `selectAllScope`（默认 `page`）、`autoResetPageIndex` 透传、受控列可见性 / 顺序 / 列宽、固定表头、列宽拖拽手柄 | `repos` 现用选择栏承载「全筛选结果」；其余表未使用新 prop | **不改代码**：默认行为与 1.2.0 一致（`selectAllScope` 缺省仍是当前页），能力留待后续按需采用 |
| **Select 面板** | viewport 上限 `min(15rem, 可用高)` 且内部滚动；空串选项告警并丢弃（默认）；新增 `allowEmptyValue` | 筛选栏 / 表单 / 弹窗内 Select；平台仍用 `__all__` 等哨兵值 | **接受**：哨兵约定不变，`dialog-select-open-*` 随面板形态重建 |
| **展开态隔离（a11y）** | Select / MultiSelect / AutoComplete 展开时给面板外兄弟节点补 `inert` + `aria-hidden`（字段自身保留交互） | `repos` 仓库表单的来源类型多选：原「选中后点标题收合」的点击被拦截 | **测试适配**：e2e 改为点字段内触发器 `.caomei-multi-select__icon` 收合（`repos-crud` 用例已改）；真实用户第一次点面板外仍会关闭面板，但不会触发被点元素 |
| **按钮** | 悬浮位移取消、按压缩放（仅 `expressive` 轴）；文本承接层改 `block + nowrap + ellipsis`（内建提示前提） | 全部按钮；登录页 OAuth 文案出现亚像素 AA 差异（2649 / 2683 px，无几何位移） | **接受**（`data-motion` 缺省下无动画行为变化） |
| **Tooltip** | 新增 `CaomeiTooltipText` / 内建提示；Button `tooltip` 默认 `false`，缺 Provider 时有兜底 | 平台 0 处 `icon-only` 用法，未启用 `tooltip` prop | **无新增浮层**；表头 / 按钮的文本承接是唯一可见影响 |
| **图标 / 动效** | 内建图标改语义注册表；新增 `data-motion` 轴与尺寸档位 token | 平台显式传 `@lucide/vue`；未设置 `data-motion` | **无影响**（缺省行为与 1.2.0 一致） |
| **ColorPicker / TagsInput** | 色板改 radiogroup 语义；TagsInput 外壳点击聚焦输入 | 仅 `repo-form-dialog` 的标签输入（无 `[aria-pressed]` / 色块依赖） | **无代码改动**（无依赖面） |

**3）视觉基线复核（更新 + 两轮无 update 连跑）**

- 首轮比对（旧基线）：**16 例失配 / 7 例通过**（用例口径；23 例中含 2 例纯交互断言、无截图，且 `alerts` 用例含整页 + 右侧表两张图）。`alerts-{light,dark}` 出现尺寸变化（1440×1065 → 1440×1068）。
- `alerts` 用例在整页断言处先失败即中止，故 `alerts-right-{light,dark}` 两张**未进入比对**；它们与其余通过用例的图一起随 `=all` 重写。最终改动 **23 张** = 16 张门禁失配 + 5 张阈值内亚像素变化（`dialog-import-repos` 2 px、`notifications-*` 13 px、`settings-*` 31/23 px）+ 2 张未比对但需随表头 +3px 重写。
- 重建：`pnpm test:visual:update --update-snapshots=all` → **23 passed**；随后不带 update 连跑两遍 **23 passed ×2**（无失配、无尺寸漂移）。
- 逐基线量化（**门禁口径** = Playwright 报数；**严格口径** = 任一通道绝对差 > 0，取自更新前后逐像素比较；`maxΔ` / `bbox` 为严格口径）：

| 基线 | 门禁口径 | 严格口径 | 严格占比 | maxΔ | bbox | 归因 |
| :--- | ---: | ---: | ---: | ---: | :--- | :--- |
| alerts-light.png | 30958（尺寸 +3px） | — | — | — | — | 表头 +3px：可排序列文本承接层 |
| alerts-dark.png | 48929（尺寸 +3px） | — | — | — | — | 同上 |
| alerts-right-light / dark.png | 尺寸失配（737→740，元素级） | — | — | — | — | 同一表头增高（该元素含表头） |
| repos-light.png | 9165 | 40956 | 3.16% | 244 | (120,25)-(1358,526) | 表头 +3px + 分页器宽度 + 选择栏联动 |
| repos-dark.png | 17641 | 41117 | 3.17% | 233 | (120,25)-(1407,526) | 同上 |
| scans-main-light.png | 19722 | 96426 | 7.44% | 244 | (120,25)-(1358,846) | 表头 +3px + 分页器宽度 + 行位移 |
| scans-run-detail-light.png | 9509 | 49306 | 3.80% | 221 | (120,25)-(1358,846) | 同上（弹窗内结果表） |
| alerts-run-drawer-light.png | 20688 | 85742 | 6.62% | 250 | (120,102)-(1423,778) | 抽屉内表格位移 + 分页器宽度 |
| batch-runs-resume-light.png | 1617 | 2161 | 0.17% | 244 | (205,25)-(1358,372) | 表头 + 分页器 |
| pr-checks-light.png | 1622 | 2218 | 0.17% | 244 | (180,25)-(1358,844) | 表头 + 分页器 |
| pr-checks-toast-light.png | 1622 | 2200 | 0.17% | 244 | (618,103)-(1295,691) | 按钮文本承接层 + 表头位移 |
| dialog-select-open-light.png | 5548 | 23013 | 1.78% | 134 | (120,25)-(1358,526) | Select 面板形态 + 背景表头位移 |
| dialog-select-open-dark.png | 5494 | 23101 | 1.78% | 128 | (120,25)-(1407,526) | 同上 |
| schedules-form-layer-light.png | 787 | 5306 | 0.41% | 108 | (120,25)-(1358,804) | 表单 Select / 背景表头 |
| schedules-form-layer-dark.png | 842 | 5445 | 0.42% | 116 | (120,25)-(1407,804) | 同上 |
| login-light.png | 1473 | 2649 | 0.20% | 250 | (650,514)-(789,650) | OAuth 按钮文本（`block + nowrap + overflow` 的 AA 差异） |
| login-dark.png | 1543 | 2683 | 0.21% | 237 | (650,516)-(790,650) | 同上 |
| dialog-import-repos-light.png | 通过（≤100） | 2 | 0.00% | 8 | (689,403)-(690,403) | 亚像素 AA |
| notifications-light / dark.png | 通过 | 13 / 13 | 0.00% | 16 / 25 | — | 亚像素 AA |
| settings-light / dark.png | 通过 | 31 / 23 | 0.00% | 22 / 32 | — | 亚像素 AA |

  - 归因收敛为三层：① **表头 +3px**（`CaomeiTooltipText` 的 `inline-block` 盒）导致表体 / 分页整体下移，`alerts` 整页高度 +3；② **分页器每页条数选择器 6rem → 5rem**；③ **Select 面板上限 + Button 文本承接层**（登录 / Toast 的 AA 差异）。无平台代码样式回退需求。

**4）回归验证矩阵**

| 检查 | 命令 | 结果 |
| :--- | :--- | :--- |
| 锁定 / 解析 | `pnpm install --frozen-lockfile` / `pnpm why caomei-ui -r` | 通过；单版本 `1.4.0` |
| 构建 | `pnpm --filter @dependfix/core build` + engine + cli + platform | 全绿（platform `.output` 38.6 MB） |
| Typecheck | `pnpm typecheck` | 全部包 Done，0 error（无需任何类型适配） |
| Lint | `pnpm run lint:check` | 0 error（6 warning，预算 11） |
| 单元 / 集成 | `pnpm --filter @dependfix/platform test` | 222 文件 / **2782 passed**（10 skipped） |
| 全量 e2e | `CI=1 TMPDIR=/dev/shm pnpm --filter @dependfix/platform test:e2e` | **231 passed / 1 flaky（重试通过）/ 2 skipped** |
| 视觉 | `=all` 重建 + 两轮 `test:visual` | 23 passed ×3 |

- **e2e 1 flaky**：`schedules.e2e.test.ts`「计划类型选择器」首轮 5s 内未等到 `.caomei-select__content`，重试 961ms 通过——属 [§15.16 已记录的「Select 首次点击族」](#_15-16-caomei-ui-1-0-0-rc-1-升级实证-2026-10-31)（`scan-config` / `schedules` 均为同族），不随本批修复。
- **首轮本地失败说明（非升级回归）**：首轮未用 `CI=1` 且 `data/e2e.sqlite` 累积 489 个仓库 → ① `repos-crud` 多选收合被 `inert` 拦截（已改点触发器）；② `schedules-crud` 的 `selectorKind=all` 触发同步扫描全部 489 仓库超 120s；③ `scan-config` 刷新后目标仓库被挤出首页。清理本地 e2e 库后，CI 口径（单 worker、干净库）全绿。

**5）观察与遗留**

- **表头 +3px 属上游一次性布局口径**：后续若上游把 `CaomeiTooltipText` 恢复为行内盒或改回纯文本，基线会再次 −3px；重建前先确认上游变更而非平台回退。
- **展开态 `inert` 的第一下点击被吞**：面板外点击由文档级 `pointerdown` 释放隔离，事件目标已落到 `body`，被点元素不会收到这次点击（第二次点击才生效）。平台侧只调整了 e2e 收合手势，不为上游 a11y 设计做兜底封装。
- **本地 e2e 库不自动重置**：累积仓库会让 `selectorKind: all` 的 trigger 用例超时；本地复跑全量前删除 `apps/platform/data/e2e.sqlite*`（或改用 CI 口径）。
- **dependabot 冷却**：默认 3 天 cooldown + 周更使升级最多滞后约 10 天（1.3.0 / 1.4.0 本轮手动越过）。是否在 `.github/dependabot.yml` 显式配置 `cooldown` 仍待用户决策；仓库已有 pnpm `minimumReleaseAge: 60` 兜底。
- **基线重建命令口径**：本批用 `=all` 一次性重写 23 张（含阈值内变化），便于确认「全部基线落在 1.4.0 预期形态」；后续常规升级优先用默认 `test:visual:update`（只重写失配），保留「哪些基线真的变了」这一信号。
- **backlog 观察项闭环**：「caomei-ui 0.x → 1.0 升级回归」的剩余观察随 `1.0.0`（11-08）/ `1.2.0`（11-16）/ `1.4.0`（11-22）连续升级累积完成，本批收口并从 [backlog.md](../../plan/backlog.md) 清出。

## 15.19 caomei-ui 1.6.0 升级实证（2026-12-06）

> **背景**：用户 2026-12-05 决策把 `1.4.0` → `1.6.0` 登记为 M75 追加临时待办（不设观察期、优先执行，按 [规划规范 §3.1](../../standards/planning.md#_3-1-新需求默认走-评估-→-backlog-原则-hard-requirement) 追加通道）。`1.6.0` 于 2026-12-05T10:27Z 发布，本仓 `minimumReleaseAge: 60`（分钟）已自然满足。本批不拆 `1.5.0` 单独验证：两版之间无破坏性契约，差异按 1.5.0 / 1.6.0 release notes 的「消费方可见变化」逐项核对。

**1）版本与差异口径**

- `apps/platform/package.json`：`caomei-ui` `1.4.0` → `1.6.0`（精确锁定）；`pnpm why caomei-ui -r` 单版本；`pnpm install` 通过。
- 传递依赖：`reka-ui` 2.11.0 → **2.12.0**（浮层内容改为异步组件）；新增直接依赖 `@formkit/drag-and-drop` 0.9.0、`embla-carousel-vue` 8.6.0、`qrcode` ^1.5.4；`peerDependencies.vue` ^3.5.0 → ^3.5.22。
- 包清单：`exports` 新增 7 个 locale 子路径（it-it / nl-nl / pl-pl / tr-tr / vi-vn / th-th / id-id）；其余键值不变。
- 公开 API：`dist/index.d.ts` 233 → 330 行（additive，无删除导出）；`dist/components/` **72 → 103** 个组件目录；语义级比对：**CSS 114 → 171** 文件、**JS 180 → 257** 文件。
- **`dist/styles/index.css` 与 1.4.0 逐字节相同**（md5 `3c97948b…`）：全局 token 语义零变化，视觉差异全部来自组件级 CSS / 引擎行为。

**2）平台命中面与处置**

| 类别 | 变更（来源） | 平台命中点 | 处置 |
| :--- | :--- | :--- | :--- |
| **DataTable 行高** | 1.5.0 把表头 / 单元格文本盒统一 `vertical-align: top`，行高回到 1.3.0（1.4.0 曾 +3px） | 所有含 DataTable 的页面：表头 / 行高 **−3px**，`alerts` 整页 1068 → 1065、`alerts-right` 740 → 737、390 组 991/967 → 988/964 | **接受**（上游修复），随基线重建 |
| **DatePicker 宽度** | 1.5.0 默认宽度从选择器家族拆为独立 token：日期 12rem / 含时间 15rem / 区间 18rem | `run-filter-bar.vue` 两个 `show-time` 日期输入；1.4.0 依赖 `--caomei-select-max-width: none` 才保持全宽 | **适配**：`_caomei-tokens.scss` 增 `--caomei-date-picker-max-width: none`（与 1.4.0 等价）；新增 e2e 断言 `max-width`/宽度 token 均为 `none` |
| **DatePicker 时间输入外观** | 1.5.0 重做 `date-picker/time-input`：单外壳承载段位、字号 md、居中对齐 | 扫描页日期面板；`scans-main` / `scans-run-detail` 基线 | **接受**（上游表单一致性），随基线重建 |
| **Button 行高** | 1.6.0 文本层 `line-height: 1.25`（根仍 1，供图标 / 角标对齐） | 全部文本按钮：登录页 3 个按钮、页头「退出登录」、表单按钮、Toast | **接受**（修 1px 裁字；按钮高度不变），基线差异为文本亚像素 / 基线位移 |
| **命中区内建化** | 1.6.0 起 DataTable 分组 / 展开按钮与 Password 显隐按钮自带 `.caomei-hit-target`（24px 伪元素） | `main.scss` 原有 3 组同源 `::after` 补位规则 | **清理**：移除 3 组 caomei 选择器，只保留平台自有 `.pr-checks__pr-link` |
| **Password 间距** | 1.6.0 补齐显隐按钮命中区并采用方案 A（内边距 / 间距） | 登录页密码框 | **接受**，随基线重建 |
| **非模态浮层首击** | 1.5.0 非模态浮层（MultiSelect / AutoComplete）点击背景一次即激活背景控件 | backlog「1.4.0 浮层 inert 隔离吞掉面板外首击」观察项 | **收口**：按结论关闭 backlog 条目；现有 e2e 收合手势保留（命中字段内触发器，不受影响） |
| **reka-ui 2.12 异步浮层** | 浮层内容改异步组件，上游以 body `MutationObserver` 补隔离 | Select / Dialog / Drawer / Toast 全部浮层 | **回归覆盖**：全量 e2e 271 passed；视觉两轮 no-update 稳定 |

**3）视觉基线复核（更新 + 两轮无 update 连跑）**

- **口径说明**：`26 / 6` 是**用例口径**（共 32 个视觉用例），`29 / 2` 是**产物口径**（共 31 张 PNG，`alerts` 用例每主题产出整页 + 右侧表两张）；两者不矛盾。门禁阈值为 `threshold: 0.1` + `maxDiffPixels: 100`（见 `playwright.visual.config.ts`）。
- 首轮比对（旧基线）：**26 例门禁失配 / 6 例通过**。门禁未报的 3 张为 `alerts-right-{light,dark}`（`alerts` 整页用例先失败而中止，未进入比对）与 `pr-checks-toast-light`（严格差异 2px，低于 `maxDiffPixels: 100`）。
- 重建：`pnpm test:visual:update --update-snapshots=all` → **32 passed**；随后不带 update 连跑两轮 → **32 passed ×2**（无失配、无尺寸漂移）。
- 逐基线量化（**严格口径** = 任一通道绝对差 > 0，取自 `git HEAD` 基线与新基线逐像素比较；尺寸失配单独标注）：

| 基线 | 严格差异 | 严格占比 | bbox / 尺寸 | 归因 |
| :--- | ---: | ---: | :--- | :--- |
| dialog-select-open-dark / light | 24264 / 24271 px | 1.87% | (120,21)-(1407,527) | 背景表头 −3px + 面板随触发器上移 |
| mobile-alerts-dark / light | 尺寸 991 → 988 | — | 390×988 | DataTable 行高 −3px |
| mobile-repos-dark / light | 尺寸 967 → 964 | — | 390×964 | 同上 |
| mobile-settings-dark / light | 1789 / 1819 px | 0.13% | (176,819)-(336,3601) | 按钮文本行高（3 处按钮） |
| alerts-dark / light | 尺寸 1068 → 1065 | — | 1440×1065 | DataTable 行高 −3px |
| alerts-right-dark / light | 尺寸 740 → 737 | — | 1166×737 | 同上（元素级） |
| alerts-run-drawer-light | 85280 px | 6.58% | (120,102)-(1424,779) | 抽屉内表格行高 + 分页 / 按钮文本 |
| batch-runs-resume-light | 737 px | 0.06% | (1018,21)-(1407,298) | 页头按钮文本 + 表头位移 |
| dialog-import-repos-light | 712 px | 0.22% | (595,388)-(731,403) | 弹窗按钮文本行高 |
| login-dark / light | 3179 / 3145 px | 0.25% / 0.24% | (650,508)-(790,651) | 3 个按钮文本行高 1.25 |
| notifications-dark / light | 685 / 671 px | 0.05% | (1270,21)-(1407,753) | 页头「退出登录」与底部按钮两处文本行高 |
| pr-checks-light | 450 px | 0.03% | (1243,21)-(1407,104) | 退出登录按钮文本 |
| pr-checks-toast-light | 2 px | 0.00% | (1243,103)-(1245,104) | 亚像素 AA |
| repos-dark / light | 42046 / 41855 px | 3.24% / 3.23% | (120,21)-(1407,527) | DataTable 行高 −3px（展开 / 分组按钮命中区由库内建，无像素差异） |
| scans-main-light | 96953 px | 7.48% | (120,21)-(1407,847) | 表格行高 + 日期输入外观 |
| scans-run-detail-light | 45131 px | 3.48% | (120,21)-(1407,847) | 弹窗内结果表行高 |
| schedules-form-layer-dark / light | 6805 / 6788 px | 0.53% / 0.52% | (120,21)-(1407,805) | 表单控件 / 背景表头 + 按钮文本 |
| settings-dark / light | 2068 / 2058 px | 0.08% | (706,21)-(1407,1685) | 按钮文本行高 |
| mobile-header-dark / light | 0 | 0.00% | — | 不变 |

  - 归因收敛为三层：① **DataTable 行高 −3px**（表头 / 单元格 `vertical-align: top`），表格页整体上移；② **Button 文本层行高 1.25**，所有文本按钮出现 1–2px 文本基线位移；③ **DatePicker 宽度 token / 时间输入外观**（`scans*` 与 `schedules*`）。无平台样式回退需求；`main.scss` 的命中区重复规则已随本批清理。

**4）回归验证矩阵**

| 检查 | 命令 | 结果 |
| :--- | :--- | :--- |
| 锁定 / 解析 | `pnpm install` / `pnpm why caomei-ui -r` | 通过；单版本 `1.6.0` |
| 构建 | `pnpm --filter @dependfix/platform build` | 通过（`.output` 41.47 MB） |
| Typecheck | `pnpm typecheck` | 7 个项目 Done，0 error |
| Lint | `pnpm run lint:check` | 0 error（root 10 warning / budget 11；platform 8 warning） |
| 单元 / 集成 | `pnpm --filter @dependfix/platform test` | **257 文件 / 3134 passed / 10 skipped** |
| 全量 e2e | `CI=1 TMPDIR=/dev/shm pnpm --filter @dependfix/platform test:e2e` | **271 passed / 2 skipped**（新增日期宽度用例通过；首次运行 1 flaky：`page.goto` 服务启动竞态，重试通过） |
| 视觉 | `=all` 重建 + 两轮 `test:visual` | 32 passed ×3 |
| 文档门禁 | `pnpm run gates:docs` | 22 项通过 |

**5）观察与遗留**

- **DatePicker 宽度断言取 token 而非纯宽度**：当前筛选条单列宽 180px < 240px 上限，只断言「宽度等于容器」无法区分 token 是否生效；e2e 因此同时断言 `max-width` 与 `--caomei-date-picker-max-width` 计算值均为 `none`。
- **Button 行高差异属上游修复**：文本层 1.25 只影响文本基线，按钮外框高度不变；后续若上游再调行高，先核对 release notes 再重建基线。
- **`qrcode` / `embla-carousel-vue` / `@formkit/drag-and-drop` 仅安装面**：平台未使用，构建产物不含对应代码（上游摇树门禁），不新增运行时出网。
- **reka-ui 2.12 异步浮层**：全量 e2e 覆盖 Select / Dialog / Drawer 的展开与定位；两轮视觉稳定，无平台侧适配需求。
- **backlog 收口**：§「caomei-ui 1.4.0 浮层 inert 隔离吞掉面板外首击」按 1.5.0 首击穿透结论关闭。`repos-crud` 仍保留「点字段内触发器收合」的 e2e 手势，不回退到面板外点击：该手势不依赖上游首击时序，避免把上游浮层时序纳入平台用例。

## 15.20 caomei-ui 1.7.0 升级实证（2026-12-12）

> **背景**：用户 2026-12-12 指令「升级 caomei-ui 到 1.7.0，然后进行视觉回归」，重点核查弹窗层级、图片预览、输入框/表单与按钮。`1.7.0` 于 2026-12-12T05:45Z 发布（[release](https://github.com/CaoMeiYouRen/caomei-ui/releases/tag/v1.7.0) / [升级指南](https://github.com/CaoMeiYouRen/caomei-ui/blob/master/docs/release-notes/1.7.0-upgrade.md)），`minimumReleaseAge` 已满足；本批按 release notes 与升级指南逐项核对消费方命中面。

**1）版本与差异口径**

- `apps/platform/package.json`：`caomei-ui` `1.6.0` → `1.7.0`（精确锁定）；`pnpm-lock.yaml` 14 行变化 = caomei-ui 解析 + `magicast` 的 `@babel/parser` / `@babel/types` 由 7.29.15 漂移到 7.29.17（补丁级、无新增包，安装器副作用）。
- `dependencies` / `peerDependencies` 与 1.6.0 完全一致（`reka-ui` 2.12.0、`@lucide/vue` ^1.48.0、`vue` ^3.5.22 等），**无新增安装项**。
- 消费方命中与处置：

| 变更（来源） | 平台命中点 | 处置 |
| :--- | :--- | :--- |
| `DataTable` 新增 `manualSorting` | 扫描页运行列表（服务端 `sortBy` / `sortOrder`） | **适配**：显式 `manual-sorting`；`api.md` 移除「当前页二次排序」已知边界；`sortable` e2e 三态排序通过 |
| `Select` / `MultiSelect` / `AutoComplete` / `Combobox` 选中项 tint 底 + primary 前景 | 仓库表单、定时计划表单、扫描配置等选择器 | **接受高亮形态**；亮色档 teal-700 on `#d2eae9` 仅 4.35:1，项目对四个家族统一覆盖 `--caomei-*-item-selected-color: #115e59`（6.03:1）；暗色档保持库内亮青（6.62:1）；`contrast-tokens` e2e 新增 token/选中项颜色守卫 |
| `Paginator` 恢复「x 到 y 共 n 条」区间文案 | 所有带分页的 DataTable | **接受**（恢复上游默认；390 移动端仍在视口内），13 张基线同步重建 |
| `Toast` 文本排版变化（`line-height: 1.5` + `font-size: inherit`），底色两版均 `#f8fafc` | `pr-checks-toast-light` | **接受**（长文案换行/盒子增高；正文对比 9.9:1） |
| 表格内 PR / 分支链接色差异来自旧基线 stale（平台全局 `a` 色早于旧基线），非 1.7 变更 | 运行详情 / 运行列表的 PR / 分支链接 | **旧基线 stale**；本批实际差异为 Paginator 文案 + 1px 文本/边框偏移 |
| `Dialog` / `Drawer` 实例级 `zIndex` | 平台未传实例 `zIndex`（沿用固定档位） | **无需适配**；弹窗内 Select 几何/层叠与嵌套确认框 e2e 全过 |
| `Select` `class` / `style` 落点由触发器移到字段外层 | `pr-checks` 3 个过滤器传了 `class="pr-checks__filter-dropdown"` | **已核对**：字段外层与内部 field 均 `width: 100%`，视觉基线无差异；后续若用该类定制触发器边框需改 `:deep(.caomei-select)` |
| `Form` 标签点击聚焦 / `FormItem` 暴露 `required` | 平台未使用 `CaomeiForm` / `FormItem` | **未命中**；原生 `label for` 与控件 id 已关联，提交语义不变 |
| `Avatar` `xlarge` / 图片 attrs | 平台仅用 `md` + fallback 首字母 | **未命中**（无 `src` 头像，走 fallback） |
| `Toolbar` 769-1023px 换行 / 底部 `Drawer` 软键盘 | 平台未使用 `CaomeiToolbar`；Drawer 仅侧边形态 | **未命中**；真机软键盘未验证（见遗留） |
| 焦点环 token 统一 | 平台仅 `alerts` 行链接有 `:focus-visible` outline | **无冲突**；对比度 e2e 通过，逐组件焦点态未截图 |
| `Image` 预览工具条 / 滚轮 / 键盘 | 平台当前无 `CaomeiImage` 生产用法 | **临时 harness 验证**后移除（见 §4） |

**2）视觉基线复核（更新 + 两轮无 update 连跑）**

- 首轮旧基线：**38 例中 14 例失败**（13 例确定性基线差异 + 1 例 `schedules-form-layer-light` 选中态渲染时序抖动，复跑未复现）。确定性差异全部归因为 1.7 的可见变更：Paginator 区间文案（约 470 px/表）、Select 选中高亮（5939 px/张）、Toast 文本排版（9891 px）、运行详情区间文案与 1px 文本/边框偏移（429-436 px）。`schedules-form-layer-light` 在 token 覆盖后与既有基线一致，未重建；其余 13 张重建。
- 重建：`pnpm test:visual:update` → 38 passed；不带 update 连跑两轮 → **38 passed ×2**。
- **旧基线 stale 说明**：`scans-run-detail` 的链接色差异不能归因到 1.7——平台全局 `a { color: var(--app-link) }` 早于旧基线，旧基线来自更早的 `.output`；本批差异实际是 Paginator 文案与 1px 文本/边框偏移。`Toast` 底色两版均为 `#f8fafc`，1.7 的实际变化是 `line-height: 1.5` + `font-size: inherit` 导致长文案换行/盒子增高。
- `pnpm-lock.yaml` 除 caomei-ui 解析外，`magicast` 的 `@babel/parser` / `@babel/types` 由 7.29.15 漂移到 7.29.17（补丁级、无新增包），记录为安装器副作用。
- 严格像素差（`git HEAD` 基线 vs 新基线，任一通道差值 ≠ 0）：

| 基线 | 严格差异 | 占比 | bbox | 归因 |
| :--- | ---: | ---: | :--- | :--- |
| dialog-select-open-dark / light | 5939 / 5937 px | 0.46% | (731,270)-(1111,497) | Select 选中项高亮 |
| schedules-form-layer-dark | 13465 px | 1.04% | (461,165)-(1320,297) | Select 选中项高亮 |
| pr-checks-toast-light | 9891 px | 0.76% | (1026,29)-(1424,710) | Toast 文本排版 + 区间文案 |
| scans-run-detail-dark / light | 429 / 436 px | 0.03% | (120,316)-(1320,813) | 区间文案 + 1px 文本/边框（旧基线 stale） |
| mobile-repos-dark / light | 473 / 471 px | 0.13% | (79,901)-(157,913) | 区间文案 |
| repos-dark / light | 473 / 471 px | 0.04% | (1033,485)-(1111,497) | 区间文案 |
| batch-runs-resume-light / pr-checks-light / scans-main-light | 444 / 472 / 467 px | ≈0.03-0.04% | 分页器区域 | 区间文案 |

**3）视觉回归未发现回归的专项**

- **弹窗层级**：`dialog-select-layer` 两条几何/层叠断言通过（面板非弹窗后代、四边在视口内、中心命中面板自身、无裁剪祖先）；`run-retry`（详情弹窗 → 二次确认）+ `dialog-responsive`（390/1280/1440）+ `alerts-sidebar`（抽屉 → 详情弹窗）共 **14 passed**。
- **图片预览**：临时 harness 以 `CaomeiImage preview` 验证（构建后 Playwright 真实点击）：预览遮罩打开、工具条 4 个操作按钮 + 还原百分比、放大后百分比变化、`R` 旋转（`matrix(0,1,-1,0)`）、`0` 还原、`z-index > 0`、关闭后遮罩移除 → **1 passed**；验证后删除临时页面与用例，未进入生产路由。
- **输入框 / 表单**：`repos-crud` / `credentials-crud` / `schedules-crud` / `scan-config` / `sortable` / `dark-mode` / `contrast-tokens` 共 **47 passed**（含表单校验、回显、分页保持、暗色表单、token 对比度）。
- **按钮**：上述 e2e 中登录、页头、表单、Toast、重试确认按钮均被点击；视觉基线覆盖主要按钮形态；1.7 聚焦环 token 未改变默认 `offset`，平台既有 `:focus-visible` 覆盖未冲突。
- **响应式溢出（UI 审计补充）**：临时 e2e 在 320 / 390 / 768 视口逐页检查 `dashboard` / `repos` / `scans` / `settings` 的 `documentElement.scrollWidth === clientWidth`，并检查 320 视口仓库表单弹窗完整落在视口内（`x >= 0 && x + width <= 320`）→ **4 passed**；临时用例验证后删除，结论留在本节。390 永久视觉基线仅覆盖 `mobile-header` / `mobile-alerts` / `mobile-repos` / `mobile-settings`，不是全站 390 基线。
- **未覆盖**：本次审计的视觉与 47/14 e2e 均以 zh-CN 运行；仓库另有 en-US i18n / accessibility e2e，未纳入本次审计。i18n key 已同步，en-US 长文案膨胀未实测。

**4）回归验证矩阵**

| 检查 | 命令 | 结果 |
| :--- | :--- | :--- |
| 解析 / 锁定 | `pnpm --filter @dependfix/platform add caomei-ui@1.7.0 --save-exact` / `pnpm install --frozen-lockfile` | 通过；lockfile 14 行（caomei + magicast 补丁漂移），frozen 自洽 |
| 构建 | `pnpm --filter @dependfix/platform build` | 通过（1m13s，`.output` 41.47 MB） |
| 视觉 | `test:visual:update` + 两轮 `test:visual` | 38 passed ×3 |
| 表单 / 排序 / 主题 e2e | 7 个文件 | 47 passed |
| 弹窗层级 e2e | `run-retry` / `alerts-sidebar` / `dialog-responsive` | 14 passed |
| 图片预览 harness | 临时页面 + Playwright | 1 passed（验证后移除） |
| 单元 / 集成 | `pnpm --filter @dependfix/platform test` | 260 files / 3221 passed / 10 skipped |
| Typecheck | `pnpm typecheck` | 7 个项目 Done，0 error |
| Lint | `pnpm run lint:check` | 当前工作树 0 error / 9 warning（root 预算 10；platform 8/11）；M79 lint 收敛已单独提交 `51193701` |
| CSS Lint | `pnpm run lint:css:check` | exit 0（无输出） |

**5）观察与遗留**

- 图像预览当前无生产用法，harness 只覆盖桌面 Chromium 的点击 / 键盘路径；**移动端双指捏合、真机 `dvh`、触摸惯性未验证**（与 1.7 发布说明的已知限制一致）。
- `Paginator` 区间文案会改变所有表格页脚的信息密度；若产品后续希望隐藏，可用 locale `pagination.range` 或 `#report` 插槽，不在本批处理。
- `Toolbar` 769-1023px 换行与底部 `Drawer` 软键盘跟随未做真机验证。
- 聚焦环统一 token 只在对比度 e2e 中覆盖颜色，未逐组件截图焦点态。
- `manualSorting` 的「客户端不再二次排序 / 排序后回第 1 页」尚无直接 e2e；现有 `sortable` 用例只断言请求参数与 `aria-sort`，后续若补强需构造多页数据并拦截响应顺序。

## 15.21 caomei-ui 1.8.0 升级实证（2026-12-19）

> **背景**：用户 2026-12-19 指令「升级 `caomei-ui` 至 1.8.0，完成安装、质量门与 UI/视觉/E2E 回归；发现行为变化时按预期适配，视觉基线仅在逐张核对后重建」。`1.8.0` 于 2026-12-19T05:19Z 发布（[release](https://github.com/CaoMeiYouRen/caomei-ui/releases/tag/v1.8.0) / [升级指南](https://github.com/CaoMeiYouRen/caomei-ui/blob/master/docs/release-notes/1.8.0-upgrade.md)），本批在 `minimumReleaseAge: 60` 满足后执行安装，按 release notes 与升级指南逐项核对消费方命中面。

**1）版本与差异口径**

- `apps/platform/package.json`：`caomei-ui` `1.7.0` → `1.8.0`（精确锁定）；`pnpm --filter @dependfix/platform add caomei-ui@1.8.0 --save-exact` 通过；`pnpm install --frozen-lockfile` 通过且 lockfile 自洽（`Already up to date`，日志 `apps/platform/artifacts/ui-review/2026-12-19/frozen-lockfile.log`）。
- `pnpm-lock.yaml`：14 insertions / 101 deletions（115 行变化）= caomei-ui 解析切换 + 安装器清理旧 peer 快照（`@nuxt/kit` / `@sentry/nuxt` 的 `rolldown@1.4.0` 变体、`@typescript-eslint/*@8.75.0`、`eslint-scope@9.1.2`、`esrecurse@4.3.0`、`@types/esrecurse@4.3.1`、`tinyexec@1.4.0`）+ `magicast@0.5.5` 的 `@babel/parser` / `@babel/types` `7.29.17` → `7.29.18` 补丁漂移（均在既有 lockfile 版本内，无新增包/运行时依赖）；`dependencies` / `peerDependencies` 与 1.7.0 一致，**无新增运行时依赖**。
- 消费方命中与处置：

| 变更（来源） | 平台命中点 | 处置 |
| :--- | :--- | :--- |
| 浮层默认堆栈：`Dialog` / `Drawer` / `ConfirmDialog` 按打开顺序自动分层（遮罩 `1000 + (layer-1)×100`、内容 = 遮罩 + 1；锚定浮层从所属层派生），显式 `zIndex` 保留为高级覆盖 | 告警侧栏 `CaomeiDrawer` → 运行详情 `CaomeiDialog`（`alert-run-sidebar` / `run-detail-dialog`）；`CaomeiConfirmDialog`；弹窗内 Select / Popover / AutoComplete / MultiSelect / DatePicker / Tooltip | **接受并重建 2 张基线**：`run-detail-{light,dark}` 中后开的 Dialog 遮罩（z 1100）高于先开的 Drawer 内容（z 1001），右侧 560px 侧栏由「未被压暗」变为「被 Dialog 遮罩压暗」；其余 36 张基线不变；`dialog-select-layer` 层叠/裁剪断言、`dialog-responsive`、`alerts-sidebar`、`run-retry` e2e 全过；UI 审计实测层级与 Esc 闭合顺序（先 Dialog 后 Drawer） |
| 样式覆盖钩子：Button / Input / Select 表面状态、Card filled 背景、FormItem 纵向节奏、浮层圆角/阴影、`--caomei-focus-glow` 等；已披露钩子集中声明 | `CaomeiButton`（97）、`CaomeiInput`（39）、`CaomeiSelect`（52）、`CaomeiCard`（41）及平台 `_caomei-tokens.scss` 覆盖 | **无需适配**：默认回退值保持 1.7 视觉；平台既有 `--caomei-button-bg` 等覆盖继续生效；36 张未变更基线 + `contrast-tokens` / `theme-tokens` e2e 通过 |
| 焦点表达：文本录入控件改中性焦点（边框 text 色 + 12% 微光）；字段 focus token 由 primary 改为 text；DatePicker focus 同步中性 | Input / Textarea / Select / Password（由 `CaomeiInput` 包装代理）/ DatePicker（运行过滤条 2 处） | **接受**（设计口径统一）：UI 审计计算样式确认 Input / Select（键盘 `:focus-visible`）/ Textarea / DatePicker 边框均解析为 `--caomei-color-text`、不等于 `--caomei-color-primary`，`box-shadow` 为中性 12% 微光（light/dark 双态）；Password 未单独做浏览器焦点测量，由 Input 代理样式覆盖（风险低） |
| `Toast` 顶层 z-index 取 `max(1100, 1000 + 当前最高层×100)`；Dialog / Drawer / Popover / Toast 关闭按钮补 `.caomei-hit-target` | `CaomeiToastProvider`（1）、Dialog（12）与 Drawer（2）关闭按钮 | **接受**：Toast 视口 `--caomei-toast-z-index` 实测 `1100`；`pr-checks-toast-light` 基线不变；关闭按钮命中区扩大为透明伪元素，不改变视觉像素 |
| `Message` / `Alert` 图标与标题首行垂直居中（`margin-top: 2px → 0.25em`） | `CaomeiMessage`（59 处，条件错误/提示态） | **接受**（修正首行对齐）；当前基线中无可见 Message 实例（条件态未进基线），全量 e2e 通过 |
| `DatePicker` / `Calendar` 日期悬停底色改 `bg-hover` | 运行过滤条 DatePicker | **接受**（仅 hover 态，非基线态） |
| `TimePicker` 滚轮宽度对齐；`TimePicker` / `TimeInput` 段位中性焦点（浅底 + 2px 中性下划线） | 独立 `CaomeiTimePicker` 未使用；`CaomeiDatePicker show-time`（2 处）展开态内部渲染 `CaomeiTimeInput`（`date-picker.js:444`） | **接受**（段位样式变更）；当前空值展开态时间段位为 disabled，未做可交互焦点实测，登记为未覆盖边界；默认基线不受影响 |
| `Collapsible`（默认箭头 / 分隔线 / 标题包裹）、`VirtualList` 分组/粘性头、`Picker` 有界自动行数、`ActionSheet` 多档高度、`InputNumber` 步进按钮收窄、`Cascader` 面板收缩、`Descriptions` 窄容器纵向、`Tree` / `TreeVirtualizer`、`NavigationMenu`、`BreadcrumbItem` / `MenuItem` / `SubMenu` / `TimelineItem` 列表复位、`Rating` 命中区、`Editable`、`FileUpload` | 平台未使用对应组件（模板标签计数 0） | **未命中**；无平台侧改动 |

**2）视觉基线复核（定向更新 + 两轮无 update 连跑）**

- 首轮旧基线：38 例中仅 `run-detail-{light,dark}` 2 例失败（按 Playwright 阈值：light 315,268 px、dark 2,385 px），其余 **36 passed**。
- 逐图核对：两例差异区域仅在右侧 `x=880–1439` 的告警侧栏抽屉区；实际帧中弹窗内容、日志区、弹窗遮罩与左侧页面均与旧基线一致，仅 Drawer 被新增的 Dialog 遮罩统一压暗。与 1.8.0 `overlay-layer.js` 设计一致：Drawer 为 layer 1（overlay 1000 / content 1001），Dialog 为 layer 2（overlay 1100 / content 1101），后者遮罩按设计压暗父层。属预期可见变更，非回归。
- 重建方式：定向 `playwright test --config=playwright.visual.config.ts --update-snapshots -g "alerts 运行详情日志"`（只改写 2 张）→ 2 passed；不带 update 连跑两轮 `pnpm --filter @dependfix/platform test:visual` → **38 passed ×2**。未变更的 36 张基线未被触碰。
- 严格像素差（`HEAD` 旧基线 vs 新基线，单通道 ≥5 的有效差异）：

| 基线 | 有效差异 | 占比（1440×900） | bbox | 归因 |
| :--- | ---: | ---: | :--- | :--- |
| `run-detail-light.png` | 321,321 px | 24.79% | (880,0)-(1439,899) | Dialog layer 2 遮罩压暗 Drawer layer 1 |
| `run-detail-dark.png` | 321,313 px | 24.79% | (880,0)-(1439,899) | 同上 |
| 其余 36 张 | 0 | 0% | — | 未变化（未改动文件） |

- 本表是单通道最大差 ≥5 的独立阈值统计，**不等同于** Playwright pixelmatch 阈值（`threshold: 0.1` + `includeAA: false`，首轮输出 light 315,268 px / dark 2,385 px）。`x≥880` 为遮罩变化区；`x<880` 与弹窗矩形内无 ≥5 命中，残余非零噪点最大 2/255（light `x<880`：差 1 计 143,947 px、差 2 计 411 px；dark：差 1 计 384,563 px、差 2 计 1 px）。light/dark 有效变化像素数几乎一致，符合「整块遮罩叠色」而非布局位移。

**3）UI 审计与功能回归专项**

- 审计深度：`standard`（组件库 / 浮层 / 表单 / 响应式）；覆盖 alerts 浮层栈、repos 表单弹窗、pr-checks Toast 三类页面；覆盖矩阵按影响面抽样（**非完整笛卡尔积**）：浮层堆叠 7 组（1440 light/dark zh、768 light zh、390 light/dark zh、1440/390 light en）、焦点 1440 light/dark zh、响应式 390 zh light/dark + 390/1440 en light、Toast 1440 light zh 基础态；状态覆盖 default / focus-visible / DatePicker hover（仅代码核对）/ 弹窗开合 / Esc 键盘闭合。
- 真实浏览器证据（Chromium，构建产物 + e2e/visual fixtures；临时用例 4 passed，验证后移除；控制台 0 error / 0 pageerror）：
  - **浮层堆叠**：alerts → 抽屉 → 运行详情，共 7 组（1440 light/dark、768 light、390 light/dark、1440/390 en-US light）；实测 `dialogOverlayZ=1100`、`dialogContentZ=1101`、`drawerOverlayZ=1000`、`drawerContentZ=1001`；探针按视口：1440 在 `(1400,450)`、768 在 `(748,450)` 命中 `.caomei-dialog__overlay`，390 视口下弹窗覆盖页面、按 z-index 断言 Dialog 遮罩 1100 > Drawer 内容 1001；Esc 先关 Dialog、Drawer 保留，再关 Drawer；弹窗 / 抽屉 rect 均在视口内；`documentElement.scrollWidth === clientWidth`；截图 `apps/platform/artifacts/ui-review/2026-12-19/alerts-stack-*.png`、数据 `alerts-stack.json`。
  - **中性焦点**：仓库表单弹窗 Input / Select（Tab 键盘命中 `:focus-visible`）/ Textarea，light 与 dark；实测边框色等于 `--caomei-color-text` 解析值（light `rgb(51,65,85)` / dark `rgb(241,245,249)`）、不等于 primary（`rgb(13,148,136)` / `rgb(94,234,212)`），`box-shadow` 为对应 text 色 12% 微光 `0px 0px 0px 2px`；DatePicker（`#run-from`，`/scans`）同样为 text 色边框 + 12% 微光且命中 `:focus-visible`；截图 `repos-focus-*`、`date-picker-focus-*`，数据 `focus-and-responsive.json`、`date-picker-focus.json`。
  - **响应式 + 长文案**：仓库表单弹窗 390（light/dark/zh）与 390/1440（en-US light）完整落在视口内、页面无横向溢出；截图 `repos-dialog-*`。
  - **Toast 顶层**：`/pr-checks` 触发轻提示（无模态的基础态），`.caomei-toast-viewport` 计算 `--caomei-toast-z-index=1100`、`z-index=1100`；源码公式 `max(1100, 1000 + topLayer×100)`，模态打开时的动态提升未实测（登记未覆盖边界）；截图 `toast-light-1440-zh.png`、数据 `toast-z.json`。
  - **既有层叠专项**：`dialog-select-layer.visual.test.ts` 两条几何/裁剪断言 + 两张展开态基线通过（Select 面板挂载到 body、面板中心命中自身、四边在视口内、无裁剪祖先、有效 z 高于弹窗内容）。
- **E2E**：全量 `pnpm --filter @dependfix/platform test:e2e` 第二轮 **295 passed / 2 skipped / 0 flaky**；首轮 294 passed + 1 flaky（`loading-skeleton` CLS 0.1217 > 0.1，重试通过）；该用例独立连跑 **3/3 passed**（日志 `apps/platform/artifacts/ui-review/2026-12-19/loading-skeleton-isolated-3x.log`），且 `CaomeiSkeleton` 1.7→1.8 零文件差异，判断为并行负载下 CLS 采样抖动，非 1.8.0 回归（见遗留）。
- **单元 / 集成**：`pnpm --filter @dependfix/platform test` → **264 files passed / 3 skipped**；**3274 tests passed / 10 skipped**。

**4）回归验证矩阵**

| 检查 | 命令 | 结果 |
| :--- | :--- | :--- |
| 解析 / 锁定 | `pnpm --filter @dependfix/platform add caomei-ui@1.8.0 --save-exact` / `pnpm install --frozen-lockfile` | 通过（`Already up to date`）；等待 `minimumReleaseAge: 60` 到点后执行；lockfile 14 增 / 101 删 |
| 构建 | `pnpm --filter @dependfix/platform build` | 通过（2m03s；`.output` 60 MB） |
| 视觉回归 | 定向 update（2 例）+ 两轮无 update `test:visual` | 2 passed；38 passed ×2 |
| UI 审计（真实浏览器） | 临时 e2e 用例 4 条（浮层堆叠 / 焦点与响应式 / DatePicker 焦点 / Toast 层级） | 4 passed；控制台 0 error；验证后移除临时用例 |
| E2E 全量 | `pnpm --filter @dependfix/platform test:e2e` | 第二轮 295 passed / 2 skipped；首轮 1 flaky 隔离 3/3 通过 |
| 单元 / 集成 | `pnpm --filter @dependfix/platform test` | 264 files / 3274 tests passed（3 files / 10 tests skipped） |
| Typecheck | `pnpm typecheck` | scope 7/8（skills 无脚本），已运行 6 个包全部 Done，0 TS error |
| Lint | `pnpm run lint:check` | 0 error / 7 warning（root / platform 各自 warning 预算内） |
| CSS Lint | `pnpm run lint:css:check` | exit 0（无输出） |
| 文件存在 / 文档门禁 | `pnpm run lint:md:check`、`pnpm run gates:docs` | 通过 |

**5）观察与遗留**

- **`minimumReleaseAge: 60` 行为**：1.8.0 于 05:19Z 发布，安装命令在 ~05:50Z 首跑被拒（`ERR_PNPM_NO_MATURE_MATCHING_VERSION`），等待到 06:21Z 后执行成功；后续升级同窗口依赖需预留发布时间，不应把该错误误判为包不可用。
- **`pnpm-lock.yaml` 清理副作用**：本次除 caomei-ui 解析外，pnpm 顺带移除了此前遗留的 `rolldown@1.4.0` peer 组合及旧 `@typescript-eslint` / `eslint-scope` / `tinyexec` 快照，并更新 `magicast@0.5.5` 快照内 `@babel/parser` / `@babel/types` `7.29.17` → `7.29.18`（补丁级引用漂移，无新增包/运行时依赖）；`pnpm install --frozen-lockfile` 验证自洽。若后续希望 lockfile 仅含 caomei-ui 行，需另行确认上游清理策略，不在本批回滚。
- **全量 e2e 的 `loading-skeleton` CLS 抖动**：仅在满负载并行时出现一次（0.1217），隔离 3/3 通过且 Skeleton 源文件两版无差异；后续若 CI 复现，可改为单 worker 或对 CLS 断言加稳定等待，不作为 1.8.0 阻断。
- **未覆盖边界**：真机移动端 `dvh` / 触摸惯性 / 双指捏合未验证；`Message` 条件错误态、DatePicker / Calendar hover 与禁用态未进入像素基线（仅代码与 e2e 覆盖）；`DatePicker show-time` 展开态 `TimeInput` 在空值时为 disabled、段位中性焦点未做可交互实测；Toast 在模态打开时的 `useTopOverlayZ` 动态提升（`1200+`）未实测；焦点态仅做计算样式与截图取证，未新增永久视觉基线；390 永久基线仍仅 header / alerts / repos / settings 四页，768 无永久基线；en-US 长文案仅覆盖本批审计三类页面。
- **无平台源码适配**：本轮不需要 `fix(platform)` 提交；仅依赖声明 / lockfile、两张视觉基线、文档与审计台账更新。

## 15.22 caomei-ui 1.9.1 升级实证（2026-12-26）

> **背景**：用户 2026-12-26 指示 caomei-ui 1.9.1 发布成功后派发下游升级。1.9.1 已确认发布（tag `v1.9.1` → `e21a866a`、GitHub Release 非 draft/非 prerelease、npm `latest=1.9.1`；`downstream-compat` run `51958375593` 通过）。本批从 `1.8.0` 直接升级至 `1.9.1`（跨越 1.9.0），仅本仓本地提交与验证，不 push / 不发布 / 不触发 release / `workflow_dispatch` / 打 tag。

**1）版本与差异口径**

- `apps/platform/package.json`：`caomei-ui` `1.8.0` → `1.9.1`（精确锁定，沿用仓库策略）。
- `pnpm-lock.yaml`：29 insertions / 43 deletions（72 行）= caomei-ui 解析切换 + `@tanstack/vue-table` `9.3.1 → 9.3.4`（连带 `@tanstack/table-core` `9.3.1 → 9.3.4`、`@tanstack/store` `0.11.2 → 0.11.3`）+ pnpm 锁文件刷新副作用（`minimatch 11.0.12 → 11.0.15`、清除 `brace-expansion@5.1.4`、`fast-deep-equal 3.1.3 → 3.1.5`、`vitest` peer `sass 1.109.0 → 2.1.0` 与 optional 标记清理）；无新增包名 / 运行时依赖；`pnpm install --frozen-lockfile` 通过（15:03:29Z 成熟后移除临时放行并复验 exit 0，6.3s，`Already up to date`）。
- `minimumReleaseAge: 60`：1.9.1 于 `2026-12-26T14:03:29Z` 发布，首次直接安装命中 `ERR_PNPM_NO_MATURE_MATCHING_VERSION`。为按用户「发布后立即派发升级」执行本地验证，临时使用 `minimumReleaseAgeExclude` 精确放行 `caomei-ui@1.9.1`（仅本地、不进入提交）；待 `15:03:29Z` 满 60 分钟后移除并复验 `frozen-lockfile`，不保留任何策略例外。
- Node engines：caomei-ui 1.9.1 为 `^22.13.0 || >=24`；平台 `^22.24.0 || ^24.24.0 || ^26.15.0` 更严格且满足，无需调整。

**2）1.9.0 / 1.9.1 消费方命中与 workaround 处置**

| 上游变更 | 平台命中点 | 处置 |
| :--- | :--- | :--- |
| 1.9.1 Button reduced-motion 加载指示：`prefers-reduced-motion: reduce` 下改为静态虚线环 + 中心点，保留 `aria-busy` | `apps/platform/app/assets/styles/_caomei-tokens.scss` 的 `dependfix-button-spinner-pulse` 覆盖与 keyframes（M33.9 兜底） | **移除平台脉冲 workaround**：上游已提供不依赖旋转的加载反馈，避免双层动画叠加；`button-reduced-motion` e2e 断言 `animationName: none` / 虚线环 / `::after` 中心点 / `aria-busy` |
| 1.9.0 MultiSelect 宽度上限修复：移除 `--caomei-multi-select-max-width` 根 / touch 派生声明 | `_caomei-tokens.scss:36` 的 `--caomei-select-max-width: none` | **无需改动**：仓库仅覆盖 select 单变量（未使用双变量 workaround），1.9 起 MultiSelect 直接回退 select 变量；`:44` 为独立 `--caomei-date-picker-max-width`，继续保留 |
| 1.9.0 Dialog 头部新增 `.caomei-dialog__actions` 包裹层 | 弹窗 e2e 使用 `.caomei-dialog__header .caomei-dialog__close` 后代选择器；无直接子选择器样式 | **无需改动**；相关 `scans` / `i18n` / `repos-crud` e2e 回归通过 |
| 1.9.0 DataTable `tableStyle` prop | `_caomei-tokens.scss` 全局单元格密度、`pr-checks.vue` 单元格 padding `:deep` | **保留**：`tableStyle` 仅绑定内层 `<table>`，不能替代 `th` / `td` 单元格规则 |
| 1.9.0 Select / AutoComplete `required` 附加能力、`registerLocale` 运行期响应、`--caomei-z-global` | 平台无 `CaomeiFormItem` / `registerLocale` 用法，未命中 `Rating`、`LanguageSwitcher` | 未命中，无需改动；默认行为不变 |
| 1.9.1 DataTable `setPageSize` 非受控分页回写去重修复 | 仓库分页表全部走受控 `:page` / `:rows` + `@update:*` | **无需改动**：非受控路径修复与现有受控用法兼容 |
| 1.9.0 / 1.9.1 其余（Rating 半星、文档 / 迁移 recipe、Compat、供应链接口） | 平台未使用 Rating；文档非运行时 | 未命中 |

- **保留的业务性覆盖（不随升级移除）**：`pr-checks.vue:644-645` 单元格密度例外（DataTable 无 cellStyle API）；`alerts.vue:638-654` Tag 内容截断（Tag 无内容宽度 API）；`pages/index.vue:58` `--caomei-progress-spinner-size: 40px` 与 `pages/repos/index.vue:100` `remapSelectionById`（caomei-ui Phase 68 M2-1 N4 / N9 均继续留 Backlog，不新增 API）。

**3）验证矩阵与视觉**

| 检查 | 命令 | 结果 |
| :--- | :--- | :--- |
| 依赖解析 | `pnpm --filter @dependfix/platform add caomei-ui@1.9.1 --save-exact` / `pnpm install --frozen-lockfile` | add 通过（lockfile 29 增 / 43 删）；frozen-lockfile 通过（成熟后复验 exit 0） |
| 构建 | `pnpm --filter @dependfix/platform build` | 通过（47.4s；Nitro 41.32 MB） |
| 视觉 | `test:visual`（无 update 连跑两遍） | 38 passed ×2（1.4m / 1.2m）；无基线改动 |
| reduced-motion e2e | `button-reduced-motion.e2e.test.ts` | 1 passed（7.8s） |
| E2E 全量 | `pnpm --filter @dependfix/platform test:e2e` | 303 passed / 2 skipped（2.4m） |
| 单元 / 集成 | `pnpm --filter @dependfix/platform test` | 271 passed files / 3 skipped；3333 passed / 10 skipped |
| Typecheck | `pnpm typecheck` | 7 个项目 Done，exit 0 |
| Lint / CSS Lint | `pnpm run lint:check` / `pnpm run lint:css:check` | root/platform 0 error（10 / 8 warnings）；CSS 0 error |
| 文档门禁 | `pnpm run lint:md:check` / `pnpm run gates:docs` | lint-md 通过；gates:docs 23 项通过（最终复跑） |

- 视觉基线：1.9.0 / 1.9.1 无默认态可见变更；全量视觉 38 passed ×2 且无基线文件改动（reduced-motion 属媒体条件态，不在默认截图内）。

**4）观察与遗留**

- `minimumReleaseAge: 60` 导致发布后约 1 小时才能安装；本地以精确版本临时放行完成验证，成熟后已移除并复验 frozen-lockfile；属于仓库既有供应链策略。
- 本批仅本地提交，不 push / 不发布 / 不触发 release / `workflow_dispatch` / 打 tag；push 与发布待用户另行确认。
- 未覆盖：真机移动端、`prefers-reduced-motion` 下真实移动触摸反馈、非 Chromium 内核未验证（与 1.9.1 上游已知限制一致）。

## 15.23 caomei-ui 1.9.2 升级实证（2027-01-02）

> **背景**：用户 2027-01-02 指示 caomei-ui 1.9.2 发布成功后派发下游升级。1.9.2 已确认发布（tag `v1.9.2` → `454a0980`、GitHub Release 非 draft/非 prerelease、npm `latest=1.9.2`；`downstream-compat` 6/6 success）。本批从 `1.9.1` 直接升级至 `1.9.2`（精确锁定，最小改动），并按用户既定授权在 git log 审计后普通 push + 监控 CI。

**1）版本与差异口径**

- `apps/platform/package.json`：`caomei-ui` `1.9.1` → `1.9.2`（精确锁定，沿用仓库策略）。
- `pnpm-lock.yaml`：35 insertions / 32 deletions（67 行）= caomei-ui 1.9.2 解析切换 + `reka-ui` 2.12.0→2.13.1（新增 optional `@nuxt/kit` / `@nuxt/schema` peer 与 `@nuxt/schema` transitive peer）、`@tanstack/vue-table` 9.3.4→9.3.8（连带 `@tanstack/table-core` 9.3.4→9.3.8）、清除 `tinyexec@1.5.1`、pnpm 刷新副作用（vitest snapshot 的 `magic-string` 1.5.1→1.5.3、`tinyexec`→1.6.0、peer `sass` 1.109.0→2.1.0 与 `optional` 标记清理）；无新增包名，`@lucide/vue` 已为 1.96.0 不变；`pnpm why caomei-ui -r` 单版本 1.9.2。
- `minimumReleaseAge: 60`：1.9.2 于 `2027-01-02T10:25:07Z` 发布，首次直接安装低于 60 分钟窗口；按 1.9.1 先例临时使用 `minimumReleaseAgeExclude` 精确放行 `caomei-ui@1.9.2`（仅本地、不进入提交），满 60 分钟（`11:25:07Z`）后移除并复验 `pnpm install --frozen-lockfile`，不保留任何策略例外。
- Node engines：caomei-ui 1.9.2 为 `^22.13.0 || >=24`；平台 `^22.24.0 || ^24.24.0 || ^26.15.0` 更严格且满足，无需调整。

**2）1.9.2 消费方命中与处置**

| 上游变更 | 平台命中点 | 处置 |
| :--- | :--- | :--- |
| 1.9.2 FormItem 标签点击跳过 `aria-hidden` / `hidden` / `inert` 隐藏控件，聚焦可见控件 | 平台无 `CaomeiFormItem` 用法（grep 0 命中） | 未命中，无需改动 |
| 1.9.2 SelectButton ≤768 超长选项标签段内折行，不再撑宽根盒子 / 导致横向溢出 | `apps/platform/app/components/import-repos-dialog.vue` 3 处 `CaomeiSelectButton`（fork / visibility / archived 过滤） | 无需改动：平台无宽度 / nowrap 覆盖；由既有 390 浮层不越界与 320/390/768 无横向滚动 e2e 间接覆盖 |
| 1.9.2 Slider 极窄容器轨道最小宽收敛 `min(120px, 100%)` | 平台未使用 Slider（grep 0 命中） | 未命中，无需改动 |
| 1.9.2 依赖与供应链：`reka-ui` 2.13.1、`@tanstack/vue-table` 9.3.8、`@lucide/vue` 1.96.0 | 平台自用 `@lucide/vue` 1.96.0 不变；`reka-ui` / `vue-table` 经 caomei-ui 传递解析 | lockfile 已随升级更新；typecheck / build / 单测 / 视觉 / e2e 全通过 |
| 1.9.2 文档与治理：无公共 props / events / slots / CSS 变量 / 类名变更，无 BREAKING；桌面视觉基线未重采 | 平台样式覆盖（`_caomei-tokens.scss`）无关联变更 | 无需改动；视觉基线无变化 |

**3）验证矩阵与视觉**

| 检查 | 命令 | 结果 |
| :--- | :--- | :--- |
| 依赖解析 | `pnpm --filter @dependfix/platform add caomei-ui@1.9.2 --save-exact` / `pnpm install --frozen-lockfile` | add 通过（lockfile 35 增 / 32 删）；frozen-lockfile 通过（成熟后移除临时放行复验 exit 0） |
| 构建 | `pnpm build` + `pnpm --filter @dependfix/platform build` | 通过（root packages 构建完成；platform 2m 27s，Nitro 41.77 MB） |
| 视觉 | `test:visual`（无 update 连跑两遍） | 38 passed ×2（1.9m / 1.6m）；无基线改动 |
| E2E 全量 | `pnpm --filter @dependfix/platform test:e2e` | 306 passed / 2 skipped（5.5m；首轮被任务中断 SIGTERM 后完整复跑） |
| 单元 / 集成 | `pnpm --filter @dependfix/platform test` | 276 passed files / 3 skipped；3362 passed / 10 skipped |
| Typecheck | `pnpm typecheck` | 7 个项目 Done，exit 0 |
| Lint / CSS Lint | `pnpm run lint:check` / `pnpm run lint:css:check` | root 0 error（10 warnings）；platform 0 error（8 warnings）；stylelint exit 0 |
| 文档门禁 | `pnpm run lint:md:check` / `pnpm run gates:docs` | lint-md 通过；gates:docs 23 项通过（最终复跑） |

- 视觉基线：1.9.2 无默认态可见变更；38 passed ×2 且无基线文件改动。
- 移动端：既有 `dialog-responsive`（390 视口浮层不越界）、`mobile-nav`（320 / 390 / 768 页面无横向滚动）与 `viewport-units`（320 / 390 视口）均通过，为 1.9.2 SelectButton 窄屏修复提供间接覆盖（未对打开导入弹窗时 SelectButton 折行做直接断言）。

**4）观察与遗留**

- `minimumReleaseAge: 60` 导致发布后约 1 小时才能解析；本地以精确版本临时放行完成验证，成熟后移除并复验 frozen-lockfile；属于仓库既有供应链策略。
- 本批按用户既定授权普通 push 并监控 CI；未手动触发 release / tag / `workflow_dispatch`。
- 未覆盖：真机移动端、非 Chromium 内核未验证（与上游 1.9.2 已知限制一致）；既有视觉 / e2e 基线仅覆盖代表性页面与既有断言，未为 FormItem / Slider 增加新用例（平台未使用）。

## 17. 上游组件问题归因与 issue 上报流程

> 适用：平台页面 / 组件行为异常，且怀疑根因在组件库（`caomei-ui`）或其传递依赖，而非本仓代码。本节为完整流程声明，[平台规范 §7.5](../../standards/platform.md#_7-5-上游组件问题归因与-issue-上报流程) 只留指针。

- **第 1 步 · 归因判定（三条全过才按上游问题上报）**：① 移除本仓样式覆盖 / 容器约束 / 受控状态写法后仍复现；② 库自带 demo 同样复现；③ 版本与 prop 未越界（存在性以已安装版本 `node_modules/<pkg>/dist/**` 源码为准）；仅在叠加本仓覆盖后才出现 → 回 [平台规范 §7.4](../../standards/platform.md#_7-4-caomei-ui-接线约定) 排查。
- **第 2–4 步 · 取证与上报**：最小复现片段 + 浏览器侧实测值（`getComputedStyle` / `getBoundingClientRect` / `elementFromPoint`）+ 截图，且**与冻结代码同批生成**（[测试规范 §6.8](../../standards/testing.md#_6-8-取证工件必须与冻结代码同批生成)）；上报路径以目标仓库 `.github/ISSUE_TEMPLATE/` 模板优先（无模板按其通用 bug 结构提交，**不因缺模板而放弃**）；模板要素（环境版本 + 最小复现 + 期望与实际 + 截图）缺一不可，**不写入**本仓私有代码 / 内部数据 / 凭据。
- **第 5 步 · 本仓侧处置**：在 [backlog](../../plan/backlog.md) 登记「已上报上游 + 影响面 + 临时措施」；**不在本仓为上游缺陷做二次封装兜底**（需兜底时由用户明确决策并单独登记）。
