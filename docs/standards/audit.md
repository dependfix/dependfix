# 安全与 UI 审计规范（audit）

> 参数（tier / externalExposure / 周期 / 责任人 / 证据路径）单点声明于 [AGENTS.md 审计策略](../../AGENTS.md#审计策略)；审计状态（最近审计 / 下次到期）由 [审计台账](../design/governance/audit-ledger.md) 最新记录日期与 `securityCadence` 推导，不单独存储。上游政策语义见 `CaoMeiYouRen/cmyr-skills-agents` 的 `standards/audit-cadence.md`。本文定义项目触发、深度、证据与门禁，不重复周期数值。
> 机检：`pnpm run check:audit-cadence`（每周 workflow）与 `pnpm run check:release-audit`（发布前）。

## 1. 等级与节奏

- 本项目 `tier=important`、`externalExposure=public-web`（2026-12-05 所有者确认，未降级）。
- 安全：每周至少一次 quick / standard 巡检，每月至少一次 deep；安全敏感改动、告警、外部暴露变化、安全修复落地时追加专项审计。
- UI：每周至少一次 quick，每月至少一次 deep，每次发版前按改动面至少 standard。
- 周期是最低要求；blocker 不得标记为 deferred。

## 2. 安全审计触发

- 登录、会话、权限、角色、租户边界、输入校验、数据写入、文件访问、外部请求、密钥、日志脱敏、安全配置改动。
- Dependabot / Code Scanning / 安全公告出现或状态变化。
- 外部访问面变化（公开路由、端口、第三方回调、上传、SSRF 面）。
- 安全修复落地后的复验（按全局 `security-guardian` D 类）。
- 发布包含上述改动。

## 3. UI 审计触发与深度

| 改动面 | 最低深度 |
|:--|:--|
| 单组件、局部样式、纯 token | quick |
| 页面、表单、表格、响应式、浮层 | standard |
| 排版、布局、i18n、主题、跨路由、设计系统 | deep |

- 新建或修改页面、组件、布局、表单、浮层、表格、导航；改排版、间距、对齐、截断、响应式、暗色、i18n、动效、组件语义；改设计 token、组件库、主题、字体、图标；每次发版前。
- 纯像素回归（`toHaveScreenshot`）只证明未漂移，不算 UI 审计。

## 4. 证据与台账

- 原始截图、日志、trace 落 gitignored `artifacts/`；提交精简摘要。
- 摘要台账：[审计台账](../design/governance/audit-ledger.md)，表头固定为 `日期 / 范围 / 深度 / 结论 / blocker / 证据 / 备注`。
- `范围` 取 `security` / `ui` / `both`；`深度` 取 `quick` / `standard` / `deep`；`结论` 取 `pass` / `reject`；`blocker` 为非负整数。
- 大审计另立治理文档，台账行只保留指针；blocker 必须 `verified` 后才可改 `pass`。
- findings 状态同步 todo / backlog；未同步视为未闭环。

## 5. 发版门禁

- 安全：沿用 [安全规范 §5.9](./security.md)，critical 不得豁免、high 需台账，fail-closed。
- UI：`pnpm run check:release-audit`。仅当自上一个 `v*` tag 起命中 `apps/platform/app/**`、`apps/platform/tests/visual/**` 或 `apps/platform/public/**` 时，要求台账存在日期不早于该 tag 的 `ui` / `both` 记录，且 `结论=pass`、`blocker=0`；否则阻断。`apps/platform/package.json` 的版本号变更不参与判定（每轮发布都会改）。
- 无 UI 改动、无历史 tag 或无法解析 git 状态时不阻断（输出 warning），不得据此声称已审计。
- 发布链路在 `Auto version` 之前执行，避免版本已提升才发现缺证据。

## 6. 调度与到期

- `.github/workflows/audit-cadence.yml`：每周一 UTC 01:00 + `workflow_dispatch`。
- 运行 `check:audit-cadence`：解析 AGENTS 策略表与台账，字段缺失、台账无记录或 `nextAudit`（台账最新记录 + `securityCadence`）逾期时 exit 1，并创建或更新标题含「审计到期提醒」的 issue。
- 到期检查不接入 Test / `DOC_GATES`：审计逾期不应阻断日常 PR 合并；由周任务与发布门禁负责。

## 7. 机检

- `check:audit-cadence`：字段齐全、ISO 日期、`important` 必须每周、`evidencePath` 存在、台账有记录、`lastAudit` = 台账最新记录日期、`nextAudit` = `lastAudit` + `securityCadence` 且未逾期、`normal + 外部暴露` 必须有降级字段。
- `check:release-audit`：UI 改动命中与台账 `pass` 判定。
- 两个脚本均为纯函数 + CLI 入口守卫，单测覆盖通过 / 失败形态。

## 8. 边界

- 本文不定义具体页面清单、视口矩阵或命令；这些在 `.ai/overrides/skills/ui-validator.md` 与平台规范中。
- 不替代 A 阶段 `code-auditor` 的逐改动审查；周期审计是补充，不是放行替代。
- 不新增第二套依赖 / 运行时扫描；复用 `regression:weekly`、`runtime-surface-weekly` 与 §5.9。
- 审计证据不得包含密钥、token、用户隐私数据。
