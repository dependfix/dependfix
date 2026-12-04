<script setup lang="ts">
// 根组件：caomei-ui 全局 provider 接线（内建文案 / 轻提示 / 二次确认）。
const { locale, t, locales } = useI18n()
const route = useRoute()

// caomei-ui 内建文案语言标识为 `zh-CN` / `en-US`，平台 i18n 用 `zh-CN` / `en`，此处做单点映射
const caomeiLocale = computed<'zh-CN' | 'en-US'>(() => (locale.value === 'en' ? 'en-US' : 'zh-CN'))

const pageTitleKey = computed(() => resolvePageTitleKey(route.path, locales.value.map((item) => item.code)))

useHead({
    // 文档语言必须随 locale 更新（屏幕阅读器 / 翻译 / 连字规则）
    htmlAttrs: { lang: computed(() => (locale.value === 'en' ? 'en' : 'zh-CN')) },
    title: computed(() => (pageTitleKey.value ? t(pageTitleKey.value) : 'dependfix')),
    titleTemplate: (title) => (title && title !== 'dependfix' ? `${title} · dependfix` : 'dependfix'),
})
</script>

<template>
    <CaomeiConfigProvider :locale="caomeiLocale">
        <CaomeiToastProvider>
            <CaomeiConfirmDialog>
                <div>
                    <NuxtRouteAnnouncer />
                    <NuxtLayout>
                        <NuxtPage />
                    </NuxtLayout>
                </div>
            </CaomeiConfirmDialog>
        </CaomeiToastProvider>
    </CaomeiConfigProvider>
</template>
