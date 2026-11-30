import { z } from 'zod'

/**
 * AI 研判配置 Zod schema（共用）—— todo.md §M26.1 应用层 / [platform-ai-integration.md §6.2/§6.3/§6.4](../design/governance/platform-ai-integration.md)。
 *
 * 三段式（Organization 级 / Repository 级 / 运行时 override）：
 * - Organization 级：Provider + Model + API Key + Base URL + Anthropic URL（[§6.2](../design/governance/platform-ai-integration.md)）
 * - Repository 级：单仓库 aiEnabled 开关 + trigger 范围（[§6.4](../design/governance/platform-ai-integration.md)）
 * - 运行时 override：API request.aiEnabled / aiTrigger（已由 [scan.ts](./scan.ts) M25.2a 定义）
 *
 * API Key 加密落库：复用 [credential.service.ts:encryptToken](../services/credential.service.ts)（与 Credential.encryptedToken 同源 AES-256-GCM）；
 * 响应不回显 apiKey 明文（仅返回 `hasAiApiKey: boolean`）。
 *
 * 注意：
 * - aiApiKey 落库前调用 encryptToken(plaintext, getEncryptionKey())；读取时由 [ai-config-resolver.ts](../services/ai-config-resolver.ts) 解密注入 RuntimeConfig.ai.apiKey
 * - baseUrl / apiUrl nullable（null = 走 AiOptions 默认端点）
 * - aiApiKey 字段为空字符串视为清空（PATCH 时若传空字符串则置 null）
 */

/**
 * AI 端点 URL 安全校验（防盲 SSRF / 凭据外发）。
 *
 * `Organization.aiBaseUrl` / `aiApiUrl` 由 org_admin 写入并被引擎直接请求（携带 AI API Key）。
 * 只允许 https 外网地址：拒绝 http、localhost / 回环、IPv4 私有段（10/8、172.16/12、192.168/16）、
 * 链路本地（169.254/16，含云元数据 169.254.169.254）与 IPv6 回环 / ULA / 链路本地。
 * 自建内网网关若确需使用，应走反向代理暴露为 https 域名，而不是放开校验。
 */
const isSafeAiEndpoint = (value: string): boolean => {
    let url: URL
    try {
        url = new URL(value)
    } catch {
        return false
    }
    if (url.protocol !== 'https:') {
        return false
    }
    const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '')
    if (host === 'localhost' || host.endsWith('.localhost')) {
        return false
    }
    const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host)
    if (v4) {
        const a = Number(v4[1])
        const b = Number(v4[2])
        if (a === 0 || a === 10 || a === 127) {
            return false
        }
        if (a === 169 && b === 254) {
            return false
        }
        if (a === 192 && b === 168) {
            return false
        }
        if (a === 172 && b >= 16 && b <= 31) {
            return false
        }
    }
    if (host === '::1' || host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80')) {
        return false
    }
    return true
}

/** AI 端点 URL 字段：nullable（null = 走默认端点）；非 https 或指向内网 / 回环一律 400。 */
const aiEndpointSchema = z.string().trim().max(500)
    .refine(isSafeAiEndpoint, 'AI 端点必须是 https 外网地址（不允许 localhost / 内网 / 链路本地地址）')
    .nullable()
    .optional()

/** Organization 级 AI 配置 PATCH 请求体 —— §6.2 */
export const organizationAiConfigSchema = z.object({
    aiApiKey: z.string().optional()
        .refine(
            (v) => v === undefined || v.length === 0 || v.length >= 8,
            'AI API Key 长度至少 8 字符',
        ),
    aiProvider: z.enum(['openai-compatible', 'anthropic']).optional(),
    aiModel: z.string().min(1).max(100).optional(),
    aiBaseUrl: aiEndpointSchema,
    aiApiUrl: aiEndpointSchema,
})

export type OrganizationAiConfigInput = z.infer<typeof organizationAiConfigSchema>

/** Repository 级 AI 配置 POST 请求体 —— §6.4 */
export const repositoryAiConfigSchema = z.object({
    aiEnabled: z.boolean().optional(),
    aiTrigger: z.enum(['failure', 'major', 'both']).optional(),
})

export type RepositoryAiConfigInput = z.infer<typeof repositoryAiConfigSchema>

/**
 * GET /api/repos/[id]/ai-config 响应结构 —— §6.3
 * - repository：仓库级配置
 * - organization：组织级配置（不返回 apiKey 明文）
 * - effective：合并后实际生效配置（用于 UI 显示）
 */
export interface RepositoryAiConfigResponse {
    repository: {
        aiEnabled: boolean
        aiTrigger: 'failure' | 'major' | 'both'
    }
    organization: {
        hasAiApiKey: boolean
        aiProvider: 'openai-compatible' | 'anthropic'
        aiModel: string
        aiBaseUrl: string | null
        aiApiUrl: string | null
    }
    effective: {
        aiEnabled: boolean
        aiTrigger: 'failure' | 'major' | 'both'
        aiProvider: 'openai-compatible' | 'anthropic'
        hasApiKey: boolean
    }
}
