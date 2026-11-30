import 'reflect-metadata'
import { describe, expect, it } from 'vitest'
import { toRepositoryListView, toRepositoryViewerView } from './repos'
import { Repository } from '#server/entities/repository'

/** 构造最小 Repository（实体默认值覆盖其余列）。 */
const makeRepo = (): Repository => {
    const repo = new Repository()
    Object.assign(repo, {
        id: 'repo-1',
        owner: 'acme',
        name: 'web',
        platform: 'github',
        defaultBranch: 'main',
        packageManager: 'pnpm',
        credentialId: 'cred-1',
        verifyCommands: JSON.stringify(['pnpm build', 'pnpm test']),
        note: '内部备注：含私有 registry 凭据说明',
        tags: JSON.stringify(['frontend']),
    })
    return repo
}

describe('仓库视图 — viewer 最小暴露', () => {
    it('列表视图（admin/org_admin）保留 verifyCommands 与备注', () => {
        const view = toRepositoryListView(makeRepo())
        expect(view.verifyCommands).toEqual(['pnpm build', 'pnpm test'])
        expect(view.note).toBe('内部备注：含私有 registry 凭据说明')
    })

    it('viewer 视图隐藏 verifyCommands / 备注，仅保留布尔状态', () => {
        const view = toRepositoryViewerView(makeRepo())
        expect(view.verifyCommands).toEqual([])
        expect(view.note).toBeNull()
        expect(view.hasCustomVerifyCommands).toBe(true)
        // 其余列表字段保持不变
        expect(view.owner).toBe('acme')
        expect(view.name).toBe('web')
    })
})
