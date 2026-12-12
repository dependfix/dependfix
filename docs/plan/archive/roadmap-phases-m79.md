# M79 Axiom 远程日志聚合（2026-12-10 立项 / 2026-12-12 归档）

## 阶段概览

M79（2026-12-10 用户指令立项，6 原子）：Axiom 配置闸门与批量发送器 + 进程级日志转发 + run / job 关联上下文 + 运行详情查询入口 + 文档与部署接线 + 门禁与验证；阶段窗口内另完成运行列表告警数对齐 + PR 交付列临时待办。

## 归档结论

- **已闭环**：M79.1 配置闸门与发送器、M79.2 进程级日志转发、M79.3 run / job 关联上下文、M79.4 运行详情查询入口、M79.5 文档与部署接线、M79.6 门禁与验证；追加临时待办「运行列表告警数对齐 + PR 交付列」同步闭环。
- **关键结果**：Axiom 采用自建 `fetch` 发送器（零新依赖），token / dataset 同时非空才启用，未配置零出网；仅转发进程级 warn / error（含致命行），批量 / 缓冲上限 / 熔断 / 有界 flush 全部落地；运行 / 队列 3 边界 4 注入点带 `runId` / `jobId` / `batchRunId`；运行详情在启用时返回服务端构造的 `axiomQuery`（token 不下发）；`.env.full.example` / compose / configuration / deployment / platform-logging / tech-stack（zh+en）同步。
- **容量**：阶段窗口 `dffb7e83^..38536c72` 首父链 16 commits、唯一 diff 80 files / +2881 −232（含 M79 立项 1 + M79 实现 / 收口 9 + PR 交付列临时待办 4 + 阶段外 2：`6ff039fa` 审计状态、`92f84049` #331 候选登记）；收口后 lint 残余 `51193701` 单独提交。逐原子容量与 commit 见 [todo 归档分片](todo-archive-phases-m79.md)。
- **审计**：传输 / 日志 R1 Reject → R2 Pass；上下文 / 查询入口 R1 Reject → R2 Pass；文档 R1 Reject → R2 Reject（B2 状态提前）→ R3 Pass；M79 lint 收敛 quick Pass；均 0 blocker。
- **推送与 CI**：包含 `38536c72` 的推送 tip `4f758993` 后 Test / CodeQL ×2 / VitePress / TODO / Docker 全绿；`fe74279f` 后 Test / CodeQL ×2 / VitePress / TODO 全绿（无 Docker）。
- **残余**：run-scoped 日志仅覆盖设计 4 注入点；`AxiomTransport` 未经真实 winston 管线集成测试；单条超限丢弃 / batch 字节上限 / oversized fatal / close flush reject 未单测；deadline 用 `Date.now`；启动行未输出 Axiom 状态；`platform.md §11` 未登记 `AXIOM_*`；真实 Axiom 摄取未在 CI 触网。

逐原子任务与验收见 [todo 归档分片](todo-archive-phases-m79.md)，设计与决策见 [M79 设计稿](../../design/governance/axiom-remote-logging-m79.md)。
