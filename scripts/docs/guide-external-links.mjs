/**
 * guide-external-links —— 用户可见指南的相对链接不得逃出 `docs/`。
 *
 * 背景：`links` 面只核磁盘路径存在性——指向 `apps/` / `scripts/` / `.github/` 的仓库
 * 相对路径在 GitHub 视图可跳转，但 VitePress 只发布 `docs/`，产物里是 404；站点
 * `ignoreDeadLinks: true` 让构建静默通过。站外目标应改用 GitHub 绝对 URL
 * （`https://github.com/dependfix/dependfix/blob/master/<path>`），站内目标保持相对路径。
 *
 * 覆盖边界：只覆盖用户可见指南（`docs/guide/**` 与 en-US 镜像）；内部文档
 * （plan / standards / design / research）以仓库相对路径作为源码指针，属有意保留。
 */
import { existsSync } from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { walkMdFiles } from '../shared/md-walk.mjs'
import { EXTERNAL_LINK_RE, LINK_RE, forEachProseLine } from './md-scan.mjs'

/** 用户可见指南目录（VitePress 导航面）。 */
export const GUIDE_DIRS = ['docs/guide', 'docs/i18n/en-US/guide']

/** 本地绝对路径（POSIX / Windows 盘符 / UNC）；指南页同样不接受。 */
const ABS_PATH_RE = /^(?:[a-zA-Z]:[\\/]|\\\\|\/)/

export function checkGuideExternalLinks(repoRoot) {
    const files = []
    const errors = []
    for (const dir of GUIDE_DIRS) {
        const absDir = join(repoRoot, dir)
        if (!existsSync(absDir)) {
            continue
        }
        for (const file of walkMdFiles(absDir)) {
            files.push(file)
            const rel = relative(repoRoot, file)
            forEachProseLine(file, (line, lineNum) => {
                const clean = line.replace(/`[^`]*`/g, '')
                for (const m of clean.matchAll(LINK_RE)) {
                    const target = m[2]
                    if (!target || EXTERNAL_LINK_RE.test(target)) {
                        continue
                    }
                    const [pathPart] = target.split('#')
                    if (!pathPart || ABS_PATH_RE.test(pathPart)) {
                        continue
                    }
                    const resolved = resolve(dirname(file), pathPart)
                    const relToDocs = relative(join(repoRoot, 'docs'), resolved)
                    const sep = relToDocs.includes('\\') ? '\\' : '/'
                    if (relToDocs === '..' || relToDocs.startsWith(`..${sep}`) || isAbsolute(relToDocs)) {
                        errors.push(
                            `${rel}:${lineNum} 指南页链接指向 docs/ 之外（VitePress 产物会 404，`
                            + `应改用 GitHub 绝对 URL）: ${target}`,
                        )
                    }
                }
            })
        }
    }
    return { files, errors }
}
