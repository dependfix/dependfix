# Platform Usage

> **What this page solves**: run the dependfix management platform and finish the first round of configuration: credentials, repositories, scans and result viewing. **Who it is for**: teams that want centralized multi-repository alert management, run history and PR checks. For a one-off local command see [Quick Start](./quick-start.md); for full deployment, backup and troubleshooting see [Docker Deployment](./deployment.md).

## Prerequisites

- Docker and Docker Compose (or Node.js `^22.23.5 || ^24.22.3 || ^26.13.1` + pnpm for running from source)
- `AUTH_SECRET` (session signing) and `NUXT_ENCRYPTION_KEY` (credential encryption, 32 random bytes)
- `NUXT_PUBLIC_BETTER_AUTH_URL`: must match the public URL (HTTPS public URL behind a reverse proxy)
- A usable GitHub credential: PAT (quick start) or GitHub App (multi-repo, short-lived tokens)

## Shortest path to success

```bash
cd apps/platform
docker compose pull
docker compose up -d
```

Open `http://<host>:3000`, register the first admin (`AUTH_BOOTSTRAP_ADMIN=true` default), sign in and add a GitHub credential under Credentials. Database migrations run automatically (`DATABASE_MIGRATIONS_RUN=true`).

## Steps and expected results

1. **Create the first user**: registration is disabled by default (`REGISTRATION_DISABLED=true`) and the database has no user; temporarily set it to `false` to create an admin, then set it back to `true`.
2. **Add a credential**: Credentials → Add credential. A PAT needs `security-events: read` (Dependabot alerts needs `Dependabot alerts: read`; `GITHUB_TOKEN` always returns 403); add `contents: write` + `pull-requests: write` when commits / PRs are needed.
3. **Import repositories**: Repos → bulk import. PAT path lists owners within the token's visible scope; GitHub App path derives repos from the installation's accessible repositories (install the App on GitHub and authorize target repos before importing).
4. **Trigger scans**: single-repo "Run" or "Run all" on the Scans page; batch tasks show progress and per-repo results on the Batch Runs page.
5. **View results**: run details include logs, fix conclusions and delivery branch / PR; the dashboard summarizes alerts and fix counts; PR Checks page monitors CI status and supports acknowledgment.
6. **Read-only integration** (optional): create a read-only key on the API Keys page for `/api/v1` and remote MCP report and run access.

Expected result: the dashboard shows repository and alert statistics; scan runs move from `pending` to `running` and then to a terminal state; run details expand logs and fix details.

## GitHub App configuration

The platform supports GitHub App as an advanced alternative to PAT: installation scoped, 1-hour short-lived token rotation, real `[bot]` identity and per-installation audit logs. PAT remains the default path for CLI / Action / single-repo debugging.

**Create the App**:

1. GitHub user or organization settings → Developer settings → GitHub Apps → New GitHub App (official guide: [Creating a GitHub App](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/registering-a-github-app))
2. Fill basic info (App name / Homepage URL / Callback URL may be left empty)
3. Recommended Repository permissions:
   - `Contents: Read & write` (commit and push fix branches)
   - `Pull requests: Read & write` (create PRs)
   - `Issues: Read & write` (baseline-red issue carrier; only needed when `baseline_red_carrier=issue`)
   - `Dependabot alerts: Read-only` (read dependency alerts)
   - `Checks: Read-only` (PR Check status polling)
   - `Actions: Read & write` (only for Actions-trigger executor)
   - `Metadata: Read-only` (required)
4. Where can this GitHub App be installed: choose `Only on this account` for self-hosting, `Any account` for SaaS
5. After creation download the private key (`.pem`, **shown only once**)

> Public key fingerprint check: `openssl rsa -in <your-app.pem> -pubout -outform DER | openssl sha256 -binary | openssl base64` — the output should match the fingerprint on the App settings page under "Public clients".

**Register in the platform**:

1. Credentials → Add credential → Type **GitHub App**
2. Fill **App ID** (App settings About), **Installation ID** (repo Settings → Integrations → GitHub Apps → Configure, number at end of URL), **Private Key (PEM)**; **Bot Login** (optional, App slug + `[bot]`, used for PR polling identity and commit attribution)
3. After saving, the private key is encrypted with `NUXT_ENCRYPTION_KEY` (AES-256-GCM) and never returned in plaintext

> **App mode has no Token field**: the platform exchanges the App ID + PEM + Installation ID for a 1-hour installation token before GitHub calls (in-process cache, refreshed 5 minutes early, invalidated after credential edits). If the App is not installed on the target account or Installation ID is wrong, the exchange fails and asks you to check App ID / Installation ID / PEM.
>
> **Commit attribution**: the platform uses the installation token to query `GET /users/{botLogin}` (or reads the App slug via App JWT when empty) for the installed bot's user id and login, generating `{botUserId}+{login}@users.noreply.github.com` as author; CLI / self-contained execution can generate the same author with `DEPENDFIX_GITHUB_APP_CONFIG` `botUserId` + `botLogin`.

**Choosing PAT or App**:

| Scenario | Recommendation |
|:--|:--|
| CLI quick start (`npx dependfix`) | PAT |
| GitHub Action (`uses: dependfix/dependfix@v1.1.0`) | PAT |
| Single-repo debugging | PAT (lowest friction) |
| Self-hosted platform multi-repo org sweep | GitHub App (installation-scoped) |
| Need short-lived token rotation + real `[bot]` identity + audit logs | GitHub App |

> PAT and App coexist and do not replace each other; the platform can store multiple PATs and Apps and choose per repository.

## Verification

- `/api/health` returns service and database status (including schema self-check)
- After signing in you can create credentials, import repositories and trigger a scan; run details show logs
- When sandbox execution is needed, `GET /api/sandbox/self-check` returns `available` and `reason` (see [Sandbox Execution](./sandbox.md))

## Troubleshooting

| Symptom | Cause | Fix |
|:--|:--|:--|
| Login callback 404 / auth API 500 (log says `NUXT_PUBLIC_BETTER_AUTH_URL` missing) | Public URL not set or inconsistent with reverse proxy | Set it explicitly in production to match the public URL |
| Cannot register the first user | Registration disabled and no user in database | Temporarily set `REGISTRATION_DISABLED=false`, create admin then set back |
| Credential save reports key error | `NUXT_ENCRYPTION_KEY` not set | Configure 32 random bytes and restart |
| Credential import 500 / repository list empty | App not installed or wrong Installation ID | Install the App on GitHub and authorize repositories; verify Installation ID |
| Page `Server Error`, log `no such column`, `/api/health` shows `schema=drift` | Existing database missing columns (migrations not applied) | Follow [Deployment troubleshooting](https://github.com/dependfix/dependfix/blob/master/docs/troubleshooting/deployment.md) |
| Scans stay `pending` or batch fails with `orphan_run` | Async queue has no consumer (custom orchestration missing switch) | Ensure the container has a queue worker process; enable `NUXT_IN_PROCESS_WORKER=true` for single-process form; see [Deployment troubleshooting](https://github.com/dependfix/dependfix/blob/master/docs/troubleshooting/deployment.md) |
| Container restarts / permission errors | `PUID` / `PGID` mismatch with volume ownership | Set to host user uid:gid or let entrypoint chown automatically |

## Why

- **Least-privilege credentials**: credentials are only used for operations required by target repositories; App installation scope limits accessible repositories, smaller exposure surface than a full PAT.
- **Private keys and tokens never stored in plaintext**: App private keys are encrypted at rest, installation tokens are cached in memory only and rotated regularly; logs and UI never echo secrets.
- **Execution isolation**: platform in-container scans run in the platform container by default; switch to sandbox for stronger isolation (independent rootless container), see [Sandbox Execution](./sandbox.md).
- **Read-only observation surface**: `/api/v1` and remote MCP are read-only; API keys can limit scopes and expiry, suitable for external dashboards.

## Next steps

- Full deployment, image variants and backup: [Docker Deployment](./deployment.md)
- Sandbox executor: [Sandbox Execution](./sandbox.md)
- Full configuration: [Configuration](./configuration.md)
- Read-only API: [API v1](https://github.com/dependfix/dependfix/blob/master/docs/guide/api-v1.md)
