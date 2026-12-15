import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
    runGit: vi.fn(),
    runGitOrThrow: vi.fn(),
}))

vi.mock('./git-run', async (importOriginal) => {
    const actual = await importOriginal<typeof import('./git-run')>()
    return {
        ...actual,
        runGit: mocks.runGit,
        runGitOrThrow: mocks.runGitOrThrow,
    }
})

import { pushBranch } from './pr-creator'

const credential = { username: 'x-access-token', token: 'ghp_secret_token' }
const expectedHeader = `Authorization: basic ${Buffer.from('x-access-token:ghp_secret_token').toString('base64')}`
const expectedKey = 'http.https://github.com/.extraheader'

beforeEach(() => {
    mocks.runGit.mockReset()
    mocks.runGitOrThrow.mockReset()
    mocks.runGit.mockResolvedValue({
        stdout: 'abc123\trefs/heads/dependfix/auto-fix-abc12345\n',
        stderr: '',
        code: 0,
        timedOut: false,
        aborted: false,
        started: true,
        truncated: false,
    })
    mocks.runGitOrThrow.mockResolvedValue('')
})

describe('交付 push 凭据注入', () => {
    it('push 与 ls-remote 仅通过环境配置注入凭据，不进入 argv', async () => {
        await pushBranch('dependfix/auto-fix-abc12345', '/tmp/repo', undefined, credential)

        const lsRemoteArgs = mocks.runGit.mock.calls[0][0] as string[]
        const lsRemoteOptions = mocks.runGit.mock.calls[0][1] as { env: Record<string, string> }
        expect(lsRemoteArgs).toEqual(['ls-remote', 'origin', 'refs/heads/dependfix/auto-fix-abc12345'])
        expect(lsRemoteArgs.join(' ')).not.toContain('ghp_secret_token')
        expect(lsRemoteOptions.env.GIT_CONFIG_KEY_0).toBe(expectedKey)
        expect(lsRemoteOptions.env.GIT_CONFIG_VALUE_0).toBe(expectedHeader)

        const pushArgs = mocks.runGitOrThrow.mock.calls[0][0] as string[]
        const pushOptions = mocks.runGitOrThrow.mock.calls[0][1] as { env: Record<string, string> }
        expect(pushArgs).toContain('push')
        expect(pushArgs.join(' ')).not.toContain('ghp_secret_token')
        expect(pushOptions.env.GIT_CONFIG_KEY_0).toBe(expectedKey)
        expect(pushOptions.env.GIT_CONFIG_VALUE_0).toBe(expectedHeader)
    })

    it('无凭据时不注入环境覆盖（依赖 workDir 既有 origin 凭据）', async () => {
        await pushBranch('main', '/tmp/repo')

        const pushOptions = mocks.runGitOrThrow.mock.calls[0][1] as { env?: unknown }
        expect(pushOptions.env).toBeUndefined()
    })
})
