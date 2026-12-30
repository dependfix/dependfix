import { expect, test, type Page } from '@playwright/test'
import { waitForHydration } from './helpers/hydration.helper'

test.use({ storageState: 'tests/e2e/.auth/admin.json' })

let seedCounter = 0

async function seedWaiverFixtures(page: Page, summaryExtra: Record<string, unknown> = {}) {
    seedCounter += 1
    const stamp = `${Date.now()}-${seedCounter}`
    const owner = `e2e-waiver-${stamp}`
    const name = 'app'
    const packageWaived = `domutils-waiver-${stamp}`
    const packageObserved = `codeql-observed-${stamp}`
    const created = await page.request.post('/api/e2e/fixtures', {
        data: {
            repos: [{ owner, name }],
            scanRuns: [{
                repositoryOwner: owner,
                repositoryName: name,
                mode: 'report-only',
                status: 'completed',
                summary: {
                    alertsFound: 2,
                    alertsFixed: 0,
                    alertsUnfixed: 2,
                    waiverMode: 'report',
                    alertsWaived: 1,
                    observedAlerts: 1,
                    observedOutOfScope: 1,
                    ...summaryExtra,
                },
            }],
            scanResults: [
                {
                    scanRunIndex: 0,
                    upstreamId: `dependabot:waived-${stamp}`,
                    source: 'dependabot',
                    severity: 'high',
                    packageName: packageWaived,
                    manifestPath: 'pnpm-lock.yaml',
                    ruleId: 'GHSA-42h4-gpjh-8xhf',
                    summary: 'waived fixture',
                    fixStatus: 'pending',
                    disposition: 'waived',
                    waiverId: 'waiver-domutils-2026',
                    waiverCategory: 'mitigated',
                    waiverExpiresAt: '2027-05-01',
                    waiverReviewDue: true,
                },
                {
                    scanRunIndex: 0,
                    upstreamId: `code-scanning:observed-${stamp}`,
                    source: 'code-scanning',
                    severity: 'high',
                    packageName: packageObserved,
                    manifestPath: 'tests/helpers/a.test.ts',
                    ruleId: 'js/bad-tag-filter',
                    summary: 'observed fixture',
                    fixStatus: 'pending',
                    disposition: 'observed',
                    observedBasis: ['tests-prefix', 'test-filename'],
                    observedReason: 'test-only observe（非豁免）',
                },
            ],
        },
    })
    expect(created.status()).toBe(200)
    const body = await created.json() as { scanRuns: { id: string }[] }
    return { packageWaived, packageObserved, runId: body.scanRuns[0]!.id }
}

async function switchRawList(page: Page, label = '原始列表') {
    await page.locator('#view-mode').click()
    await page.locator('.caomei-select__content .caomei-select__item').filter({ hasText: label }).click()
}

test.describe('alerts / run 详情豁免展示', () => {
    test('list, sidebar and run detail show waived/observed fields with no page overflow', async ({ page }) => {
        const { packageWaived } = await seedWaiverFixtures(page)
        await page.goto('/alerts')
        await waitForHydration(page)
        await switchRawList(page)
        const row = page.locator('.caomei-data-table__row').filter({ hasText: packageWaived }).first()
        await expect(row).toBeVisible({ timeout: 15000 })
        await expect(row).toContainText('已豁免')
        await expect(row).toContainText('waiver-domutils-2026')
        const observedRow = page.locator('.caomei-data-table__row').filter({ hasText: 'codeql-observed-' }).first()
        await expect(observedRow).toContainText('范围外观察')

        // 多视口页面级无横向溢出（宽表由容器内部滚动；覆盖 320/390/768/1024/1440）
        for (const width of [320, 390, 768, 1024, 1440]) {
            await page.setViewportSize({ width, height: 900 })
            await page.waitForTimeout(100)
            const overflow = await page.evaluate(() => ({
                scrollWidth: document.documentElement.scrollWidth,
                clientWidth: document.documentElement.clientWidth,
            }))
            expect(overflow.scrollWidth, `viewport ${width}px`).toBeLessThanOrEqual(overflow.clientWidth)
        }

        await row.locator('button[aria-label="详情"]').click()
        const drawer = page.locator('.caomei-drawer__content')
        await expect(drawer).toBeVisible({ timeout: 15000 })
        await expect(drawer.locator('.alerts-sidebar-waiver')).toContainText('已豁免')
        await expect(drawer.locator('.alerts-sidebar-waiver')).toContainText('waiver-domutils-2026')
        await expect(drawer.locator('.alerts-sidebar-waiver')).toContainText('mitigated')
        await expect(drawer.locator('.alerts-sidebar-waiver')).toContainText('2027-05-01')
        await expect(drawer.locator('.alerts-sidebar-waiver')).toContainText('复审到期')

        await drawer.locator('button[aria-label="详情"]').click()
        const runDialog = page.locator('.caomei-dialog__content')
        await expect(runDialog).toBeVisible({ timeout: 15000 })
        await expect(runDialog).toContainText('豁免 / 观察')
        await expect(runDialog).toContainText('waiver-domutils-2026')
        // 结果行包含 observed fixture（同 run 两条结果）
        await expect(runDialog).toContainText('范围外观察')

        // 移动端：页面本身不得出现横向溢出（宽表由表格容器内部滚动）
        await page.setViewportSize({ width: 390, height: 844 })
        await page.waitForTimeout(300)
        const overflow = await page.evaluate(() => ({
            scrollWidth: document.documentElement.scrollWidth,
            clientWidth: document.documentElement.clientWidth,
        }))
        expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth)
    })

    test('dark theme keeps waiver card readable', async ({ page, context }) => {
        await context.addInitScript(() => localStorage.setItem('dependfix-color-mode', 'dark'))
        const { packageWaived } = await seedWaiverFixtures(page)
        await page.goto('/alerts')
        await waitForHydration(page)
        await expect(page.locator('html')).toHaveClass(/dark/, { timeout: 5000 })
        await switchRawList(page)
        const row = page.locator('.caomei-data-table__row').filter({ hasText: packageWaived }).first()
        await row.locator('button[aria-label="详情"]').click()
        const drawer = page.locator('.caomei-drawer__content')
        await expect(drawer).toBeVisible({ timeout: 15000 })
        const card = drawer.locator('.alerts-sidebar-waiver')
        await expect(card).toContainText('已豁免')
        await expect(card).toContainText('waiver-domutils-2026')
        const colors = await card.evaluate((element) => {
            const style = getComputedStyle(element)
            return { background: style.backgroundColor, color: style.color }
        })
        expect(colors.background).not.toBe('rgba(0, 0, 0, 0)')
        expect(colors.background).not.toBe(colors.color)
    })

    test('en-US locale renders waiver labels', async ({ page }) => {
        const { packageWaived } = await seedWaiverFixtures(page)
        await page.goto('/en/alerts')
        await waitForHydration(page)
        await switchRawList(page, 'Flat List')
        const row = page.locator('.caomei-data-table__row').filter({ hasText: packageWaived }).first()
        await expect(row).toBeVisible({ timeout: 15000 })
        await expect(row).toContainText('Waived')
        await expect(page.locator('.caomei-data-table')).toContainText('Observed (out of scope)')
    })
})
