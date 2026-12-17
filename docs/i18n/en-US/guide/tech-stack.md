# Tech Stack

## Runtime model

dependfix is built on the Node.js runtime + TypeScript stack, with the following layering:

```
┌────────────────────────────────────────────────────────┐
│ CLI (packages/cli)                                       │
│ └─ GitHub Action (action.yml + action/entry.ts)         │
│    └─ MCP Server (packages/mcp)                          │
│       └─ Skill (packages/skills)                         │
├────────────────────────────────────────────────────────┤
│ Engine layer (packages/engine)                            │
│ - NormalizedSecurityAlert / NormalizedReport            │
│ - fetcher (Dependabot / pnpm-audit / Code Scanning)     │
│ - fixer (PR content dedup + frozen-lockfile handling)    │
│ - runner (mode state machine)                            │
│ - AI breaking-change assessment (packages/engine/src/ai) │
├────────────────────────────────────────────────────────┤
│ Core (packages/core)                                      │
│ - Shared types + Zod config schema                        │
│ - GitHub Action workflow inputs                           │
├────────────────────────────────────────────────────────┤
│ Platform (apps/platform) [optional / standalone]          │
│ - Nuxt 4 full-stack Web UI                                │
│ - Better-auth + TypeORM + SQLite (single-org)            │
│ - Runs engine via container / sandbox / GitHub Action    │
└────────────────────────────────────────────────────────┘
```

## Language & runtime

| Layer | Language | Runtime | Build tool |
|:------|:---------|:--------|:-----------|
| `packages/core` | TypeScript (strict) | Node.js ^22.24.0 \|\| ^24.24.0 \|\| ^26.15.0 | tsdown |
| `packages/engine` | TypeScript (strict) | Node.js ^22.24.0 \|\| ^24.24.0 \|\| ^26.15.0 | tsdown |
| `packages/cli` | TypeScript (strict) | Node.js ^22.24.0 \|\| ^24.24.0 \|\| ^26.15.0 | tsdown (ESM only since 0.2.0) |
| `packages/mcp` | TypeScript (strict) | Node.js ^22.24.0 \|\| ^24.24.0 \|\| ^26.15.0 | tsdown |
| `packages/skills` | Markdown + YAML frontmatter | N/A (Claude / Copilot / Cursor consumption) | N/A |
| `apps/platform` | Vue 3 + TypeScript | Node.js ^22.24.0 \|\| ^24.24.0 \|\| ^26.15.0 | Nuxt 4 + Vite |
| `action.yml` (composite, not a package) | YAML | per consumer `actions/setup-node` | N/A |

> Node advisory baseline: the [2026-12-07 security releases](https://nodejs.org/en/blog/vulnerability/december-2026-security-releases) (patched 22.24.0 / 24.24.0 / 26.15.0); 20.x is EOL. The declared support surface is 22.x / 24.x / 26.x (from 22.24.0 / 24.24.0 / 26.15.0), and CI pins Node `26.15.0` to match the engines baseline.

> **Breaking change (since 0.2.0)**: `dependfix` / `@dependfix/core` are now **pure ESM** (CJS dual-format outputs removed). CLI commands and GitHub Action consumption are unaffected; programmatic consumers should use `import`; `require()` needs Node 22.12+ (native `require(ESM)`). Node 20.x CJS programmatic consumers need dynamic `import()`.

## Platform dependencies (`apps/platform`)

Versions are **not** duplicated here — [`apps/platform/package.json`](https://github.com/dependfix/dependfix/blob/master/apps/platform/package.json) is the single source of truth; module-type dependencies are wired in `apps/platform/nuxt.config.ts` (`modules`).

| Dependency | Purpose |
|:-----------|:--------|
| nuxt | Full-stack framework |
| vue | UI framework |
| vue-router | Routing |
| caomei-ui | In-house UI component library (version pinned exactly; PrimeVue 4 migration completed in M31; 0.5.0 in M34.2; 0.6.0 on 2026-10-11 (regression completed 2026-10-12); 0.7.0 on 2026-10-25; 1.0.0-rc.1 from the `next` channel on 2026-10-31; 1.0.0 on 2026-11-08; 1.2.0 via Dependabot on 2026-11-16; 1.4.0 upgraded manually on 2026-11-22; 1.6.0 upgraded manually on 2026-12-05 (1.5.0 + 1.6.0 verified together) — evidence in the [caomei-ui migration upgrades record](https://github.com/dependfix/dependfix/blob/master/docs/design/governance/caomei-ui-migration-upgrades.md)) |
| @lucide/vue | Icon components (passed through `CaomeiIcon`) |
| @nuxtjs/i18n | Internationalization |
| better-auth | Authentication core (SSO / third-party login via `better-auth/plugins` → `genericOAuth`) |
| typeorm / reflect-metadata | ORM framework + decorator runtime |
| better-sqlite3 / pg / mysql2 | SQLite (dev/test) / PostgreSQL (production) / MySQL (alternative) |
| bullmq / ioredis | Task queue + Redis client |
| zod / lodash-es / winston / winston-daily-rotate-file / nodemailer | Validation / utilities / process-level structured logging (console + daily-rotated local files) / email |
| @sentry/nuxt | Observability (errors / performance / key lifecycle events; disabled when the DSN is empty — see the [Chinese platform observability design](https://github.com/dependfix/dependfix/blob/master/docs/design/governance/platform-observability.md)) |

> Only dependencies traceable to `package.json`, `nuxt.config.ts` or source imports are listed; entries without any reference have been removed (Sentry is adopted as of M65.1 (official SaaS, disabled when `SENTRY_DSN` is empty); the `winston` row is now wired up as the platform process-level log channel (see the [platform logging design](https://github.com/dependfix/dependfix/blob/master/docs/design/governance/platform-logging.md)); Axiom remote log aggregation is now integrated (env gate + in-house fetch sender, disabled by default, zero egress when unconfigured; see the [Axiom remote logging design](https://github.com/dependfix/dependfix/blob/master/docs/design/governance/axiom-remote-logging-m79.md)); PWA / VueUse / dayjs / class-validator / dompurify are not used).

## Build & release

dependfix uses **tsdown** (built on Rolldown) as the build tool:

- **Library packages** (`packages/core` / `packages/engine` / `packages/cli` / `packages/mcp`): tsdown builds dual ESM + CJS output (ESM only since 0.2.0) and `.d.ts` type declarations
- **App package** (`apps/platform`): tsdown bundles entry points (single ESM output, no `.d.ts`); the GitHub Action is a root `action.yml` composite, not a package
- **Smoke test**: after `tsdown` build completes, run `node dist/index.js --help` to verify runtime entry is callable

Release process: see [Release Guide](https://github.com/dependfix/dependfix/blob/master/docs/guide/release.md).

## Testing

| Layer | Test framework | Coverage target |
|:------|:---------------|:----------------|
| `packages/*` | Vitest | Statements >= 80% / Branches >= 70% / Functions >= 80% / Lines >= 80% |
| `apps/platform` server | Vitest + Better-SQLite in-memory | Same as above |
| `apps/platform` web | Vitest + Vue Test Utils | Same as above |
| `apps/platform` e2e | Playwright | Critical user flows (5 critical baseline) |
| root `action.yml` (composite) | dogfooded via `uses: ./` in `.github/workflows/security-auto-fix.yml` | N/A |

Coverage report command:

```bash
pnpm run test:coverage
```

Coverage reports are output to `coverage/` (lcov + html + json formats), uploaded as CI artifact for review.

## Code quality tooling

- **ESLint**: v9 flat config + `@nuxt/eslint-config` + typescript-eslint strict rules. Run `pnpm lint` to check
- **commitlint**: Conventional Commits enforcement, run by husky `commit-msg` hook. Commit format: `<type>(<scope>): <subject>`
- **lint-staged**: auto-fix staged files (ESLint `--fix` + `lint-md`) before commit
- **markdownlint**: `lint-md` for `.md` files (project consistency)
- **check:docs**: `scripts/check-docs.mjs` validates local links, link-text section numbers, malformed links, emphasis pairing, site absolute links and archive anchors, runs in CI
- **i18n:audit**: scripts/i18n/audit-locale-keys.mjs validates zh-CN / en-US key set parity, runs in CI
- **distill:wisdom**: scripts/distill-wisdom.mjs validates wisdom active entry count <= threshold, runs before session end

## Dependency management

- **Package manager**: pnpm (monorepo workspace; version pinned in `package.json` → `packageManager`)
- **Lockfile**: `pnpm-lock.yaml` committed; CI uses `pnpm install --frozen-lockfile`
- **Dependency updates**: dependabot auto-creates PRs; dependfix itself is used as the fix tool (self-referential loop with careful audit)
- **Frozen lockfile handling**: see [Quick Start cross-major-upgrade](../guide/quick-start.md) and `pnpm i --frozen-lockfile` auto-fix design

## CI / CD

- **GitHub Actions**: `.github/workflows/test.yml` (lint + typecheck + test + coverage + build + e2e + check:docs + i18n:audit), `.github/workflows/release.yml` (auto-version + publish)
- **Docker image**: `Dockerfile` multi-stage build (apps/platform base, includes engine + cli). Push to `docker.io` + `ghcr.io`
- **Self-hosting**: see [Platform Auth Users design](https://github.com/dependfix/dependfix/blob/master/docs/design/governance/platform-auth-users.md)

## Key design decisions

For full architectural rationale, see [Architecture design](https://github.com/dependfix/dependfix/blob/master/docs/design/governance/architecture.md) (English version pending — see [Chinese source](https://github.com/dependfix/dependfix/blob/master/docs/design/governance/architecture.md)). Key decisions summary:

- **Resource owner abstraction**: align with GitHub official user / org concept, single source of truth (Resource owner), supports multi-org scenarios (C67)
- **Mode state machine**: `report-only` → `fix` → `fix-and-pr` → `cleanup-branches` (progressive execution; each mode is a refinement over the previous, no mode-jump)
- **AI breaking-change assessment**: engine-level AI integration (M5 closed), CLI / MCP / GitHub Action / platform all support via `RuntimeConfig.ai`
- **PR content fingerprint dedup**: close old + open new strategy to avoid branch pile-up (M19.3 closed)
- **No token on disk**: credentials decrypted only in memory during execution; disposed after use
- **Frozen-lockfile 7-category classification**: systematic diagnosis + multi-strategy repair chain (vs blind retry)

## Extension points

If you need to extend dependfix (add a new alert source / a new fixer / a new AI provider):

1. **New alert source**: implement `AlertFetcher` interface in `packages/engine/src/alerts/`, register in `fetcher/index.ts`
2. **New fixer strategy**: add to `packages/engine/src/fixers/` strategy chain, ordered by safety (read-only → write)
3. **New AI provider**: implement `AiProvider` interface in `packages/engine/src/ai/`, register in `provider.ts`
4. **New platform feature**: add API endpoint (Nuxt server route) + DB entity + i18n key + UI component
5. **New skill**: add `packages/skills/<skill-name>/SKILL.md` + register in skill index

All extensions must follow the Development Standard, Testing Standard, and Documentation Standard (English versions pending — see [Chinese source](https://github.com/dependfix/dependfix/blob/master/docs/standards/development.md) for now).