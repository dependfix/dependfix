import { expect, test } from '@playwright/test'
import { waitForHydration } from './helpers/hydration.helper'

/**
 * 长耗时 / 超时披露的浏览器证据（admin 运行详情 + viewer 只读可见性）。
 * 运行详情挂载 repo-history-dialog（/scans?run=）与 run-detail-dialog（alerts 侧栏）共用 `run-long-running` 组件。
 */
test.use({ storageState: 'tests/e2e/.auth/admin.json' })

/**
 * 长耗时 / 超时披露：已完成 run 展示验证超时记录（命令 / 耗时 / 上限 / 缺口）；
 * 运行级 execution_timeout 展示合成摘要，历史无明细时给提示；普通 run 不渲染该区块。
 */
test('case 13: 运行详情展示验证超时披露与执行超时摘要', async ({ page }) => {
    const stamp = Date.now()
    const owner = `e2e-scans-long-${stamp}`
    const name = `app-${stamp}`
    const created = await page.request.post('/api/e2e/fixtures', {
        data: {
            repos: [{ owner, name }],
            scanRuns: [
                {
                    repositoryOwner: owner,
                    repositoryName: name,
                    status: 'completed',
                    mode: 'fix',
                    summary: {
                        alertsFound: 0,
                        alertsFixed: 0,
                        verificationsPassed: 4,
                        verificationsFailed: 1,
                        verificationTimeouts: 2,
                        verificationTimeoutRecords: [
                            {
                                repository: `${owner}/${name}`,
                                command: 'pnpm test',
                                durationMs: 699819,
                                timeoutMs: 600000,
                                gapMs: 99819,
                            },
                            {
                                repository: `${owner}/${name}`,
                                command: 'pnpm lint',
                                durationMs: 831091,
                            },
                        ],
                    },
                    exitCode: 0,
                },
                {
                    repositoryOwner: owner,
                    repositoryName: name,
                    status: 'failed',
                    mode: 'fix',
                    summary: {
                        executionTimeout: {
                            code: 'execution_timeout',
                            limitMs: 1800000,
                            durationMs: 1800600,
                            gapMs: 600,
                            command: 'pnpm test',
                            commandTimeoutMs: 600000,
                            phase: 'verify',
                        },
                    },
                    error: { code: 'execution_timeout', message: '执行超时（30 分钟上限）' },
                },
                {
                    // 历史 execution_timeout：无 summary / 无命令明细 → 仅提示历史记录未保存明细
                    repositoryOwner: owner,
                    repositoryName: name,
                    status: 'failed',
                    mode: 'fix',
                    error: { code: 'execution_timeout', message: '执行超时' },
                },
                {
                    // 负向：普通 completed run 不渲染长耗时区块
                    repositoryOwner: owner,
                    repositoryName: name,
                    status: 'completed',
                    mode: 'fix',
                    summary: { alertsFound: 1, alertsFixed: 0, alertsUnfixed: 1 },
                    exitCode: 0,
                },
            ],
        },
    })
    expect(created.status()).toBe(200)
    const { scanRuns } = await created.json() as { scanRuns: { id: string }[] }
    const [timeoutRun, executionTimeoutRun, legacyTimeoutRun, normalRun] = scanRuns

    await page.goto(`/scans?run=${timeoutRun!.id}`)
    await waitForHydration(page)
    const dialog = page.locator('.caomei-dialog__content')
    await expect(dialog).toBeVisible({ timeout: 15000 })
    const section = dialog.locator('.run-long-running')
    await expect(section).toContainText('长耗时 / 超时披露')
    await expect(section).toContainText('验证超时 2 次')
    await expect(section).toContainText('pnpm test')
    await expect(section).toContainText('耗时 699819ms')
    await expect(section).toContainText('上限 600000ms')
    await expect(section).toContainText('预算缺口 99819ms')
    // 历史 / 未知上限：显示「未记录」而不是编造数值
    await expect(section).toContainText('pnpm lint')
    await expect(section).toContainText('耗时 831091ms')
    await expect(section).toContainText('上限未记录')
    await expect(section).toContainText('预算缺口未记录')

    await page.goto(`/scans?run=${executionTimeoutRun!.id}`)
    await waitForHydration(page)
    await expect(dialog).toBeVisible({ timeout: 15000 })
    const execSection = dialog.locator('.run-long-running')
    await expect(execSection).toContainText('执行超时')
    await expect(execSection).toContainText('超时命令：pnpm test')
    await expect(execSection).toContainText('已运行 1800600ms')
    await expect(execSection).toContainText('执行上限 1800000ms')
    await expect(execSection).toContainText('超限 600ms')
    await expect(execSection).toContainText('命令上限 600000ms')
    await expect(execSection).toContainText('修复后验证')
    // 运行级超时仍未产出业务结果：结果缺失提示保持可见，不得展示告警计数
    await expect(dialog.locator('.repo-history__outcome')).toContainText('结果缺失')

    await page.goto(`/scans?run=${legacyTimeoutRun!.id}`)
    await waitForHydration(page)
    await expect(dialog).toBeVisible({ timeout: 15000 })
    await expect(dialog.locator('.run-long-running')).toContainText('历史记录未保存超时命令 / 耗时明细')

    await page.goto(`/scans?run=${normalRun!.id}`)
    await waitForHydration(page)
    await expect(dialog).toBeVisible({ timeout: 15000 })
    await expect(dialog.locator('.run-long-running')).toHaveCount(0)
})

test.describe('viewer 可查看长耗时 / 超时披露', () => {
    test.use({ storageState: 'tests/e2e/.auth/viewer.json' })

    test('viewer 可查看运行详情的长耗时 / 超时披露', async ({ page }) => {
        const stamp = Date.now()
        const owner = `e2e-viewer-long-${stamp}`
        const name = `app-${stamp}`
        const created = await page.request.post('/api/e2e/fixtures', {
            data: {
                repos: [{ owner, name }],
                scanRuns: [{
                    repositoryOwner: owner,
                    repositoryName: name,
                    status: 'failed',
                    mode: 'fix',
                    summary: {
                        executionTimeout: {
                            code: 'execution_timeout',
                            limitMs: 1800000,
                            durationMs: 1800600,
                            gapMs: 600,
                            command: 'pnpm test',
                            commandTimeoutMs: 600000,
                            phase: 'verify',
                        },
                    },
                    error: { code: 'execution_timeout', message: '执行超时（30 分钟上限）' },
                }],
            },
        })
        expect(created.status()).toBe(200)
        const { scanRuns } = await created.json() as { scanRuns: { id: string }[] }

        await page.goto(`/scans?run=${scanRuns[0]!.id}`)
        await waitForHydration(page)
        const dialog = page.locator('.caomei-dialog__content')
        await expect(dialog).toBeVisible({ timeout: 15000 })
        await expect(dialog.locator('.run-long-running')).toContainText('超时命令：pnpm test')
        await expect(dialog.locator('.run-long-running')).toContainText('已运行 1800600ms')
    })

})
