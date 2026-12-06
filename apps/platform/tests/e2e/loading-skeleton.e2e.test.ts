import { expect, test } from '@playwright/test'
import { waitForHydration } from './helpers/hydration.helper'

/**
 * 加载态骨架：请求未返回时列表页显示结构化占位（CaomeiSkeleton），
 * 完成后切换到真实表格；不改请求与缓存策略。
 */

test.use({ storageState: 'tests/e2e/.auth/admin.json' })

test('repos 加载中显示骨架并在完成后切换到表格', async ({ page }) => {
    // 延迟 /api/repos，稳定命中加载态
    await page.route('**/api/repos**', async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 1200))
        await route.continue()
    })

    await page.goto('/dashboard')
    await waitForHydration(page)

    // 客户端导航触发 repos 页 onMounted 拉取（SSR 不覆盖本次路由）
    await page.getByRole('link', { name: '仓库', exact: true }).click()

    const skeleton = page.locator('.loading-skeleton')
    await expect(skeleton).toBeVisible({ timeout: 15000 })
    await expect(skeleton).toHaveAttribute('role', 'status')
    await expect(skeleton).toHaveAttribute('aria-label', '加载中…')
    expect(await skeleton.locator('.caomei-skeleton').count()).toBeGreaterThan(0)

    // 请求完成后骨架消失，列表出现
    await expect(page.locator('.caomei-data-table')).toBeVisible({ timeout: 15000 })
    await expect(skeleton).toHaveCount(0)
})
