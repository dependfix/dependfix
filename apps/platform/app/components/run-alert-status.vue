<script setup lang="ts">
/**
 * 运行详情「告警状态探测」区块（F2）：
 * 展示只读探测的告警源状态 / 探测时间 / 来源；旧 run 无 `alertsStatus` 时仅提示历史快照，
 * 不把历史 403 当作当前「未开启」。
 */
interface AlertStatusItem {
    repository: string
    source: string
    status: string
    probedAt: string | null
    probeSource: string | null
}

const props = defineProps<{
    summary?: Record<string, unknown> | null
}>()

const { t, locale } = useI18n()

const alertsStatus = computed<AlertStatusItem[]>(() => {
    const raw = props.summary?.alertsStatus
    if (!Array.isArray(raw)) {
        return []
    }
    return raw
        .filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
        .map((item) => ({
            repository: typeof item.repository === 'string' ? item.repository : '—',
            source: typeof item.source === 'string' ? item.source : '—',
            status: typeof item.status === 'string' ? item.status : 'unknown',
            probedAt: typeof item.probedAt === 'string' ? item.probedAt : null,
            probeSource: typeof item.probeSource === 'string' ? item.probeSource : null,
        }))
})

const legacyDisabledCount = computed(() => {
    const value = props.summary?.reposWithAlertsDisabled
    return typeof value === 'number' && Number.isFinite(value) ? value : 0
})

const showHistorical = computed(() => alertsStatus.value.length === 0 && legacyDisabledCount.value > 0)

const statusLabel = (status: string): string => {
    const labels: Record<string, string> = {
        enabled: t('runs.alertStatusEnabled'),
        disabled: t('runs.alertStatusDisabled'),
        'permission-denied': t('runs.alertStatusPermissionDenied'),
        'not-configured': t('runs.alertStatusNotConfigured'),
        unknown: t('runs.alertStatusUnknown'),
        historical: t('runs.alertStatusHistorical'),
    }
    return labels[status] ?? t('runs.alertStatusUnknown')
}

const statusTone = (status: string) => {
    if (status === 'enabled') {
        return 'success' as const
    }
    if (status === 'permission-denied' || status === 'not-configured') {
        return 'warning' as const
    }
    return 'neutral' as const
}

const formatProbeTime = (value: string | null): string => {
    if (!value) {
        return '—'
    }
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? value : date.toLocaleString(locale.value, { hour12: false })
}
</script>

<template>
    <div v-if="alertsStatus.length > 0 || showHistorical" class="run-alert-status">
        <h4 class="run-alert-status__title">
            {{ t('runs.alertStatusTitle') }}
        </h4>
        <p v-if="showHistorical" class="run-alert-status__hint">
            {{ t('runs.alertStatusHistoricalHint') }}
        </p>
        <ul v-else class="run-alert-status__list">
            <li
                v-for="(item, index) in alertsStatus"
                :key="`${item.repository}-${item.source}-${index}`"
                class="run-alert-status__item"
            >
                <strong>{{ item.repository }}</strong>
                <span class="run-alert-status__source">{{ item.source }}</span>
                <CaomeiTag :tone="statusTone(item.status)">
                    {{ statusLabel(item.status) }}
                </CaomeiTag>
                <span class="run-alert-status__meta">
                    {{ t('runs.alertStatusMeta', {
                        time: formatProbeTime(item.probedAt),
                        source: item.probeSource ?? '—'
                    }) }}
                </span>
            </li>
        </ul>
    </div>
</template>

<style lang="scss" scoped>
.run-alert-status {
    margin-bottom: $space-3;

    &__title {
        margin: 0 0 $space-2;
        font-weight: 600;
        font-size: $font-size-sm;
    }

    &__list {
        display: flex;
        flex-direction: column;
        gap: $space-2;
        margin: 0;
        padding: $space-2 $space-3;
        border: 1px solid var(--app-border);
        border-radius: $radius-md;
        list-style: none;
    }

    &__item {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: $space-2;
        min-width: 0;
        font-size: $font-size-sm;
        overflow-wrap: anywhere;
    }

    &__source {
        color: var(--app-text-muted);
    }

    &__meta,
    &__hint {
        color: var(--app-text-muted);
        font-size: $font-size-sm;
        overflow-wrap: anywhere;
    }

    &__hint {
        margin: 0;
        padding: $space-2 $space-3;
        border: 1px solid var(--app-border);
        border-radius: $radius-md;
    }
}
</style>
