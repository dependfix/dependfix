import { describe, expect, it } from 'vitest'
import { githubAppDocsUrl } from '../../app/utils/github-app-docs'

describe('githubAppDocsUrl', () => {
    it('zh-CN 指向中文官方文档', () => {
        expect(githubAppDocsUrl('zh-CN')).toBe('https://docs.github.com/zh/apps/creating-github-apps/registering-a-github-app/registering-a-github-app')
    })

    it('其它语言回落到英文官方文档', () => {
        expect(githubAppDocsUrl('en')).toBe('https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/registering-a-github-app')
        expect(githubAppDocsUrl('ja')).toBe('https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/registering-a-github-app')
    })
})
