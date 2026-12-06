<script setup lang="ts">
import { Moon, Sun } from '@lucide/vue'
import { useColorMode } from '~/composables/use-color-mode'
import { authClient } from '~/utils/auth-client'

definePageMeta({
    layout: false,
})

const { dark, toggle, initColorMode } = useColorMode()
const { locale, locales, setLocale, t } = useI18n()

/** 语言切换：复用 setLocale（写 i18n_locale cookie 并保留当前认证页）。 */
const switchLocale = async (code: string | number | null | undefined) => {
    if (typeof code !== 'string') {
        return
    }
    await setLocale(code as typeof locale.value)
}

onMounted(() => {
    initColorMode()
})

/**
 * 表单草稿放 Nuxt state：语言切换会走 locale 路由（`/en/register`）并重挂载页面，
 * 普通 `ref` 会丢失输入；仅客户端存在，成功注册后清空，不做持久化。
 */
const email = useState('auth-register-email', () => '')
const name = useState('auth-register-name', () => '')
const password = useState('auth-register-password', () => '')
const confirmPassword = useState('auth-register-confirm-password', () => '')
const loading = ref(false)
const error = ref('')

// 注册策略感知：enterprise 展示白名单域提示；REGISTRATION_DISABLED 隐藏注册入口
const publicConfig = useRuntimeConfig().public
const isEnterprise = publicConfig.authMode === 'enterprise'
// 防御运行时 NUXT_PUBLIC_ALLOWED_EMAIL_DOMAINS 覆盖：Nuxt 运行时 env 覆盖后该值可能为
// 逗号分隔字符串（destr 解析，非 build 期数组）——统一归一为数组
const rawAllowedDomains: string[] | string = publicConfig.allowedEmailDomains as string[] | string
const allowedDomains: string[] = typeof rawAllowedDomains === 'string'
    ? rawAllowedDomains.split(',').map((d: string) => d.trim().toLowerCase()).filter((d: string) => d.length > 0)
    : rawAllowedDomains
const showDomainHint = isEnterprise && allowedDomains.length > 0
const registrationClosed = publicConfig.registrationDisabled === true

// auth 页品牌 mark：跟随 .dark class 动态切换（与主题切换逻辑一致）
// 之前用 <picture media="(prefers-color-scheme: dark)"> 只跟随系统偏好，
// 与用户在站内手动 toggle 暗色模式的 .dark class 冲突，导致深色背景下显示浅色 mark
const authLogoSrc = computed(() => dark.value ? '/brand/logo-navy.svg' : '/brand/logo-light.svg')

const onSubmit = async () => {
    error.value = ''
    if (password.value !== confirmPassword.value) {
        error.value = t('auth.register.errors.passwordMismatch')
        return
    }
    if (password.value.length < 8) {
        error.value = t('auth.register.errors.passwordTooShort')
        return
    }
    loading.value = true
    try {
        const { error: signUpError } = await authClient.signUp.email({
            email: email.value,
            password: password.value,
            name: name.value.trim() || (email.value.split('@')[0] ?? ''),
        })
        if (signUpError) {
            // 准入拒绝映射：域名不在允许列表（enterprise 白名单 / public 黑名单）与注册关闭分别提示
            if (signUpError.code === 'EMAIL_DOMAIN_NOT_ALLOWED') {
                error.value = t('auth.register.errors.domainNotAllowed')
            } else if (signUpError.message?.includes('sign up is not enabled') || signUpError.code === 'EMAIL_PASSWORD_SIGN_UP_DISABLED') {
                error.value = t('auth.register.errors.signUpDisabled')
            } else {
                error.value = t('auth.register.errors.registerFailed', { message: signUpError.message ?? t('common.errors.unknown') })
            }
            return
        }
        // 刷新会话缓存后再导航：signUp 后 session atom 可能尚未就绪，
        // 立即导航会触发 auth middleware 误判未登录（与 middleware 异步等待配套）
        await refreshNuxtData('session')
        // 成功注册后清空草稿，避免下次进入注册页回显密码
        email.value = ''
        name.value = ''
        password.value = ''
        confirmPassword.value = ''
        await navigateTo('/dashboard')
    } finally {
        loading.value = false
    }
}
</script>

<template>
    <div class="auth">
        <div class="auth__lang">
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
        <div class="auth__card">
            <img
                class="auth__logo"
                :src="authLogoSrc"
                alt="dependfix"
            >
            <h1 class="auth__title">
                dependfix
            </h1>
            <p class="auth__subtitle">
                {{ t('auth.register.subtitle') }}
            </p>
            <CaomeiCard>
                <CaomeiMessage
                    v-if="registrationClosed"
                    tone="warning"
                    :closable="false"
                >
                    {{ t('auth.register.registrationClosed') }}
                </CaomeiMessage>
                <CaomeiMessage
                    v-else-if="showDomainHint"
                    tone="primary"
                    :closable="false"
                >
                    {{ t('auth.register.onlyDomains', {domains: allowedDomains.map((d) => `@${d}`).join(t('auth.register.domainSeparator'))}) }}
                </CaomeiMessage>
                <form
                    v-if="!registrationClosed"
                    class="auth-form"
                    @submit.prevent="onSubmit"
                >
                    <div class="auth-form__field">
                        <label for="name">{{ t('auth.register.name') }}</label>
                        <CaomeiInput
                            id="name"
                            v-model="name"
                            :placeholder="t('auth.register.namePlaceholder')"
                        />
                    </div>
                    <div class="auth-form__field">
                        <label for="email">{{ t('auth.register.email') }}</label>
                        <CaomeiInput
                            id="email"
                            v-model="email"
                            type="email"
                            placeholder="you@example.com"
                            required
                        />
                    </div>
                    <div class="auth-form__field">
                        <label for="password">{{ t('auth.register.password') }}</label>
                        <!-- caomei `feedback` 默认关闭，与迁移前组件库显式 `:feedback="false"` 的行为一致，
                             故不传该 prop（不新增强度条这一可见 UI） -->
                        <CaomeiPassword
                            id="password"
                            v-model="password"
                            :placeholder="t('auth.register.passwordPlaceholder')"
                            required
                        />
                    </div>
                    <div class="auth-form__field">
                        <label for="confirm-password">{{ t('auth.register.confirmPassword') }}</label>
                        <CaomeiPassword
                            id="confirm-password"
                            v-model="confirmPassword"
                            :placeholder="t('auth.register.confirmPasswordPlaceholder')"
                            required
                        />
                    </div>
                    <CaomeiMessage
                        v-if="error"
                        tone="danger"
                        :closable="false"
                    >
                        {{ error }}
                    </CaomeiMessage>
                    <CaomeiButton
                        type="submit"
                        :loading="loading"
                        block
                    >
                        {{ t('auth.register.submit') }}
                    </CaomeiButton>
                </form>
                <div class="auth__switch">
                    {{ t('auth.register.hasAccount') }}
                    <NuxtLink to="/login">
                        {{ t('auth.register.backToLogin') }}
                    </NuxtLink>
                </div>
            </CaomeiCard>
            <div style="display: flex; justify-content: center; margin-top: 1rem">
                <CaomeiButton
                    variant="ghost"
                    rounded
                    :label="t('auth.register.toggleDarkMode')"
                    @click="toggle"
                >
                    <template #icon>
                        <CaomeiIcon :icon="dark ? Sun : Moon" />
                    </template>
                </CaomeiButton>
            </div>
        </div>
    </div>
</template>

<style lang="scss" scoped>
.auth-form {
    display: flex;
    flex-direction: column;
    gap: $space-4;

    &__field {
        @include field-stack;

        label {
            font-size: $font-size-sm;
            font-weight: 500;
        }
    }
}
</style>
