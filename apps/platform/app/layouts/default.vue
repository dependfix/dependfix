<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Menu, Moon, Sun } from '@lucide/vue'
import { useColorMode } from '~/composables/use-color-mode'
import { authClient } from '~/utils/auth-client'

const { session } = useSession()
const { dark, toggle, initColorMode } = useColorMode()

const { locale, setLocale, locales, t } = useI18n()
// 切换语言：setLocale 自动写 i18n_locale cookie，登录/未登录一致（偏好持久化）。
// caomei Select 的 `update:modelValue` 载荷为 OptionValue | null | undefined，非字符串载荷直接忽略。
const switchLocale = async (code: string | number | null | undefined) => {
    if (typeof code !== 'string') return
    await setLocale(code as typeof locale.value)
}

onMounted(() => {
    initColorMode()
})

const logout = async () => {
    await authClient.signOut()
    await refreshNuxtData()
    await navigateTo('/login')
}

// nav 守卫：canAccessAdmin 表达「可访问管理面板」（admin / org_admin / repo_admin，pr-checks 读面）；
// canManageAdminSettings 仅 admin / org_admin（schedules / notifications / env-events / audit-events 等敏感读端点门槛）；
// 与 admin-only 守卫（仅 L100 单处使用）区分。
const canAccessAdmin = computed(() => ['admin', 'org_admin', 'repo_admin'].includes(session.value?.user?.role ?? ''))
const canManageAdminSettings = computed(() => ['admin', 'org_admin'].includes(session.value?.user?.role ?? ''))
// API 密钥管理仅 admin / org_admin（服务端 requireRole 为准）
const canManageApiKeys = computed(() => ['admin', 'org_admin'].includes(session.value?.user?.role ?? ''))

interface NavItem {
    to: string
    label: string
}

/**
 * 导航链接单点：桌面 nav 与移动 Drawer 共用同一份配置，避免两处增删漂移。
 * 可见性仍按原规则（canAccessAdmin / canManageApiKeys / admin）。
 */
const navItems = computed<NavItem[]>(() => {
    if (!session.value?.user) return []
    const items: NavItem[] = [
        { to: '/dashboard', label: t('common.nav.dashboard') },
        { to: '/repos', label: t('common.nav.repos') },
        { to: '/scans', label: t('common.nav.scans') },
        { to: '/alerts', label: t('common.nav.alerts') },
    ]
    if (canAccessAdmin.value) {
        items.push({ to: '/pr-checks', label: t('common.nav.prChecks') })
    }
    if (canManageAdminSettings.value) {
        items.push(
            { to: '/env-events', label: t('common.nav.envEvents') },
            { to: '/schedules', label: t('common.nav.schedules') },
            { to: '/notifications', label: t('common.nav.notifications') },
        )
    }
    items.push(
        { to: '/batch-runs', label: t('common.nav.batchRuns') },
        { to: '/credentials', label: t('common.nav.credentials') },
    )
    if (canManageApiKeys.value) {
        items.push({ to: '/api-keys', label: t('common.nav.apiKeys') })
    }
    if (session.value?.user?.role === 'admin') {
        items.push({ to: '/users', label: t('common.nav.users') })
    }
    return items
})

const docsUrl = computed(() => (
    locale.value === 'en'
        ? 'https://dependfix.cmyr.dev/en-US/'
        : 'https://dependfix.cmyr.dev/'
))

/**
 * 移动导航 Drawer 状态：路由变化后自动关闭（点击链接后即使浏览器退格也不会残留浮层）。
 */
const menuOpen = ref(false)
const route = useRoute()
watch(() => route.fullPath, () => {
    menuOpen.value = false
})
</script>

<template>
    <div class="platform">
        <!-- 键盘 / 屏幕阅读器首焦点：跳过导航直达主内容；默认视觉隐藏，聚焦可见 -->
        <a class="platform__skip-link" href="#main-content">
            {{ t('common.nav.skipToContent') }}
        </a>
        <header class="platform__header">
            <div class="platform__brand">
                <img
                    src="/brand/logo-mark.svg"
                    alt=""
                    class="platform__brand-logo"
                    aria-hidden="true"
                >
                <span>dependfix</span>
            </div>
            <nav
                v-if="session?.user"
                class="platform__nav"
                :aria-label="t('common.nav.menu')"
            >
                <NuxtLink
                    v-for="item in navItems"
                    :key="item.to"
                    :to="item.to"
                    class="platform__nav-link"
                    active-class="platform__nav-link--active"
                >
                    {{ item.label }}
                </NuxtLink>
            </nav>
            <div class="platform__actions">
                <div class="platform__lang">
                    <CaomeiSelect
                        :model-value="locale"
                        :options="locales"
                        option-label="name"
                        option-value="code"
                        size="sm"
                        :label="t('common.nav.language')"
                        @update:model-value="switchLocale"
                    />
                </div>
                <CaomeiButton
                    variant="ghost"
                    rounded
                    :label="t('common.nav.toggleDarkMode')"
                    @click="toggle"
                >
                    <template #icon>
                        <CaomeiIcon :icon="dark ? Sun : Moon" />
                    </template>
                </CaomeiButton>
                <template v-if="session?.user">
                    <NuxtLink
                        to="/settings"
                        class="platform__user"
                        :title="t('common.nav.userSettings')"
                    >
                        <img
                            v-if="session.user.image"
                            :src="session.user.image"
                            :alt="t('common.nav.userAvatar')"
                            class="platform__avatar"
                        >
                        <CaomeiAvatar
                            v-else
                            :fallback="(session.user.name || session.user.email || '?').slice(0, 1).toUpperCase()"
                            shape="circle"
                        />
                        <span class="platform__user-name">{{ session.user.name || session.user.email }}</span>
                    </NuxtLink>
                    <CaomeiButton
                        class="platform__logout"
                        tone="neutral"
                        variant="ghost"
                        size="sm"
                        @click="logout"
                    >
                        {{ t('common.nav.logout') }}
                    </CaomeiButton>

                    <CaomeiDrawer
                        v-model:open="menuOpen"
                        position="left"
                        :title="t('common.nav.menu')"
                        :close-label="t('common.nav.closeMenu')"
                    >
                        <template #trigger>
                            <CaomeiButton
                                class="platform__menu-button"
                                variant="ghost"
                                rounded
                                icon-only
                                :label="t('common.nav.openMenu')"
                            >
                                <template #icon>
                                    <CaomeiIcon :icon="Menu" />
                                </template>
                            </CaomeiButton>
                        </template>
                        <div class="platform-menu">
                            <nav
                                class="platform-menu__nav"
                                :aria-label="t('common.nav.menu')"
                            >
                                <NuxtLink
                                    v-for="item in navItems"
                                    :key="item.to"
                                    :to="item.to"
                                    class="platform-menu__link"
                                    active-class="platform-menu__link--active"
                                    @click="menuOpen = false"
                                >
                                    {{ item.label }}
                                </NuxtLink>
                            </nav>
                            <div class="platform-menu__section">
                                <span class="platform-menu__label">{{ t('common.nav.language') }}</span>
                                <CaomeiSelect
                                    :model-value="locale"
                                    :options="locales"
                                    option-label="name"
                                    option-value="code"
                                    size="sm"
                                    :label="t('common.nav.language')"
                                    @update:model-value="switchLocale"
                                />
                            </div>
                            <div class="platform-menu__section">
                                <CaomeiButton
                                    variant="ghost"
                                    rounded
                                    :label="t('common.nav.toggleDarkMode')"
                                    @click="toggle"
                                >
                                    <template #icon>
                                        <CaomeiIcon :icon="dark ? Sun : Moon" />
                                    </template>
                                </CaomeiButton>
                            </div>
                            <div class="platform-menu__user">
                                <NuxtLink
                                    to="/settings"
                                    class="platform-menu__user-link"
                                    @click="menuOpen = false"
                                >
                                    <img
                                        v-if="session.user.image"
                                        :src="session.user.image"
                                        :alt="t('common.nav.userAvatar')"
                                        class="platform__avatar"
                                    >
                                    <CaomeiAvatar
                                        v-else
                                        :fallback="(session.user.name || session.user.email || '?').slice(0, 1).toUpperCase()"
                                        shape="circle"
                                    />
                                    <span class="platform-menu__user-name">{{ session.user.name || session.user.email }}</span>
                                </NuxtLink>
                                <CaomeiButton
                                    tone="neutral"
                                    variant="ghost"
                                    size="sm"
                                    @click="logout"
                                >
                                    {{ t('common.nav.logout') }}
                                </CaomeiButton>
                            </div>
                        </div>
                    </CaomeiDrawer>
                </template>
            </div>
        </header>
        <main
            id="main-content"
            tabindex="-1"
            class="platform__body"
        >
            <div class="platform__content">
                <slot />
            </div>
        </main>
        <footer class="platform__footer">
            <nav
                class="platform__footer-links"
                :aria-label="t('common.footer.navLabel')"
            >
                <a
                    href="https://github.com/dependfix/dependfix"
                    target="_blank"
                    rel="noopener noreferrer"
                >
                    {{ t('common.footer.github') }}
                </a>
                <a
                    :href="docsUrl"
                    target="_blank"
                    rel="noopener noreferrer"
                >
                    {{ t('common.footer.docs') }}
                </a>
            </nav>
            <span class="platform__footer-copy">{{ t('common.footer.copyright') }}</span>
        </footer>
    </div>
</template>
