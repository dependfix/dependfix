<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/brand/svg/lockup-dark.svg">
    <img alt="dependfix" src="./assets/brand/png/banner.png">
  </picture>
</p>

<h1 align="center">dependfix</h1>
<p>
  <img alt="Version" src="https://img.shields.io/github/v/tag/dependfix/dependfix" />
  <a href="https://github.com/dependfix/dependfix/actions?query=workflow%3ARelease" target="_blank">
    <img alt="GitHub Workflow Status" src="https://img.shields.io/github/actions/workflow/status/dependfix/dependfix/release.yml?branch=master">
  </a>
  <a href="https://app.codecov.io/gh/dependfix/dependfix" target="_blank">
    <img alt="Codecov" src="https://img.shields.io/codecov/c/github/dependfix/dependfix?branch=master">
  </a>
  <img src="https://img.shields.io/badge/node-%5E22.24.0%20%7C%7C%20%5E24.24.0%20%7C%7C%20%5E26.15.0-blue.svg" />
  <a href="https://dependfix.cmyr.dev" target="_blank">
    <img alt="Documentation" src="https://img.shields.io/badge/documentation-yes-brightgreen.svg" />
  </a>
  <a href="https://github.com/dependfix/dependfix/graphs/commit-activity" target="_blank">
    <img alt="Maintenance" src="https://img.shields.io/badge/Maintained%3F-yes-green.svg" />
  </a>
  <a href="https://github.com/dependfix/dependfix/blob/master/LICENSE" target="_blank">
    <img alt="License: MIT" src="https://img.shields.io/github/license/dependfix/dependfix?color=yellow" />
  </a>
</p>

> 自动化处理 GitHub Dependabot / Code Scanning 安全告警中那些简单、重复但数量庞大的修复工作。

## 按任务进入

| 任务 | 入口 |
|:--|:--|
| 在本地跑一次扫描或修复 | [快速开始](docs/guide/quick-start.md) / [CLI 使用](docs/guide/cli.md) |
| 接进 CI 自动修复 | [GitHub Action](docs/guide/github-action.md) |
| 自托管平台与隔离执行 | [平台使用](docs/guide/platform.md) / [沙箱执行](docs/guide/sandbox.md) |
| 查参数、配置与接口 | [参考](docs/reference/index.md) |

## 功能

- **告警获取**：自动拉取 Dependabot / Code Scanning alerts，按严重级别过滤
- **自动修复**：依赖升级、pnpm frozen-lockfile 修复与验证（lint / build / typecheck / test），失败自动回滚
- **报告输出**：Markdown + JSON 双格式报告，可归档、可追溯
- **PR 创建**：`fix-and-pr` 模式自动创建修复分支并提交 Pull Request，重复运行按修复内容去重
- **多仓库支持**：按 owner / org 自动发现仓库（topic / glob 过滤），支持批量修复
- **统一安全巡查派发**：本机 `patrol:dispatch` 按项目/仓库聚合阻塞级告警，一次派发一个任务处理多条告警，并按告警集合指纹幂等去重；派发前读取目标仓库 `.github/dependfix-waivers.json`（v0.1/v0.2）或旧 `.github/security-alert-exemptions.json`，已豁免/测试观察项不阻断、不派发（详见[统一安全巡查派发记录](docs/design/governance/2026-12-31-unified-security-patrol-dispatch-takeover.md)）
- **多入口**：CLI、GitHub Action、MCP Server、Agent Skill、管理平台（中英双语）

## 快速开始

```bash
# 无需安装直接运行
npx dependfix report-only --repo owner/repo --github-token $GITHUB_TOKEN

# 全局安装后修复并创建 PR
pnpm add -g dependfix
dependfix fix-and-pr --repo owner/repo --github-token $GITHUB_TOKEN
```

全部命令与参数见 [CLI 使用](docs/guide/cli.md)。

## 使用方式

| 方式 | 说明 | 文档 |
|:-----|:-----|:-----|
| CLI | 命令行工具，支持 `report-only` / `fix` / `fix-and-pr` / `cleanup-branches` | [CLI 使用](docs/guide/cli.md) |
| GitHub Action | 通过 `uses: dependfix/dependfix@v2.0.0` 一行接入 CI，支持定时与手动触发 | [GitHub Action](docs/guide/github-action.md) |
| 管理平台 | 集中管理仓库、凭据、扫描与运行历史，支持简体中文 / English | [平台使用](docs/guide/platform.md) |
| 沙箱执行 | rootless 容器内执行不可信依赖脚本，默认拒绝非白名单外联 | [沙箱执行](docs/guide/sandbox.md) |
| MCP Server | 将扫描 / 修复能力暴露给 AI 编程助手（Claude / Copilot / Cursor 等） | [packages/mcp/README.md](packages/mcp/README.md) |
| Agent Skill | `dependfix-remediator` 可分发给主流 AI 编码工具，对话式驱动修复 | [packages/skills/README.md](packages/skills/README.md) |

## 仓库结构

dependfix 采用 pnpm workspace Monorepo 布局：`packages/` 为核心库与可分发入口（core / engine / cli / mcp / skills），`apps/platform` 为管理平台，`docs/` 为 VitePress 文档站。详细结构见[系统架构](docs/design/governance/architecture.md#项目组成)。

## 开发

```bash
pnpm install   # 安装依赖
pnpm dev       # 开发模式
pnpm build     # 构建
pnpm typecheck # 类型检查
pnpm lint      # Lint
pnpm test      # 测试
```

## 文档

完整文档：[dependfix.cmyr.dev](https://dependfix.cmyr.dev)。常用入口：

- [快速开始](docs/guide/quick-start.md)
- [CLI 使用](docs/guide/cli.md) / [GitHub Action](docs/guide/github-action.md)
- [配置说明](docs/guide/configuration.md) / [只读 API v1](docs/guide/api-v1.md)
- [平台使用](docs/guide/platform.md) / [Docker 部署](docs/guide/deployment.md) / [沙箱执行](docs/guide/sandbox.md)
- [系统架构](docs/design/governance/architecture.md) / [开发规范](docs/standards/development.md) / [路线图](docs/plan/roadmap.md)

## 作者

**CaoMeiYouRen**

- GitHub: [@CaoMeiYouRen](https://github.com/CaoMeiYouRen)

## 贡献

欢迎贡献、提问或提出新功能！<br />
如有问题请查看 [issues page](https://github.com/dependfix/dependfix/issues)。<br />
贡献或提出新功能请查看 [contributing guide](https://github.com/dependfix/dependfix/blob/master/CONTRIBUTING.md)。

## 支持

如果觉得这个项目有用的话请给一颗 ⭐️，非常感谢

## Star History

[![Star History Chart](https://api.star-history.com/svg?repos=dependfix/dependfix&type=Date)](https://star-history.com/#dependfix/dependfix&Date)

## License

Copyright © 2026 [CaoMeiYouRen](https://github.com/CaoMeiYouRen).<br />
This project is [MIT](https://github.com/dependfix/dependfix/blob/master/LICENSE) licensed.
