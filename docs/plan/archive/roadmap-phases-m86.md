# M86 收尾验证小阶段（2026-12-20 立项 / 2026-12-21 归档）

## 阶段概览

M86（用户 2026-12-20 授权启动；4 原子，P2-P3）：收拢 M82 / M83 / M85 遗留的收尾验证——E1 `docs:dev` 搜索冒烟与 n=1 人工可用性测试阻塞登记；E2 平台 self-scan lint 差异复核；真实 rootless Docker / `SANDBOX_E2E_TOKEN` / `WITH_DOCKER_CLI=true` 环境探测；本机 / CI Node 版本与 `check-node-engines` 门禁核验。

## 归档结论

- **已闭环 / 已执行**：4/4 原子按授权范围执行并回填——M86.1 搜索配置修复（`5c49c5bf`）与 Playwright 自动化冒烟通过，n=1 人工受试者 blocked；M86.2 本地 lint 对照 exit 0（10 warnings 达上限），平台完整 stderr 不可得，deferred；M86.3 探测确认 root + 仅 rootful socket、无 token，compose 静态护栏 6 passed，真实 rootless blocked；M86.4 Node engines 边界用例与 CI 声明核验完成（`433de568`），回填 `6210d7fd`。
- **关键结果**：VitePress 本地搜索顶层配置与索引范围修复并回归；`docs:dev` 四组查询前 3 条命中对应用户页、控制台 0 error；`compose-isolation.test.mjs` 6 passed；14 条 CI / Action `node-version` 声明均满足根 engines（CI 26.15.0；本机 26.13.1 按设计失败）。
- **容量**：M86 相关 3 commits（`5c49c5bf` + `433de568` + `6210d7fd`）；`git diff --shortstat e0f7f6a4..6210d7fd` = 11 files / +392 −25（2026-12-21 实测）。
- **审计**：M86.1 搜索修复 Review Gate Pass（`artifacts/review-gate/2026-12-20-issue-331-search.md`）；M86 收尾验证 Review Gate Round 2 Pass（0 blocker / 0 warning，`artifacts/review-gate/2026-12-20-m86-closing-verification.md`）。
- **推送与 CI**：M86 三个提交均已包含于已推送的 `origin/master`；本归档与 M87 立项文档提交按用户指示暂不推送。
- **残余**：E1 n=1 人工可用性测试与 fixture / 只读 token / 人工浏览器 blocked；E2 平台完整 lint stderr deferred；真实 rootless Docker / `SANDBOX_E2E_TOKEN` / `WITH_DOCKER_CLI=true` 镜像构建 blocked；issue #331 保持 open（2026-12-21 研判更新）；均见 [backlog](../backlog.md)、[M86 收尾验证记录](../../design/governance/2026-12-20-m86-closing-verification.md) 与后续 M87 范围。

逐原子任务与验收见 [todo 归档分片](todo-archive-phases-m86.md)。
