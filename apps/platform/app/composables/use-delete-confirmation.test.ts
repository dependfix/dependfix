import { describe, expect, it, vi } from 'vitest'
import { deleteErrorMessage, useDeleteConfirmation } from './use-delete-confirmation'

interface Item {
    id: string
    name: string
}

function setup() {
    return useDeleteConfirmation<Item>({
        getTitle: (item) => `Delete ${item.name}?`,
        getDescription: () => 'Cannot be undone',
    })
}

describe('useDeleteConfirmation', () => {
    it('opens with target metadata and closes without calling delete on cancel', async () => {
        const state = setup()
        const task = vi.fn(() => Promise.resolve())
        state.openWith({ id: '1', name: 'alpha' })
        expect(state.open.value).toBe(true)
        expect(state.title.value).toBe('Delete alpha?')
        expect(state.description.value).toBe('Cannot be undone')
        state.onOpenChange(false)
        expect(state.open.value).toBe(false)
        expect(state.target.value).toBeNull()
        expect(await state.run(task, () => 'failed')).toBe(false)
        expect(task).not.toHaveBeenCalled()
    })

    it('runs delete once while busy, clears target on success', async () => {
        const state = setup()
        let resolve!: () => void
        const task = vi.fn(() => new Promise<void>((done) => {
            resolve = done
        }))
        state.openWith({ id: '1', name: 'alpha' })
        const first = state.run(task, () => 'failed')
        expect(state.loading.value).toBe(true)
        // 提交中再次打开 / 关闭 / 触发均被忽略，防重复请求与目标错配
        state.openWith({ id: '2', name: 'beta' })
        state.onOpenChange(false)
        expect(state.open.value).toBe(true)
        expect(state.title.value).toBe('Delete alpha?')
        expect(state.target.value?.id).toBe('1')
        expect(await state.run(task, () => 'failed')).toBe(false)
        expect(task).toHaveBeenCalledTimes(1)
        resolve()
        expect(await first).toBe(true)
        expect(state.open.value).toBe(false)
        expect(state.loading.value).toBe(false)
    })

    it('keeps dialog open with error on failure and allows retry', async () => {
        const state = setup()
        const task = vi
            .fn<(item: Item) => Promise<void>>()
            .mockRejectedValueOnce(new Error('boom'))
            .mockResolvedValueOnce(undefined)
        state.openWith({ id: '1', name: 'alpha' })
        expect(await state.run(task, (failure) => deleteErrorMessage(failure, 'unknown'))).toBe(false)
        expect(state.open.value).toBe(true)
        expect(state.error.value).toBe('boom')
        expect(state.loading.value).toBe(false)
        expect(await state.run(task, (failure) => deleteErrorMessage(failure, 'unknown'))).toBe(true)
        expect(state.open.value).toBe(false)
        expect(state.error.value).toBe('')
        expect(task).toHaveBeenCalledTimes(2)
    })
})

describe('deleteErrorMessage', () => {
    it('prefers server data.message then Error message then fallback', () => {
        expect(deleteErrorMessage({ data: { message: 'server message' } }, 'fallback')).toBe('server message')
        expect(deleteErrorMessage(new Error('error message'), 'fallback')).toBe('error message')
        expect(deleteErrorMessage(undefined, 'fallback')).toBe('fallback')
    })
})
