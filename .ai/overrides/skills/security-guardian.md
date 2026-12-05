---
name: security-guardian
upstream: CaoMeiYouRen/cmyr-skills-agents@8821168
scope: project
---

# security-guardian 项目覆盖

> 仅写项目差异；通用流程、四类任务路由与 `references/` 以全局 canonical 技能为准。
> 加载优先级：会话 > 本文件 > 全局核心。

## 项目边界

- 审计对象：`packages/*`、`apps/platform`、`.github/workflows`、`scripts/*.mjs`。
- 执行面：平台以 root 容器运行目标仓库命令，按 [安全规范 §5.3](../../../docs/standards/security.md) 的十三条基线核验；新增执行后端先做威胁建模。
- 告警面：Dependabot + Code Scanning；批量依赖修复走 `dependfix-remediator`，本技能只做研判、告警撰写与修复复验（全局 B/C/D 路由）。

## 项目命令

- 依赖阻断：`pnpm audit --prod --audit-level=moderate --ignore-registry-errors --registry=https://registry.npmjs.org`
- 发布告警门禁：`pnpm run check:release-security`
- 周回归：`pnpm run regression:weekly`
- 审计到期：`pnpm run check:audit-cadence`

## 项目供应链规则

- 引入新依赖、MCP server 或外部技能时，按 [安全规范 §5.2](../../../docs/standards/security.md) 核验来源、钉版本与锁文件；AI 推荐的包先查官方 registry，不假设存在。
- 外部技能 / agent 先核对来源仓库与维护组织，不因文档语气可信就放行。
- 依赖告警的豁免只能落 `.github/release-security-exemptions.json`（§5.9）；AI 不得自行登记，critical 不得豁免。

## 项目审计参数

- 等级、周期、证据与发版门禁以 [AGENTS.md](../../../AGENTS.md)「审计策略」与 [审计规范](../../../docs/standards/audit.md) 为准。
- 证据台账：`docs/design/governance/audit-ledger.md`；原始工件落 gitignored `artifacts/`。
- 安全敏感改动（登录、会话、权限、输入、写入、密钥、外部请求、执行参数）必须产出专项审计摘要，并与发布门禁互补。
