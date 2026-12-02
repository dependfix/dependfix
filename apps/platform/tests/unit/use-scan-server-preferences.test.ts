import { describe, expect, it } from 'vitest'
import { useScanServerPreferences } from '../../app/composables/use-scan-server-preferences'
import type { ScanServerDefaults, ScanServerDefaultsPatch } from '../../app/composables/use-scan-preferences'

/** 手动控制 resolve / reject 时机的保存桩（用于验证「保存中再次变更不丢弃」与补跑结果归因） */
const createDeferredSaver = () => {
    const calls: ScanServerDefaultsPatch[] = []
    const waiters: ((value: ScanServerDefaults) => void)[] = []
    const rejecters: ((reason?: unknown) => void)[] = []
    const save = (patch: ScanServerDefaultsPatch): Promise<ScanServerDefaults> => {
        calls.push(patch)
        return new Promise((resolve, reject) => {
            waiters.push(resolve)
            rejecters.push(reject)
        })
    }
    return { calls, waiters, rejecters, save }
}

/** 让出两个微任务，等待排队补跑进入下一次 deps.save 调用 */
const flushMicrotasks = async (): Promise<void> => {
    await Promise.resolve()
    await Promise.resolve()
}

describe('useScanServerPreferences', () => {
    it('加载成功填充 defaults；加载失败置 loadFailed 且保持空偏好（fail-open）', async () => {
        const ok = useScanServerPreferences({
            load: async () => ({ defaults: { mode: 'fix' }, ok: true }),
            save: async () => ({}),
        })
        await ok.load()
        expect(ok.defaults.value).toEqual({ mode: 'fix' })
        expect(ok.loadFailed.value).toBe(false)

        const failed = useScanServerPreferences({
            load: async () => ({ defaults: {}, ok: false }),
            save: async () => ({}),
        })
        await failed.load()
        expect(failed.defaults.value).toEqual({})
        expect(failed.loadFailed.value).toBe(true)
        expect(failed.loading.value).toBe(false)
    })

    it('保存成功返回 true 并回填整行；失败返回 false 且保留服务端消息', async () => {
        const ok = useScanServerPreferences({
            load: async () => ({ defaults: {}, ok: true }),
            save: async (patch) => ({ mode: patch.mode ?? undefined, severity: patch.severity ?? undefined }),
        })
        await expect(ok.save({ mode: 'fix' })).resolves.toBe(true)
        expect(ok.defaults.value).toEqual({ mode: 'fix' })

        const failed = useScanServerPreferences({
            load: async () => ({ defaults: {}, ok: true }),
            save: async () => {
                const error = new Error('save boom') as Error & { data?: { message: string } }
                error.data = { message: 'save boom' }
                throw error
            },
        })
        await expect(failed.save({ severity: 'all' })).resolves.toBe(false)
        expect(failed.saveFailed.value).toBe('save boom')
    })

    it('保存中再次变更不丢弃：本轮收尾后合并补跑一次', async () => {
        const deferred = createDeferredSaver()
        const state = useScanServerPreferences({
            load: async () => ({ defaults: {}, ok: true }),
            save: deferred.save,
        })

        const first = state.save({ mode: 'fix' })
        // 第一次仍在途中：第二次变更进入待补跑队列并立即返回 false
        await expect(state.save({ severity: 'all' })).resolves.toBe(false)
        expect(deferred.calls).toEqual([{ mode: 'fix' }])

        deferred.waiters[0]?.({ mode: 'fix' })
        // 收尾后自动补跑合并后的补丁（补跑未完成前 saving 仍为 true）
        await Promise.resolve()
        await Promise.resolve()
        expect(deferred.calls).toEqual([{ mode: 'fix' }, { severity: 'all' }])
        expect(state.saving.value).toBe(true)

        deferred.waiters[1]?.({ mode: 'fix', severity: 'all' })
        await expect(first).resolves.toBe(true)
        expect(state.defaults.value).toEqual({ mode: 'fix', severity: 'all' })
        expect(state.saving.value).toBe(false)
    })
})

describe('useScanServerPreferences（补跑结果归因）', () => {
    it('首轮成功 + 补跑失败：最终返回 false、保留失败文案（不弹成功）', async () => {
        const deferred = createDeferredSaver()
        const state = useScanServerPreferences({
            load: async () => ({ defaults: {}, ok: true }),
            save: deferred.save,
        })

        const first = state.save({ mode: 'fix' })
        await state.save({ severity: 'all' })
        deferred.waiters[0]?.({ mode: 'fix' })
        await flushMicrotasks()
        expect(deferred.calls).toEqual([{ mode: 'fix' }, { severity: 'all' }])

        deferred.rejecters[1]?.(Object.assign(new Error('boom'), { data: { message: 'boom' } }))
        await expect(first).resolves.toBe(false)
        expect(state.saveFailed.value).toBe('boom')
    })

    it('首轮失败 + 补跑成功：最终返回 true、清掉失败文案（只弹一次成功）', async () => {
        const deferred = createDeferredSaver()
        const state = useScanServerPreferences({
            load: async () => ({ defaults: {}, ok: true }),
            save: deferred.save,
        })

        const first = state.save({ mode: 'fix' })
        await state.save({ severity: 'all' })
        deferred.rejecters[0]?.(Object.assign(new Error('boom'), { data: { message: 'boom' } }))
        await flushMicrotasks()
        // 补跑已开始：本轮失败文案由补跑结果决定（补跑成功则不显示错误）
        expect(deferred.calls).toHaveLength(2)

        deferred.waiters[1]?.({ mode: 'fix', severity: 'all' })
        await expect(first).resolves.toBe(true)
        expect(state.saveFailed.value).toBe('')
    })
})
