# @dependfix/mcp

<!-- i18n: switch -->
[简体中文](./README.md) | [English](./README.en-US.md)

> dependfix MCP Server package. Exposes dependfix's scan/fix capabilities to AI coding assistants (Claude, Copilot, Cursor, etc.) via [Model Context Protocol](https://modelcontextprotocol.io/).

## Installation

```bash
pnpm add @dependfix/mcp
```

## Tools

| Tool | Function | Inputs |
|:-----|:---------|:-------|
| `capabilities` | Query the current MCP capability surface (profile / read & execute tools / platform config; no credentials) | — |
| `fetch_alerts` | Fetch Dependabot security alerts for specified repo (optionally parallel Code Scanning, read-only) | `repo`, `severity?`, `code_scanning?` |
| `discover_repos` | Auto-discover repos by owner / org (read-only) | `owner[]`, `topics?`, `include?`, `exclude?`, `probe_dependabot?`, `max_repos?` |
| `run_scan` | Run dependfix scan and fix on target repo | `repo`, `mode?`, `severity?`, `code_scanning?`, `max_alerts?`, `max_concurrency?`, `dry_run?`, `allow_major_upgrade?`, `ai_enabled?`, `ai_provider?`, `ai_model?`, `ai_trigger?` |
| `fix_dependency` | Fix single dependency or lockfile (override / direct / lockfile) | `workDir`, `fix_type?`, `packageName?`, `targetVersion?` |
| `cleanup_branches` | Clean up merged/closed dependfix branches (non-interactive) | `repo`, `dry_run?` |
| `history` | Query history run summary for specified repo (read-only) | `repo` |
| `get_last_report` | Read the most recent run report (read-only): prefers the archive layout `YYYY-MM/<runId>/summary.json`, falls back to top-level `*.json` only when no archive exists; the `index.json` trend index is never returned as a run report | — |
| `pnpm_audit` | Local pnpm audit fallback data source (**no GitHub token needed**; audit failures return a hard error) | `workDir`, `repository` |
| `get_run_logs` | Read platform run logs (grouped / raw; platform profile only) | `run_id`, `view?`, `level?`, `q?`, `page?`, `page_size?` |

Parameter semantics align with CLI (severity is threshold semantics: `high` keeps critical + high; `dry_run` defaults inferred from mode; AI params only pass through switch and model, apiKey read from env var).

## Capability profile

`DEPENDFIX_MCP_PROFILE=local|platform` declares the capability surface. If unset, the legacy `DEPENDFIX_MCP_BACKEND=local|remote|auto` is honored; when neither is set, `auto` resolves to `platform` when the platform URL and key are both present, otherwise `local`.

| Tool | local profile | platform profile |
|:-----|:-----|:-----|
| `fetch_alerts` / `discover_repos` | GitHub API / owner discovery | platform v1 / platform-managed repos (`degraded`) |
| `history` / `get_last_report` | local reports | platform run list / latest run detail |
| `get_run_logs` | unavailable (explicit error) | platform log digest |
| `run_scan` / `fix_dependency` / `cleanup_branches` / `pnpm_audit` | local execution | **rejected** (explicit error) |
| `capabilities` | metadata | metadata |

- `platform` is the read-only platform surface; local execution tools are not implicitly available there.
- With `auto` and platform URL + key present, the profile resolves to `platform`; set `DEPENDFIX_MCP_PROFILE=local` explicitly to keep local execution.
- Migration: `[remote]` tool-description markers become `[platform]`; local execution tools carry `[local]`; dual-backend read tools carry `[platform/local]`.

## Configuration

Add via MCP config file (stdio transport):

```json
{
  "mcpServers": {
    "dependfix": {
      "command": "npx",
      "args": ["@dependfix/mcp"],
      "env": {
        "GITHUB_TOKEN": "${GITHUB_TOKEN}"
      }
    }
  }
}
```

Environment variables:

| Variable | Description |
|:---------|:------------|
| `GITHUB_TOKEN` | GitHub access credential (required for fetching alerts / running scans / branch cleanup; not needed by `pnpm_audit`) |
| `DEPENDFIX_MCP_REPORT_DIR` | JSON report output dir (default `./dependfix-reports`) |
| `DEPENDFIX_AI_API_KEY` | AI assessment API Key (required when `run_scan` `ai_enabled` enabled; only via env var, never via tool params) |
| `DEPENDFIX_MCP_PROFILE` | `local` / `platform` (preferred; declares the capability surface) |
| `DEPENDFIX_MCP_BACKEND` | `local` / `remote` / `auto` (legacy compatibility; used when profile is unset) |
| `DEPENDFIX_PLATFORM_URL` | Platform base URL (platform profile) |
| `DEPENDFIX_PLATFORM_API_KEY` | Platform read-only API key (`dfk_`, platform profile) |
| `DEPENDFIX_MCP_PLATFORM_TIMEOUT_MS` | Platform request timeout (default 10000ms) |

### Platform backend

With `DEPENDFIX_MCP_PROFILE=platform` (or legacy `DEPENDFIX_MCP_BACKEND=remote`) and `DEPENDFIX_PLATFORM_URL` + `DEPENDFIX_PLATFORM_API_KEY`, `fetch_alerts` / `history` / `get_last_report` / `get_run_logs` use platform `/api/v1`;
`discover_repos` degrades to the platform-managed repo list and marks `source: platform`; `run_scan` / `fix_dependency` / `cleanup_branches` / `pnpm_audit` are rejected under the platform profile and require `DEPENDFIX_MCP_PROFILE=local` for local execution.
Remote failures (401 / 403 / 404 / 429 / 5xx) return explicit errors and **never silently fall back to local**. Tool descriptions carry `[platform]` / `[local]` / `[platform/local]` capability markers.
`history` platform output adds optional `status` / `failureCode` / `failureStage` / `failureKind` alongside existing fields (omitted when missing or null; old clients can ignore them); local output is unchanged.

## Security boundaries

- Credentials only read from environment variables (`GITHUB_TOKEN` / `DEPENDFIX_AI_API_KEY` / `DEPENDFIX_PLATFORM_API_KEY`), tool params do not pass sensitive information
- `cleanup_branches` is pure GitHub API ops (list/status/delete remote branch), no local repo needed; only deletes `dependfix/` prefixed merged/closed branches, never touches open PR branches
- `fix_dependency` requires locally cloned repo dir (`workDir`, operates on package.json / pnpm-workspace.yaml / pnpm-lock.yaml)
- `run_scan` `fix` / `fix-and-pr` shallow-clones the target repo into an isolated temporary directory under `os.tmpdir()` and cleans it up on exit (including failure), without writing repository files in the launch directory (reports still go to `DEPENDFIX_MCP_REPORT_DIR` or the default `./dependfix-reports`); `report-only` does not clone
- `run_scan` `fix` mode commits exist only in the isolated temporary directory and are removed on exit; use `fix-and-pr` for durable delivery (pushes the fix branch and creates a PR)

## Local development

```bash
pnpm --filter @dependfix/mcp build   # Build dist
pnpm --filter @dependfix/mcp test    # Consistency test
node packages/mcp/dist/bin.mjs       # stdio launch
```

## Design

See [mcp-server.md](https://github.com/dependfix/dependfix/blob/master/docs/design/governance/mcp-server.md) (Tool schema, CLI consistency, error handling, capability gaps and evolution path).

## Related packages

- [dependfix main project](https://github.com/dependfix/dependfix) — this package's source and full docs
- [@dependfix/core](https://github.com/dependfix/dependfix/blob/master/packages/core/README.md) — core domain model library (this package depends on)
- [@dependfix/engine](https://github.com/dependfix/dependfix/blob/master/packages/engine/README.md) — execution engine (this package depends on)
- [dependfix](https://github.com/dependfix/dependfix/blob/master/packages/cli/README.md) — CLI application entry (same source capabilities)
- [@dependfix/skills](https://github.com/dependfix/dependfix/blob/master/packages/skills/README.md) — Agent Skill source of truth