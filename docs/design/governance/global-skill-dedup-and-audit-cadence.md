# 全局技能去重与审计节奏落地（2026-12-05）

> **来源**：[dependfix #305](https://github.com/dependfix/dependfix/issues/305)（全局技能去重）与 [#304](https://github.com/dependfix/dependfix/issues/304)（审计节奏与触发），上游 `CaoMeiYouRen/cmyr-skills-agents@8821168`。
> **所有者确认（2026-12-05）**：① `tier=important` + `externalExposure=public-web`；② 发版 UI 门禁按「仅 UI 改动命中」收窄；③ 授权修改 `AGENTS.md` 与新增 `.ai/overrides`；④ 暂不同步 Claude 全局目录。

## 1. 决策

| 提案 | 结论 | 采纳 | 跳过 / 调整 |
|:--|:--|:--|:--|
| #305 | 部分采纳 | 删除本地 `security-guardian`；增加两个 `.ai/overrides/skills/*.md`；改 agent / skill 引用；AI 治理规范增加全局 canonical 层；机检禁止本地重复 | `check-global-skills` 不进 CI 阻断；版本不设 CI 硬门禁；不保留回退分支；不同步 `~/.claude/skills` |
| #304 | 部分采纳 | `important + public-web`；周 / 月节奏；审计台账；到期提醒 workflow；UI 发版门禁按改动面收窄 | 不做每次发版无条件全量 UI 审计；390 基线由 M75.2 承接；不新增第二套扫描；`security-auto-fix` 的去留单独处理 |

## 2. 文件映射

| 关注点 | 落点 |
|:--|:--|
| 全局技能参数与加载顺序 | [AGENTS.md](../../../AGENTS.md)「全局技能与项目覆盖层」+ [AI 资产治理 §7](../../standards/ai-governance.md) |
| 项目差异 | `.ai/overrides/skills/security-guardian.md` / `ui-validator.md` |
| 审计参数 | [AGENTS.md](../../../AGENTS.md)「审计策略」 |
| 审计规则 | [docs/standards/audit.md](../../standards/audit.md) |
| 证据 | [audit-ledger.md](./audit-ledger.md) |
| 机检 | `scripts/check-ai-governance.mjs`（规则 7）、`scripts/check-audit-cadence.mjs`、`scripts/check-release-audit.mjs`、`scripts/check-global-skills.mjs` |
| 调度 | `.github/workflows/audit-cadence.yml` |
| 发版 | `release.yml` 的 `Check release audit evidence (UI)`（本地发布前手动跑同一命令） |

## 3. 关键口径

- **全局技能**：正文只在上游维护；项目只保留差异。仓库内 `.claude/`、`.agents/`、`.opencode/` 仍是 `.github/` 的符号链接。
- **UI 改动判定**：`apps/platform/app/**`、`apps/platform/tests/visual/**`、`apps/platform/public/**`（不含 `package.json` 的版本号变更）。命中才要求台账 `pass` 记录，未命中不阻断。
- **审计到期**：`lastAudit` 取台账最新记录日期、`nextAudit` 由 `securityCadence` 推导；逾期由周任务失败并开 issue。不接入 Test / `DOC_GATES`，避免审计逾期阻塞日常 PR。
- **安全门禁**：沿用 §5.9，不因本批改动放宽 critical / high 口径。

### 3.1 审计状态推导（2026-12-11）

- **问题**：`lastAudit` / `nextAudit` 同时存在于 AGENTS 与台账时，任何专项审计追加台账行都会让两者失配（`check:audit-cadence` exit 1），且每次都要改核心保护文件 `AGENTS.md`。
- **决策**：`lastAudit` = 台账最新记录日期；`nextAudit` = `lastAudit` + `securityCadence`（weekly +7 天 / monthly 自然月、月末收敛）；`AGENTS.md` 只保留台账链接，不再存储状态。
- **不做什么**：不引入手工 `nextAudit` 覆盖；不新增状态文件；不把专项审计日期与周节奏解耦。
- **验收**：台账最新记录 2026-12-11 → `check:audit-cadence` 输出 `nextAudit=2026-12-18`；单测覆盖 weekly / monthly / 跨年 / 月末 / 台账无记录 / 逾期 / 台账缺失；`check:release-audit` 仍按台账 `ui`/`both` 判定。
- **风险**：台账最新记录可能是 UI 或 security 任一范围，`nextAudit` 以整体最近一次审计为起点（与旧 `lastAudit` 语义一致）；手工提前 / 延后审计通过追加台账记录表达。

## 4. 验证

- `pnpm run check:ai-governance`：7 条规则通过，本地无同名技能，override 与 `upstream` 合法。
- `pnpm run check:audit-cadence`：AGENTS 表字段齐全、台账最新记录即 `lastAudit`、`nextAudit` 由 `securityCadence` 推导且未逾期。
- `pnpm run check:release-audit`：无 UI 改动 / 有 `pass` 记录通过；有 UI 改动且缺记录阻断。
- `pnpm run check:global-skills`：本机全局目录缺失只告警。
- 定向 vitest、`lint:md:check`、`check:docs`、`typecheck`、`build` 按改动面执行。

## 5. 回滚

- 删除的本地 `security-guardian` 可从 git 历史恢复；override 保留项目差异，回滚不丢内容。
- 审计节奏回滚：移除 AGENTS 表、`audit-cadence` workflow 与 `release.yml` 的 UI 门禁步骤；已产生的台账记录不回改。
- 发版门禁回滚：删除 `Check release audit evidence (UI)` 步骤与 `release:publish` 同源调用，保留安全门禁。
