# 配置说明

> 本页是配置入口：配置来源与优先级、常用配置、最小示例与环境变量用法。
> 全部配置项见 [配置参考](../reference/configuration.md)；Token 权限与创建步骤见 [Token 配置](./token-configuration.md)；平台（`apps/platform`）环境变量见 [平台环境变量](../reference/platform-environment.md)。

## 配置来源（按优先级）

1. CLI 参数
2. 环境变量（`DEPENDFIX_*` + `GITHUB_TOKEN`）
3. 配置文件（`dependfix.config.json` / `dependfix.config.yaml`，**尚未支持**）
4. 默认值

**常用配置速查**（完整项与说明见 [配置参考](../reference/configuration.md)）：

| 场景 | 配置项 | 环境变量 | 默认值 |
|:--|:--|:--|:--|
| 只扫描不写入 | `mode=report-only` | `DEPENDFIX_MODE` | `report-only` |
| 修复并创建 PR | `mode=fix-and-pr` | `DEPENDFIX_MODE` | — |
| 目标仓库 | `repositories` | `DEPENDFIX_REPOSITORIES` | `[]` |
| 自动发现 owner 仓库 | `owner` | `DEPENDFIX_OWNER` | — |
| 严重级别阈值 | `severityThreshold` | `DEPENDFIX_SEVERITY_THRESHOLD` | `high` |
| 每仓库告警上限 | `maxAlertsPerRepository` | `DEPENDFIX_MAX_ALERTS_PER_REPOSITORY` | `20` |
| 并发窗口 | `maxConcurrency` | `DEPENDFIX_MAX_CONCURRENCY` | `1` |
| 数据源 | `alertSource` | `DEPENDFIX_ALERTS_SOURCE` | `github-dependabot` |

## 全部配置项

> 全量配置项表（配置项 / 环境变量 / 类型 / 默认值 / 说明）及仓库名单策略语义已迁至 [配置参考](../reference/configuration.md#全部配置项)。

### M4 名单策略优先级语义（T403）

> 详见 [配置参考 → 仓库名单策略优先级语义](../reference/configuration.md)。

## GitHub 认证 Token 权限映射

> 各模式最小权限矩阵、Fine-grained / Classic PAT 创建步骤、权限验证与常见问题已迁至 [Token 配置](./token-configuration.md)。

## 配置文件示例

> **尚未支持**：配置文件加载器未实现、也未排期，当前仅支持 CLI 参数和环境变量。

```yaml
# dependfix.config.yaml
repositories:
  - owner/repo-a
  - owner/repo-b
severityThreshold: high
mode: fix-and-pr
maxAlertsPerRepository: 20
commit: false
```

## 环境变量

最常用的一组环境变量示例（完整清单见 [配置参考](../reference/configuration.md)）：

```bash
export GITHUB_TOKEN=ghp_xxx
export DEPENDFIX_MODE=report-only
export DEPENDFIX_SEVERITY_THRESHOLD=high
export DEPENDFIX_REPOSITORIES=owner/repo-a,owner/repo-b
export DEPENDFIX_DRY_RUN=true
export DEPENDFIX_MAX_ALERTS_PER_REPOSITORY=20
export DEPENDFIX_COMMIT=false
export DEPENDFIX_PUSH=false
```

> `GITHUB_TOKEN` 环境变量会被自动识别，无需额外配置前缀。`DEPENDFIX_GITHUB_TOKEN` 优先级高于 `GITHUB_TOKEN`。
>
> **沙箱自包含产物**：`DEPENDFIX_SKILLS_DIR` 指定包含 `dependfix-remediator` 的 skills 根目录（镜像内默认 `/app/sandbox/skills`）。仅供沙箱 bundle / 无 `node_modules` 环境覆盖 skill 解析，普通 CLI 安装无需设置。

## 平台配置（apps/platform）

> 管理平台（`apps/platform`）的环境变量（基础与必填 / 数据库与备份 / 认证与社交登录 / 邮件 / 扫描队列与 Redis / 执行器 / 沙箱 / 扫描 / 通知 / 日志 / 可观测性 / 远程日志聚合 / Docker 部署）已迁至 [平台环境变量](../reference/platform-environment.md)。

### 远程日志聚合（Axiom，可选）

> 变量、闸门与检索口径见 [平台环境变量 → 远程日志聚合（Axiom，可选）](../reference/platform-environment.md#远程日志聚合-axiom-可选)。
