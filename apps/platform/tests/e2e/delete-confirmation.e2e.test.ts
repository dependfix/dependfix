import { expect, test } from '@playwright/test'
import { E2E_ORIGIN, apiSignUp } from './helpers/auth.helper'
import { authedCookieHeader } from './helpers/auth-cookie.helper'
import { waitForHydration } from './helpers/hydration.helper'
import { findRepoRow } from './helpers/repo-row.helper'

/**
 * 删除类操作统一二次确认 e2e：
 * - 取消不触发 DELETE，确认才调用 API 并刷新列表；
 * - 危险主按钮样式；Esc / 遮罩可取消；Enter 不会误触确认；
 * - 提交中禁用防重复请求，失败保留对话框可重试。
 */

test.use({ storageState: 'tests/e2e/.auth/admin.json' })

test.describe('删除二次确认', () => {
    test('仓库删除：Esc / 取消 / 遮罩 / Enter 不删除，确认后才调用 DELETE 并刷新', async ({ page }) => {
        const stamp = Date.now()
        const owner = `repos-confirm-${stamp}`
        const cookieHeader = await authedCookieHeader(page)
        const created = await page.request.post('/api/repos', {
            headers: { cookie: cookieHeader, origin: E2E_ORIGIN },
            data: {
                owner,
                name: 'app',
                platform: 'github',
                packageManager: 'pnpm',
                defaultBranch: 'main',
                executorKind: 'container',
            },
        })
        expect(created.status()).toBe(200)

        const deleteCalls: string[] = []
        page.on('request', (request) => {
            if (request.method() === 'DELETE' && request.url().includes('/api/repos/')) {
                deleteCalls.push(request.url())
            }
        })

        await page.goto('/repos')
        await waitForHydration(page)
        const row = await findRepoRow(page, owner, 'app')
        const dialog = page.locator('.caomei-dialog__content')
        const openDelete = async () => {
            await row.locator('button[aria-label="删除"]').click()
            await expect(dialog).toBeVisible({ timeout: 15000 })
        }

        // 对话框内容与危险样式主按钮
        await openDelete()
        await expect(dialog).toContainText(`删除仓库 ${owner}/app？`)
        const roleDialog = page.getByRole('dialog', { name: `删除仓库 ${owner}/app？` })
        await expect(roleDialog).toBeVisible()
        await expect(roleDialog).toHaveAccessibleDescription(/扫描历史/)
        await expect(dialog).toContainText('不可恢复')
        await expect(dialog).toContainText('扫描历史')
        const confirmButton = dialog.getByRole('button', { name: '删除', exact: true })
        await expect(confirmButton).toHaveClass(/caomei-button--tone-danger/)
        await expect(dialog.getByRole('button', { name: '取消' })).toBeFocused()

        // Esc 取消
        await page.keyboard.press('Escape')
        await expect(dialog).toBeHidden({ timeout: 15000 })
        await expect(page.locator('.caomei-data-table')).toContainText(owner)

        // Enter 不直接确认（初始焦点显式落在取消按钮）
        await openDelete()
        await page.keyboard.press('Enter')
        await page.waitForTimeout(200)
        expect(deleteCalls).toHaveLength(0)
        await expect(page.locator('.caomei-data-table')).toContainText(owner)
        if (await dialog.isVisible()) {
            await dialog.getByRole('button', { name: '取消' }).click()
            await expect(dialog).toBeHidden({ timeout: 15000 })
        }

        // 取消按钮不删除
        await openDelete()
        await dialog.getByRole('button', { name: '取消' }).click()
        await expect(dialog).toBeHidden({ timeout: 15000 })
        await expect(page.locator('.caomei-data-table')).toContainText(owner)

        // 点击遮罩不删除
        await openDelete()
        await page.locator('.caomei-dialog__overlay').click({ position: { x: 5, y: 5 } })
        await expect(dialog).toBeHidden({ timeout: 15000 })
        await expect(page.locator('.caomei-data-table')).toContainText(owner)
        expect(deleteCalls).toHaveLength(0)

        // 确认后才调用 DELETE 并刷新
        await openDelete()
        await confirmButton.click()
        await expect(page.locator('.caomei-message--success')).toContainText('仓库已删除', { timeout: 15000 })
        await expect(page.locator('.caomei-data-table')).not.toContainText(owner, { timeout: 15000 })
        expect(deleteCalls).toHaveLength(1)
    })

    test('凭据删除：提交中禁用防重、失败保留对话框可重试、成功后关闭并刷新', async ({ page }) => {
        const stamp = Date.now()
        const name = `cred-confirm-${stamp}`
        const cookieHeader = await authedCookieHeader(page)
        const created = await page.request.post('/api/credentials', {
            headers: { cookie: cookieHeader, origin: E2E_ORIGIN },
            data: { name, type: 'classic-pat', token: `ghp_confirm_${stamp}` },
        })
        expect(created.status()).toBe(200)

        let deleteAttempts = 0
        await page.route('**/api/credentials/*', async (route) => {
            if (route.request().method() !== 'DELETE') {
                await route.continue()
                return
            }
            deleteAttempts += 1
            if (deleteAttempts === 1) {
                await new Promise((resolve) => setTimeout(resolve, 800))
                await route.fulfill({
                    status: 500,
                    contentType: 'application/json',
                    body: JSON.stringify({ message: '模拟删除失败' }),
                })
                return
            }
            await route.continue()
        })

        await page.goto('/credentials')
        await waitForHydration(page)
        const row = page.locator('.caomei-data-table__row', { hasText: name })
        await expect(row).toBeVisible({ timeout: 15000 })
        await row.locator('button[aria-label="删除"]').click()
        const dialog = page.locator('.caomei-dialog__content')
        await expect(dialog).toBeVisible({ timeout: 15000 })
        await expect(dialog).toContainText(`删除凭据「${name}」？`)

        const confirmButton = dialog.getByRole('button', { name: '删除', exact: true })
        const cancelButton = dialog.getByRole('button', { name: '取消' })
        await confirmButton.click()
        // 提交中：按钮禁用 / busy，且不能被 Esc 关闭或再次点击
        await expect(confirmButton).toBeDisabled({ timeout: 5000 })
        await expect(cancelButton).toBeDisabled()
        await page.keyboard.press('Escape')
        await expect(dialog).toBeVisible()
        expect(deleteAttempts).toBe(1)

        // 失败：保留对话框并在对话框内展示错误，列表行仍在
        await expect(dialog.getByRole('alert')).toContainText('删除失败：模拟删除失败', { timeout: 15000 })
        await expect(dialog).toBeVisible()
        await expect(row).toBeVisible()
        await expect(confirmButton).toBeEnabled({ timeout: 15000 })

        // 重试成功：关闭并刷新列表
        await confirmButton.click()
        await expect(page.locator('.caomei-message--success')).toContainText('凭据已删除', { timeout: 15000 })
        await expect(dialog).toBeHidden({ timeout: 15000 })
        await expect(page.locator('.caomei-data-table')).not.toContainText(name, { timeout: 15000 })
        expect(deleteAttempts).toBe(2)
        await page.unroute('**/api/credentials/*')
    })

    test('定时计划删除：取消不删除、确认后调用 DELETE 并刷新列表', async ({ page }) => {
        const stamp = Date.now()
        const name = `schedule-confirm-${stamp}`
        const cookieHeader = await authedCookieHeader(page)
        const created = await page.request.post('/api/schedules', {
            headers: { cookie: cookieHeader, origin: E2E_ORIGIN },
            data: {
                name,
                cron: '0 7 * * 6',
                selectorKind: 'all',
                mode: 'report-only',
                severityThreshold: 'high',
                enabled: false,
            },
        })
        expect(created.status()).toBe(200)

        const deleteCalls: string[] = []
        page.on('request', (request) => {
            if (request.method() === 'DELETE' && request.url().includes('/api/schedules/')) {
                deleteCalls.push(request.url())
            }
        })

        await page.goto('/schedules')
        await waitForHydration(page)
        const row = page.locator('.caomei-data-table__row', { hasText: name })
        await expect(row).toBeVisible({ timeout: 15000 })
        await row.locator('button[aria-label="删除"]').click()
        const dialog = page.locator('.caomei-dialog__content')
        await expect(dialog).toBeVisible({ timeout: 15000 })
        await expect(dialog).toContainText(`删除定时计划「${name}」？`)
        await expect(dialog).toContainText('不可恢复')

        await dialog.getByRole('button', { name: '取消' }).click()
        await expect(dialog).toBeHidden({ timeout: 15000 })
        await expect(row).toBeVisible()
        expect(deleteCalls).toHaveLength(0)

        await row.locator('button[aria-label="删除"]').click()
        await expect(dialog).toBeVisible({ timeout: 15000 })
        await dialog.getByRole('button', { name: '删除', exact: true }).click()
        await expect(page.locator('.caomei-message--success')).toContainText('定时计划已删除', { timeout: 15000 })
        await expect(page.locator('.caomei-data-table')).not.toContainText(name, { timeout: 15000 })
        expect(deleteCalls).toHaveLength(1)
    })

    test('用户删除：取消不删除、确认后调用 remove-user 并刷新列表', async ({ page, request }) => {
        const stamp = Date.now()
        const email = `e2e-confirm-${stamp}@dependfix.test`
        await apiSignUp(request, { email, password: 'E2eConfirm123', name: 'Confirm User' })

        let removeCalls = 0
        page.on('request', (received) => {
            if (received.method() === 'POST' && received.url().includes('/api/auth/admin/remove-user')) {
                removeCalls += 1
            }
        })

        await page.goto('/users')
        await waitForHydration(page)
        await page.locator('.users__search input').fill(email)
        const row = page.locator('.caomei-data-table__row', { hasText: email })
        await expect(row).toBeVisible({ timeout: 15000 })
        await row.locator('button[aria-label="删除"]').click()
        const dialog = page.locator('.caomei-dialog__content')
        await expect(dialog).toBeVisible({ timeout: 15000 })
        await expect(dialog).toContainText(`删除用户 ${email}？`)
        await expect(dialog).toContainText('会话')

        await dialog.getByRole('button', { name: '取消' }).click()
        await expect(dialog).toBeHidden({ timeout: 15000 })
        await expect(row).toBeVisible()
        expect(removeCalls).toBe(0)

        await row.locator('button[aria-label="删除"]').click()
        await expect(dialog).toBeVisible({ timeout: 15000 })
        await dialog.getByRole('button', { name: '删除', exact: true }).click()
        await expect(page.locator('.caomei-message--success')).toContainText(`已删除 ${email}`, { timeout: 15000 })
        await expect(page.locator('.caomei-data-table')).not.toContainText(email, { timeout: 15000 })
        expect(removeCalls).toBe(1)
    })
})
