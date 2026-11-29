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

    it('混合实例：部分低实例受影响、部分已出区间 → skip mixed-instance', () => {
        const advisory = { ...alert('left-pad', '2.0.0'), vulnerableRange: '>=1.9.0 <2.0.0' } as unknown as NormalizedSecurityAlert
        const safety = classifyManifestUpgradeSafety({
            alert: advisory,
            // 1.7.0 出区间、1.9.0 在区间 → mixed
            lockedVersions: ['1.7.0', '1.9.0', '2.1.0'],
            packageAlerts: [advisory],
        })

        expect(safety).toEqual({ status: 'skip', reason: 'mixed-instance', belowTarget: ['1.7.0', '1.9.0'] })
    })

    it('低实例全部在受影响区间 → skip cross-major（需人工 review）', () => {
        const advisory = { ...alert('left-pad', '2.0.0'), vulnerableRange: '>=1.0.0 <2.0.0' } as unknown as NormalizedSecurityAlert
        const safety = classifyManifestUpgradeSafety({
            alert: advisory,
            lockedVersions: ['1.9.0', '2.1.0'],
            packageAlerts: [advisory],
        })

        expect(safety).toEqual({ status: 'skip', reason: 'cross-major', belowTarget: ['1.9.0'] })
    })

    it('低实例全部不在受影响区间 → converged-outside-range（不得入批）', () => {
        const advisory = { ...alert('left-pad', '2.0.0'), vulnerableRange: '>=1.0.0 <1.5.0' } as unknown as NormalizedSecurityAlert
        const safety = classifyManifestUpgradeSafety({
            alert: advisory,
            lockedVersions: ['1.6.0', '2.1.0'],
            packageAlerts: [advisory],
        })

        expect(safety).toEqual({ status: 'converged-outside-range', belowTarget: ['1.6.0'] })
    })
})
