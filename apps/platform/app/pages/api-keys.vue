<script setup lang="ts">
// API 密钥管理：列表 / 创建（一次性明文）/ 吊销；仅 admin / org_admin（服务端 403 为准）
import { Copy, Plus, RefreshCw, Trash } from '@lucide/vue'
import type { DataTableColumn } from 'caomei-ui'
import type { ApiKeyView } from '~/types/platform'

// 故意不加 roles meta：viewer 直访时在页内显示 403 提示，而不是被重定向
definePageMeta({
    middleware: 'auth',
})

const { t, d } = useI18n()
const { session } = useSession()

const canManage = computed(() => {
    const role = session.value?.user?.role
    return role === 'admin' || role === 'org_admin'
})

/**
 * 失效态（禁用 / 已过期 / 轮换宽限结束）：与服务端轮换端点的拒绝口径一致。
 * 端点仍是唯一裁决方，这里只决定「行内轮换入口是否可见」与提示文案，避免把失效 key
 * 再轮换成一把来源无法解释的新 key。
 */
const inactiveReason = (key: ApiKeyView): 'disabled' | 'expired' | 'grace' | null => {
    if (key.graceExpired) {
        return 'grace'
    }
    if (!key.enabled) {
        return 'disabled'
    }
    if (key.expiresAt !== null && new Date(key.expiresAt).getTime() <= Date.now()) {
        return 'expired'
    }
    return null
}

const inactiveHint = (key: ApiKeyView): string => {
    switch (inactiveReason(key)) {
        case 'disabled': return t('apiKeys.inactive.disabled')
        case 'expired': return t('apiKeys.inactive.expired')
        case 'grace': return t('apiKeys.inactive.grace')
        default: return ''
    }
}

const loading = ref(true)
const creating = ref(false)
const rotatingId = ref<string | null>(null)
const keys = ref<ApiKeyView[]>([])
const error = ref('')
const success = ref('')
const createError = ref('')
const secretError = ref('')

// 吊销二次确认与提交态（失败保留对话框可重试；成功后关闭并刷新列表）
const {
    target: deleteTarget,
    open: deleteDialogOpen,
    title: deleteTitle,
    description: deleteDescription,
    loading: deleteLoading,
    error: deleteError,
    openWith: openRevoke,
    onOpenChange: onDeleteDialogOpenChange,
    run: runDelete,
} = useDeleteConfirmation<ApiKeyView>({
    getTitle: (key) => t('apiKeys.revokeTitle', { name: key.name || key.start || key.id }),
    getDescription: () => t('apiKeys.revokeDescription'),
})

const createOpen = ref(false)
const rotateOpen = ref(false)
/** 轮换目标 key（弹窗打开期间保留） */
const rotateTarget = ref<ApiKeyView | null>(null)
const rotateExpiry = ref<'30' | '90' | '180' | '365' | 'never'>('90')
/** 旧 key 宽限期（天，字符串以适配输入框；提交前校验 0-30 整数） */
const rotateGrace = ref('7')
const rotateError = ref('')
const name = ref('')
/** 权限范围：read = 全部只读（含日志）；logs = 仅日志 */
const scope = ref<'read' | 'logs'>('read')
/** 有效期（天）；'never' = 永不过期 */
const expiryDays = ref<'30' | '90' | '180' | '365' | 'never'>('90')
const createdKey = ref<string | null>(null)
/** 一次性明文弹窗来源：创建 / 轮换（标题不同） */
const secretMode = ref<'create' | 'rotate'>('create')
const secretTitle = computed(() => (
    secretMode.value === 'rotate' ? t('apiKeys.rotatedTitle') : t('apiKeys.createdTitle')
))
const secretOpen = computed({
    get: () => createdKey.value !== null,
    set: (value: boolean) => {
        if (!value) {
            createdKey.value = null
        }
    },
})
const copied = ref(false)

const fetchData = async () => {
    loading.value = true
    error.value = ''
    try {
        const res = await $fetch<{ items: ApiKeyView[] }>('/api/v1/keys')
        keys.value = res.items
    } catch (e: any) {
        if (e?.statusCode === 403 || e?.response?.status === 403) {
            error.value = t('apiKeys.errors.forbidden')
        } else {
            error.value = t('apiKeys.errors.loadFailed', { message: e?.data?.message ?? e?.message ?? t('common.errors.unknown') })
        }
    } finally {
        loading.value = false
    }
}

onMounted(fetchData)

const columns = computed<DataTableColumn<ApiKeyView>[]>(() => [
    { key: 'name', header: t('apiKeys.colName'), sortable: true },
    { key: 'prefix', header: t('apiKeys.colPrefix') },
    { key: 'scopes', header: t('apiKeys.colScopes') },
    { key: 'createdAt', header: t('apiKeys.colCreatedAt'), sortable: true },
    { key: 'expiresAt', header: t('apiKeys.colExpiresAt') },
    { key: 'lastRequest', header: t('apiKeys.colLastRequest') },
    { key: 'actions', header: t('apiKeys.colActions'), width: '120px' },
])

const onRotateExpiryChange = (value: string | number | null | undefined) => {
    if (value === '30' || value === '90' || value === '180' || value === '365' || value === 'never') {
        rotateExpiry.value = value
    }
}

const onScopeChange = (value: string | number | null | undefined) => {
    if (value === 'read' || value === 'logs') {
        scope.value = value
    }
}
const onExpiryChange = (value: string | number | null | undefined) => {
    if (value === '30' || value === '90' || value === '180' || value === '365' || value === 'never') {
        expiryDays.value = value
    }
}

const openCreate = () => {
    name.value = ''
    scope.value = 'read'
    expiryDays.value = '90'
    createError.value = ''
    error.value = ''
    secretMode.value = 'create'
    createOpen.value = true
}

const submit = async () => {
    if (!name.value.trim() || creating.value) {
        return
    }
    creating.value = true
    createError.value = ''
    error.value = ''
    try {
        const res = await $fetch<{ key: string }>('/api/v1/keys', {
            method: 'POST',
            body: {
                name: name.value.trim(),
                scope: scope.value,
                expiresInDays: expiryDays.value === 'never' ? null : Number(expiryDays.value),
            },
        })
        createdKey.value = res.key
        secretError.value = ''
        createOpen.value = false
        success.value = t('apiKeys.success.created')
        await fetchData()
    } catch (e: any) {
        createError.value = t('apiKeys.errors.createFailed', { message: e?.data?.message ?? e?.message ?? t('common.errors.unknown') })
    } finally {
        creating.value = false
    }
}

const confirmRevoke = () => runDelete(async (key) => {
    await $fetch(`/api/v1/keys/${key.id}`, { method: 'DELETE' })
    success.value = t('apiKeys.success.revoked')
    await fetchData()
}, (failure) => t('apiKeys.errors.revokeFailed', { message: deleteErrorMessage(failure, t('common.errors.unknown')) }))

/** 打开轮换弹窗：显式选择新 key 有效期与旧 key 宽限期（默认 90 天 / 7 天）。 */
const openRotate = (key: ApiKeyView) => {
    if (rotatingId.value) {
        return
    }
    rotateTarget.value = key
    rotateExpiry.value = '90'
    rotateGrace.value = '7'
    rotateError.value = ''
    error.value = ''
    rotateOpen.value = true
}

const submitRotate = async () => {
    const key = rotateTarget.value
    if (!key || rotatingId.value) {
        return
    }
    const rawGrace = rotateGrace.value.trim()
    const graceDays = Number(rawGrace)
    if (rawGrace === '' || !Number.isInteger(graceDays) || graceDays < 0 || graceDays > 30) {
        rotateError.value = t('apiKeys.rotateGraceInvalid')
        return
    }
    rotatingId.value = key.id
    rotateError.value = ''
    error.value = ''
    try {
        const res = await $fetch<{ key: string, graceEndsAt: string }>(`/api/v1/keys/${key.id}/rotate`, {
            method: 'POST',
            body: {
                expiresInDays: rotateExpiry.value === 'never' ? null : Number(rotateExpiry.value),
                gracePeriodDays: graceDays,
            },
        })
        secretMode.value = 'rotate'
        createdKey.value = res.key
        secretError.value = ''
        rotateOpen.value = false
        success.value = graceDays === 0
            ? t('apiKeys.success.rotatedImmediate')
            : t('apiKeys.success.rotated', { date: d(new Date(res.graceEndsAt), 'long') })
        await fetchData()
    } catch (e: any) {
        rotateError.value = t('apiKeys.errors.rotateFailed', { message: e?.data?.message ?? e?.message ?? t('common.errors.unknown') })
    } finally {
        rotatingId.value = null
    }
}

const copyKey = async () => {
    if (!createdKey.value) {
        return
    }
    try {
        await navigator.clipboard.writeText(createdKey.value)
        copied.value = true
        setTimeout(() => {
            copied.value = false
        }, 2000)
    } catch {
        secretError.value = t('apiKeys.errors.copyFailed')
    }
}

/** scope 展示：read 视为全量只读；仅 logs → 仅日志；其余（空 / 未知）如实标注 */
const scopeLabel = (scopes: string[]): string => {
    if (scopes.includes('read')) {
        return t('apiKeys.scopeRead')
    }
    if (scopes.includes('logs')) {
        return t('apiKeys.scopeLogs')
    }
    return t('apiKeys.scopeUnknown')
}

const emptyText = computed(() => (canManage.value ? t('apiKeys.empty') : t('apiKeys.viewerHint')))

const toastMessage = computed(() => success.value)
watch(toastMessage, (value) => {
    if (value) {
        setTimeout(() => {
            success.value = ''
        }, 3000)
    }
})
</script>

<template>
    <div class="api-keys">
        <div class="api-keys__header">
            <div>
                <h1>{{ t('apiKeys.title') }}</h1>
                <p class="text-muted">
                    {{ t('apiKeys.subtitle') }}
                </p>
            </div>
            <CaomeiButton v-if="canManage" @click="openCreate">
                <template #icon>
                    <CaomeiIcon :icon="Plus" />
                </template>
                {{ t('apiKeys.add') }}
            </CaomeiButton>
        </div>

        <CaomeiMessage
            v-if="error"
            tone="danger"
            :closable="false"
        >
            {{ error }}
        </CaomeiMessage>
        <CaomeiMessage
            v-if="success"
            tone="success"
            :closable="false"
        >
            {{ success }}
        </CaomeiMessage>

        <CaomeiCard v-if="!loading">
            <CaomeiDataTable
                :data="keys"
                :columns="columns"
                row-key="id"
                striped
                :empty-text="emptyText"
            >
                <template #cell-name="{row}">
                    {{ row.name || '—' }}
                </template>
                <template #cell-prefix="{row}">
                    <code>{{ row.start || row.prefix }}</code>
                </template>
                <template #cell-scopes="{row}">
                    <CaomeiTag tone="neutral">
                        {{ scopeLabel(row.scopes) }}
                    </CaomeiTag>
                </template>
                <template #cell-createdAt="{row}">
                    {{ d(new Date(row.createdAt), 'long') }}
                </template>
                <template #cell-expiresAt="{row}">
                    <div class="api-keys__expiry">
                        <!-- 「即将到期」样本用相对到期天数（始终落在 7 天内），日期文本属运行时派生值 → 视觉遮蔽，标签保留 -->
                        <span :data-visual-mask="row.expiresSoon || undefined">{{ row.expiresAt ? d(new Date(row.expiresAt), 'long') : t('apiKeys.noExpiry') }}</span>
                        <CaomeiTag v-if="row.expiresSoon" tone="warning">
                            {{ t('apiKeys.expiresSoon') }}
                        </CaomeiTag>
                        <small v-if="row.graceEndsAt" class="text-muted">
                            {{ row.graceExpired ? t('apiKeys.graceExpired') : t('apiKeys.graceUntil', {date: d(new Date(row.graceEndsAt), 'long')}) }}
                        </small>
                    </div>
                </template>
                <template #cell-lastRequest="{row}">
                    {{ row.lastRequest ? d(new Date(row.lastRequest), 'long') : t('apiKeys.neverUsed') }}
                </template>
                <template #cell-actions="{row}">
                    <div v-if="canManage" class="api-keys__row-actions">
                        <CaomeiButton
                            v-if="inactiveReason(row) === null"
                            variant="ghost"
                            rounded
                            size="sm"
                            :label="t('apiKeys.rotate')"
                            :loading="rotatingId === row.id"
                            @click="openRotate(row)"
                        >
                            <template #icon>
                                <CaomeiIcon :icon="RefreshCw" />
                            </template>
                        </CaomeiButton>
                        <CaomeiButton
                            variant="ghost"
                            rounded
                            size="sm"
                            tone="danger"
                            :label="t('apiKeys.revoke')"
                            :loading="deleteLoading && deleteTarget?.id === row.id"
                            :disabled="deleteLoading"
                            @click="openRevoke(row)"
                        >
                            <template #icon>
                                <CaomeiIcon :icon="Trash" />
                            </template>
                        </CaomeiButton>
                        <small v-if="inactiveReason(row) !== null" class="api-keys__inactive text-muted">
                            {{ inactiveHint(row) }}
                        </small>
                    </div>
                </template>
            </CaomeiDataTable>
        </CaomeiCard>
        <loading-skeleton v-else :label="t('common.empty.loading')" />

        <CaomeiDialog
            v-model:open="createOpen"
            :title="t('apiKeys.createTitle')"
            modal
            :style="{'--caomei-dialog-width': '440px'}"
        >
            <CaomeiMessage
                v-if="createError"
                tone="danger"
                :closable="false"
            >
                {{ createError }}
            </CaomeiMessage>
            <form class="api-keys__form" @submit.prevent="submit">
                <div class="api-keys__field">
                    <label for="api-key-name">{{ t('apiKeys.nameLabel') }}</label>
                    <CaomeiInput
                        id="api-key-name"
                        v-model="name"
                        :placeholder="t('apiKeys.namePlaceholder')"
                        maxlength="32"
                        required
                    />
                </div>
                <div class="api-keys__field">
                    <label for="api-key-scope">{{ t('apiKeys.scopeLabel') }}</label>
                    <CaomeiSelect
                        id="api-key-scope"
                        :model-value="scope"
                        :options="[
                            {label: t('apiKeys.scopeRead'), value: 'read'},
                            {label: t('apiKeys.scopeLogs'), value: 'logs'}
                        ]"
                        option-label="label"
                        option-value="value"
                        @update:model-value="onScopeChange"
                    />
                    <small class="text-muted">{{ t('apiKeys.scopeHint') }}</small>
                </div>
                <div class="api-keys__field">
                    <label for="api-key-expiry">{{ t('apiKeys.expiryLabel') }}</label>
                    <CaomeiSelect
                        id="api-key-expiry"
                        :model-value="expiryDays"
                        :options="[
                            {label: t('apiKeys.expiry30'), value: '30'},
                            {label: t('apiKeys.expiry90'), value: '90'},
                            {label: t('apiKeys.expiry180'), value: '180'},
                            {label: t('apiKeys.expiry365'), value: '365'},
                            {label: t('apiKeys.expiryNever'), value: 'never'}
                        ]"
                        option-label="label"
                        option-value="value"
                        aria-describedby="api-key-expiry-hint"
                        @update:model-value="onExpiryChange"
                    />
                    <small id="api-key-expiry-hint" class="text-muted">{{ t('apiKeys.expiryHint') }}</small>
                </div>
                <small class="text-muted">{{ t('apiKeys.createHint') }}</small>
                <div class="api-keys__actions">
                    <CaomeiButton
                        variant="ghost"
                        type="button"
                        @click="createOpen = false"
                    >
                        {{ t('common.actions.cancel') }}
                    </CaomeiButton>
                    <CaomeiButton type="submit" :loading="creating">
                        {{ t('common.actions.create') }}
                    </CaomeiButton>
                </div>
            </form>
        </CaomeiDialog>

        <CaomeiDialog
            v-model:open="rotateOpen"
            :title="t('apiKeys.rotateTitle')"
            modal
            :style="{'--caomei-dialog-width': '440px'}"
        >
            <CaomeiMessage
                v-if="rotateError"
                tone="danger"
                :closable="false"
            >
                {{ rotateError }}
            </CaomeiMessage>
            <form class="api-keys__form" @submit.prevent="submitRotate">
                <p class="text-muted">
                    {{ t('apiKeys.rotateConfirm', {name: rotateTarget?.name || rotateTarget?.start || rotateTarget?.id || ''}) }}
                </p>
                <div class="api-keys__field">
                    <label for="api-key-rotate-expiry">{{ t('apiKeys.rotateExpiryLabel') }}</label>
                    <CaomeiSelect
                        id="api-key-rotate-expiry"
                        :model-value="rotateExpiry"
                        :options="[
                            {label: t('apiKeys.expiry30'), value: '30'},
                            {label: t('apiKeys.expiry90'), value: '90'},
                            {label: t('apiKeys.expiry180'), value: '180'},
                            {label: t('apiKeys.expiry365'), value: '365'},
                            {label: t('apiKeys.expiryNever'), value: 'never'}
                        ]"
                        option-label="label"
                        option-value="value"
                        aria-describedby="api-key-rotate-expiry-hint"
                        @update:model-value="onRotateExpiryChange"
                    />
                    <small id="api-key-rotate-expiry-hint" class="text-muted">{{ t('apiKeys.rotateExpiryHint') }}</small>
                </div>
                <div class="api-keys__field">
                    <label for="api-key-rotate-grace">{{ t('apiKeys.rotateGraceLabel') }}</label>
                    <CaomeiInput
                        id="api-key-rotate-grace"
                        v-model="rotateGrace"
                        inputmode="numeric"
                        maxlength="2"
                        required
                        aria-describedby="api-key-rotate-grace-hint"
                    />
                    <small id="api-key-rotate-grace-hint" class="text-muted">{{ t('apiKeys.rotateGraceHint') }}</small>
                </div>
                <div class="api-keys__actions">
                    <CaomeiButton
                        variant="ghost"
                        type="button"
                        @click="rotateOpen = false"
                    >
                        {{ t('common.actions.cancel') }}
                    </CaomeiButton>
                    <CaomeiButton type="submit" :loading="rotatingId === rotateTarget?.id">
                        {{ t('apiKeys.rotate') }}
                    </CaomeiButton>
                </div>
            </form>
        </CaomeiDialog>

        <CaomeiDialog
            v-model:open="secretOpen"
            :title="secretTitle"
            modal
            :style="{'--caomei-dialog-width': '520px'}"
        >
            <p>{{ t('apiKeys.createdHint') }}</p>
            <CaomeiMessage
                v-if="secretError"
                tone="danger"
                :closable="false"
            >
                {{ secretError }}
            </CaomeiMessage>
            <div class="api-keys__secret">
                <code class="api-keys__secret-value">{{ createdKey }}</code>
                <CaomeiButton
                    variant="secondary"
                    size="sm"
                    @click="copyKey"
                >
                    <template #icon>
                        <CaomeiIcon :icon="Copy" />
                    </template>
                    {{ copied ? t('apiKeys.copied') : t('apiKeys.copy') }}
                </CaomeiButton>
            </div>
        </CaomeiDialog>

        <confirm-delete-dialog
            :open="deleteDialogOpen"
            :title="deleteTitle"
            :description="deleteDescription"
            :confirm-label="t('apiKeys.revoke')"
            :loading="deleteLoading"
            :error="deleteError"
            @update:open="onDeleteDialogOpenChange"
            @confirm="confirmRevoke"
        />
    </div>
</template>

<style scoped lang="scss">
.api-keys__header {
    h1 {
        margin: 0 0 $space-1;
    }

    p {
        margin: 0;
        font-size: $font-size-sm;
    }

    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: $space-4;
    margin-bottom: $space-4;
}

.api-keys__form,
.api-keys__field {
    display: flex;
    flex-direction: column;
    gap: $space-2;
}

.api-keys__form {
    gap: $space-4;
}

.api-keys__actions {
    display: flex;
    justify-content: flex-end;
    gap: $space-2;
}

.api-keys__expiry {
    display: flex;
    flex-direction: column;
    gap: $space-1;
}

.api-keys__row-actions {
    display: flex;
    gap: $space-1;
    align-items: center;
}

/* 失效行的原因说明（与服务端拒绝口径同源）；只对失效行渲染，不影响正常行布局。 */
.api-keys__inactive {
    font-size: $font-size-sm;
    line-height: 1.4;
}

.api-keys__secret {
    display: flex;
    align-items: center;
    gap: $space-2;
    margin-top: $space-3;
}

.api-keys__secret-value {
    flex: 1;
    overflow-x: auto;
    padding: $space-2;
    border: 1px solid var(--caomei-color-border);
    border-radius: $radius-sm;
    white-space: nowrap;
    user-select: all;
}
</style>
