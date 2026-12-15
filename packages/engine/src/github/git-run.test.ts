// git-run.test.ts — 交付类 git 命令的受管异步执行契约。
//
// 关注三件事：
// 1. 非 0 退出不抛错（`runGit`）/ 抛 `GitCommandError`（`runGitOrThrow`，含子命令与 stderr 尾部）
// 2. 取消前置守卫：已请求 abort 时不启动新子进程
// 3. 超时映射：超时被终止时 `timedOut=true`，并要求成功时抛错
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { requestAbort, resetProcessControlState, trackedChildProcessCount } from '../runners/process-control'
import { buildGitCredentialEnv, GITHUB_HTTP_EXTRAHEADER_KEY, GitCommandError, runGit, runGitOrThrow } from './git-run'

describe('buildGitCredentialEnv', () => {
    it('注入 GitHub 主机作用域 extraheader 并清理 git 调试变量，无凭据时只清理调试变量', () => {
        const env = buildGitCredentialEnv(
            { username: 'x-access-token', token: 'ghp_secret_token' },
            { PATH: '/usr/bin', GIT_CURL_VERBOSE: '1', GIT_TRACE: '1', GIT_TRACE_CURL: '1' },
        )
        const basic = Buffer.from('x-access-token:ghp_secret_token').toString('base64')
        expect(env).toEqual({
            PATH: '/usr/bin',
            GIT_TERMINAL_PROMPT: '0',
            GIT_CONFIG_COUNT: '1',
            GIT_CONFIG_KEY_0: GITHUB_HTTP_EXTRAHEADER_KEY,
            GIT_CONFIG_VALUE_0: `Authorization: basic ${basic}`,
        })
        expect(GITHUB_HTTP_EXTRAHEADER_KEY).toBe('http.https://github.com/.extraheader')
        expect(Object.keys(env).join(' ')).not.toContain('ghp_secret_token')

        const plain = buildGitCredentialEnv(undefined, { PATH: '/usr/bin', GIT_TRACE: '1' })
        expect(plain).toEqual({ PATH: '/usr/bin' })
    })

    it('凭据仅对 GitHub 主机生效，非 GitHub remote 不获得 Authorization（真实 git urlmatch）', async () => {
        const dir = mkdtempSync(join(tmpdir(), 'dependfix-git-credential-scope-'))
        try {
            const env = buildGitCredentialEnv({ username: 'x-access-token', token: 'ghp_secret_token' })
            const github = await runGit(
                ['config', '--get-urlmatch', 'http.extraheader', 'https://github.com/owner/repo.git'],
                { cwd: dir, env },
            )
            expect(github.code).toBe(0)
            expect(github.stdout.trim()).toBe(
                `Authorization: basic ${Buffer.from('x-access-token:ghp_secret_token').toString('base64')}`,
            )

            const other = await runGit(
                ['config', '--get-urlmatch', 'http.extraheader', 'https://gitlab.example/owner/repo.git'],
                { cwd: dir, env },
            )
            expect(other.code).not.toBe(0)
            expect(other.stdout.trim()).toBe('')
        } finally {
            rmSync(dir, { recursive: true, force: true })
        }
    })
})

describe('runGit', () => {
    let dir: string

    beforeEach(() => {
        dir = mkdtempSync(join(tmpdir(), 'dependfix-git-run-'))
    })

    afterEach(() => {
        resetProcessControlState()
        rmSync(dir, { recursive: true, force: true })
    })

    it('成功时返回 stdout 与退出码 0（不抛错）', async () => {
        const result = await runGit(['--version'], { cwd: dir })
        expect(result.started).toBe(true)
        expect(result.code).toBe(0)
        expect(result.stdout).toContain('git version')
        expect(result.aborted).toBe(false)
    })

    it('参数按 argv 传递（不经 shell 拼接）：含空格 / 括号的值原样写入', async () => {
        await runGitOrThrow(['init', '-q'], { cwd: dir, what: 'init repo' })
        // shell:true 时 `(c)` 会被 shell 解释为子 shell（POSIX）或被 cmd 拆词（Windows）
        await runGitOrThrow(['config', '--local', 'dependfix.probe', 'a b (c)'], { cwd: dir, what: 'write config' })
        const value = await runGitOrThrow(['config', '--local', '--get', 'dependfix.probe'], {
            cwd: dir,
            what: 'read config',
        })
        expect(value.trim()).toBe('a b (c)')
    })

    it('非 0 退出只经返回值暴露（runGit 不抛错）', async () => {
        const result = await runGit(['rev-parse', '--verify', 'no-such-ref'], { cwd: dir })
        expect(result.code).not.toBe(0)
        expect(result.stderr.length).toBeGreaterThan(0)
    })

    it('已请求取消 → 不启动子进程（started=false / aborted=true）', async () => {
        requestAbort('unit test abort')
        const result = await runGit(['--version'], { cwd: dir })
        expect(result.started).toBe(false)
        expect(result.aborted).toBe(true)
        expect(result.code).toBeNull()
    })

    it('执行中被取消 → 在宽限内落定且无残留子进程（事件循环不被阻塞）', async () => {
        // 模拟「人为阻塞的交付命令」：异步 spawn 的 node 进程空转 60s；
        // 旧实现（同步 exec）会让定时器完全无法触发，这里断言取消能在宽限内生效。
        const startedAt = Date.now()
        const promise = runGit(['-e', 'setTimeout(() => {}, 60_000)'], {
            cwd: dir,
            binary: process.execPath,
            timeoutMs: 120_000,
        })
        setTimeout(() => requestAbort('unit test abort'), 60)
        const result = await promise
        const elapsed = Date.now() - startedAt

        expect(result.started).toBe(true)
        expect(result.aborted).toBe(true)
        expect(elapsed).toBeLessThan(10_000)
        expect(trackedChildProcessCount()).toBe(0)
    }, 20_000)

    it('超时被终止 → timedOut=true', async () => {
        // 用 node 替身模拟「永不结束的交付命令」：git-run 只负责映射受管执行结果
        const result = await runGit(['-e', 'setTimeout(() => {}, 10_000)'], {
            cwd: dir,
            binary: process.execPath,
            timeoutMs: 60,
        })
        expect(result.started).toBe(true)
        expect(result.timedOut).toBe(true)
        expect(result.code).toBeNull()
    }, 10_000)
})

describe('runGitOrThrow', () => {
    let dir: string

    beforeEach(() => {
        dir = mkdtempSync(join(tmpdir(), 'dependfix-git-run-throw-'))
    })

    afterEach(() => {
        resetProcessControlState()
        rmSync(dir, { recursive: true, force: true })
    })

    it('成功时返回 stdout', async () => {
        await expect(runGitOrThrow(['--version'], { cwd: dir, what: 'probe git' })).resolves.toContain('git version')
    })

    it('失败时抛 GitCommandError（含动作名 / 子命令 / 退出码 / stderr 尾部）', async () => {
        const error = await runGitOrThrow(['rev-parse', '--verify', 'no-such-ref'], {
            cwd: dir,
            what: 'verify ref',
        }).catch((err: unknown) => err)
        expect(error).toBeInstanceOf(GitCommandError)
        const gitError = error as GitCommandError
        expect(gitError.message).toContain('verify ref failed')
        expect(gitError.message).toContain('git rev-parse')
        expect(gitError.message).toContain('exit code 128')
        expect(gitError.args[0]).toBe('rev-parse')
        expect(gitError.code).toBe(128)
        expect(gitError.started).toBe(true)
        expect(gitError.timedOut).toBe(false)
    })

    it('执行中被取消 → 错误文案区分「已启动后被终止」', async () => {
        const promise = runGitOrThrow(['-e', 'setTimeout(() => {}, 60_000)'], {
            cwd: dir,
            binary: process.execPath,
            timeoutMs: 120_000,
            what: 'long delivery command',
        })
        setTimeout(() => requestAbort('unit test abort'), 60)
        const error = await promise.catch((err: unknown) => err) as GitCommandError

        expect(error).toBeInstanceOf(GitCommandError)
        expect(error.started).toBe(true)
        expect(error.aborted).toBe(true)
        expect(error.message).toContain('terminated by abort')
        expect(error.message).not.toContain('aborted before start')
    }, 20_000)

    it('取消前置守卫拦下时按 aborted 抛错', async () => {
        requestAbort('unit test abort')
        const error = await runGitOrThrow(['--version'], { cwd: dir, what: 'probe git' })
            .catch((err: unknown) => err) as GitCommandError
        expect(error).toBeInstanceOf(GitCommandError)
        expect(error.message).toContain('aborted before start')
        expect(error.aborted).toBe(true)
    })
})
