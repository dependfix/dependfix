# 修复并提 PR（fix-and-pr）

> **本页解决什么**：让 dependfix 升级有修复版本的依赖、执行安装与验证链，并在全部通过后推送分支、创建可审查的 Pull Request。**适合谁**：希望在 CLI 或 GitHub Actions 中自动产出修复 PR 的团队。只想看结果见 [只读扫描](./report-only.md)；首次运行建议先读 [快速开始](./quick-start.md)。

## 前置条件

- Node.js `^22.23.5 || ^24.22.3 || ^26.13.1`（低于该版本存在未修复的高危漏洞；20.x 已停止维护）与 pnpm
- GitHub Token（`--github-token`）：读取 Dependabot alerts 需 `Dependabot alerts: read`；推送分支与创建 PR 需 `contents: write` + `pull-requests: write`（细粒度 token 见 [Token 配置](./token-configuration.md)）
- 目标仓库可写，且默认分支与受保护分支规则允许 dependfix 推送 `dependfix/auto-fix-*` 分支
- **执行隔离**：修复会在本机执行目标仓库的 install / lint / build / typecheck / test 脚本，等同执行不可信代码。请在专用容器 / VM / CI runner 运行，或确认仓库与依赖来源可信；平台侧可使用 [沙箱执行](./sandbox.md)

## 最短成功路径

```bash
npx dependfix fix-and-pr --repo owner/repo --github-token $GITHUB_TOKEN
```

预期结果：创建 `dependfix/auto-fix-{内容指纹}` 分支并推送，PR 正文含修复摘要、变更列表与验证结果；同一修复内容重复运行不会重复开 PR。

## 步骤与预期结果

1. **准备干净的运行环境**：在专用容器 / VM / CI runner 中运行，避免本地其他改动混入修复工作区。
2. **运行修复并建 PR**：

    ```bash
    dependfix fix-and-pr --repo owner/repo --github-token $GITHUB_TOKEN --severity-threshold high
    ```

3. **验证链与回滚**：默认执行 install + lint + build + typecheck + test；失败自动回滚。需要追加目标仓库 CI 独有脚本时加 `--mirror-ci-scripts`；自定义验证链用 `--commands`（整链替换默认链）；回滚粒度可用 `--rollback-granularity repo` 逃生。
4. **重复运行与 PR 去重**：PR 按修复内容 sha256 前 8 位指纹命名。内容未变时复用已有 PR；内容变化时关闭旧 PR 并创建新 PR（正文注明 `Supersedes`），同一时刻只保留一条最新 PR。
5. **按需等待 check / 关闭失败 PR**：加 `--wait-pr-checks` 等待 CI 终态；再加 `--close-failed-pr` 在 check 失败且归因 `self_caused` 时关闭 PR 并删除分支。
6. **基线红与重试上限**：修复后安装仍为既有失败时按 `DEPENDFIX_ON_BASELINE_RED`（`skip` / `issue` / `draft`，默认 `skip`；Action 使用 `on-baseline-red` 输入）处置；同一告警连续尝试失败后如需强制再试用 `--retry-failed`。
7. **接入 CI**：在 workflow 中设置 `mode: fix-and-pr`，示例见 [GitHub Action 使用](./github-action.md)。

预期结果：Actions / CLI 日志显示修复与验证通过，目标仓库出现 `dependfix/auto-fix-*` 分支与对应 PR；报告目录生成同次运行的 Markdown / JSON 报告。

## 验证

- 目标仓库出现新分支 `dependfix/auto-fix-*` 与对应 PR；PR 正文含修复摘要与验证结果
- 重复运行同一修复内容不新增 PR；修复内容变化时旧 PR 被关闭并标注 `Supersedes`
- 查看 `dependfix-reports/` 最新报告，确认修复计数与验证结论
- 开启 `--wait-pr-checks` 时，PR 上出现 check 结论或失败摘要评论；需要自动关闭时确认失败归因是 `self_caused`

## 失败与修复

| 症状 | 原因 | 处置 |
|:--|:--|:--|
| 401 / 403 | Token 缺少 `Dependabot alerts: read` / `contents: write` / `pull-requests: write`，或组织 SAML SSO 未授权 | 按 [Token 配置](./token-configuration.md) 重新创建或授权 token；核对仓库在 token 范围内 |
| 修复后验证失败并回滚 | 升级引入编译 / 类型 / 测试失败 | 查看报告中的失败命令与输出；必要时调整 `--commands` / `--rollback-granularity`，或人工处理该告警 |
| 修复后安装仍失败（基线红） | 目标仓库既有失败 | 用环境变量 `DEPENDFIX_ON_BASELINE_RED=issue` 或 `draft`（Action 为 `on-baseline-red` 输入）选择交付方式；安装超时 / OOM 不视为既有失败，直接阻断 |
| 未重复创建 PR | 修复内容指纹未变 | 属预期去重；内容变化时会关闭旧 PR 并新建 |
| PR 未关闭 | 未同时开启 `--wait-pr-checks` 与 `--close-failed-pr`，或失败归因不是 `self_caused` | 同时开启两个参数；`unknown` / `external_noise` / `pre_existing` 只评论不关闭 |
| 同一告警被跳过 | 达到同告警尝试上限 | 确认前几次失败原因后使用 `--retry-failed` 强制重试 |
| 限流 429 | GitHub API 配额 | 用 `--max-retries` / `--max-backoff-ms` 调整退避 |

## 为什么

- **验证通过才交付**：修复后强制跑安装与目标仓库验证链，失败自动回滚，避免把破坏性升级直接推给人工。
- **内容指纹去重**：同一修复内容只保留一条最新 PR，告警反复触发不会堆叠 PR / 噪音。
- **可审查交付**：PR 正文包含修复摘要、变更文件与验证结果，合入前仍由人工 review 把关。
- **最小权限与隔离**：Token 按模式授予最小权限；执行不可信代码时优先使用 CI runner 或平台沙箱。[沙箱执行](./sandbox.md) 提供独立 rootless 容器与出站策略。

## 下一步

- 只读评估：[只读扫描](./report-only.md)
- 权限与 CI 接入：[Token 配置](./token-configuration.md) / [GitHub Action 使用](./github-action.md)
- 全部命令与参数：[CLI 使用](./cli.md)
- 平台与隔离执行：[平台使用](./platform.md) / [沙箱执行](./sandbox.md) / [Docker 部署](./deployment.md)
