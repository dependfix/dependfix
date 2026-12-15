import { execFile } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
    buildCloneEnv,
    CLONE_TIMEOUT_MS,
    createIsolatedWorkspace,
    ISOLATED_WORKDIR_PREFIX,
} from './workdir'

const execFileAsync = promisify(execFile) as (
    file: string,
    args: string[],
    options?: { cwd?: string },
) => Promise<{ stdout: string, stderr: string }>

const tempDirs: string[] = []

const makeTempDir = (prefix: string): string => {
    const dir = mkdtempSync(join(tmpdir(), prefix))
    tempDirs.push(dir)
    return dir
}

afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
        rmSync(dir, { recursive: true, force: true })
    }
})

describe('MCP 隔离工作目录', () => {
    it('buildCloneEnv 经环境配置注入 extraheader，不把 token 放进 argv', () => {
        const env = buildCloneEnv('ghp_secret_token', { PATH: '/usr/bin', GIT_CURL_VERBOSE: '1' })
        const basic = Buffer.from('x-access-token:ghp_secret_token').toString('base64')
        expect(env).toMatchObject({
            PATH: '/usr/bin',
            GIT_TERMINAL_PROMPT: '0',
            GIT_CONFIG_COUNT: '1',
            GIT_CONFIG_KEY_0: 'http.https://github.com/.extraheader',
            GIT_CONFIG_VALUE_0: `Authorization: basic ${basic}`,
        })
        expect(env.GIT_CURL_VERBOSE).toBeUndefined()
    })

    it('creates a mkdtemp workspace and clones the target repo into it', async () => {
        const root = makeTempDir('dependfix-mcp-workdir-test-')
        const execImpl = vi.fn(async () => ({ stdout: '', stderr: '' }))
        const workspace = await createIsolatedWorkspace('owner/repo', 'ghp_secret_token', {
            tempRoot: root,
            execFileImpl: execImpl,
            baseEnv: { PATH: '/usr/bin' },
        })

        expect(workspace.workDir.startsWith(root)).toBe(true)
        expect(basename(workspace.workDir).startsWith(ISOLATED_WORKDIR_PREFIX)).toBe(true)

        const [file, args, options] = execImpl.mock.calls[0]
        expect(file).toBe('git')
        expect(args).toEqual([
            'clone',
            '--depth',
            '1',
            'https://github.com/owner/repo.git',
            workspace.workDir,
        ])
        expect(args.join(' ')).not.toContain('ghp_secret_token')
        expect(options.timeout).toBe(CLONE_TIMEOUT_MS)
        expect(options.env.GIT_CONFIG_KEY_0).toBe('http.https://github.com/.extraheader')

        await workspace.cleanup()
        expect(existsSync(workspace.workDir)).toBe(false)
    })

    it('sanitizes clone errors and removes the temporary directory on failure', async () => {
        const root = makeTempDir('dependfix-mcp-workdir-fail-')
        const execImpl = vi.fn(async () => {
            const error = new Error('git failed') as Error & { stderr?: string }
            error.stderr = 'fatal: Authentication failed with Authorization: basic dXNlcjpwYXNz for ghp_secret_token\nwarning: noise'
            throw error
        })

        const error = await createIsolatedWorkspace('owner/repo', 'ghp_secret_token', {
            tempRoot: root,
            execFileImpl: execImpl,
            baseEnv: { PATH: '/usr/bin' },
        }).catch((err: unknown) => err as Error)

        expect(error.message).toContain('克隆目标仓库失败（owner/repo）')
        expect(error.message).toContain('fatal: Authentication failed')
        expect(error.message).toContain('Authorization: basic ***')
        expect(error.message).not.toContain('dXNlcjpwYXNz')
        expect(error.message).not.toContain('ghp_secret_token')
        expect(readdirSync(root)).toEqual([])
    })

    it('really clones a local repository into the isolated directory and cleans it up', async () => {
        const source = makeTempDir('dependfix-mcp-src-')
        writeFileSync(join(source, 'package.json'), '{"name":"fixture"}')
        await execFileAsync('git', ['init', '-q', source])
        await execFileAsync('git', ['-C', source, 'add', 'package.json'])
        await execFileAsync('git', [
            '-C', source,
            '-c', 'user.email=test@example.com',
            '-c', 'user.name=tester',
            'commit', '-qm', 'init',
        ])

        const root = makeTempDir('dependfix-mcp-real-')
        const workspace = await createIsolatedWorkspace('owner/repo', 'ghp_test', {
            tempRoot: root,
            cloneUrl: pathToFileURL(source).href,
        })

        expect(existsSync(join(workspace.workDir, 'package.json'))).toBe(true)
        await workspace.cleanup()
        expect(existsSync(workspace.workDir)).toBe(false)
    })
})
