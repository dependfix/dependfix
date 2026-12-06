import { expect, test } from '@playwright/test'
import { waitForHydration } from './helpers/hydration.helper'

/**
 * 表格可读性：
 * - 数字列（出现次数 / 首末发现 / 批量进度与告警数）右对齐且使用等宽数字；
 * - 宽表在窄视口显示左右边缘渐变，滚到对应端点后该侧消失。
 */

test.use({ storageState: 'tests/e2e/.auth/admin.json' })

const seedRun = async (page: import('@playwright/test').Page, owner: string): Promise<void> => {
    const cookies = (await page.context().cookies()).map((cookie) => `${cookie.name}=${cookie.value}`).join('; ')
    const created = await page.request.post('/api/repos', {
        headers: { cookie: cookies },
        data: { owner, name: 'app', defaultBranch: 'main', packageManager: 'pnpm', executorKind: 'container' },
    })
    expect(created.status()).toBe(200)
    const { id } = (await created.json()) as { id: string }
    await page.request.post(`/api/repos/${id}/scan`, {
        headers: { cookie: cookies },
        data: { mode: 'report-only', severityThreshold: 'high' },
    })
}

test.describe('数字列对齐与等宽数字', () => {
    test('alerts 出现次数 / 首次发现 / 最近发现列右对齐且 tabular-nums', async ({ page }) => {
        await page.goto('/alerts')
        await waitForHydration(page)

        // 默认视图按包分组（组头没有数据单元格）；切换到原始列表后断言数字列单元格
        await page.locator('#view-mode').click()
        await page.locator('.caomei-select__content .caomei-select__item').filter({ hasText: '原始列表' }).click()

        const table = page.locator('.alerts__table .caomei-data-table')
        await expect(table).toBeVisible({ timeout: 15000 })
        await expect(table.locator('td.alerts__num').first()).toBeVisible({ timeout: 15000 })

        for (const header of ['出现次数', '首次发现', '最近发现']) {
            const th = table.locator('th').filter({ hasText: header }).first()
            await expect(th).toBeVisible()
            const headerStyle = await th.evaluate((el) => ({
                textAlign: getComputedStyle(el).textAlign,
                numeric: getComputedStyle(el).fontVariantNumeric,
            }))
            expect(headerStyle.textAlign).toBe('right')
            expect(headerStyle.numeric).toContain('tabular-nums')
        }

        const bodyCells = table.locator('td.alerts__num')
        expect(await bodyCells.count()).toBeGreaterThan(0)
        const bodyStyle = await bodyCells.first().evaluate((el) => ({
            textAlign: getComputedStyle(el).textAlign,
            numeric: getComputedStyle(el).fontVariantNumeric,
        }))
        expect(bodyStyle.textAlign).toBe('right')
        expect(bodyStyle.numeric).toContain('tabular-nums')
    })

    test('scans 告警数与已修复列右对齐且 tabular-nums', async ({ page }) => {
        const owner = `e2e-table-readability-${Date.now()}`
        await seedRun(page, owner)

        await page.goto('/scans')
        await waitForHydration(page)
        const table = page.locator('.scans__run-list .caomei-data-table')
        await expect(table).toBeVisible({ timeout: 15000 })
        const numericHeaders = table.locator('th.scans__num')
        expect(await numericHeaders.count()).toBe(2)
        const headerStyle = await numericHeaders.first().evaluate((el) => ({
            textAlign: getComputedStyle(el).textAlign,
            numeric: getComputedStyle(el).fontVariantNumeric,
        }))
        expect(headerStyle.textAlign).toBe('right')
        expect(headerStyle.numeric).toContain('tabular-nums')

        // 至少一条数据行（seedRun 已创建）出现数字单元格
        await expect(table.locator('td.scans__num').first()).toBeVisible({ timeout: 15000 })
        const bodyStyle = await table.locator('td.scans__num').first().evaluate((el) => ({
            textAlign: getComputedStyle(el).textAlign,
            numeric: getComputedStyle(el).fontVariantNumeric,
        }))
        expect(bodyStyle.textAlign).toBe('right')
        expect(bodyStyle.numeric).toContain('tabular-nums')
    })

    test('dashboard 统计值使用 tabular-nums', async ({ page }) => {
        await page.goto('/dashboard')
        await waitForHydration(page)
        const values = page.locator('.dashboard__stat-value')
        await expect(values.first()).toBeVisible({ timeout: 15000 })
        const numeric = await values.first().evaluate((el) => getComputedStyle(el).fontVariantNumeric)
        expect(numeric).toContain('tabular-nums')
    })
})

test.describe('宽表横向滚动提示', () => {
    test.use({ viewport: { width: 390, height: 844 } })

    test('仅在溢出时显示，滚到端点后对应侧消失', async ({ page }) => {
        const owner = `e2e-table-scroll-${Date.now()}`
        await seedRun(page, owner)

        await page.goto('/scans')
        await waitForHydration(page)

        const hint = page.locator('.scans__run-list .table-scroll-hint')
        await expect(hint).toBeVisible({ timeout: 15000 })
        const scroller = hint.locator('.caomei-data-table')
        await expect(scroller).toBeVisible()

        const overflow = await scroller.evaluate((el) => el.scrollWidth - el.clientWidth)
        expect(overflow).toBeGreaterThan(1)

        // 告警数 / 已修复列同样右对齐并使用等宽数字
        for (const header of ['告警数', '已修复']) {
            const th = scroller.locator('th').filter({ hasText: header }).first()
            await expect(th).toBeVisible()
            expect(await th.evaluate((el) => getComputedStyle(el).textAlign)).toBe('right')
            expect(await th.evaluate((el) => getComputedStyle(el).fontVariantNumeric)).toContain('tabular-nums')
        }
        expect(await scroller.locator('td.scans__num').count()).toBeGreaterThan(0)

        const startEdge = hint.locator('.table-scroll-hint__edge--start')
        const endEdge = hint.locator('.table-scroll-hint__edge--end')
        // 初始在最左：右侧提示可见、左侧隐藏
        await expect(endEdge).toBeVisible()
        await expect(startEdge).toBeHidden()

        // 渐变止于分页器上沿：不覆盖每页条数选择器
        const paginator = hint.locator('.caomei-paginator')
        await expect(paginator).toBeVisible()
        const edgeBox = await endEdge.boundingBox()
        const paginatorBox = await paginator.boundingBox()
        expect(edgeBox).not.toBeNull()
        expect(paginatorBox).not.toBeNull()
        expect(edgeBox!.y + edgeBox!.height).toBeLessThanOrEqual(paginatorBox!.y + 1)

        // 滚到最右：左侧提示出现、右侧消失
        await scroller.evaluate((el) => {
            el.scrollLeft = el.scrollWidth
        })
        await expect(startEdge).toBeVisible()
        await expect(endEdge).toBeHidden()

        // 回到最左：右侧提示恢复
        await scroller.evaluate((el) => {
            el.scrollLeft = 0
        })
        await expect(endEdge).toBeVisible()
        await expect(startEdge).toBeHidden()
    })
})
