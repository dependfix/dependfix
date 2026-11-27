import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import {
    buildDefaultVerifyCommands,
    DEFAULT_VERIFY_COMMANDS,
    detectFrameworkPrepareCommand,
    NUXT_PREPARE_COMMAND,
} from './verification-runner'

/**
 * 默认验证链的框架前置步骤（`nuxt prepare`）。
 *
 * 覆盖：无配置文件保持基线链 / 四种 `nuxt.config.*` 形态插入 prepare 且位置正确 /
 * 其它框架配置不误插 / 探测异常 fail-safe。
 */
describe('框架前置步骤：nuxt prepare', () => {
    const tempDirs: string[] = []

    const makeRepo = (files: string[] = []): string => {
        const dir = mkdtempSync(join(tmpdir(), 'dependfix-prepare-'))
        tempDirs.push(dir)
        for (const file of files) {
            writeFileSync(join(dir, file), '')
        }
        return dir
    }

    afterAll(() => {
        for (const dir of tempDirs) {
            rmSync(dir, { recursive: true, force: true })
        }
    })

    it('无框架配置文件时返回基线链副本（语义不变、不共享引用）', () => {
        const dir = makeRepo()

        const commands = buildDefaultVerifyCommands(dir)

        expect(commands).toEqual(DEFAULT_VERIFY_COMMANDS)
        expect(commands).not.toBe(DEFAULT_VERIFY_COMMANDS)
        expect(detectFrameworkPrepareCommand(dir)).toBeUndefined()
    })

    it.each(['nuxt.config.ts', 'nuxt.config.js', 'nuxt.config.mjs', 'nuxt.config.cjs'])(
        '%s 存在时在 install 之后、lint 之前插入 nuxt prepare',
        (file) => {
            const dir = makeRepo([file])

            const commands = buildDefaultVerifyCommands(dir)

            expect(commands).toEqual([
                'pnpm install --frozen-lockfile',
                NUXT_PREPARE_COMMAND,
                'pnpm lint',
                'pnpm build',
                'pnpm typecheck',
                'pnpm test',
            ])
            expect(commands.indexOf(NUXT_PREPARE_COMMAND)).toBeGreaterThan(commands.indexOf('pnpm install --frozen-lockfile'))
            expect(commands.indexOf(NUXT_PREPARE_COMMAND)).toBeLessThan(commands.indexOf('pnpm lint'))
        },
    )

    it('其它框架配置（vite / next）不会误插 prepare', () => {
        const dir = makeRepo(['vite.config.ts', 'next.config.js', 'package.json'])

        expect(buildDefaultVerifyCommands(dir)).toEqual(DEFAULT_VERIFY_COMMANDS)
        expect(detectFrameworkPrepareCommand(dir)).toBeUndefined()
    })

    it('探测异常按「不存在」处理（fail-safe，不执行多余步骤）', () => {
        const commands = buildDefaultVerifyCommands('/nonexistent', {
            existsSync: () => {
                throw new Error('EACCES')
            },
        })

        expect(commands).toEqual(DEFAULT_VERIFY_COMMANDS)
    })

    it('Nuxt 2 仓库（nuxt 主版本 < 3）不插入 prepare（Nuxt 2 无该子命令）', () => {
        const dir = makeRepo(['nuxt.config.js'])
        writeFileSync(join(dir, 'package.json'), JSON.stringify({ devDependencies: { nuxt: '^2.17.0' } }))

        expect(detectFrameworkPrepareCommand(dir)).toBeUndefined()
        expect(buildDefaultVerifyCommands(dir)).toEqual(DEFAULT_VERIFY_COMMANDS)
    })

    it('Nuxt 3 / 4 仓库（主版本 ≥ 3）插入 prepare', () => {
        for (const range of ['^3.12.0', '~3.1.2', '4.0.0']) {
            const dir = makeRepo(['nuxt.config.ts'])
            writeFileSync(join(dir, 'package.json'), JSON.stringify({ dependencies: { nuxt: range } }))
            expect(detectFrameworkPrepareCommand(dir)).toBe(NUXT_PREPARE_COMMAND)
        }
    })

    it('根 package.json 未声明 nuxt 时不插入（layer / 示例仓形态）', () => {
        const dir = makeRepo(['nuxt.config.ts'])
        writeFileSync(join(dir, 'package.json'), JSON.stringify({ dependencies: { vue: '^3.5.0' } }))

        expect(detectFrameworkPrepareCommand(dir)).toBeUndefined()
        expect(buildDefaultVerifyCommands(dir)).toEqual(DEFAULT_VERIFY_COMMANDS)
    })

    it('版本声明无法解析时按「需要」处理（无 package.json / 非数字范围 / 非法 JSON）', () => {
        const noPkg = makeRepo(['nuxt.config.ts'])
        expect(detectFrameworkPrepareCommand(noPkg)).toBe(NUXT_PREPARE_COMMAND)

        const workspaceRange = makeRepo(['nuxt.config.ts'])
        writeFileSync(join(workspaceRange, 'package.json'), JSON.stringify({ dependencies: { nuxt: 'workspace:*' } }))
        expect(detectFrameworkPrepareCommand(workspaceRange)).toBe(NUXT_PREPARE_COMMAND)

        const malformed = makeRepo(['nuxt.config.ts'])
        writeFileSync(join(malformed, 'package.json'), '{ not json')
        expect(detectFrameworkPrepareCommand(malformed)).toBe(NUXT_PREPARE_COMMAND)
    })

    it('注入 existsSync 可精确控制命中（仅 nuxt.config.mjs 命中）', () => {
        const hit = buildDefaultVerifyCommands('/repo', {
            existsSync: (path) => path === join('/repo', 'nuxt.config.mjs'),
        })

        expect(hit[1]).toBe(NUXT_PREPARE_COMMAND)
    })
})
