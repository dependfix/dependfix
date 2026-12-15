import { describe, expect, it } from 'vitest'
import {
    formatVerificationError,
    summarizeVerificationOutput,
    VERIFICATION_ERROR_MAX_BYTES,
} from './verification-runner'

const utf8Bytes = (value: string): number => new TextEncoder().encode(value).length

describe('验证失败摘要长度与脱敏', () => {
    it('多字节输出按 UTF-8 字节截断到 1.5 KB 以内并带截断标记', () => {
        const summary = summarizeVerificationOutput('中'.repeat(1200))

        expect(utf8Bytes(summary)).toBeLessThanOrEqual(VERIFICATION_ERROR_MAX_BYTES)
        expect(summary).toContain('output truncated')
    })

    it('formatVerificationError 整条摘要不超过上限并保留退出码与首个失败用例名', () => {
        const result = formatVerificationError({
            command: 'pnpm test',
            exitCode: 1,
            durationMs: 1,
            stdout: '',
            stderr: 'FAIL src/foo.test.ts > handles token\nAssertionError: expected 1 to be 2',
        })
        expect(result).toContain('exit code 1 — FAIL src/foo.test.ts > handles token')

        const longResult = formatVerificationError({
            command: 'pnpm test',
            exitCode: 1,
            durationMs: 1,
            stdout: '',
            stderr: '中'.repeat(2000),
        })
        expect(utf8Bytes(longResult)).toBeLessThanOrEqual(VERIFICATION_ERROR_MAX_BYTES)
        expect(longResult).toContain('output truncated')
    })

    it('formatVerificationError 对凭据做兜底脱敏', () => {
        const result = formatVerificationError({
            command: 'pnpm test',
            exitCode: 1,
            durationMs: 1,
            stdout: '',
            stderr: 'fatal https://user:pass@example.com/repo\nGITHUB_TOKEN=ghp_secretvalue',
        })

        expect(result).toContain('https://***@example.com/repo')
        expect(result).toContain('GITHUB_TOKEN=***')
        expect(result).not.toContain('user:pass')
        expect(result).not.toContain('ghp_secretvalue')
    })
})
