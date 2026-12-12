/**
 * clipboard.ts 单测：优先 clipboard API，失败时回退 textarea，不可用时抛错。
 * 环境为 node，依赖全部注入 fake。
 */
import { describe, expect, it, vi } from 'vitest'
import { copyTextToClipboard } from './clipboard'

const makeDocument = (execResult = true) => {
    const textarea = {
        value: '',
        style: {} as Record<string, string>,
        select: vi.fn(),
    }
    const body = {
        appendChild: vi.fn(),
        removeChild: vi.fn(),
    }
    return {
        textarea,
        body,
        document: {
            createElement: vi.fn(() => textarea),
            body,
            execCommand: vi.fn(() => execResult),
        },
    }
}

describe('copyTextToClipboard', () => {
    it('uses the async clipboard API when available', async () => {
        const writeText = vi.fn(async () => undefined)
        const env = makeDocument()
        await copyTextToClipboard('hello', {
            navigator: { clipboard: { writeText } },
            document: env.document,
        })
        expect(writeText).toHaveBeenCalledWith('hello')
        expect(env.document.createElement).not.toHaveBeenCalled()
    })

    it('falls back to a hidden textarea when clipboard write rejects', async () => {
        const writeText = vi.fn(async () => {
            throw new Error('NotAllowedError')
        })
        const env = makeDocument()
        await copyTextToClipboard('run-1', {
            navigator: { clipboard: { writeText } },
            document: env.document,
        })
        expect(env.document.createElement).toHaveBeenCalledWith('textarea')
        expect(env.textarea.value).toBe('run-1')
        expect(env.textarea.select).toHaveBeenCalled()
        expect(env.document.execCommand).toHaveBeenCalledWith('copy')
        expect(env.body.appendChild).toHaveBeenCalledWith(env.textarea)
        expect(env.body.removeChild).toHaveBeenCalledWith(env.textarea)
    })

    it('throws when neither channel is available', async () => {
        await expect(copyTextToClipboard('x', {})).rejects.toThrow('clipboard unavailable')
    })

    it('does nothing for empty text', async () => {
        const writeText = vi.fn(async () => undefined)
        await copyTextToClipboard('', { navigator: { clipboard: { writeText } } })
        expect(writeText).not.toHaveBeenCalled()
    })

    it('throws when execCommand reports failure', async () => {
        const env = makeDocument(false)
        await expect(copyTextToClipboard('x', { document: env.document })).rejects.toThrow('copy command rejected')
        expect(env.body.removeChild).toHaveBeenCalledWith(env.textarea)
    })

    it('removes the textarea even when execCommand throws', async () => {
        const env = makeDocument()
        env.document.execCommand.mockImplementation(() => {
            throw new Error('copy failed')
        })
        await expect(copyTextToClipboard('x', { document: env.document })).rejects.toThrow('copy failed')
        expect(env.body.removeChild).toHaveBeenCalledWith(env.textarea)
    })
})
