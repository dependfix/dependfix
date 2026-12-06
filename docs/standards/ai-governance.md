# AI 资产治理规范

本文档定义项目内 Skills / Agents 资产的分层、命名、生命周期与清理规则。

## 1. 权责边界

1. **项目级规则来源**: `AGENTS.md` 负责定义项目级角色矩阵、冲突顺序与安全红线。
2. **治理规范职责**: 本文负责定义 Skills / Agents 的目录边界、命名、生命周期与清理口径。
3. **平台适配文件**: `.claude/`、`.cursor/` 等入口文件只负责平台差异，不得重写项目级规则。

## 2. 资产分层

### 2.1 项目内部维护资产

以下定义属于项目内部维护资产，由仓库负责版本控制：

- `.github/agents/*.agent.md`
- `.github/skills/<skill-name>/SKILL.md`
- `.github/skills/<skill-name>/references/`
- `.github/skills/<skill-name>/scripts/`

约束：
1. `.github/` 是主定义目录。
2. 任何内部定义调整都必须先改主定义。
3. 内部维护的 skill 须在 frontmatter 中声明 `metadata.internal: true`。

### 2.2 平台副本同步机制

`.claude/agents`、`.claude/skills`、`.agents/skills`、`.opencode/agents` 均是由 [scripts/setup/setup-ai.mjs](../../scripts/setup/setup-ai.mjs) 创建的指向 `.github/agents`、`.github/skills` 的符号链接（junction），**不是独立副本**：

- **审查/审计范围**：只审查 `.github/agents`、`.github/skills` 源目录即可，平台副本无需逐个审查（改源目录即全平台生效）。
- **同步命令**：新增工作树或平台目录缺失时运行 `node scripts/setup/setup-ai.mjs` 重建符号链接。
- **禁止**：直接修改 `.claude/`、`.agents/`、`.opencode/` 下的 agent / skill 文件（它们是符号链接，改源目录才是正确入口）。

### 2.3 外部平台提供资产

编辑器或扩展自带的外部 skill 只作为参考来源或调用入口，不纳入项目内部库存，不镜像到 `.github/`。

## 3. 命名规范

### 3.1 Skills
- 目录名使用 `kebab-case`，与 `SKILL.md` frontmatter `name` 一致。
- frontmatter `description` 必填且非空（触发面核心，缺失即无法被发现）。
- `references/` 存放清单、模板、示例。
- `scripts/` 存放该 skill 独占的辅助脚本。

### 3.2 Agents
- 文件名使用 `kebab-case.agent.md`。
- `description` 必须能成为真实触发面。

## 4. 生命周期

| 状态 | 含义 |
|------|------|
| `proposed` | 已有需求或方案，尚未成为正式资产 |
| `active` | 正式在库并纳入治理检查 |
| `deprecated` | 仍存在但不再推荐扩写，须写明替代方案和移除条件 |
| `removed` | 已从主定义清除，同步清理入口引用 |

## 5. 清理触发条件

- 无引用定义长期保留
- 职责高度重叠的重复 skill / agent
- 外部模板被直接复制进仓库后未项目化改造
- `description`、frontmatter、链接导致发现失败

## 6. 机检入口

`pnpm run check:ai-governance`（`scripts/check-ai-governance.mjs`）覆盖本规范的可机检项：① skill frontmatter 必填字段（`description` / `metadata.internal`）；② skill 目录名 kebab-case 且与 `name` 一致；③ agent 文件名 kebab-case 与必填字段；④ `references/` 文件被 SKILL.md 或其一跳可达的 references 索引引用；⑤ skill / agent 文档相对链接 file-dead；⑥ 平台副本符号链接指向（缺失或非链接只给 warning）；⑦ 全局 canonical 技能不得在 `.github/skills/` 下本地 vendor，`.ai/overrides/skills/<name>.md` 必须存在且 frontmatter 含 `name` / `upstream` / `scope: project`。出处为 §2.1 / §2.2 / §3 / §5 / §7 的相关项。

已接入 `DOC_GATES` 与 Test job；Test 内为 workflow 级阻断信号（仓库未配置 required status checks），与其它静态检查同口径。规则条数以脚本 `RULE_COUNT` 为准，本节只做枚举概述。

## 7. 全局 canonical 技能与项目覆盖层

`security-guardian` / `ui-validator` 等跨项目通用技能只在上游 `CaoMeiYouRen/cmyr-skills-agents` 维护正文；项目不 vendor 同名目录，只保留差异：

1. **覆盖文件**：`.ai/overrides/skills/<name>.md`，frontmatter 必含 `name`、`upstream`（`<owner>/<repo>@<commit>`）、`scope: project`；正文只写项目差异，不抄通用流程。
2. **加载优先级**：会话 > 项目覆盖 > 全局核心；**全局 canonical 技能**按裸名引用（如 `security-guardian`），**项目内自维护 skill** 写相对路径链接（`.github/skills/<name>/SKILL.md`），两者不混用。
3. **禁止**：新增「必须使用本地版本 / 禁止引用全局同名 skill」规则。
4. **本地 preflight**：`pnpm run check:global-skills`（缺失只告警，`--strict` 退出 1）；CI 不校验全局目录（runner 无全局技能），只校验仓库内状态。
5. **版本钉定**：期望上游 commit 记录在 override 的 `upstream` 字段；漂移由本地 preflight 提示，不进入 CI 硬门禁。
6. **机检**：`pnpm run check:ai-governance` 规则 7 禁止 `.github/skills/` 下出现同名目录，并校验 override 存在、frontmatter 与 `upstream` 钉定。

### 7.1 全局目录

`~/.copilot/skills`、`~/.claude/skills`、`~/.config/opencode/skills` 是各 agent 的全局发现目录；安装 / 覆盖必须由用户明确授权（`--install`），项目不自动写入用户主目录。仓库内 `.claude/`、`.agents/`、`.opencode/` 副本仍按 §2.2 作为符号链接。

## 8. 相关文档

- [外部 Skills 准入清单](./external-skills-intake.md)
- [AI 协同开发指南](../guide/ai-development.md)
