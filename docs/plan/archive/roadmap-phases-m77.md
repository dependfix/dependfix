# M77 平台可观测性与 UX 补齐 + 文档预算收口（2026-12-08 立项 / 2026-12-10 归档）

## 阶段概览

M77（2026-12-08 用户选定 A+B，5 原子）：运行日志复盘视觉 + API 密钥页视觉与无障碍 + 队列降级可观测性 + e2e 列表假设清收与 flake 收口 + 规范预算与门禁规则校准。

## 归档结论

- **已闭环**：M77.1 运行日志复盘体验、M77.2 API 密钥页视觉与无障碍、M77.3 队列降级可观测性、M77.4 e2e 列表假设清收与 flake 收口、M77.5 文档预算与门禁规则校准。
- **关键结果**：日志区新增 light / dark 视觉基线并暴露 / 修正暗色日志头亮底缺陷（日志文本与丢弃 Tag 达 AA）；api-keys 页新增 3 张基线与 `aria-describedby` 关联；`/api/health` 增 `queue: { mode, degradedReason? }` 只读快照（不触发探测、v1 白名单不变）；`batch.e2e` 仓库行改用 `findRepoRow`；`security.md` 25,401 → 23,894（doc-governance warning 归零）、`dependency-fixer-records.md` 39,981 → 39,699、archive-log 单条字符阈值按 §6 删除。
- **容量**：阶段窗口 `16a4e4fc..1d626e83` 实测 19 commits / 42 files / +909 −133（含规划与收口登记）；逐原子容量与 commit 见 [todo 归档分片](todo-archive-phases-m77.md)。
- **审计**：M77.1 standard R1 Reject → R2 Pass；M77.2 standard R1 Reject → R2 Pass；M77.3 standard R1 Pass（3 warning 收口）→ R2 Pass；M77.4 quick R1 Pass → R2 Pass；M77.5 standard R1 Reject → R2 Pass；apiKeys 夹具补测 quick Pass。
- **推送与 CI**：push `1d626e83`；Test / CodeQL ×2 / VitePress / Docker / TODO 全绿。
- **残余**：`run-detail-dialog` 暗色日志块无独立基线；viewer 行内按钮断言为空断言；en-US / 390 视口未覆盖；health 无鉴权暴露实例队列状态（D3 已接受）；`security.md` 余量 106；`batch-runs` 首行假设与 provider 日志用例偶发失败已登记 backlog / testing.md §6.18。

逐原子任务与验收见 [todo 归档分片](todo-archive-phases-m77.md)，设计与决策见 [M77 设计稿](../../design/governance/platform-observability-ux-and-doc-budget-m77.md)。
