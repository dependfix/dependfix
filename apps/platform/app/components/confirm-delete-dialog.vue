<script setup lang="ts">
interface Props {
    /** 对话框是否打开 */
    open: boolean
    /** 标题（同时作为无障碍名称），需明确删除对象 */
    title: string
    /** 说明文本（同时作为无障碍描述），说明影响范围与不可恢复性 */
    description: string
    /** 危险操作确认按钮文案 */
    confirmLabel: string
    /** 取消按钮文案（缺省取公共「取消」） */
    cancelLabel?: string
    /** 请求进行中：禁用按钮并阻止关闭（防重复请求） */
    loading?: boolean
    /** 请求失败信息：保留对话框并展示，允许重试 */
    error?: string
    /** 面板宽度（响应式仍走 CaomeiDialog 的窄屏规则） */
    width?: string
}

const props = withDefaults(defineProps<Props>(), {
    cancelLabel: undefined,
    loading: false,
    error: '',
    width: '420px',
})

const emit = defineEmits<{
    'update:open': [value: boolean]
    confirm: []
}>()

const { t } = useI18n()
const cancelText = computed(() => props.cancelLabel ?? t('common.actions.cancel'))
const cancelButtonRef = ref<{ $el?: HTMLElement } | null>(null)

// 显式把初始焦点放到安全操作（取消），避免依赖库焦点顺序导致误触 Enter 直接确认
watch(
    () => props.open,
    async (open) => {
        if (!open) {
            return
        }
        await nextTick()
        cancelButtonRef.value?.$el?.focus()
    },
    { immediate: true },
)

const handleOpenChange = (value: boolean) => {
    if (!value && props.loading) {
        return
    }
    emit('update:open', value)
}

const handleCancel = () => {
    if (props.loading) {
        return
    }
    emit('update:open', false)
}

const handleConfirm = () => {
    if (props.loading) {
        return
    }
    emit('confirm')
}
</script>

<template>
    <CaomeiDialog
        :open="open"
        :title="title"
        :description="description"
        modal
        :closable="!loading"
        :close-on-overlay="!loading"
        :close-on-esc="!loading"
        :style="{'--caomei-dialog-width': width}"
        @update:open="handleOpenChange"
    >
        <div class="confirm-delete-dialog">
            <CaomeiMessage
                v-if="error"
                role="alert"
                tone="danger"
                :closable="false"
            >
                {{ error }}
            </CaomeiMessage>
            <div class="confirm-delete-dialog__actions">
                <CaomeiButton
                    ref="cancelButtonRef"
                    variant="secondary"
                    :disabled="loading"
                    @click="handleCancel"
                >
                    {{ cancelText }}
                </CaomeiButton>
                <CaomeiButton
                    variant="primary"
                    tone="danger"
                    :loading="loading"
                    :disabled="loading"
                    @click="handleConfirm"
                >
                    {{ confirmLabel }}
                </CaomeiButton>
            </div>
        </div>
    </CaomeiDialog>
</template>

<style lang="scss" scoped>
.confirm-delete-dialog {
    display: flex;
    flex-direction: column;
    gap: 12px;

    &__actions {
        display: flex;
        flex-wrap: wrap;
        justify-content: flex-end;
        gap: 8px;
    }
}
</style>
