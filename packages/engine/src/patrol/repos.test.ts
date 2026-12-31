import type { Octokit } from '@octokit/rest'
import { describe, expect, it } from 'vitest'
import { listOwnerRepositories, selectCandidateRepositories } from './repos'
import type { PatrolRepoDescriptor } from './types'

function descriptor(fullName: string, overrides: Partial<PatrolRepoDescriptor> = {}): PatrolRepoDescriptor {
    return {
        fullName,
        ownerType: 'user',
        visibility: 'public',
        archived: false,
        disabled: false,
        fork: false,
        updatedAt: '2026-12-20T00:00:00Z',
        pushedAt: '2026-12-25T00:00:00Z',
        ...overrides,
    }
}

describe('patrol repository listing', () => {
    it('uses the authenticated-user endpoint for the current owner so private repositories are included', async () => {
        const calls: Array<{ fn: unknown, params: unknown }> = []
        const fake = {
            rest: {
                users: {
                    getByUsername: async () => ({ data: { type: 'User' } }),
                    getAuthenticated: async () => ({ data: { login: 'CaoMeiYouRen' } }),
                },
                repos: {
                    listForOrg: () => undefined,
                    listForUser: () => undefined,
                    listForAuthenticatedUser: () => undefined,
                },
            },
            paginate: async (fn: unknown, params: unknown) => {
                calls.push({ fn, params })
                return [{
                    full_name: 'CaoMeiYouRen/private-fixture',
                    private: true,
                    owner: { type: 'User' },
                    archived: false,
                    disabled: false,
                    fork: false,
                    updated_at: '2026-12-01T00:00:00Z',
                    pushed_at: null,
                    default_branch: 'main',
                }]
            },
        } as unknown as Octokit

        const repos = await listOwnerRepositories(fake, 'CaoMeiYouRen')
        expect(calls).toHaveLength(1)
        expect(calls[0]?.fn).toBe(fake.rest.repos.listForAuthenticatedUser)
        expect(calls[0]?.params).toMatchObject({ affiliation: 'owner', visibility: 'all', per_page: 100 })
        expect(repos).toEqual([{
            fullName: 'CaoMeiYouRen/private-fixture',
            ownerType: 'user',
            visibility: 'private',
            archived: false,
            disabled: false,
            fork: false,
            updatedAt: '2026-12-01T00:00:00Z',
            pushedAt: null,
            defaultBranch: 'main',
        }])
    })

    it('applies an explicit repo allowlist after candidate filtering and counts excluded repos', () => {
        const result = selectCandidateRepositories([
            descriptor('CaoMeiYouRen/caomei-auth'),
            descriptor('CaoMeiYouRen/momei'),
            descriptor('CaoMeiYouRen/caomei-todo'),
            descriptor('CaoMeiYouRen/archived-repo', { archived: true }),
            descriptor('CaoMeiYouRen/old-repo', { updatedAt: '2024-01-01T00:00:00Z', pushedAt: null }),
        ], {
            now: new Date('2026-12-31T00:00:00Z'),
            maxAgeDays: 365,
            includeForks: false,
            includeDisabled: false,
            repos: ['caomeiyouren/caomei-auth', 'CaoMeiYouRen/momei'],
        })

        expect(result.selected.map((repo) => repo.fullName)).toEqual([
            'CaoMeiYouRen/caomei-auth',
            'CaoMeiYouRen/momei',
        ])
        expect(result.excluded).toEqual({ archived: 1, old: 1, fork: 0, disabled: 0, notAllowed: 1 })

        const emptyAllowlist = selectCandidateRepositories([
            descriptor('CaoMeiYouRen/caomei-auth'),
        ], {
            now: new Date('2026-12-31T00:00:00Z'),
            maxAgeDays: 365,
            includeForks: false,
            includeDisabled: false,
            repos: [],
        })
        expect(emptyAllowlist.selected).toEqual([])
        expect(emptyAllowlist.excluded.notAllowed).toBe(1)
    })
})
