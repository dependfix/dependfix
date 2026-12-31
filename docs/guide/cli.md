# CLI 使用

> **本页解决什么**：在本地或 CI 用命令行完成告警拉取、依赖修复、PR 创建与批量仓库巡检。**适合谁**：本地试用、批量治理、无法使用 GitHub Action 的环境。只想先跑一次看结果，从[快速开始](./quick-start.md)开始更省事。

## 前置条件

- Node.js `^22.24.0 || ^24.24.0 || ^26.15.0`（低于该版本存在未修复的高危漏洞；20.x 已停止维护）
- pnpm（推荐最新稳定版）
- GitHub Token：`report-only` / `fix` 需 `security-events: read`；`fix-and-pr` 另需 `contents: write` + `pull-requests: write`
- 没有 token 时可用 `--alerts-source pnpm-audit` 回退（仅 `report-only` / `fix`；详见下文）

## 最短成功路径

```bash
npx dependfix report-only --repo owner/repo --github-token $GITHUB_TOKEN
```

报告写入 `./dependfix-reports/`（Markdown + JSON 双格式）。在 git 仓库内运行时 `--repo` 可自动推断。

## 步骤与预期结果

**报告模式（report-only）**：只读扫描，不做任何修改。

```bash
# 在 git 仓库内运行时省略 --repo
cd /path/to/your-repo
dependfix report-only --github-token $GITHUB_TOKEN

# 手动指定仓库
dependfix report-only --repo owner/repo --github-token $GITHUB_TOKEN
```

输出：`./dependfix-reports/dependfix-report-YYYYMMDD-HHmmss-{runId尾段}.md|.json`。

**修复模式（fix）**：执行依赖升级与 lockfile 修复，修改仅限本地文件，默认不提交。

```bash
dependfix fix --repo owner/repo --github-token $GITHUB_TOKEN --severity-threshold high
```

加 `--commit` 可在修复完成后提交到当前分支（不推送、不创建 PR）；再加 `--push` 推送当前分支：

```bash
dependfix fix --repo owner/repo --github-token $GITHUB_TOKEN --commit
```

> `--commit` 会提交工作区**所有**未提交变更（包括你已有的改动与验证失败的修复），建议在干净工作区运行。

**修复并创建 PR（fix-and-pr）**：完整修复后创建 `dependfix/auto-fix-{内容指纹}` 分支、提交、推送并开 PR（指纹为修复内容 sha256 前 8 位）。PR body 含修复摘要、变更列表与验证结果。

```bash
dependfix fix-and-pr --repo owner/repo --github-token $GITHUB_TOKEN
```

同一修复内容重复运行不会重复开 PR；内容变化时关闭旧 PR 并创建新 PR（body 注明 `Supersedes`），同一时刻只保留一条最新 PR。

**清理已合并分支（cleanup-branches）**：列出远端 `dependfix/` 前缀分支并按状态分类（已合并 / 已关闭 / open 保留），**交互确认后才删除**；非交互环境默认拒绝删除。

```bash
dependfix cleanup-branches --repo owner/repo --github-token $GITHUB_TOKEN
```

`fix-and-pr` 加 `--cleanup-branches` 只把已合并分支写入报告（不删除）；加 `--cleanup-branches-auto` 在运行结束后自动删除已合并 / 已关闭分支（不删有 open PR 的分支）。

**批量仓库与 owner 自动发现**：`--repo` 支持逗号分隔多个仓库，也可用 `--repos-file` 从文件读取。`--owner`（或环境变量 `DEPENDFIX_OWNER`）按组织 / 用户发现仓库，与显式 `--repo` 合并去重（显式优先）：

```bash
dependfix fix --repo owner/repo-a,owner/repo-b --github-token $GITHUB_TOKEN
dependfix fix-and-pr --owner your-org --github-token $GITHUB_TOKEN
```

发现顺序：查询主体类型（Organization / User）→ 过滤 archived / disabled / fork → topic 白名单（AND）→ include / exclude / topicsExclude 名单 → 探测 `.github/dependabot.yml`。结果按 `owner/repo` 字典序稳定排序。

> **SAML SSO**：启用 SSO 的组织，classic PAT 需在 GitHub 网页对组织逐个 Enable SSO；fine-grained PAT 需组织管理员授权仓库范围。私有 org 仓库只返回 token 可见范围，`--owner` 不保证覆盖全部私有仓库。
>
> **限制**：`cleanup-branches` 位置参数不支持 `--owner`（分支清理需明确目标仓库）；`--cleanup-branches` / `--cleanup-branches-auto` 与 `--owner` 兼容；修复分支直接推到目标仓库，org 仓库需 `Contents: write`。

**无 token 回退（pnpm-audit）**：没有 GitHub token 或拿不到 Dependabot alerts 权限时，用本地 `pnpm audit` 作为告警数据源——零凭证、非 GitHub 仓库目录也可用：

```bash
cd /path/to/your-repo
dependfix report-only --alerts-source pnpm-audit
dependfix fix --alerts-source pnpm-audit --commit
```

- repository 解析优先级：显式 `--repo` → git remote → `local` 兜底
- 报告 Header 标注 `Alert Source: pnpm-audit`；告警 `source` 均为 `pnpm-audit`
- 限制：仅 `report-only` / `fix`（`fix-and-pr` 需 GitHub PR）；最多 1 个 `--repo`
- 403（有 token 但权限不足）不会自动降级，仍硬失败并提示可切换 `--alerts-source pnpm-audit`
- 设计说明见 [pnpm audit fallback](../design/modules/pnpm-audit-fallback.md)

**试运行（dry-run）**：不实际修改文件，只输出计划操作。

```bash
dependfix fix --repo owner/repo --github-token $GITHUB_TOKEN --dry-run
```

**报告与历史**：每次运行生成 Markdown 与 JSON 两种报告；归档结构为 `dependfix-reports/{YYYY-MM}/{runId}/`（`summary.json` + 每仓库 `{owner}-{repo}.md|.json`），趋势索引为 `dependfix-reports/index.json`（同 runId 幂等覆盖）。查询某仓库历史运行摘要：

```bash
dependfix --history owner/repo
```

## 验证

- 报告目录出现新文件：`ls dependfix-reports/ | tail`
- JSON 报告含 `exitCode` 与仓库级结果；`--result-json` 可指定额外输出路径（执行器据此回传，不复用报告副产物）
- `dependfix --history <owner/repo>` 能列出本次运行（计数为仓库级口径）

## CLI 参数

| 参数 | 别名 | 说明 | 默认值 |
|:-----|:-----|:-----|:-------|
| `mode` | （位置参数） | `report-only` / `fix` / `fix-and-pr` / `cleanup-branches` | `report-only` |
| `--repo` | `-r`, `--repository`, `--repositories` | 目标仓库（`owner/repo`）。在 git 仓库内可自动推断 | — |
| `--repos-file` | — | 从文件读取仓库列表（每行一个） | — |
| `--github-token` | — | GitHub PAT | `GITHUB_TOKEN` 环境变量 |
| `--alerts-token` | — | Dependabot alerts 专用最小权限 token（可选，仅 `Dependabot alerts: read`；缺省回退 `--github-token`。GITHUB_TOKEN 无法读取 Dependabot alerts） | `DEPENDFIX_ALERTS_TOKEN` 环境变量 |
| `--alerts-source` | — | 告警数据源：`github-dependabot`（默认）/ `pnpm-audit`（本地无 token 回退，扫描当前工作区 lockfile；不要求 token / git remote；repository 解析 `--repo` → git remote → `local`） | `DEPENDFIX_ALERTS_SOURCE` 环境变量 |
| `--severity-threshold` | — | `critical` / `high` / `medium` / `all` | `high` |
| `--dry-run` | — | 试运行，不写入文件。report-only 模式默认 `true` | `false`（fix/fix-and-pr） |
| `--create-pr` | — | 创建 Pull Request | `false` |
| `--commit` | — | 修复完成后在本地当前分支直接提交（仅 fix 模式；不推送、不创建 PR） | `false` |
| `--push` | — | 提交后把当前分支推到远端（仅 fix 模式，配合 `--commit`；不创建 PR）。容器路径由平台接管推送 | `false` |
| `--cleanup-branches` | — | （fix-and-pr 模式）结束后列出已合并的 dependfix 分支到报告，不自动删除 | `false` |
| `--cleanup-branches-auto` | — | （fix-and-pr 模式）结束后自动删除已合并/已关闭的 dependfix 分支（非交互；不删有 open PR 的分支） | `false` |
| `--max-alerts-per-repository` | — | 每仓库最大处理数 | `20` |
| `--owner` | — | owner / org 自动发现（逗号分隔多个或多次传入），与 `--repo` 合并去重（显式优先） | `DEPENDFIX_OWNER` |
| `--repo-topics` | — | 发现结果 topic 白名单（逗号分隔，AND 语义） | `DEPENDFIX_REPO_TOPICS` |
| `--repo-include` | — | 仓库白名单 glob（逗号分隔多个或多次传入；仅作用于发现结果） | `DEPENDFIX_REPO_INCLUDE` |
| `--repo-exclude` | — | 仓库黑名单 glob（显式列表与发现结果均受约束，与 include 冲突时胜出） | `DEPENDFIX_REPO_EXCLUDE` |
| `--repo-topics-exclude` | — | 发现结果 topic 黑名单（排除含任一指定 topic 的仓库） | `DEPENDFIX_REPO_TOPICS_EXCLUDE` |
| `--max-concurrency` | — | 多仓库并发窗口（1-16，默认 1 保守串行；>1 仅 report-only 允许） | `DEPENDFIX_MAX_CONCURRENCY` |
| `--max-retries` | — | GitHub API 限流重试次数（0-10，默认 3） | `DEPENDFIX_MAX_RETRIES` |
| `--history` | — | 查询仓库历史运行摘要（读 `dependfix-reports/index.json`，倒序；不执行扫描） | — |
| `--result-json` | — | 把运行结果写入指定 JSON 文件（`{exitCode, result}`）；沙箱执行器据此读取，不复用报告副产物 | — |
| `--deadline-at` | — | 运行截止时间（epoch 毫秒；平台 / 沙箱执行器注入，预算见底时停止启动新工作并回传部分结果） | — |
| `--probe-registry` | — | 安装源连通性预检（registry URL 或 `host[:port]`；成功 exit 0，失败输出哨兵并 exit 3；不执行扫描） | — |
| `--code-scanning` | — | 同时拉取 Code Scanning alerts（与 Dependabot 并行源；需要 token 具备 `security-events: read`，GITHUB_TOKEN 默认具备） | `false`（env `DEPENDFIX_CODE_SCANNING`） |
| `--waiver-mode` | — | 告警豁免模式：`off`（默认，不读取豁免文件）/ `report`（只读统计预览，支持 `.github/dependfix-waivers.json` v0.1/v0.2、Code Scanning 与 test-only observe；不剔除告警、不改修复 / PR；CLI 不改本地通知，平台侧 report 模式通知 / 周报抑制 waived 见平台环境文档；阶段 0 不支持 `enforce`） | `off`（env `DEPENDFIX_WAIVER_MODE`） |
| `--allow-major-upgrade` | — | 跨线告警（推荐版本跨大版本，当前线内无修复版本）显式授权自动升级：仅根 package.json 直接依赖（workspace 成员独占声明维持人工）且 lockfile 单版本的告警自动跨线升级，升级后复核脆弱实例消除、强制完整验证（install+lint+build+typecheck+test），失败自动回滚；间接依赖 / 多版本共存跨线告警维持人工处理。**仅 CLI 可用，Action 不支持**（详见下方"跨大版本升级"） | `false`（**无 env 通道**） |
| `--commands` | — | 自定义验证命令（逗号分隔）；整链替换默认链（不做合并），默认链内的条目须显式保留 | — |
| `--rollback-granularity` | — | 验证失败回滚粒度：`unit`（默认，回退最近一个已通过 probe 的变更单元并重验一次）/ `repo`（整仓 `git reset --hard` 逃生） | `DEPENDFIX_ROLLBACK_GRANULARITY`（`unit`） |
| `--override-protect` | — | overrides 保护名单（按仓库粒度，格式 `repo-glob:pkg1,pkg2;...`）；命中则不写入该包的 override 并记 `OVERRIDE_PROTECTED` 审计（防历史被人工移除的破坏性 override 复发） | —（env `DEPENDFIX_OVERRIDE_PROTECT`） |
| `--max-backoff-ms` | — | 限流退避单次等待上限毫秒（100-120000，含 Retry-After / reset / 指数退避） | `30000`（env `DEPENDFIX_MAX_BACKOFF_MS`） |
| `--max-repos` | — | 发现规模上限（`0` 表示不限制；负数会被拒绝） | `100`（env `DEPENDFIX_MAX_REPOS`） |
| `--upgrade-groups` | — | 用户显式分组（覆盖自动分组），格式 `name1:pkg1,pkg2;name2:pkg3` | —（env `DEPENDFIX_UPGRADE_GROUPS`） |
| `--toolchain-pnpm-version` | — | lockfile 修复用的 pnpm 版本（缺省从 `packageManager` 解析） | —（env `DEPENDFIX_TOOLCHAIN_PNPM_VERSION`） |
| `--code-quality` | — | 同时拉取 Code Quality findings（需 `Code quality: read`） | `false`（env `DEPENDFIX_CODE_QUALITY`） |
| `--mirror-ci-scripts` | — | 把目标仓库 CI 独有脚本追加到验证链（最多 3 条、首失败即停） | `false`（env `DEPENDFIX_MIRROR_CI_SCRIPTS`） |
| `--retry-failed` | — | 忽略同告警尝试上限并强制再试（仅 fix-and-pr） | `false`（env `DEPENDFIX_RETRY_FAILED`） |
| `--override-lifecycle` | — | 安全驱动 overrides 生命周期清理：只删「移除后依赖解析结果不变」的冗余条目，失败整批回滚 | `false`（env `DEPENDFIX_OVERRIDE_LIFECYCLE`） |
| `--wait-pr-checks` | — | 创建 PR 后等待 check 终态（不改变 exit code） | `false`（env `DEPENDFIX_WAIT_PR_CHECKS`） |
| `--close-failed-pr` | — | check 失败且归因 self_caused 时关闭 PR 并删分支（需 `--wait-pr-checks`） | `false`（env `DEPENDFIX_CLOSE_FAILED_PR`） |
| `--verbose` | — | 详细日志 | `false` |
| `--ai` | — | 开启 AI breaking change 研判（默认关闭；需配置 AI API Key。触发范围见 `--ai-trigger`；dry-run 不触发、不产生费用） | `false` |
| `--ai-provider` | — | AI 提供商：`openai-compatible`（默认，DeepSeek 等指定 `--ai-base-url` 兼容）/ `anthropic` | `openai-compatible` |
| `--ai-model` | — | AI 模型名 | `deepseek-v4-flash` |
| `--ai-base-url` | — | OpenAI 兼容端点基地址（与默认模型配套；使用 OpenAI 官方模型时指定 `https://api.openai.com/v1` + `--ai-model`） | `https://api.deepseek.com` |
| `--ai-api-url` | — | Anthropic 兼容端点（仅 `--ai-provider anthropic` 生效；自托管 / 网关可显式指定） | 空（回落 `https://api.anthropic.com/v1/messages`） |
| `--ai-api-key` | — | AI API Key（命令行参数优先，`DEPENDFIX_AI_API_KEY` 兜底——命令行参数会出现在进程列表 / shell history，敏感环境请用 env） | `DEPENDFIX_AI_API_KEY` 环境变量 |
| `--ai-trigger` | — | AI 研判触发范围：`failure`（升级验证失败）/ `major`（major 升级）/ `both` | `both` |

### 跨大版本升级（实验性，风险须知）

`--allow-major-upgrade` 允许在当前大版本线内**没有修复版本**时（如告警只影响 `<= 6.4.2`，而锁定的 5.x 线无修复版本，Dependabot 推荐 6.4.3）自动跨大版本升级，条件：

- 根 `package.json` 直接依赖（仅成员声明的包维持人工——修复器只改根声明）
- lockfile 中该包仅一个版本（单版本场景）
- 间接依赖 / workspace 成员独占声明 / 多版本共存的跨线告警仍维持人工（跨线版本化 overrides 会破坏依赖方 range）

处理流程：改根声明 → `pnpm install` → 升级后实例复核（脆弱实例未消除即回滚并计 failed）→ 强制完整验证（`--frozen-lockfile` + lint + build + typecheck + test）→ 全部通过才保留。

已知风险：

1. **API 破坏面**：跨大版本升级必然引入 breaking change，验证通过不等于运行时正确，合入前应人工审查 PR（跨线升级在 PR body 带 Major 标记）。
2. **验证耗时**：每个跨线包执行一次完整验证链（逐包串行），显著高于常规 lint-only 组级验证。
3. **回滚边界**：快照回滚覆盖 `package.json` / `pnpm-lock.yaml` 等受跟踪文件；`node_modules` 不还原。
4. **Action 不可用**：GitHub Action 不暴露该参数，且**无环境变量通道**（防止 CI 自动跨线引发意外破坏）。平台可用运行期 `NUXT_PUBLIC_ALLOW_MAJOR_UPGRADE_DEFAULT` 设置新建仓库默认值。
5. 默认不开启：不传该参数时跨线告警维持 skipped + 人工处理。

## 失败与修复

| 症状 | 原因 | 处置 |
|:--|:--|:--|
| 401 / 403 | token 无效或缺少 `security-events: read`；Dependabot alerts 用 `GITHUB_TOKEN` 恒 403 | 换有效 token；Dependabot alerts 用仅 `Dependabot alerts: read` 的 fine-grained PAT 传给 `--alerts-token` |
| 403 但有权限记录 | 组织 SAML SSO 未授权 / fine-grained 未覆盖仓库 | 在组织设置逐个 Enable SSO 或补授权仓库 |
| 无法读 Dependabot alerts 且没有 PAT | 权限模型限制 | 改用 `--alerts-source pnpm-audit`（仅 report-only / fix） |
| `--repo` 推断失败 | 不在 git 仓库内或没有 remote | 显式传 `--repo owner/repo` |
| `--owner` 结果为空 | token 可见范围不足 / topic 与 include 过滤过严 | 检查 token 权限与过滤条件；必要时改用 `--repo` 列表 |
| 修复后验证失败 | 依赖升级引入编译 / 类型 / 测试失败 | 查看报告中失败原因；必要时用 `--rollback-granularity repo` 逃生 |
| 提交包含无关改动 | `--commit` 提交工作区全部变更 | 在干净工作区重跑 |
| 限流 429 | GitHub API 配额 | 用 `--max-retries` 与 `--max-backoff-ms` 调整退避 |

## 为什么

- **本地执行风险**：`fix` / `fix-and-pr` 会在本机执行目标仓库依赖的 install / lint / build / test 脚本——等同于执行不可信代码。恶意脚本可读取 shell 环境变量（`GITHUB_TOKEN`、`DEPENDFIX_AI_API_KEY` 等）。建议在专用容器 / VM / CI runner 运行，或确认目标仓库与依赖来源可信；已确认风险可设 `DEPENDFIX_SUPPRESS_LOCAL_EXECUTION_WARNING=1` 抑制启动警告。
- **Token 最小权限**：启动时检查 token 权限面，classic PAT 含 `repo` 全量权限会输出警告（不阻断）。owner 模式扫描范围即信任边界。
- **去重与回环**：PR 按修复内容指纹去重（关旧开新），避免告警反复触发时堆叠 PR。
- **AI 研判的边界**：AI 只研判 breaking change 并给结构化建议，不替代人工 review；dry-run 不触发、不产生费用。

## 下一步

- 接入 CI：[GitHub Action 使用](./github-action.md)
- 自托管平台与隔离执行：[平台使用](./platform.md) / [沙箱执行](./sandbox.md)
- 参数与配置项全量：[配置说明](./configuration.md)
- 契约冻结清单：[1.0 契约冻结与迁移](./contract-freeze.md)
