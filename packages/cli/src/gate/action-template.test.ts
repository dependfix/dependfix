import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'

const ROOT = fileURLToPath(new URL('../../../../', import.meta.url))

function readYaml(relativePath: string): Record<string, any> {
    return parse(readFileSync(`${ROOT}${relativePath}`, 'utf8')) as Record<string, any>
}

function stepsOf(job: Record<string, any>): Array<Record<string, any>> {
    return Array.isArray(job?.steps) ? job.steps : []
}

const PINNED_ACTION_RE = /^(?:actions\/checkout@v7\.0\.1|actions\/setup-node@v7\.2\.0|actions\/upload-artifact@v7\.0\.2|pnpm\/action-setup@v6\.1\.1|dependfix\/dependfix\/gate@[0-9a-f]{40})$/

function assertPinnedUses(job: Record<string, any>, label: string): void {
    for (const step of stepsOf(job)) {
        if (typeof step.uses === 'string') {
            expect(PINNED_ACTION_RE.test(step.uses), `${label} uses ${step.uses} must be pinned`).toBe(true)
            expect(step.uses).not.toMatch(/@(main|master|HEAD)$/)
        }
    }
}

describe('gate action and workflow templates', () => {
    it('action exposes only authorized read-only inputs and pinned third-party actions', () => {
        const action = readYaml('gate/action.yml')
        const inputs = Object.keys(action.inputs ?? {}).sort()
        expect(inputs).toEqual([
            'baseline',
            'code-scanning',
            'dependabot-alerts-token',
            'fail-on',
            'github-token',
            'legacy-format',
            'output-dir',
            'profile',
            'waiver-source',
        ])
        for (const forbidden of ['repo', 'mode', 'ai', 'ai-api-key', 'commit', 'push', 'create-pr', 'cleanup-branches', 'override-lifecycle', 'repos', 'owner']) {
            expect(action.inputs).not.toHaveProperty(forbidden)
        }
        expect(action.inputs.profile.required).toBe(true)
        expect(action.inputs['dependabot-alerts-token'].required).toBe(true)
        expect(action.inputs['github-token'].default).toBe('${{ github.token }}')
        expect(action.runs.using).toBe('composite')
        expect(action.permissions).toBeUndefined()

        const steps = stepsOf(action.runs)
        assertPinnedUses(action.runs, 'action')
        const uses = steps.map((step) => step.uses).filter(Boolean)
        expect(uses).toEqual(expect.arrayContaining([
            'pnpm/action-setup@v6.1.1',
            'actions/setup-node@v7.2.0',
            'actions/upload-artifact@v7.0.2',
        ]))
        const runScripts = steps.map((step) => String(step.run ?? '')).join('\n')
        expect(runScripts).toContain('gate --help')
        expect(runScripts).not.toMatch(/\b(curl|gh|npm publish)\b|-X\s*(POST|PATCH|DELETE)/i)
        expect(runScripts).not.toContain('${{ inputs.')
        expect(runScripts).not.toContain('dismiss')
        expect(runScripts).not.toContain('DEPENDFIX_ALERTS_TOKEN')
        const gateStep = steps.find((step) => step.id === 'gate')
        expect(gateStep?.env).toMatchObject({
            INPUT_PROFILE: '${{ inputs.profile }}',
            DEPENDFIX_ALERTS_TOKEN: '${{ inputs.dependabot-alerts-token }}',
            GITHUB_TOKEN: '${{ inputs.github-token }}',
        })
        expect(gateStep?.env).not.toHaveProperty('INPUT_REPO')
    })

    it.each([
        ['gate/templates/daily.yml', 'daily'],
        ['gate/templates/weekly.yml', 'weekly'],
    ])('%s is read-only with pinned actions and expected profile', (file, profile) => {
        const workflow = readYaml(file)
        const gateJob = workflow.jobs.gate
        expect(workflow.permissions).toEqual({ contents: 'read', 'security-events': 'read' })
        expect(gateJob.permissions).toEqual({ contents: 'read', 'security-events': 'read' })
        expect(Object.keys(workflow.jobs)).toEqual(['gate'])
        assertPinnedUses(gateJob, file)
        const checkout = stepsOf(gateJob).find((step) => step.uses === 'actions/checkout@v7.0.1')
        expect(checkout?.with).toEqual({ 'persist-credentials': false })
        const gateStep = stepsOf(gateJob).find((step) => String(step.uses).startsWith('dependfix/dependfix/gate@'))
        expect(gateStep?.with).toMatchObject({
            profile,
            'code-scanning': true,
            'waiver-source': 'repo-v1',
            'fail-on': 'none',
            'dependabot-alerts-token': '${{ secrets.DEPENDFIX_ALERTS_TOKEN }}',
            'github-token': '${{ github.token }}',
        })
        expect(gateStep?.with).not.toHaveProperty('legacy-format')
        expect(gateStep?.with).not.toHaveProperty('repo')
        for (const key of Object.keys(gateJob.permissions ?? {})) {
            expect(['contents', 'security-events']).toContain(key)
        }
    })

    it('release template isolates read-only gate from a separate write publish job without repo-v1', () => {
        const workflow = readYaml('gate/templates/release.yml')
        expect(workflow.permissions).toEqual({})
        expect(workflow.on.workflow_call.secrets.DEPENDFIX_ALERTS_TOKEN.required).toBe(true)
        expect(workflow.on.workflow_call.inputs['waiver-source'].default).toBe('none')
        expect(workflow.on.workflow_call.inputs['legacy-format'].default).toBe('')
        const gateJob = workflow.jobs.gate
        const publishJob = workflow.jobs.publish
        expect(gateJob.permissions).toEqual({ contents: 'read', 'security-events': 'read' })
        expect(publishJob.needs).toBe('gate')
        expect(publishJob.permissions).toMatchObject({ contents: 'write' })
        expect(publishJob.permissions).toHaveProperty('id-token', 'write')
        expect(publishJob.permissions).not.toHaveProperty('security-events')
        assertPinnedUses(gateJob, 'release gate')
        assertPinnedUses(publishJob, 'release publish')
        const gateStep = stepsOf(gateJob).find((step) => String(step.uses).startsWith('dependfix/dependfix/gate@'))
        expect(gateStep?.uses).toMatch(/^dependfix\/dependfix\/gate@[0-9a-f]{40}$/)
        expect(gateStep?.with).toMatchObject({
            profile: 'release',
            'code-scanning': true,
            'waiver-source': '${{ inputs.waiver-source }}',
            'legacy-format': '${{ inputs.legacy-format }}',
            'dependabot-alerts-token': '${{ secrets.DEPENDFIX_ALERTS_TOKEN }}',
        })
        expect(gateStep?.with).not.toHaveProperty('fail-on')
        expect(JSON.stringify(gateJob)).not.toContain('repo-v1')
        expect(JSON.stringify(gateJob)).not.toMatch(/"(contents|pull-requests|issues|actions)":\s*"write"/)
        // 负例：任一 job 不得同时持有 gate action 与写权限（发布写权限必须独立 job）
        for (const [name, job] of Object.entries(workflow.jobs) as Array<[string, Record<string, any>]>) {
            const hasGate = stepsOf(job).some((step) => String(step.uses ?? '').startsWith('dependfix/dependfix/gate@'))
            const hasWrite = Object.entries(job.permissions ?? {}).some(([key, value]) => key !== 'id-token' && value === 'write')
            expect(hasGate && hasWrite, `${name} must not share gate step and write permissions`).toBe(false)
        }
    })

    it('templates reject unknown/unpinned action references and write permissions in gate jobs', () => {
        const allFiles = ['gate/templates/daily.yml', 'gate/templates/weekly.yml', 'gate/templates/release.yml']
        for (const file of allFiles) {
            const text = readFileSync(`${ROOT}${file}`, 'utf8')
            expect(text, `${file} must not use floating action refs`).not.toMatch(/@(main|master|HEAD)\b/)
            const workflow = readYaml(file)
            for (const [name, job] of Object.entries(workflow.jobs) as Array<[string, Record<string, any>]>) {
                if (name === 'gate') {
                    expect(job.permissions).toEqual({ contents: 'read', 'security-events': 'read' })
                }
            }
        }
        // 负例标定：把写权限加入 gate job 后断言逻辑应能检出
        const broken = readYaml('gate/templates/daily.yml')
        broken.jobs.gate.permissions['contents'] = 'write'
        const hasGate = stepsOf(broken.jobs.gate).some((step) => String(step.uses ?? '').startsWith('dependfix/dependfix/gate@'))
        const hasWrite = Object.entries(broken.jobs.gate.permissions).some(([key, value]) => key !== 'id-token' && value === 'write')
        expect(hasGate && hasWrite).toBe(true)
    })
})
