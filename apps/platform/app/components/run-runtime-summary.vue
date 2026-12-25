<script setup lang="ts">
/**
 * 运行详情「运行时解析」区块（F1）：
 * 展示目标仓声明解析到的 Node / pnpm 版本、来源、回退与平台偏差，以及安装 / 验证类失败归因。
 * 仅渲染服务端采集的 `runtimeJson` 快照（旧数据 / action / sandbox 为 null → 不渲染）。
 * 口径见 [平台运行时声明解析与失败归因](../../../docs/design/governance/2026-12-25-platform-runtime-declaration-f1.md)。
 */
interface RuntimeToolView {
    runtimeVersion: string | null
    declaredVersion: string | null
    declaredRange: string | null
    source: string | null
    declarationKind: string
    fallback: boolean
    fallbackReason: string | null
    deviation: boolean
}

interface RuntimeAttributionView {
    kind: string
    tools: string[]
    reason: string
}

interface RuntimeView {
    declarationStatus: string
    node: RuntimeToolView
    pnpm: RuntimeToolView
    attribution?: RuntimeAttributionView | null
}

const props = defineProps<{
    runtime?: RuntimeView | null
}>()

const { t } = useI18n()

const sourceLabel = (source: string | null): string => {
    if (source === 'nvmrc') {
        return '.nvmrc'
    }
    if (source === 'engines.node') {
        return 'engines.node'
    }
    if (source === 'packageManager') {
        return 'packageManager'
    }
    return '—'
}

const formatTool = (tool: RuntimeToolView): string => {
    const runtime = tool.runtimeVersion ?? t('runs.runtimeVersionUnknown')
    if (tool.declarationKind === 'exact' && tool.declaredVersion) {
        return t('runs.runtimeExactValue', {
            runtime,
            declared: tool.declaredVersion,
            source: sourceLabel(tool.source),
        })
    }
    if (tool.declarationKind === 'range' && tool.declaredRange) {
        return t('runs.runtimeRangeValue', {
            runtime,
            range: tool.declaredRange,
            source: sourceLabel(tool.source),
        })
    }
    if (tool.declarationKind === 'invalid') {
        return t('runs.runtimeInvalidValue', { runtime })
    }
    if (tool.declarationKind === 'unavailable') {
        return t('runs.runtimeUnavailableValue', { runtime })
    }
    return t('runs.runtimeMissingValue', { runtime })
}

const attributionLabel = computed(() => {
    const kind = props.runtime?.attribution?.kind
    if (kind === 'platform-runtime-deviation') {
        return t('runs.runtimeAttributionPlatform')
    }
    if (kind === 'target-repo-failure') {
        return t('runs.runtimeAttributionTarget')
    }
    return t('runs.runtimeAttributionUnknown')
})

const attributionTone = computed(() => {
    const kind = props.runtime?.attribution?.kind
    if (kind === 'platform-runtime-deviation') {
        return 'warning' as const
    }
    if (kind === 'target-repo-failure') {
        return 'danger' as const
    }
    return 'neutral' as const
})
</script>

<template>
    <div v-if="runtime" class="run-runtime">
        <div class="run-runtime__header">
            <h4 class="run-runtime__title">
                {{ t('runs.runtimeTitle') }}
            </h4>
            <span class="run-runtime__hint">{{ t('runs.runtimeHint') }}</span>
        </div>
        <div class="run-runtime__grid">
            <div class="run-runtime__item">
                <span class="run-runtime__label">{{ t('runs.runtimeNode') }}</span>
                <div class="run-runtime__value">
                    <strong>{{ formatTool(runtime.node) }}</strong>
                    <CaomeiTag
                        v-if="runtime.node.deviation"
                        tone="warning"
                    >
                        {{ t('runs.runtimeDeviationTag') }}
                    </CaomeiTag>
                    <CaomeiTag
                        v-else-if="!runtime.node.fallback"
                        tone="success"
                    >
                        {{ t('runs.runtimeMatchedTag') }}
                    </CaomeiTag>
                    <CaomeiTag
                        v-else
                        tone="neutral"
                    >
                        {{ t('runs.runtimeFallbackTag') }}
                    </CaomeiTag>
                </div>
            </div>
            <div class="run-runtime__item">
                <span class="run-runtime__label">{{ t('runs.runtimePnpm') }}</span>
                <div class="run-runtime__value">
                    <strong>{{ formatTool(runtime.pnpm) }}</strong>
                    <CaomeiTag
                        v-if="runtime.pnpm.deviation"
                        tone="warning"
                    >
                        {{ t('runs.runtimeDeviationTag') }}
                    </CaomeiTag>
                    <CaomeiTag
                        v-else-if="!runtime.pnpm.fallback"
                        tone="success"
                    >
                        {{ t('runs.runtimeMatchedTag') }}
                    </CaomeiTag>
                    <CaomeiTag
                        v-else
                        tone="neutral"
                    >
                        {{ t('runs.runtimeFallbackTag') }}
                    </CaomeiTag>
                </div>
            </div>
            <div v-if="runtime.attribution" class="run-runtime__item run-runtime__item--wide">
                <span class="run-runtime__label">{{ t('runs.runtimeAttribution') }}</span>
                <div class="run-runtime__value">
                    <CaomeiTag :tone="attributionTone">
                        {{ attributionLabel }}
                    </CaomeiTag>
                    <span class="run-runtime__hint">{{ t('runs.runtimeAttributionHint') }}</span>
                </div>
            </div>
        </div>
    </div>
</template>

<style lang="scss" scoped>
.run-runtime {
    margin-bottom: $space-3;

    &__header {
        display: flex;
        flex-wrap: wrap;
        align-items: baseline;
        gap: $space-2;
        margin-bottom: $space-2;
    }

    &__title {
        margin: 0;
        font-weight: 600;
        font-size: $font-size-sm;
    }

    &__grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
        gap: $space-2 $space-3;
        padding: $space-2 $space-3;
        border: 1px solid var(--app-border);
        border-radius: $radius-md;
    }

    &__item {
        display: flex;
        flex-direction: column;
        gap: $space-1;
        min-width: 0;

        &--wide {
            grid-column: 1 / -1;
        }
    }

    &__label {
        color: var(--app-text-muted);
        font-size: $font-size-sm;
    }

    &__value {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: $space-2;
        min-width: 0;
        overflow-wrap: anywhere;
        font-size: $font-size-sm;
    }

    &__hint {
        color: var(--app-text-muted);
        font-size: $font-size-sm;
    }
}
</style>
