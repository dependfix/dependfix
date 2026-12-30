import type { Octokit } from '@octokit/rest'
import { describe, expect, it } from 'vitest'
import { listOwnerRepositories } from './repos'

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
})
