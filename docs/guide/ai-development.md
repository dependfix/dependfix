# AI 协同开发指南

本指南介绍如何利用 AI 智能体参与 dependfix 项目开发。

## 1. Agent-First 使用方法

本项目默认采用 Agent-First 方式：用户直接把目标交给 Agent，由 Agent 判断是否需要调用 Skills 完成。

具体定义参考 `AGENTS.md`，执行口径参考 [AI 资产治理规范](../standards/ai-governance.md)。

## 2. 规则来源层次

| 层级 | 文件 | 作用 |
|------|------|------|
| L0 | `AGENTS.md` | 项目级 AI 行为准则、安全红线 |
| L1 | `docs/standards/*.md` | 专项规范（开发、测试、文档、安全等） |
| L2 | `docs/design/modules/*.md` + `docs/design/governance/*.md` | 模块设计 / 专项设计与治理 |
| L3 | 平台适配文件 | 工具差异、目录发现 |

冲突顺序：L0 > L1 > L2 > L3。

## 3. 常用 Skills

| 任务类型 | 推荐 Skill |
|----------|-----------|
| 需求澄清 | requirement-analyst |
| 代码审查 | code-reviewer |
| 上下文扫描 | context-analyzer |
| 全流程编排 | full-stack-master |
| 提交代码 | conventional-committer |
| 文档同步 | documentation-specialist |
| 质量检查 | quality-guardian |
| 安全审计 | security-guardian |
| 技术方案 | technical-architect |
| 编写测试 | test-engineer |

> `security-guardian` / `ui-validator` 使用全局 canonical 技能；项目差异见 `.ai/overrides/skills/`，不要在本仓库复制同名技能。本地可用 `pnpm run check:global-skills` 检查全局目录（缺失只告警）。

## 4. PDTFC+ 工作流

1. **Plan**: 先核对事项是否属于 `todo.md` 当前范围；新需求默认走「评估 → backlog」，不自动升级为阶段条目。
2. **Do**: 先出受影响文件清单和修改范围；实现后跑定向验证并记录证据。
3. **Audit**: 加载项目内 `code-reviewer` skill，由 Code Auditor 独立审查 diff 与证据；未放行不得进入 V/T/F。
4. **Validate**: 检查 lint、typecheck、测试证据，不接受"已验证"的口头结论。
5. **Test**: 按改动影响补定向测试；命中全量条件时执行全量。
6. **Finish**: 通过 `conventional-committer` 提交；同步 `todo.md`、设计文档与文档治理记录（见 [文档治理执行规范](../design/governance/doc-governance.md)）。

## 5. 给开发者的建议

- **清晰定义意图**: 需求模糊时，让 AI 先进行需求采访。
- **信任但核实**: 架构选择由你把控，审查 Do 阶段产物后再进入 Commit。
- **搜索优先**: 同一方案连续失败 ≥ 2 次或遇到不熟悉技术时，先搜索一手信息再继续。
- **单一主责**: 决策、写入和 Review 结论保持单一主责，避免多人同时改同一份文件。

### 5.1 能力怀疑时优先实测

**规则**：不确定本机能不能跑时先实测再判断（不要猜测"本机跑不了"）。AI 训练数据可能过期（环境半年前后可能完全变化）。

**常见怀疑点的实测命令**：

| 怀疑点 | 实测命令 |
|:--|:--|
| 本机 e2e 跑不了 | `cd apps/platform && pnpm exec playwright test <file>` |
| build 失败 | `pnpm --filter @dependfix/platform build` |
| playwright 没装 | `pnpm ls @playwright/test` + `ls ~/.cache/ms-playwright/` |
| typecheck 失败 | `pnpm --filter @dependfix/<pkg> typecheck` |
| 本地 lint 缺依赖 | `pnpm --filter @dependfix/<pkg> lint` |

**判定准则**：除非实测报错 + 有具体错误信息，否则不放弃本地路径。

## 6. 相关文档

- [AI 资产治理规范](../standards/ai-governance.md)
- [文档治理执行规范](../design/governance/doc-governance.md)
- [外部 Skills 准入清单](../standards/external-skills-intake.md)
- [开发规范](../standards/development.md)
