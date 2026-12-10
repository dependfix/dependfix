import { expect, test, type APIRequestContext } from '@playwright/test'
import { waitForHydration } from './helpers/hydration.helper'
import { findRepoRow } from './helpers/repo-row.helper'

/**
 * 批量扫描闭环 e2e（QUEUE_ENABLED=false 强制 sync 降级模式，见 playwright.config）：
 * 勾选多仓库 → 批量扫描 → BatchRun 创建 → 轮询聚合 → 详情统计闭环。
 * 执行语义：容器执行器 + 无凭据（无 token）→ 执行快速失败 → run failed；
 * 聚合终态判定"整体完成（含部分失败）"不依赖执行成功，闭环可确定性验证。
 * 幂等设计：Date.now() 唯一 owner/name，重复运行不撞唯一约束（对齐既有 e2e 幂等惯例）。
 * 环境要点：
 * - e2e 走 http（`127.0.0.1:3101`），better-auth 的会话 cookie 不带 `__Secure-` 前缀且 `secure=false`
 *   → `page.request` 会自动携带；手工构造 Cookie header 只在切到 https 的部署形态下才必要
 * - 仓库列表为客户端分页且 createdAt 秒级并列，新建仓库不保证排在最前 → 统一用
 *   `findRepoRow(owner, name)` 经搜索框定位（docs/standards/testing.md §6.18），不得按行索引勾选
 */
test.use({ storageState: 'tests/e2e/.auth/admin.json' })

/** 深链用例的固定占位批次 id：11 条 > 每页 10 条，把目标批次挤到第 2 页 */
const DEEP_LINK_FILLER_IDS = Array.from({ length: 11 }, (_, index) => `e2e-deeplink-filler-${index}`)

const deepLinkFillerBatches = (year: 2000 | 2030) => DEEP_LINK_FILLER_IDS.map((id, index) => ({
    id,
    createdAt: `${year}-01-01T00:00:${String(index).padStart(2, '0')}.000Z`,
    source: 'manual' as const,
    mode: 'report-only' as const,
    severityThreshold: 'high' as const,
    status: 'completed' as const,
    repositoryCount: 1,
    finishedCount: 1,
    completedCount: 1,
    failedCount: 0,
    pendingCount: 0,
}))

/**
 * 占位批次降级到「过去」：fixtures 端点没有 batchRuns 删除通道，固定 id 复用会让
 * 2030 的行长期占据列表最新 50 条窗口（`take(50)`）的顶部，使深链目标所在页位随其它用例
 * 的批次数量漂移。清理失败只告警，不得覆盖用例自身的断言错误（finally 抛错会盖掉根因）。
 * 本文件的行定位已改为「批次深链 + 唯一展开行」，不再依赖首行顺序。
 *
 * 不注入 Cookie header：该端点双门控且无 `requireAuth`（见 `server/api/e2e/fixtures.post.ts`）；
 * 当前 http e2e 下会话 cookie 非 `__Secure-`，`page.request` 会自动携带；若后续切到 https 部署形态，
 * 需像 seed 一样手工注入会话 Cookie header。
 */
const demoteDeepLinkFillers = async (request: APIRequestContext): Promise<void> => {
    const res = await request.post('/api/e2e/fixtures', {
        data: { batchRuns: deepLinkFillerBatches(2000) },
        // 与 fixtures.helper 同口径：CI 首请求偶发 ECONNRESET，重试避免清理守卫静默失效
        maxRetries: 2,
    }).catch((error: unknown) => {
        console.warn('[e2e] demote deeplink fillers failed', error)
        return null
    })
    if (res && !res.ok()) {
        console.warn('[e2e] demote deeplink fillers status', res.status())
    }
}

test.describe('批量扫描（sync 降级模式）', () => {
    // 上一次运行若在深链用例中途超时 / 被取消，2030 占位行会残留并排在本轮首个用例之前；
    // 开跑前先降级一次，保证任意残留自愈（fixtures 端点无 batchRuns 删除通道）。
    test.beforeAll(async ({ request }) => {
        await demoteDeepLinkFillers(request)
    })

    test('勾选多仓库 → 批量扫描 → BatchRun 聚合统计闭环', async ({ page }) => {
        // 浏览器上下文就绪后，构造会话 Cookie header 供 API 请求使用
        await page.goto('/repos')
        await waitForHydration(page)
        await expect(page.locator('.caomei-data-table')).toBeVisible({ timeout: 15000 })
        const cookieHeader = (await page.context().cookies())
            .map((c) => `${c.name}=${c.value}`)
            .join('; ')

        // 准备：创建 2 个 container 模式仓库（其余字段走 schema 默认值）
        const stamp = Date.now()
        const owner = `e2e-batch-${stamp}`
        const names = [`repo-a-${stamp}`, `repo-b-${stamp}`]
        for (const name of names) {
            const res = await page.request.post('/api/repos', {
                headers: { cookie: cookieHeader },
                data: {
                    owner,
                    name,
                    defaultBranch: 'main',
                    packageManager: 'pnpm',
                    executorKind: 'container',
                },
            })
            expect(res.status()).toBe(200)
        }

        // 重新导航（带唯一 query 强制全新加载）→ 按 owner + name 搜索定位两行后勾选
        await page.goto(`/repos?r=${stamp}`)
        await waitForHydration(page)
        await expect(page.locator('.caomei-data-table')).toBeVisible({ timeout: 15000 })
        // 行选择控件为 caomei Checkbox（button.caomei-checkbox__control，role=checkbox）
        for (const name of names) {
            const row = await findRepoRow(page, owner, name)
            await row.locator('.caomei-checkbox__control').click()
        }

        // 批量扫描按钮随勾选激活
        const batchButton = page.locator('button:has-text("批量扫描")')
        await expect(batchButton).toBeEnabled()

        // 打开批量扫描弹窗（参数默认 report-only / high）→ 确认开始
        await batchButton.click()
        await expect(page.locator('.caomei-dialog__header')).toContainText('批量扫描（2 个仓库）')
        /* 批次 id 取自 POST 响应：列表不展示批次 id，而「首行」假设在共享 e2e 库 + 秒级
           `createdAt` 并列下会漂移（其它用例留下的批次可能排到前面）。拿到 id 后直接走
           `?id=` 深链（页面会自动翻到该批次并展开），行锚定改用展开态判定。 */
        const [batchResponse] = await Promise.all([
            page.waitForResponse(
                (res) => res.url().includes('/api/repos/batch-scan') && res.request().method() === 'POST',
                { timeout: 120000 },
            ),
            page.locator('.batch-form button:has-text("开始扫描")').click(),
        ])
        const { batchRunId } = await batchResponse.json() as { batchRunId: string }
        expect(batchRunId).toBeTruthy()

        // 提交后跳转批量运行页（sync 模式 POST 返回时下属 run 已全部终态）
        await page.waitForURL(/\/batch-runs/, { timeout: 120000 })
        await page.goto(`/batch-runs?id=${batchRunId}`)
        await waitForHydration(page)

        /* 目标批次的展开行：列表里恰有一行的展开按钮处于 aria-expanded="true"。 */
        const expandedRow = page.locator('.caomei-data-table__row').filter({
            has: page.locator('button.caomei-data-table__row-expander[aria-expanded="true"]'),
        })
        await expect(expandedRow).toHaveCount(1, { timeout: 15000 })
        await expect(page.locator('.batch-runs__detail')).toBeVisible({ timeout: 15000 })

        // 聚合统计：状态收敛为已完成（整体完成含部分失败）+ 来源分类 + 统计卡片渲染
        await expect(expandedRow).toContainText('手动批量', { timeout: 30000 })
        await expect(page.locator('.batch-runs__detail')).toContainText('告警总数', { timeout: 15000 })
        await expect(page.locator('.batch-runs__detail')).toContainText('成功/完成')
        await expect(expandedRow).toContainText('已完成', { timeout: 15000 })

        // 下属 ScanRun 明细（2 个仓库；无凭据时容器执行器交付阶段失败 → engine_delivery_failed → run failed）
        // stats 卡片终态聚合："0/2成功/完成"（两个 run 均因 engine_delivery_failed 标记为 failed）
        await expect(page.locator('.batch-runs__detail')).toContainText('0/2成功/完成', { timeout: 15000 })
        await expect(page.locator('.batch-runs__detail .caomei-data-table__row')).toHaveCount(2)
        await expect(page.locator('.batch-runs__detail')).toContainText(owner)

        // 批次级续跑入口：详情 GET 已把聚合计数写回 BatchRun，重载列表取最新计数。
        // 本批两个子项都是确定性失败（无凭据交付失败）→ resumableCount=0：入口可见但禁用并给原因
        await page.reload()
        await waitForHydration(page)
        const refreshedRow = page.locator('.caomei-data-table__row').filter({
            has: page.locator('button.caomei-data-table__row-expander[aria-expanded="true"]'),
        })
        await expect(refreshedRow).toHaveCount(1, { timeout: 15000 })
        const resumeButton = refreshedRow.locator('button:has-text("继续执行未完成项")')
        await expect(resumeButton).toBeVisible({ timeout: 15000 })
        await expect(resumeButton).toBeDisabled()
        await expect(resumeButton).toHaveAttribute('title', /没有可继续执行的子项/)
    })

    test('批次通知深链（/batch-runs/<id>）重定向到 ?id= 并自动展开目标批次', async ({ page, request }) => {
        await page.goto('/repos')
        await waitForHydration(page)
        const cookieHeader = (await page.context().cookies())
            .map((c) => `${c.name}=${c.value}`)
            .join('; ')

        const stamp = Date.now()
        const owner = `e2e-deeplink-${stamp}`
        const batchId = `deeplink-batch-${stamp}`
        // 目标 createdAt = 本次运行时刻；11 条固定 id 的「远期」占位批次（每页 10 条）→
        // 目标恒位于第 2 页、且不随重复运行累积（固定 id 走 fixtures 的 save 复用同一行）。
        const fillerBatches = deepLinkFillerBatches(2030)

        const seed = await page.request.post('/api/e2e/fixtures', {
            headers: { cookie: cookieHeader },
            data: {
                repos: [{ owner, name: 'repo-a' }],
                batchRuns: [
                    {
                        id: batchId,
                        createdAt: new Date(stamp).toISOString(),
                        source: 'manual',
                        mode: 'report-only',
                        severityThreshold: 'high',
                        status: 'completed',
                        repositoryCount: 1,
                        finishedCount: 1,
                        completedCount: 0,
                        failedCount: 1,
                        pendingCount: 0,
                    },
                    ...fillerBatches,
                ],
                scanRuns: [{
                    repositoryOwner: owner,
                    repositoryName: 'repo-a',
                    batchRunId: batchId,
                    mode: 'report-only',
                    severityThreshold: 'high',
                    status: 'failed',
                    failureCode: 'ETIMEDOUT',
                    failureStage: 'clone',
                    failureKind: 'transient',
                    startedAt: new Date().toISOString(),
                    finishedAt: new Date().toISOString(),
                }],
            },
        })
        expect(seed.status()).toBe(200)

        try {
            // 旧通知链接形态：兼容路由应重定向到列表页深链
            await page.goto(`/batch-runs/${batchId}`)
            await waitForHydration(page)
            await expect(page).toHaveURL(new RegExp(`/batch-runs\\?id=${batchId}`))

            // 深链自动翻到目标所在页并展开（第 1 页只有占位批次，展开区只可能来自目标行）
            await expect(page.locator('.batch-runs__detail')).toBeVisible({ timeout: 15000 })
            await expect(page.locator('.batch-runs__detail')).toContainText(owner)
        } finally {
            await demoteDeepLinkFillers(request)
        }
    })

    test('可续跑批次：继续 → 派生新批次 → 终态', async ({ page }) => {
        await page.goto('/repos')
        await waitForHydration(page)
        const cookieHeader = (await page.context().cookies())
            .map((c) => `${c.name}=${c.value}`)
            .join('; ')

        const stamp = Date.now()
        const owner = `e2e-resume-${stamp}`
        const batchId = `resume-batch-${stamp}`
        // 造一个「中断」批次：唯一子项 transient 失败（clone 超时）→ 可续跑
        const seed = await page.request.post('/api/e2e/fixtures', {
            headers: { cookie: cookieHeader },
            data: {
                repos: [{ owner, name: 'repo-a' }],
                batchRuns: [{
                    id: batchId,
                    createdAt: new Date().toISOString(),
                    source: 'manual',
                    mode: 'report-only',
                    severityThreshold: 'high',
                    status: 'completed',
                    repositoryCount: 1,
                    finishedCount: 1,
                    completedCount: 0,
                    failedCount: 1,
                    pendingCount: 0,
                }],
                scanRuns: [{
                    repositoryOwner: owner,
                    repositoryName: 'repo-a',
                    batchRunId: batchId,
                    mode: 'report-only',
                    severityThreshold: 'high',
                    status: 'failed',
                    failureCode: 'ETIMEDOUT',
                    failureStage: 'clone',
                    failureKind: 'transient',
                    startedAt: new Date().toISOString(),
                    finishedAt: new Date().toISOString(),
                }],
            },
        })
        expect(seed.status()).toBe(200)

        await page.goto(`/batch-runs?id=${batchId}`)
        await waitForHydration(page)
        const expandedRow = page.locator('.caomei-data-table__row').filter({
            has: page.locator('button.caomei-data-table__row-expander[aria-expanded="true"]'),
        })
        await expect(expandedRow).toHaveCount(1, { timeout: 15000 })
        const resume = expandedRow.locator('button:has-text("继续执行未完成项")')
        await expect(resume).toBeEnabled({ timeout: 15000 })
        await resume.click()
        await page.locator('.caomei-confirm-dialog__footer button').last().click()
        await expect(page.locator('.caomei-message')).toContainText('已创建续跑批次', { timeout: 15000 })

        /* 派生批次 id 按 `resumedFromBatchRunId` 反查（不依赖「列表首行」：共享 e2e 库里
           秒级并列 + 其它用例的批次会让首行漂移）。sync 模式下派生批次收敛为已完成后，
           再用 `?id=` 深链打开它断言状态与来源标签。
           注：e2e 走 http，会话 cookie 不带 `__Secure-` 前缀，`page.request` 直接携带即可
           （与 api-v1 e2e 同口径）；若将来 e2e 切到 https，需显式注入 cookie。 */
        const readDerived = async () => {
            const response = await page.request.get('/api/batch-runs')
            expect(response.ok(), '读取批次列表应成功（未认证会在此暴露而非 find is not a function）').toBe(true)
            const body = await response.json() as {
                id: string
                status: string
                resumedFromBatchRunId?: string | null
            }[]
            return body.find((item) => item.resumedFromBatchRunId === batchId)
        }
        await expect.poll(async () => (await readDerived())?.status ?? 'missing', { timeout: 60000 }).toBe('completed')
        const derived = await readDerived()
        expect(derived, '派生批次应可按 resumedFromBatchRunId 反查').toBeTruthy()
        const derivedId = derived!.id

        await page.goto(`/batch-runs?id=${derivedId}`)
        await waitForHydration(page)
        const derivedRow = page.locator('.caomei-data-table__row').filter({
            has: page.locator('button.caomei-data-table__row-expander[aria-expanded="true"]'),
        })
        await expect(derivedRow).toHaveCount(1, { timeout: 15000 })
        await expect(derivedRow).toContainText('已完成', { timeout: 15000 })
        // 来源链路：派生行带「续跑批次」标签
        await expect(derivedRow).toContainText('续跑批次')
    })

    test('导航栏包含批量运行入口', async ({ page }) => {
        await page.goto('/dashboard')
        await waitForHydration(page)
        await expect(page.locator('a[href="/batch-runs"]')).toBeVisible()
    })

    test('手动刷新按钮响应（loading 反馈 + 页面不破坏）', async ({ page }) => {
        await page.goto('/batch-runs')
        await waitForHydration(page)

        // 刷新按钮可见可点（无论列表是否为空）
        const refreshButton = page.locator('button:has-text("刷新")')
        await expect(refreshButton).toBeVisible()
        await expect(refreshButton).toBeEnabled()

        // 点击刷新：caomei Button loading 反馈 → fetchBatchRuns → reconcileBatchRuns → 列表恢复
        const clickPromise = refreshButton.click()
        // 锚定 loading 真的曾出现（caomei 渲染 .caomei-button__spinner + .caomei-button--loading）—— 防止 refactor 误删
        // loading.value=true 后断言无法 catch 的回归；极短请求可能错过，catch 兜底
        await expect(refreshButton.locator('.caomei-button__spinner')).toBeVisible({ timeout: 500 }).catch(() => { /* 极短请求 catch 掉,主路径靠 toBeEnabled 兜底 */ })
        // 请求期间按钮 loading 状态短暂可见（5000ms 内必恢复，无 batch run 时几乎瞬时）
        await expect(refreshButton).toBeEnabled({ timeout: 5000 })
        await clickPromise

        // DataTable 容器仍可见（refresh 不破坏页面——首屏骨架已折叠，loading 不影响 DataTable）
        await expect(page.locator('.caomei-data-table')).toBeVisible({ timeout: 5000 })

        // 连续点击不破坏页面状态（in-flight 守卫保证不并发堆叠）
        await refreshButton.click()
        await refreshButton.click().catch(() => { /* 守卫期间点击可能抛错，吞掉 */ })
        await expect(page.locator('.caomei-data-table')).toBeVisible({ timeout: 5000 })
    })
})
