import fs from 'node:fs'
import path from 'node:path'
import { expect, test, type Locator } from '@playwright/test'
import { waitForHydration } from './helpers/hydration.helper'

/**
 * 文本语义 token 对比度守卫：亮 / 暗两态按实际 surface 计算，正文 ≥4.5；
 * 同时验证暗色首帧脚本在 hydration 前生效。
 */
test.use({ storageState: 'tests/e2e/.auth/admin.json' })

const contrastOf = (page: import('@playwright/test').Page, className: string, elevated = false, tag = 'span'): Promise<number> =>
    page.evaluate(({ name, onElevated, elementTag }) => {
        const parse = (color: string): [number, number, number, number] => {
            const matched = /rgba?\(([^)]+)\)/.exec(color)
            if (!matched) {
                return [0, 0, 0, 0]
            }
            const parts = (matched[1] ?? '').split(',').map(Number)
            return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0, parts.length > 3 ? (parts[3] ?? 1) : 1]
        }
        const luminance = ([r, g, b]: [number, number, number]): number => {
            const channel = (value: number): number => {
                const s = value / 255
                return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
            }
            return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
        }
        const blend = (fg: [number, number, number, number], bg: [number, number, number]): [number, number, number] => [
            fg[0] * fg[3] + bg[0] * (1 - fg[3]),
            fg[1] * fg[3] + bg[1] * (1 - fg[3]),
            fg[2] * fg[3] + bg[2] * (1 - fg[3]),
        ]
        const backgroundOf = (element: Element | null): [number, number, number] => {
            let current = element
            while (current) {
                const [r, g, b, a] = parse(getComputedStyle(current).backgroundColor)
                if (a > 0.05) {
                    return [r, g, b]
                }
                current = current.parentElement
            }
            return [255, 255, 255]
        }
        const wrapper = document.createElement('div')
        wrapper.style.cssText = `position:fixed;left:-9999px;top:0;${onElevated ? 'background:var(--caomei-color-bg-elevated)' : ''}`
        const sample = document.createElement(elementTag)
        sample.className = name
        if (elementTag === 'a') {
            sample.setAttribute('href', '#')
        }
        sample.textContent = 'X'
        wrapper.appendChild(sample)
        document.body.appendChild(wrapper)
        const [r, g, b, a] = parse(getComputedStyle(sample).color)
        const bg = backgroundOf(sample)
        const fg = a < 1 ? blend([r, g, b, a], bg) : [r, g, b]
        wrapper.remove()
        const bright = Math.max(luminance(fg as [number, number, number]), luminance(bg))
        const dark = Math.min(luminance(fg as [number, number, number]), luminance(bg))
        return (bright + 0.05) / (dark + 0.05)
    }, { name: className, onElevated: elevated, elementTag: tag })


const contrastOfLocator = (locator: Locator): Promise<number> => locator.evaluate((element) => {
    const parse = (color: string): [number, number, number, number] => {
        const matched = /rgba?\(([^)]+)\)/.exec(color)
        if (!matched) {
            return [0, 0, 0, 0]
        }
        const parts = (matched[1] ?? '').split(',').map(Number)
        return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0, parts.length > 3 ? (parts[3] ?? 1) : 1]
    }
    const channel = (value: number): number => {
        const s = value / 255
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
    }
    const luminance = ([r, g, b]: [number, number, number]): number => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
    const backgroundOf = (node: Element | null): [number, number, number] => {
        let current = node
        while (current) {
            const [r, g, b, a] = parse(getComputedStyle(current).backgroundColor)
            if (a > 0.05) {
                return [r, g, b]
            }
            current = current.parentElement
        }
        return [255, 255, 255]
    }
    const [r, g, b, a] = parse(getComputedStyle(element).color)
    const bg = backgroundOf(element)
    const fg: [number, number, number] = a < 1
        ? [r * a + bg[0] * (1 - a), g * a + bg[1] * (1 - a), b * a + bg[2] * (1 - a)]
        : [r, g, b]
    const bright = Math.max(luminance(fg), luminance(bg))
    const dark = Math.min(luminance(fg), luminance(bg))
    return (bright + 0.05) / (dark + 0.05)
})

const classes = ['text-muted', 'text-danger', 'text-success', 'text-warning']

test.describe('文本 token 对比度', () => {
    test.use({ viewport: { width: 1280, height: 900 } })

    test('亮色与暗色均达 AA', async ({ page }) => {
        await page.goto('/dashboard')
        await waitForHydration(page)
        for (const name of classes) {
            expect(await contrastOf(page, name), `light ${name}`).toBeGreaterThanOrEqual(4.5)
            expect(await contrastOf(page, name, true), `light elevated ${name}`).toBeGreaterThanOrEqual(4.5)
        }
        expect(await contrastOf(page, '', false, 'a'), 'light plain anchor').toBeGreaterThanOrEqual(4.5)
        expect(await contrastOf(page, 'platform__nav-link'), 'light nav').toBeGreaterThanOrEqual(4.5)
        expect(await contrastOf(page, 'platform__user')).toBeGreaterThanOrEqual(4.5)
        expect(await contrastOf(page, 'platform__nav-link--active')).toBeGreaterThanOrEqual(4.5)
        const hoverLight = page.locator('.platform__nav-link').filter({ hasText: '仓库' })
        await hoverLight.hover()
        expect(await contrastOfLocator(hoverLight), 'light nav hover').toBeGreaterThanOrEqual(4.5)

        await page.getByRole('button', { name: '切换暗色模式' }).click()
        await expect(page.locator('html')).toHaveClass(/dark/)
        // main.scss 的 body transition 会让切换初期取样失真：等背景稳定到 dark 再测
        await expect.poll(() => page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(15, 23, 42)')
        for (const name of classes) {
            expect(await contrastOf(page, name), `dark ${name}`).toBeGreaterThanOrEqual(4.5)
        }
        expect(await contrastOf(page, '', false, 'a'), 'dark plain anchor').toBeGreaterThanOrEqual(4.5)
        expect(await contrastOf(page, 'platform__nav-link'), 'dark nav').toBeGreaterThanOrEqual(4.5)
        expect(await contrastOf(page, 'platform__user')).toBeGreaterThanOrEqual(4.5)
        expect(await contrastOf(page, 'platform__nav-link--active')).toBeGreaterThanOrEqual(4.5)
        const hoverDark = page.locator('.platform__nav-link').filter({ hasText: '仓库' })
        await hoverDark.hover()
        expect(await contrastOfLocator(hoverDark), 'dark nav hover').toBeGreaterThanOrEqual(4.5)
        for (const name of classes) {
            expect(await contrastOf(page, name, true), `dark elevated ${name}`).toBeGreaterThanOrEqual(4.5)
        }

        const center = await page.evaluate(() => {
            const element = document.querySelector('.dashboard__chart-center-value')
            const style = getComputedStyle(element!)
            const background = getComputedStyle(document.querySelector('.dashboard__chart-canvas')!)
            return { color: style.color, background: background.backgroundColor }
        })
        expect(center.color).toBe('rgb(241, 245, 249)')
    })

    test('选择器家族选中项 token 覆盖（亮色）', async ({ page }) => {
        await page.goto('/schedules')
        await waitForHydration(page)
        await page.getByRole('button', { name: '新建计划' }).click()
        const dialog = page.locator('.caomei-dialog__content')
        await expect(dialog).toBeVisible({ timeout: 15000 })

        const tokens = await page.evaluate(() => {
            const style = getComputedStyle(document.documentElement)
            return ['select', 'multi-select', 'auto-complete', 'combobox']
                .map((name) => style.getPropertyValue(`--caomei-${name}-item-selected-color`).trim())
        })
        expect(tokens).toEqual(['#115e59', '#115e59', '#115e59', '#115e59'])

        await dialog.locator('#timezone').click()
        const panel = page.locator('.caomei-auto-complete__content')
        await expect(panel).toBeVisible({ timeout: 10000 })
        const option = panel.getByRole('option', { name: 'Asia/Shanghai' }).first()
        await option.click()
        await dialog.locator('#timezone').click()
        await expect(panel).toBeVisible({ timeout: 10000 })
        const selected = panel.getByRole('option', { name: 'Asia/Shanghai' }).first()
        await expect(selected).toHaveAttribute('aria-selected', 'true')
        await selected.hover()
        const color = await selected.evaluate((el) => getComputedStyle(el).color)
        expect(color).toBe('rgb(17, 94, 89)')
    })

    test('产物 CSS 无 .dark :scope 死规则', () => {
        const dir = '.output/public/_nuxt'
        const files = fs.readdirSync(dir).filter((file) => file.endsWith('.css'))
        const offenders = files.filter((file) => fs.readFileSync(path.join(dir, file), 'utf8').includes('.dark :scope'))
        expect(offenders).toEqual([])
    })

    test('暗色偏好在首帧脚本生效', async ({ page }) => {
        await page.addInitScript(() => localStorage.clear())
        await page.emulateMedia({ colorScheme: 'dark' })
        await page.goto('/dashboard', { waitUntil: 'domcontentloaded' })
        const className = await page.evaluate(() => document.documentElement.className)
        expect(className).toContain('dark')
        const scheme = await page.evaluate(() => document.documentElement.style.colorScheme)
        expect(scheme).toBe('dark')
    })
})
