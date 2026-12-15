// upgrade-alert-override-protect.test.ts
// 间接依赖 override 路径的 overrides 保护名单覆盖。
// 该路径（upgradeAlert 的 `not found in dependencies` 回退分支）此前零覆盖。
import { describe, expect, it, vi } from 'vitest'
import type { AlertFixOutcome, NormalizedSecurityAlert } from '@dependfix/core'

const { mockUpgradeDependency, mockOverrideTransitiveDependency } = vi.hoisted(() => ({
    mockUpgradeDependency: vi.fn(),
    mockOverrideTransitiveDependency: vi.fn(),
}))

vi.mock('../fixers/dependency', () => ({
    upgradeDependency: mockUpgradeDependency,
    overrideTransitiveDependency: mockOverrideTransitiveDependency,
}))

import { upgradeAlert } from './upgrade-alert'

const alert = {
    id: 1,
    source: 'dependabot',
    repository: 'foo/bar',
    manifestPath: 'package.json',
    packageName: 'decode-uri-component',
    recommendedVersion: '0.5.0',
    upstreamId: 'dependabot:1',
} as NormalizedSecurityAlert

const secondAlert = {
    ...alert,
    id: 2,
    upstreamId: 'dependabot:2',
} as NormalizedSecurityAlert

function makeCtx(overrideProtect?: Record<string, string[]>) {
    return {
        config: { dryRun: false, overrideProtect } as never,
        logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } as never,
        workDir: '/tmp/m294',
        allErrors: [] as { category?: string, message: string }[],
        alertOutcomes: new Map<string, AlertFixOutcome>(),
        summary: { alertsSkipped: 0, alertsSkippedByReason: {} as Record<string, number> },
    }
}

describe('upgradeAlert overrides 保护名单（间接依赖 override 路径）', () => {
    it('保护命中：不调用 override 写入 + 记 OVERRIDE_PROTECTED + noOp + skipped 计 1 次', async () => {
        mockUpgradeDependency.mockReset()
        mockOverrideTransitiveDependency.mockReset()
        mockUpgradeDependency.mockResolvedValue({ success: false, error: 'decode-uri-component not found in dependencies' })

        const ctx = makeCtx({ 'foo/bar': ['decode-uri-component'] })
        const action = await upgradeAlert(ctx as never, alert)

        // 关键：命中保护则不进入 override 写入路径
        expect(mockOverrideTransitiveDependency).not.toHaveBeenCalled()
        expect(action.noOp).toBe(true)
        expect(action.strategy).toBe('override-protected')
        expect(action.success).toBe(true)
        // 报告记录判定依据（含命中模式）
        expect(ctx.allErrors).toHaveLength(1)
        expect(ctx.allErrors[0].category).toBe('OVERRIDE_PROTECTED')
        expect(ctx.allErrors[0].message).toContain('foo/bar')
        // skipped 恰好计 1 次（不得与调用侧重复计数），且按原因归组
        expect(ctx.summary.alertsSkipped).toBe(1)
        expect(ctx.summary.alertsSkippedByReason['override-protected']).toBe(1)
    })

    it('peer-only 不可自动修复：记 peer-only 跳过 + noOp，不计失败', async () => {
        mockUpgradeDependency.mockReset()
        mockOverrideTransitiveDependency.mockReset()
        mockUpgradeDependency.mockResolvedValue({ success: false, error: 'decode-uri-component not found in dependencies' })
        mockOverrideTransitiveDependency.mockResolvedValue({
            packageName: 'decode-uri-component',
            fromVersion: '8.3.1',
            toVersion: '',
            isMajor: false,
            success: false,
            manualReview: true,
            error: 'manual review: peer-only instances do not follow pnpm overrides — 8.3.1 remain below 8.3.3; changes rolled back',
        })

        const ctx = makeCtx()
        const action = await upgradeAlert(ctx as never, alert)

        // 不计 failed：success=true + noOp（调用侧 continue），跳过按原因归组
        expect(action.success).toBe(true)
        expect(action.noOp).toBe(true)
        expect(action.error).toContain('manual review: peer-only')
        expect(ctx.summary.alertsSkipped).toBe(1)
        expect(ctx.summary.alertsSkippedByReason['peer-only']).toBe(1)
    })

    it('peer-only 已提升：成功动作带提升点 filePath（与需人工态区分）', async () => {
        mockUpgradeDependency.mockReset()
        mockOverrideTransitiveDependency.mockReset()
        mockUpgradeDependency.mockResolvedValue({ success: false, error: 'decode-uri-component not found in dependencies' })
        mockOverrideTransitiveDependency.mockResolvedValue({
            packageName: 'decode-uri-component',
            fromVersion: '^0.2.2',
            toVersion: '^8.3.3',
            isMajor: false,
            success: true,
            warning: 'peer-only instances follow the promoted direct dependency in packages/app/package.json',
            promotion: {
                status: 'promoted',
                packageName: 'decode-uri-component',
                manifestFile: 'packages/app/package.json',
                fromVersion: '^0.2.2',
                toVersion: '^8.3.3',
                reason: 'promoted direct dependency in packages/app/package.json',
                checkedFiles: ['packages/app/package.json'],
            },
        })

        const ctx = makeCtx()
        const action = await upgradeAlert(ctx as never, alert)

        expect(action.success).toBe(true)
        expect(action.noOp).toBeUndefined()
        expect(action.filePath).toBe('packages/app/package.json')
        expect(ctx.summary.alertsSkipped).toBe(0)
    })

    it('peer-only 需人工：noOp 带判据、不带提升点 filePath', async () => {
        mockUpgradeDependency.mockReset()
        mockOverrideTransitiveDependency.mockReset()
        mockUpgradeDependency.mockResolvedValue({ success: false, error: 'decode-uri-component not found in dependencies' })
        mockOverrideTransitiveDependency.mockResolvedValue({
            packageName: 'decode-uri-component',
            fromVersion: '8.3.1',
            toVersion: '',
            isMajor: false,
            success: false,
            manualReview: true,
            promotion: {
                status: 'needs-manual',
                packageName: 'decode-uri-component',
                manifestFile: 'packages/app/package.json',
                reason: 'multiple manifests declare "decode-uri-component"; promote one of them to 8.3.3 manually',
                checkedFiles: ['packages/a/package.json', 'packages/b/package.json'],
            },
            error: 'manual review: multiple manifests declare "decode-uri-component"; promote one of them to 8.3.3 manually',
        })

        const ctx = makeCtx()
        const action = await upgradeAlert(ctx as never, alert)

        expect(action.success).toBe(true)
        expect(action.noOp).toBe(true)
        expect(action.filePath).toBeUndefined()
        expect(action.error).toContain('promote one of them to 8.3.3 manually')
        expect(ctx.summary.alertsSkippedByReason['peer-only']).toBe(1)
    })

    it('同包多告警命中保护：按告警级累加跳过并逐条记录明细', async () => {
        mockUpgradeDependency.mockReset()
        mockOverrideTransitiveDependency.mockReset()
        mockUpgradeDependency.mockResolvedValue({ success: false, error: 'decode-uri-component not found in dependencies' })

        const ctx = makeCtx({ 'foo/bar': ['decode-uri-component'] })
        const action = await upgradeAlert(ctx as never, alert, { relatedAlerts: [alert, secondAlert] })

        expect(action.noOp).toBe(true)
        expect(ctx.summary.alertsSkipped).toBe(2)
        expect(ctx.summary.alertsSkippedByReason['override-protected']).toBe(2)
        expect(ctx.alertOutcomes.size).toBe(2)
        expect([...ctx.alertOutcomes.values()].every((outcome) => outcome.status === 'skipped' && outcome.reason === 'override-protected')).toBe(true)
    })

    it('同包多告警命中 peer-only：按告警级累加跳过并逐条记录明细', async () => {
        mockUpgradeDependency.mockReset()
        mockOverrideTransitiveDependency.mockReset()
        mockUpgradeDependency.mockResolvedValue({ success: false, error: 'decode-uri-component not found in dependencies' })
        mockOverrideTransitiveDependency.mockResolvedValue({
            packageName: 'decode-uri-component',
            fromVersion: '8.3.1',
            toVersion: '',
            isMajor: false,
            success: false,
            manualReview: true,
            error: 'manual review: peer-only instances do not follow pnpm overrides — 8.3.1 remain below 8.3.3; changes rolled back',
        })

        const ctx = makeCtx()
        const action = await upgradeAlert(ctx as never, alert, { relatedAlerts: [alert, secondAlert] })

        expect(action.noOp).toBe(true)
        expect(ctx.summary.alertsSkipped).toBe(2)
        expect(ctx.summary.alertsSkippedByReason['peer-only']).toBe(2)
        expect(ctx.alertOutcomes.size).toBe(2)
        expect([...ctx.alertOutcomes.values()].every((outcome) => outcome.status === 'skipped' && outcome.reason === 'peer-only')).toBe(true)
    })

    it('未命中保护名单：正常走 override 路径（回归，行为不变）', async () => {
        mockUpgradeDependency.mockReset()
        mockOverrideTransitiveDependency.mockReset()
        mockUpgradeDependency.mockResolvedValue({ success: false, error: 'decode-uri-component not found in dependencies' })
        mockOverrideTransitiveDependency.mockResolvedValue({
            packageName: 'decode-uri-component',
            fromVersion: '0.2.2',
            toVersion: '0.5.0',
            isMajor: false,
            success: true,
        })

        const ctx = makeCtx({ 'other/repo': ['decode-uri-component'] })
        const action = await upgradeAlert(ctx as never, alert)

        expect(mockOverrideTransitiveDependency).toHaveBeenCalledTimes(1)
        expect(action.noOp).toBeUndefined()
        expect(action.strategy).toBe('override')
        expect(ctx.allErrors).toHaveLength(0)
        expect(ctx.summary.alertsSkipped).toBe(0)
    })
})
