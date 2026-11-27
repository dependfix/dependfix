import { EventEmitter } from 'node:events'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

/**
 * 默认链接线（`runVerification` 未显式传 `commands`）：nuxt 仓库自动插入 `nuxt prepare`。
 *
 * 与 `verification-runner.test.ts` 分开的原因：主测试文件已接近 `max-lines` 上限
 * （1000 行），接线用例独立成文件（同 `verification-runner.oom-wiring.test.ts` 惯例）。
 *
 * spawn 被 mock：用例只验证「默认路径构造了哪 1 条链、失败如何归因」，不启动真实子进程。
 */
interface MockChildProcess extends EventEmitter {
    stdout: EventEmitter
    stderr: EventEmitter
    kill: ReturnType<typeof vi.fn>
}

const { mockSpawn } = vi.hoisted(() => ({ mockSpawn: vi.fn() }))

vi.mock('node:child_process', () => ({
    spawn: mockSpawn,
    spawnSync: vi.fn(),
}))

// registry 动态发现会执行 `pnpm config list`（依赖宿主机环境）；本文件用例禁用网络审计，不影响断言
vi.mock('./registry-discovery', () => ({
    discoverRegistryHosts: vi.fn(() => ({ hosts: [] })),
}))

import { DEFAULT_VERIFY_COMMANDS, runVerification } from './verification-runner'

function createMockCp(exitCode = 0, stderr?: string): MockChildProcess {
    const cp = new EventEmitter() as MockChildProcess
    cp.stdout = new EventEmitter()
    cp.stderr = new EventEmitter()
    cp.kill = vi.fn(() => cp.emit('close', null))
    setImmediate(() => {
        if (stderr) {
            cp.stderr.emit('data', Buffer.from(stderr, 'utf-8'))
        }
        cp.emit('close', exitCode)
    })
    return cp
}

describe('默认链框架前置接线（runVerification 未传 commands）', () => {
    const tempDirs: string[] = []

    const makeRepo = (files: Record<string, string>): string => {
        const dir = mkdtempSync(join(tmpdir(), 'dependfix-prepare-wiring-'))
        tempDirs.push(dir)
        for (const [name, content] of Object.entries(files)) {
            writeFileSync(join(dir, name), content)
        }
        return dir
    }

    afterEach(() => {
        for (const dir of tempDirs.splice(0)) {
            rmSync(dir, { recursive: true, force: true })
        }
        mockSpawn.mockReset()
    })

    it('nuxt 仓库默认链执行 install → nuxt prepare；prepare 失败按该步归因并短路', async () => {
        const dir = makeRepo({
            'nuxt.config.ts': 'export default defineNuxtConfig({})',
            'package.json': JSON.stringify({ dependencies: { nuxt: '^3.12.0' } }),
        })
        mockSpawn
            .mockImplementationOnce(() => createMockCp(0, 'install ok'))
            .mockImplementationOnce(() => createMockCp(1, 'nuxt: not found'))

        const result = await runVerification({ workDir: dir, networkAuditDisabled: true })

        expect(result.success).toBe(false)
        expect(result.failedCommand).toBe('pnpm exec nuxt prepare')
        // 失败即短路：prepare 之后的 lint / build / typecheck / test 不再 spawn
        expect(result.commandResults).toHaveLength(2)
        expect(result.commandResults[1].command).toBe('pnpm exec nuxt prepare')
        expect(mockSpawn).toHaveBeenCalledTimes(2)
    })

    it('非 nuxt 仓库仍按基线五步执行', async () => {
        const dir = makeRepo({ 'package.json': JSON.stringify({ scripts: { lint: 'eslint .' } }) })
        mockSpawn.mockImplementation(() => createMockCp(0, 'ok'))

        const result = await runVerification({ workDir: dir, networkAuditDisabled: true })

        expect(result.success).toBe(true)
        expect(mockSpawn).toHaveBeenCalledTimes(DEFAULT_VERIFY_COMMANDS.length)
        expect(result.commandResults.map((entry) => entry.command)).toEqual(DEFAULT_VERIFY_COMMANDS)
    })
})
