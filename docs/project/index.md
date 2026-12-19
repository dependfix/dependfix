# 项目

> **本页解决什么**：了解 dependfix 的定位、仓库结构与参与入口。**适合谁**：想评估是否采用、准备阅读源码或参与开发的读者。

## 前置条件

- 如果你只想立即运行一次，请从[快速开始](../guide/quick-start.md)开始。
- 如果你要阅读或修改源码，请先看[开发入口](../development/index.md)与[开发规范](../standards/development.md)。

## 项目定位

dependfix 用来处理 GitHub Dependabot / Code Scanning 安全告警中简单、重复但数量庞大的修复工作，覆盖：

- 拉取并过滤告警，生成可归档的 Markdown / JSON 报告。
- 在目标仓库内升级依赖、修复 lockfile 与 pnpm overrides，并执行验证。
- 验证失败时自动回滚，按修复内容去重后创建 Pull Request。
- 通过 CLI、GitHub Action、MCP Server 或管理平台运行。

## 仓库结构

| 目录 | 内容 |
|:--|:--|
| `packages/core` | 告警与报告模型、结果契约 |
| `packages/engine` | 修复管线、验证、回滚与交付编排 |
| `packages/cli` | CLI 与 GitHub Action 入口 |
| `packages/mcp` | MCP Server 与平台远程工具 |
| `packages/skills` | 随包分发的 Agent Skill |
| `apps/platform` | 自托管管理平台（Nuxt 4） |
| `docs/` | 使用文档、参考与项目治理文档 |

## 工作方式

修复流程按以下顺序执行：

1. 从 GitHub 读取告警，或使用 `pnpm audit` 回退取数。
2. 过滤告警并规划修复单元。
3. 在目标仓库中升级依赖并修补 lockfile / overrides。
4. 运行目标仓库的安装与验证命令；失败时回滚单元或整仓。
5. 交付提交 / Pull Request，并输出报告。

## 参与入口

- [开发入口](../development/index.md) —— 本地环境、常用命令与页面模板。
- [系统架构](../design/governance/architecture.md) —— 模块边界与数据流。
- [项目规范](../standards/index.md) —— 开发、测试、安全与文档约定。
- [路线图](../plan/roadmap.md) —— 阶段概览与进行中的工作。
- [GitHub 仓库](https://github.com/dependfix/dependfix) —— 源码、Issue 与 Pull Request。

## 下一步

- [本地运行一次扫描](../guide/report-only.md)
- [接入 GitHub Action](../guide/github-action.md)
- [部署管理平台](../guide/platform.md)
- [开发入口](../development/index.md)
