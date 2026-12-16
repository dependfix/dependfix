import { describe, expect, it } from 'vitest'
import {
    DEAD_LINK_ALLOWLIST,
    isAllowedSourcePointer,
    normalizeDeadLinkUrl,
} from './dead-links.mjs'

describe('docs dead link allowlist', () => {
    it('列出 7 类仓库源码指针前缀且均有理由', () => {
        expect(DEAD_LINK_ALLOWLIST).toHaveLength(7)
        for (const entry of DEAD_LINK_ALLOWLIST) {
            expect(entry.reason?.length ?? 0).toBeGreaterThan(4)
        }
    })

    it('归一化前导 ./ 与连续 ../', () => {
        expect(normalizeDeadLinkUrl('./../../../AGENTS')).toBe('AGENTS')
        expect(normalizeDeadLinkUrl('../../../AGENTS')).toBe('AGENTS')
        expect(normalizeDeadLinkUrl('../../.github/skills/code-reviewer/SKILL')).toBe('.github/skills/code-reviewer/SKILL')
        expect(normalizeDeadLinkUrl('AGENTS')).toBe('AGENTS')
        expect(normalizeDeadLinkUrl('./../../../AGENTS#x')).toBe('AGENTS#x')
    })

    it.each([
        './../../../AGENTS',
        '../../AGENTS',
        './../../.github/agents/code-auditor.agent',
        './../../../.github/skills/code-reviewer/references/code-quality-checklist',
        './../../../apps/platform/tests/visual/README',
        './../../apps/platform',
        './../../apps/platform/.env.full.example',
        './../../scripts/commitlint/index',
        './../../.lintmdrc',
        './../../../.ai/overrides/skills/ui-validator',
    ])('放行源码指针：%s', (url) => {
        expect(isAllowedSourcePointer(url)).toBe(true)
    })

    it.each([
        './../../../design/governance/queue-stale-recovery',
        '../../../../plan/archive/todo-archive-phases-m26',
        './../../../guide/release',
        './../../../reference/configuration',
        'AGENTSX',
        '.github/agentsX/x',
        'scriptsX/y',
        'apps/platformX',
        'apps/platformX/y',
        '../outside',
        '/reference/configuration',
        './../../../AGENTS/extra',
        './../../../..',
        '.github/skills/../agents/x',
        '././../AGENTS',
        '.github/skills/%2e%2e/agents/x',
        '.github/skills/%2f/etc',
        '.github\\skills\\x',
    ])('拒绝非源码指针：%s', (url) => {
        expect(isAllowedSourcePointer(url)).toBe(false)
    })
})
