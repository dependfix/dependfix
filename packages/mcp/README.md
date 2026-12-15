# @dependfix/mcp

<!-- i18n: switch -->
[简体中文](./README.md) | [English](./README.en-US.md)

> dependfix 的 MCP Server 包。通过 [Model Context Protocol](https://modelcontextprotocol.io/) 将 dependfix 的扫描/修复能力暴露给 AI 编程助手（Claude、Copilot、Cursor 等）。

## 安装

```bash
pnpm add @dependfix/mcp
```

## Tool 清单

| Tool | 功能 | 输入 |
|:-----|:-----|:-----|
| `capabilities` | 查询当前 MCP 能力面（profile / 读写工具 / 平台配置；不含凭据） | — |
| `fetch_alerts` | 拉取指定仓库的 Dependabot 安全告警（可选并行 Code Scanning，只读） | `repo`, `severity?`, `code_scanning?` |
| `discover_repos` | 按 owner / org 自动发现仓库（只读） | `owner[]`, `topics?`, `include?`, `exclude?`, `probe_dependabot?`, `max_repos?` |
| `run_scan` | 对目标仓库执行 dependfix 扫描并修复 | `repo`, `mode?`, `severity?`, `code_scanning?`, `max_alerts?`, `max_concurrency?`, `dry_run?`, `allow_major_upgrade?`, `ai_enabled?`, `ai_provider?`, `ai_model?`, `ai_trigger?` |
| `fix_dependency` | 修复单个依赖或 lockfile（override / direct / lockfile） | `workDir`, `fix_type?`, `packageName?`, `targetVersion?` |
| `cleanup_branches` | 清理已合并/已关闭的 dependfix 分支（非交互） | `repo`, `dry_run?` |
| `history` | 查询指定仓库的历史运行摘要（只读） | `repo` |
| `get_last_report` | 读取最近一次运行报告（只读）：按归档布局 `YYYY-MM/<runId>/summary.json` 取最新，仅在没有归档报告时回退顶层 `*.json`；趋势索引 `index.json` 不会被当作运行报告返回 | — |
| `pnpm_audit` | 本地 pnpm audit 回退数据源（**不需要 GitHub token**；audit 失败硬返回错误） | `workDir`, `repository` |
| `get_run_logs` | 读取平台侧单次运行日志（grouped / raw；仅 platform profile） | `run_id`, `view?`, `level?`, `q?`, `page?`, `page_size?` |

参数语义与 CLI 对齐（severity 为阈值语义：`high` 保留 critical + high；`dry_run` 缺省按 mode 推断；AI 参数仅透传开关与模型，apiKey 从环境变量读取）。

## 能力面（Profile）

`DEPENDFIX_MCP_PROFILE=local|platform` 显式声明能力面；未设置时兼容旧的 `DEPENDFIX_MCP_BACKEND=local|remote|auto`，两者都未设置时按 `auto` 推断（平台 URL + key 齐备 → `platform`，否则 `local`）。

| Tool | local profile | platform profile |
|:-----|:-----|:-----|
| `fetch_alerts` / `discover_repos` | GitHub API / owner 发现 | 平台 v1 / 平台纳管仓库（`degraded`） |
| `history` / `get_last_report` | 本地报告 | 平台运行列表 / 最新运行详情 |
| `get_run_logs` | 不可用（明确报错） | 平台日志 digest |
| `run_scan` / `fix_dependency` / `cleanup_branches` / `pnpm_audit` | 本地执行 | **拒绝**（返回明确错误） |
| `capabilities` | 元信息 | 元信息 |

- `platform` 是平台只读能力面；本地执行 tool 在 `platform` profile 下不再隐式执行。
- `auto` 且平台 URL + key 齐备时解析为 `platform`；如需在同一环境使用本地执行，显式设置 `DEPENDFIX_MCP_PROFILE=local`。
- 迁移：工具描述中的 `[remote]` 标记改为 `[platform]`；本地执行 tool 标注 `[local]`；双后端只读 tool 标注 `[platform/local]`。

## 配置

通过 MCP 配置文件添加（stdio 传输）：

```json
{
  "mcpServers": {
    "dependfix": {
      "command": "npx",
      "args": ["@dependfix/mcp"],
      "env": {
        "GITHUB_TOKEN": "${GITHUB_TOKEN}"
      }
    }
  }
}
```

环境变量：

| 变量 | 说明 |
|:-----|:-----|
| `GITHUB_TOKEN` | GitHub 访问凭据（拉取告警 / 执行扫描 / 分支清理必需；`pnpm_audit` 不需要） |
| `DEPENDFIX_MCP_REPORT_DIR` | JSON 报告输出目录（默认 `./dependfix-reports`） |
| `DEPENDFIX_AI_API_KEY` | AI 研判 API Key（启用 `run_scan` 的 `ai_enabled` 时必需；仅经 env 读取，禁止经 tool 参数传入） |
| `DEPENDFIX_MCP_PROFILE` | `local` / `platform`（首选；显式声明能力面） |
| `DEPENDFIX_MCP_BACKEND` | `local` / `remote` / `auto`（旧配置兼容；未设置 profile 时生效） |
| `DEPENDFIX_PLATFORM_URL` | 平台地址（platform profile） |
| `DEPENDFIX_PLATFORM_API_KEY` | 平台只读 API key（`dfk_`，platform profile） |
| `DEPENDFIX_MCP_PLATFORM_TIMEOUT_MS` | platform 请求超时（默认 10000ms） |

### Platform 后端

设置 `DEPENDFIX_MCP_PROFILE=platform`（或兼容的 `DEPENDFIX_MCP_BACKEND=remote`）并配置 `DEPENDFIX_PLATFORM_URL` + `DEPENDFIX_PLATFORM_API_KEY` 后，`fetch_alerts` / `history` / `get_last_report` / `get_run_logs` 走平台 `/api/v1`；
`discover_repos` 降级为平台已纳管仓库列表并标注 `source: platform`；`run_scan` / `fix_dependency` / `cleanup_branches` / `pnpm_audit` 在 platform profile 下拒绝，需显式设置 `DEPENDFIX_MCP_PROFILE=local` 才能本地执行。
remote 失败（401 / 403 / 404 / 429 / 5xx）返回明确错误，**不静默降级到 local**。
`history` 的 platform 输出在既有字段外增加可选 `status` / `failureCode` / `failureStage` / `failureKind`（缺字段或 null 时不输出，旧客户端忽略即可）；local 输出不变。

## 安全边界

- 凭据仅从环境变量读取（`GITHUB_TOKEN` / `DEPENDFIX_AI_API_KEY` / `DEPENDFIX_PLATFORM_API_KEY`），tool 参数不透传敏感信息
- `cleanup_branches` 为纯 GitHub API 操作（列表/状态/删除远程分支），无需本地仓库；只删除 `dependfix/` 前缀且已合并/已关闭的分支，绝不触碰 open PR 分支
- `fix_dependency` 需要本地已 clone 仓库目录（`workDir`，操作 package.json / pnpm-workspace.yaml / pnpm-lock.yaml）
- `run_scan` 的 `fix` / `fix-and-pr` 在 `os.tmpdir()` 下创建的隔离临时目录浅克隆目标仓库后执行，结束（含失败）清理，不写启动目录中的仓库文件（报告仍按 `DEPENDFIX_MCP_REPORT_DIR` 或默认 `./dependfix-reports` 输出）；`report-only` 不 clone
- `run_scan` 的 `fix` 模式本地提交仅存在于隔离临时目录，随运行结束删除；需要持久交付请使用 `fix-and-pr`（推送修复分支并创建 PR）

## 本地开发

```bash
pnpm --filter @dependfix/mcp build   # 构建 dist
pnpm --filter @dependfix/mcp test    # 一致性测试
node packages/mcp/dist/bin.mjs       # stdio 启动
```

## 设计

详见 [mcp-server.md](https://github.com/dependfix/dependfix/blob/master/docs/design/governance/mcp-server.md)（Tool schema、与 CLI 的一致性、错误处理、能力差距与演进路线）。

## 相关包

- [dependfix 主项目](https://github.com/dependfix/dependfix) — 本包源码与完整文档
- [@dependfix/core](https://github.com/dependfix/dependfix/blob/master/packages/core/README.md) — 核心领域模型库（本包依赖）
- [@dependfix/engine](https://github.com/dependfix/dependfix/blob/master/packages/engine/README.md) — 执行引擎（本包依赖）
- [dependfix](https://github.com/dependfix/dependfix/blob/master/packages/cli/README.md) — CLI 应用入口（同源能力）
- [@dependfix/skills](https://github.com/dependfix/dependfix/blob/master/packages/skills/README.md) — 产品 Agent Skill 权威源
