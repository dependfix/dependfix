import { expect, test } from '@playwright/test'
import { waitForHydration } from './helpers/hydration.helper'

/**
 * 文档语义：html lang 随 locale、页级 title 唯一、每个已登录页恰一个 H1。
 */
test.use({ storageState: 'tests/e2e/.auth/admin.json' })

const routes: [string, string][] = [
    ['/dashboard', '仪表板'], ['/repos', '仓库管理'], ['/scans', '扫描'], ['/alerts', '告警视图'],
    ['/pr-checks', 'PR Check 监测'], ['/env-events', '环境事件'], ['/schedules', '定时计划'],
    ['/notifications', '通知与邮件'], ['/batch-runs', '批量运行'], ['/credentials', '凭据管理'],
    ['/api-keys', 'API 密钥'], ['/users', '用户管理'], ['/settings', '个人设置'],
]

test('中文路由的 lang / title / H1', async ({ page }) => {
    const titles = new Set<string>()
    for (const [route, heading] of routes) {
        await page.goto(route)
        await waitForHydration(page)
        expect(await page.evaluate(() => document.documentElement.lang), route).toBe('zh-CN')
        const title = await page.title()
        expect(title, route).toBe(`${heading} · dependfix`)
        titles.add(title)
        await expect(page.locator('h1'), route).toHaveCount(1)
        await expect(page.locator('h1'), route).toHaveText(heading)
    }
    expect(titles.size, '页面标题应唯一').toBe(routes.length)
})

test('英文与 /zh-CN 前缀路由的 lang 与标题', async ({ page }) => {
    await page.goto('/en/dashboard')
    await waitForHydration(page)
    expect(await page.evaluate(() => document.documentElement.lang)).toBe('en')
    expect(await page.title()).toBe('Dashboard · dependfix')
    await expect(page.locator('h1')).toHaveCount(1)

    await page.goto('/en/repos')
    await waitForHydration(page)
    expect(await page.title()).toBe('Repositories · dependfix')

    await page.goto('/zh-CN/dashboard')
    await waitForHydration(page)
    expect(await page.evaluate(() => document.documentElement.lang)).toBe('zh-CN')
    expect(await page.title()).toBe('仪表板 · dependfix')
})

test.describe('匿名认证页标题', () => {
    test.use({ storageState: { cookies: [], origins: [] } })

    test('login / register 有页级标题', async ({ page }) => {
        await page.goto('/login')
        await waitForHydration(page)
        expect(await page.title()).toBe('登录 · dependfix')
        await page.goto('/register')
        await waitForHydration(page)
        expect(await page.title()).toBe('注册 · dependfix')
    })
})

test('动态路由标题与层级', async ({ page }) => {
    await page.goto('/repos')
    await waitForHydration(page)
    const repos = await page.evaluate(async () => (await (await fetch('/api/repos')).json()) as { id: string }[])
    const id = repos[0]?.id
    expect(id).toBeTruthy()
    await page.goto(`/repos/${id}/runs`)
    await waitForHydration(page)
    expect(await page.title()).toBe('扫描历史 · dependfix')
    await expect(page.locator('.runs')).toBeVisible()
    await expect(page.locator('h1')).toHaveText('扫描历史')

    for (const route of ['/dashboard', '/settings']) {
        await page.goto(route)
        await waitForHydration(page)
        const levels = await page.evaluate(() =>
            [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')]
                .map((heading) => Number(heading.tagName.slice(1))),
        )
        expect(levels[0], route).toBe(1)
        for (let i = 1; i < levels.length; i++) {
            expect((levels[i] ?? 0) - (levels[i - 1] ?? 0), `${route} heading jump`).toBeLessThanOrEqual(1)
        }
    }
})
