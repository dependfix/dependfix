# M81 MCP 可信与运行观测收口（2026-12-15 立项 / 2026-12-16 归档）

## 阶段概览

M81（2026-12-15 用户决策「A 可信与可观测收口」+ Runtime Surface Weekly 失败「并入下一阶段」；6 原子）：设计稿与接口契约 + 运行镜像 Node 基座抬升 + MCP history 状态与失败字段 + 跳过计数按告警级收敛 + MCP run_scan 工作目录隔离 + 验证失败日志摘要与失败用例；阶段内另完成引擎交付 git 凭据通道（M81.3 阻塞修复）与阶段外平台 Web 页脚候选登记。

## 归档结论

- **已闭环**：M81.1 设计稿与接口契约（`1a570068` + `effeebfe`）、M81.2 运行镜像 Node 基座抬升（`133b16ee` + `aae17ed4` + `78d65b2f` + `120d77e1`）、M81.3 MCP run_scan 工作目录隔离（`869c4872` + `fb9910fe` + `e1e64269`）、M81.4 MCP history 状态与失败字段（`cf2673fc` + `c471610d`）、M81.5 验证失败日志摘要与失败用例（`ad8c1b08` + `2178ef6e` + `97405172`）、M81.6 跳过计数按告警级收敛（`d0441afb` + `1d097021` + `54c5c652`）；阶段状态同步 `9437ebd8`。
- **关键结果**：M81 六原子全部闭环；五项行为契约（运行面 Node 26.15.0 + 构建期门禁 / MCP 隔离 clone 生命周期 / history 可选失败字段 / 验证失败 warn 脱敏摘要与 digest 可见性 / 告警级跳过计数）落地；MCP fix / fix-and-pr 在 `os.tmpdir()` 隔离目录浅克隆并清理；引擎交付 git 凭据按 GitHub 主机作用域 env 注入；Runtime Surface Weekly run `49484740220` success 无 finding。人类文档分层 P1 保留 backlog（用户 2026-12-15 指示仅留在候选池，是否上收由后续规划研判）。
- **容量**：阶段窗口 `380bf261..9437ebd8` 首父链 20 commits（M81 规划 1 + 六原子及其执行登记 / 收口 17 + 阶段状态同步 1 + 阶段外平台 Web 页脚候选登记 1）、唯一 diff 48 files / +1425 −144（2026-12-16 实测）。逐原子容量与 commit 见 [todo 归档分片](todo-archive-phases-m81.md)。
- **审计**：M81 规划 standard R1 → R2 Pass；M81.1 standard R1 → R2 Pass；M81.2 standard Pass；M81.3 deep R1 Reject → R2 Reject → R3 Pass；M81.4 standard Pass；M81.5 分区并发（引擎 standard + 平台 quick）合并 Pass；M81.6 standard R1 → R2 Pass；状态同步 quick Pass。
- **推送与 CI**：阶段收口提交 `9437ebd8` 已推送 `origin/master`；Test / Publish Docker Image / CodeQL ×2 / Deploy VitePress Pages / Run TODO to Issue 均 success（2026-12-15~16 归档时点）。
- **残余**：M81.3 `resolveRemoteBranchTip` 失败静默、GitHub Enterprise scoped key 边界、GitHub App 真实 push 未联调；M81.5 脱敏规则覆盖面与极端小预算边界、平台手写 warn 夹具；M81.6 跨线 / 成员调用侧过滤无用例；`fix` 模式本地提交不保留（持久交付用 `fix-and-pr`）；人类文档分层 P1 留 backlog 待规划研判。

逐原子任务与验收见 [todo 归档分片](todo-archive-phases-m81.md)，设计与决策见 [M81 设计稿](../../design/governance/mcp-trust-observability-m81.md)。
