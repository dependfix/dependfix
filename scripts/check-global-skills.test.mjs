/**
 * check-global-skills 测试：目录发现、去重、缺失告警与 strict 退出。
 */
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { checkGlobalSkills, globalSkillDirs } from './check-global-skills.mjs'

const roots = []

function makeHome() {
    const home = mkdtempSync(join(tmpdir(), 'global-skills-'))
    roots.push(home)
    return home
}

function writeSkill(home, dir, name) {
    const file = join(dir, name, 'SKILL.md')
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, '# skill\n')
}

afterEach(() => {
    while (roots.length > 0) {
        rmSync(roots.pop(), { recursive: true, force: true })
    }
})

describe('globalSkillDirs', () => {
    it('覆盖 Copilot / Claude / OpenCode 三个目录', () => {
        expect(globalSkillDirs('/home/u')).toEqual([
            '/home/u/.copilot/skills',
            '/home/u/.claude/skills',
            '/home/u/.config/opencode/skills',
        ])
    })
})

describe('checkGlobalSkills', () => {
    it('技能齐备 → ok', () => {
        const home = makeHome()
        const dir = join(home, '.copilot/skills')
        writeSkill(home, dir, 'security-guardian')
        writeSkill(home, dir, 'ui-validator')
        const result = checkGlobalSkills({ home })
        expect(result.ok).toBe(true)
        expect(result.results).toHaveLength(2)
        expect(result.warnings).toEqual([])
    })

    it('缺失 → 告警且 ok=false', () => {
        const home = makeHome()
        writeSkill(home, join(home, '.copilot/skills'), 'security-guardian')
        const result = checkGlobalSkills({ home })
        expect(result.ok).toBe(false)
        expect(result.warnings.some((warning) => warning.includes('缺少 ui-validator'))).toBe(true)
    })

    it('符号链接目录去重', () => {
        const home = makeHome()
        const copilot = join(home, '.copilot/skills')
        writeSkill(home, copilot, 'security-guardian')
        writeSkill(home, copilot, 'ui-validator')
        mkdirSync(join(home, '.config/opencode'), { recursive: true })
        symlinkSync(copilot, join(home, '.config/opencode/skills'), 'dir')
        const result = checkGlobalSkills({ home })
        expect(result.results.filter((item) => item.skill === 'ui-validator')).toHaveLength(1)
    })

    it('无任何全局目录 → warning 且 ok=false', () => {
        const home = makeHome()
        const result = checkGlobalSkills({ home })
        expect(result.ok).toBe(false)
        expect(result.warnings[0]).toContain('未找到全局技能目录')
    })

    it('指定 targets 只检查目标目录', () => {
        const home = makeHome()
        const dir = join(home, 'custom')
        writeSkill(home, dir, 'security-guardian')
        writeSkill(home, dir, 'ui-validator')
        const result = checkGlobalSkills({ home, targets: [dir] })
        expect(result.ok).toBe(true)
        expect(result.results.every((item) => item.target === dir)).toBe(true)
    })
})
