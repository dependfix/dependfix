import { test, expect } from '@playwright/test'
import { waitForHydration } from './helpers/hydration.helper'

/** caomei-ui 1.9.1 reduced-motion 加载指示回归（平台旧脉冲覆盖已移除）。 */
test.describe('reduced-motion 加载指示', () => {
    test('登录按钮 loading 采用库内静态虚线环与中心点，不再走平台脉冲', async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' })

        let releaseSignIn: (() => void) | undefined
        const signInGate = new Promise<void>((resolve) => {
            releaseSignIn = resolve
        })
        // 延迟真实登录请求，稳定观察 loading 态；放行后由服务端返回 401 并恢复按钮
        await page.route('**/api/auth/sign-in/email', async (route) => {
            await signInGate
            await route.continue()
        })

        await page.goto('/login')
        await waitForHydration(page)
        await page.locator('input#email').fill('reduced-motion@dependfix.test')
        await page.locator('input#password').fill('wrong-password')

        const submit = page.locator('form.auth-form button[type="submit"]')
        await submit.click()

        const spinner = submit.locator('.caomei-button__spinner')
        try {
            await expect(spinner).toBeVisible()
            await expect(submit).toHaveAttribute('aria-busy', 'true')

            const style = await spinner.evaluate((el) => {
                const spinnerStyle = getComputedStyle(el)
                const afterStyle = getComputedStyle(el, '::after')
                return {
                    animationName: spinnerStyle.animationName,
                    borderStyle: spinnerStyle.borderStyle,
                    afterContent: afterStyle.content,
                    afterWidth: afterStyle.width,
                }
            })
            // 1.9.1 内建 reduced-motion：不旋转 + 静态虚线环 + 中心点；旧平台 pulse 不再命中
            expect(style.animationName).toBe('none')
            expect(style.borderStyle).toContain('dashed')
            expect(style.afterContent).not.toBe('none')
            expect(style.afterWidth).not.toBe('0px')
        } finally {
            releaseSignIn?.()
        }

        await expect(page.locator('.caomei-message--danger')).toContainText('登录失败：邮箱或密码错误')
        await expect(submit).not.toHaveAttribute('aria-busy', 'true')
        await expect(spinner).toHaveCount(0)
    })
})
