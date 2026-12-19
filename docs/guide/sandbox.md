# 沙箱执行

> **本页解决什么**：把扫描与修复放进独立的 rootless 容器执行，隔离目标仓库的依赖脚本。**适合谁**：owner / org 多仓库巡检、不可信仓库盘点、需要与平台容器解耦的自托管运维。只想单机跑一次见 [快速开始](./quick-start.md)。

## 前置条件

- Linux 内核（推荐 cgroup v2 ≥ 5.8；旧内核降级为 Node 内存软限制）
- Docker ≥ 20.10
- `uidmap` 包（提供 `newuidmap` / `newgidmap`）
- `/etc/subuid` 与 `/etc/subgid` 中当前用户有 ≥ 65,536 个从属 UID / GID（`grep ^$(whoami): /etc/subuid` 应非空）
- 已启用 user namespace（多数发行版默认开启；WSL2 / 容器内运行需额外配置）

## 最短成功路径

```bash
# 1. 安装并启动 rootless Docker daemon
sudo apt-get install -y docker-ce-rootless-extras
dockerd-rootless-setuptool.sh check
dockerd-rootless-setuptool.sh install
systemctl --user start docker.service
systemctl --user enable docker.service
sudo loginctl enable-linger "$USER"

# 2. 确认连到的是 rootless daemon
docker --context rootless info --format '{{.ServerVersion}}'
docker --context rootless info --format '{{.SecurityOptions}}'   # 输出含 rootless 即成功
```

容器形态的平台还需按下一步打开 docker CLI 并挂入 rootless socket。

## 步骤与预期结果

**1. 选择部署形态**（启用前先核对；`GET /api/sandbox/self-check` 会返回 `available` 与结构化 `reason`）：

| 部署形态 | 可行执行器 | 启用方式 | 说明 |
|:--|:--|:--|:--|
| 宿主 Dev（平台进程 / 裸进程） | container / sandbox | 宿主启动 rootless daemon 后：`DOCKER_HOST=unix:///run/user/$(id -u)/docker.sock pnpm --filter @dependfix/platform dev` | 自检应为 `available: true` |
| 容器默认（`docker-compose.yml`） | container | `docker compose up -d` | 平台镜像不含 docker CLI；`executorKind=sandbox` 的仓库启动即降级 `container`（`sandbox_unavailable`） |
| 容器 opt-in | container / sandbox | `WITH_DOCKER_CLI=true docker compose -f docker-compose.yml -f docker-compose.build.yml build`，再 `DEPENDFIX_IMAGE=caomeiyouren/dependfix:local SANDBOX_DOCKER_UID=$(id -u) SANDBOX_DOCKER_GID=$(id -g) docker compose -f docker-compose.yml -f docker-compose.sandbox.yml --profile sandbox up -d` | 只挂 rootless socket；完整步骤见 [Docker 部署](./deployment.md#沙箱执行器-可选) |

**2. 把仓库执行方式改为 sandbox**：

```bash
curl -X PUT /api/repos/{id} \
  -H 'Content-Type: application/json' \
  -d '{"executorKind": "sandbox"}'
```

预期结果：`report-only` 在独立容器内只读扫描；`fix` / `fix-and-pr` 在出站策略就位时于容器内 clone → 安装 → 修复 → 验证（不挂载宿主目录）。daemon 启动探测不可用时才降级 `container`（`sandbox_unavailable`）。

**3. 选择沙箱镜像**：默认跟随平台镜像的 registry（如平台用 ACR 则沙箱也走 ACR），再回退 Docker Hub / ghcr / ACR；每个源先 inspect 再限时 pull，首个可用即用。可用 `SANDBOX_IMAGE` 或 `SANDBOX_IMAGE_REPO` + `SANDBOX_IMAGE_TAG` 固定单源，也可在仓库设置里按仓库填写「沙箱镜像」。原生模块需源码编译时改用 `-full` 变体；镜像内已含 `/app/sandbox/bin.mjs` 与 skills。

**4. 可选运行时**：默认 `runc`；部署了 Sysbox 可切换（模块级读取，须在平台启动前设置）：`export SANDBOX_RUNTIME=sysbox-runc`。

**5. 回退 / 停用隔离**：将仓库执行方式改回平台容器：

```bash
curl -X PUT /api/repos/{id} \
  -H 'Content-Type: application/json' \
  -d '{"executorKind": "container"}'
```

平台侧不再叠加 `docker-compose.sandbox.yml`（或停止 `--profile sandbox` 容器），继续使用默认不含 docker CLI 的镜像；可用 `GET /api/sandbox/self-check` 核对当前状态与原因。设计口径与安全边界见[平台容器执行器仓库级隔离设计](../design/governance/platform-container-isolation.md)。

**交付与网络**：

- `fix` 在容器内提交并推送当前分支（`--commit --push`）；`fix-and-pr` 在容器内建分支、推送并创建 PR，结果回传 branch / commit / PR，平台不再二次 push / 建 PR。失败或取消时平台只清理结果声明的 `dependfix/` 分支（默认分支不动），并落 `delivery_branch_cleanup` 审计事件。
- push 失败（受保护默认分支 / 凭据失效）使运行判 `failed`；非 GitHub clone 源没有 push 凭据，`fix` 只提交不推送（改用 `fix-and-pr` 或 GitHub 源）。
- 出站由容器内 CLI 的运行级审计代理按 `DEPENDFIX_ALLOWED_DOMAINS`（平台注入）deny-by-default 约束，非白名单外联直接 502，运行判 `failed`（`network_violation`）。clone 基地址可用 `SANDBOX_CLONE_BASE_URL` 指向企业镜像 / 自建 Git（仅 GitHub 源注入凭据头），且该 host 必须命中同一白名单。

## 验证

- `GET /api/sandbox/self-check` 返回 `available: true` 与镜像候选 / 出站白名单
- 运行详情显示 `executor=sandbox`，日志出现容器内 `/app/sandbox/bin.mjs` 启动记录
- 需要独立核对沙箱镜像本身（自包含入口 / skills / 非 root / 工具链姿态）时，用仓库内 `apps/platform/docker/sandbox-smoke.sh`（如 `SMOKE_IMAGE=caomeiyouren/dependfix-sandbox:latest sh apps/platform/docker/sandbox-smoke.sh`）；CI 侧同脚本在 amd64 + arm64 上每周巡检

## 失败与修复

| 错误码 | 现象 | 根因 | 处置 |
|:--|:--|:--|:--|
| `sandbox_unavailable` | 启动探测失败 → `degraded`（业务结果完整，降级 container）；运行时 errno → `failed` | daemon 不可达 / docker CLI 缺失 / socket 权限不足 / 探测超时 | 调 `GET /api/sandbox/self-check` 看 `reason`：按上文启用；容器 opt-in 时确认 `WITH_DOCKER_CLI=true`、`PUID` / `PGID` 与 socket 属主一致 |
| `sandbox_image_unavailable` | `failed`，未启动容器 | 三源镜像均不可拉取 / daemon 内不存在 | 配置 `SANDBOX_IMAGE`（或 `SANDBOX_IMAGE_REPO` + `SANDBOX_IMAGE_TAG` / 仓库级「沙箱镜像」）；确认 daemon 可访问 registry |
| `sandbox_fix_requires_egress_policy` | `failed`，未 clone | `DEPENDFIX_NETWORK_AUDIT=false`（或运维经实例 options 显式清空白名单） | 保持审计开启（默认）并配置 `DEPENDFIX_ALLOWED_DOMAINS` |
| `sandbox_clone_host_not_allowed` | `failed`，未 clone | `SANDBOX_CLONE_BASE_URL` 非 https 或其 host 不在白名单 | 改为 https 并加入 `DEPENDFIX_ALLOWED_DOMAINS` |
| `sandbox_alert_source_unsupported` | `failed`，未执行 | 非 `github-dependabot` 告警源（`pnpm-audit` 会执行仓库代码） | 改用 dependabot 源，或该仓库走 container 执行 |
| `sandbox_mode_unsupported` | `failed`，未执行 | 扫描模式不在 `report-only` / `fix` / `fix-and-pr` | 修正扫描模式 |

降级目标 container 也不可用 → `failed`（`container_unavailable`）。场景差异见 [executor-sandbox.md §7.8.1](../design/governance/executor-sandbox-implementation.md#_7-8-1-两种降级场景的语义边界)；治理决议见 [沙箱与恶意依赖防护治理 §5](../design/governance/sandbox-security-governance.md#_5-治理决议与登记)。

## 为什么

沙箱的目标是让「执行不可信代码」不接触平台容器与宿主：

- **独立 PID / Mount namespace**：平台漏洞不直接蔓延到沙箱；沙箱内写操作不落到宿主目录。
- **rootless daemon**：daemon 本身以非 root 运行，容器逃逸不等于宿主 root。
- **出站审计代理**：默认拒绝非白名单外联，clone + registry + 验证依赖都可审计。

**反模式（绝对禁止）**：

- **挂宿主 `/var/run/docker.sock`**：等价于授予宿主 root 权限（任意用户可起特权容器接管宿主），属设计使然的等价提权，不依赖具体漏洞。参见 [沙箱与恶意依赖防护治理 §3](../design/governance/sandbox-security-governance.md)。
- **DinD `--privileged` 启动 sandbox**：[CVE-2019-5736](https://unit42.paloaltonetworks.com/cve-2019-5736/) runc 覆写 `/proc/self/exe` 逃逸与 [CVE-2024-21626](https://github.com/advisories/GHSA-xr7r-f8xq-vfvv) runc 工作目录文件描述符泄漏都与 `--privileged` 强绑定，rootless mode 默认关闭。
- **平台容器内启动 rootless daemon 充当 sandbox**：破坏独立 namespace 目的，平台漏洞直接蔓延到 sandbox。

完整设计与 RuntimeAdapter 抽象见 [executor-sandbox.md §7](../design/governance/executor-sandbox-implementation.md#_7-sandbox-执行器设计)；K8s + Helm 预留见 [部署与运行观测分片](../design/governance/executor-sandbox-deployment-observability.md#_7-5-k8s-helm-部署预留-非-m10-范围)。

## 下一步

- 平台部署与升级：[Docker 部署](./deployment.md)
- 平台使用与凭据：[平台使用](./platform.md)
- 安全基线与发布门禁：[安全规范](../standards/security.md)
