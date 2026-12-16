# 扫描队列排障

> **本页解决什么**：排查平台扫描队列（BullMQ / Redis）相关的「任务一直 pending」「触发被合并」「批次失败 orphan_run」「队列降级同步」等问题，按「症状 → 原因 → 修复 → 验证」给出可复制命令。
> 适合：自托管平台运维与排障。部署与变量见 [Docker 部署](../guide/deployment.md) / [平台环境变量](../reference/platform-environment.md)；其他部署故障见 [部署排障](./deployment.md)。

## 症状与原因速览

| 症状 | 常见原因 | 排查入口 |
|:--|:--|:--|
| 扫描一直 `pending`，日志无执行记录 | 异步队列没有消费者（自编排容器漏注入开关 / worker 进程退出） | 下方 [无消费者](#无消费者-任务一直-pending) |
| 扫描 `running` 长时间不结束，最终 `orphan_run` | 宿主重启 / 容器被杀 / 执行超时后的孤儿收敛 | 下方 [孤儿任务收敛](#孤儿任务-running-超时后变-orphan-run) |
| 提示「已有进行中的扫描任务，本次触发已合并」且不执行 | 僵尸 job 占用去重键（`bull:scan:*`） | 下方 [去重键被僵尸任务占用](#去重键被僵尸任务占用) |
| 队列降级为同步执行 / `/api/health` 报降级原因 | Redis 不可达、版本 < 5.0 或 `auto` 模式无消费者 | 下方 [队列自动降级同步](#队列自动降级同步) |

## 无消费者（任务一直 pending）

**症状**：触发扫描后 run 停在 `pending`，`/api/health` 的 `queue.degradedReason=no_consumer`（`auto` 模式且本进程不消费队列），或日志无 worker 启动行。

**原因**：异步队列（入队立即返回 + 前端轮询）必须有消费者才会执行。容器部署默认由入口启动独立 worker 进程（compose `QUEUE_WORKER=1` → 容器 `DEPENDFIX_QUEUE_WORKER=1`）；自行编排容器绕过入口时，若漏注入消费者开关，异步任务无人消费。

**修复**：

1. 确认容器部署形态与入口日志：应出现 `[entrypoint] 队列 worker 进程 pid=...`，worker 进程日志出现 `[queue] 消费者已就绪（IN_PROCESS_WORKER=true，当前进程消费扫描队列）`。
2. 双进程默认形态确认 compose 转发 `QUEUE_WORKER=1`；单进程形态（`QUEUE_WORKER=0`）确认 `IN_PROCESS_WORKER` → 容器 `NUXT_IN_PROCESS_WORKER=true`。
3. 自行编排容器时显式注入消费开关，或显式设 `QUEUE_ENABLED=false` 走同步执行（会失去队列削峰与隔离）。
4. worker 连续快速失败超过上限后会转慢重试（`DEPENDFIX_QUEUE_WORKER_SLOW_RETRY_SECONDS`，缺省 300 秒；日志 `慢重试`），不会永久退出；结合日志确认是否处于慢重试。

**验证**：

```bash
curl -sS https://<host>/api/health            # 查看 queue.mode / queue.degradedReason
docker compose logs platform | grep -E '队列 worker|消费者已就绪|IN_PROCESS_WORKER|慢重试|降级同步'
```

重新触发一次扫描，确认 run 从 `pending` 进入 `running` 再到终态。

## 孤儿任务（running 超时后变 orphan_run）

**症状**：`running` 状态的 run 长时间不结束；其后被标为 `failed`，`failureCode=orphan_run`、`failureStage=runtime`、`failureKind=transient`，批次约 30 分钟后失败。

**原因**：执行进程崩溃、容器被杀或宿主重启后，内存中的执行状态丢失。周期清理 `stale-cleanup` 按阈值收敛：

- `running`：执行上限快照 + 宽限期（`STALE_CLEANUP_RUNNING_GRACE_MS`，缺省 5 分钟）；
- `pending`：创建 + `STALE_CLEANUP_PENDING_GRACE_MS`（缺省 5 分钟）；无消费者分支额外要求 job 年龄 ≥ 2 × 该值（缺省 10 分钟）；
- 清理周期：`STALE_CLEANUP_INTERVAL_MS`（缺省 5 分钟，启动 30 秒后首轮）。

被判孤儿的 run 会同步释放其队列去重键；`errorJson` 可能含 `noExecutionLogs: true`（该 run 没有任何执行日志）。

**修复**：

1. 检查容器 / 宿主重启记录与 OOM 事件（`docker events`、`journalctl -k`）。
2. 确认 `stale-cleanup` 正在运行且消费者存活（见下节「验证」）。
3. 孤儿 run 无需手工改库；需要立即结束某个批次时，在批次页使用「强制完成」（会同步释放对应 job）。

**验证**：

```bash
docker compose logs platform | grep -E 'stale-cleanup|释放孤儿队列 job|consumers='
docker compose exec platform env | grep -E 'QUEUE_|IN_PROCESS_WORKER|STALE_CLEANUP'
```

孤儿 run 已落 `failed` 后，重新触发同一仓库应成功入队而不再被判合并。

## 去重键被僵尸任务占用

**症状**：提示「已有进行中的扫描任务，本次触发已合并」，但实际长时间没有执行；或批次页强制完成后仍无法重新执行。

**原因**：`bull:scan:*` 中残留 `waiting` / `active` 的僵尸 job，去重键（`scan-<repositoryId>`）被占用；旧版 `force-fail` 只改数据库不释放 job。

**修复**：

1. 新版本 `stale-cleanup` 会在无消费者或 job 归属终态 run 时释放该键；新触发命中僵尸 job 且归属 run 已终态 / 不存在时会自动替换并入队一次。
2. 也可在批次页「强制完成」后重试（会调用同一释放逻辑并在响应中返回 `queueReleased`）。
3. 仍无法恢复时检查 Redis 中的队列现场（平台扫描 job 优先级 ≥ 1，BullMQ 6 将其放在 `bull:scan:prioritized` zset；`active` 为 LIST。只读查询，不要手工删除 `bull:*` 之外的键）：

```bash
docker compose exec redis redis-cli zcard bull:scan:prioritized
docker compose exec redis redis-cli llen bull:scan:active
docker compose exec redis redis-cli client list | grep -c 'bull:'
```

**验证**：重新触发后 run 进入队列并产生执行日志；`bull:scan:prioritized` 不再持续堆积。

## 队列自动降级同步

**症状**：`/api/health` 的 `queue.mode` / `queue.degradedReason` 表明队列未按异步运行（`redis_unavailable` / `redis_version_too_old` / `no_consumer`）；日志出现 `降级同步`、`低于 BullMQ 要求的 5.0` 或 `自动模式降级同步`。

**原因**：`QUEUE_ENABLED=auto` 下，Redis 不可达、Redis 版本 < 5.0（BullMQ 6 要求 ≥ 5.0）或本进程无消费者时，平台自动降级为同步执行；`QUEUE_ENABLED=true` 强制异步（为多容器外部 worker 预留：Redis 可用但本进程无消费者时仍保持异步并 warn，任务可能挂起），但 Redis 不可达或版本 < 5.0 时仍降级同步并 warn；`QUEUE_ENABLED=false` 强制同步。

**修复**：

1. 核对 `REDIS_URL`（容器内对应 `NUXT_REDIS_URL`）与 Redis 健康状态；默认 compose 内置 `redis:6379`。
2. 确认 Redis 版本 ≥ 5.0；旧版本需升级 Redis。
3. 强制异步场景（`QUEUE_ENABLED=true`）必须配置消费者（独立 worker 或 `NUXT_IN_PROCESS_WORKER=true`），否则任务无人消费；不确定时保持 `auto` 或修复消费者后再切回。
4. 同步降级时 HTTP 进程会直接执行安装 / 验证，需按执行面资源（建议 ≥ 2 CPU / 8 GB）准备。

**验证**：

```bash
curl -sS https://<host>/api/health | grep -o '"queue":[^}]*}'
docker compose logs platform | grep -E '\[queue\]|低于 BullMQ|降级同步|自动模式降级同步'
```

`queue.degradedReason` 应消失或与预期模式一致（`redis_unavailable` / `redis_version_too_old` / `no_consumer` 均表示降级）。

## 注意与边界

- 托管 Redis 禁用 `CLIENT LIST` 时，BullMQ 可能返回伪 worker，`consumers=yes` 可能假阳性；需结合 `bull:scan:prioritized` 堆积与 `bull:scan:active` 计数判断。
- 不要手工删除非 `bull:scan:*` 的 Redis 键；需要清空队列时优先停平台后重建队列卷并重启，避免误删其他数据。
- worker 探测结果为 `unknown` 时按保守方向跳过清理，不会误杀合法排队任务。
