// run-start.test.ts — 运行前改动快照与「是否脏」判定（提交面归属 + 回滚保护共用）。
import { execSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { snapshotRunStartChanges } from './run-start'

const tempDirs: string[] = []

function gitRepo(): string {
    const dir = mkdtempSync(join(tmpdir(), 'dependfix-run-start-'))
    tempDirs.push(dir)
    execSync('git init -q', { cwd: dir })
    execSync('git config user.name test', { cwd: dir })
    execSync('git config user.email test@test', { cwd: dir })
    writeFileSync(join(dir, 'package.json'), '{ "name": "v1" }\n', 'utf-8')
    execSync('git add . && git commit -qm init', { cwd: dir })
    return dir
}

function logger(): { info: () => void, warn: () => void, error: () => void } {
    return { info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}

afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
        rmSync(dir, { recursive: true, force: true })
    }
})

describe('snapshotRunStartChanges', () => {
    it('非 git 目录 → 空快照、不脏、不视为失败', async () => {
        const dir = mkdtempSync(join(tmpdir(), 'dependfix-run-start-plain-'))
        tempDirs.push(dir)
        await expect(snapshotRunStartChanges(dir, logger() as never)).resolves.toEqual({
            changes: [],
            dirty: false,
            snapshotFailed: false,
        })
    })

    it('只有未跟踪文件 → 快照包含该文件，但 preExistingDirty 保持既有已跟踪口径（false）', async () => {
        const dir = gitRepo()
        writeFileSync(join(dir, 'notes.md'), 'draft\n', 'utf-8')

        const result = await snapshotRunStartChanges(dir, logger() as never)

        expect(result.changes.map((entry) => entry.path)).toEqual(['notes.md'])
        expect(result.changes[0]?.untracked).toBe(true)
        expect(result.dirty).toBe(false)
        expect(result.snapshotFailed).toBe(false)
    })

    it('已跟踪改动 → dirty=true 且带内容哈希', async () => {
        const dir = gitRepo()
        writeFileSync(join(dir, 'package.json'), '{ "name": "v2" }\n', 'utf-8')

        const result = await snapshotRunStartChanges(dir, logger() as never)

        expect(result.dirty).toBe(true)
        expect(result.changes[0]?.hash).toMatch(/^[0-9a-f]{40}$/)
    })

    it('快照读取失败 → snapshotFailed=true（未知态不当作无预存改动）', async () => {
        const dir = gitRepo()
        const warn = vi.fn()
        const result = await snapshotRunStartChanges(
            dir,
            { info: vi.fn(), warn, error: vi.fn() } as never,
            async () => {
                throw new Error('git unavailable')
            },
        )

        expect(result.snapshotFailed).toBe(true)
        expect(result.changes).toEqual([])
        expect(warn).toHaveBeenCalledWith(expect.stringContaining('fail-closed'))
    })
})
