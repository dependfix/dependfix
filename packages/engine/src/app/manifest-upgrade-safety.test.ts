// manifest-upgrade-safety.test.ts — 单包升级安全性判定（不降级 / 收敛 / 混合实例）的纯函数用例。
import { describe, expect, it } from 'vitest'
import type { NormalizedSecurityAlert } from '@dependfix/core'
import { classifyManifestUpgradeSafety } from './manifest-upgrade-safety'

function alert(packageName: string, recommendedVersion: string): NormalizedSecurityAlert {
    return { id: 1, repository: 'o/r', packageName, recommendedVersion, fixable: true } as unknown as NormalizedSecurityAlert
}

describe('classifyManifestUpgradeSafety', () => {
    it('最高实例 < 目标 → safe（常规升级，no-downgrade 保护不生效）', () => {
        expect(classifyManifestUpgradeSafety({
            alert: alert('left-pad', '2.0.0'),
            lockedVersions: ['1.0.0'],
            packageAlerts: [alert('left-pad', '2.0.0')],
        })).toEqual({ status: 'safe' })
    })

    it('全部实例 >= 目标 → converged（已收敛不降级，不得写低声明）', () => {
        expect(classifyManifestUpgradeSafety({
            alert: alert('left-pad', '1.2.0'),
            lockedVersions: ['1.5.0'],
            packageAlerts: [alert('left-pad', '1.2.0')],
        })).toEqual({ status: 'converged', lockedVersions: ['1.5.0'] })
    })

    it('无锁定实例（无法判定）→ safe', () => {
        expect(classifyManifestUpgradeSafety({
            alert: alert('left-pad', '2.0.0'),
            lockedVersions: [],
            packageAlerts: [],
        })).toEqual({ status: 'safe' })
    })

    it('混合实例：最高达标但低实例仍在受影响区间 → skip mixed-instance', () => {
        const high = alert('left-pad', '2.0.0')
        const low = { ...alert('left-pad', '1.9.0'), id: 2, vulnerableVersionRange: '>=1.0.0 <2.0.0' } as unknown as NormalizedSecurityAlert
        const safety = classifyManifestUpgradeSafety({
            alert: high,
            lockedVersions: ['1.9.0', '2.1.0'],
            packageAlerts: [high, low],
        })

        expect(safety.status).toBe('skip')
        expect(safety).toMatchObject({ belowTarget: ['1.9.0'] })
        expect((safety as { reason: string }).reason).toMatch(/mixed-instance|cross-major/)
    })
})
