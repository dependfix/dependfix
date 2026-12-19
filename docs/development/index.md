# 开发

> **本页解决什么**：准备本地开发环境、运行常用检查并找到文档写作模板。**适合谁**：准备为 dependfix 提交代码或文档的贡献者。
>
> 本页同时是页面模板的试用页：按[页面合同](../design/governance/human-readable-docs.md)的「本页解决什么 / 前置条件 / 最短路径 / 步骤 / 验证 / 失败与修复 / 为什么 / 下一步」组织。

## 前置条件

- Node.js `^22.24.0 || ^24.24.0 || ^26.15.0`（与根 `package.json` 的 `engines` 一致）。
- pnpm 11（通过 `packageManager` 固定版本）。
- 如需运行平台端到端测试：本机安装 Chromium 与 Playwright 依赖。

## 最短成功路径

```bash
pnpm install
pnpm --filter @dependfix/platform dev
```

## 步骤与预期结果

1. **安装依赖**：在仓库根目录执行 `pnpm install`，预期 lockfile 无变更、依赖安装完成。
2. **启动开发环境**：`pnpm --filter @dependfix/platform dev` 启动管理平台开发服务；需要文档站时执行 `pnpm docs:dev`。只开发 CLI 时执行 `pnpm dev`（等价 `pnpm --filter dependfix dev`）。
3. **修改代码或文档**：遵循[开发规范](../standards/development.md)与[文档规范](../standards/documentation.md)；写新页面前先选模板。
4. **页面模板**：从[模板目录](./templates/index.md)复制对应类型（教程 / 任务 / 参考 / 解释 / 排障）的骨架。
5. **提交前自检**：运行下方验证命令，确认改动范围只包含本次任务。

## 验证

```bash
pnpm run lint:check
pnpm typecheck
pnpm test
pnpm run gates:docs
```

- 只改平台页面或组件时，可加跑平台定向测试：`pnpm --filter @dependfix/platform test`（Vitest 单测）与 `pnpm --filter @dependfix/platform test:e2e`（Playwright e2e）。
- 只改文档时至少运行 `pnpm run gates:docs` 与 `pnpm docs:build`。

## 失败与修复

| 症状 | 原因 | 处置 |
|:--|:--|:--|
| 构建提示 Node 版本不符 | 本地 Node 不在 `engines` 范围 | 切换到 `22.24+`、`24.24+` 或 `26.15+` |
| 文档检查报断链 | 新页面未创建或链接路径拼写错误 | 按提示路径补文件或修正相对路径 |
| 平台端到端测试找不到浏览器 | 未安装 Playwright Chromium | 执行 `pnpm --filter @dependfix/platform test:e2e:install` |

## 为什么

把开发入口集中在一页，避免新贡献者在 README、各包 README 与内部规范之间来回查找；页面模板统一了教程、任务、参考、解释与排障五类页面的信息顺序，让文档更容易扫描和复用。

## 下一步

- [页面模板目录](./templates/index.md)
- [AI 协同开发](../guide/ai-development.md)
- [项目规范](../standards/index.md)
- [项目概览](../project/index.md)
