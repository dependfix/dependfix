import { expect, test } from '@playwright/test'
import { apiSignUp, pageSignIn } from './helpers/auth.helper'
import { authedCookieHeader } from './helpers/auth-cookie.helper'
import { waitForHydration } from './helpers/hydration.helper'
import { findRepoRow } from './helpers/repo-row.helper'

/**
 * 仓库级管理员（repo_admin）权限与界面可见性 e2e（见 docs/design/governance/platform-permission-delivery-m83.md §3.3）。
 *
 * 覆盖：管理端分配仓库管理员 → repo_admin 访问 / 写关联仓库 → 未关联仓库 403 与按钮禁用 →
 * 撤销后旧会话立即 403；并校验仓库编辑表单的仓库管理员多选回显与保存。
 */

const ORIGIN = 'http://127.0.0.1:3101'
const REPO_ADMIN_USER = {
    email: 'e2e-repo-admin@dependfix.test',
    password: 'E2eRepoAdmin123',
    name: 'E2E Repo Admin',
}

test.use({ storageState: 'tests/e2e/.auth/admin.json' })

test('repository admin assignment, write boundary, UI visibility and revocation', async ({ page, browser }) => {
    const stamp = Date.now().toString(36)
    const adminCookies = await authedCookieHeader(page)
    const authHeaders = { cookie: adminCookies, origin: ORIGIN }

    // 1. admin 创建两个仓库（一个稍后关联，一个保持未关联）
    const createRepo = async (owner: string) => {
        const res = await page.context().request.post('/api/repos', {
            headers: authHeaders,
            data: {
                owner,
                name: 'app',
                platform: 'github',
                packageManager: 'pnpm',
                defaultBranch: 'main',
                executorKind: 'container',
                note: 'initial',
            },
        })
        expect(res.status()).toBe(200)
        return (await res.json()) as { id: string }
    }
    const assignedOwner = `ra-assigned-${stamp}`
    const unassignedOwner = `ra-unassigned-${stamp}`
    const assigned = await createRepo(assignedOwner)
    const unassigned = await createRepo(unassignedOwner)

    // 2. 注册（幂等）专用 repo_admin 账号并由 admin 赋角色
    await apiSignUp(page.context().request, REPO_ADMIN_USER)
    const listRes = await page.context().request.get('/api/auth/admin/list-users', { headers: authHeaders })
    expect(listRes.status()).toBe(200)
    const listBody = await listRes.json() as { users?: { id: string, email: string }[] } | { id: string, email: string }[]
    const users = Array.isArray(listBody) ? listBody : (listBody.users ?? [])
    const repoAdmin = users.find((user) => user.email === REPO_ADMIN_USER.email)
    expect(repoAdmin).toBeTruthy()
    const repoAdminId = repoAdmin!.id

    const setRoleRes = await page.context().request.post('/api/auth/admin/set-role', {
        headers: authHeaders,
        data: { userId: repoAdminId, role: 'repo_admin' },
    })
    expect([200, 201]).toContain(setRoleRes.status())

    // 3. admin 在仓库编辑弹窗中通过多选分配仓库管理员（UI 保存路径）
    const initialAccess = await page.context().request.get(`/api/repos/${assigned.id}/access`, { headers: authHeaders })
    expect(initialAccess.status()).toBe(200)
    expect((await initialAccess.json() as { userIds: string[] }).userIds).not.toContain(repoAdminId)

    await page.goto('/repos')
    await waitForHydration(page)
    const adminRow = await findRepoRow(page, assignedOwner, 'app')
    await adminRow.locator('button[aria-label="编辑"]').click()
    const dialog = page.locator('.caomei-dialog__content')
    await expect(dialog).toContainText('编辑仓库', { timeout: 15000 })
    const repoAdminField = dialog.locator('.repo-form__field').filter({ has: page.locator('label[for="repoAdmins"]') })
    await expect(repoAdminField).toBeVisible()
    await expect(repoAdminField).not.toContainText(REPO_ADMIN_USER.email)
    const saveButton = dialog.locator('button:has-text("保存")')
    await expect(saveButton).toBeEnabled({ timeout: 15000 })
    await page.locator('#repoAdmins').click()
    await page.getByRole('option', { name: new RegExp(REPO_ADMIN_USER.email) }).click()
    await repoAdminField.locator('.caomei-multi-select__icon').click()
    await expect(page.locator('.caomei-multi-select__content')).toBeHidden()
    await saveButton.click()
    await expect(page.locator('.caomei-message--success')).toContainText('仓库已更新', { timeout: 15000 })

    const accessAfterAssign = await page.context().request.get(`/api/repos/${assigned.id}/access`, { headers: authHeaders })
    const accessBody = await accessAfterAssign.json() as { users: { id: string, email: string }[], userIds: string[] }
    expect(accessBody.users.some((user) => user.email === REPO_ADMIN_USER.email)).toBe(true)
    // 负向断言：非 repo_admin 的 viewer 不出现在可分配用户列表
    expect(accessBody.users.some((user) => user.email === 'e2e-viewer@dependfix.test')).toBe(false)
    expect(accessBody.userIds).toEqual([repoAdminId])

    // 4. repo_admin 登录并验证写边界（关联仓库可写、未关联 403）
    const raContext = await browser.newContext({ baseURL: ORIGIN })
    const raPage = await raContext.newPage()
    await pageSignIn(raPage, REPO_ADMIN_USER)
    const raCookies = await authedCookieHeader(raPage)
    const raHeaders = { cookie: raCookies, origin: ORIGIN }

    const reposRes = await raPage.context().request.get('/api/repos', { headers: raHeaders })
    expect(reposRes.status()).toBe(200)
    const repoRows = await reposRes.json() as { id: string, canWrite: boolean }[]
    expect(repoRows.find((row) => row.id === assigned.id)?.canWrite).toBe(true)
    expect(repoRows.find((row) => row.id === unassigned.id)?.canWrite).toBe(false)

    const updateAssigned = await raPage.context().request.put(`/api/repos/${assigned.id}`, {
        headers: raHeaders,
        data: { note: 'repo-admin-updated' },
    })
    expect(updateAssigned.status()).toBe(200)
    const updateUnassigned = await raPage.context().request.put(`/api/repos/${unassigned.id}`, {
        headers: raHeaders,
        data: { note: 'should-fail' },
    })
    expect(updateUnassigned.status()).toBe(403)
    expect((await updateUnassigned.json() as { data?: { code?: string } }).data?.code).toBe('REPO_ACCESS_DENIED')

    const aiAssigned = await raPage.context().request.post(`/api/repos/${assigned.id}/ai-config`, {
        headers: raHeaders,
        data: { aiEnabled: false },
    })
    expect(aiAssigned.status()).toBe(200)
    const aiUnassigned = await raPage.context().request.post(`/api/repos/${unassigned.id}/ai-config`, {
        headers: raHeaders,
        data: { aiEnabled: false },
    })
    expect(aiUnassigned.status()).toBe(403)

    // 5. UI 可见性：repo_admin 对未分配仓库的写按钮禁用、已分配仓库可点；编辑弹窗不出现管理员分配区
    await raPage.goto('/repos')
    await waitForHydration(raPage)
    const assignedRow = await findRepoRow(raPage, assignedOwner, 'app')
    await expect(assignedRow.locator('button[aria-label="编辑"]')).toBeEnabled()
    await expect(assignedRow.locator('button[aria-label="删除"]')).toBeEnabled()
    await expect(assignedRow.locator('button[aria-label="触发扫描"]')).toBeEnabled()
    const unassignedRow = await findRepoRow(raPage, unassignedOwner, 'app')
    await expect(unassignedRow.locator('button[aria-label="编辑"]')).toBeDisabled()
    await expect(unassignedRow.locator('button[aria-label="删除"]')).toBeDisabled()
    await expect(unassignedRow.locator('button[aria-label="触发扫描"]')).toBeDisabled()

    // 搜索框切到未分配仓库后需重新定位已分配仓库行
    const assignedRowAgain = await findRepoRow(raPage, assignedOwner, 'app')
    await assignedRowAgain.locator('button[aria-label="编辑"]').click()
    const raDialog = raPage.locator('.caomei-dialog__content')
    await expect(raDialog).toContainText('编辑仓库', { timeout: 15000 })
    await expect(raDialog.locator('#repoAdmins')).toHaveCount(0)

    // 6. 撤销授权后旧会话立即 403（不重新登录）
    const revokeRes = await page.context().request.put(`/api/repos/${assigned.id}/access`, {
        headers: authHeaders,
        data: { userIds: [] },
    })
    expect(revokeRes.status()).toBe(200)

    const revoked = await raPage.context().request.put(`/api/repos/${assigned.id}`, {
        headers: raHeaders,
        data: { note: 'revoked' },
    })
    expect(revoked.status()).toBe(403)
    expect((await revoked.json() as { data?: { code?: string } }).data?.code).toBe('REPO_ACCESS_DENIED')
    await raContext.close()
})
