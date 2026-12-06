<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'

/**
 * 宽表横向滚动提示：仅在表格内容溢出（`scrollWidth > clientWidth`）时显示左右边缘渐变，
 * 滚到对应端点后该侧提示消失。观测对象是内部 `.caomei-data-table`（库的横向滚动容器），
 * 渐变层绝对定位在包裹层内，不拦截交互（`pointer-events: none`）。
 *
 * 不引入新依赖：`ResizeObserver` + `scroll` 事件；卸载时断开观察与监听，避免泄漏。
 */

const root = ref<HTMLElement | null>(null)
const canScrollStart = ref(false)
const canScrollEnd = ref(false)
let scrollEl: HTMLElement | null = null
let paginatorEl: HTMLElement | null = null
let observer: ResizeObserver | null = null

const update = (): void => {
    const el = scrollEl
    if (!el) {
        return
    }
    const max = el.scrollWidth - el.clientWidth
    const overflow = max > 1
    canScrollStart.value = overflow && el.scrollLeft > 1
    canScrollEnd.value = overflow && el.scrollLeft < max - 1
    // 渐变只覆盖表格主体：分页器在滚动容器内且右对齐，需要把它从渐变高度中排除。
    // 每次实时查询（0 行 → 有数据时分页器是新建节点，不能用挂载期缓存）。
    const paginator = root.value?.querySelector<HTMLElement>('.caomei-paginator') ?? null
    if (paginator !== paginatorEl) {
        if (paginatorEl) {
            observer?.unobserve(paginatorEl)
        }
        paginatorEl = paginator
        if (paginator) {
            observer?.observe(paginator)
        }
    }
    root.value?.style.setProperty('--table-scroll-hint-bottom', `${paginator?.getBoundingClientRect().height ?? 0}px`)
}

onMounted(() => {
    scrollEl = root.value?.querySelector<HTMLElement>('.caomei-data-table') ?? null
    if (!scrollEl) {
        return
    }
    paginatorEl = root.value?.querySelector<HTMLElement>('.caomei-paginator') ?? null
    scrollEl.addEventListener('scroll', update, { passive: true })
    observer = new ResizeObserver(update)
    observer.observe(scrollEl)
    if (paginatorEl) {
        observer.observe(paginatorEl)
    }
    update()
})

onBeforeUnmount(() => {
    scrollEl?.removeEventListener('scroll', update)
    observer?.disconnect()
})
</script>

<template>
    <div ref="root" class="table-scroll-hint">
        <slot />
        <span
            v-show="canScrollStart"
            class="table-scroll-hint__edge table-scroll-hint__edge--start"
            aria-hidden="true"
        />
        <span
            v-show="canScrollEnd"
            class="table-scroll-hint__edge table-scroll-hint__edge--end"
            aria-hidden="true"
        />
    </div>
</template>

<style lang="scss" scoped>
.table-scroll-hint {
    position: relative;

    &__edge {
        position: absolute;
        top: 0;
        bottom: var(--table-scroll-hint-bottom, 0);
        z-index: 1;
        width: 1.5rem;
        pointer-events: none;
    }

    &__edge--start {
        left: 0;
        background: linear-gradient(to right, var(--caomei-color-bg), transparent);
    }

    &__edge--end {
        right: 0;
        background: linear-gradient(to left, var(--caomei-color-bg), transparent);
    }
}
</style>
