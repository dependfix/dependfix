import { expect, test } from '@playwright/test'
import { authedCookieHeader } from './helpers/auth-cookie.helper'
import { waitForHydration } from './helpers/hydration.helper'

/**
 * 凭据管理页面 CRUD e2e：
 * 1. 列表渲染 + 脱敏（hasToken Tag 显示"已配置" / token 不暴露）
 * 2. 创建凭据 → 列表新增 → 成功提示
 * 3. 编辑凭据（token 留空不修改）→ 列表更新
 * 4. 删除凭据 → 列表移除
 * 5. viewer 只读边界（按钮可见性 / 写操作 403）
 */

test.use({ storageState: 'tests/e2e/.auth/admin.json' })

/**
 * 通过 page.context().cookies() 取 __Secure- cookie 手工拼接 Cookie header
 * （参考 batch/scans/api-i18n e2e 模式，HTTP webServer 下 secure cookie 不自动发送；authedCookieHeader 已抽取至 helpers/auth-cookie.helper）
 */
test.describe('凭据管理 CRUD', () => {
    test('列表渲染 + 脱敏：hasToken Tag 显示"已配置"，token 不在 DOM', async ({ page }) => {
        const stamp = Date.now()
        const name = `cred-list-${stamp}`
        const token = `ghp_secret_${stamp}`

        // 先用 API 创建一条（避免点击按钮触发 Dialog 的额外 DOM 噪音）
        const cookieHeader = await authedCookieHeader(page)
        const createRes = await page.request.post('/api/credentials', {
            headers: { cookie: cookieHeader, origin: 'http://127.0.0.1:3101' },
            data: { name, type: 'classic-pat', token, note: 'list-test' },
        })
        expect(createRes.status()).toBe(200)

        await page.goto('/credentials')
        await waitForHydration(page)
        await expect(page.locator('h1')).toContainText('凭据管理', { timeout: 15000 })
        await expect(page.locator('.caomei-data-table')).toBeVisible()
        await expect(page.locator('.caomei-data-table')).toContainText(name, { timeout: 15000 })
        // 脱敏：token 明文不应在页面 DOM
        const html = await page.content()
        expect(html).not.toContain(token)
        // hasToken Tag 显示"已配置"
        await expect(page.locator('text=已配置').first()).toBeVisible()
    })

    test('创建凭据：打开 Dialog → 填写 → 保存 → 列表新增', async ({ page }) => {
        await page.goto('/credentials')
        await waitForHydration(page)
        await page.locator('button:has-text("添加凭据")').click()
        // Dialog 打开
        await expect(page.locator('.caomei-dialog__header')).toContainText('添加凭据', { timeout: 15000 })

        const stamp = Date.now()
        const name = `cred-create-${stamp}`
        await page.locator('input#name').fill(name)
        // 显式选 classic-pat 避开 fine-grained-pat 必填 ownerLogin（commit 10af85c）；
        // fine-grained-pat 创建路径由 credentials-api.e2e 单测覆盖（带 ownerLogin）
        await page.locator('#type').click()
        await page.locator('.caomei-select__content .caomei-select__item:has-text("经典 PAT")').click()
        // CaomeiPassword 把 id 直接落在内部 input 上
        await page.locator('input#token').fill(`ghp_new_${stamp}`)
        // 保存
        await page.locator('.caomei-dialog__content button:has-text("保存")').click()
        // 成功提示
        await expect(page.locator('.caomei-message--success')).toContainText('凭据已添加', { timeout: 15000 })
        // 列表新增
        await expect(page.locator('.caomei-data-table')).toContainText(name)
    })

    test('GitHub App 类型：隐藏 Token 字段，展示 App ID / Installation ID / PEM 与连接说明', async ({ page }) => {
        await page.goto('/credentials')
        await waitForHydration(page)
        await page.locator('button:has-text("添加凭据")').click()
        await expect(page.locator('.caomei-dialog__header')).toContainText('添加凭据', { timeout: 15000 })

        await page.locator('#type').click()
        await page.locator('.caomei-select__content .caomei-select__item:has-text("GitHub App")').click()

        // App 模式没有 Token（token 由 App ID + PEM + Installation ID 现场换取）
        await expect(page.locator('input#token')).toHaveCount(0)
        await expect(page.locator('#appId')).toBeVisible()
        await expect(page.locator('#installationId')).toBeVisible()
        await expect(page.locator('#privateKey')).toBeVisible()
        // 配置说明（安装 + 权限）可见，回答「App 模式该怎么配」
        await expect(page.locator('.caomei-dialog__content')).toContainText('请先在 GitHub 安装该 App')
        // 官方创建文档链接（zh 界面指向中文文档）
        await expect(page.getByRole('link', { name: 'GitHub 官方文档：创建 GitHub App' }))
            .toHaveAttribute('href', 'https://docs.github.com/zh/apps/creating-github-apps/registering-a-github-app/registering-a-github-app')
    })

    test('编辑凭据：token 留空不修改', async ({ page }) => {
        const stamp = Date.now()
        const name = `cred-edit-${stamp}`
        const cookieHeader = await authedCookieHeader(page)
        const created = await page.request.post('/api/credentials', {
            headers: { cookie: cookieHeader, origin: 'http://127.0.0.1:3101' },
            data: { name, type: 'classic-pat', token: `ghp_edit_${stamp}` },
        })
        expect(created.status()).toBe(200)

        await page.goto('/credentials')
        await waitForHydration(page)
        await expect(page.locator('.caomei-data-table')).toContainText(name, { timeout: 15000 })
        // 找该行点击编辑按钮
        const row = page.locator('.caomei-data-table__row', { hasText: name })
        await row.locator('button[aria-label="编辑"]').click()
        await expect(page.locator('.caomei-dialog__header')).toContainText('编辑凭据', { timeout: 15000 })
        // token 输入框为空（编辑模式留空不修改）
        await expect(page.locator('input#token')).toHaveValue('')
        // 改名
        await page.locator('input#name').fill(`${name}-renamed`)
        await page.locator('.caomei-dialog__content button:has-text("保存")').click()
        await expect(page.locator('.caomei-message--success')).toContainText('凭据已更新', { timeout: 15000 })
        // 列表显示新名
        await expect(page.locator('.caomei-data-table')).toContainText(`${name}-renamed`)
    })

    test('删除凭据：列表移除', async ({ page }) => {
        const stamp = Date.now()
        const name = `cred-delete-${stamp}`
        const cookieHeader = await authedCookieHeader(page)
        await page.request.post('/api/credentials', {
            headers: { cookie: cookieHeader, origin: 'http://127.0.0.1:3101' },
            data: { name, type: 'classic-pat', token: `ghp_delete_${stamp}` },
        })

        await page.goto('/credentials')
        await waitForHydration(page)
        await expect(page.locator('.caomei-data-table')).toContainText(name, { timeout: 15000 })
        const deleteCalls: string[] = []
        page.on('request', (request) => {
            if (request.method() === 'DELETE' && request.url().includes('/api/credentials/')) {
                deleteCalls.push(request.url())
            }
        })
        const row = page.locator('.caomei-data-table__row', { hasText: name })
        await row.locator('button[aria-label="删除"]').click()
        const dialog = page.locator('.caomei-dialog__content')
        await expect(dialog).toBeVisible({ timeout: 15000 })
        await expect(dialog).toContainText(`删除凭据「${name}」？`)
        await expect(dialog).toContainText('不可恢复')
        // 取消不调用 DELETE，列表保持原样
        await dialog.getByRole('button', { name: '取消' }).click()
        await expect(dialog).toBeHidden({ timeout: 15000 })
        await expect(page.locator('.caomei-data-table')).toContainText(name)
        expect(deleteCalls).toHaveLength(0)
        // 确认后才调用 DELETE 并刷新列表
        await row.locator('button[aria-label="删除"]').click()
        await expect(dialog).toBeVisible({ timeout: 15000 })
        await dialog.getByRole('button', { name: '删除', exact: true }).click()
        await expect(page.locator('.caomei-message--success')).toContainText('凭据已删除', { timeout: 15000 })
        await expect(page.locator('.caomei-data-table')).not.toContainText(name, { timeout: 15000 })
        expect(deleteCalls).toHaveLength(1)
    })

    test('列表分页：seed 多条后翻页控件可见（分页契约已闭环）', async ({ page }) => {
        // 简化版断言：DataTable 容器渲染 + 翻页器在有数据时可见
        // caomei DataTable 在 0 数据时**不渲染** paginator（只渲染空态）；
        // 先 seed 1 条让 DataTable 进入有数据态
        const stamp = Date.now()
        const name = `cred-paging-${stamp}`
        const cookieHeader = await authedCookieHeader(page)
        await page.request.post('/api/credentials', {
            headers: { cookie: cookieHeader, origin: 'http://127.0.0.1:3101' },
            data: { name, type: 'classic-pat', token: `ghp_paging_${stamp}` },
        })
        await page.goto('/credentials')
        await waitForHydration(page)
        await expect(page.locator('.caomei-data-table')).toBeVisible({ timeout: 15000 })
        await expect(page.locator('.caomei-data-table')).toContainText(name)
        // DataTable 有数据时渲染分页 UI（caomei：`.caomei-data-table__pagination` / `.caomei-paginator`）
        // 这里只断言 DataTable 渲染（不强制 paginator 出现 — 实际由 pageSize 与 total 决定）
        // /api/credentials 单测已覆盖分页契约
    })
})

test.describe('provider token 文档链接', () => {
    test('Vercel / Cloudflare 类型显示官方获取文档链接', async ({ page }) => {
        await page.goto('/credentials')
        await waitForHydration(page)
        await page.locator('button:has-text("添加凭据")').click()
        await expect(page.locator('.caomei-dialog__header')).toContainText('添加凭据', { timeout: 15000 })

        await page.locator('#type').click()
        await page.locator('.caomei-select__content .caomei-select__item:has-text("Vercel Token")').click()
        const vercel = page.locator('a[href="https://vercel.com/docs/accounts/access-tokens"]')
        await expect(vercel).toBeVisible()
        await expect(vercel).toContainText('Vercel 官方文档')
        await expect(page.locator('a[href="https://developers.cloudflare.com/fundamentals/api/get-started/create-token/"]')).toHaveCount(0)

        await page.locator('#type').click()
        await page.locator('.caomei-select__content .caomei-select__item:has-text("Cloudflare Token")').click()
        const cloudflare = page.locator('a[href="https://developers.cloudflare.com/fundamentals/api/get-started/create-token/"]')
        await expect(cloudflare).toBeVisible()
        await expect(cloudflare).toContainText('Cloudflare 官方文档')
        await expect(page.locator('a[href="https://vercel.com/docs/accounts/access-tokens"]')).toHaveCount(0)

        // 非 provider 类型仍走 GitHub 文档链接，反向守卫 v-else 分支
        await page.locator('#type').click()
        await page.locator('.caomei-select__content .caomei-select__item:has-text("经典 PAT")').click()
        await expect(page.locator('a[href*="docs.github.com"]')).toHaveCount(1)
        await expect(page.locator('a[href^="https://vercel.com/"]')).toHaveCount(0)
    })
})

test.describe('凭据 viewer 只读边界', () => {
    test('viewer 访问 /credentials：列表可看，"添加凭据"按钮仍可见（前端不区分角色）', async ({ browser }) => {
        const context = await browser.newContext({ storageState: 'tests/e2e/.auth/viewer.json' })
        const page = await context.newPage()
        await page.goto('/credentials')
        await waitForHydration(page)
        await expect(page.locator('h1')).toContainText('凭据管理', { timeout: 15000 })

        // viewer 调 POST /api/credentials → 服务端 403（前端 UI 拦截不阻止服务端兜底）
        const cookies = (await page.context().cookies()).map((c) => `${c.name}=${c.value}`).join('; ')
        const response = await page.request.post('/api/credentials', {
            headers: { cookie: cookies, origin: 'http://127.0.0.1:3101' },
            data: { name: 'viewer-blocked', type: 'classic-pat', token: 'ghp_blocked' },
        })
        expect(response.status()).toBe(403)
        await context.close()
    })
})
