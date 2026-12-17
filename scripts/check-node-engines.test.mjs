/**
 * engines.node 声明一致性门禁。
 *
 * 目的：CI `node-version: lts/*` 随日期漂移时，当前 Node 若不满足仓库 engines 基线（或各 package.json 声明不一致），
 * 在此直接失败并输出「当前版本 + 期望范围」，避免在安装 / 构建阶段才暴露。
 *
 * 口径：根 + cli / engine / mcp / skills / platform 六个 package.json 的 engines.node 完全一致，
 * 且当前 Node 满足根范围（CI lts/* 漂移门禁）。
 * - 读取根 package.json engines.node，用 semver.satisfies(process.versions.node, rootEngines) 断言；
 * - 读取 6 个含 engines 的 package.json（根 + cli / engine / mcp / skills / platform），断言值完全一致；
 * - 不断言硬编码 Node 版本号；请求的具体版本由调用方传入（测试中负例用不满足范围验证失败口径）。
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { satisfies } from 'semver'
import { describe, expect, it } from 'vitest'

const REPO_ROOT = join(import.meta.dirname, '..')

/** 含 engines.node 声明的 6 个 package.json（相对仓库根） */
export const ENGINE_MANIFEST_PATHS = [
    'package.json',
    'packages/cli/package.json',
    'packages/engine/package.json',
    'packages/mcp/package.json',
    'packages/skills/package.json',
    'apps/platform/package.json',
]

/**
 * 读取并返回各 package.json 的 engines.node。
 * @param {string} [rootDir]
 * @returns {Array<{ file: string, range: string | null }>}
 */
export function readNodeEngines(rootDir = REPO_ROOT) {
    return ENGINE_MANIFEST_PATHS.map((file) => {
        const pkg = JSON.parse(readFileSync(join(rootDir, file), 'utf8'))
        return { file, range: pkg.engines?.node ?? null }
    })
}

/**
 * 校验 6 个 package.json 的 engines.node 声明一致（不检查当前 Node 版本）。
 * @param {Array<{ file: string, range: string | null }>} entries
 * @returns {string[]} 错误列表（空数组 = 通过）
 */
export function evaluateEngineDeclarations(entries) {
    const errors = []
    const rootRange = entries.find((entry) => entry.file === 'package.json')?.range ?? null
    if (!rootRange) {
        errors.push('根 package.json 缺少 engines.node 声明')
    }
    for (const { file, range } of entries) {
        if (file === 'package.json') {
            continue
        }
        if (!range) {
            errors.push(`${file} 缺少 engines.node 声明`)
        } else if (rootRange && range !== rootRange) {
            errors.push(`${file} engines.node="${range}" 与根 package.json "${rootRange}" 不一致`)
        }
    }
    return errors
}

/**
 * 校验当前 Node 是否满足根 engines 范围。
 * @param {string | null} rootRange
 * @param {string} nodeVersion
 * @returns {string[]} 错误列表（空数组 = 通过）
 */
export function evaluateNodeSatisfaction(rootRange, nodeVersion) {
    if (!rootRange) {
        return []
    }
    if (satisfies(nodeVersion, rootRange)) {
        return []
    }
    return [`当前 Node ${nodeVersion} 不满足根 engines.node="${rootRange}"`]
}

/**
 * 校验 engines 声明一致性与当前 Node 是否满足根范围。
 * @param {Array<{ file: string, range: string | null }>} entries
 * @param {string} nodeVersion 当前运行 Node 版本（如 process.versions.node）
 * @returns {string[]} 错误列表（空数组 = 通过）
 */
export function evaluateNodeEngines(entries, nodeVersion) {
    const rootRange = entries.find((entry) => entry.file === 'package.json')?.range ?? null
    return [
        ...evaluateEngineDeclarations(entries),
        ...evaluateNodeSatisfaction(rootRange, nodeVersion),
    ]
}

describe('engines.node 声明与当前 Node 运行时一致性', () => {
    it('6 个 package.json 的 engines.node 完全一致且当前 Node 满足基线', () => {
        const entries = readNodeEngines()
        expect(entries).toHaveLength(6)
        expect(entries.every((entry) => typeof entry.range === 'string' && entry.range.length > 0)).toBe(true)
        const errors = evaluateNodeEngines(entries, process.versions.node)
        expect(errors, `engines 门禁失败（当前 Node ${process.versions.node}）：\n${errors.join('\n')}`).toEqual([])
    })

    it('负例：某个 package.json 篡改 engines 范围时按条件失败', () => {
        const entries = readNodeEngines().map((entry) =>
            entry.file === 'packages/mcp/package.json' ? { ...entry, range: '>=99.0.0' } : entry,
        )
        const errors = evaluateEngineDeclarations(entries)
        expect(errors).toHaveLength(1)
        expect(errors[0]).toContain('packages/mcp/package.json')
        expect(errors[0]).toContain('不一致')
    })

    it('负例：当前 Node 不满足根 engines 范围时失败并输出当前版本与期望范围', () => {
        const errors = evaluateNodeSatisfaction('>=99.0.0', process.versions.node)
        expect(errors).toHaveLength(1)
        expect(errors[0]).toContain(`当前 Node ${process.versions.node}`)
        expect(errors[0]).toContain('>=99.0.0')
    })

    it('负例：根 package.json 缺少 engines.node 时失败', () => {
        const entries = readNodeEngines().map((entry) =>
            entry.file === 'package.json' ? { ...entry, range: null } : entry,
        )
        const errors = evaluateEngineDeclarations(entries)
        expect(errors).toHaveLength(1)
        expect(errors[0]).toContain('根 package.json 缺少 engines.node 声明')
    })
})
