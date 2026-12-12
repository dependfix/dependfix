/**
 * 复制文本到剪贴板（带非安全上下文 / 权限被拒的降级）。
 *
 * - 优先 `navigator.clipboard.writeText`（需要 secure context 与权限）；
 * - 失败时回退到隐藏 textarea + `document.execCommand('copy')`；
 * - 依赖可注入，便于 node 环境的单元测试。
 */

/** 复制依赖（缺省读全局；测试注入 fake）。 */
export interface ClipboardEnv {
    navigator?: {
        clipboard?: {
            writeText: (text: string) => Promise<void>
        }
    }
    document?: {
        createElement: (tag: 'textarea') => {
            value: string
            style: Record<string, string>
            select: () => void
        }
        body: {
            appendChild: (node: unknown) => void
            removeChild: (node: unknown) => void
        }
        execCommand?: (command: 'copy') => boolean
    }
}

const readGlobal = <T>(value: T | undefined, fallback: T | undefined): T | undefined => value ?? fallback

/**
 * 复制文本。两条通道都不可用时抛错（调用方决定是否提示）。
 */
export async function copyTextToClipboard(text: string, env: ClipboardEnv = {}): Promise<void> {
    if (!text) {
        return
    }
    const navigatorRef = readGlobal(env.navigator, typeof navigator === 'undefined' ? undefined : navigator)
    if (navigatorRef?.clipboard?.writeText) {
        try {
            await navigatorRef.clipboard.writeText(text)
            return
        } catch {
            // 权限被拒 / 非安全上下文：降级到 execCommand
        }
    }
    const documentRef = readGlobal(env.document, typeof document === 'undefined' ? undefined : document as unknown as ClipboardEnv['document'])
    if (!documentRef?.createElement || !documentRef.execCommand) {
        throw new Error('clipboard unavailable')
    }
    const textarea = documentRef.createElement('textarea')
    textarea.value = text
    textarea.style.position = 'fixed'
    textarea.style.opacity = '0'
    documentRef.body.appendChild(textarea)
    try {
        textarea.select()
        if (!documentRef.execCommand('copy')) {
            throw new Error('copy command rejected')
        }
    } finally {
        documentRef.body.removeChild(textarea)
    }
}
