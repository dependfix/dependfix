// ci-mirror.test.ts — CI 脚本镜像计划的形态识别、目标脚本存在性与披露口径。
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { MAX_MIRROR_COMMANDS, planCiMirrorCommands } from './ci-mirror'

describe('planCiMirrorCommands', () => {
    let workDir: string

    function writePkg(scripts: Record<string, string>): void {
        writeFileSync(join(workDir, 'package.json'), JSON.stringify({ name: 'fixture', version: '1.0.0', scripts }, null, 2))
    }

    function writeWorkflow(name: string, steps: string[]): void {
        mkdirSync(join(workDir, '.github', 'workflows'), { recursive: true })
        writeFileSync(join(workDir, '.github', 'workflows', name), [
            'jobs:',
            '  ci:',
            '    steps:',
            ...steps.map((step) => `      - run: ${step}`),
        ].join('\n'))
    }

    beforeEach(() => {
        workDir = mkdtempSync(join(tmpdir(), 'dependfix-ci-mirror-'))
    })

    afterEach(() => {
        rmSync(workDir, { recursive: true, force: true })
    })

    it('只镜像 CI 独有脚本：默认链语义项不重复执行，docker / gh / 任意 shell 记 unsupported-command', () => {
        writePkg({
            lint: 'eslint .',
            build: 'tsc',
            coverage: 'vitest run --coverage',
            e2e: 'playwright test',
        })
        writeWorkflow('ci.yml', [
            'pnpm install --frozen-lockfile',
            'pnpm lint',
            'pnpm run coverage',
            'docker build -t app .',
            'gh release view',
            'bash ./scripts/check.sh',
            'pnpm run e2e',
        ])

        const plan = planCiMirrorCommands(workDir)

        expect(plan.unreadableReason).toBeUndefined()
        expect(plan.runnable).toEqual(['pnpm run coverage', 'pnpm run e2e'])
        expect(plan.skipped).toEqual([
            { command: 'docker build -t app .', reason: 'unsupported-command' },
            { command: 'gh release view', reason: 'unsupported-command' },
            { command: 'bash ./scripts/check.sh', reason: 'unsupported-command' },
        ])
    })

    it('scripts 中不存在的脚本不执行（script-not-found），npm / yarn 形态归一化为 run 命令', () => {
        writePkg({ coverage: 'vitest run --coverage' })
        writeWorkflow('ci.yml', [
            'npm run missing',
            'yarn coverage',
        ])

        const plan = planCiMirrorCommands(workDir)

        expect(plan.runnable).toEqual(['yarn run coverage'])
        expect(plan.skipped).toEqual([{ command: 'npm run missing', reason: 'script-not-found' }])
    })

    it('去重后最多执行 3 条，超限候选记 over-limit', () => {
        writePkg({ a: 'echo a', b: 'echo b', c: 'echo c', d: 'echo d' })
        writeWorkflow('a.yml', ['pnpm run a', 'pnpm run b', 'pnpm run a'])
        writeWorkflow('b.yml', ['pnpm run c', 'pnpm run d'])

        const plan = planCiMirrorCommands(workDir)

        expect(plan.runnable).toEqual(['pnpm run a', 'pnpm run b', 'pnpm run c'])
        expect(plan.runnable).toHaveLength(MAX_MIRROR_COMMANDS)
        expect(plan.skipped).toEqual([{ command: 'pnpm run d', reason: 'over-limit' }])
    })

    function writeWorkspacePackage(path: string, name: string, scripts: Record<string, string>): void {
        mkdirSync(join(workDir, path), { recursive: true })
        writeFileSync(join(workDir, path, 'package.json'), JSON.stringify({ name, version: '1.0.0', scripts }))
    }

    it('filter 形态：目标包存在脚本时镜像执行并保留 selector（含作用域包名 / --filter=）', () => {
        writePkg({ coverage: 'vitest run --coverage' })
        writeWorkspacePackage('packages/app', 'app', { coverage: 'vitest run --coverage', test: 'vitest' })
        writeWorkspacePackage('packages/engine', '@scope/engine', { test: 'vitest' })
        writeFileSync(join(workDir, 'pnpm-workspace.yaml'), 'packages:\n  - packages/*\n')
        writeWorkflow('ci.yml', [
            'pnpm --filter app run coverage',
            'pnpm --filter app coverage',
            'pnpm --filter ./packages/app run test',
            'pnpm --filter @scope/engine run test',
            'pnpm --filter=@scope/engine test',
            'pnpm --filter missing run coverage',
            'pnpm --filter app run missing',
        ])

        const plan = planCiMirrorCommands(workDir)

        expect(plan.runnable).toEqual([
            'pnpm --filter app run coverage',
            'pnpm --filter ./packages/app run test',
            'pnpm --filter @scope/engine run test',
        ])
        expect(plan.skipped).toEqual([
            { command: 'pnpm --filter missing run coverage', reason: 'script-not-found' },
            { command: 'pnpm --filter app run missing', reason: 'script-not-found' },
        ])
    })

    it('selector 含 shell 元字符 / 通配 / 裸相对路径 / 越界路径 → unsupported-command，不进入可执行命令', () => {
        writePkg({ coverage: 'vitest run --coverage' })
        mkdirSync(join(workDir, 'packages', 'app'), { recursive: true })
        writeFileSync(join(workDir, 'packages', 'app', 'package.json'), JSON.stringify({ name: 'app', scripts: { test: 'vitest' } }))
        writeWorkflow('ci.yml', [
            'pnpm --filter "./packages/app" run test',
            'pnpm --filter $(touch pwned) run test',
            'pnpm --filter a&b run test',
            'pnpm --filter a|b run test',
            'pnpm --filter `id` run test',
            'pnpm --filter packages/app run test',
            'pnpm --filter . run test',
            'pnpm --filter ../outside run test',
            'pnpm --filter ./../outside run test',
            'pnpm --filter app* run test',
        ])

        const plan = planCiMirrorCommands(workDir)

        expect(plan.runnable).toEqual([])
        expect(plan.skipped.map((item) => item.reason)).toEqual([
            'unsupported-command',
            'unsupported-command',
            'unsupported-command',
            'unsupported-command',
            'unsupported-command',
            'unsupported-command',
            'unsupported-command',
            'unsupported-command',
            'unsupported-command',
            'unsupported-command',
        ])
    })

    it('路径 selector 在非根 working-directory 下不执行（解析基准不同）', () => {
        writePkg({})
        writeWorkspacePackage('packages/app', 'app', { test: 'vitest' })
        writeFileSync(join(workDir, 'pnpm-workspace.yaml'), 'packages:\n  - packages/*\n')
        mkdirSync(join(workDir, '.github', 'workflows'), { recursive: true })
        writeFileSync(join(workDir, '.github', 'workflows', 'ci.yml'), [
            'jobs:',
            '  ci:',
            '    defaults:',
            '      run:',
            '        working-directory: packages/app',
            '    steps:',
            '      - run: pnpm --filter ./packages/app run test',
            '      - run: pnpm --filter @scope/none run test',
        ].join('\n'))

        const plan = planCiMirrorCommands(workDir)

        expect(plan.runnable).toEqual([])
        expect(plan.skipped).toEqual([
            { command: 'pnpm --filter ./packages/app run test', reason: 'unsupported-command' },
            { command: 'pnpm --filter @scope/none run test', reason: 'unsupported-command' },
        ])
    })

    it('workflow 顶层 defaults.run.working-directory 生效，step 级可覆盖回仓库根', () => {
        writePkg({ coverage: 'vitest run --coverage' })
        mkdirSync(join(workDir, '.github', 'workflows'), { recursive: true })
        writeFileSync(join(workDir, '.github', 'workflows', 'ci.yml'), [
            'defaults:',
            '  run:',
            '    working-directory: packages/app',
            'jobs:',
            '  ci:',
            '    steps:',
            '      - run: pnpm run coverage',
            '      - run: pnpm run coverage',
            '        working-directory: .',
        ].join('\n'))

        const plan = planCiMirrorCommands(workDir)

        expect(plan.runnable).toEqual(['pnpm run coverage'])
        expect(plan.skipped).toEqual([{ command: 'pnpm run coverage', reason: 'unsupported-command' }])
    })

    it('corepack 版本钉定保留执行；非法版本 / 非脚本子命令 / env 前缀 / 递归仍不执行', () => {
        writePkg({ coverage: 'vitest run --coverage' })
        writeWorkflow('ci.yml', [
            'corepack pnpm@9.15.0 run coverage',
            'corepack pnpm@latest run coverage',
            'NODE_ENV=test pnpm run coverage',
            'pnpm -r coverage',
            'pnpm --filter app --filter server run coverage',
            'pnpm run coverage -- --watch',
            'pnpm run coverage FOO=1',
        ])

        const plan = planCiMirrorCommands(workDir)

        expect(plan.runnable).toEqual(['corepack pnpm@9.15.0 run coverage'])
        expect(plan.skipped.map((item) => item.reason)).toEqual([
            'unsupported-command',
            'unsupported-command',
            'unsupported-command',
            'unsupported-command',
            'unsupported-command',
            'unsupported-command',
        ])
    })

    it('无 workflow / 非法 YAML → unreadableReason，且不产生任何可执行项', () => {
        writePkg({ coverage: 'vitest run --coverage' })

        expect(planCiMirrorCommands(workDir).unreadableReason).toContain('未找到 .github/workflows')

        mkdirSync(join(workDir, '.github', 'workflows'), { recursive: true })
        writeFileSync(join(workDir, '.github', 'workflows', 'ci.yml'), 'jobs: [unclosed')
        const plan = planCiMirrorCommands(workDir)

        expect(plan.runnable).toEqual([])
        expect(plan.skipped).toEqual([])
        expect(plan.unreadableReason).toContain('YAML 解析失败')
    })

    it('maximum 命令数可注入（测试 / 未来配置复用）', () => {
        writePkg({ a: 'echo a', b: 'echo b' })
        writeWorkflow('ci.yml', ['pnpm run a', 'pnpm run b'])

        const plan = planCiMirrorCommands(workDir, { maxCommands: 1 })

        expect(plan.runnable).toEqual(['pnpm run a'])
        expect(plan.skipped).toEqual([{ command: 'pnpm run b', reason: 'over-limit' }])
    })

    it('单 workflow 片段超上限 → 整体放弃镜像（不拿截断片段做执行计划）', () => {
        writePkg({ a: 'echo a' })
        writeWorkflow('ci.yml', Array.from({ length: 2001 }, (_, index) => `pnpm run s${index}`))

        const plan = planCiMirrorCommands(workDir)

        expect(plan.runnable).toEqual([])
        expect(plan.skipped).toEqual([])
        expect(plan.unreadableReason).toContain('命令片段数量超出镜像解析上限')
    })
})
