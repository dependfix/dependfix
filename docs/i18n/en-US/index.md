---
layout: home

hero:
    name: "dependfix"
    text: "Auto-fix GitHub security alerts"
    tagline: "Batch, controllable fixes and automated PR creation for Dependabot / Code Scanning alerts"
    actions:
        - theme: brand
          text: Quick Start
          link: /en-US/guide/quick-start
        - theme: alt
          text: GitHub
          link: https://github.com/dependfix/dependfix

features:
    - title: Run a scan or fix locally
      details: Zero-install via npx. Start with report-only to review alerts, then move to fix or fix-and-pr; supports multi-repo owner discovery and a token-free pnpm audit fallback.
      link: /en-US/guide/quick-start
    - title: Automate fixes in CI
      details: "Wire into GitHub Actions with a single uses: line; scheduled or manual runs open PRs, run verification and wait for CI results."
      link: /guide/github-action
    - title: Self-hosted platform and sandboxed execution
      details: Deploy the management platform with Docker to manage repositories and credentials; sandbox execution runs dependency scripts in an isolated rootless container.
      link: /guide/platform
---

## How it works

1. **Fetch**: read Dependabot / Code Scanning alerts from GitHub, or pull from `pnpm audit` locally.
2. **Filter**: filter by severity, repository lists and topics; deduplicate alerts.
3. **Fix**: upgrade affected dependencies and repair lockfiles or pnpm overrides when needed.
4. **Verify**: run the target repository's install, lint, build, typecheck and test; roll back on failure.
5. **Deliver**: commit, push and open a PR; repeated runs deduplicate by fix content.
6. **Report**: emit Markdown + JSON reports and a trend index.

## Version

<img alt="Version" src="https://img.shields.io/github/v/tag/dependfix/dependfix" /> <img alt="Node" src="https://img.shields.io/badge/node-%5E22.24.0%20%7C%7C%20%5E24.24.0%20%7C%7C%20%5E26.15.0-blue.svg" />

See [GitHub Releases](https://github.com/dependfix/dependfix/releases) for release notes. New pages are published in Chinese first; use the language menu to switch to the Chinese source of truth.
