# M85 人类文档 P2、平台隔离与回滚计数可信收口（2026-12-19 立项 / 2026-12-20 归档）

## 阶段概览

M85（用户 2026-12-19 最终裁定 **A+B+C**，E1/E2 并行、D 留 backlog、E3 只读评估；7 原子）：A 人类文档分层 P2（/project 与 development 入口页、五类页面模板、llms.txt / frontmatter / 中文分词搜索评估）；B 平台容器执行器仓库级隔离设计与部署方案 + compose 静态安全护栏；C 选择性回滚后 summary / alertOutcomes 计数一致性修复；E1/E2 并行验收前置（外部条件未就绪按 D9 deferred）+ E3 `semver` moderate 只读评估。阶段优先级 P2-P3。

## 归档结论

- **已闭环**：7/7 原子完成——M85.1-M85.3 文档 P2（`33a5ab92` / `923cfb1b` / `d4b7ea4a`）、M85.4 引擎回滚计数（`257cf089`）、M85.5 并行验证与安全评估（`ef0711e9`）、M85.6 平台容器隔离设计（`0239e184`）、M85.7 compose 静态护栏（`d6ffd37d`）；规划回填 `d9d2b4ea`。
- **关键结果**：新增 `/project` 与 `/development` 入口页、五类页面模板与 P2 评估记录；`verification-checkpoint` 快照/恢复 `alertOutcomes` 并经真实告警键与 `computeSummary` / `buildRunResult` 回归；平台容器隔离设计冻结默认 container-only、rootless sandbox opt-in、禁止宿主 socket / privileged / PATH 隐藏，compose 静态护栏含篡改样本反例；E3 确认仅 dev 链 `@intlify/eslint-plugin-vue-i18n>semver@7.8.5` 命中，生产链 7.8.6 / 6.3.2 已修复并给出 overrides 建议（未改依赖）。
- **容量**：M85 相关 10 commits（候选规划 `7fb04630` + 立项 `80884d29` + 7 原子执行 `257cf089`..`ef0711e9` + 回填 `d9d2b4ea`）；26 unique files / 逐提交合计 +1215 −105（2026-12-20 实测；2.0.0 后续 3 提交为阶段外，不计入）。
- **审计**：独立 Review Gate Round 1 Reject（拆分粒度、M85.7 不可拆分判据、archive 基线、命令措辞与测试真实性）→ 修复后 Round 2 Pass（0 blocker / 0 warning）；证据 `artifacts/review-gate/2026-12-20-m85-execution.md`。
- **推送与 CI**：M85 实现 8 提交已推送 `origin/master=d9d2b4ea`；推送触发的 6 个 workflow runs（Test `50530201447`、Publish Docker Image `50530199359`、CodeQL `50530198137`、CodeQL - Code Quality `50530198677`、Deploy VitePress site to Pages `50530199422`、Run TODO to Issue `50530199361`）全部 success；本归档文档提交按用户指示暂不推送。
- **残余**：E1 人工受试者与 `docs:dev` 搜索冒烟、E2 平台完整 lint stderr 保持 deferred；真实 rootless Docker / `SANDBOX_E2E_TOKEN` / `WITH_DOCKER_CLI=true` 镜像构建未证实；E3 `semver` moderate 建议 overrides `semver: ^7.8.6` 待用户批准；issue #331 保持 open 未关闭，均在 [backlog](../backlog.md) 与 [M85 并行验证与安全评估记录](../../design/governance/2026-12-20-m85-parallel-verification.md) 跟踪。

逐原子任务与验收见 [todo 归档分片](todo-archive-phases-m85.md)。
