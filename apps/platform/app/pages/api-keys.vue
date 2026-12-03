<script setup lang="ts">
// API 密钥管理：列表 / 创建（一次性明文）/ 吊销；仅 admin / org_admin（服务端 403 为准）
import { Copy, Plus, RefreshCw, Trash } from '@lucide/vue'
import type { DataTableColumn } from 'caomei-ui'
import type { ApiKeyView } from '~/types/platform'

// 故意不加 roles meta：viewer 直访时在页内显示 403 提示，而不是被重定向（AC3）
definePageMeta({
    middleware: 'auth',
})

const { t, d } = useI18n()
const { session } = useSession()
const confirm = useConfirm()

const canManage = computed(() => {
    const role = session.value?.user?.role
    return role === 'admin' || role === 'org_admin'
})

const loading = ref(true)
const creating = ref(false)
const revokingId = ref<string | null>(null)
const rotatingId = ref<string | null>(null)
const keys = ref<ApiKeyView[]>([])
const error = ref('')
const success = ref('')
const createError = ref('')
const secretError = ref('')

const createOpen = ref(false)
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

const revoke = async (key: ApiKeyView) => {
    if (revokingId.value) {
        return
    }
    if (!await confirm.open({
        title: t('apiKeys.revokeConfirm', { name: key.name || key.start || key.id }),
        tone: 'danger',
    })) {
        return
    }
    revokingId.value = key.id
    error.value = ''
    try {
        await $fetch(`/api/v1/keys/${key.id}`, { method: 'DELETE' })
        success.value = t('apiKeys.success.revoked')
        await fetchData()
    } catch (e: any) {
        error.value = t('apiKeys.errors.revokeFailed', { message: e?.data?.message ?? e?.message ?? t('common.errors.unknown') })
    } finally {
        revokingId.value = null
    }
}

const rotate = async (key: ApiKeyView) => {
    if (rotatingId.value) {
        return
    }
    if (!await confirm.open({
        title: t('apiKeys.rotateConfirm', { name: key.name || key.start || key.id }),
        tone: 'danger',
    })) {
        return
    }
    rotatingId.value = key.id
    error.value = ''
    try {
        const res = await $fetch<{ key: string, graceEndsAt: string }>(`/api/v1/keys/${key.id}/rotate`, {
            method: 'POST',
            body: {},
        })
        secretMode.value = 'rotate'
        createdKey.value = res.key
        secretError.value = ''
        success.value = t('apiKeys.success.rotated', { date: d(new Date(res.graceEndsAt), 'long') })
        await fetchData()
    } catch (e: any) {
        error.value = t('apiKeys.errors.rotateFailed', { message: e?.data?.message ?? e?.message ?? t('common.errors.unknown') })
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
                <h2>{{ t('apiKeys.title') }}</h2>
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
                        <span>{{ row.expiresAt ? d(new Date(row.expiresAt), 'long') : t('apiKeys.noExpiry') }}</span>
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
                            variant="ghost"
                            rounded
                            size="sm"
                            :label="t('apiKeys.rotate')"
                            :loading="rotatingId === row.id"
                            @click="rotate(row)"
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
                            :loading="revokingId === row.id"
                            @click="revoke(row)"
                        >
                            <template #icon>
                                <CaomeiIcon :icon="Trash" />
                            </template>
                        </CaomeiButton>
                    </div>
                </template>
            </CaomeiDataTable>
        </CaomeiCard>
        <p v-else class="text-muted">
            {{ t('common.empty.loading') }}
        </p>

        <CaomeiDialog
            v-model:open="createOpen"
            :title="t('apiKeys.createTitle')"
            modal
            :style="{width: '440px'}"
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
                        @update:model-value="onExpiryChange"
                    />
                    <small class="text-muted">{{ t('apiKeys.expiryHint') }}</small>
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
            v-model:open="secretOpen"
            :title="secretTitle"
            modal
            :style="{width: '520px'}"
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
    </div>
</template>

<style scoped lang="scss">
.api-keys__header {
    h2 {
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
