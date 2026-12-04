import { expect, test, type Page } from '@playwright/test'
import { waitForHydration } from './helpers/hydration.helper'

/**
 * 组件可访问性与 i18n 细节：真实控件命中区 ≥24、搜索框可访问名、en-US 表头不截断。
 */
test.use({ storageState: 'tests/e2e/.auth/admin.json', viewport: { width: 1440, height: 900 } })

const pseudoSize = (page: Page, selector: string): Promise<{ width: number, height: number }> =>
    page.evaluate((sel) => {
        const element = document.querySelector(sel)
        if (!element) {
            return { width: 0, height: 0 }
        }
        const after = getComputedStyle(element, '::after')
        return { width: Number.parseFloat(after.width), height: Number.parseFloat(after.height) }
    }, selector)

const expectHitTarget = async (page: Page, selector: string, label: string): Promise<void> => {
    await expect(page.locator(selector).first(), `${label} 真实元素缺失`).toBeVisible()
    const size = await pseudoSize(page, selector)
    expect(size.width, label).toBeGreaterThanOrEqual(24)
    expect(size.height, label).toBeGreaterThanOrEqual(24)
}

test('小控件真实命中区达到 24px', async ({ page }) => {
    await page.goto('/alerts')
    await waitForHydration(page)
    await expectHitTarget(page, '.caomei-data-table__row-group-toggle', '分组展开')
    const edgesHit = await page.evaluate(() => {
        const element = document.querySelector('.caomei-data-table__row-group-toggle')
        if (!element) {
            return false
        }
        const rect = element.getBoundingClientRect()
        return [[-5, -5], [5, -5], [-5, 5], [5, 5]].every(([dx, dy]) => {
            const hit = document.elementFromPoint(rect.left + dx!, rect.top + dy!)
            return hit ? element.contains(hit) || hit === element : false
        })
    })
    expect(edgesHit, '伪元素命中区被裁剪').toBe(true)

    await page.goto('/settings')
    await waitForHydration(page)
    await expectHitTarget(page, '.caomei-password__toggle', '密码显示')

    await page.request.post('/api/e2e/fixtures', {
        data: {
            repos: [{ owner: 'foo', name: 'bar' }],
            prChecks: [{
                repositoryOwner: 'foo',
                repositoryName: 'bar',
                prNumber: 999,
                headSha: '9'.repeat(40),
                authorLogin: 'dependfix[bot]',
                conclusion: 'failure',
                detailsUrl: 'https://github.com/foo/bar/pull/999',
                lastPolledAt: '2026-08-01T00:00:00.000Z',
            }],
        },
    })
    await page.goto('/pr-checks')
    await waitForHydration(page)
    await expectHitTarget(page, '.caomei-data-table__row-expander', '行展开')
    await expectHitTarget(page, '.pr-checks__pr-link', 'PR 链接')
})

test('用户搜索框有可访问名', async ({ page }) => {
    await page.goto('/users')
    await waitForHydration(page)
    await expect(page.getByRole('textbox', { name: '搜索邮箱 / 姓名' })).toBeVisible()
})

for (const width of [1440, 390]) {
    test.describe(`en-US Credential 表头 ${width}px`, () => {
        test.use({ viewport: { width, height: 900 } })

        test('不截断且无页面级横向滚动', async ({ page }) => {
            await page.goto('/en/repos')
            await waitForHydration(page)
            const header = page.locator('th').filter({ hasText: 'Credential' }).first()
            const truncated = await header.evaluate((element) => {
                const text = element.querySelector('.caomei-data-table__text--truncate') ?? element
                return { scrollWidth: text.scrollWidth, clientWidth: text.clientWidth, title: text.getAttribute('title') }
            })
            expect(truncated.scrollWidth <= truncated.clientWidth || Boolean(truncated.title), 'Credential 表头截断').toBe(true)
            expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
        })
    })
}
