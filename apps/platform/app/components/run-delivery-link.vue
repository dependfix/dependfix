<script setup lang="ts">
import { prNumberFromUrl } from '~/utils/run-view'

/**
 * 运行列表「PR」列：平台交付 PR / fix 模式分支链接。
 *
 * 数据面：`ScanRun.prNumber`（PR 编号）+ `runUrl`（PR 或分支地址，由平台交付回写）。
 * 历史 run 可能只有 PR URL、没有 prNumber → 从 URL 提取编号，不依赖 mode 字符串。
 */
const props = defineProps<{
    runUrl: string | null
    prNumber: number | null
}>()

const { t } = useI18n()
const href = computed(() => safeHref(props.runUrl))
const pr = computed(() => props.prNumber ?? prNumberFromUrl(props.runUrl))
const isBranch = computed(() => !pr.value && Boolean(props.runUrl) && /\/tree\//.test(props.runUrl ?? ''))
</script>

<template>
    <a
        v-if="pr && href"
        :href="href"
        target="_blank"
        rel="noopener noreferrer"
        :title="t('runs.prLinkHint', {number: pr})"
        class="run-delivery-link"
    >
        #{{ pr }}
    </a>
    <a
        v-else-if="isBranch && href"
        :href="href"
        target="_blank"
        rel="noopener noreferrer"
        :title="t('runs.branchLinkHint')"
        class="run-delivery-link"
    >
        {{ t('runs.branchShort') }}
    </a>
    <span v-else class="text-muted">—</span>
</template>

<style lang="scss" scoped>
.run-delivery-link {
    white-space: nowrap;
}
</style>
