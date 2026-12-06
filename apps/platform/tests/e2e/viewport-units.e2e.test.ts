import { expect, test } from '@playwright/test'
import { waitForHydration } from './helpers/hydration.helper'

/**
 * 移动端视口单位：
 * - `.platform` 用 `100dvh`（地址栏动态收起 / 展开不跳变），`100vh` 兜底；
 * - 认证页 `.auth` 首屏用 `100svh`（地址栏展开时内容仍完整可见），`100vh` 兜底；
 * - 390 / 320 下首屏容器高度与视口一致，关键元素不被裁切。
 *
 * 说明：headless Chromium 支持 dvh / svh，且三者解析值相同，`getComputedStyle().minHeight`
 * 无法区分单位；CSSOM 的 `cssText` 也会把同规则重复声明归一为最后一条。因此读取页面内联样式
 * 与同源样式表的**原始 CSS 文本**，按源码声明顺序断言「vh → dvh|svh」，计算高度只验证布局结果。
 */

test.use({ storageState: 'tests/e2e/.auth/admin.json' })

const viewports = [
    { width: 390, height: 844 },
    { width: 320, height: 568 },
] as const

/** 汇总页面内联样式与同源样式表链接的原始 CSS 文本（跨域样式表跳过）。 */
const collectCssText = async (page: import('@playwright/test').Page): Promise<string> => {
    const parts: string[] = await page.evaluate(() => [
        ...Array.from(document.querySelectorAll('style')).map((style) => style.textContent ?? ''),
    ])
    const hrefs: string[] = await page.evaluate(() => [
        ...Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')).map((link) => link.href),
    ])
    const origin = new URL(page.url()).origin
    for (const href of hrefs) {
        if (!href.startsWith(origin)) {
            continue
        }
        const response = await page.request.get(href)
        if (response.ok()) {
            parts.push(await response.text())
        }
    }
    return parts.join('\n')
}

for (const viewport of viewports) {
    test.describe(`视口 ${viewport.width}×${viewport.height}`, () => {
        test.use({ viewport: { width: viewport.width, height: viewport.height } })

        test('平台布局 min-height 使用 dvh 且保留 vh 兜底', async ({ page }) => {
            await page.goto('/dashboard')
            await waitForHydration(page)

            const platform = page.locator('.platform')
            await expect(platform).toBeVisible({ timeout: 15000 })

            const metrics = await platform.evaluate((el) => {
                const header = document.querySelector('.platform__header')?.getBoundingClientRect() ?? null
                return {
                    minHeight: getComputedStyle(el).minHeight,
                    innerHeight: window.innerHeight,
                    innerWidth: window.innerWidth,
                    scrollHeight: document.documentElement.scrollHeight,
                    scrollWidth: document.documentElement.scrollWidth,
                    header,
                }
            })
            expect(metrics.minHeight).toBe(`${metrics.innerHeight}px`)
            expect(metrics.scrollHeight).toBeGreaterThanOrEqual(metrics.innerHeight)
            // 页面级不横向溢出；页头完整落在首屏内（首屏不被裁切的最小判据）
            expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.innerWidth)
            expect(metrics.header).not.toBeNull()
            expect(metrics.header!.top).toBeGreaterThanOrEqual(0)
            expect(metrics.header!.bottom).toBeLessThanOrEqual(metrics.innerHeight)

            const css = await collectCssText(page)
            expect(css).toMatch(/\.platform\s*\{[^}]*min-height:\s*100vh/)
            expect(css).toMatch(/@supports\s*\(height:\s*100dvh\)\s*\{\s*\.platform\s*\{[^}]*min-height:\s*100dvh/)
        })

        test('认证页首屏 min-height 使用 svh 且保留 vh 兜底', async ({ page }) => {
            await page.goto('/login')
            await waitForHydration(page)

            const auth = page.locator('.auth')
            await expect(auth).toBeVisible({ timeout: 15000 })

            const metrics = await auth.evaluate((el) => ({
                minHeight: getComputedStyle(el).minHeight,
                innerHeight: window.innerHeight,
                innerWidth: window.innerWidth,
                scrollWidth: document.documentElement.scrollWidth,
            }))
            expect(metrics.minHeight).toBe(`${metrics.innerHeight}px`)
            expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.innerWidth)

            const css = await collectCssText(page)
            expect(css).toMatch(/\.auth\s*\{[^}]*min-height:\s*100vh/)
            expect(css).toMatch(/@supports\s*\(height:\s*100svh\)\s*\{\s*\.auth\s*\{[^}]*min-height:\s*100svh/)

            // 390 / 320 下登录卡片水平完整落在视口内、顶部不被裁切；纵向不足时由页面滚动承载
            const card = await page.locator('.auth__card').boundingBox()
            expect(card).not.toBeNull()
            expect(card!.y).toBeGreaterThanOrEqual(0)
            expect(card!.x).toBeGreaterThanOrEqual(0)
            expect(card!.x + card!.width).toBeLessThanOrEqual(viewport.width)
            const pageScrollHeight = await page.evaluate(() => document.documentElement.scrollHeight)
            expect(pageScrollHeight).toBeGreaterThanOrEqual(card!.y + card!.height)
        })
    })
}
