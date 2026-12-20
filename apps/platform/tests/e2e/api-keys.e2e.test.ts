import { expect, test } from '@playwright/test'
import { unauthenticatedApiContext } from './helpers/unauthenticated-api.helper'
import { waitForHydration } from './helpers/hydration.helper'
import { seedCustomFixtures } from './helpers/fixtures.helper'

/**
 * v1 API key 端到端：创建（一次性明文）→ 无 Cookie 的 Bearer 访问 → 列表只出前缀 → 吊销立即失效。
 */
test.use({ storageState: 'tests/e2e/.auth/admin.json' })

/** e2e 库跨轮次持久：每组织 key 上限 10 把，创建类用例前先清空（只用于测试库） */
const clearApiKeys = async (request: { get: (url: string) => Promise<any>, delete: (url: string) => Promise<any> }): Promise<void> => {
    const listed = await request.get('/api/v1/keys')
    const body = await listed.json() as { items: { id: string }[] }
    for (const item of body.items) {
        await request.delete(`/api/v1/keys/${item.id}`)
    }
}

test.describe('/api/v1/keys 与 API key 鉴权', () => {
    test('创建 / 使用 / 列表 / 吊销闭环', async ({ page, browser }) => {
        await clearApiKeys(page.request)
        const name = `e2e-key-${Date.now()}`
        const created = await page.request.post('/api/v1/keys', { data: { name } })
        expect(created.status()).toBe(200)
        const keyBody = await created.json() as {
            id: string
            key: string
            prefix: string
            expiresAt: string
        }
        expect(keyBody.key.startsWith('dfk_')).toBe(true)
        expect(keyBody.prefix).toBe('dfk_')
        const ttlDays = (Date.parse(keyBody.expiresAt) - Date.now()) / (24 * 60 * 60 * 1000)
        expect(ttlDays).toBeGreaterThan(89)
        expect(ttlDays).toBeLessThan(91)

        const keyContext = await browser.newContext({ storageState: { cookies: [], origins: [] } })
        try {
            // 无会话，仅 Bearer：可访问只读端点
            const repos = await keyContext.request.get('/api/v1/repos?pageSize=1', {
                headers: { authorization: `Bearer ${keyBody.key}` },
            })
            expect(repos.status()).toBe(200)
            const runs = await keyContext.request.get('/api/v1/runs?pageSize=1', {
                headers: { authorization: `Bearer ${keyBody.key}` },
            })
            expect(runs.status()).toBe(200)
            expect(runs.headers()['access-control-allow-origin']).toBeUndefined()
            for (const path of ['/api/v1/alerts?pageSize=1', '/api/v1/pr-checks?pageSize=1', '/api/v1/dashboard/stats']) {
                const response = await keyContext.request.get(path, { headers: { authorization: `Bearer ${keyBody.key}` } })
                expect(response.status(), path).toBe(200)
            }

            // 无效 key → 401
            const invalid = await keyContext.request.get('/api/v1/repos', {
                headers: { authorization: 'Bearer dfk_not-a-real-key' },
            })
            expect(invalid.status()).toBe(401)
        } finally {
            await keyContext.close()
        }

        // 列表只出前缀 / 元数据，不返回明文
        const listed = await page.request.get('/api/v1/keys')
        expect(listed.status()).toBe(200)
        const listBody = await listed.json() as { items: Record<string, unknown>[] }
        const row = listBody.items.find((item) => item.id === keyBody.id)
        expect(row).toBeTruthy()
        expect(row).not.toHaveProperty('key')
        expect(row!.prefix).toBe('dfk_')

        // 吊销后立即失效
        const deleted = await page.request.delete(`/api/v1/keys/${keyBody.id}`)
        expect(deleted.status()).toBe(200)
        const revokedContext = await browser.newContext({ storageState: { cookies: [], origins: [] } })
        try {
            const revoked = await revokedContext.request.get('/api/v1/repos', {
                headers: { authorization: `Bearer ${keyBody.key}` },
            })
            expect(revoked.status()).toBe(401)
        } finally {
            await revokedContext.close()
        }
    })

    test('轮换：新 key 可用、旧 key 在宽限期内仍可用、0 天宽限立即失效', async ({ page, browser }) => {
        await clearApiKeys(page.request)
        const name = `e2e-rotate-${Date.now()}`
        const created = await page.request.post('/api/v1/keys', { data: { name } })
        expect(created.status()).toBe(200)
        const oldKey = await created.json() as { id: string, key: string }

        // 默认 7 天宽限：旧 key 仍可用
        const rotated = await page.request.post(`/api/v1/keys/${oldKey.id}/rotate`, { data: {} })
        expect(rotated.status()).toBe(200)
        const rotatedBody = await rotated.json() as { id: string, key: string, rotatedFrom: string, graceEndsAt: string }
        expect(rotatedBody.id).not.toBe(oldKey.id)
        expect(rotatedBody.key.startsWith('dfk_')).toBe(true)
        expect(rotatedBody.rotatedFrom).toBe(oldKey.id)
        expect(Date.parse(rotatedBody.graceEndsAt) - Date.now()).toBeGreaterThan(6 * 24 * 60 * 60 * 1000)

        const graceContext = await browser.newContext({ storageState: { cookies: [], origins: [] } })
        try {
            const oldDuringGrace = await graceContext.request.get('/api/v1/repos?pageSize=1', {
                headers: { authorization: `Bearer ${oldKey.key}` },
            })
            expect(oldDuringGrace.status()).toBe(200)
            const fresh = await graceContext.request.get('/api/v1/repos?pageSize=1', {
                headers: { authorization: `Bearer ${rotatedBody.key}` },
            })
            expect(fresh.status()).toBe(200)
        } finally {
            await graceContext.close()
        }

        // 0 天宽限：轮换后旧 key 立即 401
        const created2 = await page.request.post('/api/v1/keys', { data: { name: `${name}-2` } })
        const oldKey2 = await created2.json() as { id: string, key: string }
        const rotated2 = await page.request.post(`/api/v1/keys/${oldKey2.id}/rotate`, { data: { gracePeriodDays: 0 } })
        expect(rotated2.status()).toBe(200)
        const immediateContext = await browser.newContext({ storageState: { cookies: [], origins: [] } })
        try {
            const oldAfterCutover = await immediateContext.request.get('/api/v1/repos?pageSize=1', {
                headers: { authorization: `Bearer ${oldKey2.key}` },
            })
            expect(oldAfterCutover.status()).toBe(401)
        } finally {
            await immediateContext.close()
        }

        // 列表呈现轮换关系与宽限期
        const listed = await page.request.get('/api/v1/keys')
        const listBody = await listed.json() as { items: Record<string, unknown>[] }
        const oldRow = listBody.items.find((item) => item.id === oldKey.id)
        expect(typeof oldRow?.graceEndsAt).toBe('string')
        const newRow = listBody.items.find((item) => item.id === rotatedBody.id)
        expect(newRow?.rotatedFrom).toBe(oldKey.id)
    })

    test('viewer 无 key 管理权限', async ({ browser }) => {
        const viewerContext = await browser.newContext({ storageState: 'tests/e2e/.auth/viewer.json' })
        try {
            const response = await viewerContext.request.get('/api/v1/keys')
            expect(response.status()).toBe(403)
        } finally {
            await viewerContext.close()
        }
    })

    test('管理页：TTL / 宽限期提示通过 aria-describedby 关联', async ({ page }) => {
        await clearApiKeys(page.request)
        const created = await page.request.post('/api/v1/keys', { data: { name: 'e2e-a11y' } })
        expect(created.status()).toBe(200)

        await page.goto('/api-keys')
        await waitForHydration(page)
        await page.getByRole('button', { name: '创建密钥' }).click()
        const createDialog = page.locator('.caomei-dialog__content')
        await expect(createDialog).toBeVisible({ timeout: 15000 })
        await expect(createDialog.locator('#api-key-expiry')).toHaveAttribute('aria-describedby', 'api-key-expiry-hint')
        await expect(createDialog.locator('#api-key-expiry-hint')).toContainText('到期后 key 自动失效')
        await page.keyboard.press('Escape')
        await expect(createDialog).toBeHidden()

        const row = page.locator('.caomei-data-table__row').filter({ hasText: 'e2e-a11y' })
        await expect(row).toBeVisible({ timeout: 15000 })
        await row.getByRole('button', { name: '轮换' }).click()
        const rotateDialog = page.locator('.caomei-dialog__content')
        await expect(rotateDialog).toBeVisible({ timeout: 15000 })
        await expect(rotateDialog.locator('#api-key-rotate-expiry')).toHaveAttribute(
            'aria-describedby',
            'api-key-rotate-expiry-hint',
        )
        await expect(rotateDialog.locator('#api-key-rotate-grace')).toHaveAttribute(
            'aria-describedby',
            'api-key-rotate-grace-hint',
        )
        await expect(rotateDialog.locator('#api-key-rotate-grace-hint')).toContainText('0 表示旧密钥立即失效')
    })

    test('未认证 context 访问 key 管理返回 401', async ({ browser }) => {
        const context = await unauthenticatedApiContext(browser)
        try {
            const response = await context.request.get('/api/v1/keys')
            expect(response.status()).toBe(401)
        } finally {
            await context.close()
        }
    })
})

test.describe('API 密钥管理页面', () => {
    test('创建 -> 一次性明文 -> 列表 -> 吊销闭环', async ({ page }) => {
        await clearApiKeys(page.request)
        const name = `ui-key-${Date.now()}`
        await page.goto('/api-keys')
        await waitForHydration(page)
        await expect(page.locator('h1')).toContainText('API 密钥', { timeout: 15000 })

        await page.locator('button:has-text("创建密钥")').click()
        await expect(page.locator('.caomei-dialog__header')).toContainText('创建 API 密钥', { timeout: 15000 })
        await page.locator('input#api-key-name').fill(name)
        // 权限范围：仅日志；有效期：30 天
        await page.locator('#api-key-scope').click()
        await page.locator('.caomei-select__content .caomei-select__item:has-text("仅日志")').click()
        await page.locator('#api-key-expiry').click()
        await page.locator('.caomei-select__content .caomei-select__item').filter({ hasText: /^\s*30 天\s*$/ }).click()
        await page.locator('.caomei-dialog__content button:has-text("新建")').click()

        await expect(page.locator('.caomei-dialog__header')).toContainText('密钥已创建', { timeout: 15000 })
        const secret = (await page.locator('.api-keys__secret-value').innerText()).trim()
        expect(secret.startsWith('dfk_')).toBe(true)
        expect(secret.length).toBeGreaterThan(20)

        // 关闭后明文不再出现在 DOM（只存在一次性弹窗的内存里）
        await page.locator('.caomei-dialog__close').click()
        await expect(page.locator('.api-keys__secret-value')).toHaveCount(0)
        expect(await page.content()).not.toContain(secret)

        // 刷新后仍不可再取，且未落入 Web Storage
        await page.reload()
        await waitForHydration(page)
        expect(await page.content()).not.toContain(secret)
        const storage = await page.evaluate(() => JSON.stringify({
            local: Object.entries(localStorage),
            session: Object.entries(sessionStorage),
        }))
        expect(storage).not.toContain(secret)

        // 列表可见新 key（只显示前缀 / 名称 / 权限），并展示所选 scope
        await expect(page.locator('.caomei-data-table')).toContainText(name, { timeout: 15000 })
        const createdRow = page.locator('.caomei-data-table__row', { hasText: name })
        await expect(createdRow).toContainText('仅日志')

        // 吊销：二次确认后从列表消失
        const row = page.locator('.caomei-data-table__row', { hasText: name })
        await row.locator('button[aria-label="吊销"]').click()
        const dialog = page.locator('.caomei-dialog__content')
        await expect(dialog).toBeVisible({ timeout: 15000 })
        await expect(dialog).toContainText(`吊销 API 密钥「${name}」？`)
        await expect(dialog).toContainText('不可恢复')
        await dialog.getByRole('button', { name: '吊销', exact: true }).click()
        await expect(page.locator('.caomei-message--success')).toContainText('密钥已吊销', { timeout: 15000 })
        await expect(page.locator('.caomei-data-table')).not.toContainText(name)
    })

    test('即将到期提示与页面轮换入口（自定义 TTL / 宽限期）', async ({ page, browser }) => {
        await clearApiKeys(page.request)
        const name = `ui-rotate-${Date.now()}`
        const created = await page.request.post('/api/v1/keys', { data: { name } })
        expect(created.status()).toBe(200)
        const oldKey = await created.json() as { id: string, key: string }
        // 轮换出的新 key 有效期 3 天 → 命中「即将到期」
        const rotated = await page.request.post(`/api/v1/keys/${oldKey.id}/rotate`, {
            data: { expiresInDays: 3, gracePeriodDays: 7 },
        })
        expect(rotated.status()).toBe(200)
        const rotatedBody = await rotated.json() as { id: string, key: string }

        await page.goto('/api-keys')
        await waitForHydration(page)
        const expiringRow = page.locator('.caomei-data-table__row', { hasText: name }).filter({ hasText: '即将到期' })
        await expect(expiringRow).toHaveCount(1, { timeout: 15000 })
        const rotateButton = expiringRow.locator('button[aria-label="轮换"]')
        await expect(rotateButton).toBeVisible()
        await rotateButton.click()

        // 页面轮换入口：显式选择新 key 有效期 30 天 + 旧 key 宽限期 0 天
        await expect(page.locator('.caomei-dialog__header')).toContainText('轮换 API 密钥', { timeout: 15000 })
        await page.locator('#api-key-rotate-expiry').click()
        await page.locator('.caomei-select__content .caomei-select__item').filter({ hasText: /^\s*30 天\s*$/ }).click()
        // 非法宽限期：31 天 → 本地错误且不发请求
        await page.locator('#api-key-rotate-grace').fill('31')
        await page.locator('.caomei-dialog__content button:has-text("轮换")').click()
        await expect(page.locator('.caomei-message--danger')).toContainText('0-30', { timeout: 15000 })
        await page.locator('#api-key-rotate-grace').fill('0')
        const rotateRequest = page.waitForRequest((request) => request.url().includes('/rotate') && request.method() === 'POST')
        await page.locator('.caomei-dialog__content button:has-text("轮换")').click()
        const requestBody = (await rotateRequest).postDataJSON() as { expiresInDays?: number, gracePeriodDays?: number }
        expect(requestBody.expiresInDays).toBe(30)
        expect(requestBody.gracePeriodDays).toBe(0)

        await expect(page.locator('.caomei-dialog__header')).toContainText('密钥已轮换', { timeout: 15000 })
        const secret = (await page.locator('.api-keys__secret-value').innerText()).trim()
        expect(secret.startsWith('dfk_')).toBe(true)
        await page.locator('.caomei-dialog__close').click()
        await expect(page.locator('.caomei-message--success')).toContainText('密钥已轮换', { timeout: 15000 })
        expect(await page.content()).not.toContain(secret)

        // 新 key 有效期 ≈30 天（按 rotatedFrom 关系定位，不依赖列表排序）
        const listBody = await (await page.request.get('/api/v1/keys')).json() as {
            items: { id: string, name: string, expiresAt: string, rotatedFrom?: string }[]
        }
        const rotatedRow = listBody.items.find((item) => item.rotatedFrom === rotatedBody.id)
        expect(rotatedRow).toBeTruthy()
        const ttlDays = (Date.parse(rotatedRow!.expiresAt) - Date.now()) / (24 * 60 * 60 * 1000)
        expect(ttlDays).toBeGreaterThan(29)
        expect(ttlDays).toBeLessThan(31)

        // 页面轮换的是 B（宽限期 0）→ B 立即 401；A（上一轮 7 天宽限）仍可用作对照
        const noSession = await browser.newContext({ storageState: { cookies: [], origins: [] } })
        try {
            const rotatedOldResponse = await noSession.request.get('/api/v1/repos?pageSize=1', {
                headers: { authorization: `Bearer ${rotatedBody.key}` },
            })
            expect(rotatedOldResponse.status()).toBe(401)
            const firstRotationResponse = await noSession.request.get('/api/v1/repos?pageSize=1', {
                headers: { authorization: `Bearer ${oldKey.key}` },
            })
            expect(firstRotationResponse.status()).toBe(200)
        } finally {
            await noSession.close()
        }
    })

    test('失效密钥（宽限结束）不再提供轮换入口，端点返回 409 API_KEY_INACTIVE', async ({ page }) => {
        await clearApiKeys(page.request)
        /* 用 fixtures 直接造一把「宽限已结束」的旧 key：走创建 + 轮换会各消耗一次组织级创建配额
           （默认 5 分钟 10 次），与本文件其它用例叠加后会被 429 干扰；fixtures 只落库、不计配额。 */
        const inactiveId = 'e2e-inactive-key-1'
        await seedCustomFixtures(page.request, {
            repos: [],
            scanRuns: [],
            scanResults: [],
            apiKeys: [{
                id: inactiveId,
                name: 'e2e-inactive',
                start: 'dfk_inac',
                scopes: ['read'],
                createdAt: '2026-01-01T00:00:00.000Z',
                graceEndsAt: '2026-01-02T00:00:00.000Z',
            }],
        })

        /* 端点口径：失效 key 的轮换被拒绝（固定错误码），且拒绝先于配额消费 / 清理副作用 */
        const rejected = await page.request.post(`/api/v1/keys/${inactiveId}/rotate`, { data: {} })
        expect(rejected.status()).toBe(409)
        expect((await rejected.json() as { data?: { code?: string } }).data?.code).toBe('API_KEY_INACTIVE')

        /* 页面口径：失效行的轮换入口隐藏并给出原因；吊销入口保留（失效行仍需可清理） */
        await page.goto('/api-keys')
        await waitForHydration(page)
        const inactiveRow = page.locator('.caomei-data-table__row').filter({ hasText: '宽限期已结束' }).first()
        await expect(inactiveRow).toBeVisible({ timeout: 15000 })
        await expect(inactiveRow.getByRole('button', { name: '轮换' })).toHaveCount(0)
        await expect(inactiveRow).toContainText('宽限期已结束，无法轮换；请创建新密钥替换')
        await expect(inactiveRow.getByRole('button', { name: '吊销' })).toHaveCount(1)
    })

    test('viewer 列表返回行时仍无轮换 / 吊销入口（非空断言）', async ({ browser }) => {
        const context = await browser.newContext({ storageState: 'tests/e2e/.auth/viewer.json' })
        const page = await context.newPage()
        try {
            /* viewer 的真实列表请求是 403（页面落成错误态）→ 空列表会让「无按钮」断言恒真。
               这里注入 1 行，把断言落在「有行且仍无管理入口」上。 */
            await page.route('**/api/v1/keys', (route) => route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({
                    items: [{
                        id: 'viewer-key-1',
                        name: 'viewer-key',
                        prefix: 'dfk_',
                        start: 'dfk_view',
                        enabled: true,
                        scopes: ['read'],
                        createdAt: '2026-01-01T00:00:00.000Z',
                        expiresAt: null,
                        lastRequest: null,
                    }],
                    total: 1,
                }),
            }))
            await page.goto('/api-keys')
            await waitForHydration(page)
            const rows = page.locator('.caomei-data-table__row')
            await expect(rows).toHaveCount(1)
            await expect(rows.first()).toContainText('viewer-key')
            await expect(page.getByRole('button', { name: '轮换' })).toHaveCount(0)
            await expect(page.getByRole('button', { name: '吊销' })).toHaveCount(0)
        } finally {
            await context.close()
        }
    })

    test('viewer 直接访问显示无权限且无创建入口', async ({ browser }) => {
        const context = await browser.newContext({ storageState: 'tests/e2e/.auth/viewer.json' })
        const page = await context.newPage()
        try {
            await page.goto('/api-keys')
            await waitForHydration(page)
            await expect(page.locator('text=当前账号无 API 密钥管理权限')).toBeVisible({ timeout: 15000 })
            await expect(page.locator('text=仅 admin / org_admin 可查看与管理 API 密钥')).toBeVisible({ timeout: 15000 })
            await expect(page.locator('button:has-text("创建密钥")')).toHaveCount(0)
            /* 行内管理入口同样不可见：viewer 列表为空态，轮换 / 吊销按钮不得出现 */
            await expect(page.locator('button:has-text("轮换")')).toHaveCount(0)
            await expect(page.locator('button:has-text("吊销")')).toHaveCount(0)
            expect(await page.content()).not.toContain('点击右上角创建')
        } finally {
            await context.close()
        }
    })
})

test.describe('导航布局（API 密钥入口）', () => {
    test('1440 视口导航单行、不溢出 header', async ({ page }) => {
        await page.setViewportSize({ width: 1440, height: 900 })
        await page.goto('/api-keys')
        await waitForHydration(page)
        const geometry = await page.evaluate(() => {
            const header = document.querySelector('.platform__header') as HTMLElement
            const nav = document.querySelector('.platform__nav') as HTMLElement
            const navRect = nav.getBoundingClientRect()
            const headerRect = header.getBoundingClientRect()
            return {
                navHeight: navRect.height,
                navTop: navRect.top,
                navBottom: navRect.bottom,
                headerHeight: headerRect.height,
                scrollWidth: nav.scrollWidth,
                clientWidth: nav.clientWidth,
            }
        })
        expect(geometry.navHeight).toBeLessThanOrEqual(40)
        expect(geometry.navTop).toBeGreaterThanOrEqual(-0.5)
        expect(geometry.navBottom).toBeLessThanOrEqual(geometry.headerHeight + 0.5)
        expect(geometry.scrollWidth).toBeLessThanOrEqual(geometry.clientWidth + 1)
    })

    test('1280 窄屏导航可横向滚动且 API 密钥入口可达', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 900 })
        await page.goto('/api-keys')
        await waitForHydration(page)
        const geometry = await page.evaluate(() => {
            const nav = document.querySelector('.platform__nav') as HTMLElement
            return {
                scrollWidth: nav.scrollWidth,
                clientWidth: nav.clientWidth,
                overflowX: getComputedStyle(nav).overflowX,
            }
        })
        expect(geometry.overflowX).toBe('auto')
        expect(geometry.scrollWidth).toBeGreaterThan(geometry.clientWidth)
        const link = page.locator('.platform__nav-link', { hasText: 'API 密钥' })
        await link.scrollIntoViewIfNeeded()
        await expect(link).toBeVisible()
    })
})
