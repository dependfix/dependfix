# Configuration

> This page is the configuration entry point: configuration sources and priority, common settings, a minimal example and environment variable usage.
> All configuration items are in [Configuration reference](https://github.com/dependfix/dependfix/blob/master/docs/reference/configuration.md); token permissions and creation steps are in [Token configuration](https://github.com/dependfix/dependfix/blob/master/docs/guide/token-configuration.md); platform (`apps/platform`) environment variables are in [Platform environment](https://github.com/dependfix/dependfix/blob/master/docs/reference/platform-environment.md).

## Configuration sources (by priority)

1. CLI flags
2. Environment variables (`DEPENDFIX_*` + `GITHUB_TOKEN`)
3. Config file (`dependfix.config.json` / `dependfix.config.yaml`, **not available yet**)
4. Defaults

**Common settings quick reference** (full list and descriptions: [Configuration reference](https://github.com/dependfix/dependfix/blob/master/docs/reference/configuration.md)):

| Scenario | Option | Environment variable | Default |
|:--|:--|:--|:--|
| Scan only, no writes | `mode=report-only` | `DEPENDFIX_MODE` | `report-only` |
| Fix and open a PR | `mode=fix-and-pr` | `DEPENDFIX_MODE` | — |
| Target repositories | `repositories` | `DEPENDFIX_REPOSITORIES` | `[]` |
| Auto-discover owner repositories | `owner` | `DEPENDFIX_OWNER` | — |
| Severity threshold | `severityThreshold` | `DEPENDFIX_SEVERITY_THRESHOLD` | `high` |
| Max alerts per repository | `maxAlertsPerRepository` | `DEPENDFIX_MAX_ALERTS_PER_REPOSITORY` | `20` |
| Concurrency window | `maxConcurrency` | `DEPENDFIX_MAX_CONCURRENCY` | `1` |
| Alert source | `alertSource` | `DEPENDFIX_ALERTS_SOURCE` | `github-dependabot` |

## All configuration items

> The full configuration table (option / environment variable / type / default / description) and repository list-policy semantics moved to [Configuration reference](https://github.com/dependfix/dependfix/blob/master/docs/reference/configuration.md).

### M4 list-policy precedence semantics (T403)

> See [Configuration reference](https://github.com/dependfix/dependfix/blob/master/docs/reference/configuration.md) for the full precedence table.

## GitHub auth token permission mapping

> Per-mode minimum permission matrices, Fine-grained / Classic PAT creation steps, permission verification and common issues moved to [Token configuration](https://github.com/dependfix/dependfix/blob/master/docs/guide/token-configuration.md).

## Config file

> **Not available yet**: config-file support is not implemented and has no scheduled milestone; only CLI flags and environment variables are supported for now. When it lands, the merging order will be defaults → file → env vars → CLI flags, with later sources overriding earlier.

```yaml
# dependfix.config.yaml
repositories:
  - owner/repo-a
  - owner/repo-b
severityThreshold: high
mode: fix-and-pr
maxAlertsPerRepository: 20
commit: false
```

## Environment variables

A minimal set of common environment variables (full list: [Configuration reference](https://github.com/dependfix/dependfix/blob/master/docs/reference/configuration.md)):

```bash
export GITHUB_TOKEN=ghp_xxx
export DEPENDFIX_MODE=report-only
export DEPENDFIX_SEVERITY_THRESHOLD=high
export DEPENDFIX_REPOSITORIES=owner/repo-a,owner/repo-b
export DEPENDFIX_DRY_RUN=true
export DEPENDFIX_MAX_ALERTS_PER_REPOSITORY=20
export DEPENDFIX_COMMIT=false
export DEPENDFIX_PUSH=false
```

> The `GITHUB_TOKEN` environment variable is detected automatically and needs no prefix. `DEPENDFIX_GITHUB_TOKEN` takes precedence over `GITHUB_TOKEN`.
>
> **Sandbox self-contained artifact**: `DEPENDFIX_SKILLS_DIR` points at the skills root containing `dependfix-remediator` (the image default is `/app/sandbox/skills`). It only overrides skill resolution for the sandbox bundle / environments without `node_modules`; a normal CLI install does not need it.

## Platform configuration (apps/platform)

> Management platform (`apps/platform`) environment variables (essential / database & backup / auth & social login / email / scan queue & Redis / executor / sandbox / scan / notification / logging / observability / remote log aggregation / Docker deployment) moved to [Platform environment](https://github.com/dependfix/dependfix/blob/master/docs/reference/platform-environment.md).

### Remote log aggregation (Axiom, optional)

> Variables, gates and lookup details are in [Platform environment → Remote log aggregation (Axiom, optional)](https://github.com/dependfix/dependfix/blob/master/docs/reference/platform-environment.md).
