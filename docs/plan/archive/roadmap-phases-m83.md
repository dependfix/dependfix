# M83 平台权限与交付链路可信收口（2026-12-17 立项 / 2026-12-18 归档）

## 阶段概览

M83（用户 2026-12-17 方向选择 B+C；6 原子）：设计稿与契约 + 仓库级管理员与访问关联 + 固定分支单线交付 + 平台侧同告警尝试计数 + 自扫描基线红排查与修复 + engines 与 CI 运行时一致性门禁；阶段内另含目标仓库预存验证失败巡检观察登记与推送后的 CI 修复 / 视觉基线重建。

## 归档结论

- **已闭环**：M83.1 设计稿与契约（`0b4063fe` + `70c61ec9`）、M83.2 仓库级管理员与访问关联（`afdd1923` + `3b2e6dfa` + `16e173ef` + `40a5e2c8` + `41450044` + `d6b56954` + `c5d9c5e3` + `edfe9013` + `933fa239`）、M83.3 固定分支单线交付（`a7900f81` + `31969273` + `34e26e8b` + `670b6ace` + `5d8f7289`）、M83.4 平台侧同告警尝试计数（`a2597703` + `bdd968b1` + `d7591377` + `6d9d019f` + `b53f0971`）、M83.5 自扫描基线红排查与修复（`05de4194` + `7747d3a0` + `fdd2b4bd`）、M83.6 engines 与 CI 运行时一致性门禁（`85b4b98a` + `379688ad` + `7f76c4a7` + `13cf59ce` + `450d28ee` + `f19df300` + `bdc7bca7` + `dd51c0e9` + `bc41dff9`）。
- **关键结果**：`repo_admin` 与 `RepositoryAccess` 落地（仓库级写权限、访问管理端点、UI 分配与四角色 e2e）；引擎与平台统一固定分支 `dependfix/auto-fix` + PR 正文指纹 / 尝试标记 + 原地更新 + 精确清理谓词；平台建 PR 的 `fix` 运行启用同告警尝试判定与 `retryFailed` 透传；自扫描基线红根因为 slim 缺编译链叠加 `allowBuilds.better-sqlite3: true` 构建授权误配，改为 `false` 使用包内 prebuild；新增 engines 与当前 Node 一致性门禁并把 CI workflows / 复合 Action 钉到 26.15.0；CI 推送 `dd51c0e9` 全绿。
- **容量**：阶段窗口 `58a73244..bc41dff9` 首父链 35 commits、唯一 diff 109 files / +3762 −430（2026-12-18 实测）；逐原子容量与 commit 见 [todo 归档分片](todo-archive-phases-m83.md)。
- **审计**：M83 规划 standard R1 Reject → R2 Pass；M83.1 standard R1 Reject → R2 Pass；M83.2.1 standard R1 Pass；M83.2.2 standard R1 Reject → R2 quick Pass；M83.3.1 deep R1 Reject → R2 quick Pass；M83.3.2 standard R1 Reject → R2 quick Pass；M83.4.1 standard R1 Pass（W/S 收口）→ R2 quick Pass；M83.4.2 standard R1 Pass（S 收口）→ R2 quick Pass；M83.5 standard R1 Pass（W/S 收口）→ R2 quick Pass；M83.6 standard R1 Pass（W01/S01 收口）→ R2 quick Pass → CI 实测后 quick R3 Reject（`action.yml` 仍 `lts/*`）→ R4/R5 quick Pass。
- **推送与 CI**：推送 `dd51c0e9`（SSH 443）后 Test / Publish Docker Image / Deploy VitePress Pages / CodeQL / CodeQL Code Quality / Run TODO to Issue 全 success；推送过程中 `379688ad` / `13cf59ce` 的 engines 门禁、todo 字符阻断与视觉基线失败均已按失败点修复，Pages 外部 500 随重跑恢复。归档时本地 `bc41dff9`（ahead 1）与归档提交待推送。
- **残余**：平台下一次 self-scan 回执未到达（用户 2026-12-18 确认由后续会话继续确认转绿并关闭，不提前声称已绿）；真实 GitHub API 固定分支 update / 关闭 / 尝试标记往返仍为 mock 单测覆盖；宿主 nvm 当前 Node 26.13.1 低于 engines 基线，本地门禁复验使用下载的 Node 26.15.0 二进制。

逐原子任务与验收见 [todo 归档分片](todo-archive-phases-m83.md)，设计与决策见 [M83 设计稿](../../design/governance/platform-permission-delivery-m83.md)。
