# Sandbox Execution

> **What this page solves**: run scans and fixes inside an independent rootless container to isolate dependency scripts of the target repository. **Who it is for**: owner / org multi-repository sweeps, untrusted repository inspection and self-hosted operations that want sandbox execution decoupled from the platform container. For a quick local run see [Quick Start](./quick-start.md).

## Prerequisites

- Linux kernel (cgroup v2 ≥ 5.8 recommended; older kernels fall back to Node memory soft limit)
- Docker ≥ 20.10
- `uidmap` package (provides `newuidmap` / `newgidmap`)
- Current user has ≥ 65,536 subordinate UID / GID in `/etc/subuid` and `/etc/subgid` (`grep ^$(whoami): /etc/subuid` should be non-empty)
- User namespaces enabled (default on most distros; WSL2 / containers need extra configuration)

## Shortest path to success

```bash
# 1. Install and start the rootless Docker daemon
sudo apt-get install -y docker-ce-rootless-extras
dockerd-rootless-setuptool.sh check
dockerd-rootless-setuptool.sh install
systemctl --user start docker.service
systemctl --user enable docker.service
sudo loginctl enable-linger "$USER"

# 2. Confirm you are connected to the rootless daemon
docker --context rootless info --format '{{.ServerVersion}}'
docker --context rootless info --format '{{.SecurityOptions}}'   # contains rootless on success
```

For container-form platforms, also enable the docker CLI and mount the rootless socket as described in the next step.

## Steps and expected results

**1. Choose a deployment form** (check before enabling; `GET /api/sandbox/self-check` returns `available` and structured `reason`):

| Deployment form | Available executors | How to enable | Notes |
|:--|:--|:--|:--|
| Host dev (`pnpm dev` / bare process) | container / sandbox | Start host rootless daemon then: `DOCKER_HOST=unix:///run/user/$(id -u)/docker.sock pnpm dev` | Self-check should be `available: true` |
| Container default (`docker-compose.yml`) | container | `docker compose up -d` | Platform image does not include docker CLI; repos with `executorKind=sandbox` degrade to `container` (`sandbox_unavailable`) on startup |
| Container opt-in | container / sandbox | `WITH_DOCKER_CLI=true docker compose -f docker-compose.yml -f docker-compose.build.yml build`, then `DEPENDFIX_IMAGE=caomeiyouren/dependfix:local SANDBOX_DOCKER_UID=$(id -u) SANDBOX_DOCKER_GID=$(id -g) docker compose -f docker-compose.yml -f docker-compose.sandbox.yml --profile sandbox up -d` | Mounts the rootless socket only; full steps in [Docker Deployment](./deployment.md#sandbox-executor-optional) |

**2. Set the repository executor to sandbox**:

```bash
curl -X PUT /api/repos/{id} \
  -H 'Content-Type: application/json' \
  -d '{"executorKind": "sandbox"}'
```

Expected result: `report-only` scans in a standalone container; `fix` / `fix-and-pr` run clone → install → fix → verify inside the container when the egress policy is in place (host directories are not mounted). When daemon startup detection is unavailable it degrades to `container` (`sandbox_unavailable`).

**3. Choose the sandbox image**: follows the platform image registry first (e.g. ACR if the platform uses ACR), then falls back to Docker Hub / ghcr / ACR; each source is inspected then pulled with a timeout, first available wins. Pin a single source with `SANDBOX_IMAGE` or `SANDBOX_IMAGE_REPO` + `SANDBOX_IMAGE_TAG`, or set "Sandbox image" per repository in repository settings. Use the `-full` variant when native modules need source builds; the image already contains `/app/sandbox/bin.mjs` and skills.

**4. Optional runtime**: `runc` by default; switch to Sysbox if deployed (module-level read, must be set before platform start): `export SANDBOX_RUNTIME=sysbox-runc`.

**Delivery and network**:

- `fix` commits and pushes the current branch inside the container (`--commit --push`); `fix-and-pr` creates the branch, pushes and opens the PR inside the container and returns branch / commit / PR, so the platform does not push or open a PR a second time. On failure or cancellation the platform only cleans `dependfix/` branches declared in the result (default branch untouched) and records a `delivery_branch_cleanup` audit event.
- A push failure (protected default branch / expired credential) marks the run `failed`; non-GitHub clone sources have no push credential, so `fix` only commits without pushing (use `fix-and-pr` or a GitHub source).
- Outbound traffic is constrained deny-by-default by the in-container CLI run-level audit proxy according to `DEPENDFIX_ALLOWED_DOMAINS` (injected by the platform); non-whitelisted egress gets 502 and the run is marked `failed` (`network_violation`). `SANDBOX_CLONE_BASE_URL` may point to an enterprise mirror / self-hosted Git (credential header injected only for GitHub sources), and its host must be in the same allowlist.

## Verification

- `GET /api/sandbox/self-check` returns `available: true` with image candidates / egress allowlist
- Run details show `executor=sandbox` and logs include the in-container `/app/sandbox/bin.mjs` startup record
- To independently check the sandbox image itself (self-contained entry / skills / non-root / toolchain posture), use `apps/platform/docker/sandbox-smoke.sh` in the repo (e.g. `SMOKE_IMAGE=caomeiyouren/dependfix-sandbox:latest sh apps/platform/docker/sandbox-smoke.sh`); the same script runs weekly on amd64 + arm64 in CI

## Troubleshooting

| Error code | Symptom | Root cause | Fix |
|:--|:--|:--|:--|
| `sandbox_unavailable` | Startup probe fails → `degraded` (business result complete, degrades to container); runtime errno → `failed` | Daemon unreachable / docker CLI missing / socket permission denied / probe timeout | Check `reason` from `GET /api/sandbox/self-check`: enable per above; for container opt-in confirm `WITH_DOCKER_CLI=true`, `PUID` / `PGID` match socket owner |
| `sandbox_image_unavailable` | `failed`, container not started | All three image sources unreachable / image not present in daemon | Configure `SANDBOX_IMAGE` (or `SANDBOX_IMAGE_REPO` + `SANDBOX_IMAGE_TAG` / repo-level "Sandbox image"); ensure daemon can reach the registry |
| `sandbox_fix_requires_egress_policy` | `failed`, not cloned | `DEPENDFIX_NETWORK_AUDIT=false` (or the allowlist explicitly cleared via instance options) | Keep the audit enabled (default) and configure `DEPENDFIX_ALLOWED_DOMAINS` |
| `sandbox_clone_host_not_allowed` | `failed`, not cloned | `SANDBOX_CLONE_BASE_URL` is not https or its host is not in the allowlist | Switch to https and add to `DEPENDFIX_ALLOWED_DOMAINS` |
| `sandbox_alert_source_unsupported` | `failed`, not executed | Non-`github-dependabot` alert source (`pnpm-audit` would execute repository code) | Switch to dependabot source, or use container execution for that repo |
| `sandbox_mode_unsupported` | `failed`, not executed | Scan mode not in `report-only` / `fix` / `fix-and-pr` | Fix the scan mode |

Degrading to container also unavailable → `failed` (`container_unavailable`). Scenario differences: [Executor sandbox implementation design](https://github.com/dependfix/dependfix/blob/master/docs/design/governance/executor-sandbox-implementation.md); governance decision: [Sandbox security governance](https://github.com/dependfix/dependfix/blob/master/docs/design/governance/sandbox-security-governance.md).

## Why

The sandbox exists so that "executing untrusted code" never touches the platform container or the host:

- **Independent PID / Mount namespaces**: platform vulnerabilities do not spread directly into the sandbox; writes inside the sandbox do not reach host directories.
- **Rootless daemon**: the daemon itself runs as non-root; container escape is not host root.
- **Egress audit proxy**: denies non-allowlisted egress by default; clone + registry + verification dependencies are all auditable.

**Anti-patterns (strictly forbidden)**:

- **Mounting the host `/var/run/docker.sock`**: equivalent to granting host root (any user can start privileged containers and take over the host); an inherent design privilege escalation independent of specific vulnerabilities. See [Sandbox security governance](https://github.com/dependfix/dependfix/blob/master/docs/design/governance/sandbox-security-governance.md).
- **Starting the sandbox with DinD `--privileged`**: [CVE-2019-5736](https://unit42.paloaltonetworks.com/cve-2019-5736/) runc `/proc/self/exe` overwrite escape and [CVE-2024-21626](https://github.com/advisories/GHSA-xr7r-f8xq-vfvv) runc working-directory fd leak are both tied to `--privileged`, and rootless mode disables it.
- **Starting a rootless daemon inside the platform container as the sandbox**: breaks the independent namespace goal; platform vulnerabilities spread directly into the sandbox.

Full design and RuntimeAdapter abstraction: [Executor sandbox implementation design](https://github.com/dependfix/dependfix/blob/master/docs/design/governance/executor-sandbox-implementation.md); K8s + Helm reservation: [deployment & observability shard](https://github.com/dependfix/dependfix/blob/master/docs/design/governance/executor-sandbox-deployment-observability.md).

## Next steps

- Platform deployment and upgrade: [Docker Deployment](./deployment.md)
- Platform usage and credentials: [Platform Usage](./platform.md)
- Security baseline and release gates: [Security Standard](https://github.com/dependfix/dependfix/blob/master/docs/standards/security.md)
