import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { applyOverrideLifecycleRemovals } from './override-lifecycle-io'

const workspace = [
    'packages:',
    '  - packages/*',
    'overrides:',
    '  # 安全补丁：保留注释',
    '  left-pad: ^1.1.0',
    '  gone: ^2.0.0',
    '',
].join('\n')

const lockfile = 'lockfileVersion: \'9.0\'\n'

const dirs: string[] = []

const makeWorkspace = (): string => {
    const dir = mkdtempSync(join(tmpdir(), 'dependfix-override-lifecycle-'))
    dirs.push(dir)
    writeFileSync(join(dir, 'pnpm-workspace.yaml'), workspace, 'utf-8')
    writeFileSync(join(dir, 'pnpm-lock.yaml'), lockfile, 'utf-8')
    return dir
}

afterEach(() => {
    for (const dir of dirs) {
        rmSync(dir, { recursive: true, force: true })
    }
    dirs.length = 0
})

describe('applyOverrideLifecycleRemovals', () => {
    it('removes candidates when dependency resolution stays identical', async () => {
        const dir = makeWorkspace()
        const install = vi.fn(() => Promise.resolve())
        const result = await applyOverrideLifecycleRemovals({ workDir: dir, keys: ['gone'], install })

        expect(result.outcome).toBe('removed')
        expect(result.removedKeys).toEqual(['gone'])
        expect(install).toHaveBeenCalledWith(dir)

        const after = readFileSync(join(dir, 'pnpm-workspace.yaml'), 'utf-8')
        expect(after).not.toContain('gone')
        expect(after).toContain('left-pad: ^1.1.0')
        expect(after).toContain('# 安全补丁：保留注释')
        expect(readFileSync(join(dir, 'pnpm-lock.yaml'), 'utf-8')).toBe(lockfile)
    })

    it('captures the YAML comment block of removed entries as provenance', async () => {
        const dir = makeWorkspace()
        const withComment = [
            'overrides:',
            '  left-pad: ^1.1.0',
            '  # GHSA-test provenance comment',
            '  gone: ^2.0.0',
            '',
        ].join('\n')
        writeFileSync(join(dir, 'pnpm-workspace.yaml'), withComment, 'utf-8')
        const result = await applyOverrideLifecycleRemovals({ workDir: dir, keys: ['gone'], install: () => Promise.resolve() })

        expect(result.outcome).toBe('removed')
        expect(result.removedComments?.gone).toContain('GHSA-test provenance comment')
    })

    it('rolls back byte-for-byte when the lockfile changes', async () => {
        const dir = makeWorkspace()
        const install = async (workDir: string): Promise<void> => {
            writeFileSync(join(workDir, 'pnpm-lock.yaml'), `${lockfile}changed: true\n`, 'utf-8')
        }
        const result = await applyOverrideLifecycleRemovals({ workDir: dir, keys: ['gone'], install })

        expect(result.outcome).toBe('rolled-back')
        expect(result.removedKeys).toEqual([])
        expect(result.reason).toContain('依赖解析结果发生变化')
        expect(readFileSync(join(dir, 'pnpm-workspace.yaml'), 'utf-8')).toBe(workspace)
        expect(readFileSync(join(dir, 'pnpm-lock.yaml'), 'utf-8')).toBe(lockfile)
    })

    it('accepts the expected overrides-section change in the lockfile', async () => {
        const dir = makeWorkspace()
        const withOverrides = 'lockfileVersion: \'9.0\'\noverrides:\n  gone: ^2.0.0\n  left-pad: ^1.1.0\n'
        writeFileSync(join(dir, 'pnpm-lock.yaml'), withOverrides, 'utf-8')
        const install = async (workDir: string): Promise<void> => {
            writeFileSync(join(workDir, 'pnpm-lock.yaml'), 'lockfileVersion: \'9.0\'\noverrides:\n  left-pad: ^1.1.0\n', 'utf-8')
        }
        const result = await applyOverrideLifecycleRemovals({ workDir: dir, keys: ['gone'], install })

        expect(result.outcome).toBe('removed')
        expect(result.removedKeys).toEqual(['gone'])
        expect(readFileSync(join(dir, 'pnpm-lock.yaml'), 'utf-8')).toContain('left-pad')
    })

    it('rolls back when a different override disappears from the lockfile', async () => {
        const dir = makeWorkspace()
        const withOverrides = 'lockfileVersion: \'9.0\'\noverrides:\n  gone: ^2.0.0\n  left-pad: ^1.1.0\n'
        writeFileSync(join(dir, 'pnpm-lock.yaml'), withOverrides, 'utf-8')
        const install = async (workDir: string): Promise<void> => {
            writeFileSync(join(workDir, 'pnpm-lock.yaml'), 'lockfileVersion: \'9.0\'\noverrides: {}\n', 'utf-8')
        }
        const result = await applyOverrideLifecycleRemovals({ workDir: dir, keys: ['gone'], install })

        expect(result.outcome).toBe('rolled-back')
        expect(result.removedKeys).toEqual([])
        expect(readFileSync(join(dir, 'pnpm-lock.yaml'), 'utf-8')).toBe(withOverrides)
    })

    it('rolls back when the reinstall fails', async () => {
        const dir = makeWorkspace()
        const install = async (): Promise<void> => {
            throw new Error('network down')
        }
        const result = await applyOverrideLifecycleRemovals({ workDir: dir, keys: ['gone'], install })

        expect(result.outcome).toBe('rolled-back')
        expect(result.reason).toContain('network down')
        expect(readFileSync(join(dir, 'pnpm-workspace.yaml'), 'utf-8')).toBe(workspace)
    })

    it('drops the overrides section when the last entry is removed', async () => {
        const dir = makeWorkspace()
        writeFileSync(join(dir, 'pnpm-workspace.yaml'), 'overrides:\n  gone: ^2.0.0\n', 'utf-8')
        const result = await applyOverrideLifecycleRemovals({ workDir: dir, keys: ['gone'], install: () => Promise.resolve() })

        expect(result.outcome).toBe('removed')
        expect(readFileSync(join(dir, 'pnpm-workspace.yaml'), 'utf-8')).not.toContain('overrides')
    })

    it('ignores keys that are no longer present', async () => {
        const dir = makeWorkspace()
        const install = vi.fn(() => Promise.resolve())
        const result = await applyOverrideLifecycleRemovals({ workDir: dir, keys: ['missing'], install })

        expect(result.outcome).toBe('removed')
        expect(result.removedKeys).toEqual([])
        expect(install).not.toHaveBeenCalled()
        expect(readFileSync(join(dir, 'pnpm-workspace.yaml'), 'utf-8')).toBe(workspace)
    })

    it('reports an error when the workspace files are missing', async () => {
        const dir = mkdtempSync(join(tmpdir(), 'dependfix-override-lifecycle-empty-'))
        dirs.push(dir)
        const result = await applyOverrideLifecycleRemovals({ workDir: dir, keys: ['gone'] })

        expect(result.outcome).toBe('error')
        expect(result.reason).toContain('无法读取')
    })
})
