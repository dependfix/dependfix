/**
 * 防回归：依赖自带 prebuild 的 better-sqlite3 不批准构建脚本。
 *
 * 背景：better-sqlite3@13.2.0 随包携带全平台 prebuild 且 gypfile:false；pnpm 11.18（平台镜像内置）
 * 在 allowBuilds=true 时仍会触发隐式 node-gyp rebuild，slim 镜像无 python3 导致 self-scan 安装基线红。
 * 口径与最小复现见 docs/design/governance/platform-image-variants.md §5.1。
 */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from 'yaml'
import { describe, expect, it } from 'vitest'

const REPO_ROOT = join(import.meta.dirname, '..')
const workspace = parse(readFileSync(join(REPO_ROOT, 'pnpm-workspace.yaml'), 'utf8'))
const betterSqlite3Root = join(REPO_ROOT, 'apps/platform/node_modules/better-sqlite3')
const betterSqlite3Manifest = JSON.parse(
    readFileSync(join(betterSqlite3Root, 'package.json'), 'utf8'),
)
const platformDockerfile = readFileSync(join(REPO_ROOT, 'apps/platform/Dockerfile'), 'utf8')
const smokeTest = readFileSync(join(REPO_ROOT, 'apps/platform/docker/smoke-test.sh'), 'utf8')

describe('pnpm-workspace allowBuilds / better-sqlite3', () => {
    it('allowBuilds 段明确不批准 better-sqlite3 构建脚本', () => {
        expect(workspace.allowBuilds).toBeTypeOf('object')
        expect(workspace.allowBuilds?.['better-sqlite3']).toBe(false)
    })

    it('已安装 better-sqlite3 声明 gypfile:false（不应触发源码编译）', () => {
        expect(betterSqlite3Manifest.version).toMatch(/^13\./)
        expect(betterSqlite3Manifest.gypfile).toBe(false)
    })

    it('已安装 better-sqlite3 携带 musl prebuild（区分「无 prebuild」根因）', () => {
        expect(betterSqlite3Manifest.files).toContain('prebuilds/**')
        expect(existsSync(join(betterSqlite3Root, 'prebuilds/linuxmusl-x64.node'))).toBe(true)
    })

    it('runtime 保留 npm/npx 可用性断言（防止 2026-12-18 基座回归复发）', () => {
        expect(platformDockerfile).toMatch(/npm --version >\/dev\/null && npx --version >\/dev\/null/)
        expect(smokeTest).toContain('command -v npm >/dev/null && command -v npx >/dev/null')
    })
})
