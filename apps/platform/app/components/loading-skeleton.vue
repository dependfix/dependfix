<script setup lang="ts">
/**
 * 列表 / 卡片加载态骨架：复用 caomei `CaomeiSkeleton`，按行渲染结构化占位。
 * 仅替换页面既有 `common.empty.loading` 纯文本分支，不改变请求与缓存策略；
 * `role="status"` + `aria-label` 让屏幕阅读器仍能感知加载中。
 */
withDefaults(defineProps<{
    rows?: number
    label?: string
}>(), {
    rows: 6,
    label: undefined,
})
</script>

<template>
    <div
        class="loading-skeleton"
        role="status"
        :aria-label="label"
    >
        <CaomeiSkeleton
            v-for="row in rows"
            :key="row"
            variant="rectangular"
            height="2.25rem"
            animation="wave"
        />
    </div>
</template>

<style lang="scss" scoped>
.loading-skeleton {
    display: flex;
    flex-direction: column;
    gap: $space-3;
    padding: $space-4;
}
</style>
