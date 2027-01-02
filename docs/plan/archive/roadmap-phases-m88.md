# M88 平台反馈可信收口（F2 + F3）（2026-12-26 立项 / 2026-12-29 归档）

## 阶段概览

M88（用户 2026-12-26 决策卡 `dec_b7636f08` 方案 A；2 原子，P2）：M88.1 F2 告警状态探测与报告口径校正；M88.2 F3 长耗时验证预算与超时披露。既有 F1 运行时声明 7 提交在阶段前本地交付，一并随 2026-12-26 push 进入 `origin/master`。S2 未授权不纳入本阶段。

## 归档结论

- **已完成（2/2）**：M88.1 F2（`a60cae74` + `32a77a15`，审计/文案 `e6a7ba72` + `5040479f`）：告警状态六态只读探测、报告 / 运行详情展示探测时间来源与历史快照，不修改 GitHub 告警状态；M88.2 F3（`38a175fa` + `2c066bbd` + `399678b9` + `85ea6108`，文档/登记 `dce8e21e`）：验证超时记录、`[verify]` 日志定位、运行级 `execution_timeout` 合成摘要、报告 / 运行详情披露，环境受限不豁免；全局 30 分钟上限与仓库级配置不变。
- **推送 / CI / Docker**：F1 + M88 提交随 `4240955b` 进入 `origin/master`；Test `51969315873`（Coverage/Test/Visual/E2E）、CodeQL `51969315078`、CodeQL Code Quality `51969315179`、Deploy Pages `51969315893`、Publish Docker Image `51969315879` 全 success；Docker 推送 platform / sandbox / sandbox-full 双架构 manifests 至 Docker Hub / GHCR / Alibaba ACR，跨 registry digest 一致；未触发 Release / tag / workflow_dispatch。
- **测试审计**：全量 vitest（F2 7567 passed / F3 7595 passed，含本机 Node engines 环境用例差异说明）、coverage、定向 26 files / 480 passed、Chromium e2e、视觉 38×2、typecheck、root/platform lint、build、gates:docs 23 项均通过；F2 code-reviewer + security-guardian R1→R2 Pass、F3 三路并发 R1→R2 Pass、F1 code-reviewer + security R2 Pass。
- **残余**：S1 已按用户 2026-12-29 裁定另行实现（见 [S1 实证](../../design/governance/2026-12-29-s1-waiver-report.md)）；S2 未授权；M87.3 rootless / M87.1 self-scan 外部复验 blocked；issue #331 已于 2027-01-02 由所有者豁免 n=1 后关闭（completed）；§5.9 / 豁免 v0.1 边界与旧格式发布路径待裁定；真实 rss-impact-server / self-scan 平台 run 未复验、历史 run 不回填、quick-verify / 安装复检超时仅日志、logs-export 无超时明细。

逐原子任务、验收与执行记录见 [todo 归档分片](todo-archive-phases-m88.md)；归档批次记录见 [archive-log](archive-log.md)。
