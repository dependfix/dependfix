# M87 平台运行环境与依赖供应链卫生收口（2026-12-21 立项 / 2026-12-25 归档）

## 阶段概览

M87（用户 2026-12-21 裁定 D1：候选 A 平台运行环境与自扫描可信收口 + C 依赖与供应链卫生收口；5 原子，P2-P3）：M87.1 平台 self-scan lint 差异定位与本地 lint 余量治理；M87.2 目标仓库运行环境失败诊断与复验；M87.3 真实 rootless / opt-in 沙箱环境取证；M87.4 清理过期 `minimumReleaseAgeExclude` 并冻结安装复验；M87.5 依赖安全豁免（picomatch stale）与告警零基线复核。候选 B 保留待确认、候选 D 未授权，不纳入本阶段。

## 归档结论

- **已完成（4/5）**：M87.1 本地 lint warning 由 10 收敛为 8、清理 Sentry 构建期 release 注入（`ea546c16`），2026-12-22 在干净检出 `4a37b383` 复现平台 self-scan 根因并由 `1cb286ef` 增加 `prelint` / `prelint:check` 前置 `pnpm build`（根因修复 Review Gate Pass）；M87.2 两类运行环境失败根因对照与回归断言（`306464aa`）；M87.4 移除两条过期 `minimumReleaseAgeExclude` 并冻结安装 / audit 复验（`7a25f072`）；M87.5 `picomatch` 4.0.8 未发布 / 告警零基线复核（`03c1b81b`）。执行 / 状态登记提交：`b16d52c5`、`e56ebb44`、`8224741f`、`4c9cd311`。
- **未完成 / 外部 blocked（1/5）**：**M87.3 真实 rootless / opt-in 沙箱环境取证未执行（blocked）**。D4 未授权提供 self-scan / rootless 环境；M86.3 探测结论仍适用（root 用户、仅 rootful socket、无 `SANDBOX_E2E_TOKEN`、`WITH_DOCKER_CLI` 默认 false；compose 静态护栏 6 passed，gated 用例按 env skip）。不写成完成。
- **残余**：M87.1 平台 self-scan 复验 blocked（12-25 run `68aad6c2d98019fe` 仍 `pnpm lint` exit 1，缺完整 stderr / 可复现容器）；M87.3 rootless blocked；均登记 `backlog.md`「M87 归档残余（2026-12-25 登记）」。候选 B 保持待确认、候选 D 未授权；issue #331 维持既有待人工验收跟踪。
- **审计 / 推送**：M87 原子执行与根因修复 Review Gate 证据见 `artifacts/review-gate/2026-12-21-m87-*.md`、`2026-12-22-self-scan-lint-root-cause.md`；本批归档 Review Gate 见 `artifacts/review-gate/2026-12-25-m87-archive.md`。M87 原子提交均已包含于 `origin/master`；归档提交按授权推送并监控 CI。

逐原子任务、验收与执行记录见 [todo 归档分片](todo-archive-phases-m87.md)；归档批次记录见 [archive-log](archive-log.md)。
