import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { setupMemoryDatabase, teardownMemoryDatabase } from '../../tests/api-helper'
import { ensureDatabaseInitialized } from '#server/database'
import { Credential } from '#server/entities/credential'
import { CredentialConfigurationError } from '#server/utils/credential-error'

/** 令牌解析结果由用例控制（不碰真实加密 / GitHub） */
const { resolveCredentialToken, resolveCredentialCommitAuthor } = vi.hoisted(() => ({
    resolveCredentialToken: vi.fn(),
    resolveCredentialCommitAuthor: vi.fn(),
}))
vi.mock('./credential-auth', () => ({ resolveCredentialToken, resolveCredentialCommitAuthor }))

const { resolveScanExecutionCredential } = await import('./scan-orchestrator.service')

/**
 * 执行令牌解析的模式矩阵（R2-w1 的回归锁）：
 * - fix / fix-and-pr：环境型失败必须 fail-closed（否则 public 仓库会 clone 成功却静默不交付）
 * - report-only：环境型失败降级为无 token，运行以认证失败收尾并留下记录
 * - 配置错误：两种模式都在创建 run 前快速失败
 */
describe('resolveScanExecutionCredential', () => {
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
        resolveCredentialCommitAuthor.mockReset()
        resolveCredentialCommitAuthor.mockResolvedValue(undefined)
    })

    it('无凭据仓库 → 返回空对象（不调用解析）', async () => {
        await expect(resolveScanExecutionCredential({ credentialId: null }, 'fix')).resolves.toEqual({})
        expect(resolveCredentialToken).not.toHaveBeenCalled()
        expect(resolveCredentialCommitAuthor).not.toHaveBeenCalled()
    })

    it('App 凭据 → installation token + 安装 bot 提交作者', async () => {
        resolveCredentialToken.mockResolvedValue('ghs_installation')
        resolveCredentialCommitAuthor.mockResolvedValue({
            name: 'dependfix[bot]',
            email: '49699333+dependfix[bot]@users.noreply.github.com',
        })
        await expect(resolveScanExecutionCredential({ credentialId }, 'fix')).resolves.toEqual({
            token: 'ghs_installation',
            commitAuthor: {
                name: 'dependfix[bot]',
                email: '49699333+dependfix[bot]@users.noreply.github.com',
            },
        })
    })

    it('report-only 不解析 bot 作者（不额外请求 GitHub）', async () => {
        resolveCredentialToken.mockResolvedValue('ghs_installation')
        await expect(resolveScanExecutionCredential({ credentialId }, 'report-only')).resolves.toEqual({
            token: 'ghs_installation',
        })
        expect(resolveCredentialCommitAuthor).not.toHaveBeenCalled()
    })

    it('bot 作者解析失败 → 回退固定作者（仍返回 token）', async () => {
        resolveCredentialToken.mockResolvedValue('ghs_installation')
        resolveCredentialCommitAuthor.mockRejectedValue(new Error('403'))
        await expect(resolveScanExecutionCredential({ credentialId }, 'fix')).resolves.toEqual({
            token: 'ghs_installation',
        })
    })

    it('配置错误：fix / report-only 均在创建 run 前快速失败', async () => {
        resolveCredentialToken.mockRejectedValue(new CredentialConfigurationError('incomplete'))
        await expect(resolveScanExecutionCredential({ credentialId }, 'fix'))
            .rejects.toMatchObject({ name: 'CredentialConfigurationError' })
        await expect(resolveScanExecutionCredential({ credentialId }, 'report-only'))
            .rejects.toMatchObject({ name: 'CredentialConfigurationError' })
    })

    it('交付模式（fix / fix-and-pr）遇环境型失败 → fail-closed 上抛', async () => {
        resolveCredentialToken.mockRejectedValue(Object.assign(new Error('network'), { status: 502 }))
        await expect(resolveScanExecutionCredential({ credentialId }, 'fix')).rejects.toThrow('network')
        await expect(resolveScanExecutionCredential({ credentialId }, 'fix-and-pr')).rejects.toThrow('network')
    })

    it('report-only 遇环境型失败 → 降级为无 token（运行将以认证失败收尾）', async () => {
        resolveCredentialToken.mockRejectedValue(Object.assign(new Error('network'), { status: 502 }))
        await expect(resolveScanExecutionCredential({ credentialId }, 'report-only')).resolves.toEqual({})
    })

    it('PAT 解析成功 → 返回 token 且不带 App 配置', async () => {
        resolveCredentialToken.mockResolvedValue('ghp_token')
        await expect(resolveScanExecutionCredential({ credentialId }, 'fix')).resolves.toEqual({ token: 'ghp_token' })
    })
})
