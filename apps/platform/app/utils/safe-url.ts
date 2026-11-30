import { isSafeHttpUrl } from '#shared/safe-url'

/**
 * 模板用外链取值（Nuxt 自动导入）：不安全 scheme 返回 undefined，
 * Vue 会移除 href 属性，链接退化为不可点击文本。
 */
export const safeHref = (url: string | null | undefined): string | undefined =>
    url && isSafeHttpUrl(url) ? url : undefined
