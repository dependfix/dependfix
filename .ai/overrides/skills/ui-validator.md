---
name: ui-validator
upstream: CaoMeiYouRen/cmyr-skills-agents@8821168
scope: project
---

# ui-validator 项目覆盖

> 仅写项目差异；审计流程、深度映射与报告模板以全局 canonical 技能及其 `references/` 为准。
> 加载优先级：会话 > 本文件 > 全局核心。

## 审计对象

- `apps/platform`（Nuxt 4 + Vue 3 `<script setup>` + SCSS/BEM + caomei-ui）。
- 页面：dashboard / repos / scans / alerts / pr-checks / env-events / schedules / notifications / batch-runs / credentials / api-keys / users / settings + login / register。
- 浮层：导入仓库（760）、API 密钥创建（440）、告警运行抽屉（560）等；宽度以 `--caomei-dialog-width` / `--caomei-drawer-size` 为准。

## 运行与数据

- 构建产物启动：`node .output/server/index.mjs`，端口 3201；`DATABASE_SYNCHRONIZE=true`、`NUXT_QUEUE_ENABLED=false`。
- fixtures：`apps/platform/tests/visual/helpers/fixtures.ts` 的 `VISUAL_FIXTURES`，经 `POST /api/e2e/fixtures` 注入；令牌见 `NUXT_E2E_FIXTURES_TOKEN`。
- 浏览器：Chrome DevTools MCP，`deviceScaleFactor=1`、`reducedMotion=reduce`。

## 视口与基线

- 审计视口：320 / 360 / 390 / 430 / 480 / 520 / 560 / 600 / 640 / 700 / 768 / 1024 / 1280 / 1366 / 1440。
- 视觉回归当前只有 1440×900；390 基线由 M75.2 承接，未落地前不得当作已有守卫。
- 320 / 390 / 768 必须断言 `documentElement.scrollWidth === clientWidth`；浮层完整落在视口内。

## 项目口径

- 亮 / 暗主题、zh-CN / en-US 都要覆盖；对比度按「token × 实际 surface」计算（正文 ≥ 4.5，大字 / 图形 ≥ 3）。
- 纯像素回归（`toHaveScreenshot`）不算 UI 审计；交互、可用性、语义与无障碍由本技能负责。
- 证据：截图留 gitignored `artifacts/`；提交精简摘要到 `docs/design/governance/audit-ledger.md` 或专项治理文档。
- 发现分三级：blocker / warning / suggest；blocker 阻断发版并必须 `verified`，warning 可登记，suggest 入 backlog。
