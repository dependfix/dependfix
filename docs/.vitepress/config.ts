import { defineConfig } from 'vitepress'
import { isAllowedSourcePointer } from './dead-links.mjs'
import {
    CLICK_HANDLER_MARKER,
    injectFallbackTargetMeta,
    LANGUAGE_SWITCH_CLICK_HANDLER,
    writeFallbackEntries,
} from './i18n-fallback.mjs'

// VitePress 多语言配置（[archive/todo-archive-phases-m26.md §M26.3](https://github.com/dependfix/dependfix/blob/master/docs/plan/archive/todo-archive-phases-m26.md#m263-p2--治理--ux-c69-文档站--包-readme-多语言-en-us-p07-commits--860-行--standard-depth-audit) + [docs-and-readme-i18n.md §6.1](../design/governance/docs-and-readme-i18n.md)）。
//
// 参照 momei 模式：
// - rewrites 把 `i18n/en-US/*` 重写为对外 URL `/*`（保留 `en-US/` 物理目录镜像但不暴露内部组织）
// - locales 配 root (zh-CN) + 'en-US'
// - nav + sidebar 每个 locale 都配（与 momei 一致）
//
// https://vitepress.dev/reference/site-config
const zhNav = [
    { text: '使用', link: '/guide/quick-start' },
    { text: '参考', link: '/reference/' },
    { text: '项目', link: '/project/' },
    { text: 'GitHub', link: 'https://github.com/dependfix/dependfix' },
]
const enNav = [
    { text: 'Quick Start', link: '/en-US/guide/quick-start' },
    { text: 'Configuration', link: '/en-US/guide/configuration' },
    { text: 'GitHub', link: 'https://github.com/dependfix/dependfix' },
]

const zhSidebar = {
    '/project/': [
        {
            text: '项目',
            items: [
                { text: '项目概览', link: '/project/' },
                { text: '开发入口', link: '/development/' },
                { text: '路线图', link: '/plan/roadmap' },
                { text: '项目规范', link: '/standards/' },
            ],
        },
    ],
    '/development/': [
        {
            text: '开发',
            items: [
                { text: '开发入口', link: '/development/' },
                { text: '页面模板', link: '/development/templates/' },
                { text: 'AI 协同开发', link: '/guide/ai-development' },
                { text: '开发规范', link: '/standards/development' },
            ],
        },
    ],
    '/guide/': [
        {
            text: '指南',
            items: [
                { text: '快速开始', link: '/guide/quick-start' },
                { text: '只读扫描', link: '/guide/report-only' },
                { text: '修复并提 PR', link: '/guide/fix-and-pr' },
                { text: 'CLI 使用', link: '/guide/cli' },
                { text: 'GitHub Action', link: '/guide/github-action' },
                { text: 'Token 配置', link: '/guide/token-configuration' },
                { text: '平台使用', link: '/guide/platform' },
                { text: '沙箱执行', link: '/guide/sandbox' },
                { text: '技术栈详解', link: '/guide/tech-stack' },
                { text: '配置说明', link: '/guide/configuration' },
                { text: 'Docker 部署', link: '/guide/deployment' },
                { text: 'PR 自动合并配置', link: '/guide/auto-merge' },
                { text: '发布指南', link: '/guide/release' },
                { text: '发布记录', link: '/guide/release-records' },
                { text: '1.0.0 发布清单', link: '/guide/release-1.0' },
                { text: '1.0 契约冻结与迁移', link: '/guide/contract-freeze' },
                { text: '1.0 真实环境验证矩阵', link: '/guide/real-env-matrix' },
                { text: 'AI 协同开发', link: '/guide/ai-development' },
            ],
        },
    ],
    '/reference/': [
        {
            text: '参考',
            items: [
                { text: '参考索引', link: '/reference/' },
                { text: 'CLI 使用', link: '/guide/cli' },
                { text: 'GitHub Action', link: '/guide/github-action' },
                { text: '配置说明', link: '/guide/configuration' },
                { text: '配置参考', link: '/reference/configuration' },
                { text: '平台环境变量', link: '/reference/platform-environment' },
                { text: '只读 API v1', link: '/guide/api-v1' },
                { text: '契约冻结', link: '/guide/contract-freeze' },
                { text: '真实环境验证矩阵', link: '/guide/real-env-matrix' },
                { text: '发布记录', link: '/guide/release-records' },
            ],
        },
    ],
    '/troubleshooting/': [
        {
            text: '排障',
            items: [
                { text: '部署排障', link: '/troubleshooting/deployment' },
                { text: '扫描队列排障', link: '/troubleshooting/scan-queue' },
                { text: '验证链排障', link: '/troubleshooting/verification' },
            ],
        },
    ],
    '/design/': [
        {
            text: '模块设计',
            items: [
                { text: '模块索引', link: '/design/modules/index' },
                { text: '系统架构', link: '/design/governance/architecture' },
                { text: '数据模型', link: '/design/modules/data-model' },
                { text: 'Dependabot 拉取', link: '/design/modules/dependabot-fetcher' },
                { text: '依赖升级修复器', link: '/design/modules/dependency-fixer' },
                { text: '依赖分组升级', link: '/design/modules/dependency-grouping' },
                { text: 'GitHub 客户端', link: '/design/modules/github-client' },
                { text: 'pnpm audit fallback', link: '/design/modules/pnpm-audit-fallback' },
                { text: 'pnpm lockfile 修复器', link: '/design/modules/pnpm-lockfile-fixer' },
                { text: '报告生成器', link: '/design/modules/report-generator' },
            ],
        },
        {
            text: '专项设计与治理（governance）',
            items: [
                { text: '治理索引', link: '/design/governance/index' },
            ],
        },
    ],
    '/plan/': [
        {
            text: '规划',
            items: [
                { text: '路线图', link: '/plan/roadmap' },
                { text: '当前任务', link: '/plan/todo' },
                { text: '待办积压', link: '/plan/backlog' },
            ],
        },
    ],
    '/standards/': [
        {
            text: '项目规范',
            items: [
                { text: '规范索引', link: '/standards/' },
                { text: 'AI 协作规范', link: '/standards/ai-collaboration' },
                { text: 'AI 资产治理', link: '/standards/ai-governance' },
                { text: '开发规范', link: '/standards/development' },
                { text: '测试规范', link: '/standards/testing' },
                { text: '文档规范', link: '/standards/documentation' },
                { text: '安全规范', link: '/standards/security' },
                { text: '审计规范', link: '/standards/audit' },
                { text: 'Git 规范', link: '/standards/git' },
                { text: 'GitHub 协作规范', link: '/standards/github-collaboration' },
                { text: '规划规范', link: '/standards/planning' },
                { text: 'API 规范', link: '/standards/api' },
                { text: '平台规范', link: '/standards/platform' },
                { text: 'i18n 规范', link: '/standards/i18n' },
                { text: '外部 Skills 准入', link: '/standards/external-skills-intake' },
                { text: '性能规范', link: '/standards/performance' },
            ],
        },
    ],
    '/research/': [
        {
            text: '调研',
            items: [
                { text: '调研规范', link: '/research/README' },
                { text: '竞品分析（2026-07）', link: '/research/2026-07-26-competitive-research' },
                { text: '发布工具对比（2026-08）', link: '/research/2026-08-02-release-tools-comparison' },
                { text: 'momei 平台参考（2026-08）', link: '/research/2026-08-07-momei-platform-reference' },
                { text: '第三方可观测性评估（2026-10）', link: '/research/2026-10-27-third-party-observability-evaluation' },
                { text: 'better-auth cookie 路径审计', link: '/research/better-auth-set-cookie-path-audit' },
                { text: 'Code Scanning B 类样本', link: '/research/code-scanning-b-class-samples' },
            ],
        },
    ],
}

const enSidebar = {
    '/en-US/guide/': [
        {
            text: 'Guide',
            items: [
                { text: 'Quick Start', link: '/en-US/guide/quick-start' },
                { text: 'CLI Usage', link: '/en-US/guide/cli' },
                { text: 'GitHub Action', link: '/en-US/guide/github-action' },
                { text: 'Platform', link: '/en-US/guide/platform' },
                { text: 'Sandbox', link: '/en-US/guide/sandbox' },
                { text: 'Tech Stack', link: '/en-US/guide/tech-stack' },
                { text: 'Configuration', link: '/en-US/guide/configuration' },
                { text: 'Docker Deployment', link: '/en-US/guide/deployment' },
            ],
        },
    ],
    '/en-US/design/': [
        {
            text: 'Architecture & Governance',
            items: [
                { text: 'Governance Index', link: '/en-US/design/governance/index' },
                { text: 'Architecture', link: '/en-US/design/governance/architecture' },
            ],
        },
    ],
    '/en-US/standards/': [
        {
            text: 'Standards',
            items: [
                { text: 'i18n Standard', link: '/en-US/standards/i18n' },
            ],
        },
    ],
}

// rewrites 把 docs/i18n/en-US/* 重写为对外 URL /en-US/*（去掉内部 i18n/ 前缀）
const translatedDocSourcePattern = /^i18n\/(en-US)\//

// 本地搜索只索引人类文档平面（指南 / 参考 / 排障 / 项目 / 开发入口）；
// 内部治理与规划文档（plan / design / standards / research）仍公开可读，但不参与本地搜索排序，
// 避免归档与设计稿压过用户任务页（issue #331 搜索冒烟口径）。
const localSearchExcludedPattern = /^(?:i18n\/)?(?:en-US\/)?(?:plan|design|standards|research)\//
function isExcludedFromLocalSearch(relativePath: string): boolean {
    return localSearchExcludedPattern.test(relativePath)
}

export default defineConfig({
    title: 'dependfix',
    description: '自动化处理 Dependabot / Code Scanning 安全告警',
    lang: 'zh-CN',
    lastUpdated: true,
    cleanUrls: true,
    // VitePress local search 插件与内置搜索入口只读取顶层 themeConfig.search；
    // 仅写在各 locale 的 themeConfig 下会被构建期判定为非 local（搜索框不渲染），故单点声明于此。
    themeConfig: {
        search: {
            provider: 'local',
            options: {
                _render(src, env, md) {
                    if (isExcludedFromLocalSearch(env.relativePath)) {
                        return ''
                    }
                    const html = md.render(src, env)
                    return env.frontmatter?.search === false ? '' : html
                },
            },
        },
    },
    ignoreDeadLinks: [isAllowedSourcePointer],
    // 文档站 favicon 与品牌资产（与仓库根 assets/brand/svg/ 同步；
    // 复制而非符号链接，避免 Windows + WSL 跨平台 symlink 兼容问题）
    head: [
        ['link', { rel: 'icon', type: 'image/svg+xml', href: '/brand/favicon.svg' }],
        // 未翻译页语言菜单走整页导航的客户端补丁（捕获阶段先于 VitePress 路由处理器）；
        // 标记用 data 属性（内联脚本的注释会被构建期压缩移除）
        ['script', { 'data-i18n-fallback-handler': CLICK_HANDLER_MARKER }, LANGUAGE_SWITCH_CLICK_HANDLER],
    ],

    rewrites(id) {
        return id.replace(translatedDocSourcePattern, '$1/')
    },

    // 语言切换兜底入口页：未翻译页的 `/en-US/<同路径>` 在构建产物中补一个可用入口页，
    // 避免语言菜单落到 404（依据 [i18n 规范 §2.1](../standards/i18n.md) `source-only` 分层）。
    // 入口页不在客户端路由表中，故注入「目标标记 + 捕获阶段点击补丁」让语言切换走整页导航。
    transformPageData(pageData, ctx) {
        return injectFallbackTargetMeta(pageData, ctx)
    },

    async buildEnd(siteConfig) {
        await writeFallbackEntries(siteConfig)
    },

    locales: {
        root: {
            label: '简体中文',
            lang: 'zh-CN',
            title: 'dependfix',
            description: '自动化处理 Dependabot / Code Scanning 安全告警',
            themeConfig: {
                logo: { src: '/brand/logo-mark.svg', alt: 'dependfix' },
                nav: zhNav,
                sidebar: zhSidebar,
                socialLinks: [
                    { icon: 'github', link: 'https://github.com/dependfix/dependfix' },
                ],
                footer: {
                    message: 'Released under the MIT License.',
                    copyright: 'Copyright © 2026 CaoMeiYouRen',
                },
            },
        },
        'en-US': {
            label: 'English',
            lang: 'en-US',
            title: 'dependfix',
            description: 'Auto-fix GitHub Dependabot / Code Scanning security alerts',
            themeConfig: {
                logo: { src: '/brand/logo-mark.svg', alt: 'dependfix' },
                nav: enNav,
                sidebar: enSidebar,
                socialLinks: [
                    { icon: 'github', link: 'https://github.com/dependfix/dependfix' },
                ],
                footer: {
                    message: 'Released under the MIT License.',
                    copyright: 'Copyright © 2026 CaoMeiYouRen',
                },
            },
        },
    },
})
