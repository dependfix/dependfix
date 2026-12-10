# M78 平台可观测性与凭据安全边界收口（2026-12-10 立项 / 2026-12-10 归档）

## 阶段概览

M78（2026-12-10 用户选定 A+B+C 合并，6 原子）：运行详情暗色日志视觉 + API 密钥失效态与可达性 + liveness 依赖图守卫 + MCP 最近报告取数 + 测试稳定性定性 + 文档治理小项。

## 归档结论

- **已闭环**：M78.1 运行详情暗色日志视觉、M78.2 API 密钥失效态与可达性、M78.3 liveness 依赖图守卫、M78.4 MCP 最近报告取数、M78.5 测试稳定性定性、M78.6 文档治理小项。
- **关键结果**：`run-detail-dialog` 日志区新增 light / dark 视觉基线（前置断言日志头三要素 + 三档日志行，双轴取景，反例标定 31986 / 31520 px）；失效 API 密钥轮换返回 `409 API_KEY_INACTIVE` 且前端隐藏入口并给原因；`view/health.ts` 静态 import 面由源码文本守卫锁定（跨行 / 双引号 / 裸导入 / 注释剥离）；MCP `get_last_report` 改为归档 `summary.json` 优先并跳过 `index.json`；`batch.e2e` 两处首行假设改为批次深链 + 唯一展开行锚定，provider 视觉与 `CreateInitialSchema` 各 10 轮隔离未复现（保持观察）；设计索引 M60 状态、archive-log 单位与链接语义规则校准。
- **容量**：阶段窗口 `5fe1da23^..dd029192` 首父链 12 commits、唯一 diff 39 files / +921 −114（含立项 / 排期 / 6 原子 / 阶段登记）；逐原子容量与 commit 见 [todo 归档分片](todo-archive-phases-m78.md)。
- **审计**：M78.1 quick R1 Reject → R2 Pass；M78.2 standard R1 Reject → R2 Pass；M78.3 quick R1 Reject → R2 Reject → R3 Pass；M78.4 standard R1 Pass → R2 Pass；M78.5 standard R1 Reject → R2 Reject → R3 Pass；M78.6 quick R1 Reject → R2 Reject → R3 Pass。
- **推送与 CI**：push `dd029192`；Test run `48540002868` success（Visual 38 / E2E 288 passed + 2 skipped）、CodeQL ×2 / VitePress / TODO 全绿；Docker 镜像 workflow 在报告时点仍在运行。
- **残余**：失效 key 轮换的配额前提未在用例内自证；失效行提示无视觉基线；`testing.md` 恰 200 行零余量；`doc-governance §4.2` 预算表被 blockquote 截断（存量，待 backlog 决策）；MCP 夹具 runId 形态与生产不同（不影响断言）。

逐原子任务与验收见 [todo 归档分片](todo-archive-phases-m78.md)，设计与决策见 [M78 设计稿](../../design/governance/platform-observability-security-m78.md)。
