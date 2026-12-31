import type { Octokit } from '@octokit/rest'
import { mapGitHubError } from '../github/errors'
import type {
    PatrolExcludedCounts,
    PatrolOwnerConfig,
    PatrolRepoDescriptor,
    PatrolSelectedRepo,
} from './types'

const DAY_MS = 24 * 60 * 60 * 1000

export interface SelectCandidateOptions {
    now: Date
    maxAgeDays: number
    includeForks: boolean
    includeDisabled: boolean
    repos?: string[]
}

export interface SelectCandidateResult {
    selected: PatrolSelectedRepo[]
    excluded: PatrolExcludedCounts
}

interface RawRepoLike {
    full_name?: string | null
    private?: boolean | null
    owner?: { type?: string | null } | null
    archived?: boolean | null
    disabled?: boolean | null
    fork?: boolean | null
    updated_at?: string | null
    pushed_at?: string | null
    default_branch?: string | null
}

/**
 * 候选仓库筛选（与规划草案口径一致）：
 * archived → old（> maxAgeDays 无更新/push）→ fork → disabled → candidate。
 * public 仓采集 Dependabot + Code Scanning；private 仓仅采集 Dependabot alerts。
 */
export function selectCandidateRepositories(
    repos: PatrolRepoDescriptor[],
    options: SelectCandidateOptions,
): SelectCandidateResult {
    const cutoff = options.now.getTime() - options.maxAgeDays * DAY_MS
    const excluded: PatrolExcludedCounts = { archived: 0, old: 0, fork: 0, disabled: 0, notAllowed: 0 }
    const selected: PatrolSelectedRepo[] = []
    const allowed = options.repos !== undefined
        ? new Set(options.repos.map((repo) => repo.toLowerCase()))
        : null

    for (const repo of repos) {
        if (repo.archived) {
            excluded.archived += 1
            continue
        }
        const newest = newestTimestamp(repo.updatedAt, repo.pushedAt)
        if (newest === null || newest < cutoff) {
            excluded.old += 1
            continue
        }
        if (!options.includeForks && repo.fork) {
            excluded.fork += 1
            continue
        }
        if (!options.includeDisabled && repo.disabled) {
            excluded.disabled += 1
            continue
        }
        if (allowed && !allowed.has(repo.fullName.toLowerCase())) {
            excluded.notAllowed += 1
            continue
        }
        selected.push({
            ...repo,
            scope: repo.visibility === 'public' ? 'alerts' : 'dependabot-only',
        })
    }

    selected.sort((a, b) => a.fullName.localeCompare(b.fullName))
    return { selected, excluded }
}

export function newestTimestamp(updatedAt: string, pushedAt: string | null): number | null {
    const updated = parseTimestamp(updatedAt)
    const pushed = pushedAt ? parseTimestamp(pushedAt) : null
    if (updated === null && pushed === null) {
        return null
    }
    return Math.max(updated ?? Number.NEGATIVE_INFINITY, pushed ?? Number.NEGATIVE_INFINITY)
}

function parseTimestamp(value: string): number | null {
    if (!value) {
        return null
    }
    const parsed = Date.parse(value)
    return Number.isFinite(parsed) ? parsed : null
}

export async function listPatrolRepositories(
    client: Octokit,
    owners: PatrolOwnerConfig[],
): Promise<PatrolRepoDescriptor[]> {
    const seen = new Set<string>()
    const result: PatrolRepoDescriptor[] = []
    for (const owner of owners) {
        const descriptors = await listOwnerRepositories(client, owner.login)
        for (const descriptor of descriptors) {
            const key = descriptor.fullName.toLowerCase()
            if (seen.has(key)) {
                continue
            }
            seen.add(key)
            result.push(descriptor)
        }
    }
    result.sort((a, b) => a.fullName.localeCompare(b.fullName))
    return result
}

export async function listOwnerRepositories(client: Octokit, owner: string): Promise<PatrolRepoDescriptor[]> {
    const ownerInfo = await resolveOwnerInfo(client, owner)
    let raw: RawRepoLike[]
    try {
        if (ownerInfo.kind === 'org') {
            raw = await client.paginate(client.rest.repos.listForOrg, {
                org: owner,
                type: 'all',
                per_page: 100,
            })
        } else if (ownerInfo.authenticatedLogin?.toLowerCase() === owner.toLowerCase()) {
            raw = await client.paginate(client.rest.repos.listForAuthenticatedUser, {
                affiliation: 'owner',
                visibility: 'all',
                per_page: 100,
            })
        } else {
            raw = await client.paginate(client.rest.repos.listForUser, {
                username: owner,
                type: 'all',
                per_page: 100,
            })
        }
    } catch (error: unknown) {
        throw mapGitHubError(error, `fetch repositories for ${owner}`)
    }
    const result: PatrolRepoDescriptor[] = []
    for (const item of raw) {
        const descriptor = toDescriptor(item)
        if (descriptor) {
            result.push(descriptor)
        }
    }
    return result
}

async function resolveOwnerInfo(
    client: Octokit,
    owner: string,
): Promise<{ kind: 'user' | 'org', authenticatedLogin: string | null }> {
    try {
        const { data } = await client.rest.users.getByUsername({ username: owner })
        const kind = data.type === 'Organization' ? 'org' : 'user'
        if (kind === 'org') {
            return { kind, authenticatedLogin: null }
        }
        const authenticated = await client.rest.users.getAuthenticated()
        return { kind, authenticatedLogin: authenticated.data.login }
    } catch (error: unknown) {
        throw mapGitHubError(error, `fetch owner info for ${owner}`)
    }
}

function toDescriptor(item: RawRepoLike): PatrolRepoDescriptor | null {
    if (!item.full_name) {
        return null
    }
    return {
        fullName: item.full_name,
        ownerType: item.owner?.type === 'Organization' ? 'org' : 'user',
        visibility: item.private ? 'private' : 'public',
        archived: item.archived ?? false,
        disabled: item.disabled ?? false,
        fork: item.fork ?? false,
        updatedAt: typeof item.updated_at === 'string' ? item.updated_at : '',
        pushedAt: typeof item.pushed_at === 'string' ? item.pushed_at : null,
        ...(item.default_branch ? { defaultBranch: item.default_branch } : {}),
    }
}
