# 平台容器执行器仓库级隔离设计（M85.6）

> **状态**：🔶 部分落地（2026-12-19：部署口径、指南与静态安全护栏已补齐；真实 rootless Docker 端到端取证未证实）。
> **来源**：用户 2026-12-19 最终裁定纳入候选 B（平台容器执行器仓库级隔离）；[候选规划 §3 候选 B](./2026-12-19-next-stage-candidates.md)。

## 1. 问题与边界

- 2026-12-18 运行镜像回归 [平台镜像工具链变体 §3.3](./platform-image-variants.md#_3-3-基座回归与-npm-保留-2026-12-18) 后在 runtime 保留 npm/npx，修复了目标仓库 scripts 报 `npm: not found` 的问题。
- 代价是：`container` 执行器所有目标仓库共享平台镜像，目标仓库脚本默认可调用 npm/npx/pnpm 等工具；平台当前没有按仓库隐藏这些工具的能力（也不把隐藏 PATH 当作隔离）。
- 仓库级隔离能力已经具备基础：`Repository.executorKind = 'sandbox'`、可选 `Repository.sandboxImage`（平台默认 `sandbox` / `sandbox-full` 等）、`SandboxExecutor`、`GET /api/sandbox/self-check`、运行详情降级横幅与审计事件；默认 compose 不内置 docker CLI，sandbox 需显式 opt-in（`WITH_DOCKER_CLI=true` 构建 + `docker-compose.sandbox.yml` 只挂 rootless socket）。
- 本设计把这些已有能力收敛为可复制的部署路径与安全不变量；**不改变**默认执行器（保持 container）与默认镜像底包。

## 2. 目标与非目标

**目标**

1. 冻结默认部署（container-only、无 docker CLI）与仓库级 sandbox opt-in 的边界、启用、验证与回退步骤。
2. 明确每仓选择（`executorKind` / `sandboxImage`）与不可用降级（`sandbox_unavailable` → container）的可观测语义。
3. 用自动化护栏锁定 compose / Dockerfile 的安全不变量，防止后续改动静默把宿主 root socket 或提权配置带入默认部署。

**非目标**

- 不在默认 compose 中挂载宿主 `/var/run/docker.sock`，不启用 `privileged` / DinD 作为 sandbox 降级方案。
- 不把隐藏 PATH / 权限裁剪当作容器级隔离，不改变默认 slim / full 工具链变体。
- 不新增运行时依赖，不把 sandbox 变成默认执行器，不为真实 rootless 环境伪造取证。

## 3. 决策

| 编号 | 决策 |
|:--|:--|
| D1 | 默认 `docker-compose.yml` 保持 container-only；平台镜像默认 `WITH_DOCKER_CLI=false`（不含 docker CLI）；sandbox 仅通过显式构建参数 + `docker-compose.sandbox.yml`（`--profile sandbox`）启用。 |
| D2 | 只允许挂载 **rootless** socket（`/run/user/<uid>/docker.sock`）；禁止宿主 `/var/run/docker.sock`、`privileged`、DinD `--privileged`；`PUID` / `PGID` 与 socket 属主对齐。 |
| D3 | 仓库级选择沿用 `Repository.executorKind`（`container` / `github-action` / `sandbox`）与可选 `Repository.sandboxImage`（空 = 平台默认；校验为合法镜像引用）；API / 表单已有字段与校验继续生效。 |
| D4 | `SandboxExecutor.isAvailable()` 失败时编排层标记 `degraded` + `sandbox_unavailable` 并保留结构化原因，运行详情 / 历史弹窗展示原因横幅与沙箱启用/排障文档链接；审计事件同步记录。 |
| D5 | 回退：仓库 `executorKind` 改回 `container`；平台不再叠加 `docker-compose.sandbox.yml` 或停止 `sandbox` profile 容器，回到默认不含 docker CLI 的镜像；`GET /api/sandbox/self-check` 用于核对状态。 |
| D6 | 真实 rootless daemon + `SANDBOX_E2E_TOKEN` 的 report-only / fix 端到端取证属外部环境输入；缺失时记录为未证实，不以文档或单测替代。 |

## 4. 部署形态

| 形态 | 可用执行器 | 启用方式 | 说明 |
|:--|:--|:--|:--|
| 宿主开发 | container / sandbox | 宿主启动 rootless daemon，`DOCKER_HOST=unix:///run/user/$(id -u)/docker.sock pnpm --filter @dependfix/platform dev` | 自检返回 `available: true` |
| 容器默认 | container | `docker compose up -d` | 默认镜像无 docker CLI；`executorKind=sandbox` 启动探测失败后降级 container 并显示 `sandbox_unavailable` |
| 容器 opt-in | container / sandbox | `WITH_DOCKER_CLI=true docker compose -f docker-compose.yml -f docker-compose.build.yml build`，再叠加 `docker-compose.sandbox.yml --profile sandbox` | 只挂载 rootless socket，uid/gid 与宿主 socket 属主一致 |

## 5. 实现映射与回退

- 镜像与构建参数：`apps/platform/Dockerfile`（`ARG WITH_DOCKER_CLI=false`）、`apps/platform/docker-compose.build.yml`（默认 `false`）。
- 部署编排：`apps/platform/docker-compose.yml`（默认无 docker CLI / 无 socket）、`apps/platform/docker-compose.sandbox.yml`（profile `sandbox`、rootless socket、PUID/PGID、`DOCKER_HOST`）。
- 平台代码：`apps/platform/server/services/executor/sandbox-executor.ts`、`sandbox-self-check.ts`、`sandbox-errors.ts`、`sandbox-image.ts`；仓库字段与校验：`apps/platform/server/entities/repository.ts`、`server/schemas/repository.ts`、`server/api/repos/index.ts`、`server/api/repos/[id].ts`；降级展示：`apps/platform/app/components/sandbox-degraded-banner.vue`、`run-detail-dialog.vue`、`repo-history-dialog.vue`。
- 指南：[沙箱执行](../../guide/sandbox.md)、[Docker 部署](../../guide/deployment.md)、[平台镜像工具链变体](./platform-image-variants.md) §3.3。
- 回退：仓库执行方式改回 `container`；移除 sandbox 覆盖启动方式或停止 sandbox profile 服务；保留默认镜像与数据卷不变；必要时用 `GET /api/sandbox/self-check` 与运行详情确认已回到默认形态。

## 6. 验证矩阵与残留

| 层 | 测试 / 证据 | 覆盖 |
|:--|:--|:--|
| 静态护栏 | `apps/platform/docker/compose-isolation.test.mjs`（M85.7 新增） | 默认 compose 无宿主 socket / privileged；sandbox override 仅 rootless socket + profile sandbox；`WITH_DOCKER_CLI` 默认 false；含篡改样本反例防脆 |
| 单元 | `apps/platform/server/services/executor/sandbox-executor.test.ts`、`sandbox-self-check.test.ts`、`sandbox-failover.test.ts`、`sandbox-errors.test.ts` | 不可用探测 / `sandbox_unavailable` 错误分类 / 自检 / 镜像候选回退 |
| 配置与仓库选择 | `apps/platform/server/api/repos/index.test.ts`、`repos/[id].test.ts`、`server/schemas/repository.test.ts` | 每仓 `sandboxImage` 校验 / 清空 / 回显、`executorKind=sandbox` 接受 |
| 浏览器流程 | `apps/platform/tests/e2e/repos-crud.e2e.test.ts`（sandbox 入口字段）、`scans.e2e.test.ts`（case 11 降级横幅与文档链接） | 表单 / 运行详情可见性；e2e 默认不带真实 rootless daemon |
| 真实环境（外部） | gated `sandbox-report.e2e.test.ts` / `sandbox-fix.e2e.test.ts`、`WITH_DOCKER_CLI=true` 真实镜像构建 | 需要 rootless Docker、`SANDBOX_E2E_TOKEN` 等外部输入，当前未证实 |

**残留**：真实 rootless Docker 端到端与 `WITH_DOCKER_CLI=true` 镜像内 `docker --version` 真实构建尚未取得环境证据（见 `backlog.md`「待人工验收」）；默认 compose 仍为 container-only，不宣称所有执行已隔离。
