# 当前阶段待办

> 本文件**仅**登记当前阶段活跃待办；已闭环阶段归档于 [todo-archive.md](todo-archive.md)；未排期 / 延期 / 远期 / 长期主线 / 已知边界登记于 [backlog.md](backlog.md)。

---

## 文档位置速查

| 内容类型 | 位置 |
|:--|:--|
| 当前阶段任务 | 无活跃阶段（M74 已于 2026-12-05 归档）；1 条追加临时待办（caomei-ui 1.6.0 升级，不占条目编号）；下一阶段待候选池评估 |
| 已完成阶段归档 | [todo-archive.md](todo-archive.md)（阶段索引 + [archive/](archive/) 分片；M0-M74 已归档） |
| 里程碑与阶段交付 | [roadmap.md](roadmap.md)（M0-M74 已归档；无活跃阶段） |
| 未排期 / 延期 / 远期 / 长期主线 / 已知边界 | [backlog.md](backlog.md) |
| 历史归档索引 | [archive/index.md](archive/index.md) |

---

## 当前阶段

**无活跃阶段**（M74 平台 UI 质量整改已于 2026-12-05 归档）。下一阶段由 [backlog.md](backlog.md) 候选池重新评估后立项（需用户决策）。当前阶段在立项前承接 1 条用户授权的追加临时待办（见下方）。

> M74 归档正文（移动导航 / 浮层响应式 / 亮暗对比度与首帧 / 文档语义与 H1 / 可访问性与列宽 / 390 基线与守卫）见 [archive/todo-archive-phases-m74.md](archive/todo-archive-phases-m74.md)。

### 追加临时待办（不占阶段条目编号）

#### caomei-ui 1.4.0 → 1.6.0 升级（2026-12-05，用户明确授权；追加通道）

> **状态**：⬜ 待执行（本轮仅登记；用户 2026-12-05 决策「不设观察期，尽快执行」）。
> 按 [规划规范 §3.1](../standards/planning.md#_3-1-新需求默认走-评估-→-backlog-原则-hard-requirement) 追加通道处置，
> 不与 [backlog.md](backlog.md) 重复登记，不占阶段条目编号与类型平衡。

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
  ④ 全量 e2e（基线 271 passed / 2 skipped）通过，浮层类用例两轮稳定；
  ⑤ 单测 / `typecheck` / `lint:check` / `lint:css:check` / `build` / `gates:docs` 全绿；
  ⑥ §15.19 记录差异、命中面、基线量化与验证矩阵；⑦ backlog 观察项按结论关闭或修订。
- **依赖与风险**：1.6.0 已于 2026-12-05 10:30 UTC 发布（上游无 open issue）；
  `reka-ui` 2.12 异步浮层属中高风险，必须全量 e2e 覆盖；一次性重建 31 张基线会稀释
  下一轮视觉回归信号，须逐张归因而非「红即重建」；新增 `qrcode`（约 29 包安装面，
  未使用即摇树）、`embla-carousel-vue`、`@formkit/drag-and-drop` 仅影响安装面。
- **交付物**：约 5 commits / 约 40 files（31 张为基线 PNG）——① 依赖升级 ② 日期宽度适配
  ③ 基线重建 ④ 浮层 / e2e 适配（按实测）⑤ §15.19 与 backlog 收口；
  跨 deps / 样式 / 测试 / 文档 4 个面，按 governance 阈值补设计文档并 standard 分模块审计。
