import fs from 'node:fs'
import path from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { waitForHydration } from './helpers/hydration.helper'

/**
 * 浮层响应式：390 视口下代表弹窗 / 抽屉完整落在视口内；1280 下按变量值展开；
 * 源码侧禁止 inline width，并逐文件核对 CSS 变量与宽度值映射。
 */
test.use({ storageState: 'tests/e2e/.auth/admin.json', viewport: { width: 390, height: 844 } })

async function expectInViewport(locator: Locator, label: string): Promise<void> {
    const viewport = await locator.page().evaluate(() => window.innerWidth)
    // 弹窗 / 抽屉有入场动画：轮询到左右边界稳定进入视口
    await expect.poll(async () => {
        const box = await locator.boundingBox()
        return box ? Math.round(box.x) : null
    }, { timeout: 4000, message: `${label} 未渲染` }).not.toBeNull()
    await expect.poll(async () => {
        const box = await locator.boundingBox()
        return box ? Math.round(box.x + box.width) : Number.POSITIVE_INFINITY
    }, { timeout: 4000, message: `${label} 右侧越界` }).toBeLessThanOrEqual(viewport)
    const box = await locator.boundingBox()
    expect(box!.x, `${label} 左侧越界`).toBeGreaterThanOrEqual(0)
}

async function openAndCheck(page: Page, trigger: Locator, layer: Locator, label: string): Promise<void> {
    await trigger.click()
    await expect(layer).toBeVisible()
    await expectInViewport(layer, label)
    const footerButton = page.locator('.caomei-dialog__footer button').last()
    if (await footerButton.count() > 0) {
        await expect(footerButton).toBeEnabled()
    }
    await page.keyboard.press('Escape')
    await expect(layer).toBeHidden()
}

test('390 视口浮层不越界', async ({ page }) => {
    await page.goto('/repos')
    await waitForHydration(page)
    const dialog = page.locator('.caomei-dialog__content')
    await openAndCheck(page, page.getByRole('button', { name: '批量导入' }), dialog, '导入仓库弹窗')
    await openAndCheck(page, page.getByRole('button', { name: '添加仓库' }), dialog, '仓库表单弹窗')

    await page.goto('/api-keys')
    await waitForHydration(page)
    await openAndCheck(page, page.getByRole('button', { name: '创建密钥' }), dialog, 'API 密钥弹窗')

    await page.goto('/credentials')
    await waitForHydration(page)
    await openAndCheck(page, page.getByRole('button', { name: '添加凭据' }), dialog, '凭据弹窗')

    await page.goto('/schedules')
    await waitForHydration(page)
    await openAndCheck(page, page.getByRole('button', { name: '新建计划' }), dialog, '定时计划弹窗')

    await page.goto('/alerts')
    await waitForHydration(page)
    await page.locator('.caomei-data-table__row-group-toggle[aria-expanded="false"]').first().click()
    const details = page.getByRole('button', { name: '详情' }).first()
    await expect(details).toBeVisible()
    await openAndCheck(page, details, page.locator('.caomei-drawer__content'), '运行抽屉')
})

test('1280 下渲染宽度按变量值展开', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/repos')
    await waitForHydration(page)
    await page.getByRole('button', { name: '批量导入' }).click()
    const dialog = page.locator('.caomei-dialog__content')
    await expect(dialog).toBeVisible()
    await expect.poll(async () => Math.round((await dialog.boundingBox())!.width)).toBe(760)
})

test('浮层变量映射完整且无 inline width', () => {
    const root = 'app'
    const files = fs.readdirSync(root, { recursive: true })
        .filter((file): file is string => typeof file === 'string' && file.endsWith('.vue'))
    const offenders: string[] = []
    for (const file of files) {
        const source = fs.readFileSync(path.join(root, file), 'utf8')
        if (!/Caomei(Dialog|Drawer)/.test(source)) {
            continue
        }
        // 禁止任何 style 内的 width（含引号键 / minWidth / 混合对象 / 静态 style）
        if (/style="[^"]*(?<![-\w])(?:minWidth|maxWidth|width)\s*:/.test(source)) {
            offenders.push(file)
        }
    }
    expect(offenders, '浮层应使用 --caomei-dialog-width / --caomei-drawer-size').toEqual([])

    const expected: [string, string, string, number][] = [
        ['components/import-repos-dialog.vue', '--caomei-dialog-width', '760px', 1],
        ['components/repo-form-dialog.vue', '--caomei-dialog-width', '520px', 1],
        ['components/repo-batch-scan-dialog.vue', '--caomei-dialog-width', '480px', 1],
        ['components/scan-config-dialog.vue', '--caomei-dialog-width', '480px', 1],
        ['components/alert-run-sidebar.vue', '--caomei-drawer-size', '560px', 1],
        ['pages/credentials.vue', '--caomei-dialog-width', '480px', 1],
        ['pages/schedules.vue', '--caomei-dialog-width', '560px', 1],
        ['pages/api-keys.vue', '--caomei-dialog-width', '440px', 2],
        ['pages/api-keys.vue', '--caomei-dialog-width', '520px', 1],
        ['pages/repos/[id]/runs.vue', '--caomei-dialog-width', '720px', 1],
    ]
    for (const [file, variable, width, count] of expected) {
        const source = fs.readFileSync(path.join(root, file), 'utf8')
        const token = `'${variable}': '${width}'`
        expect(source.split(token).length - 1, `${file} 缺少 ${token}`).toBeGreaterThanOrEqual(count)
    }
})

test('仪表板 1440 → 1024 缩放不溢出且图表收缩', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/dashboard')
    await waitForHydration(page)
    await page.waitForTimeout(800)
    await page.setViewportSize({ width: 1024, height: 900 })
    await expect.poll(
        () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
        { timeout: 5000 },
    ).toBeLessThanOrEqual(0)
    const columns = await page.evaluate(() => {
        const grid = document.querySelector('.dashboard__charts-grid')
        return grid ? getComputedStyle(grid).gridTemplateColumns : ''
    })
    const tracks = columns.split(' ').map((value) => Number.parseFloat(value)).filter(Number.isFinite)
    expect(tracks.length).toBeGreaterThan(0)
    expect(Math.max(...tracks)).toBeLessThanOrEqual(1024)
})
