import type { AlertSeverity, AlertSource, ObserveBasis } from '@dependfix/core'

export interface ObserveAlertView {
    source: AlertSource
    severity: AlertSeverity
    locationPath?: string
    classifications?: string[]
}

export interface TestOnlyObserveMatch {
    basis: ObserveBasis[]
    reason: string
}

const OBSERVE_LABELS: Record<ObserveBasis, string> = {
    'tests-prefix': 'location 位于 tests/ 前缀',
    'test-filename': 'location 含 .test.',
    'spec-filename': 'location 含 .spec.',
    'classification-test': 'classifications 含 test/tests',
    'legacy-observe': 'legacy 旧门禁 observe',
}

/**
 * 固定内置的 test-only observe（范围外观察）判定：
 * - 仅 Code Scanning 来源，且严重级为已知非 critical（high / medium / low）；
 * - location 位于 tests/ 前缀、含 .test. / .spec.，或 classifications 含 test / tests（大小写不敏感）；
 * - critical 永不 observe；unknown 严重级按 fail-closed 不 observe；Dependabot 不适用；
 * - 不可由仓库配置 / 豁免文件开启或放宽；结果仅用于只读报告，非豁免、不写入豁免文件、不改变告警状态。
 */
export function evaluateTestOnlyObserve(alert: ObserveAlertView): TestOnlyObserveMatch | null {
    if (alert.source !== 'code-scanning') {
        return null
    }
    if (alert.severity === 'critical' || alert.severity === 'unknown') {
        return null
    }
    const basis = collectBasis(alert)
    if (basis.length === 0) {
        return null
    }
    return {
        basis,
        reason: `test-only observe（非豁免）：${basis.map((item) => OBSERVE_LABELS[item]).join(' + ')}`,
    }
}

function collectBasis(alert: ObserveAlertView): ObserveBasis[] {
    const basis: ObserveBasis[] = []
    const pathValue = (alert.locationPath ?? '').trim().toLowerCase()
    if (pathValue.startsWith('tests/')) {
        basis.push('tests-prefix')
    }
    if (pathValue.includes('.test.')) {
        basis.push('test-filename')
    }
    if (pathValue.includes('.spec.')) {
        basis.push('spec-filename')
    }
    const classifications = (alert.classifications ?? []).map((item) => item.trim().toLowerCase())
    if (classifications.includes('test') || classifications.includes('tests')) {
        basis.push('classification-test')
    }
    return basis
}

/** 仅按 location 判定（供迁移候选生成识别旧台账中的测试路径 Code Scanning 条目；不含 severity/classification）。 */
export function isTestOnlyCodeScanningLocation(locationPath: string | undefined): boolean {
    const pathValue = (locationPath ?? '').trim().toLowerCase()
    return pathValue.startsWith('tests/') || pathValue.includes('.test.') || pathValue.includes('.spec.')
}
