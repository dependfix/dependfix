import { describe, expect, it } from 'vitest'
import { isSafeHttpUrl, sanitizeHttpUrl } from '#shared/safe-url'

describe('safe-url（外链 scheme 白名单）', () => {
    it('允许 http / https', () => {
        expect(isSafeHttpUrl('https://github.com/acme/web')).toBe(true)
        expect(isSafeHttpUrl('http://example.com')).toBe(true)
        expect(sanitizeHttpUrl('https://example.com/a?b=1')).toBe('https://example.com/a?b=1')
    })

    it('拒绝 javascript / data / file / 相对路径 / 空值', () => {
        for (const value of [
            'javascript:alert(1)',
            'JavaScript:alert(1)',
            'data:text/html,<script>alert(1)</script>',
            'file:///etc/passwd',
            '/relative/path',
            '',
            null,
            undefined,
        ]) {
            expect(isSafeHttpUrl(value)).toBe(false)
            expect(sanitizeHttpUrl(value)).toBeNull()
        }
    })
})
