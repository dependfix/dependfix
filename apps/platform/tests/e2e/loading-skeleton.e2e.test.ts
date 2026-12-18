import { expect, test } from '@playwright/test'
import { waitForHydration } from './helpers/hydration.helper'

/**
 * 加载态骨架：请求未返回时列表页显示结构化占位（CaomeiSkeleton），
 * 完成后切换到真实表格；不改请求与缓存策略。
 *
 * 本用例同时取证：light / dark / 390 元素级截图、骨架背景 token、切换期 CLS。
 */

test.use({ storageState: 'tests/e2e/.auth/admin.json' })

test('repos 加载中显示骨架并在完成后切换到表格', async ({ page }, testInfo) => {
    // 观察骨架 → 表格切换期间的布局偏移（CLS）
    await page.addInitScript(() => {
        const target = window as Window & { __cls?: number }
        target.__cls = 0
        new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
                const shift = entry as PerformanceEntry & { value?: number, hadRecentInput?: boolean }
                if (!shift.hadRecentInput) {
                    target.__cls = (target.__cls ?? 0) + (shift.value ?? 0)
                }
            }
        }).observe({ type: 'layout-shift', buffered: true })
    })

    // 延迟 /api/repos，稳定命中加载态
    await page.route('**/api/repos**', async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 3000))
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

    // 元素级截图：light / dark / 390
    await skeleton.screenshot({ path: testInfo.outputPath('skeleton-light.png') })

    await page.evaluate(() => document.documentElement.classList.add('dark'))
    await expect(page.locator('html')).toHaveClass(/\bdark\b/)
    await page.waitForTimeout(100)
    await skeleton.screenshot({ path: testInfo.outputPath('skeleton-dark.png') })

    await page.setViewportSize({ width: 390, height: 844 })
    await page.waitForTimeout(100)
    const box = await skeleton.boundingBox()
    expect(box).not.toBeNull()
    expect(box!.width).toBeLessThanOrEqual(390)
    await skeleton.screenshot({ path: testInfo.outputPath('skeleton-390.png') })

    // 请求完成后骨架消失，列表出现
    await expect(page.locator('.caomei-data-table')).toBeVisible({ timeout: 15000 })
    await expect(skeleton).toHaveCount(0)

    // 切换期布局偏移：CLS 观测（平台列表首次加载与骨架高度接近）
    const cls = await page.evaluate(() => (window as Window & { __cls?: number }).__cls ?? 0)
    await testInfo.attach('cls', { body: JSON.stringify({ cls }), contentType: 'application/json' })
    expect(cls).toBeLessThan(0.1)
})
