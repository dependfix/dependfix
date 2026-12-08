// repo-row.helper.ts — 仓库列表行的稳定性定位（e2e）。
//
// 背景（2026-12-08 稳定性收口）：仓库列表是**客户端分页**（每页 10 条）且服务端按 `createdAt DESC` 排序；
// SQLite 的 `createdAt` 为秒级精度，同一秒内创建的多个仓库排序并列，新建仓库可能落在
// 后续页 → 直接按行文本等待会超时（scan-config / repos-crud 的历史 flake 主因）。
// 用列表搜索框把目标缩到唯一行：既稳定，也保持用户真实操作路径。

import { expect, type Locator, type Page } from '@playwright/test'

/**
 * 在仓库列表搜索并等待目标行可见，返回该行 locator。
 *
 * 调用前需已 `goto('/repos')` 且完成 hydration；搜索输入为受控组件，`fill` 会触发过滤。
 * 仓库唯一键是 `owner + name`：同一 owner 下多仓库时必须传 `name` 收窄到唯一行
 * （搜索只按 owner 过滤会把同 owner 的行全部留下，strict 模式会失败）。
 */
export async function findRepoRow(page: Page, owner: string, name?: string): Promise<Locator> {
    const search = page.locator('#repos-filter-search')
    await expect(search).toBeVisible({ timeout: 15000 })
    await search.fill(owner)
    // fill 未生效时不得退化成「全表按文本等待」：显式锁定搜索值
    await expect(search).toHaveValue(owner)
    const row = page.locator('.caomei-data-table__row').filter({ hasText: owner })
    if (name) {
        await expect(row.filter({ hasText: name })).toBeVisible({ timeout: 15000 })
        return row.filter({ hasText: name })
    }
    await expect(row).toBeVisible({ timeout: 15000 })
    return row
}
