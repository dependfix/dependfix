# Docker Deployment

This page explains how to self-host the dependfix management platform (Nuxt control plane + in-container execution toolchain) with Docker / Docker Compose, covering first startup, database initialization, permissions, upgrades, backup/restore, and troubleshooting.

> Just want it running? Jump to [Quick start](#quick-start). For CLI / GitHub Action usage, see [Quick Start](./quick-start.md).

## Prerequisites

- Docker 20.10+ and Docker Compose v2 (the `docker compose` subcommand)
- **Control plane minimum**: 1 CPU / 1 GB (UI / API only; no installs)
- **Execution plane recommended**: ≥ 2 CPU / **8 GB** (the default single container runs clone / dependency installs / verification; 4 GB has been verified to OOM)
- Host port `3000` (override with `PORT`)
- A non-root container identity is recommended (see [Volumes and permissions](#volumes-and-permissions))

## Resource sizing

By default dependfix runs the control plane (Nuxt / queue producer) and the execution plane (engine clone / install / verification) in the same container. Their memory requirements differ:

| Role | Minimum | Recommended | Notes |
|:---|:---|:---|:---|
| Control plane (UI / API only) | 1 CPU / 1 GB | 2 CPU / 2 GB | No installs; use when the worker runs on a separate host |
| Execution plane (default single container) | 2 CPU / **8 GB** | 4 CPU / 16 GB (large repos) | A single install can use ~1 GB; 4 GB has been verified to OOM |

Startup logs print the detected memory limit and queue concurrency (one line per process: HTTP and worker):

```text
[resource] role=worker plane=execution memoryLimit=4.0 GiB source=cgroup-v2 hostTotal=16.0 GiB concurrency=1 recommended=8.0 GiB status=low
```

`status=low` only warns; startup is not blocked. **Exception**: when Redis is unavailable / enqueue fails, the HTTP process degrades to synchronous execution and runs installs / verification too, so it must be sized as an execution plane (8 GB); the startup probe cannot predict this runtime degradation. For isolation, use the commented `worker` service in compose to move the worker to a separate container / host (requires PostgreSQL or another multi-writer database; SQLite across hosts is not recommended). Use container `mem_limit` / orchestrator resource limits for a hard cap; do not inject a Node heap limit into commands.

Run details expose `memory_max_bytes` / `peak_rss_bytes` / `oom_killed`; when unavailable they are `NULL` and the reason is stored in `resource_json.degradedReason`. Host-level OOM (without a container memory limit) is not guaranteed to be captured by cgroup `oom_kill`; correlate with `journalctl -k`.

## Quick start

```bash
cd apps/platform

# 1. (Recommended) create .env and set a strong random AUTH_SECRET
cp .env.example .env
# Edit .env: use strong random values for AUTH_SECRET / NUXT_ENCRYPTION_KEY
#   openssl rand -base64 32

# 2. Pull the image and start
docker compose pull
docker compose up -d

# 3. Watch the logs to confirm database initialization
docker compose logs -f platform
```

Open `http://<host>:3000`. Registration is closed by default (`REGISTRATION_DISABLED` defaults to `true`): for the first deployment, temporarily set `REGISTRATION_DISABLED=false` and keep `AUTH_BOOTSTRAP_ADMIN=true` (default) to register the first admin, then set registration back to `true`. If registration stays open, always set `AUTH_BOOTSTRAP_ADMIN=false` to prevent takeover by whoever registers first.

**Tables are created automatically on first startup**: the image has `DATABASE_MIGRATIONS_RUN=true` baked in (independent of whether compose injects it), so the application runs pending migrations at startup (on a fresh database the baseline migration creates all business tables). No manual initialization is required. The log should contain `[database] 启动期初始化完成`.

> ⚠️ **Use the `apps/platform/docker-compose.yml` that matches this version.** Even with an older compose file (which does not inject `DATABASE_MIGRATIONS_RUN`) or a plain `docker run`, the image initializes the database automatically; but an old compose file may lack other variables such as `PUID`/`PGID` and `NUXT_REDIS_URL`. If you previously started an empty database with an old compose file and saw `no such table`, upgrade the image and recreate the container to let it create the tables.

## Image and version

| Item | Default | Notes |
|:---|:---|:---|
| Image | `caomeiyouren/dependfix:latest` | Override with `DEPENDFIX_IMAGE` (e.g. `ghcr.io/dependfix/dependfix:latest` or a pinned version tag) |
| Local build | `caomeiyouren/dependfix:local` | Use the `docker-compose.build.yml` override file |
| Volumes | `dependfix-data` / `dependfix-redis` (logical names) | Named volumes; **the actual name is `<compose project>_<logical name>`** (project = `platform` when running compose under `apps/platform`, i.e. `platform_dependfix-data`; confirm with `docker volume ls`). Deleting them clears data |

```bash
# Pin an image / version
DEPENDFIX_IMAGE=caomeiyouren/dependfix:v0.3.0 docker compose up -d

# Build locally from source
docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build
```

> A local source build pulls the base image from Docker Hub (`docker.io/caomeiyouren/alpine-nodejs:26.15.0-alpine3.23`, digest-pinned; see `apps/platform/Dockerfile`); on restricted networks configure a registry mirror or proxy first, otherwise it fails with `failed to resolve source metadata`.

> You can smoke-test any image for first-startup usability (auto table creation + HTTP 200 + 13 business tables) with the in-repo script:
>
> ```bash
> SMOKE_IMAGE=caomeiyouren/dependfix:latest sh apps/platform/docker/smoke-test.sh
> ```

### Image variants: slim by default, full toolchain on demand

Since 2026-11-26 the published platform image is the **slim** variant: its runtime base is `caomeiyouren/alpine-nodejs` (ships `node` / `npm` / `npx` / `pnpm` / `git`, so target repository scripts can call `npm run`), and it no longer ships the `python3` / `make` / `g++` toolchain. Native modules use prebuilt binaries first; only when **no prebuilt exists and node-gyp must compile from source** is the toolchain needed. Then pick one:

| Option | Command | When |
|:--|:--|:--|
| Overlay layer (recommended, no rebuild) | see below | Official image already pulled; adds one apk layer |
| Full local build | `PLATFORM_VARIANT=full docker compose -f docker-compose.yml -f docker-compose.build.yml build` | Building the image yourself |
| Repo-level sandbox image | point `Repository.sandboxImage` / `SANDBOX_IMAGE_REPO` at `dependfix-sandbox-full` | Sandbox executor only; no in-container compile needed |

```bash
# Overlay the full toolchain: the tag must equal your DEPENDFIX_IMAGE (sandbox image resolution derives from it)
docker build -f apps/platform/docker/Dockerfile.toolchain \
  --build-arg BASE_IMAGE=caomeiyouren/dependfix:latest \
  -t caomeiyouren/dependfix:latest .
DEPENDFIX_IMAGE=caomeiyouren/dependfix:latest docker compose up -d
```

Inspection (the `org.opencontainers.image.dependfix.toolchain` label and the in-container `dependfix-check-toolchain.mjs --variant=<slim|full>` assertion), failure diagnostics and **rollback** (`docker compose pull` back to the official slim image; the compose service contract is unchanged) are in the [platform image toolchain variant design](https://github.com/dependfix/dependfix/blob/master/docs/design/governance/platform-image-variants.md). npm/npx are kept in both slim and full (see section 3.3 of that design for the 2026-12-18 base regression and risk boundary).

> If a target repository approves a native package that already ships prebuilds (such as `better-sqlite3@13.2.0`) via `allowBuilds` in `pnpm-workspace.yaml`, pnpm 11.18 still triggers an implicit `node-gyp rebuild` and fails on slim images lacking `python3`; setting that `allowBuilds` entry to `false` uses the bundled prebuild without the full variant (evidence in the [platform image toolchain variant design](https://github.com/dependfix/dependfix/blob/master/docs/design/governance/platform-image-variants.md), section 5.1).

## Environment variables

Compose reads `apps/platform/.env` and injects variables into the container. Core settings:

| Variable | Required | Default | Description |
|:---|:---:|:---|:---|
| `AUTH_SECRET` | ✅ | `change-me-to-a-random-secret` | better-auth session signing secret; must be strong random in production |
| `NUXT_ENCRYPTION_KEY` | ✅ (when using credentials) | empty | Credential AES-256-GCM key (32 random bytes); empty disables credential features |
| `NUXT_PUBLIC_BETTER_AUTH_URL` | ✅ production | empty | Public URL; the single source for better-auth `baseURL` / `trustedOrigins`. When missing in production the first auth request is rejected (fail-closed) |
| `REGISTRATION_DISABLED` | Recommended | `true` | Disable registration (keep login; secure default is closed). Temporarily set `false` to create the first admin, then set it back to `true` |
| `AUTH_BOOTSTRAP_ADMIN` | Recommended | `true` | Whether the first registered user becomes admin; public deployments that keep registration open should set `false` |
| `PORT` | No | `3000` | Host port mapping |
| `PUID` / `PGID` | No | `100` / `101` | Container run identity (see below) |
| `DATABASE_MIGRATIONS_RUN` | No | `true` (baked into the image) | Run migrations at startup; set `false` for manual initialization (then use `docker/init-db.sh`) |
| `DATABASE_PATH` | No | `/app/data/dependfix.sqlite` | SQLite file path (inside the data volume) |
| `QUEUE_WORKER` | No | `1` (in compose) | Queue execution process isolation: `1` starts a standalone worker process that consumes the queue while the HTTP process does not (the HTTP event loop is no longer blocked by scan execution); `0` falls back to the single-process form |
| `QUEUE_ENABLED` | No | `true` (in compose) | Scan queue mode: `auto` / `true` (force async) / `false` (force sync) |
| `IN_PROCESS_WORKER` | No | `true` (in compose) | Consume the scan queue in-process under the single-process form (`QUEUE_WORKER=0`); see the note below |

> ⚠️ **Scan queue consumer**: the async queue (enqueue returns immediately + frontend polling) **requires a consumer** to actually execute. By default the container entrypoint starts a **standalone worker process** (`QUEUE_WORKER=1` in compose → `DEPENDFIX_QUEUE_WORKER=1` in the container) — scan execution (including synchronous engine subprocess calls) happens in the worker process, so the **HTTP process event loop is not blocked**, eliminating BullMQ lock-renewal failures (`could not renew lock` → stalled re-queue). Set `QUEUE_WORKER=0` to fall back to the **single-process form**, where the in-process worker consumes the queue (compose `IN_PROCESS_WORKER` → container `NUXT_IN_PROCESS_WORKER`, default `true`). If you orchestrate the container yourself (bypassing the entrypoint script), make sure to inject `NUXT_IN_PROCESS_WORKER=true` (or `NUXT_QUEUE_ENABLED=false` for synchronous), otherwise async jobs will hang with no consumer; in `auto` mode without an in-process worker it degrades to synchronous (log `自动模式降级同步`). The entrypoint also injects the process role per process `DEPENDFIX_ROLE` (worker child `worker` / HTTP main `server`; normalized to `server` in the single-process form); the worker uses it to skip HTTP-only plugins (periodic cleanup / build stamp) — look for `跳过 HTTP-only 插件` in the logs. **Worker crash self-healing**: after five consecutive fast failures the entrypoint switches to slow retry (`DEPENDFIX_QUEUE_WORKER_SLOW_RETRY_SECONDS`, default 300s) instead of permanently giving up — `stale-cleanup` can only update the DB, not consume the queue. `pending` / `running` runs left behind by a host reboot or container stop are reconciled: `running` after "execution timeout + 5 min grace", `pending` after "creation + 5 min grace" (the no-consumer branch additionally requires a job age ≥ 10 min). The BullMQ dedupe key is released so new triggers are not merged forever with `SCAN_PENDING_MERGED`. Full contract: [executor process isolation design](https://github.com/dependfix/dependfix/blob/master/docs/design/governance/executor-process-isolation.md) and the [queue zombie recovery design](https://github.com/dependfix/dependfix/blob/master/docs/design/governance/queue-stale-recovery.md).

> ⚠️ **Compose variable names differ from container variable names**: `AUTH_SECRET` is mapped by compose to `NUXT_AUTH_SECRET`; `REGISTRATION_DISABLED` → `NUXT_REGISTRATION_DISABLED`; `QUEUE_ENABLED` → `NUXT_QUEUE_ENABLED`. Nuxt `runtimeConfig` runtime overrides only honor the `NUXT_` prefix.
>
> Full variables (SMTP, OAuth, OIDC, Redis queue, ...) are in `apps/platform/.env.full.example` (full, sectioned) and [Platform environment](https://github.com/dependfix/dependfix/blob/master/docs/reference/platform-environment.md).

## Health probes (liveness / readiness)

The platform image ships a `HEALTHCHECK` (`--interval=30s --timeout=5s --start-period=60s --retries=3`) that probes **liveness only**:

- `GET /api/health`: process liveness plus build stamps (`version` / `commit` / `startedAt` / `schema`); it never touches the database. Use it for the container `HEALTHCHECK` and external "is it alive" monitoring.
- `GET /api/health/ready`: dependency readiness (`SELECT 1`; connect + query share one 2s total timeout), `200 {"status":"ready","schema":"unknown"}` / `503 {"status":"not_ready","schema":"…"}`. Use it for orchestrator readinessProbe and external "dependency" monitoring. `schema` is independent of readiness (a fresh database reports `unknown`; drift does not block readiness).
- Why two endpoints: a slow database or a running migration must not trigger a restart loop (liveness avoids the DB); when the database is unreadable the instance should be taken out of rotation (readiness 503), not restarted. Readiness returns only the two enums — no database type, path or error text; the probe logs nothing itself, while connection failures surface in the database layer logs.

Manual checks:

```bash
curl -sS https://<host>/api/health
curl -sS -o /dev/null -w '%{http_code}\n' https://<host>/api/health/ready
docker inspect --format '{{.State.Health.Status}}' <container>
```

External uptime guidance (generic HTTP probes, no product lock-in): liveness on `/api/health` (200, alert after 2 consecutive failures, do not parse the body); readiness on `/api/health/ready` (200, alert after 3 consecutive failures). Interval ≥30s, timeout 5s; allow ≥150s of grace on first deploy (Docker tolerance = `start-period + retries × interval`; 60s alone false-alarms on large first migrations); both endpoints are `GET`-only (`HEAD` returns 404).

Details: [platform observability design §5](https://github.com/dependfix/dependfix/blob/master/docs/design/governance/platform-observability.md).

## Volumes and permissions

- `dependfix-data:/app/data`: SQLite database + startup backups (`/app/data/backups`)
- `dependfix-redis:/data`: BullMQ queue storage (Redis is internal to the platform; no host port)

The container runs as the image's `dependfix` user (uid 100 / gid 101) **non-root** by default. The entrypoint starts as root, fixes ownership of the data volume and `$HOME`, then drops privileges. For NAS / multi-user setups, align with the host user via `PUID` / `PGID`:

```bash
# .env
PUID=1000
PGID=1000
```

- `PUID=0` / `PGID=0` (or non-numeric / out-of-range values) make the entrypoint **fail closed** to preserve the non-root baseline.
- If you use the compose `user:` field to start non-root, the entrypoint cannot `chown`; the host must pre-authorize the data volume and `$HOME` write access.

## pnpm store and dependency cache

Installs for target repositories run with pnpm inside the container. Without a `storeDir`, pnpm picks the store itself under the "one store per filesystem" rule: the **mount-point root** of the filesystem holding the install directory — in the default deployment (with `DATA_DIR` at the mount-point root) that is `/app/data/.pnpm-store`; only when the workspace shares a filesystem with `HOME` does it use `$HOME/.local/share/pnpm/store` (the image keeps `HOME` on the image layer, so container recreation means a cold install). The entrypoint pins the store into the data volume:

| Item | Default | Notes |
|:---|:---|:---|
| Store directory | `/app/data/pnpm-store` | Injected by the entrypoint as `PNPM_CONFIG_STORE_DIR`; startup logs `[entrypoint] pnpm store: …` |
| Reuse scope | Across runs / container recreations | Lives on the `dependfix-data` volume; deleting the volume clears it |
| Hard links | Same filesystem only | `RUN_WORK_ROOT` defaults to `/app/data/runs`, on the same volume → installs hard-link from the store (no duplicate disk usage); a custom path on another filesystem falls back to copying |

Inspect and clean up (`100:101` is the image default `dependfix` identity; substitute your `PUID`/`PGID` when customized, otherwise store entries are written as root):

```bash
# Confirm the store lives in the persistent directory (prints e.g. /app/data/pnpm-store/v11)
docker compose exec -u 100:101 platform pnpm store path
# Drop unreferenced entries only / clear everything (the latter installs cold next run)
docker compose exec -u 100:101 platform pnpm store prune
docker compose exec -u 100:101 platform rm -rf /app/data/pnpm-store
```

- **Unusable falls back**: when the store directory cannot be created, is not an absolute path, or fails a write probe as the run identity (read-only mount / insufficient permissions), the entrypoint prints `warn: pnpm store 目录 … 回退 pnpm 默认位置（pnpm 自选落点，默认部署下为 /app/data/.pnpm-store）` and keeps starting (cold install every run; never blocks). The probe is a real write rather than `test -w`, so an existing store directory on a read-only volume is detected too; while falling back the store returns to pnpm's own choice, which is where the second copy of the "two stores" keeps growing (see below). A **custom path** only requires its **parent directory** to be traversable by the run identity (pre-`chown` the mount point to `PUID:PGID`); the entrypoint creates the store directory **as the run identity** but never `chown`s any user-supplied path (a root path is rejected with a fallback), so an unauthorized parent simply fails to create and falls back.
- **Precedence**: pnpm 11+ reads `storeDir` only from the command line / environment variables / `pnpm-workspace.yaml` / global config (a project `.npmrc` only carries auth and registry settings), and environment variables win — the platform therefore pins the cache location, so a `storeDir` declared in a target repository's `pnpm-workspace.yaml` no longer applies (the cache location belongs to the execution environment). `pnpm store path` returns the version-suffixed path (e.g. `/app/data/pnpm-store/v11`).
- **Capacity and backups (empirical)**: the store grows with the number of dependencies; a medium-sized repository typically needs about 0.5-1.5 GB. It shares the `dependfix-data` volume with the database and backups — start with 10 GB, watch `docker system df -v`, then size by repository count, and run `pnpm store prune` periodically to drop unreferenced entries. A volume-level backup (the tar example under "Backup and restore") packages the store too; add `--exclude=./pnpm-store --exclude=./.pnpm-store` (both names) when you only need the database.
- **Commit hygiene**: install artifacts never reach delivery commits — at the start of a `fix` / `fix-and-pr` run (not dry-run) the engine writes `.pnpm-store/` and `node_modules/` into the target repository's `.git/info/exclude` (idempotent, never touching the repository's `.gitignore`), delivery commits themselves only collect the whitelist plus fixer-declared paths (install artifacts are never in that set — see [PR delivery closure design](https://github.com/dependfix/dependfix/blob/master/docs/design/governance/pr-delivery-closure.md)), and the exclude entries additionally keep them from disturbing the "no changes" check; a failed write logs a warning and the run continues.

### Why two stores exist, and how to tell

Before the entrypoint pinned the store, pnpm placed it at `/app/data/.pnpm-store`; afterwards it uses `/app/data/pnpm-store`, and the old directory is neither migrated nor cleaned — the two names differ by one leading dot, so the same dependencies are cached twice. To tell them apart: `pnpm store path` returning `/app/data/.pnpm-store/v*` means the fallback is in effect; `docker compose exec platform stat -c '%y %n' data/pnpm-store data/.pnpm-store` (run it in the host repository root for bind-mount deployments) shows both older than the upgrade, i.e. leftover.

- **Warn, never delete**: when the managed store is in effect and the leftover directory is detected, the entrypoint prints one `warn` (path plus cleanup command) and never prunes, creates or writes into it; with root startup the existing data-volume ownership normalization (`chown -R`) still covers the whole volume — prior behaviour, see [pnpm store hygiene design](https://github.com/dependfix/dependfix/blob/master/docs/design/governance/pnpm-store-hygiene.md). While falling back that directory is the current location, so only the fallback warning is shown.
- **Cleanup order**: `pnpm store prune` → stop the container → delete the leftover path **as one explicit path** → restart and re-check `pnpm store path` (criteria and runbook in [pnpm store hygiene design](https://github.com/dependfix/dependfix/blob/master/docs/design/governance/pnpm-store-hygiene.md)).

## Log files

Platform **process-level logs** (startup line, queue mode, executor clone / failures, notification delivery) are written into the data volume and remain searchable by date across container rebuilds; per-run engine logs stay in `ScanRun.logsJson` (downloadable from run details) and are **not duplicated** into the files.

| Item | Default | Description |
|:---|:---|:---|
| Directory | `/app/data/logs` | Entrypoint defaults `LOG_DIR=$DATA_DIR/logs` and exports it; follows a custom `DATA_DIR` |
| Main log | `YYYY-MM-DD.log` | Level controlled by `LOG_LEVEL` (default `info`), rotated daily, 20 MB per file |
| Error log | `YYYY-MM-DD.errors.log` | `error` level only (including fatal errors), kept separately for alerting |
| Retention | 31 days | Production builds also compress archived files (`*.gz`) |
| Console | Always on | `docker logs` behavior is unchanged (same `LOG_LEVEL` filter; `error` goes to stderr); files are an additional surface |

Troubleshooting:

```bash
# Today's main / error log
docker compose exec -u 100:101 platform sh -c 'tail -n 200 /app/data/logs/$(date +%F).log'
docker compose exec -u 100:101 platform sh -c 'tail -n 100 /app/data/logs/$(date +%F).errors.log'
# Search by keyword (today / uncompressed; production keeps 31 days of history as .gz)
docker compose exec -u 100:101 platform sh -c 'grep -h "stale-cleanup" /app/data/logs/*.log | tail -n 50'
docker compose exec -u 100:101 platform sh -c 'zcat /app/data/logs/*.log.gz 2>/dev/null | grep "stale-cleanup" | tail -n 50'
# Inspect from the host (named volume = <compose project>_dependfix-data, default project is platform)
docker run --rm -v platform_dependfix-data:/data alpine ls -la /data/logs
```

- **Process roles**: the container runs HTTP + queue worker by default and both share the log directory; startup lines carry `role=server|worker` (`[logger] files=/app/data/logs level=info role=worker`). Rotation bookkeeping files are per role (`.server-*.json` / `.worker-*.json`) so two processes never share one audit JSON.
- **Custom directory**: `LOG_DIR=/srv/logs` (absolute path recommended; relative paths resolve against the platform process cwd `/app`). The entrypoint creates the directory as the run identity and does not `chown` custom paths — pre-authorize the mount for `PUID:PGID`.
- **Unwritable falls back**: if directory creation or the write probe fails (read-only mount / insufficient permissions), the logger warns and keeps **console output only**; startup is not blocked. Do not point `LOG_DIR` at `/proc` / `/sys` (recursive mkdir blocks on pseudo filesystems; the logger disables file logging with a warning instead).
- **Fatal errors**: uncaught exceptions / unhandled rejections are written synchronously to `YYYY-MM-DD.errors.log` (a `[fatal] …` line) before the process exits and the container restarts per policy; both HTTP and worker install the hook.
- **Disable file logging**: `LOGFILES=false` (console only). The entrypoint still pre-creates an empty log directory (nothing is written). When volume is a concern, prefer `LOG_LEVEL=warn` over disabling the file channel — note the startup line is `info`, so `warn` hides it from both console and files.

### Remote log aggregation (Axiom, optional)

Process-level `warn` / `error` lines can be forwarded to [Axiom](https://axiom.co) so they remain searchable across container rebuilds; the channel is off by default and makes zero outbound requests when unconfigured.

- **Enable when** both `AXIOM_API_TOKEN` and `AXIOM_DATASET_NAME` are non-empty **and the dataset is valid**; the domain / level / numeric keys fall back to defaults when empty and the channel stays on. A half-configured pair logs one warning at startup and stays off.
- **Egress domain**: `api.axiom.co` by default; EU deployments can set `AXIOM_DOMAIN=api.eu.axiom.co`. An invalid domain falls back to the default public domain with a warning (the raw value is not echoed); the token is only sent to that domain and never reaches the browser or run-detail responses.
- **Scope**: process-level warn / error and fatal lines only (`AXIOM_LOG_LEVEL=error` narrows it further; `LOG_LEVEL` still filters the local channel first). Per-run execution logs still live in `ScanRun.logsJson` and are not duplicated. Batches default to 50 events / 5 s; cost grows with alert volume and the dataset retention policy is configured in Axiom.
- **Failures and exit**: a failed batch is dropped and counted, five consecutive failures open a 60 s circuit, and process exit / fatal errors flush for at most 1500 ms.
- **Search entry**: when enabled, the run detail offers “Copy Axiom query” with an APL fragment shaped like `['<dataset>'] | where runId == "<runId>"`; process-level warn / error lines carrying `runId` can be traced with it (the query is empty when no such logs exist).
- **Disable**: clear **both** `AXIOM_API_TOKEN` and `AXIOM_DATASET_NAME` and restart (clearing only one also disables the channel but logs a half-config warning on every start). Keep the token in server-side env only — never in `NUXT_PUBLIC_*`, logs, screenshots or issues; the full variable table is under [Platform environment → Remote log aggregation](https://github.com/dependfix/dependfix/blob/master/docs/reference/platform-environment.md).

> The repository `apps/platform/docker-compose.yml` already forwards these variables in its `environment` whitelist (empty `AXIOM_API_TOKEN` / `AXIOM_DATASET_NAME` disable the channel; other empty keys fall back to defaults); custom compose files must forward `AXIOM_*` themselves (no `NUXT_` prefix), and multi-container worker topologies must inject them too.

## Database initialization

### Automatic (default, recommended)

With `DATABASE_MIGRATIONS_RUN=true`, the application runs pending migrations at startup:

- **Fresh empty database**: the baseline migration creates all business tables / indexes / foreign keys from entity metadata (prefix-aware, dialect-agnostic).
- **Existing database**: only pending migrations run; recorded migrations are never re-run, and the baseline skips tables that already exist.

### Manual one-click initialization

To keep full manual control (e.g. initialize in a separate step):

```bash
# Option A: disable auto-migration, then run the one-shot init container
#   set DATABASE_MIGRATIONS_RUN=false in .env
cd apps/platform
./docker/init-db.sh
# For a locally built image, add DEPENDFIX_USE_LOCAL_BUILD=1

# Option B: from source (requires pnpm + Node)
pnpm --filter @dependfix/platform db:init
```

`db:init` is idempotent: on a fresh database it creates all tables and prints the business table count; on an existing database it only applies pending migrations (prints "schema is up to date" when there are none).

### Inspect / revert / self-check (from source)

```bash
cd apps/platform
pnpm db:migrate:show            # read-only executed / pending view (no writes)
pnpm db:migrate                 # apply all pending
pnpm db:migrate:revert -- --yes # revert the last one (double-gated)
pnpm db:doctor                  # database self-check (file / PRAGMA / row counts / verdict)
```

> The runtime image (`.output`-only) does not include `tsx` or the ops scripts, so these commands cannot run inside the container. In containers use `./docker/init-db.sh`; for `db:doctor` use a source checkout. See [`server/database/scripts/README.md`](https://github.com/dependfix/dependfix/blob/master/apps/platform/server/database/scripts/README.md) for details.

## Schema drift recovery checklist (`no such column`)

> Full troubleshooting steps (symptom → cause → fix → verify) moved to [Deployment troubleshooting](https://github.com/dependfix/dependfix/blob/master/docs/troubleshooting/deployment.md) (Chinese + fallback).

## Reverse proxy and HTTPS

Behind a reverse proxy, forward the `Host` header and tell better-auth the public URL:

```bash
# .env
NUXT_PUBLIC_BETTER_AUTH_URL=https://dependfix.example.com
```

better-auth uses `NUXT_PUBLIC_BETTER_AUTH_URL` as an explicit `baseURL` to build callback links (e.g. `${NUXT_PUBLIC_BETTER_AUTH_URL}/api/auth/callback/github`); when it is unset in production auth requests fail closed, and the proxy must keep the public URL consistent.

## Upgrade

```bash
cd apps/platform
docker compose pull
docker compose up -d
```

- Pending migrations are applied at startup; before migrating, the app snapshots the current SQLite database to `/app/data/backups`.
- Back up the data volume beforehand (see below).
- Pin a version to roll back the image tag; to roll back a migration use `pnpm db:migrate:revert -- --yes` (source environment).
- **Sandbox installs stall / `execution_timeout` (2026-11-14)**: the sandbox container does not inherit the host `~/.npmrc` and defaults to `registry.npmjs.org`; on networks where it is blocked, `pnpm install` stalls in TCP connect, then each of `lint/build/typecheck/test` burns its own command timeout until the run ends as `execution_timeout` ("missing results"). Set `SANDBOX_NPM_REGISTRY` (e.g. `https://registry.npmmirror.com`); that host joins the egress allowlist automatically. Timeout results now carry the tail of container output so the stall point is visible.
- **Sandbox image upgrade (2026-11-14+)**: the sandbox now defaults to the separately published `dependfix-sandbox:<platform version>` (slim, ~320MB) and no longer falls back to `DEPENDFIX_IMAGE`. By default it follows the platform image registry and then falls back across Docker Hub / ghcr / ACR (ACR last; inspect + bounded pull per source); all sources failing yields `sandbox_image_unavailable`. Pin one source with `SANDBOX_IMAGE_REPO`. Repositories that need native source builds should use `dependfix-sandbox-full`.

## Backup and restore

- **Automatic backup**: before each startup, SQLite is snapshotted into `/app/data/backups/` (last 5 retained by default; override with `BACKUP_RETENTION_COUNT`). The snapshot uses the **SQLite online backup API** (`db.backup`), so it includes committed data still sitting in `-wal` — **never** replace it with "copy the main database file" (under `journal_mode=wal` the main file can be a 4 KB header page; copying it yields an empty database — see [operations drill record](https://github.com/dependfix/dependfix/blob/master/docs/design/governance/deployment-ops-drills.md) R3 / R7). In the two-process container form the backup runs only in the HTTP process (the worker skips it).
- **Volume-level backup** (recommended for cross-machine migration / disaster recovery):

```bash
# Confirm the actual volume name (default <compose project>_dependfix-data; platform_dependfix-data when run under apps/platform)
docker volume ls --format '{{.Name}}' | grep '_dependfix-data$'
VOLUME=platform_dependfix-data

# Back up the named volume to a tar
docker run --rm \
  -v "$VOLUME":/data:ro \
  -v "$PWD":/backup \
  alpine tar czf /backup/dependfix-data-$(date +%Y%m%d).tgz -C /data .

# Restore: stop platform → clear volume → unpack → start
docker compose stop platform
docker run --rm -v "$VOLUME":/data -v "$PWD":/backup alpine \
  sh -c 'rm -rf /data/* && tar xzf /backup/dependfix-data-YYYYMMDD.tgz -C /data'
docker compose start platform
```

> After a restore, remove stale `-wal` / `-shm` sidecar files in the same directory before starting (so stale WAL is not replayed as crash-recovery data). For accidental-change recovery, prefer replacing the database with a snapshot under `/app/data/backups/`.
>
> `pnpm db:restore` takes a consistent snapshot before overwriting (`VACUUM INTO`, including un-checkpointed WAL data). If the **target database is corrupt and cannot be opened**, the restore aborts: move the corrupt main file plus `-wal` / `-shm` aside and retry with `--skip-auto-backup` (that round has no auto snapshot to undo).

## Operations drill record (2026-10-31)

> The R1-R7 drill record (image startup / backup restore / migration forward-back / queue convergence / release automation dry-run / two blocking defects) moved to the Chinese fact source [deployment-ops-drills.md](https://github.com/dependfix/dependfix/blob/master/docs/design/governance/deployment-ops-drills.md) (content order preserved).

## Troubleshooting

> The common-failure troubleshooting table (startup / permissions / image variants / queue) moved to [Deployment troubleshooting](https://github.com/dependfix/dependfix/blob/master/docs/troubleshooting/deployment.md) (Chinese + fallback).

## Sandbox executor (optional)

The platform image does not ship the Docker CLI by default (`WITH_DOCKER_CLI=false`). Without it, sandbox runs degrade to the platform container with `sandbox_unavailable` and the run detail shows the reason.

Enable it:

1. Start a **rootless** Docker daemon on the host (`dockerd-rootless-setuptool.sh install`); its socket lives at `/run/user/<uid>/docker.sock`.
2. Build the platform image locally with `WITH_DOCKER_CLI=true` (released images do **not** include the Docker CLI): `WITH_DOCKER_CLI=true docker compose -f docker-compose.yml -f docker-compose.build.yml build`.
3. Start with the sandbox override (uid/gid must match the rootless socket owner; use the local tag built in step 2): `DEPENDFIX_IMAGE=caomeiyouren/dependfix:local SANDBOX_DOCKER_UID=$(id -u) SANDBOX_DOCKER_GID=$(id -g) docker compose -f docker-compose.yml -f docker-compose.sandbox.yml --profile sandbox up -d`.
4. As an admin, call `GET /api/sandbox/self-check` and check `available` / `reason` / image candidates / egress hosts.
5. To check a published sandbox image on its own (self-contained entry / skills / non-root / toolchain posture), use `apps/platform/docker/sandbox-smoke.sh` (e.g. `SMOKE_IMAGE=caomeiyouren/dependfix-sandbox:latest sh apps/platform/docker/sandbox-smoke.sh`); the same script runs weekly on amd64 + arm64 via the `image-smoke` workflow.

The deployment-shape matrix and error-code reference live in [Quick Start § sandbox execution](./quick-start.md) (single source); this page keeps only the container opt-in commands.

**Security boundary**: only the rootless socket is allowed; never mount the host `/var/run/docker.sock`. The self-check endpoint is read-only and returns no credentials. See [security standard §5.3](https://github.com/dependfix/dependfix/blob/master/docs/standards/security.md) and [Quick Start](./quick-start.md).

## Security notes

- **Never mount the host `/var/run/docker.sock`** and do not grant the container privileges; the process executing untrusted code is non-root by default.
- Use strong random values for `AUTH_SECRET` / `NUXT_ENCRYPTION_KEY`; never commit them.
- For public deployments, put the service behind an HTTPS reverse proxy and disable registration after setup.
- Multi-tenant / owner-mode scanning can use the rootless sandbox executor (`report-only` runs for real since M57.1, and `fix` / `fix-and-pr` run in the sandbox too once the egress policy is in place — since M59.1; without it the second gate rejects the run instead of silently falling back). Start the rootless Docker daemon on the host and mount only its unix socket (not the host `/var/run/docker.sock`) into the platform container; see [Quick Start](./quick-start.md).
