/**
 * check-global-skills：本地全局技能目录 preflight（口径见 `docs/standards/ai-governance.md` §7）。
 *
 * 只检查 `security-guardian` / `ui-validator` 是否存在于常见全局发现目录：
 * `~/.copilot/skills`、`~/.claude/skills`、`~/.config/opencode/skills`。
 * 不联网、不比对上游内容；缺失默认只告警，`--strict` 时 exit 1。
 * CI 不执行本检查：runner 没有用户全局目录。
 *
 * 用法：
 *   pnpm run check:global-skills
 *   pnpm run check:global-skills -- --strict --json
 */
import { existsSync, realpathSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { getCliArgs, isDirectExecution } from './shared/cli.mjs'

export const DEFAULT_SKILLS = ['security-guardian', 'ui-validator']

/** 常见全局技能目录（按 agent 生态）。 */
export function globalSkillDirs(home = homedir()) {
    return [join(home, '.copilot', 'skills'), join(home, '.claude', 'skills'), join(home, '.config', 'opencode', 'skills')]
}

function canonicalDir(dir) {
    try {
        if (!statSync(dir).isDirectory()) {
            return null
        }
        return realpathSync(dir)
    } catch {
        return null
    }
}

/**
 * 检查全局技能存在性。
 * @returns {{ ok: boolean, results: Array<{target: string, skill: string, status: 'ok'|'missing'}> , warnings: string[] }}
 */
export function checkGlobalSkills({ home = homedir(), skills = DEFAULT_SKILLS, targets = null } = {}) {
    const candidates = targets ?? globalSkillDirs(home)
    const warnings = []
    const seen = new Set()
    const dirs = []
    for (const dir of candidates) {
        const canonical = canonicalDir(dir)
        if (!canonical) {
            continue
        }
        if (!seen.has(canonical)) {
            seen.add(canonical)
            dirs.push(dir)
        }
    }
    if (dirs.length === 0) {
        warnings.push('未找到全局技能目录（~/.copilot/skills、~/.claude/skills、~/.config/opencode/skills）')
    }
    const results = []
    for (const target of dirs) {
        for (const skill of skills) {
            const status = existsSync(join(target, skill, 'SKILL.md')) ? 'ok' : 'missing'
            results.push({ target, skill, status })
            if (status === 'missing') {
                warnings.push(`${target} 缺少 ${skill}（安装需用户明确授权）`)
            }
        }
    }
    return { ok: dirs.length > 0 && results.every((item) => item.status === 'ok'), results, warnings }
}

function parseArgs(argv) {
    const options = { skills: [], targets: [], strict: false, json: false }
    for (const arg of getCliArgs(argv)) {
        if (arg === '--strict') {
            options.strict = true
        } else if (arg === '--json') {
            options.json = true
        } else if (arg.startsWith('--skill=')) {
            options.skills.push(...arg.slice('--skill='.length).split(',').map((item) => item.trim()).filter(Boolean))
        } else if (arg.startsWith('--target=')) {
            options.targets.push(...arg.slice('--target='.length).split(',').map((item) => item.trim()).filter(Boolean))
        } else {
            throw new Error(`未知参数：${arg}`)
        }
    }
    return options
}

export function main(argv = process.argv.slice(2)) {
    if (argv.includes('--help') || argv.includes('-h')) {
        console.log('用法: node scripts/check-global-skills.mjs [--strict] [--json] [--skill=a,b] [--target=p]')
        return 0
    }
    let options
    try {
        options = parseArgs(argv)
    } catch (failure) {
        console.error(`[check-global-skills] ${failure.message}`)
        return 2
    }
    const result = checkGlobalSkills({
        skills: options.skills.length > 0 ? options.skills : DEFAULT_SKILLS,
        targets: options.targets.length > 0 ? options.targets : null,
    })
    if (options.json) {
        console.log(JSON.stringify(result, null, 2))
    } else {
        for (const item of result.results) {
            console.log(`${item.status === 'ok' ? '✓' : '✗'} ${item.skill} @ ${item.target}`)
        }
        for (const warning of result.warnings) {
            console.warn(`[check-global-skills] 警告：${warning}`)
        }
        if (result.ok) {
            console.log('[check-global-skills] OK')
        }
    }
    if (options.strict && !result.ok) {
        return 1
    }
    return 0
}

if (isDirectExecution(import.meta.url)) {
    process.exit(main())
}
