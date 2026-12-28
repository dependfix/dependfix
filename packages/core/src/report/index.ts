export interface ReportArtifact {
    format: 'markdown' | 'json'
    path: string
}

export interface ExecutionSummary {
    repositories: number
    alerts: number
    fixed: number
    failed: number
}

export function createEmptyExecutionSummary(): ExecutionSummary {
    return {
        repositories: 0,
        alerts: 0,
        fixed: 0,
        failed: 0,
    }
}

export * from './types'
export * from './run-summary'
export * from './waivers'
export * from './baseline-skip'
export * from './verification-timeouts'
export * from './alert-outcomes'
export * from './skipped-packages'
export * from './network-audit-target'
export * from './check-signals'
export * from './ci-alignment'
export * from './check-attribution'
export * from './summary-counters'
export { collectFamilySummaries, type FamilyLockstepSummary } from './family'
export { generateMarkdownReport } from './markdown-generator'
export { generateJsonReport } from './json-generator'
export { writeReport } from './writer'
export { collectCodeScanningSuggestions, type CodeScanningSuggestionRow } from './suggestions'
export { collectCodeQualityFindings, type CodeQualityFindingRow } from './code-quality-suggestions'
