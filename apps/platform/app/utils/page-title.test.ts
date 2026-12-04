import { describe, expect, it } from 'vitest'
import { resolvePageTitleKey } from './page-title'

describe('resolvePageTitleKey', () => {
    it('解析无前缀与语言前缀路由', () => {
        expect(resolvePageTitleKey('/dashboard')).toBe('dashboard.title')
        expect(resolvePageTitleKey('/en/dashboard')).toBe('dashboard.title')
        expect(resolvePageTitleKey('/zh-CN/dashboard')).toBe('dashboard.title')
        expect(resolvePageTitleKey('/en/settings')).toBe('settings.title')
    })

    it('解析认证页与动态路由', () => {
        expect(resolvePageTitleKey('/login')).toBe('pageTitles.login')
        expect(resolvePageTitleKey('/en/register')).toBe('pageTitles.register')
        expect(resolvePageTitleKey('/repos/abc/runs')).toBe('runs.title')
        expect(resolvePageTitleKey('/en/repos/abc/runs')).toBe('runs.title')
        expect(resolvePageTitleKey('/zh-CN/repos/abc/runs')).toBe('runs.title')
    })

    it('未知路由与根路径回退', () => {
        expect(resolvePageTitleKey('/')).toBeNull()
        expect(resolvePageTitleKey('/unknown')).toBeNull()
        expect(resolvePageTitleKey('/api-keys-extra')).toBeNull()
    })

    it('尾斜杠与自定义 locale 列表归一化', () => {
        expect(resolvePageTitleKey('/dashboard/')).toBe('dashboard.title')
        expect(resolvePageTitleKey('/zh-CN/dashboard/')).toBe('dashboard.title')
        expect(resolvePageTitleKey('/fr/dashboard', ['fr'])).toBe('dashboard.title')
        expect(resolvePageTitleKey('/unknown/')).toBeNull()
    })
})
