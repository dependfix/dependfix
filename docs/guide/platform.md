# 平台使用

> **本页解决什么**：把 dependfix 管理平台跑起来，完成凭据、仓库、扫描与结果查看的第一轮配置。**适合谁**：想集中管理多仓库告警、查看运行历史与 PR Check 的团队。只想在本地跑一次命令见 [快速开始](./quick-start.md)；完整部署、备份与排障见 [Docker 部署](./deployment.md)。

## 前置条件

- Docker 与 Docker Compose（或 Node.js `^22.24.0 || ^24.24.0 || ^26.15.0` + pnpm 源码运行）
- `AUTH_SECRET`（会话签名）与 `NUXT_ENCRYPTION_KEY`（凭据加密，32 字节随机值）
- `NUXT_PUBLIC_BETTER_AUTH_URL`：与对外访问地址一致（反向代理后必须是 HTTPS 对外地址）
- 一个可用的 GitHub 凭据：PAT（快速上手）或 GitHub App（多仓库、短时 token）

## 最短成功路径

```bash
cd apps/platform
docker compose pull
docker compose up -d
```

打开 `http://<host>:3000`，注册首个管理员（默认 `AUTH_BOOTSTRAP_ADMIN=true`），登录后在 Credentials 添加 GitHub 凭据。数据库迁移默认自动执行（`DATABASE_MIGRATIONS_RUN=true`）。

## 步骤与预期结果

1. **创建首个用户**：注册默认关闭（`REGISTRATION_DISABLED=true`）且库中无用户时，可临时设为 `false` 创建管理员，完成后改回 `true`。
2. **添加凭据**：Credentials → Add credential。PAT 需 `security-events: read`（Dependabot alerts 需 `Dependabot alerts: read`；`GITHUB_TOKEN` 恒 403）；需要提交 / PR 时另加 `contents: write` + `pull-requests: write`。
3. **导入仓库**：Repos → 批量导入。PAT 路径按 token 可见范围列出 owner；GitHub App 路径按 installation 可访问仓库推导（导入前必须先在 GitHub 安装 App 并授权目标仓库）。
4. **触发扫描**：单仓库「运行」或扫描页「全部运行」；批量任务在批次页查看进度与逐仓库结果。
5. **查看结果**：运行详情含日志、修复结论、交付分支 / PR；仪表板汇总告警与修复计数；PR Check 页监测 CI 状态并支持确认。
6. **只读集成**（可选）：API 密钥页创建只读密钥，供 `/api/v1` 与远程 MCP 取报告与运行数据。

预期结果：仪表板出现仓库与告警统计，扫描运行从 `pending` 进入 `running` 再到终态，运行详情可展开日志与修复明细。

## GitHub App 配置

平台支持 GitHub App 作为 PAT 的进阶替代：installation 范围限定 + 1 小时短时 token 轮换 + 真实 `[bot]` 身份 + per-installation 审计日志。PAT 仍是 CLI / Action / 单仓调试的默认路径。

**创建 App**：

1. GitHub 用户或组织设置 → Developer settings → GitHub Apps → New GitHub App（官方步骤：[创建 GitHub App](https://docs.github.com/zh/apps/creating-github-apps/registering-a-github-app/registering-a-github-app)）
2. 填写基本信息（App name / Homepage URL / Callback URL 可留空）
3. Repository permissions 推荐：
   - `Contents: Read & write`（提交并推送修复分支）
   - `Pull requests: Read & write`（创建 PR）
   - `Issues: Read & write`（基线红 issue 载体；仅 `baseline_red_carrier=issue` 时需要）
   - `Dependabot alerts: Read-only`（读取依赖告警）
   - `Checks: Read-only`（PR Check 状态轮询）
   - `Actions: Read & write`（仅 Actions 触发执行器需要）
   - `Metadata: Read-only`（必选）
4. Where can this GitHub App be installed：自部署选 `Only on this account`，SaaS 选 `Any account`
5. 创建后下载私钥（`.pem`，**仅显示一次**）

> 公钥指纹校验：`openssl rsa -in <your-app.pem> -pubout -outform DER | openssl sha256 -binary | openssl base64`，输出应与 App 设置页 "Public clients" 的指纹一致。

**在平台登记**：

1. Credentials → Add credential → Type 选 **GitHub App**
2. 填写 **App ID**（App 设置页 About）、**Installation ID**（仓库 Settings → Integrations → GitHub Apps → Configure，URL 末尾数字）、**Private Key (PEM)**；**Bot Login**（可选，App slug + `[bot]`，用于 PR 轮询识别与提交归属）
3. 保存后私钥用 `NUXT_ENCRYPTION_KEY` 加密存储（AES-256-GCM），永不返回明文

> **App 模式没有 Token 字段**：平台每次调用 GitHub 前用 App ID + PEM + Installation ID 现场换取 1 小时 installation token（进程内缓存，提前 5 分钟刷新，凭据编辑后自动失效）。若 App 未安装到目标账号或 Installation ID 错误，换取失败并提示检查 App ID / Installation ID / PEM。
>
> **提交归属**：平台用 installation token 查 `GET /users/{botLogin}`（未填则经 App JWT 读取 App slug）解析安装 bot 的 user id 与 login，生成 `{botUserId}+{login}@users.noreply.github.com` 作者；CLI / 自包含执行可用 `DEPENDFIX_GITHUB_APP_CONFIG` 的 `botUserId` + `botLogin` 生成同一作者。

**选择 PAT 还是 App**：

| 场景 | 推荐 |
|:--|:--|
| CLI 快速上手（`npx dependfix`） | PAT |
| GitHub Action（`uses: dependfix/dependfix@v1.1.0`） | PAT |
| 单仓调试 | PAT（最低摩擦） |
| 自部署平台多仓 org 巡检 | GitHub App（installation 范围限定） |
| 需要短时 token 轮换 + 真实 `[bot]` 身份 + 审计日志 | GitHub App |

> PAT 与 App 并存，互不替代；同一平台可同时保存多份 PAT 与 App 凭据，按仓库选择。

## 验证

- `/api/health` 返回服务与数据库状态（含 schema 自检）
- 登录后可创建凭据、导入仓库并触发一次扫描；运行详情能看到日志
- 需要沙箱执行时，`GET /api/sandbox/self-check` 返回 `available` 与 `reason`（见 [沙箱执行](./sandbox.md)）

## 失败与修复

| 症状 | 原因 | 处置 |
|:--|:--|:--|
| 登录回调 404 / 认证接口 500（日志提示未配置 `NUXT_PUBLIC_BETTER_AUTH_URL`） | 对外地址未设置或与反代不一致 | 生产显式配置且与对外地址一致 |
| 无法注册首个用户 | 注册被关闭且库中无用户 | 临时 `REGISTRATION_DISABLED=false` 创建管理员后改回 |
| 凭据保存报密钥错误 | 未设置 `NUXT_ENCRYPTION_KEY` | 配置 32 字节随机值后重启 |
| 凭据导入 500 / 仓库列表为空 | App 未安装或 Installation ID 错误 | 在 GitHub 安装 App 并授权仓库，核对 Installation ID |
| 页面 `Server Error`，日志 `no such column`，`/api/health` 报 `schema=drift` | 存量库缺列（迁移未执行） | 按 [部署排障 · schema 漂移恢复](../troubleshooting/deployment.md#schema-漂移恢复清单-no-such-column) 处理 |
| 扫描一直 `pending` 或批次失败 `orphan_run` | 异步队列没有消费者（自编排容器漏注入） | 确认容器有队列 worker 进程；单进程形态开 `NUXT_IN_PROCESS_WORKER=true`；详见 [部署排障 · 故障排查](../troubleshooting/deployment.md#故障排查) |
| 容器反复重启 / 权限错误 | `PUID` / `PGID` 与数据卷归属不匹配 | 设为宿主用户 uid:gid 或让入口自动 chown |

## 为什么

- **凭据最小权限**：凭据只用于目标仓库所需操作；App 的 installation 范围本身限制了可访问仓库，泄露面小于全量 PAT。
- **私钥与 token 不落盘明文**：App 私钥加密存储，installation token 只在内存缓存并定期轮换；日志与 UI 不回显密钥。
- **执行隔离**：平台容器内的扫描默认在 platform 容器内执行；需要更强隔离时切到沙箱（独立 rootless 容器），见 [沙箱执行](./sandbox.md)。
- **只读观测面**：`/api/v1` 与远程 MCP 为只读，API 密钥可限定权限范围与有效期，适合给外部看板取数。

## 下一步

- 完整部署、镜像变体与备份：[Docker 部署](./deployment.md)
- 沙箱执行器：[沙箱执行](./sandbox.md)
- 配置项全量：[配置说明](./configuration.md)
- 只读 API：[API v1](./api-v1.md)
