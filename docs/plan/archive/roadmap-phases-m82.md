# M82 文档可读性与支持面收口（2026-12-16 立项 / 2026-12-16 归档）

## 阶段概览

M82（用户 2026-12-16 方案 A 决策；6 原子）：设计稿与契约 + 配置 / 部署页面拆分 + 任务 how-to 与排障页 + 用户文档清理、英文同步与门禁收口 + 平台 Web 页脚 + Node 声明支持基线同步；阶段内另含平台巡检 self-scan 基线红观察登记与收口后 CI 测试断言修复。

## 归档结论

- **已闭环**：M82.1 设计稿与契约（`42624f56` + `e17503df`）、M82.2 配置 / 部署页面拆分（`f2307a8e` + `6f8d8139` + `67949a33` + `961b4daf`）、M82.3 任务 how-to 与排障页（`6b91d20d` + `48fb7559` + `81e66dae` + `3b97bd5f`）、M82.4 用户文档清理 / 英文同步与门禁收口（`62bb8b58` + `d3e05165` + `ea97157a` + `1731ddbe` + `aea058df` + `db56eabd` + `797a8864` + `9a2a3556`）、M82.5 平台 Web 页脚（`ac3f006e` + `aac048eb` + `1482807a`）、M82.6 Node 声明支持基线同步（`0d773866` + `a6067bb3` + `533051e6` + `6d0dbffa` + `1287f2c8` + `4d6d0a83`）；收口后 CI 测试断言修复 `a364e179`。
- **关键结果**：5 个 top task how-to 与 3 篇排障页齐备（`docs/troubleshooting/` 新分组）；`configuration` / `deployment` 主链与参考 / 排障页拆分且旧 URL / 锚点可达；guide / reference / troubleshooting 编号与 6 黑话清零；en-US 补齐 `cli` / `github-action` / `platform` / `sandbox` 四篇任务页；`ignoreDeadLinks` 改为 7 类源码指针 allowlist（95 条命中全豁免、其余 fail-closed），en-US 跨 locale 死链按实测收敛修复（原 20 条中 4 条随拆分消除，余 16 条改 GitHub 绝对 URL）；`check:human-docs` 扩面至 27 页；平台默认布局新增全站页脚（GitHub / 文档随 locale / 版权许可，390 与暗色通过，30 张视觉基线重建）；Node 声明支持面与 `check-node-version` 22 / 24 线抬到 2026-12-07 安全发布基线（破坏性提交含 `Breaking-Review: owner 2026-12-16 approved`）。
- **容量**：阶段窗口 `6e7741e2^..a364e179` 首父链 30 commits、唯一 diff 108 files / +2595 −1200（2026-12-16 实测）；逐原子容量与 commit 见 [todo 归档分片](todo-archive-phases-m82.md)。
- **审计**：M82 规划 standard R1 Reject → R2 quick Pass；M82.1 standard R1 Reject → R2 quick Pass；M82.2.1 standard R1 Reject → R2 quick Pass；M82.2.2 standard R1 Pass；M82.3.1 standard R1 Reject → R2 quick Pass；M82.3.2 standard R1 Reject（3 blocker）→ R2 quick Pass；M82.4.1 standard R1 Reject → R2 quick Pass；M82.4.2 standard 双分区并发双 Pass；M82.4.3 standard R1 Pass；M82.4.4 standard R1 Pass；M82.5 deep R1 Pass；M82.6 分区并发（引擎 deep R1 Pass / 文档 standard R1 Pass）。
- **推送与 CI**：收口提交 `4d6d0a83` 后测试断言修复 `a364e179` 已推送 `origin/master`；最新 head Test / Deploy VitePress Pages / CodeQL ×2 / Run TODO to Issue 均 success；旧 head `Publish Docker Image` 失败同源于 `a364e179` 已修断言且未触发新 Docker run（路径过滤未命中 test-only commit）。
- **残余**：P1 新增中文页英文全量翻译留 backlog；`check-guide-parity` 的 `cli` / `action` pair en 侧仍指 en quick-start；n=1 人工可用性测试与 `docs:dev` 搜索冒烟待人工验收；`smoke-test.sh` 未本地执行；4 篇 en 任务页行数超预估与 M82.4.2 文件数超预算原因见 todo 分片执行记录。

逐原子任务与验收见 [todo 归档分片](todo-archive-phases-m82.md)，设计与决策见 [M82 设计稿](../../design/governance/docs-readability-and-support-m82.md)。
