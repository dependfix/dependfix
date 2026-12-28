import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { AppError } from '@dependfix/core'
import { readEnvConfig, resolveRuntimeConfig } from './index'

describe('resolveRuntimeConfig', () => {
    it('reads defaults from env when required inputs exist', () => {
        const config = resolveRuntimeConfig({
            env: {
                GITHUB_TOKEN: 'token-from-env',
                DEPENDFIX_REPOSITORIES: 'owner/repo-a, owner/repo-b',
            },
        })

        expect(config).toEqual({
            mode: 'report-only',
            severityThreshold: 'high',
            repositories: ['owner/repo-a', 'owner/repo-b'],
            dryRun: true,
            createPullRequest: false,
            commit: false,
            push: false,
            cleanupBranches: false,
            cleanupBranchesAuto: false,
            githubToken: 'token-from-env',
            alertSource: 'github-dependabot',
            codeScanningEnabled: false,
            codeQualityEnabled: false,
            waiverMode: 'off',
            allowMajorUpgrade: false,
            rollbackGranularity: 'unit',
            mirrorCiScripts: false,
            retryFailed: false,
            overrideLifecycle: false,
            onBaselineRed: 'skip',
            waitPrChecks: false,
            closeFailedPr: false,
            prCheckTimeoutMs: 900000,
            prCheckRunBudgetMs: 1200000,
            maxAlertsPerRepository: 20,
            maxConcurrency: 1,
            maxRetries: 3,
            maxBackoffMs: 30000,
            maxRepos: 100,
            ai: {
                enabled: false,
                provider: 'openai-compatible',
                model: 'deepseek-v4-flash',
                baseUrl: 'https://api.deepseek.com',
                trigger: 'both',
            },
        })
    })


    it('parses waiverMode report from env and CLI override', () => {
        const fromEnv = resolveRuntimeConfig({
            env: {
                GITHUB_TOKEN: 'token-from-env',
                DEPENDFIX_REPOSITORIES: 'owner/repo-a',
                DEPENDFIX_WAIVER_MODE: 'report',
            },
        })
        expect(fromEnv.waiverMode).toBe('report')
        const cliWins = resolveRuntimeConfig({
            env: {
                GITHUB_TOKEN: 'token-from-env',
                DEPENDFIX_REPOSITORIES: 'owner/repo-a',
                DEPENDFIX_WAIVER_MODE: 'report',
            },
            cliOverrides: { waiverMode: 'off' },
        })
        expect(cliWins.waiverMode).toBe('off')
    })

    it('rejects enforce waiverMode in stage 0', () => {
        expect(() => resolveRuntimeConfig({
            env: {
                GITHUB_TOKEN: 'token-from-env',
                DEPENDFIX_REPOSITORIES: 'owner/repo-a',
                DEPENDFIX_WAIVER_MODE: 'enforce',
            },
        })).toThrow(/waiverMode=enforce/)
    })

    it('parses upgradeGroups from env (name1:pkg1,pkg2;name2:pkg3)', () => {
        const config = resolveRuntimeConfig({
            env: {
                GITHUB_TOKEN: 'token-from-env',
                DEPENDFIX_REPOSITORIES: 'owner/repo-a',
                DEPENDFIX_UPGRADE_GROUPS: 'eslint-stack:eslint,eslint-plugin-vue;types-group:@types/express,@types/koa',
            },
        })

        expect(config.upgradeGroups).toEqual({
            'eslint-stack': ['eslint', 'eslint-plugin-vue'],
            'types-group': ['@types/express', '@types/koa'],
        })
    })


    it('lets cli upgradeGroups override env upgradeGroups', () => {
        const config = resolveRuntimeConfig({
            env: {
                GITHUB_TOKEN: 'token-from-env',
                DEPENDFIX_REPOSITORIES: 'owner/repo-a',
                DEPENDFIX_UPGRADE_GROUPS: 'env-group:env-pkg',
            },
            cliOverrides: {
                upgradeGroups: { 'cli-group': ['cli-pkg'] },
            },
        })

        expect(config.upgradeGroups).toEqual({ 'cli-group': ['cli-pkg'] })
    })


    it('throws readable validation errors for missing critical config', () => {
        expect(() => resolveRuntimeConfig({ env: {} })).toThrowError(AppError)
        expect(() => resolveRuntimeConfig({ env: {} })).toThrow('Missing GitHub token')
    })

    it('reads alertsToken from env (Dependabot alerts 专用最小权限 token)', () => {
        const config = resolveRuntimeConfig({
            env: {
                GITHUB_TOKEN: 'token-from-env',
                DEPENDFIX_REPOSITORIES: 'owner/repo-a',
                DEPENDFIX_ALERTS_TOKEN: 'github_pat_alerts_only',
            },
        })

        expect(config.alertsToken).toBe('github_pat_alerts_only')
        expect(config.githubToken).toBe('token-from-env')
    })


    it('leaves alertsToken undefined when not provided (fallback to githubToken)', () => {
        const config = resolveRuntimeConfig({
            env: {
                GITHUB_TOKEN: 'token-from-env',
                DEPENDFIX_REPOSITORIES: 'owner/repo-a',
            },
        })

        expect(config.alertsToken).toBeUndefined()
    })

    it('reads cleanupBranchesAuto from env', () => {
        const config = resolveRuntimeConfig({
            env: {
                GITHUB_TOKEN: 'token-from-env',
                DEPENDFIX_REPOSITORIES: 'owner/repo-a',
                DEPENDFIX_CLEANUP_BRANCHES_AUTO: 'true',
            },
        })

        expect(config.cleanupBranchesAuto).toBe(true)
    })


    it('rejects invalid create pr combinations', () => {
        expect(() => resolveRuntimeConfig({
            env: {
                GITHUB_TOKEN: 'token-from-env',
                DEPENDFIX_REPOSITORIES: 'owner/repo-a',
                DEPENDFIX_CREATE_PR: 'true',
            },
        })).toThrow('createPullRequest cannot be enabled when mode is report-only.')
    })

    it('resolves fix-and-pr defaults to dryRun=false and createPullRequest=true', () => {
        const config = resolveRuntimeConfig({
            env: {
                GITHUB_TOKEN: 'token-from-env',
                DEPENDFIX_REPOSITORIES: 'owner/repo-a',
                DEPENDFIX_MODE: 'fix-and-pr',
            },
        })

        expect(config.mode).toBe('fix-and-pr')
        expect(config.dryRun).toBe(false)
        expect(config.createPullRequest).toBe(true)
        // 默认组合必须通过互斥校验（dryRun && createPullRequest 不允许）
        expect(() => resolveRuntimeConfig({
            env: {
                GITHUB_TOKEN: 'token-from-env',
                DEPENDFIX_REPOSITORIES: 'owner/repo-a',
                DEPENDFIX_MODE: 'fix-and-pr',
            },
        })).not.toThrow()
    })

    it('rejects dryRun together with createPullRequest', () => {
        expect(() => resolveRuntimeConfig({
            env: {
                GITHUB_TOKEN: 'token-from-env',
                DEPENDFIX_REPOSITORIES: 'owner/repo-a',
                DEPENDFIX_MODE: 'fix-and-pr',
                DEPENDFIX_DRY_RUN: 'true',
            },
        })).toThrow('createPullRequest cannot be enabled while dryRun is true.')
    })

    it('resolves cleanup-branches mode without repair-specific flags', () => {
        const config = resolveRuntimeConfig({
            env: {
                GITHUB_TOKEN: 'token-from-env',
                DEPENDFIX_REPOSITORIES: 'owner/repo-a',
                DEPENDFIX_MODE: 'cleanup-branches',
            },
        })

        expect(config.mode).toBe('cleanup-branches')
        expect(config.createPullRequest).toBe(false)
        expect(config.dryRun).toBe(false)
        expect(config.commit).toBe(false)
    })


})

describe('resolveRuntimeConfig — commit / push 交付开关', () => {
    it('rejects push without commit', () => {
        expect(() => resolveRuntimeConfig({
            env: { GITHUB_TOKEN: 't', DEPENDFIX_REPOSITORIES: 'owner/repo-a', DEPENDFIX_MODE: 'fix', DEPENDFIX_PUSH: 'true' },
        })).toThrow(/push requires commit/)
    })

    it('reads push from env and lets cli override it', () => {
        const fromEnv = resolveRuntimeConfig({
            env: { GITHUB_TOKEN: 't', DEPENDFIX_REPOSITORIES: 'owner/repo-a', DEPENDFIX_MODE: 'fix', DEPENDFIX_COMMIT: 'true', DEPENDFIX_PUSH: 'true' },
        })
        expect(fromEnv.push).toBe(true)
        const fromCli = resolveRuntimeConfig({
            env: { GITHUB_TOKEN: 't', DEPENDFIX_REPOSITORIES: 'owner/repo-a', DEPENDFIX_MODE: 'fix', DEPENDFIX_COMMIT: 'true', DEPENDFIX_PUSH: 'true' },
            cliOverrides: { push: false },
        })
        expect(fromCli.push).toBe(false)
    })

    it('rejects commit while dry-run is enabled', () => {
        expect(() => resolveRuntimeConfig({
            env: {
                GITHUB_TOKEN: 'token-from-env',
                DEPENDFIX_REPOSITORIES: 'owner/repo-a',
                DEPENDFIX_MODE: 'fix',
                DEPENDFIX_COMMIT: 'true',
                DEPENDFIX_DRY_RUN: 'true',
            },
        })).toThrow('commit cannot be enabled while dryRun is true.')
    })

    it('rejects commit in report-only mode', () => {
        expect(() => resolveRuntimeConfig({
            env: {
                GITHUB_TOKEN: 'token-from-env',
                DEPENDFIX_REPOSITORIES: 'owner/repo-a',
                DEPENDFIX_COMMIT: 'true',
            },
        })).toThrow('commit is only supported in fix mode.')
    })

    it('rejects commit in fix-and-pr mode even without create-pr', () => {
        expect(() => resolveRuntimeConfig({
            env: {
                GITHUB_TOKEN: 'token-from-env',
                DEPENDFIX_REPOSITORIES: 'owner/repo-a',
                DEPENDFIX_MODE: 'fix-and-pr',
                DEPENDFIX_COMMIT: 'true',
                DEPENDFIX_CREATE_PR: 'false',
            },
        })).toThrow('commit is only supported in fix mode.')
    })

    it('rejects commit together with createPullRequest', () => {
        expect(() => resolveRuntimeConfig({
            env: {
                GITHUB_TOKEN: 'token-from-env',
                DEPENDFIX_REPOSITORIES: 'owner/repo-a',
                DEPENDFIX_MODE: 'fix',
                DEPENDFIX_COMMIT: 'true',
                DEPENDFIX_CREATE_PR: 'true',
            },
        })).toThrow('commit cannot be enabled together with createPullRequest.')
    })

    it('rejects invalid repository identifier format', () => {
        expect(() => resolveRuntimeConfig({
            env: {
                GITHUB_TOKEN: 'token-from-env',
                DEPENDFIX_REPOSITORIES: 'owner/repo-a, invalid-repo, owner/repo-b',
            },
        })).toThrow('Invalid repository identifier')
    })

    it('reads alertSource from env (pnpm-audit local fallback)', () => {
        const config = resolveRuntimeConfig({
            env: {
                DEPENDFIX_ALERTS_SOURCE: 'pnpm-audit',
            },
        })

        expect(config.alertSource).toBe('pnpm-audit')
    })


    it('defaults alertSource to github-dependabot', () => {
        const config = resolveRuntimeConfig({
            env: { GITHUB_TOKEN: 'token', DEPENDFIX_REPOSITORIES: 'owner/repo-a' },
        })

        expect(config.alertSource).toBe('github-dependabot')
    })

    it('rejects invalid alerts-source value', () => {
        expect(() => resolveRuntimeConfig({
            env: { DEPENDFIX_ALERTS_SOURCE: 'osv-scanner' },
        })).toThrow('DEPENDFIX_ALERTS_SOURCE must be one of')
    })


    it('allows pnpm-audit without GitHub token (repositories may fall back to git remote or local)', () => {
        // 无 token 不报错；无 --repo 时由 app 层解析（git remote → local 兜底）。
        // config 层在无显式 repos 时仍会尝试 git remote 推断（本仓库即 dependfix/dependfix）。
        const config = resolveRuntimeConfig({
            env: { DEPENDFIX_ALERTS_SOURCE: 'pnpm-audit' },
        })

        expect(config.alertSource).toBe('pnpm-audit')
        expect(config.githubToken).toBe('')
        expect(config.repositories.length).toBeLessThanOrEqual(1)
    })

    it('allows pnpm-audit with a single explicit repository', () => {
        const config = resolveRuntimeConfig({
            env: {
                DEPENDFIX_ALERTS_SOURCE: 'pnpm-audit',
                DEPENDFIX_REPOSITORIES: 'owner/repo-a',
            },
        })

        expect(config.repositories).toEqual(['owner/repo-a'])
    })

    it('rejects pnpm-audit with multiple repositories (audit scans one workspace)', () => {
        expect(() => resolveRuntimeConfig({
            env: {
                DEPENDFIX_ALERTS_SOURCE: 'pnpm-audit',
                DEPENDFIX_REPOSITORIES: 'owner/repo-a, owner/repo-b',
            },
        })).toThrow('pnpm-audit alert source supports at most one repository')
    })

    it('rejects pnpm-audit with fix-and-pr mode (PR requires GitHub)', () => {
        expect(() => resolveRuntimeConfig({
            env: {
                DEPENDFIX_ALERTS_SOURCE: 'pnpm-audit',
                DEPENDFIX_MODE: 'fix-and-pr',
            },
        })).toThrow('fix-and-pr mode requires the github-dependabot alert source')
    })

    it('rejects pnpm-audit with cleanup-branches mode (branch cleanup needs GitHub API)', () => {
        expect(() => resolveRuntimeConfig({
            env: {
                DEPENDFIX_ALERTS_SOURCE: 'pnpm-audit',
                DEPENDFIX_MODE: 'cleanup-branches',
            },
        })).toThrow('cleanup-branches mode requires the github-dependabot alert source')
    })

    it('disables code scanning by default (backward compatible)', () => {
        const config = resolveRuntimeConfig({
            env: { GITHUB_TOKEN: 't', DEPENDFIX_REPOSITORIES: 'foo/bar' },
        })

        expect(config.codeScanningEnabled).toBe(false)
    })

    it('enables code scanning via env flag', () => {
        const config = resolveRuntimeConfig({
            env: {
                GITHUB_TOKEN: 't',
                DEPENDFIX_REPOSITORIES: 'foo/bar',
                DEPENDFIX_CODE_SCANNING: 'true',
            },
        })

        expect(config.codeScanningEnabled).toBe(true)
    })


    it('rejects code scanning with pnpm-audit source (Code Scanning is a GitHub API source)', () => {
        expect(() => resolveRuntimeConfig({
            env: {
                DEPENDFIX_ALERTS_SOURCE: 'pnpm-audit',
                DEPENDFIX_CODE_SCANNING: 'true',
            },
        })).toThrow('code-scanning requires the github-dependabot alert source')
    })

    it('disables major upgrade by default (backward compatible)', () => {
        const config = resolveRuntimeConfig({
            env: { GITHUB_TOKEN: 't', DEPENDFIX_REPOSITORIES: 'foo/bar' },
        })

        expect(config.allowMajorUpgrade).toBe(false)
    })


    it('ignores env variable for major upgrade (CLI-only, no env channel)', () => {
        // 刻意无 DEPENDFIX_ALLOW_MAJOR_UPGRADE 通道：保证 Action 结构性禁用（action.yml 未暴露 input 且无法经 env 绕过）
        const config = resolveRuntimeConfig({
            env: {
                GITHUB_TOKEN: 't',
                DEPENDFIX_REPOSITORIES: 'foo/bar',
                DEPENDFIX_ALLOW_MAJOR_UPGRADE: 'true',
            },
        })

        expect(config.allowMajorUpgrade).toBe(false)
    })


    it('defaults rollbackGranularity to unit and reads repo via env', () => {
        expect(resolveRuntimeConfig({
            env: { GITHUB_TOKEN: 't', DEPENDFIX_REPOSITORIES: 'foo/bar' },
        }).rollbackGranularity).toBe('unit')
        expect(resolveRuntimeConfig({
            env: {
                GITHUB_TOKEN: 't',
                DEPENDFIX_REPOSITORIES: 'foo/bar',
                DEPENDFIX_ROLLBACK_GRANULARITY: 'repo',
            },
        }).rollbackGranularity).toBe('repo')
    })

    it('rejects invalid rollbackGranularity', () => {
        expect(() => resolveRuntimeConfig({
            env: {
                GITHUB_TOKEN: 't',
                DEPENDFIX_REPOSITORIES: 'foo/bar',
                DEPENDFIX_ROLLBACK_GRANULARITY: 'batch',
            },
        })).toThrow('ROLLBACK_GRANULARITY must be one of: unit, repo')
    })

    it('defaults mirrorCiScripts to false and reads CLI override / env (CLI 优先)', () => {
        const base = { GITHUB_TOKEN: 't', DEPENDFIX_REPOSITORIES: 'foo/bar' }

        expect(resolveRuntimeConfig({ env: base }).mirrorCiScripts).toBe(false)
        expect(resolveRuntimeConfig({
            env: { ...base, DEPENDFIX_MIRROR_CI_SCRIPTS: 'true' },
        }).mirrorCiScripts).toBe(true)
        expect(resolveRuntimeConfig({
            env: { ...base, DEPENDFIX_MIRROR_CI_SCRIPTS: 'true' },
            cliOverrides: { mirrorCiScripts: false },
        }).mirrorCiScripts).toBe(false)
    })

    it('defaults retryFailed to false and reads CLI override / env (CLI 优先)', () => {
        const base = { GITHUB_TOKEN: 't', DEPENDFIX_REPOSITORIES: 'foo/bar' }

        expect(resolveRuntimeConfig({ env: base }).retryFailed).toBe(false)
        expect(resolveRuntimeConfig({
            env: { ...base, DEPENDFIX_RETRY_FAILED: 'true' },
        }).retryFailed).toBe(true)
        expect(resolveRuntimeConfig({
            env: { ...base, DEPENDFIX_RETRY_FAILED: 'true' },
            cliOverrides: { retryFailed: false },
        }).retryFailed).toBe(false)
    })

    it('defaults overrideLifecycle to false and reads CLI override / env (CLI 优先)', () => {
        const base = { GITHUB_TOKEN: 't', DEPENDFIX_REPOSITORIES: 'foo/bar' }

        expect(resolveRuntimeConfig({ env: base }).overrideLifecycle).toBe(false)
        expect(resolveRuntimeConfig({
            env: { ...base, DEPENDFIX_OVERRIDE_LIFECYCLE: 'true' },
        }).overrideLifecycle).toBe(true)
        expect(resolveRuntimeConfig({
            env: { ...base, DEPENDFIX_OVERRIDE_LIFECYCLE: 'true' },
            cliOverrides: { overrideLifecycle: false },
        }).overrideLifecycle).toBe(false)
    })

    it('PR check 回环：默认关闭，读取 env / CLI（CLI 优先）与预算', () => {
        const base = { GITHUB_TOKEN: 't', DEPENDFIX_REPOSITORIES: 'foo/bar' }

        const defaults = resolveRuntimeConfig({ env: base })
        expect(defaults.waitPrChecks).toBe(false)
        expect(defaults.closeFailedPr).toBe(false)
        expect(defaults.prCheckTimeoutMs).toBe(900_000)
        expect(defaults.prCheckRunBudgetMs).toBe(1_200_000)

        const fromEnv = resolveRuntimeConfig({
            env: {
                ...base,
                DEPENDFIX_MODE: 'fix-and-pr',
                DEPENDFIX_WAIT_PR_CHECKS: 'true',
                DEPENDFIX_CLOSE_FAILED_PR: 'true',
                DEPENDFIX_PR_CHECK_TIMEOUT_MS: '600000',
                DEPENDFIX_PR_CHECK_RUN_BUDGET_MS: '900000',
            },
        })
        expect(fromEnv.waitPrChecks).toBe(true)
        expect(fromEnv.closeFailedPr).toBe(true)
        expect(fromEnv.prCheckTimeoutMs).toBe(600_000)
        expect(fromEnv.prCheckRunBudgetMs).toBe(900_000)

        const cliWins = resolveRuntimeConfig({
            env: { ...base, DEPENDFIX_MODE: 'fix-and-pr', DEPENDFIX_WAIT_PR_CHECKS: 'false' },
            cliOverrides: { waitPrChecks: true },
        })
        expect(cliWins.waitPrChecks).toBe(true)
    })

    it('deadlineAt 仅经 CLI 执行层覆盖透传（无 env 通道）', () => {
        const base = { GITHUB_TOKEN: 'ghp_test' }
        expect(resolveRuntimeConfig({ env: base }).deadlineAt).toBeUndefined()
        const deadlineAt = Date.now() + 60_000
        expect(resolveRuntimeConfig({ env: base, cliOverrides: { deadlineAt } }).deadlineAt).toBe(deadlineAt)
        // 环境变量不能改写（避免目标仓库 / 环境意外缩短或延长预算）
        expect(resolveRuntimeConfig({ env: { ...base, DEPENDFIX_DEADLINE_AT: '1' } }).deadlineAt).toBeUndefined()
    })

    it('jobBudgetMs 缺省 undefined（仅 Actions 兜底），env 可覆盖且越界 fail-fast', () => {
        const base = { GITHUB_TOKEN: 't', DEPENDFIX_REPOSITORIES: 'foo/bar' }
        expect(resolveRuntimeConfig({ env: base }).jobBudgetMs).toBeUndefined()
        expect(resolveRuntimeConfig({
            env: { ...base, DEPENDFIX_JOB_BUDGET_MS: '1800000' },
        }).jobBudgetMs).toBe(1_800_000)
        expect(() => resolveRuntimeConfig({
            env: { ...base, DEPENDFIX_JOB_BUDGET_MS: '59999' },
        })).toThrow(/jobBudgetMs must be a duration between 60000 and 7200000/)
        // 时长单位与纯数字毫秒等价；非法单位 fail-fast
        expect(resolveRuntimeConfig({
            env: { ...base, DEPENDFIX_JOB_BUDGET_MS: '25m' },
        }).jobBudgetMs).toBe(1_500_000)
        expect(() => resolveRuntimeConfig({
            env: { ...base, DEPENDFIX_JOB_BUDGET_MS: 'soon' },
        })).toThrow(/must be a positive duration/)
    })

    it('时长 env 支持单位，无单位小数按毫秒向下取整', () => {
        const base = { GITHUB_TOKEN: 't', DEPENDFIX_REPOSITORIES: 'foo/bar' }
        expect(resolveRuntimeConfig({
            env: { ...base, DEPENDFIX_MAX_BACKOFF_MS: '30s' },
        }).maxBackoffMs).toBe(30_000)
        expect(resolveRuntimeConfig({
            env: { ...base, DEPENDFIX_MAX_BACKOFF_MS: '200.5' },
        }).maxBackoffMs).toBe(200)
        expect(resolveRuntimeConfig({
            env: { ...base, DEPENDFIX_PR_CHECK_TIMEOUT_MS: '15m' },
        }).prCheckTimeoutMs).toBe(900_000)
    })

    it('closeFailedPr 未开启等待 → CONFIG_VALIDATION_ERROR（不静默失活）', () => {
        expect(() => resolveRuntimeConfig({
            env: { GITHUB_TOKEN: 't', DEPENDFIX_REPOSITORIES: 'foo/bar', DEPENDFIX_MODE: 'fix-and-pr' },
            cliOverrides: { closeFailedPr: true },
        })).toThrow(/closeFailedPr requires waitPrChecks/)
    })

    it('waitPrChecks 在非 fix-and-pr 模式 → CONFIG_VALIDATION_ERROR', () => {
        expect(() => resolveRuntimeConfig({
            env: { GITHUB_TOKEN: 't', DEPENDFIX_REPOSITORIES: 'foo/bar' },
            cliOverrides: { waitPrChecks: true },
        })).toThrow(/waitPrChecks is only supported in fix-and-pr/)
    })

    it('等待预算越界 → CONFIG_VALIDATION_ERROR', () => {
        for (const value of [59_999, 1_800_001]) {
            expect(() => resolveRuntimeConfig({
                env: { GITHUB_TOKEN: 't', DEPENDFIX_REPOSITORIES: 'foo/bar', DEPENDFIX_MODE: 'fix-and-pr' },
                cliOverrides: { waitPrChecks: true, prCheckTimeoutMs: value },
            })).toThrow(/prCheckTimeoutMs must be a duration between 60000 and 1800000/)
        }
    })

    it('rejects invalid DEPENDFIX_RETRY_FAILED value', () => {
        expect(() => resolveRuntimeConfig({
            env: {
                GITHUB_TOKEN: 't',
                DEPENDFIX_REPOSITORIES: 'foo/bar',
                DEPENDFIX_RETRY_FAILED: 'maybe',
            },
        })).toThrow('Invalid boolean value')
    })

    it('rejects invalid DEPENDFIX_MIRROR_CI_SCRIPTS value', () => {
        expect(() => resolveRuntimeConfig({
            env: {
                GITHUB_TOKEN: 't',
                DEPENDFIX_REPOSITORIES: 'foo/bar',
                DEPENDFIX_MIRROR_CI_SCRIPTS: 'maybe',
            },
        })).toThrow('Invalid boolean value')
    })

    it('defaults toolchainPnpmVersion to undefined (resolved from packageManager at repair time)', () => {
        const config = resolveRuntimeConfig({
            env: { GITHUB_TOKEN: 't', DEPENDFIX_REPOSITORIES: 'foo/bar' },
        })
        expect(config.toolchainPnpmVersion).toBeUndefined()
    })

    it('rejects unsafe toolchainPnpmVersion (command injection guard)', () => {
        expect(() => resolveRuntimeConfig({
            env: {
                GITHUB_TOKEN: 't',
                DEPENDFIX_REPOSITORIES: 'foo/bar',
                DEPENDFIX_TOOLCHAIN_PNPM_VERSION: '1; touch /tmp/pwned',
            },
        })).toThrow('Invalid toolchainPnpmVersion')
    })

    it('still requires token for github-dependabot source', () => {
        expect(() => resolveRuntimeConfig({
            env: { DEPENDFIX_ALERTS_SOURCE: 'github-dependabot' },
        })).toThrow('Missing GitHub token')
    })

    // -----------------------------------------------------------------------
    // owner discovery
    // -----------------------------------------------------------------------

    it('parses owner and repoTopics from env (comma separated)', () => {
        const config = resolveRuntimeConfig({
            env: {
                GITHUB_TOKEN: 't',
                DEPENDFIX_OWNER: 'foo, my-org',
                DEPENDFIX_REPO_TOPICS: 'node, pnpm',
            },
        })

        expect(config.owner).toEqual(['foo', 'my-org'])
        expect(config.repoTopics).toEqual(['node', 'pnpm'])
    })

    it('parses repo include/exclude/topics-exclude policies from env', () => {
        const config = resolveRuntimeConfig({
            env: {
                GITHUB_TOKEN: 't',
                DEPENDFIX_OWNER: 'foo',
                DEPENDFIX_REPO_INCLUDE: 'foo/*,bar/*',
                DEPENDFIX_REPO_EXCLUDE: 'foo/legacy-*',
                DEPENDFIX_REPO_TOPICS_EXCLUDE: 'deprecated,archived',
            },
        })

        expect(config.repoInclude).toEqual(['foo/*', 'bar/*'])
        expect(config.repoExclude).toEqual(['foo/legacy-*'])
        expect(config.repoTopicsExclude).toEqual(['deprecated', 'archived'])
    })


    it('allows missing repositories when owner is provided', () => {
        const config = resolveRuntimeConfig({
            env: { GITHUB_TOKEN: 't', DEPENDFIX_OWNER: 'foo' },
            // 无 git remote 的目录，避免 repositories 推断干扰
            workDir: mkdtempSync(join(tmpdir(), 'dependfix-config-')),
        })

        expect(config.repositories).toEqual([])
        expect(config.owner).toEqual(['foo'])
    })

    it('rejects owner discovery with pnpm-audit alert source', () => {
        expect(() => resolveRuntimeConfig({
            env: {
                GITHUB_TOKEN: 't',
                DEPENDFIX_ALERTS_SOURCE: 'pnpm-audit',
                DEPENDFIX_OWNER: 'foo',
            },
        })).toThrow('--owner / DEPENDFIX_OWNER requires the github-dependabot alert source')
    })

    it('rejects owner discovery in cleanup-branches mode', () => {
        expect(() => resolveRuntimeConfig({
            env: {
                GITHUB_TOKEN: 't',
                DEPENDFIX_MODE: 'cleanup-branches',
                DEPENDFIX_OWNER: 'foo',
            },
        })).toThrow('not supported in cleanup-branches mode')
    })

    // -----------------------------------------------------------------------
    // 并发配置
    // -----------------------------------------------------------------------

    it('parses maxConcurrency and maxRetries from env', () => {
        const config = resolveRuntimeConfig({
            env: {
                GITHUB_TOKEN: 't',
                DEPENDFIX_REPOSITORIES: 'foo/bar',
                DEPENDFIX_MAX_CONCURRENCY: '4',
                DEPENDFIX_MAX_RETRIES: '5',
            },
        })

        expect(config.maxConcurrency).toBe(4)
        expect(config.maxRetries).toBe(5)
    })


    it('rejects maxBackoffMs outside 100-120000', () => {
        expect(() => resolveRuntimeConfig({
            env: {
                GITHUB_TOKEN: 't',
                DEPENDFIX_REPOSITORIES: 'foo/bar',
                DEPENDFIX_MAX_BACKOFF_MS: '50',
            },
        })).toThrow('maxBackoffMs must be between 100 and 120000')
    })

    it('rejects maxConcurrency outside 1-16', () => {
        expect(() => resolveRuntimeConfig({
            env: {
                GITHUB_TOKEN: 't',
                DEPENDFIX_REPOSITORIES: 'foo/bar',
                DEPENDFIX_MAX_CONCURRENCY: '17',
            },
        })).toThrow('maxConcurrency must be between 1 and 16')
    })

    it('allows maxRetries=0 (retry disabled)', () => {
        const config = resolveRuntimeConfig({
            env: {
                GITHUB_TOKEN: 't',
                DEPENDFIX_REPOSITORIES: 'foo/bar',
                DEPENDFIX_MAX_RETRIES: '0',
            },
        })
        expect(config.maxRetries).toBe(0)
    })

    it('rejects maxRetries above 10', () => {
        expect(() => resolveRuntimeConfig({
            env: {
                GITHUB_TOKEN: 't',
                DEPENDFIX_REPOSITORIES: 'foo/bar',
                DEPENDFIX_MAX_RETRIES: '11',
            },
        })).toThrow('maxRetries must be between 0 and 10')
    })

    it('rejects maxConcurrency > 1 in fix mode (shared workDir write race)', () => {
        expect(() => resolveRuntimeConfig({
            env: {
                GITHUB_TOKEN: 't',
                DEPENDFIX_REPOSITORIES: 'foo/bar',
                DEPENDFIX_MODE: 'fix',
                DEPENDFIX_MAX_CONCURRENCY: '2',
            },
        })).toThrow('only supported in report-only mode')
    })

    it('rejects maxConcurrency > 1 in fix-and-pr mode (shared workDir write race)', () => {
        expect(() => resolveRuntimeConfig({
            env: {
                GITHUB_TOKEN: 't',
                DEPENDFIX_REPOSITORIES: 'foo/bar',
                DEPENDFIX_MODE: 'fix-and-pr',
                DEPENDFIX_MAX_CONCURRENCY: '2',
            },
        })).toThrow('only supported in report-only mode')
    })

    it('allows maxConcurrency > 1 in report-only mode', () => {
        const config = resolveRuntimeConfig({
            env: {
                GITHUB_TOKEN: 't',
                DEPENDFIX_REPOSITORIES: 'foo/bar',
                DEPENDFIX_MAX_CONCURRENCY: '4',
            },
        })
        expect(config.maxConcurrency).toBe(4)
    })

    it('rejects maxConcurrency > 1 in cleanup-branches mode (sequential)', () => {
        expect(() => resolveRuntimeConfig({
            env: {
                GITHUB_TOKEN: 't',
                DEPENDFIX_REPOSITORIES: 'foo/bar',
                DEPENDFIX_MODE: 'cleanup-branches',
                DEPENDFIX_MAX_CONCURRENCY: '2',
            },
        })).toThrow('not supported in cleanup-branches mode')
    })

    // -----------------------------------------------------------------------
    // 整数字面量严格校验（修复：拒绝 parseInt 静默截断）
    // -----------------------------------------------------------------------

    it('rejects decimal env values instead of silently truncating', () => {
        expect(() => resolveRuntimeConfig({
            env: {
                GITHUB_TOKEN: 't',
                DEPENDFIX_REPOSITORIES: 'foo/bar',
                DEPENDFIX_MAX_CONCURRENCY: '2.5',
            },
        })).toThrow('must be a positive integer')
        // 时长类 env（MAX_BACKOFF_MS）走 parseDurationMs，允许小数并向下取整，见「时长单位」用例
    })

    it('rejects negative / malformed env integers', () => {
        expect(() => resolveRuntimeConfig({
            env: {
                GITHUB_TOKEN: 't',
                DEPENDFIX_REPOSITORIES: 'foo/bar',
                DEPENDFIX_MAX_RETRIES: '-1',
            },
        })).toThrow('must be a non-negative integer')
        expect(() => resolveRuntimeConfig({
            env: {
                GITHUB_TOKEN: 't',
                DEPENDFIX_REPOSITORIES: 'foo/bar',
                DEPENDFIX_MAX_CONCURRENCY: 'abc',
            },
        })).toThrow('must be a positive integer')
    })

    it('accepts whitespace-padded and leading-zero integers', () => {
        const config = resolveRuntimeConfig({
            env: {
                GITHUB_TOKEN: 't',
                DEPENDFIX_REPOSITORIES: 'foo/bar',
                DEPENDFIX_MAX_RETRIES: ' 0 ',
            },
        })
        expect(config.maxRetries).toBe(0)
    })


    // -----------------------------------------------------------------------
    // AI 研判配置（--ai 系列 / DEPENDFIX_AI_*）
    // -----------------------------------------------------------------------

    it('parses AI options from env (enabled + apiKey)', () => {
        const config = resolveRuntimeConfig({
            env: {
                GITHUB_TOKEN: 't',
                DEPENDFIX_REPOSITORIES: 'foo/bar',
                DEPENDFIX_AI: 'true',
                DEPENDFIX_AI_API_KEY: 'sk-test-key-1234567890',
                DEPENDFIX_AI_MODEL: 'custom-model',
                DEPENDFIX_AI_TRIGGER: 'major',
            },
        })

        expect(config.ai).toEqual({
            enabled: true,
            provider: 'openai-compatible',
            model: 'custom-model',
            baseUrl: 'https://api.deepseek.com',
            trigger: 'major',
            apiKey: 'sk-test-key-1234567890',
        })
    })


    it('rejects AI enabled without apiKey (clear configuration error)', () => {
        expect(() => resolveRuntimeConfig({
            env: {
                GITHUB_TOKEN: 't',
                DEPENDFIX_REPOSITORIES: 'foo/bar',
                DEPENDFIX_AI: 'true',
            },
        })).toThrow('AI 研判已开启但缺少 API Key')
    })


    it('keeps AI disabled by default (opt-in, no cost)', () => {
        const config = resolveRuntimeConfig({
            env: { GITHUB_TOKEN: 't', DEPENDFIX_REPOSITORIES: 'foo/bar' },
        })
        expect(config.ai?.enabled).toBe(false)
        expect(config.ai?.apiKey).toBeUndefined()
    })
})

// ===========================================================================
// GitHub remote URL regex (used by inferRepoFromGitRemote)
// ===========================================================================

const GITHUB_REMOTE_RE = /github\.com[/:]([^/]+)\/([^/\s.]+?)(?:\.git)?\s*$/i

/** 执行正则并断言有匹配（strict 下类型收窄：返回非空 RegExpExecArray） */
function execGitHubRemote(url: string): RegExpExecArray {
    const m = GITHUB_REMOTE_RE.exec(url)
    expect(m).not.toBeNull()
    return m!
}

describe('GITHUB_REMOTE_RE', () => {
    it('matches HTTPS GitHub URL with .git suffix', () => {
        const m = execGitHubRemote('https://github.com/dependfix/dependfix.git')
        expect(m[1]).toBe('dependfix')
        expect(m[2]).toBe('dependfix')
    })

    it('matches HTTPS GitHub URL without .git suffix', () => {
        const m = execGitHubRemote('https://github.com/dependfix/dependfix')
        expect(m[2]).toBe('dependfix')
    })

    it('matches SSH git@ format', () => {
        const m = execGitHubRemote('git@github.com:dependfix/dependfix.git')
        expect(m[1]).toBe('dependfix')
        expect(m[2]).toBe('dependfix')
    })

    it('matches SSH ssh:// format', () => {
        const m = execGitHubRemote('ssh://git@github.com/dependfix/dependfix.git')
        expect(m[1]).toBe('dependfix')
        expect(m[2]).toBe('dependfix')
    })

    it('does not match GitLab URLs', () => {
        expect(GITHUB_REMOTE_RE.exec('https://gitlab.com/foo/bar.git')).toBeNull()
    })

    it('does not match non-GitHub URLs', () => {
        expect(GITHUB_REMOTE_RE.exec('https://example.com/foo/bar.git')).toBeNull()
    })

    it('matches with trailing whitespace/newline', () => {
        const m = execGitHubRemote('https://github.com/owner/repo.git\n')
        expect(m[1]).toBe('owner')
        expect(m[2]).toBe('repo')
    })

    it('matches with leading whitespace', () => {
        const m = execGitHubRemote(' https://github.com/owner/repo.git')
        expect(m[1]).toBe('owner')
    })
})

// ---------------------------------------------------------------------------
// DEPENDFIX_OVERRIDE_PROTECT（overrides 保护名单）
// ---------------------------------------------------------------------------

describe('readEnvConfig: overrideProtect', () => {
    it('解析 repo-glob:pkg,...;... 形态', () => {
        const config = readEnvConfig({
            DEPENDFIX_OVERRIDE_PROTECT: 'foo/bar:decode-uri-component;owner/*:left-pad,foo',
        } as NodeJS.ProcessEnv)
        expect(config.overrideProtect).toEqual({
            'foo/bar': ['decode-uri-component'],
            'owner/*': ['left-pad', 'foo'],
        })
    })

    it('未设置 → undefined（默认行为不变）', () => {
        expect(readEnvConfig({} as NodeJS.ProcessEnv).overrideProtect).toBeUndefined()
    })

    it('非法条目 → CONFIG_VALIDATION_ERROR（fail-fast，与 UPGRADE_GROUPS 同口径）', () => {
        expect(() => readEnvConfig({ DEPENDFIX_OVERRIDE_PROTECT: 'foo/bar' } as NodeJS.ProcessEnv))
            .toThrow(/OVERRIDE_PROTECT/)
    })
})

describe('platformPrDelivery 内部字段', () => {
    it('无 env 通道：DEPENDFIX_PLATFORM_PR_DELIVERY 不进入解析结果', () => {
        const config = resolveRuntimeConfig({
            env: {
                GITHUB_TOKEN: 't',
                DEPENDFIX_REPOSITORIES: 'owner/repo',
                DEPENDFIX_PLATFORM_PR_DELIVERY: 'true',
            },
        })
        expect(config).not.toHaveProperty('platformPrDelivery')
    })
})
