# CLI Usage

> **What this page solves**: use the command line locally or in CI to fetch alerts, fix dependencies, open pull requests and run multi-repository sweeps. **Who it is for**: local evaluation, batch governance and environments where GitHub Actions is not available. To try your first scan quickly, start from [Quick Start](./quick-start.md).

## Prerequisites

- Node.js `^22.24.0 || ^24.24.0 || ^26.15.0` (older versions carry unfixed high-severity vulnerabilities; 20.x is EOL)
- pnpm (latest stable recommended)
- GitHub token: `report-only` / `fix` need `security-events: read`; `fix-and-pr` also needs `contents: write` + `pull-requests: write`
- Without a token, fall back to `--alerts-source pnpm-audit` (`report-only` / `fix` only; see below)

## Shortest path to success

```bash
npx dependfix report-only --repo owner/repo --github-token $GITHUB_TOKEN
```

The report is written to `./dependfix-reports/` (Markdown + JSON). Inside a git repository `--repo` can be inferred.

## Steps and expected results

**Report mode (`report-only`)**: read-only scan without any modification.

```bash
# Omit --repo inside a git repository
cd /path/to/your-repo
dependfix report-only --github-token $GITHUB_TOKEN

# Explicit repository
dependfix report-only --repo owner/repo --github-token $GITHUB_TOKEN
```

Output: `./dependfix-reports/dependfix-report-YYYYMMDD-HHmmss-{runId suffix}.md|.json`.

**Fix mode (`fix`)**: upgrades dependencies and repairs the lockfile; changes stay local and are not committed by default.

```bash
dependfix fix --repo owner/repo --github-token $GITHUB_TOKEN --severity-threshold high
```

Add `--commit` to commit to the current branch after fixes (no push, no PR); add `--push` to push the current branch:

```bash
dependfix fix --repo owner/repo --github-token $GITHUB_TOKEN --commit
```

> `--commit` commits **all** uncommitted changes in the workspace (including your pre-existing edits and failed fixes); run in a clean workspace.

**Fix and open a PR (`fix-and-pr`)**: fixes, verifies, creates and pushes a `dependfix/auto-fix-{content fingerprint}` branch and opens a PR (fingerprint = first 8 chars of the fix content sha256). The PR body contains the fix summary, changed files and verification result.

```bash
dependfix fix-and-pr --repo owner/repo --github-token $GITHUB_TOKEN
```

Re-running the same fix content does not open a duplicate PR; when the content changes it closes the old PR and opens a new one (body notes `Supersedes`), keeping only the latest PR.

**Cleanup merged branches (`cleanup-branches`)**: lists remote `dependfix/` branches classified as merged / closed / open and **asks for confirmation before deleting**; non-interactive environments refuse deletion by default.

```bash
dependfix cleanup-branches --repo owner/repo --github-token $GITHUB_TOKEN
```

With `fix-and-pr`, `--cleanup-branches` only lists merged branches in the report; `--cleanup-branches-auto` deletes merged / closed branches after the run (never deletes branches with open PRs).

**Multi-repository and owner discovery**: `--repo` accepts comma-separated repositories, or `--repos-file` reads one per line. `--owner` (or `DEPENDFIX_OWNER`) discovers repositories by org / user and merges with explicit `--repo` (explicit wins):

```bash
dependfix fix --repo owner/repo-a,owner/repo-b --github-token $GITHUB_TOKEN
dependfix fix-and-pr --owner your-org --github-token $GITHUB_TOKEN
```

Discovery order: query owner type (Organization / User) → filter archived / disabled / fork → topic whitelist (AND) → include / exclude / topicsExclude → probe `.github/dependabot.yml`. Results are sorted deterministically by `owner/repo`.

> **SAML SSO**: for SSO-enabled orgs, classic PATs need per-org Enable SSO on GitHub; fine-grained PATs need an org admin to authorize repository scope. Private org repos are only returned within the token's visible scope; `--owner` does not guarantee coverage of all private repos.
>
> **Limitations**: `cleanup-branches` positional mode does not support `--owner` (branch cleanup needs explicit repositories); `--cleanup-branches` / `--cleanup-branches-auto` work with `--owner`; fix branches are pushed directly to the target repo, org repos need `Contents: write`.

**Token-free fallback (`pnpm-audit`)**: without a GitHub token or without Dependabot alerts permission, use local `pnpm audit` as the alert source — zero credentials, also works outside GitHub repositories:

```bash
cd /path/to/your-repo
dependfix report-only --alerts-source pnpm-audit
dependfix fix --alerts-source pnpm-audit --commit
```

- Repository resolution priority: explicit `--repo` → git remote → `local` fallback
- Report header marks `Alert Source: pnpm-audit`; alert `source` is `pnpm-audit`
- Limits: only `report-only` / `fix` (`fix-and-pr` needs GitHub PR); at most 1 `--repo`
- A 403 (token present but insufficient permission) does not auto-degrade; it fails hard and suggests `--alerts-source pnpm-audit`
- Design notes: [pnpm audit fallback](https://github.com/dependfix/dependfix/blob/master/docs/design/modules/pnpm-audit-fallback.md)

**Dry run (`dry-run`)**: prints planned operations without modifying files.

```bash
dependfix fix --repo owner/repo --github-token $GITHUB_TOKEN --dry-run
```

**Reports and history**: every run generates both Markdown and JSON reports; archive layout is `dependfix-reports/{YYYY-MM}/{runId}/` (`summary.json` + per-repo `{owner}-{repo}.md|.json`), trend index is `dependfix-reports/index.json` (idempotent overwrite by runId). Query repository history summary:

```bash
dependfix --history owner/repo
```

## Verification

- New report files appear in the report directory: `ls dependfix-reports/ | tail`
- The JSON report contains `exitCode` and repository-level results; `--result-json` writes to an extra path (used by executors, not as a report substitute)
- `dependfix --history <owner/repo>` lists this run (counts at the repository level)

## CLI flags

| Flag | Alias | Description | Default |
|:-----|:-----|:-----|:-------|
| `mode` | (positional) | `report-only` / `fix` / `fix-and-pr` / `cleanup-branches` | `report-only` |
| `--repo` | `-r`, `--repository`, `--repositories` | Target repository (`owner/repo`). Inferred inside a git repository | — |
| `--repos-file` | — | Read repository list from a file (one per line) | — |
| `--github-token` | — | GitHub PAT | `GITHUB_TOKEN` env |
| `--alerts-token` | — | Dependabot alerts-only minimum-permission token (optional, `Dependabot alerts: read` only; falls back to `--github-token`. `GITHUB_TOKEN` cannot read Dependabot alerts) | `DEPENDFIX_ALERTS_TOKEN` env |
| `--alerts-source` | — | Alert source: `github-dependabot` (default) / `pnpm-audit` (local token-free fallback scanning the workspace lockfile; repository resolution `--repo` → git remote → `local`) | `DEPENDFIX_ALERTS_SOURCE` env |
| `--severity-threshold` | — | `critical` / `high` / `medium` / `all` | `high` |
| `--dry-run` | — | Dry run, no file writes. Defaults to `true` in `report-only` mode | `false` (`fix` / `fix-and-pr`) |
| `--create-pr` | — | Create a Pull Request | `false` |
| `--commit` | — | Commit locally on the current branch after fixes (only `fix` mode; no push, no PR) | `false` |
| `--push` | — | Push the current branch after commit (only `fix` mode with `--commit`; no PR). The platform container path pushes on its own | `false` |
| `--cleanup-branches` | — | (fix-and-pr mode) List merged `dependfix/` branches in the report; no automatic deletion | `false` |
| `--cleanup-branches-auto` | — | (fix-and-pr mode) Auto-delete merged / closed `dependfix/` branches after the run (non-interactive; never deletes branches with open PRs) | `false` |
| `--max-alerts-per-repository` | — | Max alerts processed per repository | `20` |
| `--owner` | — | Owner / org auto-discovery (comma-separated or repeated), merged and deduped with `--repo` (explicit wins) | `DEPENDFIX_OWNER` |
| `--repo-topics` | — | Discovery-result topic whitelist (comma-separated, AND semantics) | `DEPENDFIX_REPO_TOPICS` |
| `--repo-include` | — | Repository whitelist glob (comma-separated or repeated; applies to discovery result only) | `DEPENDFIX_REPO_INCLUDE` |
| `--repo-exclude` | — | Repository blacklist glob (constrains explicit list and discovery result; wins over include on conflict) | `DEPENDFIX_REPO_EXCLUDE` |
| `--repo-topics-exclude` | — | Discovery-result topic blacklist (comma-separated) | `DEPENDFIX_REPO_TOPICS_EXCLUDE` |
| `--max-concurrency` | — | Multi-repository concurrency window (1-16, default 1 conservative sequential; >1 only allowed in `report-only`) | `DEPENDFIX_MAX_CONCURRENCY` |
| `--max-retries` | — | GitHub API rate-limit retries (0-10, default 3) | `DEPENDFIX_MAX_RETRIES` |
| `--history` | — | Query repository history run summary (read `dependfix-reports/index.json`, reverse chronological; does not run a scan) | — |
| `--result-json` | — | Write the run result to the specified JSON file (`{exitCode, result}`); used by executors, not as a report substitute | — |
| `--deadline-at` | — | Run deadline (epoch milliseconds; injected by platform / sandbox executor; stops starting new work when the budget runs out and returns partial results) | — |
| `--probe-registry` | — | Install-source connectivity preflight (registry URL or `host[:port]`; exit 0 on success, sentinel output + exit 3 on failure; does not run a scan) | — |
| `--code-scanning` | — | Also fetch Code Scanning alerts (parallel source alongside Dependabot; requires token `security-events: read`, which `GITHUB_TOKEN` has by default) | `false` (`DEPENDFIX_CODE_SCANNING`) |
| `--waiver-mode` | — | Alert waiver mode: `off` (default, does not read waiver file) / `report` (read-only preview supporting `.github/dependfix-waivers.json` v0.1/v0.2, Code Scanning and test-only observe; does not remove alerts or change fix / PR; the CLI itself sends no notifications, while platform report mode suppresses waived alerts in notifications / weekly digests as documented under platform environment; `enforce` unsupported in stage 0) | `off` (env `DEPENDFIX_WAIVER_MODE`) |
| `--allow-major-upgrade` | — | Explicitly authorize auto-upgrade for cross-line alerts (recommended version crosses major, current line has no fix): only root `package.json` direct dependencies (workspace member-only declarations stay manual) with a single lockfile version are upgraded across lines, followed by fragile-instance recheck and forced full verification (install+lint+build+typecheck+test), auto-rollback on failure; indirect / multi-version cross-line alerts stay manual. **CLI only; Action does not expose it** (see "Cross-major upgrade" below) | `false` (**no env channel**) |
| `--commands` | — | Custom verification commands (comma-separated); replaces the whole default chain (no merging), entries from the default chain must be kept explicitly | — |
| `--rollback-granularity` | — | Verification failure rollback granularity: `unit` (default, reverts the latest probe-verified change unit and re-verifies once) / `repo` (repository-wide `git reset --hard` escape hatch) | `DEPENDFIX_ROLLBACK_GRANULARITY` (`unit`) |
| `--override-protect` | — | Overrides protection list (per-repository granularity, format `repo-glob:pkg1,pkg2;...`); on a hit no override is written for that package and an `OVERRIDE_PROTECTED` audit entry is recorded (prevents recurrence of manually removed destructive overrides) | — (env `DEPENDFIX_OVERRIDE_PROTECT`) |
| `--max-backoff-ms` | — | Rate-limit backoff single wait cap in ms (100-120000, covering Retry-After / reset / exponential backoff) | `30000` (env `DEPENDFIX_MAX_BACKOFF_MS`) |
| `--max-repos` | — | Discovery scale cap (`0` means unlimited; negative values rejected) | `100` (env `DEPENDFIX_MAX_REPOS`) |
| `--upgrade-groups` | — | Explicit user dependency groups (override auto-grouping), format `name1:pkg1,pkg2;name2:pkg3` | — (env `DEPENDFIX_UPGRADE_GROUPS`) |
| `--toolchain-pnpm-version` | — | pnpm version used for lockfile repair (default parsed from `packageManager`) | — (env `DEPENDFIX_TOOLCHAIN_PNPM_VERSION`) |
| `--code-quality` | — | Also fetch Code Quality findings (requires `Code quality: read`) | `false` (env `DEPENDFIX_CODE_QUALITY`) |
| `--mirror-ci-scripts` | — | Append target-repo CI-only scripts to the verification chain (at most 3, stop on first failure) | `false` (env `DEPENDFIX_MIRROR_CI_SCRIPTS`) |
| `--retry-failed` | — | Ignore the per-alert attempt cap and force another try (fix-and-pr only) | `false` (env `DEPENDFIX_RETRY_FAILED`) |
| `--override-lifecycle` | — | Security-driven overrides lifecycle cleanup: delete only redundant entries whose removal leaves resolution unchanged; roll back the whole batch on failure | `false` (env `DEPENDFIX_OVERRIDE_LIFECYCLE`) |
| `--wait-pr-checks` | — | Wait for check terminal state after opening a PR (does not change exit code) | `false` (env `DEPENDFIX_WAIT_PR_CHECKS`) |
| `--close-failed-pr` | — | Close the PR and delete the branch when checks fail and attribution is `self_caused` (requires `--wait-pr-checks`) | `false` (env `DEPENDFIX_CLOSE_FAILED_PR`) |
| `--verbose` | — | Verbose logging | `false` |
| `--ai` | — | Enable AI breaking-change assessment (off by default; requires an AI API key; scope via `--ai-trigger`; dry-run does not trigger or charge) | `false` |
| `--ai-provider` | — | AI provider: `openai-compatible` (default, DeepSeek and other compatible endpoints with `--ai-base-url`) / `anthropic` | `openai-compatible` |
| `--ai-model` | — | AI model name | `deepseek-v4-flash` |
| `--ai-base-url` | — | OpenAI-compatible endpoint base URL (set `https://api.openai.com/v1` + `--ai-model` for official OpenAI models) | `https://api.deepseek.com` |
| `--ai-api-url` | — | Anthropic-compatible endpoint (only effective with `--ai-provider anthropic`; explicit override for self-hosted / gateways) | empty (falls back to `https://api.anthropic.com/v1/messages`) |
| `--ai-api-key` | — | AI API Key (CLI flag takes precedence, `DEPENDFIX_AI_API_KEY` fallback — CLI flags appear in process lists / shell history; use env in sensitive environments) | `DEPENDFIX_AI_API_KEY` env |
| `--ai-trigger` | — | AI assessment trigger scope: `failure` (upgrade verification failed) / `major` (major upgrade) / `both` | `both` |

### Cross-major upgrade (experimental, risk notice)

`--allow-major-upgrade` allows auto-upgrading across major lines when the current major line has **no fix** for an alert (e.g. alert only affects `<= 6.4.2`, the pinned 5.x line has no fix, and Dependabot recommends 6.4.3):

- Direct dependency in root `package.json` (member-only declarations stay manual — the fixer only edits root declarations)
- The package has a single version in the lockfile
- Indirect / workspace-member-only / multi-version cross-line alerts stay manual (cross-line versioned overrides would break dependent ranges)

Flow: update root declaration → `pnpm install` → recheck fragile instances after upgrade (roll back and count failed if still present) → forced full verification (`--frozen-lockfile` + lint + build + typecheck + test) → keep only if all pass.

Known risks:

1. **API breakage surface**: cross-major upgrades inevitably introduce breaking changes; passing verification does not guarantee runtime correctness — review the PR before merge (cross-line upgrades carry a Major marker in the PR body).
2. **Verification time**: each cross-line package runs a full verification chain serially, significantly more expensive than the regular lint-only group verification.
3. **Rollback boundary**: snapshots cover tracked files such as `package.json` / `pnpm-lock.yaml`; `node_modules` is not restored.
4. **Unavailable in Action**: GitHub Action does not expose this flag, and there is **no env channel** (prevents CI auto cross-line surprises). The platform can set the new-repository default via runtime `NUXT_PUBLIC_ALLOW_MAJOR_UPGRADE_DEFAULT`.
5. Off by default: without this flag cross-line alerts stay skipped + manual handling.

## Troubleshooting

| Symptom | Cause | Fix |
|:--|:--|:--|
| 401 / 403 | Invalid token or missing `security-events: read`; `GITHUB_TOKEN` always returns 403 for Dependabot alerts | Use a valid token; pass a `Dependabot alerts: read` fine-grained PAT via `--alerts-token` |
| 403 despite permission record | Org SAML SSO not authorized / fine-grained PAT does not cover the repo | Enable SSO per org or authorize the repo |
| Cannot read Dependabot alerts and no PAT | Permission model limitation | Use `--alerts-source pnpm-audit` (`report-only` / `fix` only) |
| `--repo` inference failed | Not in a git repository or no remote | Pass `--repo owner/repo` explicitly |
| `--owner` returns nothing | Token visibility insufficient / topic and include filters too strict | Check token permissions and filters; fall back to a `--repo` list |
| Verification failed after fixes | Upgrade introduced compile / type / test failures | Inspect the report failure; use `--rollback-granularity repo` as an escape hatch if needed |
| Commit contains unrelated changes | `--commit` commits the whole workspace | Re-run in a clean workspace |
| Rate limit 429 | GitHub API quota | Tune backoff with `--max-retries` and `--max-backoff-ms` |

## Why

- **Local execution risk**: `fix` / `fix-and-pr` run install / lint / build / test scripts of the target repository on this machine — equivalent to executing untrusted code. Malicious scripts can read shell environment variables (`GITHUB_TOKEN`, `DEPENDFIX_AI_API_KEY`, etc.). Run in a dedicated container / VM / CI runner, or confirm the repository and dependency sources are trusted; set `DEPENDFIX_SUPPRESS_LOCAL_EXECUTION_WARNING=1` to suppress the startup warning once accepted.
- **Least-privilege tokens**: token permissions are checked at startup; classic PATs with full `repo` scope trigger a warning (non-blocking). Owner-mode scanning scope equals the trust boundary.
- **Dedupe and loop**: PRs dedupe by fix content fingerprint (close old, open new), avoiding PR stacking from repeated alert triggers.
- **AI assessment boundary**: AI only analyzes breaking changes and gives structured suggestions, never replaces human review; dry-run does not trigger or charge.

## Next steps

- CI integration: [GitHub Action](./github-action.md)
- Self-hosted platform and isolated execution: [Platform](./platform.md) / [Sandbox](./sandbox.md)
- Full configuration reference: [Configuration](./configuration.md)
- Contract freeze list: [1.0 Contract Freeze and Migration](https://github.com/dependfix/dependfix/blob/master/docs/guide/contract-freeze.md)
