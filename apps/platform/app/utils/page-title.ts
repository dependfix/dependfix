/**
 * 路由 → 页面标题 i18n key 的单点映射（app.vue 消费）。
 * 动态路由按正则匹配；未知路由返回 null，由调用方回退到品牌名。
 */
const STATIC_TITLES: Record<string, string> = {
    '/dashboard': 'dashboard.title',
    '/repos': 'repos.title',
    '/scans': 'scans.title',
    '/alerts': 'alerts.title',
    '/pr-checks': 'prChecks.title',
    '/env-events': 'envEvents.title',
    '/schedules': 'schedules.title',
    '/notifications': 'notifications.title',
    '/batch-runs': 'batchRuns.title',
    '/credentials': 'credentials.title',
    '/api-keys': 'apiKeys.title',
    '/users': 'users.title',
    '/settings': 'settings.title',
    '/login': 'pageTitles.login',
    '/register': 'pageTitles.register',
}

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export function resolvePageTitleKey(path: string, localeCodes: string[] = ['zh-CN', 'en']): string | null {
    const prefix = new RegExp(`^/(?:${localeCodes.map(escapeRegExp).join('|')})(?=/|$)`)
    const normalized = (path.replace(prefix, '') || '/').replace(/\/+$/, '') || '/'
    const staticKey = STATIC_TITLES[normalized]
    if (staticKey) {
        return staticKey
    }
    if (/^\/repos\/[^/]+\/runs$/.test(normalized)) {
        return 'runs.title'
    }
    return null
}
