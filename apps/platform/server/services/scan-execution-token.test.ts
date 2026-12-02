import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { setupMemoryDatabase, teardownMemoryDatabase } from '../../tests/api-helper'
import { ensureDatabaseInitialized } from '#server/database'
import { Credential } from '#server/entities/credential'
import { CredentialConfigurationError } from '#server/utils/credential-error'

/** 令牌解析结果由用例控制（不碰真实加密 / GitHub） */
const { resolveCredentialToken } = vi.hoisted(() => ({ resolveCredentialToken: vi.fn() }))
vi.mock('./credential-auth', () => ({ resolveCredentialToken }))

const { resolveScanExecutionToken } = await import('./scan-orchestrator.service')

/**
 * 执行令牌解析的模式矩阵（R2-w1 的回归锁）：
 * - fix / fix-and-pr：环境型失败必须 fail-closed（否则 public 仓库会 clone 成功却静默不交付）
 * - report-only：环境型失败降级为无 token，运行以认证失败收尾并留下记录
 * - 配置错误：两种模式都在创建 run 前快速失败
 */
describe('resolveScanExecutionToken', () => {
    let credentialId: string

    beforeAll(async () => {
        setupMemoryDatabase()
        const ds = await ensureDatabaseInitialized()
        const credential = await ds.getRepository(Credential).save(ds.getRepository(Credential).create({
            name: 'test-credential',
            type: 'classic-pat',
            encryptedToken: 'placeholder',
        }))
        credentialId = credential.id
    })

    afterAll(() => {
        teardownMemoryDatabase()
    })

    beforeEach(() => {
        resolveCredentialToken.mockReset()
    })

    it('无凭据仓库 → 直接返回 undefined（不调用解析）', async () => {
        await expect(resolveScanExecutionToken({ credentialId: null }, 'fix')).resolves.toBeUndefined()
        expect(resolveCredentialToken).not.toHaveBeenCalled()
    })

    it('配置错误：fix / report-only 均在创建 run 前快速失败', async () => {
        resolveCredentialToken.mockRejectedValue(new CredentialConfigurationError('incomplete'))
        await expect(resolveScanExecutionToken({ credentialId }, 'fix'))
            .rejects.toMatchObject({ name: 'CredentialConfigurationError' })
        await expect(resolveScanExecutionToken({ credentialId }, 'report-only'))
            .rejects.toMatchObject({ name: 'CredentialConfigurationError' })
    })

    it('交付模式（fix / fix-and-pr）遇环境型失败 → fail-closed 上抛', async () => {
        resolveCredentialToken.mockRejectedValue(Object.assign(new Error('network'), { status: 502 }))
        await expect(resolveScanExecutionToken({ credentialId }, 'fix')).rejects.toThrow('network')
        await expect(resolveScanExecutionToken({ credentialId }, 'fix-and-pr')).rejects.toThrow('network')
    })

    it('report-only 遇环境型失败 → 降级为无 token（运行将以认证失败收尾）', async () => {
        resolveCredentialToken.mockRejectedValue(Object.assign(new Error('network'), { status: 502 }))
        await expect(resolveScanExecutionToken({ credentialId }, 'report-only')).resolves.toBeUndefined()
    })

    it('解析成功 → 返回 token', async () => {
        resolveCredentialToken.mockResolvedValue('ghp_token')
        await expect(resolveScanExecutionToken({ credentialId }, 'fix')).resolves.toBe('ghp_token')
    })
})
