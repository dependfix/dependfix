import { expect, test } from '@playwright/test'
import { waitForHydration } from './helpers/hydration.helper'

/**
 * 移动端导航（≤768）：
 * - 页面不再被 header actions 撑出横向滚动；
 * - 桌面 nav 隐藏，菜单触发按钮可见；
 * - Drawer 承载全部导航项与语言 / 主题 / 用户 / 退出入口；
 * - Esc 关闭并把焦点归还触发按钮；点击链接跳转并关闭。
 */
test.use({ storageState: 'tests/e2e/.auth/admin.json' })

for (const width of [320, 390, 768]) {
    test.describe(`移动导航 ${width}px`, () => {
        test.use({ viewport: { width, height: 844 } })

        test('关键页面无页面级横向滚动', async ({ page }) => {
            const paths = [
                '/dashboard',
                '/repos',
                '/scans',
                '/alerts',
                '/pr-checks',
                '/env-events',
                '/schedules',
                '/notifications',
                '/batch-runs',
                '/credentials',
                '/api-keys',
                '/users',
                '/settings',
            ]
            for (const path of paths) {
                await page.goto(path)
                await waitForHydration(page)
                const overflow = await page.evaluate(
                    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
                )
                expect(overflow, `${path} 页面级横向滚动`).toBeLessThanOrEqual(0)
            }
        })

        test('菜单可达且 Esc 归还焦点', async ({ page }) => {
            await page.goto('/dashboard')
            await waitForHydration(page)

            await expect(page.locator('.platform__nav')).toBeHidden()
            const trigger = page.getByRole('button', { name: '打开菜单' })
            await expect(trigger).toBeVisible()

            await trigger.click()
            const drawer = page.locator('.caomei-drawer__content')
            await expect(drawer).toBeVisible()
            await expect(drawer.locator('.platform-menu__link')).toHaveCount(12)
            await expect(drawer.getByText('语言', { exact: true })).toBeVisible()
            await expect(drawer.getByRole('button', { name: '切换暗色模式' })).toBeVisible()
            await expect(drawer.getByRole('button', { name: '退出登录' })).toBeVisible()
            expect(await page.evaluate(() => getComputedStyle(document.body).overflow)).toBe('hidden')

            await page.keyboard.press('Escape')
            await expect(drawer).toBeHidden()
            await expect(trigger).toBeFocused()
            await expect.poll(() => page.evaluate(() => getComputedStyle(document.body).overflow)).not.toBe('hidden')
        })
    })
}

test.describe('viewer 移动导航', () => {
    test.use({ storageState: 'tests/e2e/.auth/viewer.json', viewport: { width: 390, height: 844 } })

    test('只展示 viewer 可见的 6 项', async ({ page }) => {
        await page.goto('/dashboard')
        await waitForHydration(page)
        await page.getByRole('button', { name: '打开菜单' }).click()
        const drawer = page.locator('.caomei-drawer__content')
        await expect(drawer).toBeVisible()
        await expect(drawer.locator('.platform-menu__link')).toHaveCount(6)
        await expect(drawer.getByRole('link', { name: 'PR Checks' })).toHaveCount(0)
        await expect(drawer.getByRole('link', { name: 'API 密钥' })).toHaveCount(0)
        await expect(drawer.getByRole('link', { name: '用户', exact: true })).toHaveCount(0)
    })
})

test.describe('移动导航跳转', () => {
    test.use({ viewport: { width: 390, height: 844 } })

    test('点击链接关闭抽屉并跳转', async ({ page }) => {
        await page.goto('/dashboard')
        await waitForHydration(page)

        await page.getByRole('button', { name: '打开菜单' }).click()
        const drawer = page.locator('.caomei-drawer__content')
        await expect(drawer).toBeVisible()

        await drawer.getByRole('link', { name: '仓库', exact: true }).click()
        await expect(page).toHaveURL(/\/repos$/)
        await expect(drawer).toBeHidden()
    })

    test('Drawer 内语言切换生效', async ({ page }) => {
        await page.goto('/dashboard')
        await waitForHydration(page)
        await page.getByRole('button', { name: '打开菜单' }).click()
        const drawer = page.locator('.caomei-drawer__content')
        await expect(drawer).toBeVisible()

        await drawer.getByRole('combobox', { name: '语言' }).click()
        await page.getByRole('option', { name: 'English' }).click()
        await expect(page).toHaveURL(/\/en\//)
    })
})
