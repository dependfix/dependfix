/**
 * GitHub App 创建官方文档地址（随界面语言切换 zh / en 版本）。
 *
 * 抽为纯函数便于单测：locale 判定写在模板里只能靠 e2e 覆盖当前语言分支，
 * 英文界面的链接错误（历史路径 404）无法被发现。
 */
export const GITHUB_APP_DOCS_URL = {
    'zh-CN': 'https://docs.github.com/zh/apps/creating-github-apps/registering-a-github-app/registering-a-github-app',
    en: 'https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/registering-a-github-app',
} as const

export type GitHubAppDocsLocale = keyof typeof GITHUB_APP_DOCS_URL

/** 按当前 locale 取官方文档地址（非 zh-CN 一律英文版） */
export const githubAppDocsUrl = (locale: string): string =>
    (locale === 'zh-CN' ? GITHUB_APP_DOCS_URL['zh-CN'] : GITHUB_APP_DOCS_URL.en)
