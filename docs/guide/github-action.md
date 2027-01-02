# GitHub Action 使用

> **本页解决什么**：把 dependfix 接进 GitHub Actions，按计划或手动触发自动扫描、修复并创建 PR。**适合谁**：想让安全告警修复持续运行、不想维护运行环境的团队。本地一次性运行见 [CLI 使用](./cli.md)。

## 前置条件

- 目标仓库可写（创建分支与 PR）
- `dependabot-alerts-token`：仅 `Dependabot alerts: read` 的 fine-grained PAT（`GITHUB_TOKEN` 读取 Dependabot alerts 恒 403）
- workflow `permissions` 包含 `contents: write`、`pull-requests: write`、`security-events: read`；使用基线红 issue 载体时另需 `issues: write`
- 建议把 `secrets.GH_PAT` 配成上述细粒度 token（GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens → Repository permissions → Dependabot alerts: Read-only）

## 最短成功路径

在目标仓库创建 `.github/workflows/dependfix.yml`：

```yaml
name: Daily Security Scan
on:
  schedule:
    - cron: '0 6 * * *'   # 每天 UTC 6:00
  workflow_dispatch:        # 手动触发

permissions:
  contents: write          # fix-and-pr 模式需要
  pull-requests: write     # fix-and-pr 模式需要
  issues: write            # 重复 PR 自动评论 + duplicate label（比 pull-requests: write 宽）
  security-events: read

jobs:
  scan:
    runs-on: ubuntu-latest
    steps:
      - uses: dependfix/dependfix@v2.2.0
        with:
          mode: fix-and-pr
          severity-threshold: high
          github-token: ${{ secrets.GITHUB_TOKEN }}
          # GITHUB_TOKEN 无法读取 Dependabot alerts API（GitHub App-only 权限，恒 403）。
          # 需配置仅 Dependabot alerts: read 的 fine-grained PAT：
          dependabot-alerts-token: ${{ secrets.GH_PAT }}
          # 可选：同时拉取 Code Scanning alerts（需 security-events: read）
          code-scanning: true
```

推送后可在 Actions 页手动运行一次，确认生成报告 artifact 与 PR。

## 步骤与预期结果

1. **选择模式**：`mode` 默认 `fix-and-pr`（自动修复并开 PR）；只想看结果时传 `mode: report-only` 或 `dry-run: true`。
2. **配置告警源**：Dependabot 始终需要 `dependabot-alerts-token`；需要 Code Scanning 时打开 `code-scanning`。
3. **限定范围**：单仓库直接运行；多仓库可用 `owner` + `repos` 组合（见下文「多仓库建议」）。
4. **验证链**：默认验证链按仓库脚本执行；需要追加仓库 CI 独有脚本时开 `mirror-ci-scripts`，需要整链替换时用 `commands`（替换不合并，默认链条目须显式保留）。
5. **运行结束**：报告写入 workflow summary 并上传 artifact（保留 30 天）；`fix-and-pr` 模式创建或更新修复 PR。

预期结果：Actions 运行成功，summary 出现告警 / 修复 / 失败计数，仓库出现 `dependfix/auto-fix-*` 分支与对应 PR（或报告为空表示无匹配告警）。

## Action 输入参数

| 参数 | 必填 | 默认值 | 说明 |
|:-----|:----:|:------|:-----|
| `mode` | 否 | `fix-and-pr` | 运行模式：`report-only` / `fix` / `fix-and-pr` |
| `repos` | 否 | `''`（当前仓库） | 目标仓库（逗号分隔）；与 `owner` 同时给出时合并去重（显式优先） |
| `owner` | 否 | `''` | owner / org 自动发现（逗号分隔多个）。GITHUB_TOKEN 仅能访问当前仓库，owner 发现其他仓库必须用 PAT（`github-token`）；**建议为每个仓库单独配置 action** 以控制 token 权限范围 |
| `repo-topics` | 否 | `''` | 发现结果 topic 白名单（逗号分隔，AND 语义；仅影响 owner 发现结果） |
| `repo-include` | 否 | `''` | 仓库白名单 glob（逗号分隔多个，如 `owner/*`、`owner/pkg-*`；仅作用于发现结果） |
| `repo-exclude` | 否 | `''` | 仓库黑名单 glob（逗号分隔多个；显式列表与发现结果均受约束，与 include 冲突时胜出） |
| `repo-topics-exclude` | 否 | `''` | 发现结果 topic 黑名单（排除含任一指定 topic 的仓库） |
| `max-concurrency` | 否 | `1` | 多仓库并发窗口（1-16；>1 仅 `report-only` 允许——fix/fix-and-pr 共享单一工作区，配置校验拒绝并发） |
| `max-retries` | 否 | `3` | GitHub API 限流重试次数（0-10；429/rate limit 指数退避重试） |
| `severity-threshold` | 否 | `high` | 严重级别阈值 |
| `dry-run` | 否 | `false` | 试运行模式（Action 默认自动修复并提 PR；CLI 本地默认仅报告，即 report-only 下 dry-run=true） |
| `max-alerts-per-repository` | 否 | `20` | 每仓库最大告警数 |
| `cleanup-branches` | 否 | `false` | （fix-and-pr 模式）结束后将已合并的 dependfix 分支列入报告待清理清单（不自动删除） |
| `cleanup-branches-auto` | 否 | `false` | （fix-and-pr 模式）结束后自动删除已合并/已关闭的 dependfix 分支（非交互；不删有 open PR 的分支） |
| `github-token` | 是 | — | GitHub Token（commit/push/PR 等操作；Dependabot alerts 读取不可用，见下行） |
| `dependabot-alerts-token` | 否 | `''` | Dependabot alerts 专用最小权限 token（fine-grained PAT，仅 `Dependabot alerts: read`；缺省回退 `github-token`。GITHUB_TOKEN 恒 403） |
| `code-scanning` | 否 | `false` | 同时拉取 Code Scanning alerts（与 Dependabot 并行源，默认关闭；需 token 具备 `security-events: read`，GITHUB_TOKEN 默认具备） |
| `waiver-mode` | 否 | `off` | 告警豁免模式：`off`（默认，不读取豁免文件）/ `report`（读取 `.github/dependfix-waivers.json` v0.1/v0.2 只读预览，输出 waived / observedOutOfScope 等计数与明细，不剔除告警、不改修复 / PR / 通知 / 平台持久化；阶段 0 不支持 `enforce`） |
| `max-repos` | 否 | `100` | 发现规模上限：最多保留的仓库数（0 表示不限制；大 org 场景防一次性全量发现） |
| `commands` | 否 | `''` | 自定义验证命令（逗号分隔，整链替换默认链——不合并，默认链内的条目须显式保留） |
| `mirror-ci-scripts` | 否 | `false` | 把目标仓库 CI 独有脚本追加到验证链（最多 3 条、首失败即停；只校验命令形态与脚本存在性，不审计脚本体） |
| `retry-failed` | 否 | `false` | 忽略同告警尝试上限并强制再试（仅 fix-and-pr） |
| `override-lifecycle` | 否 | `false` | 安全驱动 pnpm overrides 生命周期清理（只删移除后解析结果不变的冗余条目；L2 失败整批回滚；kept 在报告中标为 Kept，不算修复） |
| `wait-pr-checks` | 否 | `false` | 创建 PR 后等待 check 终态（失败评论摘要，不改变 exit code） |
| `close-failed-pr` | 否 | `false` | check 失败且归因 self_caused 时关闭 PR 并删除分支（需同时开启 wait-pr-checks） |
| `on-baseline-red` | 否 | `skip` | 基线红（修复后仍为既有失败）时的交付降级：skip / issue / draft，不改变 exit code；安装命令超时 / OOM / 终止未确认不视为既有失败，直接阻断、不走该档位 |
| `ai` | 否 | `false` | 开启 AI breaking change 研判（需配置 `ai-api-key`；dry-run 不触发、不产生费用） |
| `ai-api-key` | 否 | `''` | AI API Key（在 workflow 中引用 `secrets.DEEPSEEK_API_KEY` 等 GitHub Secrets 传入；经环境变量传递自动打码） |
| `ai-provider` | 否 | `openai-compatible` | AI 提供商：`openai-compatible`（默认，DeepSeek 等）/ `anthropic` |
| `ai-model` | 否 | `deepseek-v4-flash` | AI 模型名 |
| `ai-base-url` | 否 | `https://api.deepseek.com` | OpenAI 兼容端点（与默认模型配套） |
| `ai-api-url` | 否 | `''` | Anthropic 兼容端点（缺省用官方端点；自托管/网关可指定） |
| `ai-trigger` | 否 | `both` | AI 触发范围：`both` / `failure` / `major` |

## Action 输出

| 输出 | 说明 |
|:-----|:-----|
| `report-artifact` | 上传的报告 artifact 名称 |

运行结束后，报告内容会写入 workflow summary，可从 `$GITHUB_STEP_SUMMARY` 查看；报告 artifact（保留 30 天）可在 Actions 运行页下载。

## 验证

- Actions 运行页显示本次运行成功，summary 含告警 / 修复 / 失败计数
- `fix-and-pr` 模式出现 `dependfix/auto-fix-*` 分支与 PR；重复运行不重复开 PR
- artifact 可下载并包含 Markdown + JSON 报告

## 失败与修复

| 症状 | 原因 | 处置 |
|:--|:--|:--|
| Dependabot 读取 403 | 用了 `GITHUB_TOKEN` | 配置 `dependabot-alerts-token`（仅 `Dependabot alerts: read`） |
| 创建 PR 403 / 无法推送 | `permissions` 缺少 `contents: write` / `pull-requests: write` | 按最短成功路径补齐权限 |
| owner 模式发现不到其他仓库 | `GITHUB_TOKEN` 只覆盖当前仓库 | 改用 PAT 作为 `github-token`，或为每个仓库单独配置 action |
| 验证链红灯但不是本次修复引起 | 仓库基线已有失败 | 用 `on-baseline-red` 选择 skip / issue / draft 降级，避免误报 |
| 安装阶段超时 / OOM | 依赖安装资源不足 | 该场景直接阻断、不走基线红降级；检查 runner 资源或拆分仓库 |
| check 失败但 PR 未关闭 | 未开 `wait-pr-checks` 或归因不是 self_caused | 同时开启 `wait-pr-checks` 与 `close-failed-pr` |
| 重复 PR / 评论噪音 | 同告警集反复运行 | 去重按内容指纹生效；可用 `retry-failed` 控制重试，必要时手工关闭陈旧 PR |

## 为什么

- **v0.2 起的默认值变更**：Action 默认 `mode` 由 `report-only` 改为 `fix-and-pr`，`dry-run` 默认由 `true` 改为 `false`。存量消费者未显式传参时行为会从「只生成报告」变成「自动开 PR」（不自动合并，可审查）。迁移时确认 `permissions` 已含写权限。
- **纯 ESM 产物**：`dependfix` / `@dependfix/core` 自 0.2.0 起只提供 ESM，CLI 与 Action 消费不受影响；编程式消费请用 `import`。
- **分支清理**：推荐在仓库设置开启 "Automatically delete head branches"，或用 `cleanup-branches-auto` 在运行结束后清理已合并 / 已关闭的 `dependfix/` 分支。
- **多仓库建议**：多仓库参数可用，但推荐单仓库独立 action——权限最小化、失败隔离；跨仓库 owner 巡检更适合本地 CLI 或组织级 PAT（见 [CLI 使用](./cli.md)）。
- **执行隔离**：Action 在 GitHub 托管的 runner 内执行目标仓库的依赖脚本；对不可信仓库建议先用 `report-only` 盘点，或改用平台沙箱（见 [沙箱执行](./sandbox.md)）。

## 下一步

- 本地命令与全部参数：[CLI 使用](./cli.md)
- 只读扫描用法：[只读扫描](./report-only.md) / 修复并提 PR：[修复并提 PR](./fix-and-pr.md)
- Token 权限与创建：[Token 配置](./token-configuration.md)
- 配置项与 token 权限映射：[配置说明](./configuration.md)
- 自托管平台：[平台使用](./platform.md)
- PR 自动合并：[PR 自动合并配置](./auto-merge.md)
