import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'

const script = fileURLToPath(new URL('../../scripts/check-ui-guards.mjs', import.meta.url))
const tempDirs: string[] = []

const makeTemp = (): string => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ui-guards-'))
    tempDirs.push(dir)
    return dir
}

const runGuard = (root: string, css: string): number => {
    try {
        execFileSync(process.execPath, [script, '--root', root, '--css', css], { stdio: 'pipe' })
        return 0
    } catch (error) {
        const status = (error as { status?: number }).status
        if (typeof status === 'number') {
            return status
        }
        throw error
    }
}

afterEach(() => {
    while (tempDirs.length > 0) {
        fs.rmSync(tempDirs.pop()!, { recursive: true, force: true })
    }
})

describe('check-ui-guards', () => {
    it('仅 vue 负例：拦截 inline width', () => {
        const dir = makeTemp()
        const app = path.join(dir, 'app')
        const css = path.join(dir, 'css')
        fs.mkdirSync(app, { recursive: true })
        fs.mkdirSync(css, { recursive: true })
        fs.writeFileSync(path.join(app, 'bad.vue'), '<CaomeiDialog :style="{width: \'10px\'}" />')
        expect(runGuard(app, css)).toBe(1)
    })

    it('仅 css 负例：拦截 .dark :scope', () => {
        const dir = makeTemp()
        const app = path.join(dir, 'app')
        const css = path.join(dir, 'css')
        fs.mkdirSync(app, { recursive: true })
        fs.mkdirSync(css, { recursive: true })
        fs.writeFileSync(path.join(css, 'bad.css'), '.dark :scope .x{color:red}')
        expect(runGuard(app, css)).toBe(1)
    })

    for (const [name, style] of [
        ['quoted kebab min-width', ':style="{ \'min-width\': \'10px\' }"'],
        ['maxWidth', ':style="{ maxWidth: \'20px\' }"'],
        ['static min-width', 'style="min-width: 10px"'],
    ] as const) {
        it(`${name} 命中`, () => {
            const dir = makeTemp()
            const app = path.join(dir, 'app')
            const css = path.join(dir, 'css')
            fs.mkdirSync(app, { recursive: true })
            fs.mkdirSync(css, { recursive: true })
            fs.writeFileSync(path.join(app, 'bad.vue'), `<CaomeiDialog ${style} />`)
            expect(runGuard(app, css)).toBe(1)
        })
    }

    it('合法浮层与干净产物通过', () => {
        const dir = makeTemp()
        const app = path.join(dir, 'app')
        const css = path.join(dir, 'css')
        fs.mkdirSync(app, { recursive: true })
        fs.mkdirSync(css, { recursive: true })
        fs.writeFileSync(path.join(app, 'ok.vue'), '<CaomeiDialog :style="{ \'--caomei-dialog-width\': \'520px\' }" />')
        fs.writeFileSync(path.join(css, 'ok.css'), '.dark .x{color:red}')
        expect(runGuard(app, css)).toBe(0)
    })
})
