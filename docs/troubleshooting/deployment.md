# 部署排障

> **本页解决什么**：排查自部署平台（Docker / Compose）启动、迁移、权限、镜像变体与队列相关的常见故障，按「症状 → 原因 → 修复 → 验证」给出可复制命令。
> 适合：自托管运维与排障。部署步骤见 [Docker 部署](../guide/deployment.md)；环境变量见 [平台环境变量](../reference/platform-environment.md)；队列变量见 [平台环境变量 → 扫描队列与 Redis](../reference/platform-environment.md#扫描队列与-redis)。

## 症状速查

| 症状 | 先看 |
|:--|:--|
| 页面 / 接口 500，日志 `no such column`，`/api/health` 的 `schema=drift` | 本页 [schema 漂移恢复清单](#schema-漂移恢复清单-no-such-column) |
| 启动失败 / 权限错误 / 镜像缺少编译链 / 队列不消费 | 本页 [故障排查](#故障排查) |

## schema 漂移恢复清单（`no such column`）

### 症状

适用现象：页面 / 接口报 `Server Error`，服务端日志出现 `SQLITE_ERROR: no such column: <表>.<列>`（PostgreSQL / MySQL 为对应缺列错误），且缺的列属于近期版本新增列。

可观测信号：启动日志 `[database] schema 漂移：缺 N 张表 / M 列（列：…）`；`GET /api/health` 的 `schema` 字段为 `drift`（`unknown` = 检测未完成 / 被跳过）。

### 原因

根因：运行代码的实体已声明该列，但数据库仍是旧 schema——**pending migration 没有执行**（`DATABASE_MIGRATIONS_RUN` 未开启 / 被部署配置覆盖 / 库从旧备份恢复）。这类漂移是静默累积的：全新库、CI、单测（`synchronize=true`）全部为绿，只有存量库在首次查询到缺列的表时才 500。

### 修复

> **先取证再动手**：迁移会写库。禁止在未确认状态时反复重启，也不要手工 `ALTER TABLE` 只补报错的那一列——迁移链通常有多条 pending，补一列只会让下一个缺列继续 500。

- [ ] **1. 确认产物与开关**

    ```bash
    curl -sS https://<host>/api/health           # commit 应对得上本次发布；schema=ok|drift|unknown
    docker compose logs platform | grep -E '\[build\]|\[database\]'
    docker compose exec platform env | grep -E 'DATABASE_(MIGRATIONS_RUN|SYNCHRONIZE|PATH|ENTITY_PREFIX)'
    ```

    判读：`migrationsRun=false` + 缺列 → 本清单场景；`migrationsRun=true` 仍缺列 → 先找 `[database] initialization failed`（迁移执行失败），按日志报错处理，不要直接改库。

- [ ] **2. 只读核对 pending 与缺列**（运行期镜像无 `sqlite3` CLI，用镜像自带的 better-sqlite3）

    ```bash
    docker compose exec -T platform node -e '
    const Database = require("/app/.output/server/node_modules/better-sqlite3");
    const db = new Database(process.env.DATABASE_PATH || "/app/data/dependfix.sqlite", { readonly: true });
    console.log("migrations:", db.prepare("select name from migrations order by id desc limit 8").all());
    console.log("scan_run:", db.prepare("pragma table_info(dependfix_scan_run)").all().map(c => c.name).join(","));
    console.log("repository:", db.prepare("pragma table_info(dependfix_repository)").all().map(c => c.name).join(","));
    '
    ```

    期望看到 `migrations` 中**没有**最近几条（pending），缺列与日志一致。若迁移记录**已存在**但列仍缺失，记下迁移名并走第 4 步异常分支。

    > 容器运行中对 WAL 库只读打开个别环境会报 `SQLITE_BUSY`：先 `docker compose stop platform`，再把上一条查询的 `docker compose exec -T platform` 换成 `docker compose run --rm -T --no-deps -e DEPENDFIX_QUEUE_WORKER=0 platform`（其余参数不变；入口会按 `PUID` / `PGID` 降权，不产生 root 属主文件；关闭 worker 避免一次性容器按双进程形态重复执行）。

- [ ] **3. 停写 → 一次性补迁移 → 启动**

    ```bash
    docker compose stop platform
    cd apps/platform && ./docker/init-db.sh      # 一次性容器：DATABASE_MIGRATIONS_RUN=true + DEPENDFIX_MIGRATIONS_ONLY=true
    docker compose up -d platform
    ```


### 验证

- [ ] **4. 复核**

    ```bash
    curl -sS https://<host>/api/health           # schema 应为 ok
    docker compose logs platform | grep -E 'schema 漂移|启动期初始化完成'
    ```

    页面复核：运行列表 / 扫描历史汇总 / 仓库详情 / PR Check 恢复正常；`[stale-cleanup] 孤儿清理失败` 不再出现。`schema` 在启动初期可能短暂为 `unknown`（检测随启动异步完成），数秒后重试即可；也可以直接看启动日志有无 `[database] schema 漂移`。

    孤儿运行的收敛时机：`stale-cleanup` 在启动 30 秒后跑首轮、之后每 5 分钟一轮；`pending` 超过 5 分钟即判孤儿，`running` 需超过执行上限 + 宽限（缺省 30m + 5m）才判失败——事故期间卡住的 `running` 记录会在下一个满足阈值的周期收敛，不是重启即清。

    **异常分支（少见）**：迁移记录已存在但列缺失（库从旧备份恢复 / 曾执行 `db:migrate:revert`）。**停写后**先删除对应 `migrations` 记录，再重跑第 3 步让迁移重放；不要只手工补一列。

    ```bash
    # 把 <迁移名> 换成第 2 步查到的 name（如 AddRepositoryExecutionLimits3000000000000）
    # 服务已 stop，用一次性容器执行（docker compose exec 需要运行中的容器）
    docker compose run --rm -T --no-deps -e DEPENDFIX_QUEUE_WORKER=0 platform node -e '
    const Database = require("/app/.output/server/node_modules/better-sqlite3");
    const db = new Database(process.env.DATABASE_PATH || "/app/data/dependfix.sqlite");
    db.prepare("delete from migrations where name = ?").run("<迁移名>");
    '
    ```

    回退依据：`data/backups/` 的启动期备份或自行复制的数据卷副本。


### 确认配置

- [ ] **5. 确认配置**：确认 `DATABASE_MIGRATIONS_RUN=true` 已固化在部署配置（镜像默认已是 true，重点检查 `.env` / 编排 / PaaS 环境变量是否覆盖成 `false`），否则下次新增列会再次漂移。

## 故障排查

| 现象 | 原因 / 处理 |
|:---|:---|
| 启动日志 `no such table: dependfix_*` | 迁移未执行。新版镜像已默认自动迁移；若仍出现，确认未被 `DATABASE_MIGRATIONS_RUN=false` 覆盖，或执行 `./docker/init-db.sh`，并升级到最新镜像 |
| 启动日志 `数据库为空且未开启迁移` | 空库 + 迁移被显式关闭。设 `DATABASE_MIGRATIONS_RUN=true`，或执行 `./docker/init-db.sh`（源码环境 `pnpm db:init`） |
| 页面 / 接口 `Server Error`，日志 `no such column: <表>.<列>`，`/api/health` 的 `schema=drift` | 存量库缺列（pending migration 未执行）。按「[schema 漂移恢复清单](#schema-漂移恢复清单-no-such-column)」停写 → `./docker/init-db.sh` → 复核；不要手工只补一列 |
| 容器反复重启 / 权限错误 | `PUID` / `PGID` 与数据卷归属不匹配；设为宿主用户 uid:gid，或让入口自动 chown（默认 root 启动路径） |
| 安装 / 验证日志 `gyp ERR! find Python`（验证阶段）或 `native module build failed`（安装阶段） | 默认 slim 镜像不含原生编译链，且该模块无可用 prebuilt。改用 full 变体（[镜像变体](../guide/deployment.md#镜像变体-默认-slim-与-full-工具链)），或改用带 prebuilt 的版本 |
| 无法注册首个用户 | 注册默认关闭（`REGISTRATION_DISABLED=true`）且库中无用户；临时设 `REGISTRATION_DISABLED=false` 创建首个管理员（`AUTH_BOOTSTRAP_ADMIN` 默认 `true`）后改回 `true` |
| 凭据保存报密钥错误 | 未设置 `NUXT_ENCRYPTION_KEY`（32 字节随机值） |
| 登录回调 404 / 重定向异常 / 认证接口 500（日志 `未配置 NUXT_PUBLIC_BETTER_AUTH_URL`） | `NUXT_PUBLIC_BETTER_AUTH_URL` 未设置或与反代对外地址不一致；生产必须显式配置且与对外地址一致 |
| 队列未生效 | Redis 不可达 / 版本 < 5.0 时自动降级同步；查看 `/api/health` 的 `queue.degradedReason` 与日志 `降级同步` / `低于 BullMQ 要求的 5.0` |
| 扫描任务一直 `pending` / 批量批次约 30 分钟后失败 `orphan_run`，且日志无执行记录 | 异步队列无消费者：容器部署应看到入口日志 `[entrypoint] 队列 worker 进程 pid=...`，worker 进程日志出现 `[queue] 消费者已就绪（IN_PROCESS_WORKER=true，当前进程消费扫描队列）`；单进程形态（`QUEUE_WORKER=0`）应确认容器有 `NUXT_IN_PROCESS_WORKER=true`。若自行编排容器漏注入消费者开关，异步任务将无人消费；显式设 `QUEUE_ENABLED=true` 时保持异步（无消费者会 warn，需配置消费者或改回 `auto`）；Redis 不可达 / 版本过低时无论 `auto` 或 `true` 都会降级同步。worker 连续失败会转慢重试（日志 `慢重试`），可查 `stale-cleanup` 的 `consumers=yes\|no\|unknown` 判断消费者是否存活。注意：托管 Redis 禁用 `CLIENT LIST` 时 BullMQ 可能返回伪 worker → `consumers=yes` 可能假阳性，需结合 `bull:scan:prioritized` 堆积判断 |
| 重新触发被提示「已有进行中的扫描任务，本次触发已合并」且长时间不执行 | 旧 job 的 dedupe 键被僵尸任务占用。新版 `stale-cleanup` 会在无消费者 / job 归属终态 run 时清理并释放该键；也可在批次页「强制完成」后重试（会同步释放 job）。仍无法恢复时查 Redis：`zcard bull:scan:prioritized`、`llen bull:scan:active`、`client list \| grep -c 'bull:'`（Worker 未显式命名时连接名是 `bull:<base64(queue)>`，不含 `:w:`） |

数据库自检（源码环境）：`pnpm --filter @dependfix/platform db:doctor`，可输出文件元信息、PRAGMA、各表行数与「数据正常 / 被清空 / schema 从未建立」结论。
