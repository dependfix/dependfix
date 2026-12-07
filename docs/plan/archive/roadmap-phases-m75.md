# M75 平台细节体验与发布窗口取证（2026-12-05 立项 / 2026-12-07 归档）

## 阶段概览

M75（2026-12-05 规划，5 原子 + 2 条追加临时待办）：caomei-ui 1.6.0 升级（追加）+ 表格可读性收口（数字列右对齐 / 等宽数字 / 横向滚动提示）+ 移动端视口单位（`dvh` / `svh`）+ 键盘与语言可访问性（skip link / 认证页语言切换）+ 加载态骨架屏（22 处 `common.empty.loading` 全量替换）+ 定时发布首窗口取证。

## 归档结论

- **已闭环**：追加 caomei-ui 1.6.0、追加全局技能去重与审计节奏、M75.1 表格可读性、M75.2 移动端视口单位、M75.3 键盘与语言可访问性、M75.4 加载态骨架屏。
- **移出**：M75.5 定时发布首窗口取证——首窗口 run `47560880522` 在发布前安全门禁失败（GHSA-9qc3-h48f-7h96，已由 `bcffd768` 修复），下一窗口 2026-12-12 12:00 UTC 未到；按用户 2026-12-07 归档指令移入 [backlog 延期项](../backlog.md#延期-暂缓项)，不声称闭环。
- **发布**：2026-12-07 用户指令「周回归通过后发布」——Weekly Regression `47683363943` success；发布提交 `2cf2a161`（1.3.0），release run `47684420367` success；GitHub Release `v1.3.0`，npm `@dependfix/core` / `@dependfix/engine` / `dependfix` 1.3.0 + `@dependfix/mcp` 1.2.1，`@dependfix/platform` tag-only；Docker `47685053870` success。
- **容量**：阶段窗口 `4d48ea1f^..a8907211` 实测 27 commits / 119 files / +3,655 −548（含手动发布与其记录提交）；逐原子评审见 [todo 归档分片](todo-archive-phases-m75.md)。
- **审计**：M75.1 standard R1 Pass → R2 Reject → R3 Pass；M75.2 quick R1 Reject → R2 Pass；M75.3 quick R1 Pass → R2 Reject → R3 Pass；M75.4 quick 批 1 Pass → 全量复审 Pass；caomei-ui 1.6.0 两分区 Pass + 文档 R2 Pass；全局技能收口 quick R2 Reject → R3 Pass。
- **残余**：M75.5 转 backlog；`AGENTS.md:71` 引用口径需用户授权；M75.4 骨架证据（light / dark / 390 + CLS<0.1）见 todo 分片。

逐原子任务与验收见 [todo 归档分片](todo-archive-phases-m75.md)，设计与决策见 [M75 设计稿](../../design/governance/platform-ui-polish-m75.md)。
