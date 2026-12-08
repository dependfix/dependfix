# M76 验证链兼容与安全债收口（2026-12-07 立项 / 2026-12-08 归档）

## 阶段概览

M76（2026-12-07 用户选方案 A，5 原子）：审计代理与 HTTP mock 兼容（操作者 no-proxy + 报告披露）+ minimatch 安全面收口 + 测试稳定性（迁移 / auth-flow / e2e）+ 运行详情残余可观测性 + 文档门禁尾部（`AC\d` 与外链盲区）。

## 归档结论

- **已闭环**：M76.1 审计代理与 HTTP mock 兼容、M76.2 minimatch 安全面收口、M76.3 测试稳定性收口、M76.4 运行详情残余可观测性、M76.5 文档门禁尾部。
- **关键结果**：`DEPENDFIX_AUDIT_NO_PROXY` 全链路落地并由 dispatch run `48077584094` 自证（无 Nock 假红、报告含 `networkAuditExemptHosts`）；minimatch 两条 `audit.ignore` 移除后 Dependabot open alerts 归零；e2e 列表行定位统一为 `findRepoRow`；运行详情补齐资源 / OOM 与沙箱失败诊断；`AC\d` 与指南站外链接纳入门禁。
- **容量**：阶段窗口 `cc428566^..e73be53c` 实测 20 commits / 79 files / +1132 −247（含规划与前置修复）；逐原子容量与 commit 见 [todo 归档分片](todo-archive-phases-m76.md)。
- **审计**：M76.1 deep R1 Reject → R2 Pass；M76.2 deep Pass；M76.3 standard R1 Reject → R2 Pass；M76.4 deep Pass（4 warning 收口）；M76.5 standard R1 Reject → R2 内容 Pass → R3 提交计划 Pass。
- **推送与 CI**：两次 push（`5e33c978` / `e73be53c`）；Test / CodeQL ×2 / VitePress / Docker / TODO 全绿。
- **残余**：`abort.test.ts` 偶发 1 次未复现（恢复条件见 [testing.md](../../standards/testing.md#_6-18-e2e-列表行定位与-flake-定性口径-2026-12-08)）；`batch.e2e` 等同根因族用例后续触及文件时迁移；PR #330（`github-actions[bot]`）已按用户指示关闭。

逐原子任务与验收见 [todo 归档分片](todo-archive-phases-m76.md)，设计与决策见 [M76 设计稿](../../design/governance/verification-compat-security-debt-m76.md)。
