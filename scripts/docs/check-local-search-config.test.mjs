/**
 * 防回归：VitePress 本地搜索配置必须位于顶层 themeConfig。
 *
 * VitePress local search 插件只读取 `site.themeConfig.search.provider`
 * （locale 级 themeConfig.search 不会启用搜索索引与搜索框），且索引默认覆盖内部
 * plan / design / standards / research 文档，会压过用户任务页的搜索结果。
 * 口径见 issue #331 的 `docs:dev` 搜索冒烟验收。
 */
import { describe, expect, it } from 'vitest'
import config from '../../docs/.vitepress/config.ts'

describe('docs 本地搜索配置', () => {
    it('顶层 themeConfig 启用 local search，locale 不重复声明', () => {
        expect(config.themeConfig?.search?.provider).toBe('local')
        expect(config.locales?.root?.themeConfig?.search).toBeUndefined()
        expect(config.locales?.['en-US']?.themeConfig?.search).toBeUndefined()
    })

    it('搜索索引排除内部治理与规划文档，保留用户文档并尊重 frontmatter search:false', async () => {
        const render = config.themeConfig.search.options._render
        expect(typeof render).toBe('function')
        const fakeMd = { render: (source) => `<p>${source}</p>` }
        expect(await render('# internal', { relativePath: 'plan/archive/x.md' }, fakeMd)).toBe('')
        expect(await render('# internal', { relativePath: 'design/governance/x.md' }, fakeMd)).toBe('')
        expect(await render('# internal', { relativePath: 'standards/x.md' }, fakeMd)).toBe('')
        expect(await render('# internal', { relativePath: 'research/x.md' }, fakeMd)).toBe('')
        expect(await render('# internal', { relativePath: 'i18n/en-US/design/governance/x.md' }, fakeMd)).toBe('')
        expect(await render('# user', { relativePath: 'guide/quick-start.md', frontmatter: {} }, fakeMd)).toBe(
            '<p># user</p>',
        )
        expect(await render('# hidden', { relativePath: 'guide/x.md', frontmatter: { search: false } }, fakeMd)).toBe('')
    })
})
