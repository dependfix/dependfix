import { expect, test } from '@playwright/test'
import { waitForHydration } from './helpers/hydration.helper'

/**
 * 平台全站页脚：默认布局底部三组入口（GitHub / 文档随 locale / 版权许可），
 * 外链新窗口且带安全属性；登录 / 注册独立布局不显示页脚。
 */
test.describe('平台页脚', () => {
    test.use({ storageState: 'tests/e2e/.auth/admin.json' })

    test('中文默认布局页脚可见且外链与 locale 正确', async ({ page }) => {
        await page.goto('/dashboard')
        await waitForHydration(page)
        const footer = page.locator('.platform__footer')
        await expect(footer).toBeVisible()
        const github = footer.getByRole('link', { name: 'GitHub 仓库' })
        await expect(github).toHaveAttribute('href', 'https://github.com/dependfix/dependfix')
        await expect(github).toHaveAttribute('target', '_blank')
        await expect(github).toHaveAttribute('rel', 'noopener noreferrer')
        const docs = footer.getByRole('link', { name: '文档' })
        await expect(docs).toHaveAttribute('href', 'https://dependfix.cmyr.dev/')
        await expect(docs).toHaveAttribute('target', '_blank')
        await expect(footer).toContainText('© 2026 CaoMeiYouRen · MIT License')
    })

    test('英文页脚文档链接指向英文文档站', async ({ page }) => {
        await page.goto('/en/dashboard')
        await waitForHydration(page)
        const footer = page.locator('.platform__footer')
        await expect(footer).toBeVisible()
        await expect(footer.getByRole('link', { name: 'Documentation' })).toHaveAttribute(
            'href',
            'https://dependfix.cmyr.dev/en-US/',
        )
        await expect(footer.getByRole('link', { name: 'GitHub repository' })).toHaveAttribute(
            'href',
            'https://github.com/dependfix/dependfix',
        )
        await expect(footer).toContainText('© 2026 CaoMeiYouRen · MIT License')
    })

    test('390 视口页脚可见且无横向溢出', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 })
        await page.goto('/dashboard')
        await waitForHydration(page)
        const footer = page.locator('.platform__footer')
        await expect(footer).toBeVisible()
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
        expect(overflow).toBeLessThanOrEqual(0)
    })
})

test.describe('登录与注册页不显示页脚', () => {
    test.use({ storageState: { cookies: [], origins: [] } })

    test('login 与 register 无默认布局页脚', async ({ page }) => {
        for (const route of ['/login', '/register']) {
            await page.goto(route)
            await waitForHydration(page)
            await expect(page.locator('.platform__footer')).toHaveCount(0)
        }
    })
})
