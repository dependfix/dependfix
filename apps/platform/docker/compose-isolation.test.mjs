import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * 平台容器隔离部署静态护栏。
 *
 * 只做文本级安全不变量检查（与 CI `docker compose config --quiet` 的 YAML 语法校验互补）：
 * - 默认 compose 不挂载 docker socket / 不启用 privileged / 不注入 WITH_DOCKER_CLI；
 * - sandbox override 仅挂载 rootless socket，且要求 profile sandbox 与 PUID/PGID 对齐；
 * - 平台构建默认 WITH_DOCKER_CLI=false。
 * 纯函数接收文件文本，便于对篡改样本做反例回归（不依赖修改真实部署文件）。
 */

const platformRoot = join(dirname(fileURLToPath(import.meta.url)), '..')

const read = (name) => readFileSync(join(platformRoot, name), 'utf8')

const activeLines = (text) => text
    .split(/\r?\n/)
    .map((line) => line.replace(/#.*$/, '').trim())
    .filter(Boolean)

const hasPrivileged = (lines) => lines.some((line) => /\bprivileged\s*:/.test(line))

export function inspectDefaultCompose(text) {
    const lines = activeLines(text)
    const errors = []
    if (lines.some((line) => line.includes('docker.sock'))) {
        errors.push('默认 compose 不得挂载 docker socket')
    }
    if (hasPrivileged(lines)) {
        errors.push('默认 compose 不得启用 privileged')
    }
    if (lines.some((line) => line.includes('WITH_DOCKER_CLI'))) {
        errors.push('默认 compose 不得注入 WITH_DOCKER_CLI')
    }
    return errors
}

export function inspectSandboxCompose(text) {
    const lines = activeLines(text)
    const errors = []
    if (!lines.includes('profiles: ["sandbox"]')) {
        errors.push('sandbox override 必须声明 profile sandbox')
    }
    if (!lines.some((line) => line.includes('PUID: ${SANDBOX_DOCKER_UID'))) {
        errors.push('sandbox override 缺少与 socket 属主对齐的 PUID')
    }
    if (!lines.some((line) => line.includes('PGID: ${SANDBOX_DOCKER_GID'))) {
        errors.push('sandbox override 缺少与 socket 属主对齐的 PGID')
    }
    if (!lines.some((line) => line.includes('DOCKER_HOST: unix:///run/user/${SANDBOX_DOCKER_UID'))) {
        errors.push('sandbox override 的 DOCKER_HOST 必须指向 rootless socket')
    }
    const mounts = lines.filter((line) => line.includes('docker.sock'))
    if (mounts.length === 0) {
        errors.push('sandbox override 缺少 rootless socket 挂载')
    }
    if (!mounts.every((line) =>
        line.startsWith('- /run/user/${SANDBOX_DOCKER_UID')
        || line.startsWith('DOCKER_HOST: unix:///run/user/${SANDBOX_DOCKER_UID'),
    )) {
        errors.push('sandbox override 只允许挂载 /run/user/<uid>/docker.sock')
    }
    if (lines.some((line) => /\/var\/run\/docker\.sock/.test(line))) {
        errors.push('sandbox override 禁止挂载宿主 /var/run/docker.sock')
    }
    if (hasPrivileged(lines)) {
        errors.push('sandbox override 不得启用 privileged')
    }
    return errors
}

export function inspectBuildDefaults(buildText, dockerfileText) {
    const errors = []
    const buildLines = activeLines(buildText)
    const dockerfileLines = dockerfileText.split(/\r?\n/).map((line) => line.trim())
    if (!buildLines.some((line) => line.includes('WITH_DOCKER_CLI: ${WITH_DOCKER_CLI:-false}'))) {
        errors.push('docker-compose.build.yml 的 WITH_DOCKER_CLI 默认必须为 false')
    }
    if (!dockerfileLines.includes('ARG WITH_DOCKER_CLI=false')) {
        errors.push('Dockerfile 的 WITH_DOCKER_CLI 默认必须为 false')
    }
    return errors
}

describe('平台容器隔离 compose 护栏', () => {
    it('默认 compose 不挂载 docker socket、不启用 privileged、不注入 WITH_DOCKER_CLI', () => {
        expect(inspectDefaultCompose(read('docker-compose.yml'))).toEqual([])
    })

    it('sandbox override 只挂载 rootless socket 且要求 profile sandbox + PUID/PGID', () => {
        expect(inspectSandboxCompose(read('docker-compose.sandbox.yml'))).toEqual([])
    })

    it('构建覆盖与 Dockerfile 的 WITH_DOCKER_CLI 默认均为 false', () => {
        expect(inspectBuildDefaults(read('docker-compose.build.yml'), read('Dockerfile'))).toEqual([])
    })

    it('反例：默认 compose 出现宿主 socket / privileged / WITH_DOCKER_CLI 时失败', () => {
        const mutated = [
            'services:',
            '  platform:',
            '    privileged: true',
            '    environment:',
            '      WITH_DOCKER_CLI: "true"',
            '    volumes:',
            '      - /var/run/docker.sock:/var/run/docker.sock',
        ].join('\n')
        const errors = inspectDefaultCompose(mutated)
        expect(errors).toContain('默认 compose 不得挂载 docker socket')
        expect(errors).toContain('默认 compose 不得启用 privileged')
        expect(errors).toContain('默认 compose 不得注入 WITH_DOCKER_CLI')
    })

    it('反例：sandbox override 出现 root socket / privileged / 缺 profile 或 PUID 时失败', () => {
        const mutated = [
            'services:',
            '  platform:',
            '    privileged: true',
            '    environment:',
            '      DOCKER_HOST: unix:///var/run/docker.sock',
            '    volumes:',
            '      - /var/run/docker.sock:/var/run/docker.sock',
        ].join('\n')
        const errors = inspectSandboxCompose(mutated)
        expect(errors).toContain('sandbox override 必须声明 profile sandbox')
        expect(errors).toContain('sandbox override 缺少与 socket 属主对齐的 PUID')
        expect(errors).toContain('sandbox override 缺少与 socket 属主对齐的 PGID')
        expect(errors).toContain('sandbox override 的 DOCKER_HOST 必须指向 rootless socket')
        expect(errors).toContain('sandbox override 只允许挂载 /run/user/<uid>/docker.sock')
        expect(errors).toContain('sandbox override 禁止挂载宿主 /var/run/docker.sock')
        expect(errors).toContain('sandbox override 不得启用 privileged')
    })

    it('反例：WITH_DOCKER_CLI 默认 true 时失败', () => {
        const buildErrors = inspectBuildDefaults(
            'services:\n  platform:\n    build:\n      args:\n        WITH_DOCKER_CLI: ${WITH_DOCKER_CLI:-true}',
            'FROM node\nARG WITH_DOCKER_CLI=true',
        )
        expect(buildErrors).toHaveLength(2)
        expect(buildErrors[0]).toContain('WITH_DOCKER_CLI 默认必须为 false')
    })
})
