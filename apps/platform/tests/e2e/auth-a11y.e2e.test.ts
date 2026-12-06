import { expect, test } from '@playwright/test'
import { waitForHydration } from './helpers/hydration.helper'

/**
 * 键盘与语言可访问性：
 * - 已登录布局的 Tab 首焦点是「跳到主内容」，激活后焦点落到 `#main-content`；
 * - 登录 / 注册页可切换 zh / en，停留当前页，表单输入与主题偏好保留。
 */

test.use({ storageState: 'tests/e2e/.auth/admin.json' })

test.describe('skip link', () => {
    test('Tab 首焦点为跳转链接，激活后焦点进入 main', async ({ page }) => {
        await page.goto('/dashboard')
        await waitForHydration(page)

        const skipLink = page.locator('.platform__skip-link')
        await expect(skipLink).toBeVisible()
        await page.keyboard.press('Tab')
        await expect(skipLink).toBeFocused()

        await page.keyboard.press('Enter')
        await expect(page.locator('#main-content')).toBeFocused()

        // 当前布局 header 为常规流；断言滚动边距仍存在且聚焦后的 main 落在视口内
        const geometry = await page.evaluate(() => {
            const main = document.querySelector('#main-content') as HTMLElement
            return {
                scrollMarginTop: getComputedStyle(main).scrollMarginTop,
                mainTop: main.getBoundingClientRect().top,
                viewportHeight: window.innerHeight,
            }
        })
        expect(geometry.scrollMarginTop).toBe('56px')
        expect(geometry.mainTop).toBeGreaterThanOrEqual(0)
        expect(geometry.mainTop).toBeLessThan(geometry.viewportHeight)
    })
})

test.describe('认证页语言切换', () => {
    test.use({ storageState: { cookies: [], origins: [] } })

    for (const path of ['/login', '/register']) {
        test(`${path} 切换 en 后停留当前页且保留输入`, async ({ page }) => {
            // 切换前写入暗色偏好，验证语言切换不会重置主题
            await page.addInitScript(() => window.localStorage.setItem('dependfix-color-mode', 'dark'))
            await page.goto(path)
            await waitForHydration(page)

            const email = page.locator('input#email')
            await email.fill('kept@example.com')
            await page.locator('input#password').fill('Kept-Password-123')
            if (path === '/register') {
                await page.locator('input#confirm-password').fill('Kept-Password-123')
            }

            const lang = page.locator('.auth__lang .caomei-select')
            await expect(lang).toBeVisible()
            await lang.click()
            await page.locator('.caomei-select__content .caomei-select__item').filter({ hasText: 'English' }).click()

            await expect(page).toHaveURL(/\/en\/(login|register)/)
            await expect(page.locator('input#email')).toHaveValue('kept@example.com')
            await expect(page.locator('input#password')).toHaveValue('Kept-Password-123')
            if (path === '/register') {
                await expect(page.locator('input#confirm-password')).toHaveValue('Kept-Password-123')
            }
            await expect(page.locator('html')).toHaveClass(/\bdark\b/)
        })
    }
})
