#!/usr/bin/env node
/**
 * UI 静态守卫：
 * 1. CaomeiDialog / CaomeiDrawer 禁止 inline width（必须用 --caomei-dialog-width / --caomei-drawer-size）；
 * 2. 产物 CSS 禁止 `.dark :scope` 死规则（顶层 @include dark-mode 的编译产物）。
 *
 * 用法：node scripts/check-ui-guards.mjs [--root app] [--css .output/public/_nuxt]
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const STYLE_ATTR = /style=(["'])([\s\S]*?)\1/g
const WIDTH_PROP = /(?<![-\w])(?:min-?width|max-?width|width)['"]?\s*:/i

export function hasInlineWidth(source) {
    for (const match of source.matchAll(STYLE_ATTR)) {
        if (WIDTH_PROP.test(match[2])) {
            return true
        }
    }
    return false
}

export function scanVueInlineWidth(root) {
    const offenders = []
    const walk = (dir) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, entry.name)
            if (entry.isDirectory()) {
                walk(full)
            } else if (entry.name.endsWith('.vue')) {
                const source = fs.readFileSync(full, 'utf8')
                if (/Caomei(Dialog|Drawer)/.test(source) && hasInlineWidth(source)) {
                    offenders.push(full)
                }
            }
        }
    }
    if (fs.existsSync(root)) {
        walk(root)
    }
    return offenders
}

export function scanCssDarkScope(cssDir) {
    const offenders = []
    if (!fs.existsSync(cssDir)) {
        return offenders
    }
    for (const entry of fs.readdirSync(cssDir)) {
        if (!entry.endsWith('.css')) {
            continue
        }
        const full = path.join(cssDir, entry)
        if (fs.readFileSync(full, 'utf8').includes('.dark :scope')) {
            offenders.push(full)
        }
    }
    return offenders
}

function parseArgs(argv) {
    const args = { root: 'app', css: '.output/public/_nuxt' }
    for (let i = 0; i < argv.length; i += 2) {
        const key = argv[i]
        const value = argv[i + 1]
        if (key === '--root') {
            args.root = value
        } else if (key === '--css') {
            args.css = value
        }
    }
    return args
}

function main() {
    const { root, css } = parseArgs(process.argv.slice(2))
    if (!fs.existsSync(css)) {
        console.error(`[check-ui-guards] CSS 目录缺失（需先 build platform）: ${css}`)
        process.exit(1)
    }
    const inline = scanVueInlineWidth(root)
    const darkScope = scanCssDarkScope(css)
    if (inline.length > 0) {
        console.error('[check-ui-guards] 浮层 inline width:', inline.join(', '))
    }
    if (darkScope.length > 0) {
        console.error('[check-ui-guards] .dark :scope 死规则:', darkScope.join(', '))
    }
    if (inline.length > 0 || darkScope.length > 0) {
        process.exit(1)
    }
    console.log('[check-ui-guards] OK：无 inline width / .dark :scope')
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    main()
}
