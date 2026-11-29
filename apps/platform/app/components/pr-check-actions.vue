<script setup lang="ts">
/**
 * PR Check 行内操作（ack 告警 / 重试修复）。
 *
 * 为什么独立组件：两个操作各自有加载态、错误码分流与刷新回调，内联会把页面推到 max-lines 上限；
 * 业务边界不变——ack 只关告警不改结论，重试的准入 / 配额 / 幂等由服务端判定。
 */
import PrCheckRetryButton from './pr-check-retry-button.vue'

interface RowActions {
    id: string
    prNumber: number
    alertFiring: boolean
    prState: string
    conclusion: string
    retryQuota?: { limit: number, used: number, remaining: number }
}

const props = defineProps<{ row: RowActions }>()
const emit = defineEmits<{ refresh: [] }>()

const { t } = useI18n()
const requestFetch = useRequestFetch()
const toast = useToast()
const isAcking = ref(false)

const handleAck = async () => {
    isAcking.value = true
    try {
        await requestFetch(`/api/pr-checks/${props.row.id}`, {
            method: 'PATCH',
            body: { alertFiring: false },
        })
        toast.success({
            title: t('prChecks.ack.success', { prNumber: props.row.prNumber }),
            duration: 3000,
        })
        emit('refresh')
    } catch (error) {
        const message = (error as { data?: { message?: string }, message?: string }).data?.message
            ?? (error as { message?: string }).message
            ?? String(error)
        toast.danger({
            title: t('prChecks.ack.failed', { message }),
            duration: 5000,
        })
    } finally {
        isAcking.value = false
    }
}
</script>

<template>
    <div class="pr-check-actions">
        <CaomeiButton
            v-if="row.alertFiring"
            tone="neutral"
            size="sm"
            :loading="isAcking"
            @click="handleAck"
        >
            {{ t('prChecks.ack.action') }}
        </CaomeiButton>
        <PrCheckRetryButton
            :row="row"
            @refresh="emit('refresh')"
        />
    </div>
</template>

<style lang="scss" scoped>
.pr-check-actions {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: $space-2;
}
</style>
