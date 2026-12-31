# 平台环境变量（apps/platform）

> 本页是管理平台（`apps/platform`）环境变量的完整参考：注入方式、基础 / 数据库 / 认证 / 邮件 / 队列 / 执行器沙箱 / 通知 / 日志 / 可观测性 / 远程日志聚合 / Docker 部署变量。
> 部署步骤见 [Docker 部署](../guide/deployment.md)；Token 配置见 [Token 配置](../guide/token-configuration.md)。

管理平台（`apps/platform`）通过 compose 的 `apps/platform/.env` 注入环境变量。

- **快速启动（极简）**：`cp apps/platform/.env.example .env` → 至少设置 `AUTH_SECRET`（+ 用凭据功能时 `NUXT_ENCRYPTION_KEY`）。
- **完整变量**：`apps/platform/.env.full.example`（含全部变量 + 默认值 + 分节）。
- **完整部署步骤**：见 [Docker 部署](../guide/deployment.md)。

> ⚠️ **注入方式（关键）**：默认 `docker-compose.yml` **无 `env_file`**，仅把一组白名单变量经 `${...}` 插值转发进容器（**compose 名 → 容器名**）：
> `PORT` · `PUID`/`PGID` · `AUTH_SECRET`→`NUXT_AUTH_SECRET` · `DATABASE_PATH` · `DATABASE_MIGRATIONS_RUN` · `NUXT_ENCRYPTION_KEY` · `REGISTRATION_DISABLED`→`NUXT_REGISTRATION_DISABLED` · `NUXT_PUBLIC_BETTER_AUTH_URL` · `NUXT_REDIS_URL`（硬编码） · `QUEUE_ENABLED`/`QUEUE_JOB_RETRIES`/`QUEUE_BACKOFF_MS`→`NUXT_*` · `QUEUE_WORKER`→`DEPENDFIX_QUEUE_WORKER` · `DEPENDFIX_QUEUE_WORKER_SLOW_RETRY_SECONDS` · `IN_PROCESS_WORKER`→`NUXT_IN_PROCESS_WORKER` · `STALE_CLEANUP_RUNNING_GRACE_MS`/`STALE_CLEANUP_PENDING_GRACE_MS` · `PNPM_CONFIG_STORE_DIR` · `LOG_DIR`/`LOG_LEVEL`/`LOGFILES` · `SMTP_HOST`/`SMTP_PORT`/`SMTP_USER`/`SMTP_PASS`/`SMTP_FROM`→`NUXT_SMTP_*` · `SANDBOX_IMAGE`/`SANDBOX_IMAGE_REPO`/`SANDBOX_IMAGE_TAG`/`SANDBOX_IMAGE_PULL_TIMEOUT_MS`/`SANDBOX_REGISTRY_PROBE_TIMEOUT_MS`/`SANDBOX_NPM_REGISTRY`/`SANDBOX_CLONE_BASE_URL`/`DEPENDFIX_ALLOWED_DOMAINS`/`DEPENDFIX_AUDIT_NO_PROXY`/`DEPENDFIX_NETWORK_AUDIT` · `DEPENDFIX_IMAGE`/`DEPENDFIX_BUILD_IMAGE`。
> 下方表中**白名单之外**的变量（OAuth / OIDC / `AUTH_MODE` / `DATABASE_TYPE|URL|SSL|SYNCHRONIZE` / `BACKUP_*` / `RUN_WORK_ROOT` / `SANDBOX_RUNTIME` / `DEPENDFIX_AI_*` / `ACTION_STATUS_MONITOR_ENABLED` / 通知类等）**默认不会进容器**，需自行追加到 compose 的 `environment:`（Nuxt runtimeConfig 变量须用 `NUXT_` 前缀）或用 `docker run -e` 注入。
>
> ⚠️ **Nuxt 运行时覆盖前缀**：平台是 Nuxt 应用，`runtimeConfig` 运行时覆盖**只认 `NUXT_` 前缀**——compose 变量 `AUTH_SECRET` → 容器 `NUXT_AUTH_SECRET`；`REGISTRATION_DISABLED` → `NUXT_REGISTRATION_DISABLED`。构建期烘焙的 env（如 `AUTH_MODE`）运行期须用 `NUXT_` 前缀覆盖，否则静默回退默认值。直读 `process.env` 的服务端变量（`DATABASE_*` / `CLONE_*` / `DEPENDFIX_*` 等）按原名注入。

## 基础与必填

| 变量（compose / 容器名） | 必填 | 默认值 | 说明 |
|:---|:---:|:---|:---|
| `AUTH_SECRET` → `NUXT_AUTH_SECRET` | ✅ 生产 | `change-me-to-a-random-secret` | better-auth 会话签名密钥；生产必须设为强随机值（`openssl rand -hex 32`） |
| `NUXT_ENCRYPTION_KEY` | ✅ 用凭据功能 | 空 | 凭据 AES-256-GCM 加密密钥（32 字节随机值）；留空禁用凭据管理功能 |
| `PORT` | — | `3000` | 平台监听端口 |
| `NUXT_PUBLIC_BETTER_AUTH_URL` | ✅ 生产 | 空 | 对外访问地址；better-auth `baseURL` 与 `trustedOrigins` 的唯一来源。生产缺失时首个认证请求被拒绝（fail-closed，防 Host 头污染密码重置 / 验证邮件链接） |
| `NUXT_PUBLIC_BASE_URL` | — | 空 | 兼容旧变量名（读取回退）；新部署统一用 `NUXT_PUBLIC_BETTER_AUTH_URL` |
| `NUXT_PUBLIC_DEFAULT_BRANCH` / `DEFAULT_BRANCH` | — | `main` | 新建仓库默认分支（构建期注入） |
| `NUXT_PUBLIC_ALLOW_MAJOR_UPGRADE_DEFAULT` | — | `false` | 新建仓库「允许跨大版本升级」开关默认值（**运行期**生效；需自行加入 compose `environment:`，白名单外变量不会自动转发）。仅影响新建仓库，既有仓库保持原值；不改变引擎 CLI / Action 的显式 `--allow-major-upgrade` 通道 |
| `ALLOW_MAJOR_UPGRADE_DEFAULT` | — | `false` | 同上（仅**构建期**生效：构建镜像时注入，运行期设置无效） |
| `MACHINE_ID` | — | 进程 PID % 1024 | 雪花 ID 机器 ID（0-1023）；多实例建议显式指定 |

## 数据库与备份

| 变量 | 必填 | 默认值 | 说明 |
|:---|:---:|:---|:---|
| `DATABASE_PATH` | — | `data/dependfix.sqlite` | SQLite 数据库文件路径（compose 注入 `/app/data/dependfix.sqlite`） |
| `DATABASE_TYPE` / `DATABASE_URL` | — | 自动推断 | 非 SQLite 后端（PostgreSQL 等） |
| `DATABASE_SSL` / `DATABASE_CHARSET` / `DATABASE_TIMEZONE` / `DATABASE_ENTITY_PREFIX` | — | 空 | 数据库连接调节 |
| `DATABASE_SYNCHRONIZE` | — | `false` | TypeORM 自动同步；⚠️ 生产禁止开启（[工程实践判例 EP-17](../design/governance/engineering-practice-notes.md)） |
| `DATABASE_MIGRATIONS_RUN` | — | 镜像内 `true` | 启动时自动执行 pending migration（全新库自动建表） |
| `DEPENDFIX_MIGRATIONS_ONLY` | — | `false` | 内部：迁移专用模式（`docker/init-db.sh` 使用） |
| `BACKUP_SKIP` | — | `false` | 跳过启动期备份（仅 e2e 等场景） |
| `BACKUP_RETENTION_COUNT` | — | `5` | 启动期备份保留份数 |

## 认证与社交登录

| 变量 | 必填 | 默认值 | 说明 |
|:---|:---:|:---|:---|
| `AUTH_MODE` | — | `public` | 认证模式：`enterprise`（OIDC SSO + 邮箱域名白名单）/ `public`（GitHub/Google OAuth + 邮箱域名黑名单） |
| `REGISTRATION_DISABLED` | — | `true` | 关闭注册（保留登录）；**安全默认关闭**。首次部署临时设 `false` 创建管理员，完成后改回 `true` |
| `AUTH_BOOTSTRAP_ADMIN` | — | `true` | 首个注册用户自动成为 admin 的开关（运行期覆盖 `NUXT_BOOTSTRAP_ADMIN`）；持续开放注册的公开部署应设 `false`，避免抢注 |
| `ALLOWED_EMAIL_DOMAINS` | — | 空 | enterprise 白名单（逗号分隔）；空 = 关闭自动开通 |
| `BLOCKED_EMAIL_DOMAINS` | — | 空 | public 黑名单（逗号分隔） |
| `NUXT_PUBLIC_ALLOWED_EMAIL_DOMAINS` | — | 空 | 前端白名单提示（黑名单不暴露） |
| `BETTER_AUTH_TRUSTED_ORIGINS` | — | 空 | trustedOrigins 追加列表（基址之外的额外 origin，逗号分隔）；无通配兜底 |
| `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` | — | 空 | GitHub OAuth（public 模式；两者齐备才启用） |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | — | 空 | Google OAuth（public 模式；两者齐备才启用） |
| `OIDC_DISCOVERY_URL` / `OIDC_ISSUER` | — | 空 | OIDC SSO（enterprise；discovery/issuer + clientId + clientSecret 齐备才启用） |
| `OIDC_CLIENT_ID` / `OIDC_CLIENT_SECRET` | — | 空 | OIDC 客户端凭据 |
| `OIDC_AUTHORIZATION_URL` / `OIDC_TOKEN_URL` / `OIDC_USERINFO_URL` / `OIDC_SCOPES` | — | 空 / `openid,profile,email` | 无 discovery 的 IdP 手动端点覆盖 |

## 邮件（SMTP）

> 传输固定超时（不可经 env 调整）：建连 60s / 问候 60s / socket 120s；socket 必须小于周报检查节拍 15 分钟，启动期违反会输出 warn（口径见 [平台通知设计 §6.5](../design/governance/platform-notification.md#_6-5-周汇总触发)）。

| 变量 | 必填 | 默认值 | 说明 |
|:---|:---:|:---|:---|
| `SMTP_*`（compose 插值名）→ 容器 `NUXT_SMTP_*` | — | 空 / `587` | 配置后启用邮箱验证与密码重置；未配置自动跳过。**运行时覆盖只认 `NUXT_SMTP_*`**（裸 `SMTP_*` 只在构建期求值，容器内注入无效）；是否启用由 `smtpHost` 是否非空在运行时派生，无独立开关变量 |

> ⚠️ **启用顺序（存量账号）**：邮箱验证一旦启用，`email_verified = false` 的存量账号登录会直接返回 `EMAIL_NOT_VERIFIED`（403）。
> 注入 `NUXT_SMTP_HOST` 前须先二选一：① 先上线「未验证邮箱自助恢复」（登录页重发验证邮件）；② 由 DBA 备份后直接更新存量账号的 `user.email_verified`（属运维兜底，非产品能力，平台不提供手动置位）。
> **生效前提**：新镜像 + 新 `docker-compose.yml`（5 项 `NUXT_SMTP_*` 转发）**同时到位**；只换镜像而沿用旧 compose，`.env` 里的 `SMTP_*` 仍不会进容器（表现为症状完全不变）。
> **回滚**：移除 `NUXT_SMTP_HOST` 即回到「不强制验证」（派生值转 false）。旧镜像的开关在构建期被烘焙为 false，需重建镜像后才会按 host 派生。

## 扫描队列与 Redis

| 变量 | 必填 | 默认值 | 说明 |
|:---|:---:|:---|:---|
| `REDIS_URL` | — | `redis://127.0.0.1:6379` | BullMQ 队列；Redis 可达 + 版本 ≥ 5.0 + 有消费者时异步，否则降级同步。默认 compose 将容器内 `NUXT_REDIS_URL` 硬编码为 `redis://redis:6379`（指向内置 redis），本变量仅自行编排 / 直连进程时生效 |
| `QUEUE_ENABLED` | — | `auto` | `auto` / `true`（强制异步）/ `false`（强制同步）。compose 白名单内（→ `NUXT_QUEUE_ENABLED`） |
| `QUEUE_JOB_RETRIES` / `QUEUE_BACKOFF_MS` | — | 空 | 队列任务重试次数 / 退避时长（`5000` 或 `5s`；compose 白名单内 → `NUXT_*`） |
| `QUEUE_WORKER` → `DEPENDFIX_QUEUE_WORKER` | — | compose `1` / 入口 `0` | 独立 worker 进程消费队列（消除 BullMQ 锁续期失败）；`0` 回退单进程。⚠️ **compose 侧名为 `QUEUE_WORKER`** |
| `DEPENDFIX_QUEUE_WORKER_SOCKET` | — | `/tmp/dependfix-queue-worker.sock` | worker 内部 socket 路径（白名单外，容器内名） |
| `DEPENDFIX_QUEUE_WORKER_SLOW_RETRY_SECONDS` | — | `300` | worker 连续快速失败超上限后的慢重试间隔（秒，范围 1-3600，非法 / 0 回退 300）；不永久放弃重启，避免任务无声挂起。compose 已转发 |
| `DEPENDFIX_ROLE` | — | 入口按进程注入（worker / server） | 进程角色：`worker` 跳过 HTTP-only 插件（周期清理 / 版本戳），避免重复 DB 查询与日志噪声；单进程形态由入口归一化为 `server`（等价于未设置：不跳过任何插件）；直连进程不设置。白名单外，容器内名；口径见 [设计稿 §9](../design/governance/executor-process-isolation.md#_9-队列执行进程隔离-运行时形态) |
| `IN_PROCESS_WORKER` → `NUXT_IN_PROCESS_WORKER` | — | `true`（compose）/ `false`（直连进程） | 进程内 worker（单进程部署唯一消费者）；默认值以 compose 转发为准 |
| `STALE_CLEANUP_INTERVAL_MS` | — | `300000` | 孤儿任务清理节拍（毫秒；支持 `5m`） |
| `STALE_CLEANUP_RUNNING_GRACE_MS` | — | `300000` | running run 超过执行超时后的宽限期（毫秒，> 0；支持 `5m`；非法 / 0 回退默认）；超过即判 `orphan_run`。compose 已转发 |
| `STALE_CLEANUP_PENDING_GRACE_MS` | — | `300000` | pending run 在「无消费者 / job 归属终态」时进入孤儿判定前的最短等待（毫秒，> 0；支持 `5m`；非法 / 0 回退默认）；无消费者分支额外要求 job 年龄 ≥ 2× 该值。compose 已转发 |

## 执行器 / 沙箱 / 扫描

| 变量 | 必填 | 默认值 | 说明 |
|:---|:---:|:---|:---|
| `RUN_WORK_ROOT` | — | `data/runs` | 运行工作根目录（clone / 执行产物） |
| `EXECUTION_TIMEOUT_MS` | — | `1800000`（30 分钟） | 单仓库执行**全局默认**超时，支持 `30m` / `1h` 等写法；仓库可在「执行预算（高级）」覆盖，覆盖值受 `DEPENDFIX_MAX_EXECUTION_TIMEOUT_MS` 封顶约束。越界（< 1 分钟 / > 24 小时）/ 非法值回退默认 |
| `DEPENDFIX_MAX_EXECUTION_TIMEOUT_MS` | — | `3600000`（60 分钟） | 执行上限**封顶值**（范围 30 分钟–4 小时，支持 `1h` / `90m`；越界回退默认）；队列 Worker 锁时长按该值同源（`lockRenewTime` 取半），env 变更需重启进程 |
| `DEPENDFIX_INSTALL_TIMEOUT_MS` | — | `300000`（5 分钟） | 安装类命令超时（引擎内依赖安装与锁文件修复链共用一处解析器），支持 `5m` / `90s`；越界（< 10 秒 / > 30 分钟）/ 非法值回退默认。超时后引擎按运行级取消终止子进程树 |
| `DEPENDFIX_VERIFY_TIMEOUT_MS` | — | `600000`（10 分钟） | 验证链单命令超时（默认链与 CI 镜像脚本共用，**默认链内的 `pnpm install` 仍按本条计时**；修复器安装链的 `DEPENDFIX_INSTALL_TIMEOUT_MS` 不受影响）；支持 `10m` / `90s`，须落在 10 秒–30 分钟，越界 / 非法回退默认 |
| `CLONE_TIMEOUT_MS` | — | `300000` | git clone 超时（毫秒；支持 `5m`） |
| `CLONE_MAX_RETRIES` | — | `3` | clone 最大重试次数 |
| `PNPM_CONFIG_STORE_DIR` | — | `/app/data/pnpm-store`（入口派生） | 目标仓库依赖安装共用的 pnpm store 目录：默认在数据卷内，跨 run / 容器重建复用。入口以**运行身份写探针**判定可用性（覆盖只读挂载）；不可用（只读 / 权限不足 / 非绝对路径）时 warn 并回退 pnpm 自身默认落点（数据卷形态为 `/app/data/.pnpm-store`，仅工作区在镜像层时才在 `$HOME` 下；每次冷安装，不阻断），同时检出数据卷根遗留的 `.pnpm-store` 并告警。自定义路径的父目录须对 `PUID`/`PGID` 可进入，且与 `RUN_WORK_ROOT` 同文件系统才走硬链接。清理用 `pnpm store prune`（见 [pnpm store 与依赖缓存](../guide/deployment.md#pnpm-store-与依赖缓存)） |
| `SANDBOX_RUNTIME` | — | `runc` | 沙箱 OCI runtime |
| `SANDBOX_IMAGE` | — | 候选首项（跟随平台 registry，回退 Docker Hub / ghcr / ACR） | 沙箱镜像完整引用（默认 slim 镜像，约 320MB；须在目标 rootless daemon 内可拉取 / 已存在）。仓库级 `sandboxImage` 优先于此值 |
| `SANDBOX_IMAGE_REPO` | — | 跟随平台 registry，回退 Docker Hub → ghcr → ACR | 未设 `SANDBOX_IMAGE` 时的镜像仓库（固定单一源；需要源码编译回退时用 `…/dependfix-sandbox-full`）。未设置时默认跟随平台 registry，再回退 Docker Hub / ghcr / ACR（ACR 置末以减少其负荷） |
| `SANDBOX_IMAGE_TAG` | — | 平台构建版本；未知则 `latest` | 未设 `SANDBOX_IMAGE` 时的镜像 tag |
| `SANDBOX_NPM_REGISTRY` | — | — | 容器内 npm registry 覆盖（沙箱不继承宿主 `~/.npmrc`）。直连 `registry.npmjs.org` 被阻断的网络必须设置（如 `https://registry.npmmirror.com`），否则安装卡在 TCP 连接直到命令超时；设置后注入 `pnpm_config_registry` / `npm_config_registry`，并把该 host 自动并入出站白名单；**必须 https 且不含内嵌凭据**，不合格时整体忽略（仅日志告警，行为回退仓库 / pnpm 默认） |
| `SANDBOX_REGISTRY_PROBE_TIMEOUT_MS` | — | `5000` | 沙箱 fix / fix-and-pr 在 clone / 安装前的安装源 TCP 连通性预检超时（1s-30s，越界回退 5s）。不可达时快速失败并归 `registry_unreachable`（stage=install / kind=transient），不再等逐条命令吃满超时 |
| `SANDBOX_IMAGE_PULL_TIMEOUT_MS` | — | `300000` | 三源预检时单个镜像拉取上限（本地缺失才拉取；失败自动尝试下一源） |
| `SANDBOX_CLONE_BASE_URL` | — | `https://github.com` | 沙箱 fix 的 clone 基地址（企业镜像 / 自建 GitLab / Gitee 用，**必须为 https**；仅对 `https://github.com` 注入凭据头，其它源匿名 clone）。**其 host 必须同时加入 `DEPENDFIX_ALLOWED_DOMAINS`**，否则运行判 `failed`（`sandbox_clone_host_not_allowed`） |
| `DEPENDFIX_NETWORK_AUDIT` | — | `true` | 执行期外联审计开关（沙箱 fix 的第二道闸）。设为 `false` 时 fix / fix-and-pr 会被拒绝（`sandbox_fix_requires_egress_policy`）；平台进程内 container 执行时 report-only 也不再记录外联违规（沙箱内审计由容器内 CLI 默认开启，不受此值影响） |
| `DEPENDFIX_ALLOWED_DOMAINS` | — | 空（仅默认白名单） | 出站白名单追加域（逗号分隔，支持 `*.example.com`）；默认必需域为 github.com / api.github.com / *.npmjs.org。条目只写 host（不带协议与端口，`*.example.com` 表示子域）。换 clone 源时必须把该 host 追加进来 |
| `DEPENDFIX_AUDIT_NO_PROXY` | — | 空 | 操作者级审计 no-proxy 豁免（逗号分隔裸 host，拒绝通配 / URL / 端口 / 路径），供目标仓库 nock 等 HTTP mock 套件使用；仅在父环境无代理、审计代理实际注入时并入 `NO_PROXY` / `no_proxy`。**这些 host 完全绕过审计代理：既不被记录，也不受 deny-by-default 502 阻断**；未列入的 host 仍 502 并记违规；实际生效面写入报告 `networkAuditExemptHosts`。沙箱 fix / fix-and-pr 由平台显式转发；沙箱 report-only 不转发（不跑目标仓库验证链），进程内 container 执行器 report-only 仍继承宿主 env |
| `DEPENDFIX_SANDBOX_ENTRY` | — | `/app/sandbox/bin.mjs` | 沙箱自包含 CLI 入口（仅本地联调 / 排障用） |
| `DEPENDFIX_SANDBOX_SKILLS_DIR` | — | `/app/sandbox/skills` | 随 bundle 复制的 skills 根目录（仅排障用） |
| `HTTP_PROXY` / `HTTPS_PROXY` / `ALL_PROXY` | — | 空 | 出站代理（引擎验证阶段） |
| `DEPENDFIX_SUPPRESS_LOCAL_EXECUTION_WARNING` | — | `false` | 抑制「本地非容器执行」安全警告（仅本地排障） |
| `DEPENDFIX_PLATFORM_WAIVER_MODE` | — | `off` | 平台扫描的告警豁免模式（白名单外，需自行加入 compose `environment:` 或 `docker run -e`）：仅 `off` / `report`；`report` 读取仓库 `.github/dependfix-waivers.json` v0.1/v0.2（report-only 无 clone 时经 GitHub Contents API 只读回退）做只读预览（含 Code Scanning / dismissed false-positive / test-only observe），结果写入 `disposition=waived` 与 `waiverReport`，不剔除告警、不改修复 / PR 行为（仅 additive 持久化豁免字段与报告，不改变既有 `fixStatus` 等语义）；平台通知 / 高危摘要 / 周报对 `disposition=waived` 抑制（test-only `observed` 保留，API/UI 仍展示 waived 与审计；旧批次不追溯）；`enforce` 或非法值 fail-closed 回退 `off` 并告警。兼容别名 `DEPENDFIX_WAIVER_MODE` |
| `DEPENDFIX_PLATFORM_CODE_SCANNING` | — | `false` | 平台扫描显式启用 Code Scanning 告警源（白名单外；仅 `true` / `1` 生效）。默认关闭；开启后执行凭据须具备 `security-events: read`（fine-grained PAT 的 Code scanning alerts: read），不硬编码 secret。兼容别名 `DEPENDFIX_CODE_SCANNING` |
| `ACTION_STATUS_MONITOR_ENABLED` | — | `false` | 依赖更新 PR check 状态监测总开关；启用前需 PAT credential + 有 PR 活动 |
| `DEPENDFIX_AI_PROVIDER` / `_MODEL` / `_BASE_URL` / `_API_URL` / `_API_KEY` / `_TRIGGER` | — | 空 | 平台扫描内引擎的 AI 研判配置（按组织级 AI 配置注入） |

> **资源建议**：控制面（仅 UI / API）最低 1 CPU / 1 GB；默认单容器 / worker 执行安装与验证时建议 ≥ 2 CPU / 8 GB（4 GB 已验证会 OOM）。启动日志 `[resource]` 会打印 cgroup / 宿主内存上限与并发；低于建议仅 `warn`，不阻断。运行记录 `scan_run` 的 `memory_max_bytes` / `peak_rss_bytes` / `oom_killed` 可查询，不可采集时为 `NULL` 且原因见 `resource_json.degradedReason`。Redis 不可用 / 入队失败时 HTTP 进程会降级同步执行，此时同样按执行面 8 GB 准备。详见 [Docker 部署 → 资源规格](../guide/deployment.md#资源规格)。

## 通知

| 变量 | 必填 | 默认值 | 说明 |
|:---|:---:|:---|:---|
| `DEPENDFIX_NOTIFICATION_ENABLED` | — | `true` | 通知总开关；`false` 熔断全部邮件（含平台事件） |
| `DEPENDFIX_NOTIFICATION_RECIPIENT_CAP` | — | `50` | 单封邮件收件人上限 |
| `DEPENDFIX_ENV_ALERT_RECIPIENTS` | — | 组织内 admin/org_admin 邮箱 | 环境告警邮件收件人（逗号分隔，覆盖默认） |
| `DEPENDFIX_WEEKLY_DIGEST_HOUR` | — | `9` | 周汇总触发小时（0-23，服务器时区；非法值回退 9）；组织与个人同时开启后生效 |
| `DEPENDFIX_LOCALE` | — | `zh-CN` | 通知邮件语言（`zh-CN` / `en-US`） |

## 日志

| 变量 | 必填 | 默认值 | 说明 |
|:---|:---:|:---|:---|
| `LOG_DIR` | — | `/app/data/logs`（入口派生 `$DATA_DIR/logs`） | 进程级日志目录（按日轮转 + 31 天保留；错误另落 `YYYY-MM-DD.errors.log`）。自定义 `DATA_DIR` 时跟随数据卷；自定义路径建议用绝对路径 |
| `LOG_LEVEL` | — | `info` | 日志级别：`error` / `warn` / `info` / `http` / `verbose` / `debug` / `silly`；控制台与文件同级过滤；非法值回退 `info` 并输出 warn |
| `LOGFILES` | — | `true` | 是否写文件（`true/false` · `1/0` · `yes/no` · `on/off`）；`false` 时仅保留 stdout / stderr（`docker logs` 仍可用），非法值回退默认并 warn。目录不可写时自动回退控制台并 warn |

> 通道分工：进程级日志（启动 / 队列 / 执行器 / 通知）走统一 logger 落文件；单次 run 的引擎输出仍由 `MemoryLogger` 收集到 `ScanRun.logsJson`（控制台可见，不重复写日志文件）。排障命令与保留策略见 [Docker 部署 → 日志文件](../guide/deployment.md#日志文件)。

## 可观测性（Sentry，可选）

| 变量 | 必填 | 默认值 | 说明 |
|:---|:---:|:---|:---|
| `SENTRY_DSN` | — | 空 | 服务端 Sentry DSN。**为空即完全关闭**（SDK 不初始化、零出网）；配置后未捕获异常 / API 5xx / worker 异常 / 执行失败 / 通知失败 / 周报异常上报 |
| `NUXT_PUBLIC_SENTRY_DSN` | — | 空 | 浏览器端 DSN（运行时 `NUXT_PUBLIC_` 覆盖通道）。DSN 是公开的**事件摄取**凭据：可写入事件，不能读取数据或改配置；泄露风险为事件注入与配额消耗。**不回落到服务端 `SENTRY_DSN`**，浏览器采集须显式开启 |
| `SENTRY_ENVIRONMENT` / `NUXT_PUBLIC_SENTRY_ENVIRONMENT` | — | `NODE_ENV`，再回退 `development` | Sentry environment 维度（值为空串时按未配置回退；建议生产显式设为 `production`） |
| `SENTRY_ERRORS_SAMPLE_RATE` / `NUXT_PUBLIC_SENTRY_ERRORS_SAMPLE_RATE` | — | `1` | 错误事件采样率（0-1）；服务端读前者，浏览器端运行期覆盖读后者（构建期回退前者）。非法值回退默认；服务端输出 warn |
| `SENTRY_TRACES_SAMPLE_RATE` / `NUXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE` | — | `0.1` | 事务 / Web Vitals 采样率（0-1；通道与回退同上） |

> release / commit 无需单独配置：复用构建期版本戳 `NUXT_BUILD_VERSION` / `NUXT_BUILD_COMMIT`（见 [平台规范 §10.6](../standards/platform.md#_10-6-队列执行进程隔离-独立-worker-进程) 的 10.7 条）。容器部署时以上变量须在 compose 的 `environment` 白名单内（仓库内 `apps/platform/docker-compose.yml` 已声明，空值即关闭）。采集字段、关闭项与脱敏边界见 [平台可观测性设计](../design/governance/platform-observability.md)。

## 远程日志聚合（Axiom，可选）

| 变量 | 必填 | 默认值 | 说明 |
|:---|:---:|:---|:---|
| `AXIOM_API_TOKEN` | 启用时必填 | 空 | Axiom API token（Bearer）。**仅服务端读取**，禁止写入 `NUXT_PUBLIC_*`、日志、截图或 issue |
| `AXIOM_DATASET_NAME` | 启用时必填 | 空 | 目标数据集（当前 `dependfix`） |
| `AXIOM_DOMAIN` | — | `api.axiom.co` | 摄取域；允许带 `https://` 或裸域。**非法值（http / userinfo / 路径 / 非 443 端口 / 非法主机）回退 `api.axiom.co` 并 warn**（不回显原值）；EU 可用 `api.eu.axiom.co`。token 只会发往该域（运维可控信任面） |
| `AXIOM_LOG_LEVEL` | — | `warn` | 只接受 `warn` / `error`；`info` 及任何其它值视为非法并回退 `warn` |
| `AXIOM_FLUSH_INTERVAL_MS` | — | `5000` | 批量刷新间隔，范围 100–3,600,000；越界回退默认值并 warn |
| `AXIOM_BATCH_SIZE` | — | `50` | 单批上限，范围 1–1000；越界回退默认值并 warn |
| `AXIOM_TIMEOUT_MS` | — | `5000` | 单次请求超时，范围 100–60,000；越界回退默认值并 warn |

> **闸门**：`AXIOM_API_TOKEN` 与 `AXIOM_DATASET_NAME` **同时非空且 dataset 合法**（不允许 `.` / `..` / 控制字符）才启用；任一缺失 / 非法 → 完全关闭、零出网。半配置至少输出一次 warn（dataset 非法时另有 warn），且不回显取值。只转发**进程级** `warn` / `error`（含致命行），运行级 `MemoryLogger` 与 `console.*` 不接入；失败只丢弃该批 + 计数 + 限流 warn，连续 5 次失败熔断 60s。运行详情响应始终包含 `axiomQuery`：启用时为由 dataset 与 `runId` 生成的 APL 片段，未启用时为 `null`（前端据此不渲染入口）；token 不下发，dataset 仅以片段形式出现（非凭据）。设计与 APL 检索口径见 [Axiom 远程日志聚合设计](../design/governance/axiom-remote-logging-m79.md)。

## Docker / 部署

| 变量 | 必填 | 默认值 | 说明 |
|:---|:---:|:---|:---|
| `PUID` / `PGID` | — | `100` / `101` | 运行身份（数据卷与 `$HOME` 所有权）；为 `0` 时入口 fail-closed 拒绝启动 |
| `RUN_USER` | — | `dependfix` | 运行用户名 |
| `DEPENDFIX_ALLOW_ANY_DIR` | — | `0` | 放开 chown 作用域到 `/app` 与 `/home` 之外（高级用法） |
| `DEPENDFIX_IMAGE` / `DEPENDFIX_BUILD_IMAGE` | — | `caomeiyouren/dependfix:latest` / `:local` | 镜像选择 / 本地构建镜像名 |
| `DEPENDFIX_USE_LOCAL_BUILD` | — | `0` | 部署脚本使用本地构建镜像 |
| `NUXT_BUILD_VERSION` / `NUXT_BUILD_COMMIT` | — | `unknown` | 部署产物版本戳（构建期 `--build-arg` 注入，运行时只读，经 `GET /api/health` 与启动日志核对；同一值作为每次 run 的构建版本回执落库并在运行详情展示；部署侧一般无需设置） |

> **内部 / 测试变量**（生产勿设）：`NODE_ENV` / `E2E_TEST` / `E2E_RATE_LIMIT_RELAX` / `NUXT_E2E_FIXTURES_ALLOWED` / `NUXT_E2E_FIXTURES_TOKEN` / `AUTH_TRACE` / `CI`——口径见 `apps/platform/.env.full.example` §10。CLI 与 MCP 的变量（`DEPENDFIX_GITHUB_TOKEN` / `DEPENDFIX_MCP_REPORT_DIR` / `PNPM_VERSION` 等）见本文档前文与对应包 README。
