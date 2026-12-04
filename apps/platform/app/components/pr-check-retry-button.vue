<script setup lang="ts">
/**
 * PR Check 行内「重试修复」入口（失败终态 + PR 开启时才渲染）。
 *
 * 为什么独立组件：行内重试含配额展示、错误码分流与刷新回调，内联会把页面推到 max-lines 上限。
 * 业务边界：本组件只负责交互与提示，准入 / 配额 / 幂等由 `POST /api/pr-checks/[id]/retry` 判定；
 * 重试成功后由父级刷新列表（配额由服务端回传，不在前端自行累加）。
 */
interface RetryQuota {
    limit: number
    used: number
    remaining: number
}

interface RetryRow {
    id: string
    prNumber: number
    prState: string
    conclusion: string
    /** 配额由端点回传；结构上可选，缺失时按「已用尽」保守处理，避免旧缓存行直接渲染崩 */
    retryQuota?: RetryQuota
}

const props = defineProps<{ row: RetryRow }>()
const emit = defineEmits<{ refresh: [] }>()

const { t } = useI18n()
const requestFetch = useRequestFetch()
const toast = useToast()
const isRetrying = ref(false)

/** 可重试：PR 仍开启且结论属失败终态（与服务端 isFeedbackFailureConclusion 同口径）。 */
const RETRYABLE_CONCLUSIONS = new Set(['failure', 'timed_out', 'action_required'])
const canRetry = computed(() => props.row.prState === 'open' && RETRYABLE_CONCLUSIONS.has(props.row.conclusion))
const quota = computed<RetryQuota>(() => props.row.retryQuota ?? { limit: 0, used: 0, remaining: 0 })

const handleRetry = async () => {
    isRetrying.value = true
    try {
        const res = await requestFetch<{
            runId: string
            runStatus: string
            quota: RetryQuota
        }>(`/api/pr-checks/${props.row.id}/retry`, { method: 'POST' })
        toast.success({
            title: t('prChecks.retry.success', { prNumber: props.row.prNumber, remaining: res.quota.remaining }),
            duration: 4000,
        })
        emit('refresh')
    } catch (error) {
        // h3 sendError 的响应体形如 `{ statusCode, statusMessage, data: { code } }`；
        // 部分中间层会把 data 摊平，故两处都读一次（code 是稳定判定位）。
        const payload = (error as { data?: { code?: string, data?: { code?: string }, message?: string } }).data
        const code = payload?.code ?? payload?.data?.code
        const message = payload?.message
            ?? (error as { message?: string }).message
            ?? String(error)
        toast.danger({
            title: code === 'PR_CHECK_RETRY_QUOTA_EXCEEDED'
                ? t('prChecks.retry.quotaExceeded')
                : t('prChecks.retry.failed', { message }),
            duration: 5000,
        })
    } finally {
        isRetrying.value = false
    }
}
</script>

<template>
    <div
        v-if="canRetry"
        class="pr-check-retry"
    >
        <CaomeiButton
            tone="neutral"
            size="sm"
            :loading="isRetrying"
            :disabled="quota.remaining === 0"
            :title="quota.remaining === 0 ? t('prChecks.retry.quotaExceeded') : undefined"
            @click="handleRetry"
        >
            {{ t('prChecks.retry.action') }}
        </CaomeiButton>
        <span class="pr-check-retry__quota">
            {{ t('prChecks.retry.quotaHint', {used: quota.used, limit: quota.limit}) }}
        </span>
    </div>
</template>

<style lang="scss" scoped>
.pr-check-retry {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: $space-2;

    &__quota {
        font-size: 0.75rem;
        color: var(--app-text-muted);
        white-space: nowrap;
    }
}
</style>
