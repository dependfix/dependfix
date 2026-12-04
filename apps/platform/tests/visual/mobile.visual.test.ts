import { expect, test } from '@playwright/test'
import { waitForHydration } from '../e2e/helpers/hydration.helper'
import { applyTheme, expectLocatorScreenshot, expectPageScreenshot, expectThemeApplied, waitForVisualStable } from './helpers/visual'

/**
 * 390 移动端视觉基线：header（明暗）+ alerts / repos / settings 三个代表页。
 * 与 1440 基线互补；本文件显式设置 390 视口，不扩展现有 1440 用例矩阵。
 */
test.use({ viewport: { width: 390, height: 844 } })

for (const theme of ['light', 'dark'] as const) {
    test(`390 header（${theme}）`, async ({ page }) => {
        await applyTheme(page, theme)
        await page.goto('/dashboard')
        await waitForHydration(page)
        await expectThemeApplied(page, theme)
        await waitForVisualStable(page)
        await expectLocatorScreenshot(page.locator('.platform__header'), `mobile-header-${theme}.png`)
    })

    test(`390 alerts（${theme}）`, async ({ page }) => {
        await applyTheme(page, theme)
        await page.goto('/alerts')
        await waitForHydration(page)
        await expect(page.locator('.caomei-data-table')).toBeVisible({ timeout: 15000 })
        await expectThemeApplied(page, theme)
        await waitForVisualStable(page)
        await expectPageScreenshot(page, `mobile-alerts-${theme}.png`)
    })

    test(`390 repos（${theme}）`, async ({ page }) => {
        await applyTheme(page, theme)
        await page.goto('/repos')
        await waitForHydration(page)
        await expect(page.locator('.caomei-data-table')).toBeVisible({ timeout: 15000 })
        await expectThemeApplied(page, theme)
        await waitForVisualStable(page)
        await expectPageScreenshot(page, `mobile-repos-${theme}.png`)
    })

    test(`390 settings（${theme}）`, async ({ page }) => {
        await applyTheme(page, theme)
        await page.goto('/settings')
        await waitForHydration(page)
        await expectThemeApplied(page, theme)
        await waitForVisualStable(page)
        await expectPageScreenshot(page, `mobile-settings-${theme}.png`)
    })
}
