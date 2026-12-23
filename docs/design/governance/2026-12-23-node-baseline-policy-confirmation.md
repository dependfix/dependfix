# Node 运行时安全基线策略确认（2026-12-23）

> **状态**：用户 2026-12-23 确认保留现行 Node 26.15 安全基线；本记录仅留痕策略决定，不改变运行配置、依赖、CI 或发布产物。
>
> **来源**：2026-12-23 项目现代化只读审计（dependfix 评级 P1「现代」）的待决策 #1 / P1 动作「dependfix 的 26.15 固定策略确认」。

## 1. 决定

- **用户裁定（2026-12-23）**：保留现行 26.15 Node 安全基线，维持 `engines.node = ^22.24.0 || ^24.24.0 || ^26.15.0`、CI / Action 固定 `26.15.0`、Docker 基座 `26.15.0` digest，以及与之对齐的 README / 文档 / 门禁。
- **依据**：现行基线与 2026-12-07 Node.js 安全公告对齐（22.24.0 / 24.24.0 / 26.15.0，20.x 已 EOL）；六处 `package.json` engines、workflow / `action.yml` Node 版本、Docker 基座、README 徽章、用户文档与构建期 `apps/platform/docker/check-node-version.mjs` 门禁同源，见 [技术栈](../../guide/tech-stack.md) 与 [M82 设计稿](./docs-readability-and-support-m82.md)。
- **后续变更条件**：后续出现明确的安全公告或生态基线调整需求时再评估变更；届时按既有支持面变更与破坏性提交流程同步 engines / CI / Action / Docker / README / 文档 / 门禁，不在无明确调整需求时单方面放宽或收窄基线。

## 2. 现状核对（2026-12-23）

- 根 `package.json` 与 `packages/{cli,engine,mcp,skills}/package.json`、`apps/platform/package.json` 共 6 处 engines 完全一致：`^22.24.0 || ^24.24.0 || ^26.15.0`。
- `.github/workflows/*.yml` 共 13 处 `node-version: "26.15.0"`；连同根 `action.yml`（1 处）合计 14 处。
- `apps/platform/Dockerfile:35` 基础镜像固定 `docker.io/caomeiyouren/alpine-nodejs:26.15.0-alpine3.23@sha256:4da10ccce52e4d165453d4366e957a512e292d3d55c81bcbe3c82de05c0440d7`（digest 固定，非 `:latest`）。
- README 徽章与用户文档（快速开始 / CLI / 技术栈 / 平台 / report-only / fix-and-pr 等）声明的 Node 支持范围与 `engines` 一致；`scripts/check-node-engines.test.mjs` 守护声明一致性与 CI 版本范围。

## 3. 影响与验证

- 本记录为纯文档登记；不改 `package.json` / `pnpm-lock.yaml` / workflow / Dockerfile，不触发发布或依赖升级。
- 文档门禁与独立文档 Review Gate 结果记录于本地验证日志与 `artifacts/review-gate/` 工件（gitignored，不随提交入库）。
