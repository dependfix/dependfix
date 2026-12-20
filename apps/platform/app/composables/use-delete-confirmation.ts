import { computed, ref, type ComputedRef, type Ref } from 'vue'

export interface DeleteConfirmationOptions<T> {
    /** 对话框标题（明确删除对象 / 数量） */
    getTitle: (target: T) => string
    /** 对话框说明（影响范围与不可恢复性） */
    getDescription: (target: T) => string
}

export interface DeleteConfirmation<T> {
    target: Ref<T | null>
    open: ComputedRef<boolean>
    title: ComputedRef<string>
    description: ComputedRef<string>
    loading: Ref<boolean>
    error: Ref<string>
    openWith: (target: T) => void
    clear: () => void
    /** 绑定 ConfirmDeleteDialog 的 `@update:open` */
    onOpenChange: (open: boolean) => void
    /** 执行删除：成功关闭并返回 true，失败保留对话框、写入错误并返回 false */
    run: (task: (target: T) => Promise<void>, formatError: (failure: unknown) => string) => Promise<boolean>
}

/**
 * 删除二次确认状态机：统一各页面打开、提交中防重、失败保留可重试、成功后清理目标。
 * 提交中禁止切换目标或关闭对话框，避免并发删除与状态错配。
 */
export function useDeleteConfirmation<T>(options: DeleteConfirmationOptions<T>): DeleteConfirmation<T> {
    const target = ref<T | null>(null) as Ref<T | null>
    const loading = ref(false)
    const error = ref('')
    const open = computed(() => target.value !== null)
    const title = computed(() => (target.value ? options.getTitle(target.value) : ''))
    const description = computed(() => (target.value ? options.getDescription(target.value) : ''))

    const openWith = (item: T) => {
        if (loading.value) {
            return
        }
        target.value = item
        error.value = ''
    }

    const clear = () => {
        if (loading.value) {
            return
        }
        target.value = null
        error.value = ''
    }

    const onOpenChange = (value: boolean) => {
        if (!value) {
            clear()
        }
    }

    const run = async (
        task: (item: T) => Promise<void>,
        formatError: (failure: unknown) => string,
    ): Promise<boolean> => {
        const item = target.value
        if (!item || loading.value) {
            return false
        }
        loading.value = true
        error.value = ''
        try {
            await task(item)
            target.value = null
            return true
        } catch (failure) {
            error.value = formatError(failure)
            return false
        } finally {
            loading.value = false
        }
    }

    return { target, open, title, description, loading, error, openWith, clear, onOpenChange, run }
}

/** 从 $fetch / Error 中提取可读错误信息（优先服务端 `data.message`） */
export function deleteErrorMessage(failure: unknown, fallback: string): string {
    if (failure && typeof failure === 'object') {
        const data = (failure as { data?: { message?: unknown } }).data
        if (typeof data?.message === 'string' && data.message) {
            return data.message
        }
        if (failure instanceof Error && failure.message) {
            return failure.message
        }
    }
    return fallback
}
