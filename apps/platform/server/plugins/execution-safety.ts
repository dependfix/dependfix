/**
 * 执行环境安全提示（启动期一次性）。
 *
 * 背景：`container` 执行器在**平台进程内**运行引擎，目标仓库的 `pnpm install` / build / test
 * 与 `verifyCommands` 以平台进程用户权限执行（见 security.md §5.3）。官方容器镜像通过
 * 非 root + 沙箱执行器 + 出站审计收敛该面；裸机生产部署则等同「扫描一个仓库 = 在本机执行它的脚本」。
 *
 * 这里只做可观测提示（不阻断启动）：检测到生产 + 非容器环境时输出一条 warn，
 * 避免运维在不知情的情况下把平台跑在宿主机上。
 */
import { existsSync, readFileSync } from 'node:fs'

/** 是否运行在容器中（Docker / Podman / Kubernetes）。检测失败按「非容器」处理（只影响提示）。 */
export const isRunningInContainer = (): boolean => {
    if (existsSync('/.dockerenv')) {
        return true
    }
    try {
        const cgroup = readFileSync('/proc/1/cgroup', 'utf-8')
        return /docker|kubepods|containerd|podman|libpod/i.test(cgroup)
    } catch {
        return false
    }
}

export default defineNitroPlugin(() => {
    // e2e / 视觉回归以生产构建产物启动，但不代表真实部署；不重复输出提示
    if (process.env.E2E_TEST === 'true' || process.env.NODE_ENV !== 'production' || isRunningInContainer()) {
        return
    }
    console.warn(
        '[security] 当前为「非容器化生产部署」：扫描目标仓库的 install / build / test 脚本与自定义验证命令'
        + '会以平台进程用户权限在宿主机直接执行。建议改用官方容器镜像（非 root + 沙箱执行器）部署，'
        + '并仅对可信仓库开放写模式。',
    )
})
