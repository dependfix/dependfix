# M80 人类可读文档分层（2026-12-13 立项 / 2026-12-15 归档）

## 阶段概览

M80（2026-12-13 用户指令规划，7 原子；提案 P0 范围 / 阶段优先级 P1）：设计稿与页面合同 + 首页 / README / 顶部导航 + quick-start 收敛与 en 同步 + CLI / GitHub Action 任务页 + 平台 / 沙箱任务页与 deployment 指针 + 文档门禁双路径兼容层 + `check:human-docs` 页面合同机检与 quick-start 预算；阶段窗口内另完成 MCP 本地 / 远程能力面区分追加临时待办与 mixed-instance 跳过计数修复。

## 归档结论

- **已闭环**：M80.1 设计稿与页面合同、M80.2 首页 / README / 顶部导航、M80.3 quick-start 收敛 + en 同步、M80.4 CLI / GitHub Action 任务页、M80.5 平台 / 沙箱任务页 + deployment 指针、M80.6 文档门禁双路径兼容层、M80.7 页面合同机检 + quick-start 预算；追加临时待办「MCP 本地 / 远程能力面区分」闭环（`5d99af2a`）。
- **关键结果**：两个平面 / 5 类页面 / 页面合同 1-8 冻结；首页 3 条读者路径、导航 3 项、参考落地页；quick-start 469 → 56 行（首个命令第 15 行），en quick-start 同步；新增 CLI / Action / 平台 / 沙箱四篇任务页；`check-guide-parity` / `check-contract-freeze` 双路径四态；`check:human-docs`（正文散文剥离编号 / 黑话 / allowlist + 预算读取 `documentation.md §3` 专行）接入 `gates:docs`（22 → 23 项）与 `test.yml`；注入标定 106 行 / 126 行实证两门禁同向；MCP 新增 `DEPENDFIX_MCP_PROFILE`、`capabilities` 与平台 profile 拒绝本地执行；mixed-instance 跳过计数按告警级累加。
- **容量**：阶段窗口 `368c7ffd^..7b583125` 首父链 35 commits、唯一 diff 74 files / +4287 −2242（M80 立项 1 + 七原子 7 + 交付登记 1 + MCP 临时待办 1 + 同窗口修复与巡检登记 2 + 阶段外 Dependabot 20 + MCP 候选登记 3）；逐原子 7 commits / 40 file-touches / +1,821 −801（按七原子 commit `--numstat` 复算；原执行记录记 −799）。逐原子容量与 commit 见 [todo 归档分片](todo-archive-phases-m80.md)。
- **审计**：M80 规划 R1-R3 Reject → R4 Pass；M80.1-M80.7 逐个 standard Pass（0 blocker）。追加临时待办与同窗口修复未留审计工件。
- **推送与 CI**：M80 七原子与交付登记已推送（`origin/master` 含 `087de94d`）；Test / CodeQL ×2 / Deploy VitePress / Run TODO / Publish Docker 全 success。`5d99af2a` / `7d8f9f38` / `7b583125` 与归档提交待推送。
- **残余**：英文新页为中文页兜底（P1 翻译）；`ignoreDeadLinks` 保持 true；configuration / deployment 拆分、how-to 与排障页属 P1（已登记 backlog 候选）；MCP 远程执行评估转远期登记；受保护 / peer-only / 多版本跳过计数候选待办。

逐原子任务与验收见 [todo 归档分片](todo-archive-phases-m80.md)，设计与决策见 [M80 设计稿](../../design/governance/human-readable-docs.md)。
