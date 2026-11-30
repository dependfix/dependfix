/**
 * 外部链接 scheme 白名单（App 与 Nitro 共用）。
 *
 * 背景：多个页面把来自 GitHub（PR check / commit status / deployment）或 fixtures 的 URL
 * 直接绑定到 `:href`。这些字段由**目标仓库的写权限持有者**控制，若允许 `javascript:`，
 * 点击即在本应用 origin 执行脚本（存储型 XSS）。服务端入库前与前端渲染前都过同一白名单，
 * 形成纵深防御。
 */

/** 是否允许作为外链渲染（仅 http / https）。 */
export const isSafeHttpUrl = (value: string | null | undefined): boolean => {
    if (!value) {
        return false
    }
    try {
        const url = new URL(value)
        return url.protocol === 'http:' || url.protocol === 'https:'
    } catch {
        return false
    }
}

/** 归一化为可安全渲染的外链：不安全 / 空 → null。 */
export const sanitizeHttpUrl = (value: string | null | undefined): string | null =>
    value && isSafeHttpUrl(value) ? value : null
