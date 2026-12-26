// verification-timeouts.test.ts — 验证超时披露：记录构造与 Markdown 段落 / Summary 行。
import { describe, expect, it } from 'vitest'
import { EMPTY_RUN_RESULT } from './report.test-helpers'
import { buildVerificationTimeoutRecord, generateMarkdownReport } from './index'

const record = (overrides: Partial<Parameters<typeof buildVerificationTimeoutRecord>[0]> = {}) =>
    buildVerificationTimeoutRecord({
        repository: 'CaoMeiYouRen/rss-impact-server',
        command: 'pnpm test',
        durationMs: 699_819,
        timeoutMs: 600_000,
        ...overrides,
    })

describe('buildVerificationTimeoutRecord', () => {
    it('computes the budget gap as max(0, duration - limit)', () => {
        expect(record()).toEqual({
            repository: 'CaoMeiYouRen/rss-impact-server',
            command: 'pnpm test',
            durationMs: 699_819,
            timeoutMs: 600_000,
            gapMs: 99_819,
        })
        expect(record({ durationMs: 500_000 }).gapMs).toBe(0)
    })

    it('keeps limit / gap absent when the limit was not recorded', () => {
        const value = record({ timeoutMs: undefined })
        expect(value.timeoutMs).toBeUndefined()
        expect(value.gapMs).toBeUndefined()
        expect('timeoutMs' in value).toBe(false)
        expect('gapMs' in value).toBe(false)
    })

    it('caps the command text so a huge custom command cannot bloat the snapshot', () => {
        const long = `pnpm ${'x'.repeat(900)}`
        expect(record({ command: long }).command).toHaveLength(500)
        expect(record({ command: long }).command.endsWith('…')).toBe(true)
    })
})

describe('generateMarkdownReport — Verification Timeouts', () => {
    it('renders timeout command, duration, limit and budget gap', () => {
        const md = generateMarkdownReport({
            ...EMPTY_RUN_RESULT,
            summary: { ...EMPTY_RUN_RESULT.summary, verificationTimeouts: 1 },
            verificationTimeouts: [record()],
        })

        expect(md).toContain('| Verification timeouts | 1 |')
        expect(md).toContain('## Verification Timeouts')
        expect(md).toContain('| `CaoMeiYouRen/rss-impact-server` | `pnpm test` | 699819ms | 600000ms | 99819ms |')
        expect(md).toContain('environment-limited')
    })

    it('renders unknown limit / gap as dashes and escapes table-breaking characters', () => {
        const md = generateMarkdownReport({
            ...EMPTY_RUN_RESULT,
            verificationTimeouts: [record({
                repository: 'foo/bar',
                command: 'pnpm lint && echo "a|b`c"',
                timeoutMs: undefined,
            })],
        })

        expect(md).toContain('| `foo/bar` | `pnpm lint && echo "a\\|bc"` | 699819ms | — | — |')
    })

    it('renders a truncation hint when summary count exceeds listed records', () => {
        const md = generateMarkdownReport({
            ...EMPTY_RUN_RESULT,
            summary: { ...EMPTY_RUN_RESULT.summary, verificationTimeouts: 12 },
            verificationTimeouts: [record()],
        })
        expect(md).toContain('> 另有 11 条超时记录未列出（见 JSON 报告）。')
    })

    it('omits the section when there are no verification timeouts', () => {
        expect(generateMarkdownReport(EMPTY_RUN_RESULT)).not.toContain('## Verification Timeouts')
    })
})
