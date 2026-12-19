import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'

const workflow = parse(readFileSync(new URL('../.github/workflows/release.yml', import.meta.url), 'utf8'))

describe('release.yml schedule major gate', () => {
    it('probe 暴露人工确认输出，release job 在 requires_manual_confirmation=true 时跳过', () => {
        const probeOutputs = workflow.jobs.probe.outputs
        expect(probeOutputs.has_changes).toBe('${{ steps.probe.outputs.has_changes }}')
        expect(probeOutputs.requires_manual_confirmation).toBe('${{ steps.probe.outputs.requires_manual_confirmation }}')
        expect(probeOutputs.major_packages).toBe('${{ steps.probe.outputs.major_packages }}')
        expect(workflow.jobs.release.needs).toBe('probe')
        expect(workflow.jobs.release.if).toContain(`needs.probe.result == 'success'`)
        expect(workflow.jobs.release.if).toContain(`needs.probe.outputs.requires_manual_confirmation != 'true'`)
        expect(workflow.jobs.release.if).toContain(`github.event_name != 'schedule'`)
    })

    it('major-guard 仅在 schedule 且确认标记为 true 时失败并输出人工确认提示', () => {
        const guard = workflow.jobs['major-guard']
        expect(guard).toBeDefined()
        expect(guard.needs).toBe('probe')
        expect(guard.if).toContain(`github.event_name == 'schedule'`)
        expect(guard.if).toContain(`needs.probe.outputs.requires_manual_confirmation == 'true'`)
        const runStep = guard.steps.find((step) => typeof step.run === 'string')
        expect(runStep.run).toContain('::error::')
        expect(runStep.run).toContain('workflow_dispatch')
        expect(runStep.run).toContain('exit 1')
    })

    it('workflow_dispatch 不经过 probe，保留人工发布通道', () => {
        expect(workflow.jobs.probe.if).toBe(`github.event_name == 'schedule'`)
        expect(workflow.jobs.release.if).toContain(`(github.event_name != 'schedule' ||`)
    })
})
