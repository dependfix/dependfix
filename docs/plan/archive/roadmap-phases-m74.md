# M74 平台 UI 质量整改（2026-12-05 立项 / 2026-12-05 归档）

## 当前阶段

M74「平台 UI 质量整改」（2026-12-05 规划，6 原子）：移动端导航与 320 / 390 溢出收口（🎨）+ 浮层 CSS 变量与图表响应式（🎨）+ 亮暗文本对比度与首帧主题（🎨）+ `html lang` / 页级标题 / H1 层级（📚/♿）+ 触控命中区 / `aria-label` / en-US 列宽（♿/🌐）+ 390 视觉基线与静态守卫（🧪）。

用户 2026-12-05 决策：把 2026-12-04 平台 UI 审计的 4 blocker + 8 warning 作为下一阶段任务全部必修，另纳入同日 §3.4 复核发现的同源 F13（9 warning），6 条 suggest 登记 backlog 不在本阶段实现。容量规划 17-24 commits / 70-76 files / 1,330-2,240 行；类型 🎨3 + 📚/♿1 + ♿/🌐1 + 🧪1。

逐原子任务与验收标准见 [todo 归档分片](todo-archive-phases-m74.md)；设计证据与修复方向见 [平台 UI 质量整改设计稿](../../design/governance/platform-ui-quality-remediation.md)。

---

## 归档结论

- M74.1–M74.6 六原子全部闭环：移动端抽屉导航单点、浮层宽度 CSS 变量、亮暗 `--app-*` 文本 token 与首帧脚本、`lang` / 路由标题映射 / 14 页 H1、24px 命中区与 en-US 列宽、390 基线 8 张与 `check-ui-guards` 静态守卫。
- 阶段窗口 `b944d8d9^..07eabd4f`：13 commits / 94 files / +1,909 −225（2026-12-05 实测，含规划与收口修复，不含本归档批次）；逐原子 files 为各 commit 改动文件数，跨 commit 重叠，不作求和口径。
- `regression:phase-close` Review Gate Pass；推送后 Test / CodeQL ×2 / VitePress / Docker / TODO-to-Issue 全绿。
- 全量 e2e 收口时补修两处历史断言：页标题 `h2 → h1` 对齐（`9b847845`）与定时触发用例显式选择仓库（`3ed142c6`）；CI 首轮视觉因本地 Noto CJK 与 CI WenQuanYi 字体差异失败，`07eabd4f` 固定字体后全绿。
- 逐原子审计终态与残余见 [todo 分片](todo-archive-phases-m74.md) 首部；批次门禁读数见 [archive-log.md](archive-log.md) 的 2026-12-05 登记。
