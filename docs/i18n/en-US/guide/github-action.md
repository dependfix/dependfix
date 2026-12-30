# GitHub Action Usage

> **What this page solves**: integrate dependfix into GitHub Actions to scan, fix and open PRs on a schedule or manually. **Who it is for**: teams that want continuous security-alert fixing without maintaining a runtime environment. For a one-off local run see [CLI Usage](./cli.md).

## Prerequisites

- Target repository is writable (create branches and PRs)
- `dependabot-alerts-token`: a fine-grained PAT with only `Dependabot alerts: read` (`GITHUB_TOKEN` always returns 403 for Dependabot alerts)
- Workflow `permissions` include `contents: write`, `pull-requests: write`, `security-events: read`; add `issues: write` when using the baseline-red issue carrier
- Recommended: store the fine-grained token as `secrets.GH_PAT` (GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens → Repository permissions → Dependabot alerts: Read-only)

## Shortest path to success

Create `.github/workflows/dependfix.yml` in the target repository:

```yaml
name: Daily Security Scan
on:
  schedule:
    - cron: '0 6 * * *'   # daily 06:00 UTC
  workflow_dispatch:        # manual trigger

permissions:
  contents: write          # needed by fix-and-pr mode
  pull-requests: write     # needed by fix-and-pr mode
  issues: write            # duplicate PR comments + duplicate label (broader than pull-requests: write)
  security-events: read

jobs:
  scan:
    runs-on: ubuntu-latest
    steps:
      - uses: dependfix/dependfix@v2.0.0
        with:
          mode: fix-and-pr
          severity-threshold: high
          github-token: ${{ secrets.GITHUB_TOKEN }}
          # GITHUB_TOKEN cannot read the Dependabot alerts API (GitHub App-only permission, always 403).
          # Configure a fine-grained PAT with only Dependabot alerts: read:
          dependabot-alerts-token: ${{ secrets.GH_PAT }}
          # Optional: also fetch Code Scanning alerts (requires security-events: read)
          code-scanning: true
```

After pushing, run the workflow once from the Actions tab and confirm the report artifact and PR.

## Steps and expected results

1. **Choose a mode**: `mode` defaults to `fix-and-pr` (auto-fix and open a PR); pass `mode: report-only` or `dry-run: true` to only inspect results.
2. **Configure alert sources**: Dependabot always needs `dependabot-alerts-token`; turn on `code-scanning` if needed.
3. **Limit scope**: single-repo works directly; multi-repo can combine `owner` + `repos` (see "Multi-repo recommendations" below).
4. **Verification chain**: the default chain runs repository scripts; turn on `mirror-ci-scripts` to append CI-only scripts, or use `commands` to replace the whole chain (no merging; default-chain entries must be kept explicitly).
5. **Finish**: the report is written to the workflow summary and uploaded as an artifact (retained 30 days); `fix-and-pr` creates or updates the fix PR.

Expected result: the Action run succeeds, the summary shows alert / fix / failure counts, and the repository has a `dependfix/auto-fix-*` branch and PR (or an empty report when no matching alert exists).

## Action inputs

| Input | Required | Default | Description |
|:-----|:----:|:------|:-----|
| `mode` | no | `fix-and-pr` | Run mode: `report-only` / `fix` / `fix-and-pr` |
| `repos` | no | `''` (current repo) | Target repositories (comma-separated); merged and deduped with `owner` (explicit wins) |
| `owner` | no | `''` | Owner / org auto-discovery (comma-separated). `GITHUB_TOKEN` only sees the current repo; discovering other repos requires a PAT (`github-token`); **configure one action per repository** to keep token scope tight |
| `repo-topics` | no | `''` | Discovery-result topic whitelist (comma-separated, AND semantics; affects discovery result only) |
| `repo-include` | no | `''` | Repository whitelist glob (comma-separated, e.g. `owner/*`, `owner/pkg-*`; applies to discovery result only) |
| `repo-exclude` | no | `''` | Repository blacklist glob (comma-separated; constrains explicit list and discovery result, wins over include on conflict) |
| `repo-topics-exclude` | no | `''` | Discovery-result topic blacklist (comma-separated) |
| `max-concurrency` | no | `1` | Multi-repo concurrency window (1-16; >1 only allowed in `report-only` — fix/fix-and-pr share one workspace, config validation rejects concurrency) |
| `max-retries` | no | `3` | GitHub API rate-limit retries (0-10; 429 / rate-limit exponential backoff) |
| `severity-threshold` | no | `high` | Severity threshold |
| `dry-run` | no | `false` | Dry-run mode (Action fixes and opens PRs by default; local CLI defaults to reporting only, i.e. dry-run=true under report-only) |
| `max-alerts-per-repository` | no | `20` | Max alerts per repository |
| `cleanup-branches` | no | `false` | (fix-and-pr mode) List merged dependfix branches in the report; no automatic deletion |
| `cleanup-branches-auto` | no | `false` | (fix-and-pr mode) Auto-delete merged / closed dependfix branches after the run (non-interactive; never deletes branches with open PRs) |
| `github-token` | yes | — | GitHub token (commit / push / PR; cannot read Dependabot alerts, see below) |
| `dependabot-alerts-token` | no | `''` | Dependabot alerts-only minimum-permission token (fine-grained PAT, only `Dependabot alerts: read`; falls back to `github-token`. `GITHUB_TOKEN` always returns 403) |
| `code-scanning` | no | `false` | Also fetch Code Scanning alerts (parallel source alongside Dependabot, off by default; requires token `security-events: read`, which `GITHUB_TOKEN` has by default) |
| `waiver-mode` | no | `off` | Alert waiver mode: `off` (default, does not read waiver file) / `report` (read-only preview of `.github/dependfix-waivers.json` v0.1/v0.2 with waived / observedOutOfScope counts and details; does not remove alerts or change fix / PR / notification / platform persistence; `enforce` unsupported in stage 0) |
| `max-repos` | no | `100` | Discovery scale cap: max repositories kept (0 means unlimited; prevents one-shot full discovery in large orgs) |
| `commands` | no | `''` | Custom verification commands (comma-separated, replaces the whole default chain — no merging; default-chain entries must be kept explicitly) |
| `mirror-ci-scripts` | no | `false` | Append target-repo CI-only scripts to the verification chain (at most 3, stop on first failure; only command form and script existence are checked, script bodies are not audited) |
| `retry-failed` | no | `false` | Ignore the per-alert attempt cap and force another try (fix-and-pr only) |
| `override-lifecycle` | no | `false` | Security-driven pnpm overrides lifecycle cleanup (delete only redundant entries whose removal leaves resolution unchanged; roll back the whole batch on failure; kept entries are marked Kept in the report and not counted as fixed) |
| `wait-pr-checks` | no | `false` | Wait for check terminal state after opening a PR (failure comment summary does not change exit code) |
| `close-failed-pr` | no | `false` | Close the PR and delete the branch when checks fail and attribution is `self_caused` (requires `wait-pr-checks`) |
| `on-baseline-red` | no | `skip` | Delivery downgrade when the baseline is red (install still fails after fixes): skip / issue / draft, does not change exit code; install timeout / OOM / unconfirmed termination is not pre-existing failure and blocks directly, bypassing this tier |
| `ai` | no | `false` | Enable AI breaking-change assessment (requires `ai-api-key`; dry-run does not trigger or charge) |
| `ai-api-key` | no | `''` | AI API Key (pass from GitHub Secrets such as `secrets.DEEPSEEK_API_KEY` in the workflow; masked via env var) |
| `ai-provider` | no | `openai-compatible` | AI provider: `openai-compatible` (default, DeepSeek and others) / `anthropic` |
| `ai-model` | no | `deepseek-v4-flash` | AI model name |
| `ai-base-url` | no | `https://api.deepseek.com` | OpenAI-compatible endpoint (matches the default model) |
| `ai-api-url` | no | `''` | Anthropic-compatible endpoint (official endpoint when omitted; configurable for self-hosted / gateways) |
| `ai-trigger` | no | `both` | AI trigger scope: `both` / `failure` / `major` |

## Action outputs

| Output | Description |
|:-----|:-----|
| `report-artifact` | Uploaded report artifact name |

After the run, the report is written to the workflow summary (`$GITHUB_STEP_SUMMARY`) and the report artifact (retained 30 days) can be downloaded from the Actions run page.

## Verification

- The Actions run page shows success and the summary contains alert / fix / failure counts
- `fix-and-pr` mode creates a `dependfix/auto-fix-*` branch and PR; repeated runs do not open duplicate PRs
- The artifact can be downloaded and contains Markdown + JSON reports

## Troubleshooting

| Symptom | Cause | Fix |
|:--|:--|:--|
| Dependabot read returns 403 | Used `GITHUB_TOKEN` | Configure `dependabot-alerts-token` (only `Dependabot alerts: read`) |
| PR creation 403 / push denied | `permissions` missing `contents: write` / `pull-requests: write` | Add permissions per the shortest path |
| Owner mode does not discover other repos | `GITHUB_TOKEN` only covers the current repo | Use a PAT as `github-token`, or configure one action per repository |
| Verification chain red but not caused by this fix | Repository baseline already has failures | Use `on-baseline-red` to choose skip / issue / draft downgrade and avoid false alarms |
| Install timeout / OOM | Insufficient resources for dependency install | This blocks directly and does not use baseline-red downgrade; check runner resources or split repositories |
| Check failed but PR not closed | `wait-pr-checks` not enabled or attribution is not `self_caused` | Enable both `wait-pr-checks` and `close-failed-pr` |
| Duplicate PRs / comment noise | Same alert set run repeatedly | Dedupe works by content fingerprint; use `retry-failed` to control retries, close stale PRs manually if needed |

## Why

- **Default change since v0.2**: Action `mode` default changed from `report-only` to `fix-and-pr`, and `dry-run` default from `true` to `false`. Existing consumers that do not pass inputs explicitly change behavior from "report only" to "open a PR automatically" (no auto-merge; reviewable). Confirm `permissions` include write permissions when migrating.
- **Pure ESM artifacts**: `dependfix` / `@dependfix/core` have been ESM-only since 0.2.0; CLI and Action consumption is unaffected, programmatic consumers should use `import`.
- **Branch cleanup**: enable "Automatically delete head branches" in repository settings, or use `cleanup-branches-auto` to clean merged / closed `dependfix/` branches after the run.
- **Multi-repo recommendations**: multi-repo inputs work, but one action per repository is recommended — least privilege and failure isolation; cross-repo owner sweeps fit local CLI or an org-level PAT better (see [CLI Usage](./cli.md)).
- **Execution isolation**: Action runs target-repo dependency scripts on the GitHub-hosted runner; for untrusted repositories start with `report-only`, or switch to the platform sandbox (see [Sandbox Execution](./sandbox.md)).

## Next steps

- Local commands and all flags: [CLI Usage](./cli.md)
- Report-only scan: [Report-only](https://github.com/dependfix/dependfix/blob/master/docs/guide/report-only.md) / Fix and PR: [Fix and PR](https://github.com/dependfix/dependfix/blob/master/docs/guide/fix-and-pr.md)
- Token permissions and creation: [Token Configuration](https://github.com/dependfix/dependfix/blob/master/docs/guide/token-configuration.md)
- Configuration and token permission mapping: [Configuration](./configuration.md)
- Self-hosted platform: [Platform Usage](./platform.md)
- PR auto-merge: [PR Auto-Merge Configuration](https://github.com/dependfix/dependfix/blob/master/docs/guide/auto-merge.md)
