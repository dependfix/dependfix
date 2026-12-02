import { test, expect } from '@playwright/test'
import { waitForHydration } from './helpers/hydration.helper'
import { E2E_FIXTURES_TOKEN, E2E_FIXTURES_TOKEN_HEADER } from './helpers/fixtures-token'

/**
 * 单仓库扫描配置 Dialog e2e（补全 mode/severity 选择入口）。
 * 关键路径：点击 pi-play → Dialog 可见 → 选 mode/severity → 提交 → POST /api/repos/[id]/scan body 携带所选参数。
 * mock POST scan 避免真实容器执行；mock 返回 sync 模式 completed 响应让 Dialog 关闭并显示结果。
 */
test.use({ storageState: 'tests/e2e/.auth/admin.json' })

// 账号级扫描偏好是全库共享的（同一 admin 用户、跨文件并行 worker 共享 SQLite 库）：
// 逐用例前后都清空，避免本文件的写入污染其他文件（如批量扫描用例假设默认 report-only / high）
const CLEARED_SCAN_PREFERENCES = { data: { mode: null, severity: null } }
test.beforeEach(async ({ request }) => {
    await request.put('/api/scan-preferences', CLEARED_SCAN_PREFERENCES)
})
test.afterEach(async ({ request }) => {
    await request.put('/api/scan-preferences', CLEARED_SCAN_PREFERENCES)
})

test.describe('单仓库扫描配置 Dialog', () => {
    test('单仓库 pi-play 触发 → Dialog 渲染（含目标仓库信息 + 模式/严重级别下拉）', async ({ page }) => {
        page.on('console', (msg) => {
            if (msg.type() === 'error') {
                console.log(`[browser error]`, msg.text())
            }
        })

        const stamp = Date.now()
        const owner = `e2e-scan-cfg-${stamp}`
        const name = `repo-${stamp}`

        // 1) 创建容器模式仓库
        const cookieHeader = (await page.context().cookies())
            .map((c) => `${c.name}=${c.value}`)
            .join('; ')
        const createRes = await page.request.post('/api/repos', {
            headers: { cookie: cookieHeader },
            data: {
                owner,
                name,
                defaultBranch: 'main',
                packageManager: 'pnpm',
                executorKind: 'container',
            },
        })
        expect(createRes.status()).toBe(200)

        // 2) 进入 repos 页 + 找到新仓库行
        await page.goto(`/repos?_=${stamp}`)
        await waitForHydration(page)
        await expect(page.locator('.caomei-data-table')).toBeVisible({ timeout: 15000 })
        const row = page.locator('.caomei-data-table__row').filter({ hasText: owner })
        await expect(row).toBeVisible({ timeout: 15000 })

        // 3) 点击 pi-play → 打开单仓库扫描配置 Dialog
        await row.locator('button[title="触发扫描"]').click()
        // Dialog 渲染（不强求 owner/name 完全匹配文本格式，仅断言 Dialog 出现）
        await expect(page.locator('.caomei-dialog__header')).toBeVisible({ timeout: 15000 })
        // 目标仓库信息可见（owner）
        await expect(page.locator('.scan-config-form__repo')).toContainText(owner)
        // 模式 + 严重级别 Select 可见
        await expect(page.locator('#scanConfigMode')).toBeVisible()
        await expect(page.locator('#scanConfigSeverity')).toBeVisible()
        // 开始扫描按钮可见
        await expect(page.locator('.scan-config-form button:has-text("开始扫描")')).toBeVisible()
    })

    test('单仓库扫描配置 Dialog 提交后 POST body 携带所选 mode/severity（mock）', async ({ page }) => {
        const stamp = Date.now()
        const owner = `e2e-scan-cfg-submit-${stamp}`
        const name = `repo-${stamp}`

        // 创建仓库
        const cookieHeader = (await page.context().cookies())
            .map((c) => `${c.name}=${c.value}`)
            .join('; ')
        const createRes = await page.request.post('/api/repos', {
            headers: { cookie: cookieHeader },
            data: {
                owner,
                name,
                defaultBranch: 'main',
                packageManager: 'pnpm',
                executorKind: 'container',
            },
        })
        expect(createRes.status()).toBe(200)

        // mock POST /api/repos/[id]/scan：捕获 body，返回 sync 模式 completed
        let capturedBody: unknown = null
        await page.route('**/api/repos/*/scan', async (route) => {
            if (route.request().method() !== 'POST') {
                return route.fallback()
            }
            capturedBody = route.request().postDataJSON()
            await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({
                    id: `mock-run-${stamp}`,
                    repositoryId: 'mock',
                    mode: (capturedBody as { mode: string } | null)?.mode ?? 'report-only',
                    severityThreshold: (capturedBody as { severityThreshold: string } | null)?.severityThreshold ?? 'high',
                    executorKind: 'container',
                    status: 'completed',
                    startedAt: new Date().toISOString(),
                    finishedAt: new Date().toISOString(),
                    runUrl: null,
                    summary: null,
                    error: null,
                }),
            })
        })

        // 进入 repos 页 + 找到新仓库行
        await page.goto(`/repos?_=${stamp}`)
        await waitForHydration(page)
        await expect(page.locator('.caomei-data-table')).toBeVisible({ timeout: 15000 })
        const row = page.locator('.caomei-data-table__row').filter({ hasText: owner })
        await expect(row).toBeVisible({ timeout: 15000 })

        // 点击 pi-play → 打开 Dialog
        await row.locator('button[title="触发扫描"]').click()
        await expect(page.locator('.caomei-dialog__header')).toBeVisible({ timeout: 15000 })

        // 选 mode=fix-and-pr（点击 Select 打开下拉 → 选项）
        await page.locator('#scanConfigMode').click()
        await page.locator('.caomei-select__content .caomei-select__item:has-text("修复并建 PR")').click()
        // 选 severity=all
        await page.locator('#scanConfigSeverity').click()
        await page.locator('.caomei-select__content .caomei-select__item:has-text("全部")').click()

        // 点击开始扫描 → 触发 POST /api/repos/[id]/scan → Dialog 关闭
        await page.locator('.scan-config-form button:has-text("开始扫描")').click()
        await expect(page.locator('.caomei-dialog__header')).not.toBeVisible({ timeout: 15000 })

        // 验证 mock 捕获的 body 含 fix-and-pr 和 all
        expect(capturedBody).not.toBeNull()
        expect((capturedBody as { mode: string }).mode).toBe('fix-and-pr')
        expect((capturedBody as { severityThreshold: string }).severityThreshold).toBe('all')
    })

    /**
     * 设备级扫描偏好（localStorage）：记住上次选择（重开 + 刷新生效）→ 设置页重置 → 恢复系统兜底。
     * 覆盖「显式默认 > 上次选择 > 硬编码兜底」中的「上次选择」与「兜底」两级（显式默认由设置页用例覆盖）。
     */
    test('扫描偏好：记住上次选择（重开 + 刷新生效），设置页重置后恢复兜底', async ({ page }) => {
        const stamp = Date.now()
        const owner = `e2e-scan-pref-${stamp}`
        const name = `repo-${stamp}`

        const cookieHeader = (await page.context().cookies())
            .map((c) => `${c.name}=${c.value}`)
            .join('; ')
        const createRes = await page.request.post('/api/repos', {
            headers: { cookie: cookieHeader },
            data: { owner, name, defaultBranch: 'main', packageManager: 'pnpm', executorKind: 'container' },
        })
        expect(createRes.status()).toBe(200)

        // mock POST scan：避免真实容器执行
        await page.route('**/api/repos/*/scan', async (route) => {
            if (route.request().method() !== 'POST') {
                return route.fallback()
            }
            await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({
                    id: `mock-run-${stamp}`,
                    repositoryId: 'mock',
                    mode: 'fix-and-pr',
                    severityThreshold: 'all',
                    executorKind: 'container',
                    status: 'completed',
                    startedAt: new Date().toISOString(),
                    finishedAt: new Date().toISOString(),
                    runUrl: null,
                    summary: null,
                    error: null,
                }),
            })
        })

        const openScanConfig = async () => {
            await page.goto(`/repos?_=${stamp}`)
            await waitForHydration(page)
            const row = page.locator('.caomei-data-table__row').filter({ hasText: owner })
            await expect(row).toBeVisible({ timeout: 15000 })
            await row.locator('button[title="触发扫描"]').click()
            await expect(page.locator('.caomei-dialog__header')).toBeVisible({ timeout: 15000 })
        }

        // 1) 无偏好 → 系统兜底（仅报告 / High）
        await openScanConfig()
        await expect(page.locator('#scanConfigMode')).toContainText('仅报告')
        await expect(page.locator('#scanConfigSeverity')).toContainText('High')

        // 2) 选 fix-and-pr + all 并提交（记录「上次选择」）
        await page.locator('#scanConfigMode').click()
        await page.locator('.caomei-select__content .caomei-select__item:has-text("修复并建 PR")').click()
        await page.locator('#scanConfigSeverity').click()
        await page.locator('.caomei-select__content .caomei-select__item:has-text("全部")').click()
        await page.locator('.scan-config-form button:has-text("开始扫描")').click()
        await expect(page.locator('.caomei-dialog__header')).not.toBeVisible({ timeout: 15000 })

        // 3) 同页重开（不刷新）：打开 → 记住上次选择 → 取消关闭 → 再打开 → 仍记住
        const rowTrigger = () => page.locator('.caomei-data-table__row').filter({ hasText: owner }).locator('button[title="触发扫描"]')
        await rowTrigger().click()
        await expect(page.locator('.caomei-dialog__header')).toBeVisible({ timeout: 15000 })
        await expect(page.locator('#scanConfigMode')).toContainText('修复并建 PR')
        await expect(page.locator('#scanConfigSeverity')).toContainText('全部')
        await page.locator('.scan-config-form button:has-text("取消")').click()
        await expect(page.locator('.caomei-dialog__header')).not.toBeVisible({ timeout: 15000 })
        await rowTrigger().click()
        await expect(page.locator('.caomei-dialog__header')).toBeVisible({ timeout: 15000 })
        await expect(page.locator('#scanConfigMode')).toContainText('修复并建 PR')
        await expect(page.locator('#scanConfigSeverity')).toContainText('全部')

        // 4) 刷新页面 → 仍记住（localStorage 持久化）
        await openScanConfig()
        await expect(page.locator('#scanConfigMode')).toContainText('修复并建 PR')
        await expect(page.locator('#scanConfigSeverity')).toContainText('全部')

        // 5) 批量扫描弹窗共享同一偏好（单仓库 + 批量同源解析）
        await page.goto(`/repos?_=${stamp}`)
        await waitForHydration(page)
        const prefRow = page.locator('.caomei-data-table__row').filter({ hasText: owner })
        await expect(prefRow).toBeVisible({ timeout: 15000 })
        await prefRow.locator('.caomei-checkbox__control').click()
        await page.locator('button:has-text("批量扫描")').click()
        await expect(page.locator('#batchMode')).toContainText('修复并建 PR')
        await expect(page.locator('#batchSeverity')).toContainText('全部')

        // 6) 设置页重置 → 恢复系统兜底
        await page.goto('/settings')
        await waitForHydration(page)
        await page.getByRole('button', { name: '重置本设备偏好' }).click()
        await expect(page.getByText('已重置本设备扫描偏好').first()).toBeVisible({ timeout: 15000 })

        await openScanConfig()
        await expect(page.locator('#scanConfigMode')).toContainText('仅报告')
        await expect(page.locator('#scanConfigSeverity')).toContainText('High')
    })

    /**
     * 设置页「显式默认」路径（优先级最高 + 哨兵可清除）：
     * 显式默认 > 上次选择 > 系统兜底；设置页选「未设置」即清除显式默认。
     */
    test('扫描偏好：设置页显式默认优先于上次选择，「未设置」可清除', async ({ page }) => {
        const stamp = Date.now()
        const owner = `e2e-scan-pref-default-${stamp}`
        const name = `repo-${stamp}`

        const cookieHeader = (await page.context().cookies())
            .map((c) => `${c.name}=${c.value}`)
            .join('; ')
        const createRes = await page.request.post('/api/repos', {
            headers: { cookie: cookieHeader },
            data: { owner, name, defaultBranch: 'main', packageManager: 'pnpm', executorKind: 'container' },
        })
        expect(createRes.status()).toBe(200)

        await page.route('**/api/repos/*/scan', async (route) => {
            if (route.request().method() !== 'POST') {
                return route.fallback()
            }
            await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({
                    id: `mock-run-${stamp}`,
                    repositoryId: 'mock',
                    mode: 'report-only',
                    severityThreshold: 'high',
                    executorKind: 'container',
                    status: 'completed',
                    startedAt: new Date().toISOString(),
                    finishedAt: new Date().toISOString(),
                    runUrl: null,
                    summary: null,
                    error: null,
                }),
            })
        })

        const openScanConfig = async () => {
            await page.goto(`/repos?_=${stamp}`)
            await waitForHydration(page)
            const row = page.locator('.caomei-data-table__row').filter({ hasText: owner })
            await expect(row).toBeVisible({ timeout: 15000 })
            await row.locator('button[title="触发扫描"]').click()
            await expect(page.locator('.caomei-dialog__header')).toBeVisible({ timeout: 15000 })
        }
        const selectOption = async (triggerId: string, label: string | RegExp) => {
            await page.locator(triggerId).click()
            await page.locator('.caomei-select__content .caomei-select__item').filter({ hasText: label }).first().click()
        }

        // 1) 设置页显式默认 = 修复（「修复」不能被「修复并建 PR」误命中）
        await page.goto('/settings')
        await waitForHydration(page)
        await selectOption('#scanDefaultMode', /^\s*修复\s*$/)
        // 生效口径提示：显式默认
        await expect(page.getByText('当前生效：').first()).toContainText('本设备默认')

        // 2) 无上次选择时，弹窗默认 = 显式默认
        await openScanConfig()
        await expect(page.locator('#scanConfigMode')).toContainText('修复')
        await expect(page.locator('#scanConfigSeverity')).toContainText('High')

        // 3) 用「仅报告」提交一次（写入上次选择）→ 显式默认仍应胜出
        await selectOption('#scanConfigMode', /^\s*仅报告\s*$/)
        await page.locator('.scan-config-form button:has-text("开始扫描")').click()
        await expect(page.locator('.caomei-dialog__header')).not.toBeVisible({ timeout: 15000 })

        await openScanConfig()
        await expect(page.locator('#scanConfigMode')).toContainText('修复')

        // 4) 设置页选「未设置」清除显式默认 → 回落到上次选择（仅报告）
        await page.goto('/settings')
        await waitForHydration(page)
        await selectOption('#scanDefaultMode', '未设置')
        await expect(page.getByText('当前生效：').first()).toContainText('上次选择')

        await openScanConfig()
        await expect(page.locator('#scanConfigMode')).toContainText('仅报告')
    })

    /**
     * 账号跨设备默认：设置页写入服务端 → 同一账号的新浏览器上下文沿用；
     * 本设备覆盖优先，重置后回落到账号默认；扫描弹窗标注默认值来源。
     */
    test('账号跨设备默认：新上下文沿用，本设备覆盖优先，重置后回落', async ({ page, browser }) => {
        const stamp = Date.now()
        const owner = `e2e-scan-server-${stamp}`
        const name = `repo-${stamp}`
        // page.request 复用浏览器 context 的 cookie jar，无需手拼 cookie header
        const createRes = await page.request.post('/api/repos', {
            data: { owner, name, defaultBranch: 'main', packageManager: 'pnpm', executorKind: 'container' },
        })
        expect(createRes.status()).toBe(200)
        const createdRepo = await createRes.json() as { id?: string }

        const selectOption = async (target: typeof page, triggerId: string, label: string | RegExp) => {
            await target.locator(triggerId).click()
            await target.locator('.caomei-select__content .caomei-select__item').filter({ hasText: label }).first().click()
        }
        const openScanConfig = async (target: typeof page) => {
            await target.goto(`/repos?_=${stamp}`)
            await waitForHydration(target)
            const row = target.locator('.caomei-data-table__row').filter({ hasText: owner })
            await expect(row).toBeVisible({ timeout: 15000 })
            await row.locator('button[title="触发扫描"]').click()
            await expect(target.locator('.caomei-dialog__header')).toBeVisible({ timeout: 15000 })
        }

        // 1) 设置页写入账号默认 = 修复 / 全部
        await page.goto('/settings')
        await waitForHydration(page)
        await selectOption(page, '#scanServerMode', /^\s*修复\s*$/)
        await selectOption(page, '#scanServerSeverity', /^\s*全部\s*$/)
        await expect.poll(async () => (await page.request.get('/api/scan-preferences')).json(), { timeout: 15000 })
            .toEqual({ mode: 'fix', severity: 'all' })

        // 2) 同一账号的新浏览器上下文（无本设备 localStorage）→ 弹窗默认 = 账号默认
        const context2 = await browser.newContext({
            // 手工 context 不继承用例配置：baseURL 取当前页面 origin（与 webServer 端口同源）
            baseURL: new URL(page.url()).origin,
            storageState: 'tests/e2e/.auth/admin.json',
            extraHTTPHeaders: { [E2E_FIXTURES_TOKEN_HEADER]: E2E_FIXTURES_TOKEN },
        })
        const page2 = await context2.newPage()
        try {
            await openScanConfig(page2)
            await expect(page2.locator('#scanConfigMode')).toContainText('修复')
            await expect(page2.locator('#scanConfigSeverity')).toContainText('全部')
            await expect(page2.getByText('默认值来源：模式 跨设备默认 · 严重级别 跨设备默认')).toBeVisible()
            await page2.locator('.scan-config-form button:has-text("取消")').click()
            await expect(page2.locator('.caomei-dialog__header')).not.toBeVisible({ timeout: 15000 })

            // 2b) 批量弹窗同源：打开前 await 账号默认，不能被「未加载完」降级成兜底
            await page2.locator('.caomei-data-table__row').filter({ hasText: owner }).locator('.caomei-checkbox__control').click()
            await page2.locator('button:has-text("批量扫描")').click()
            await expect(page2.locator('#batchMode')).toContainText('修复')
            await expect(page2.locator('#batchSeverity')).toContainText('全部')
            await page2.locator('.batch-form button:has-text("取消")').click()
            await expect(page2.locator('#batchMode')).not.toBeVisible()

            // 3) 本设备覆盖优先：设置本设备默认 = 仅报告 → 弹窗用它（账号默认不覆盖）
            await page2.goto('/settings')
            await waitForHydration(page2)
            await selectOption(page2, '#scanDefaultMode', /^\s*仅报告\s*$/)
            await openScanConfig(page2)
            await expect(page2.locator('#scanConfigMode')).toContainText('仅报告')
            await expect(page2.locator('#scanConfigSeverity')).toContainText('全部')
            await expect(page2.getByText(/默认值来源：模式 本设备默认/)).toBeVisible()
            await page2.locator('.scan-config-form button:has-text("取消")').click()
            await expect(page2.locator('.caomei-dialog__header')).not.toBeVisible({ timeout: 15000 })

            // 4) 重置本设备偏好 → 回落账号默认（不是系统兜底）
            await page2.goto('/settings')
            await waitForHydration(page2)
            await page2.getByRole('button', { name: '重置本设备偏好' }).click()
            await expect(page2.getByText('已重置本设备扫描偏好').first()).toBeVisible({ timeout: 15000 })
            await openScanConfig(page2)
            await expect(page2.locator('#scanConfigMode')).toContainText('修复')
            await expect(page2.getByText('默认值来源：模式 跨设备默认 · 严重级别 跨设备默认')).toBeVisible()
        } finally {
            await context2.close()
            if (createdRepo.id) {
                await page.request.delete(`/api/repos/${createdRepo.id}`)
            }
        }
    })

    /**
     * 账号默认失败路径（读取 500 / 保存 500）：错误态可见 + 保存按字段补丁发送。
     * 回归锁：读取失败时若整份快照回写，会把「本端不知道的另一维度」清空。
     */
    test('账号默认：读取失败显示错误态，保存只发被改维度；保存失败有提示', async ({ page }) => {
        const selectOption = async (triggerId: string, label: string | RegExp) => {
            await page.locator(triggerId).click()
            await page.locator('.caomei-select__content .caomei-select__item').filter({ hasText: label }).first().click()
        }

        // 预置账号默认 severity=all，模拟「本端读不到、服务端其实有值」
        await page.request.put('/api/scan-preferences', { data: { severity: 'all' } })
        await page.route('**/api/scan-preferences', async (route) => {
            if (route.request().method() === 'GET') {
                await route.fulfill({
                    status: 500,
                    contentType: 'application/json',
                    body: JSON.stringify({ message: 'boom' }),
                })
                return
            }
            await route.fallback()
        })
        await page.goto('/settings')
        await waitForHydration(page)
        await expect(page.getByText('跨设备默认加载失败，本设备设置仍生效')).toBeVisible({ timeout: 15000 })

        // 记录 PUT 载荷：只应包含被改的 mode，不得把 severity 写成 null
        let putBody: unknown = null
        await page.route('**/api/scan-preferences', async (route) => {
            if (route.request().method() === 'PUT') {
                putBody = route.request().postDataJSON()
            }
            await route.fallback()
        })
        await selectOption('#scanServerMode', /^\s*修复\s*$/)
        await expect.poll(async () => (await page.request.get('/api/scan-preferences')).json(), { timeout: 15000 })
            .toEqual({ mode: 'fix', severity: 'all' })
        expect(putBody).toEqual({ mode: 'fix' })
    })

    test('账号默认：读取失败后可点「重试加载」恢复', async ({ page }) => {
        await page.route('**/api/scan-preferences', async (route) => {
            if (route.request().method() === 'GET') {
                await route.fulfill({
                    status: 500,
                    contentType: 'application/json',
                    body: JSON.stringify({ message: 'boom' }),
                })
                return
            }
            await route.fallback()
        })
        await page.goto('/settings')
        await waitForHydration(page)
        await expect(page.getByText('跨设备默认加载失败，本设备设置仍生效')).toBeVisible({ timeout: 15000 })

        // 失败态可恢复：解除 GET 拦截后点「重试加载」，错误文案消失
        await page.unroute('**/api/scan-preferences')
        await page.getByRole('button', { name: '重试加载' }).click()
        await expect(page.getByText('跨设备默认加载失败，本设备设置仍生效')).toHaveCount(0, { timeout: 15000 })
    })

    test('账号默认：保存失败提示错误且不改动账号值', async ({ page }) => {
        await page.route('**/api/scan-preferences', async (route) => {
            if (route.request().method() === 'PUT') {
                await route.fulfill({
                    status: 500,
                    contentType: 'application/json',
                    body: JSON.stringify({ message: 'save boom' }),
                })
                return
            }
            await route.fallback()
        })
        await page.goto('/settings')
        await waitForHydration(page)
        await page.locator('#scanServerMode').click()
        await page.locator('.caomei-select__content .caomei-select__item').filter({ hasText: /^\s*修复\s*$/ }).first().click()
        await expect(page.getByText(/保存跨设备默认失败/)).toBeVisible({ timeout: 15000 })

        const stored = await (await page.request.get('/api/scan-preferences')).json()
        expect(stored).toEqual({ mode: null, severity: null })
    })

    /**
     * 去重合并（顶层 merged）：新建路径的 pending run 已被置 failed + SCAN_PENDING_MERGED，
     * 但 UI 应按「已合并（未执行）」warning 呈现——而非笼统的「扫描失败：…」danger 文案。
     *
     * 用 `github-action` 执行器构造：该路径会在请求前预置「正在触发 GitHub Action 扫描…」success，
     * 从而真正断言「合并分支清掉预置 success」的子效果（container 路径不会预置，断言会弱化）。
     */
    test('单仓库扫描命中去重合并 → 显示 warning 合并提示而非扫描失败', async ({ page }) => {
        const stamp = Date.now()
        const owner = `e2e-scan-merged-${stamp}`
        const name = `repo-${stamp}`

        const cookieHeader = (await page.context().cookies())
            .map((c) => `${c.name}=${c.value}`)
            .join('; ')
        const createRes = await page.request.post('/api/repos', {
            headers: { cookie: cookieHeader },
            data: {
                owner,
                name,
                defaultBranch: 'main',
                packageManager: 'pnpm',
                executorKind: 'github-action',
                actionWorkflowFile: 'dependfix.yml',
            },
        })
        expect(createRes.status()).toBe(200)

        // mock POST scan：返回顶层 merged（新建路径合并 → 响应 status 为 failed + error.code = SCAN_PENDING_MERGED）
        await page.route('**/api/repos/*/scan', async (route) => {
            if (route.request().method() !== 'POST') {
                return route.fallback()
            }
            await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({
                    id: `mock-run-${stamp}`,
                    repositoryId: 'mock',
                    mode: 'fix',
                    severityThreshold: 'high',
                    executorKind: 'container',
                    status: 'failed',
                    startedAt: new Date().toISOString(),
                    finishedAt: new Date().toISOString(),
                    runUrl: null,
                    summary: null,
                    error: { code: 'SCAN_PENDING_MERGED', message: '该仓库已有进行中的扫描任务，本次触发已合并' },
                    merged: { code: 'SCAN_PENDING_MERGED', message: '该仓库已有进行中的扫描任务，本次触发已合并' },
                }),
            })
        })

        await page.goto(`/repos?_=${stamp}`)
        await waitForHydration(page)
        await expect(page.locator('.caomei-data-table')).toBeVisible({ timeout: 15000 })
        const row = page.locator('.caomei-data-table__row').filter({ hasText: owner })
        await expect(row).toBeVisible({ timeout: 15000 })

        await row.locator('button[title="触发扫描"]').click()
        await expect(page.locator('.caomei-dialog__header')).toBeVisible({ timeout: 15000 })
        await page.locator('.scan-config-form button:has-text("开始扫描")').click()
        await expect(page.locator('.caomei-dialog__header')).not.toBeVisible({ timeout: 15000 })

        // warning 合并提示（共享 i18n 文案）；不出现「扫描失败：」danger 文案，也不出现 success（避免同屏语义冲突）
        await expect(page.locator('.caomei-message--warning')).toContainText('本次触发已合并（未执行）', { timeout: 15000 })
        await expect(page.locator('.caomei-message--danger')).toHaveCount(0)
        await expect(page.locator('.caomei-message--success')).toHaveCount(0)
    })
})
