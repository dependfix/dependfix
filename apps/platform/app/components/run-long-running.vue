<script setup lang="ts">
/**
 * 运行详情「长耗时 / 超时披露」区块：
 * - 已完成 run：展示 `summary.verificationTimeoutRecords`（命令 / 耗时 / 上限 / 预算缺口）
 * - 运行级 `execution_timeout`：展示 `summary.executionTimeout`（超时命令 / 耗时 / 执行上限 / 缺口）
 * - 历史 run：仅提示未记录明细，不编造数值
 */
import {
    executionTimeoutDisclosure,
    verificationTimeoutRecords,
    verificationTimeouts,
} from '~/utils/run-view'

const props = defineProps<{
    summary?: Record<string, unknown> | null
    errorCode?: string | null
}>()

const { t } = useI18n()

const records = computed(() => verificationTimeoutRecords(props.summary ?? null))
const timeoutCount = computed(() => Math.max(verificationTimeouts(props.summary ?? null), records.value.length))
const executionTimeout = computed(() => executionTimeoutDisclosure(props.summary ?? null))
const isTimeoutError = computed(() => props.errorCode === 'execution_timeout')
const show = computed(() => (
    timeoutCount.value > 0 || executionTimeout.value !== null || isTimeoutError.value
))
const showLegacyHint = computed(() => (
    isTimeoutError.value && executionTimeout.value === null
    && timeoutCount.value === 0 && records.value.length === 0
))
const hasCommandGroup = computed(() => timeoutCount.value > 0 || records.value.length > 0)

const phaseLabel = (phase: string): string => {
    const keys: Record<string, string> = {
        baseline: t('runs.verificationPhase.baseline'),
        verify: t('runs.verificationPhase.verify'),
        'quick-verify': t('runs.verificationPhase.quickVerify'),
        'install-probe': t('runs.verificationPhase.installProbe'),
    }
    return keys[phase] ?? phase
}
</script>

<template>
    <div v-if="show" class="run-long-running">
        <h4 class="run-long-running__title">
            {{ t('runs.longRunningTitle') }}
        </h4>
        <div
            v-if="hasCommandGroup"
            class="run-long-running__group"
            data-timeout-kind="verification"
        >
            <h5 class="run-long-running__heading">
                {{ t('runs.verificationTimeoutsHeading', {count: timeoutCount}) }}
            </h5>
            <ul v-if="records.length > 0" class="run-long-running__list">
                <li
                    v-for="(item, index) in records"
                    :key="`${item.repository}-${item.command}-${index}`"
                    class="run-long-running__item"
                >
                    <strong>{{ item.repository }}</strong>
                    <code class="run-long-running__command">{{ item.command }}</code>
                    <span>{{ t('runs.verificationTimeoutDuration', {duration: `${item.durationMs}ms`}) }}</span>
                    <span v-if="item.timeoutMs !== null">
                        {{ t('runs.verificationTimeoutLimit', {limit: `${item.timeoutMs}ms`}) }}
                    </span>
                    <span v-else class="text-muted">{{ t('runs.verificationTimeoutLimitUnknown') }}</span>
                    <span v-if="item.gapMs !== null">
                        {{ t('runs.verificationTimeoutGap', {gap: `${item.gapMs}ms`}) }}
                    </span>
                    <span v-else class="text-muted">{{ t('runs.verificationTimeoutGapUnknown') }}</span>
                </li>
            </ul>
            <p v-if="timeoutCount > records.length" class="run-long-running__hint">
                {{ t('runs.verificationTimeoutsMore', {count: timeoutCount - records.length}) }}
            </p>
        </div>
        <div
            v-if="executionTimeout"
            class="run-long-running__group"
            data-timeout-kind="execution"
        >
            <h5 class="run-long-running__heading">
                {{ t('runs.executionTimeoutHeading') }}
            </h5>
            <ul class="run-long-running__list">
                <li class="run-long-running__item">
                    <strong v-if="executionTimeout.command">
                        {{ t('runs.executionTimeoutCommand', {command: executionTimeout.command}) }}
                    </strong>
                    <strong v-else class="text-muted">{{ t('runs.executionTimeoutCommandUnknown') }}</strong>
                    <span v-if="executionTimeout.durationMs !== null">
                        {{ t('runs.executionTimeoutDuration', {duration: `${executionTimeout.durationMs}ms`}) }}
                    </span>
                    <span v-else class="text-muted">{{ t('runs.executionTimeoutDurationUnknown') }}</span>
                    <span v-if="executionTimeout.limitMs !== null">
                        {{ t('runs.executionTimeoutLimit', {limit: `${executionTimeout.limitMs}ms`}) }}
                    </span>
                    <span v-else class="text-muted">{{ t('runs.executionTimeoutLimitUnknown') }}</span>
                    <span v-if="executionTimeout.gapMs !== null">
                        {{ t('runs.executionTimeoutGap', {gap: `${executionTimeout.gapMs}ms`}) }}
                    </span>
                    <span v-else class="text-muted">{{ t('runs.executionTimeoutGapUnknown') }}</span>
                    <span v-if="executionTimeout.commandTimeoutMs !== null">
                        {{ t('runs.executionTimeoutCommandLimit', {limit: `${executionTimeout.commandTimeoutMs}ms`}) }}
                    </span>
                    <span v-if="executionTimeout.phase">
                        {{ t('runs.executionTimeoutPhase', {phase: phaseLabel(executionTimeout.phase)}) }}
                    </span>
                </li>
            </ul>
            <p class="run-long-running__hint">
                {{ t('runs.executionTimeoutHint') }}
            </p>
        </div>
        <p v-if="showLegacyHint" class="run-long-running__hint">
            {{ t('runs.executionTimeoutHistoricalHint') }}
        </p>
    </div>
</template>

<style lang="scss" scoped>
.run-long-running {
    margin-bottom: $space-3;

    &__title {
        margin: 0 0 $space-2;
        font-weight: 600;
        font-size: $font-size-sm;
    }

    &__group {
        margin-bottom: $space-2;
    }

    &__heading {
        margin: 0 0 $space-1;
        font-size: $font-size-sm;
        font-weight: 600;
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

    &__command {
        font-size: $font-size-sm;
        overflow-wrap: anywhere;
    }

    &__hint {
        margin: $space-1 0 0;
        color: var(--app-text-muted);
        font-size: $font-size-sm;
        overflow-wrap: anywhere;
    }
}
</style>
