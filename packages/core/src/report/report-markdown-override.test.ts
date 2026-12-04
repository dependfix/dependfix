// report-markdown-override.test.ts — overrides 生命周期动作在 Fix Actions 中的状态渲染。
import { describe, expect, it } from 'vitest'
import { EMPTY_RUN_RESULT, makeAction } from './report.test-helpers'
import { generateMarkdownReport } from './index'

describe('generateMarkdownReport override-lifecycle status', () => {
    it('override-lifecycle keeps removed / kept status distinct (kept is not a success icon)', () => {
        const result = {
            ...EMPTY_RUN_RESULT,
            actions: [
                makeAction({ strategy: 'override-lifecycle', target: 'removed-pkg', toVersion: 'removed', success: true }),
                makeAction({ strategy: 'override-lifecycle', target: 'kept-pkg', toVersion: 'kept', success: true, noOp: true, removalReason: 'still in use' }),
                makeAction({ strategy: 'override-lifecycle', target: 'failed-pkg', toVersion: 'kept', success: false, error: 'L2 verification crashed' }),
            ],
        }
        const md = generateMarkdownReport(result)
        expect(md).toContain('✅ Removed')
        expect(md).toContain('⏸️ Kept')
        expect(md).toContain('still in use')
        // kept 行不得渲染为成功图标
        const keptRow = md.split('\n').find((line) => line.includes('kept-pkg'))
        expect(keptRow).toContain('⏸️ Kept')
        expect(keptRow).not.toContain('✅')
        const failedRow = md.split('\n').find((line) => line.includes('failed-pkg'))
        expect(failedRow).toContain('❌')
        expect(failedRow).not.toContain('⏸️')
    })
})
