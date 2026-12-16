# 只读扫描（report-only）

> **本页解决什么**：在不修改目标仓库任何文件的前提下拉取依赖 / 代码扫描告警，生成可审计报告。**适合谁**：第一次评估仓库风险、需要定期巡检或给安全团队出报告的人。需要自动修复见 [修复并提 PR](./fix-and-pr.md)；接进 CI 见 [GitHub Action 使用](./github-action.md)。

## 前置条件

- Node.js `^22.24.0 || ^24.24.0 || ^26.15.0`（低于该版本存在未修复的高危漏洞；20.x 已停止维护）与 pnpm（推荐最新稳定版）
- GitHub Token：默认 `github-dependabot` 数据源需要 `security-events: read`（Dependabot alerts 实际需 `Dependabot alerts: read` 的 fine-grained PAT；Action 内置 `GITHUB_TOKEN` 读取该 API 恒 403）；启用 `--code-scanning` 或 `--code-quality` 时按数据源补齐对应只读权限
- 没有 token 时可在目标仓库目录用 `--alerts-source pnpm-audit` 扫描本地 lockfile（仅本模式与 `fix` 模式可用）
- Token 创建与最小权限见 [Token 配置](./token-configuration.md)

## 最短成功路径

```bash
npx dependfix report-only --repo owner/repo --github-token $GITHUB_TOKEN
```

预期结果：报告写入 `./dependfix-reports/`（Markdown + JSON 双格式）；目标仓库文件零改动。在 git 仓库内运行时 `--repo` 可自动推断。

## 步骤与预期结果

1. **在目标仓库内运行**（可省略 `--repo`）：

    ```bash
    cd /path/to/your-repo
    dependfix report-only --github-token $GITHUB_TOKEN
    ```

2. **显式指定仓库或批量列表**：

    ```bash
    dependfix report-only --repo owner/repo-a,owner/repo-b --github-token $GITHUB_TOKEN
    dependfix report-only --owner your-org --repo-include 'your-org/*' --github-token $GITHUB_TOKEN
    ```

3. **按严重级别与数量收敛报告**：

    ```bash
    dependfix report-only --repo owner/repo --severity-threshold high --max-alerts-per-repository 20 --github-token $GITHUB_TOKEN
    ```

4. **无 token 回退**（仅本模式与 `fix`）：在目标仓库目录用本地 lockfile 扫描，不要求 `GITHUB_TOKEN` 与 git remote：

    ```bash
    dependfix report-only --alerts-source pnpm-audit
    ```

5. **查看报告**：打开 `dependfix-reports/` 下最新的 `dependfix-report-*.md` / `.json`，或按仓库查看归档 `dependfix-reports/{YYYY-MM}/{runId}/`。需要历史摘要时运行 `dependfix --history owner/repo`。

6. **接进 CI 定时巡检**：在 workflow 中设置 `mode: report-only`，示例见 [GitHub Action 使用](./github-action.md)。

预期结果：每条告警含严重级别、来源、当前 / 目标版本与结论；报告同时写入趋势索引 `dependfix-reports/index.json`。

## 验证

- `ls dependfix-reports/ | tail` 能看到新生成的 Markdown / JSON 文件
- JSON 报告含 `exitCode` 与仓库级告警 / 修复计数
- `git status --short` 在工作区仓库中无新增改动（本模式不写入目标仓库）
- 需要机器读取时用 `--result-json <path>` 输出 `{exitCode, result}`

## 失败与修复

| 症状 | 原因 | 处置 |
|:--|:--|:--|
| 401 / 403 | Token 无效或缺少 `security-events: read`；用 `GITHUB_TOKEN` 读 Dependabot alerts 恒 403 | 换有效 token；Dependabot alerts 配置仅 `Dependabot alerts: read` 的 fine-grained PAT（`--alerts-token`） |
| 无法读取 Dependabot alerts 且没有 PAT | 权限模型限制 | 改用 `--alerts-source pnpm-audit` |
| `--repo` 推断失败 | 不在 git 仓库内或没有 remote | 显式传 `--repo owner/repo` |
| `--owner` 结果为空 | Token 可见范围不足或过滤条件过严 | 检查 token 与 topic / include / exclude 条件，或改用 `--repo` 列表 |
| 限流 429 | GitHub API 配额 | 用 `--max-retries` / `--max-backoff-ms` 调整退避，或减少单次仓库数 |
| 报告缺告警 | 严重级别阈值过高或仓库无开放告警 | 检查 `--severity-threshold`（默认 `high`）与仓库告警状态 |

## 为什么

- **只读保证**：`report-only` 不升级依赖、不提交、不创建分支或 PR；适合先评估再决定是否修复。
- **双来源可切换**：`github-dependabot` 读 GitHub 官方告警；`pnpm-audit` 在无 token 或无权限时扫描本地 lockfile，代价是不支持跨仓库与 PR 投递。
- **稳定输出**：报告按 run 归档并维护 `index.json`，可作为后续修复与通知的输入。
- **最小权限**：只读权限即可完成巡检，避免为扫描授予写权限。

## 下一步

- 自动修复并开 PR：[修复并提 PR](./fix-and-pr.md)
- 权限与 CI 接入：[Token 配置](./token-configuration.md) / [GitHub Action 使用](./github-action.md)
- 全部命令与参数：[CLI 使用](./cli.md)
- 平台与隔离执行：[平台使用](./platform.md) / [沙箱执行](./sandbox.md)
