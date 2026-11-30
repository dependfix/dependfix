import { describe, expect, it } from 'vitest'
import { organizationAiConfigSchema } from './ai-config'

/**
 * AI 端点 URL 安全校验（防盲 SSRF）：
 * 只允许 https 外网地址；localhost / 回环 / 私网 / 链路本地（含云元数据）一律拒绝。
 */
describe('organizationAiConfigSchema — AI 端点 URL 安全校验', () => {
    const parse = (aiBaseUrl: unknown) => organizationAiConfigSchema.safeParse({ aiBaseUrl })

    it('接受 https 外网地址与 null（null = 默认端点）', () => {
        expect(parse('https://api.deepseek.com').success).toBe(true)
        expect(parse('https://gateway.example.com/v1').success).toBe(true)
        expect(parse(null).success).toBe(true)
        expect(parse(undefined).success).toBe(true)
    })

    it('拒绝 http（凭据明文外发）', () => {
        expect(parse('http://api.deepseek.com').success).toBe(false)
    })

    it('拒绝 localhost / 回环 / 私网 / 链路本地（盲 SSRF）', () => {
        for (const url of [
            'https://localhost:8080/v1',
            'https://app.localhost/v1',
            'https://127.0.0.1/v1',
            'https://10.0.0.5/v1',
            'https://172.20.1.1/v1',
            'https://192.168.1.1/v1',
            'https://169.254.169.254/latest/meta-data',
            'https://[::1]/v1',
            'https://[fe80::1]/v1',
        ]) {
            expect(parse(url).success, url).toBe(false)
        }
    })

    it('拒绝非 URL 字符串', () => {
        expect(parse('not-a-url').success).toBe(false)
    })
})
