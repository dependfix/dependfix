# 快速开始

> **本页解决什么**：十分钟内完成第一次告警扫描，并知道下一步该看哪一页。**适合谁**：第一次接触 dependfix、想在本地验证效果的人。接进 CI 见 [GitHub Action 使用](./github-action.md)；全部命令见 [CLI 使用](./cli.md)。

## 前置条件

- Node.js `^22.24.0 || ^24.24.0 || ^26.15.0`（低于该版本存在未修复的高危漏洞；20.x 已停止维护）
- pnpm（推荐最新稳定版）
- GitHub Token：`report-only` / `fix` 需 `security-events: read`；`fix-and-pr` 另需 `contents: write` + `pull-requests: write`
- 暂时没有 token 也可以试：加 `--alerts-source pnpm-audit` 直接扫描本地 lockfile

## 最短成功路径

```bash
npx dependfix report-only --repo owner/repo --github-token $GITHUB_TOKEN
```

预期结果：报告写入 `./dependfix-reports/`（Markdown + JSON 双格式）。在 git 仓库内运行时 `--repo` 可自动推断。

## 步骤与预期结果

1. **只读扫描**：上面命令即 `report-only`，按严重级别列出告警，不修改任何文件。
2. **本地修复**：`dependfix fix --repo owner/repo --github-token $GITHUB_TOKEN --severity-threshold high` 升级依赖并执行安装 / lint / 构建 / 类型检查 / 测试，失败自动回滚；默认不提交。
3. **修复并开 PR**：`dependfix fix-and-pr --repo owner/repo --github-token $GITHUB_TOKEN` 创建 `dependfix/auto-fix-*` 分支、提交、推送并开 PR；同一修复内容重复运行不会重复开 PR。
4. **接进 CI**：用 `uses: dependfix/dependfix@v1.1.0` 配置 GitHub Actions，输入与输出见 [GitHub Action 使用](./github-action.md)。
5. **批量仓库**：`--owner your-org` 自动发现仓库，用 `--repo-include` / `--repo-exclude` / `--repo-topics` 限定范围。

## 验证

- 报告目录出现新文件：`ls dependfix-reports/ | tail`
- JSON 报告含告警与修复计数；修复模式额外确认工作区 diff
- 开 PR 模式确认分支与 PR 已创建

## 失败与修复

| 症状 | 处置 |
|:--|:--|
| 401 / 403 | 检查 token 与权限；Dependabot alerts 需仅 `Dependabot alerts: read` 的 fine-grained PAT |
| 无法读 Dependabot alerts | 改用 `--alerts-source pnpm-audit`（仅 report-only / fix） |
| `--repo` 推断失败 | 显式传 `--repo owner/repo` |
| 修复后验证失败 | 查看报告中的失败原因；必要时用 `--rollback-granularity repo` 逃生 |
| 限流 429 | 用 `--max-retries` 与 `--max-backoff-ms` 调整退避 |

## 安全注意事项

- **本地执行不可信代码**：fix / fix-and-pr 会在本机执行目标仓库的依赖脚本，恶意脚本可读取 shell 环境变量（`GITHUB_TOKEN`、`DEPENDFIX_AI_API_KEY` 等）。建议在专用容器 / VM / CI runner 运行，或确认仓库与依赖来源可信；已确认风险可设 `DEPENDFIX_SUPPRESS_LOCAL_EXECUTION_WARNING=1` 抑制启动警告。
- **token 最小权限**：不要使用全量 scope 的 PAT；owner 模式扫描范围即信任边界。
- **需要更强隔离**：用平台 + 沙箱执行（独立 rootless 容器），见 [沙箱执行](./sandbox.md)。
- **平台部署**：默认拉取已发布镜像；勿挂载 `docker.sock`、勿授予特权；`AUTH_SECRET` / `NUXT_ENCRYPTION_KEY` 使用强随机值。

## 下一步

- 全部命令与参数：[CLI 使用](./cli.md)
- 接入 CI：[GitHub Action 使用](./github-action.md)
- 平台与隔离执行：[平台使用](./platform.md) / [沙箱执行](./sandbox.md)
- 配置与 token 权限：[配置说明](./configuration.md)
