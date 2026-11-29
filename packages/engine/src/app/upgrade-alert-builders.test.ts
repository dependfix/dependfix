// upgrade-alert-builders.test.ts — `buildFixAction` / `isBatchEligible` 的边界用例。
//
// 覆盖重构约束：
// ① `buildFixAction` 只带出已提供的可选字段（`undefined` 不落键）：与重构前**逐值等价**，键集/键序不保证一致；
// ② `extra` 只承载附加字段（类型已排除基础字段），不会覆盖 `type` / `repository` / `target` / `success` / `durationMs`；
// ③ `isBatchEligible` 只在「可修 + 有目标版本 + 非 dry-run」时为真，家族 / 回退 / 保护名单不在其判定面内。
import { describe, expect, it, vi } from 'vitest'
import { buildFixAction, isBatchEligible, upgradeAlert } from './upgrade-alert'

describe('buildFixAction', () => {
    it('最小字段集：只带出传入的可选字段', () => {
        const action = buildFixAction({ repository: 'o/r', packageName: 'left-pad', success: true, durationMs: 0 })

        expect(action).toEqual({
            type: 'dependency-upgrade',
            repository: 'o/r',
            target: 'left-pad',
            success: true,
            durationMs: 0,
        })
        expect(Object.keys(action).sort()).toEqual(['durationMs', 'repository', 'success', 'target', 'type'])
    })

    it('全字段：逐字段落键（含 noOp / error / filePath / strategy）', () => {
        const action = buildFixAction({
            repository: 'o/r',
            packageName: 'left-pad',
            fromVersion: '1.0.0',
            toVersion: '2.0.0',
            isMajor: false,
            strategy: 'family-lockstep',
            success: true,
            noOp: true,
            error: 'manual review',
            filePath: 'packages/app/package.json',
            durationMs: 42,
        })

        expect(action).toEqual({
            type: 'dependency-upgrade',
            repository: 'o/r',
            target: 'left-pad',
            fromVersion: '1.0.0',
            toVersion: '2.0.0',
            isMajor: false,
            strategy: 'family-lockstep',
            success: true,
            noOp: true,
            error: 'manual review',
            filePath: 'packages/app/package.json',
            durationMs: 42,
        })
    })

    it('extra 展开：附加标记随动作返回，基础字段保持不变', () => {
        const action = buildFixAction({
            repository: 'o/r',
            packageName: 'left-pad',
            success: false,
            error: 'killed',
            durationMs: 7,
            extra: { environmentalFailure: true },
        })

        expect(action).toMatchObject({ success: false, error: 'killed' })
        expect(action.environmentalFailure).toBe(true)
    })
})

describe('isBatchEligible', () => {
    it('可修且有目标版本 → true', () => {
        expect(isBatchEligible({ fixable: true, recommendedVersion: '2.0.0' })).toBe(true)
    })

    it('不可修 / 无目标版本 → false', () => {
        expect(isBatchEligible({ fixable: false, recommendedVersion: '2.0.0' })).toBe(false)
        expect(isBatchEligible({ fixable: true, recommendedVersion: '' })).toBe(false)
    })

    it('dry-run → false（dry-run 由 upgradeAlert 自身早退，不入批）', () => {
        expect(isBatchEligible({ fixable: true, recommendedVersion: '2.0.0' }, { dryRun: true })).toBe(false)
    })
})
describe('upgradeAlert dry-run 分支（buildFixAction 替换后的行为）', () => {
    it('dry-run 只产记录动作：不做 I/O、fromVersion 写成 `< 目标`、success + durationMs 0', async () => {
        const ctx = {
            config: { dryRun: true },
            logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
            workDir: '/nonexistent-dry-run',
            allErrors: [] as unknown[],
            summary: {},
        } as unknown as Parameters<typeof upgradeAlert>[0]
        const alert = {
            repository: 'o/r',
            packageName: 'left-pad',
            recommendedVersion: '2.0.0',
            fixable: true,
        } as never

        const action = await upgradeAlert(ctx, alert)

        expect(action).toEqual({
            type: 'dependency-upgrade',
            repository: 'o/r',
            target: 'left-pad',
            fromVersion: '< 2.0.0',
            toVersion: '2.0.0',
            isMajor: false,
            success: true,
            durationMs: 0,
        })
        expect(ctx.allErrors).toHaveLength(0)
    })
})
