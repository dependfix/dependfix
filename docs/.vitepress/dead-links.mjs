/**
 * VitePress 死链 allowlist：只放行仓库源码指针前缀（不计入站点路由）。
 *
 * 背景：docs 下的规范 / 设计 / 指南会引用仓库内源码、Agent / Skill 定义与配置文件，
 * 这些目标不在 VitePress 路由中，构建时会报 dead link。全站 `ignoreDeadLinks: true`
 * 会掩盖真实断链；因此改为函数谓词 allowlist，仅对下列 7 类仓库根相对前缀放行，
 * 其余任何未解析链接（含站点路由 design / plan / guide 与路径逃逸）一律 fail-closed。
 *
 * 注意：VitePress 将 markdown 原始相对链接去掉查询串与 .md 后传入谓词，拿不到源文件路径；
 * 相对层级是否正确由 `pnpm run check:docs` 的 links 规则逐文件校验（路径必须真实存在），
 * 两者叠加保证「只豁免源码指针类目标」且「链接层级真实可解析」。该兜底对 docs/i18n/en-US/**
 * 存在虚拟路径盲区（站点 rewrite 少一层 i18n/），因此英文页不写指向中文源码指针的相对链接，
 * 统一使用同 locale 相对链接或 GitHub 绝对 URL。
 *
 * 清单与设计见 docs/design/governance/docs-readability-and-support-m82.md §3.4 与
 * docs/standards/documentation.md §2。
 */

/** 仓库源码指针 allowlist（归一化后的仓库根相对路径前缀）。 */
export const DEAD_LINK_ALLOWLIST = [
    { prefix: 'AGENTS', exact: true, reason: '根 AGENTS.md（规范 / 治理文档源码指针，不进 VitePress 路由）' },
    { prefix: '.github/agents/', reason: 'Agent 定义（.github/agents/*.agent.md）' },
    { prefix: '.github/skills/', reason: 'Skill 与 reference（.github/skills/**/*.md）' },
    { prefix: 'apps/platform', directory: true, reason: '平台源码与运维资产（visual README / docker 脚本 / env 示例 / i18n 目录及平台目录本身）' },
    { prefix: 'scripts/', reason: '脚本与说明（commitlint / README 等）' },
    { prefix: '.lintmdrc', exact: true, reason: 'lint-md 配置' },
    { prefix: '.ai/', reason: '项目覆盖层（.ai/overrides/skills/*.md）' },
]

/**
 * 归一化 VitePress 传入的链接串：去掉前导 `./` 与连续 `../` 路径段。
 * @param {string} url
 * @returns {string}
 */
export function normalizeDeadLinkUrl(url) {
    let value = String(url ?? '').trim()
    if (value.startsWith('./')) {
        value = value.slice(2)
    }
    while (value.startsWith('../')) {
        value = value.slice(3)
    }
    return value
}

/**
 * VitePress `ignoreDeadLinks` 谓词：命中 allowlist 前缀返回 true（忽略该死链），否则 false。
 * @param {string} url
 * @returns {boolean}
 */
export function isAllowedSourcePointer(url) {
    const raw = String(url ?? '')
    if (/%(?:2e|2f|5c)/i.test(raw) || raw.includes('\\')) {
        return false
    }
    const normalized = normalizeDeadLinkUrl(raw)
    if (!normalized || normalized.startsWith('/')) {
        return false
    }
    if (normalized.includes('..')) {
        return false
    }
    return DEAD_LINK_ALLOWLIST.some(({ prefix, exact, directory }) => {
        if (exact) {
            return normalized === prefix
        }
        if (directory) {
            return normalized === prefix || normalized.startsWith(`${prefix}/`)
        }
        return normalized.startsWith(prefix)
    })
}
