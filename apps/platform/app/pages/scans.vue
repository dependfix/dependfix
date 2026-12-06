<script setup lang="ts">
// /scans 独立页面：
// - 顶部 4 块汇总卡片（totalRuns / totalAlerts / totalFixed / 最近扫描）
// - 按仓库聚合列表（byRepo DataTable，可点击"仅查看此仓库"过滤）
// - 全运行列表（runList DataTable，分页 + 可点击进入详情 dialog）
//
// 三种 query 组合：
// - /scans：全量展示
// - /scans?repository=xxx：按仓库过滤（来自 repos.vue 跳转）
// - /scans?run=xxx：直接打开单 run 详情（`repo-history-dialog` query-key='run'）
//
// 依赖：/api/runs（已闭环分页 + ids 过滤 + organizationId 隔离）
//      /api/scan-history/summary（聚合端点）
//      `repo-history-dialog` 组件（queryKey='run' mode 直接打开 detail）
//
// 非目标：
// - 不引入多组织；不重写后端聚合；不动 dashboard.vue；不动 batch-runs 跨仓库视图
// - 不破坏既有 alerts-rowgroup / history-dialog / 视图切换 / dedupe 行为
import { Eye, Funnel, RefreshCw, X } from '@lucide/vue'
import type { DataTableColumn, DataTablePageEvent, DataTableSortEvent, DataTableSortOrder, SplitButtonMenuItem } from 'caomei-ui'
import {
    alertsFound,
    buildExportScopeItems,
    deliverySkipped,
    environmentalFailureCount,
    isRunResultMissing,
    runExecutorLabel,
    runModeLabel,
    skippedTotal,
    summaryNumber,
    truncatedTotal,
    unfixedAlerts,
} from '~/utils/run-view'
import { scanSeverityLabel } from '~/utils/scan-options'
import { downloadFile } from '~/utils/download'
import { FILTER_ALL, useRunFilters } from '~/composables/use-run-filters'

definePageMeta({
    middleware: 'auth',
})

const { t, d } = useI18n()
const route = useRoute()
const router = useRouter()

// 三态分离（与 alerts.vue / batch-runs.vue 同模式）：
// - firstLoad: 首屏骨架控制
// - loading: 手动刷新按钮 loading 反馈
// - inflight: 实际请求是否 in-flight（并发守卫）
const firstLoad = ref(true)
const loading = ref(false)
/** 批量日志导出进行中（工具栏按钮 loading 反馈） */
const exporting = ref(false)
const inflight = ref(false)
/** 列表紧凑披露：截断 / 跳过总数（明细分组在运行详情）。 */
const breakdownTag = (summary: Record<string, unknown> | null) => {
    const parts: string[] = []
    const truncated = truncatedTotal(summary)
    const skipped = skippedTotal(summary)
    if (truncated > 0) {
        parts.push(t('runs.breakdown.truncatedShort', { count: truncated }))
    }
    if (skipped > 0) {
        parts.push(t('runs.breakdown.skippedShort', { count: skipped }))
    }
    return parts.join(' / ')
}

const summaryLoading = ref(false)
const summaryInflight = ref(false)
const error = ref('')
const summaryError = ref('')

interface SummaryResponse {
    byStatus: Record<string, number>
    byFailureStage: Record<string, number>
    totals: { runs: number, totalAlerts: number, totalFixed: number }
    repositories: Array<{
        repositoryId: string
        owner: string
        name: string
        runCount: number
        alertCount: number
        fixedCount: number
        lastRunAt: string | null
        lastStatus: string | null
        lastFailureStage: string | null
    }>
    window: { start: string | null, end: string | null, included: number, limit: number }
    filtered: { repositoryId: string | null, lastStatus: string | null }
}

interface SummaryView extends SummaryResponse {
    lastRunAt: string | null
}

const summary = ref<SummaryView | null>(null)

interface RunView {
    id: string
    repositoryId: string
    owner: string | null
    name: string | null
    mode: string
    severityThreshold: string
    executorKind: string
    status: string
    startedAt: string | null
    finishedAt: string | null
    runUrl: string | null
    summary: Record<string, unknown> | null
    /** 运行结果可信度：环境性失败计数（旧数据 / B 模式为 null） */
    environmentalFailureCount: number | null
    error: { code: string, message: string } | null
    failureCode: string | null
    failureStage: string | null
    failureKind: string | null
}

/**
 * 页面分区（Tabs）：默认「全部运行」——与既有首屏语义（runs 列表可见）一致；
 * 「按仓库」聚合列表的「最近状态」筛选与分页状态独立于 runs 列表的三维筛选。
 * 类型放宽到 `string | number | undefined` 以匹配 `CaomeiTabs` 的受控 `modelValue`（Tab 值恒为字符串）。
 */
const activeTab = ref<string | number | undefined>('runs')

/** byRepo「最近状态」筛选（哨兵值 = 全部）：命中时仅过滤聚合列表，不改 runs 列表筛选 */
const byRepoStatus = ref(FILTER_ALL)

/** byRepo 客户端分页（受控）：聚合列表窗口有界（≤ SUMMARY_RUN_LIMIT 条 run），客户端分页足够 */
const byRepoPage = ref(1)
const byRepoRows = ref(10)

// 筛选状态 / 选项 / 阶段计数 / 状态文案见 `use-run-filters`（页面行数治理）
const {
    filters,
    fromDate,
    toDate,
    statusFilterOptions,
    failureStageFilterOptions,
    failureKindFilterOptions,
    byRepoStatusOptions,
    failureStageCounts,
    hasActiveFilters,
    clearRunFilters,
    hasValidRunRange,
    statusTone,
    statusLabelWithStage,
} = useRunFilters({ t, summary })

/** 全运行列表服务端排序（受控）：空 sortField = 默认序（createdAt DESC，不发送排序参数） */
const sortField = ref('')
const sortOrder = ref<DataTableSortOrder>('desc')

/**
 * 批量导出执行日志（合并单 txt 附件）。
 *
 * 范围两档（服务端同口径，见 `server/api/runs/logs-export.get.ts`）：
 * - `page`（主按钮）：导出**当前页**——传列表同一 `page` / `pageSize`，服务端按该窗口取数，
 *   与屏幕上看到的行一致；窗口自身有界，不会被全量运行数上限拦截。
 * - `all`（菜单项）：导出当前筛选命中的全部 run（不传分页参数）；命中数 > `EXPORT_RUNS_LIMIT`
 *   时服务端返回 413，菜单项在超限时已禁用并标注原因。
 *
 * 范围参数**必须显式传入**（不给缺省值）：模板 `@click` 直绑会把 `MouseEvent` 当范围传进来。
 */
const exportLogs = async (scope: 'page' | 'all') => {
    if (!hasValidRunRange()) {
        error.value = t('scans.runList.invalidRange')
        return
    }
    exporting.value = true
    error.value = ''
    try {
        const query = new URLSearchParams()
        if (repositoryIdQuery.value) {
            query.set('repositoryId', repositoryIdQuery.value)
        }
        if (filters.status !== FILTER_ALL) {
            query.set('status', filters.status)
        }
        if (filters.failureStage !== FILTER_ALL) {
            query.set('failureStage', filters.failureStage)
        }
        if (filters.failureKind !== FILTER_ALL) {
            query.set('failureKind', filters.failureKind)
        }
        if (filters.from) {
            query.set('from', filters.from)
        }
        if (filters.to) {
            query.set('to', filters.to)
        }
        if (sortField.value) {
            query.set('sortBy', sortField.value)
            query.set('sortOrder', sortOrder.value)
        }
        if (scope === 'page') {
            query.set('page', String(page.value))
            query.set('pageSize', String(pageSize.value))
        }
        const suffix = query.toString()
        await downloadFile(`/api/runs/logs-export${suffix ? `?${suffix}` : ''}`, 'runs-logs.txt')
    } catch (e: unknown) {
        error.value = t('scans.runList.errors.exportFailed', {
            message: e instanceof Error ? e.message : t('common.errors.unknown'),
        })
    } finally {
        exporting.value = false
    }
}

const runs = ref<RunView[]>([])
const total = ref(0)
const pageSize = ref(10)
const first = ref(0)

/**
 * caomei DataTable 受控分页为 1 基 `page`（迁移前组件库为 0 基 `first`）。
 * 由既有 `first` / `pageSize` 状态换算，`@page` 回写 `first` 即驱动页码；
 * `pageSize` / `first` 的语义与下游 `fetchRuns` 用法保持不变。
 */
const page = computed(() => Math.floor(first.value / pageSize.value) + 1)

/**
 * 导出范围菜单项（SplitButton 二级入口）：仅「全部筛选结果」一档——主按钮已覆盖「当前页」。
 * 文案与禁用态由 `buildExportScopeItems` 决定（纯函数，两档均有单测）。
 */
const exportScopeItems = computed<SplitButtonMenuItem[]>(() => buildExportScopeItems(total.value, t).map((item) => ({
    ...item,
    command: () => {
        void exportLogs('all')
    },
})))

/** 主按钮（当前页）导出：模板事件不带参数，这里显式传范围避免 MouseEvent 被当作范围 */
const exportCurrentPage = () => {
    void exportLogs('page')
}

// query ?repository= 与 query ?run= 解析（scans 页面三态入口）
const repositoryIdQuery = computed(() => {
    const raw = route.query.repository
    return typeof raw === 'string' && raw.length > 0 ? raw : null
})

const filteredRepository = ref<{ id: string, owner: string, name: string } | null>(null)

/**
 * summary 聚合加载（顶部 4 卡 + byRepo 表）。
 *
 * 请求在途时的并发调用不静默丢弃（与 `fetchRuns` 的 `queuedRunFetch` 同模式）：否则
 * `summaryInflight` 短路会让「最近状态」筛选 / repositoryId 变更的刷新被吞掉，列表停留在旧结果。
 */
let queuedSummaryFetch = false

const fetchSummary = async () => {
    if (summaryInflight.value) {
        queuedSummaryFetch = true
        return
    }
    summaryInflight.value = true
    summaryLoading.value = true
    summaryError.value = ''
    try {
        const query: Record<string, string> = {}
        if (repositoryIdQuery.value) {
            query.repositoryId = repositoryIdQuery.value
        }
        // byRepo「最近状态」筛选（哨兵值不传；服务端白名单校验非法值 400）
        if (byRepoStatus.value !== FILTER_ALL) {
            query.lastStatus = byRepoStatus.value
        }
        const res = await $fetch('/api/scan-history/summary', { query })
        const data = res as SummaryResponse
        const lastRunAt = data.window.end
        summary.value = { ...data, lastRunAt }
        // 当 repositoryIdQuery 命中时，从聚合中查找目标仓库信息显示面包屑
        if (repositoryIdQuery.value) {
            const found = data.repositories.find((r) => r.repositoryId === repositoryIdQuery.value)
            filteredRepository.value = found
                ? { id: found.repositoryId, owner: found.owner, name: found.name }
                : null
        } else {
            filteredRepository.value = null
        }
    } catch (e: any) {
        summaryError.value = t('scans.runList.errors.summaryFailed', { message: e?.data?.message ?? e?.message ?? t('common.errors.unknown') })
    } finally {
        summaryLoading.value = false
        summaryInflight.value = false
        if (queuedSummaryFetch) {
            queuedSummaryFetch = false
            await fetchSummary()
        }
    }
}

/**
 * 请求在途时的并发调用不静默丢弃（如快速切换筛选）：记录最后一次请求参数，当前请求收尾后补跑一次。
 * 否则 in-flight 短路会让「下拉已选、列表未过滤」持续到用户下一次交互。
 */
let queuedRunFetch: { page: number, rows: number } | null = null

/** runs 列表加载（paginated /api/runs） */
const fetchRuns = async (page = 1, rows = pageSize.value) => {
    if (!hasValidRunRange()) {
        error.value = t('scans.runList.invalidRange')
        return
    }
    if (inflight.value) {
        queuedRunFetch = { page, rows }
        return
    }
    inflight.value = true
    loading.value = true
    error.value = ''
    try {
        const query: Record<string, string | number> = {
            page,
            pageSize: rows,
        }
        if (repositoryIdQuery.value) {
            query.repositoryId = repositoryIdQuery.value
        }
        // 失败分类筛选：哨兵值（全部）不传，服务端按逗号分隔多值解析
        if (filters.status !== FILTER_ALL) {
            query.status = filters.status
        }
        if (filters.failureStage !== FILTER_ALL) {
            query.failureStage = filters.failureStage
        }
        if (filters.failureKind !== FILTER_ALL) {
            query.failureKind = filters.failureKind
        }
        if (filters.from) {
            query.from = filters.from
        }
        if (filters.to) {
            query.to = filters.to
        }
        if (sortField.value) {
            query.sortBy = sortField.value
            query.sortOrder = sortOrder.value
        }
        const res = await $fetch('/api/runs', { query })
        const data = res as { items: RunView[], total: number }
        runs.value = data.items
        total.value = data.total
    } catch (e: any) {
        error.value = t('scans.errors.loadFailed', { message: e?.data?.message ?? e?.message ?? t('common.errors.unknown') })
    } finally {
        loading.value = false
        inflight.value = false
        firstLoad.value = false
        const queued = queuedRunFetch
        queuedRunFetch = null
        if (queued) {
            await fetchRuns(queued.page, queued.rows)
        }
    }
}

/** 并发刷新 summary + runs（保留 in-flight 守卫）；保留当前页码，避免手动刷新把读者甩回第 1 页 */
const refresh = async () => {
    await Promise.all([fetchSummary(), fetchRuns(page.value, pageSize.value)])
}

/** caomei DataTable @page 事件：page 1-based（对齐后端 page 参数，不再 +1）；既有重新请求副作用不变 */
const onPage = async (event: DataTablePageEvent) => {
    pageSize.value = event.rows
    first.value = event.first
    await fetchRuns(event.page, event.rows)
}

/**
 * 服务端排序：受控 `sortField` / `sortOrder`（单列）。
 * 三态循环由 DataTable 负责（asc → desc → 清除）；清除时 `sortField` 为空 → 不发送排序参数，
 * 服务端回到默认 `createdAt DESC`（避免只排当前页的假排序）。
 * 排序变化必须回到第 1 页，否则跨页顺序与页码会错位。
 */
const onSort = async (event: DataTableSortEvent) => {
    sortField.value = event.sortField
    if (event.sortOrder) {
        sortOrder.value = event.sortOrder
    }
    first.value = 0
    await fetchRuns(1, pageSize.value)
}

/** byRepo 客户端分页：受控 page / rows 回写（「最近状态」筛选变化时由 watch 重置到第 1 页） */
const onByRepoPage = (event: DataTablePageEvent) => {
    byRepoPage.value = event.page
    byRepoRows.value = event.rows
}

/** 状态 Tag 颜色 / 文案见 `use-run-filters` */
/** 进入 run 详情（list 行点击 → 跳 /scans?run=） */
const openRunDetail = (runId: string) => {
    void router.push({ path: '/scans', query: { ...route.query, run: runId } })
}

/** 按仓库过滤（byRepo 行点击"仅查看此仓库"按钮）：切到「全部运行」分区查看该仓库运行列表 */
const filterByRepository = (repo: { id: string }) => {
    activeTab.value = 'runs'
    void router.push({ path: '/scans', query: { repository: repo.id } })
}

/** 清除仓库过滤（回到 /scans） */
const clearFilter = () => {
    void router.push({ path: '/scans' })
}

/** 汇总聚合行类型（byRepo 表） */
type SummaryRepository = SummaryResponse['repositories'][number]

/**
 * 列定义（caomei DataTable 用 `columns` 数组 + `#cell-{key}` 插槽表达单元格）。
 * 非排序列（lastRun / lastStatus / actions）也需唯一 key；`key` 即排序字段。
 */
const byRepoColumns = computed<DataTableColumn<SummaryRepository>[]>(() => [
    { key: 'owner', header: t('scans.byRepo.colOwner') },
    { key: 'name', header: t('scans.byRepo.colName') },
    { key: 'runCount', header: t('scans.byRepo.colRuns'), sortable: true },
    { key: 'alertCount', header: t('scans.byRepo.colAlerts'), sortable: true },
    { key: 'fixedCount', header: t('scans.byRepo.colFixed'), sortable: true },
    { key: 'lastRun', header: t('scans.byRepo.colLastRun') },
    { key: 'lastStatus', header: t('scans.byRepo.colLastStatus') },
    { key: 'actions', header: t('scans.byRepo.colActions'), width: '180px' },
])

/** 列定义（全运行列表 runList 表） */
const runListColumns = computed<DataTableColumn<RunView>[]>(() => [
    { key: 'repo', header: t('runs.colRepo') },
    { key: 'status', header: t('runs.colStatus') },
    { key: 'mode', header: t('runs.colMode') },
    { key: 'threshold', header: t('runs.colThreshold') },
    { key: 'executor', header: t('runs.colExecutor') },
    { key: 'startedAt', header: t('runs.colStartedAt'), sortable: true },
    { key: 'alerts', header: t('runs.colAlerts'), align: 'right', headerClass: 'scans__num', bodyClass: 'scans__num' },
    { key: 'fixed', header: t('runs.colFixed'), align: 'right', headerClass: 'scans__num', bodyClass: 'scans__num' },
    { key: 'actions', header: t('runs.colActions'), width: '120px' },
])

// 监听 repositoryIdQuery 变化（用户点 byRepo 过滤 / 清除过滤）
watch(repositoryIdQuery, async () => {
    first.value = 0
    pageSize.value = 10
    byRepoPage.value = 1
    await refresh()
})

// 失败分类三维筛选变化：回到第 1 页并重新拉取列表（不动 summary 全量窗口）
watch(filters, async () => {
    first.value = 0
    if (!hasValidRunRange()) {
        error.value = t('scans.runList.invalidRange')
        return
    }
    await fetchRuns(1, pageSize.value)
})

// byRepo「最近状态」筛选变化：重置聚合列表分页到第 1 页并仅刷新 summary（不动 runs 列表筛选）
watch(byRepoStatus, async () => {
    byRepoPage.value = 1
    await fetchSummary()
})

onMounted(refresh)
</script>

<template>
    <div class="scans">
        <div class="scans__header">
            <div>
                <h1>{{ t('scans.title') }}</h1>
                <p class="text-muted">
                    {{ t('scans.subtitle') }}
                </p>
            </div>
            <div class="scans__header-actions">
                <CaomeiButton
                    tone="neutral"
                    :loading="loading || summaryLoading"
                    @click="refresh"
                >
                    <template #icon>
                        <CaomeiIcon :icon="RefreshCw" />
                    </template>
                    {{ t('common.actions.refresh') }}
                </CaomeiButton>
            </div>
        </div>

        <!-- 仓库过滤面包屑（scans?repository=xxx） -->
        <CaomeiMessage
            v-if="filteredRepository"
            tone="primary"
            :closable="false"
            class="scans__filter-banner"
        >
            <div class="scans__filter-row">
                <span>
                    {{ t('scans.repoFilterActive', {owner: filteredRepository.owner, name: filteredRepository.name}) }}
                </span>
                <CaomeiButton
                    tone="neutral"
                    variant="ghost"
                    size="sm"
                    @click="clearFilter"
                >
                    <template #icon>
                        <CaomeiIcon :icon="X" />
                    </template>
                    {{ t('scans.clearFilter') }}
                </CaomeiButton>
            </div>
        </CaomeiMessage>

        <CaomeiMessage
            v-if="error"
            tone="danger"
            :closable="false"
        >
            {{ error }}
        </CaomeiMessage>
        <CaomeiMessage
            v-if="summaryError"
            tone="warning"
            :closable="false"
        >
            {{ summaryError }}
        </CaomeiMessage>

        <!-- 4 块汇总卡片 -->
        <scans-summary-cards
            :runs="summary?.totals.runs ?? 0"
            :total-alerts="summary?.totals.totalAlerts ?? 0"
            :total-fixed="summary?.totals.totalFixed ?? 0"
            :last-run-at="summary?.lastRunAt ?? null"
        />

        <CaomeiTabs v-model="activeTab" class="scans__tabs">
            <CaomeiTabList>
                <CaomeiTabTrigger value="runs">
                    {{ t('scans.runList.title') }}
                </CaomeiTabTrigger>
                <CaomeiTabTrigger value="repo">
                    {{ t('scans.byRepo.title') }}
                </CaomeiTabTrigger>
            </CaomeiTabList>

            <!-- 按仓库聚合（byRepo DataTable，可点击"仅查看此仓库"过滤）：
                 「最近状态」筛选 + 客户端分页 + 统计窗口提示 -->
            <CaomeiTabContent value="repo">
                <CaomeiCard class="scans__byrepo-toolbar">
                    <div class="scans__byrepo-filter-row">
                        <filter-field
                            :label="t('scans.byRepo.filterStatus')"
                            for-id="byrepo-status"
                            wide
                        >
                            <CaomeiSelect
                                id="byrepo-status"
                                :model-value="byRepoStatus"
                                :options="byRepoStatusOptions"
                                option-label="label"
                                option-value="value"
                                @update:model-value="byRepoStatus = ($event === null || $event === undefined) ? 'all' : String($event)"
                            />
                        </filter-field>
                    </div>
                    <p class="scans__window-hint text-muted">
                        {{ t('scans.byRepo.windowHint', {included: summary?.window.included ?? 0, limit: summary?.window.limit ?? 0}) }}
                    </p>
                </CaomeiCard>
                <CaomeiCard>
                    <CaomeiDataTable
                        :data="summary?.repositories ?? []"
                        :columns="byRepoColumns"
                        row-key="repositoryId"
                        striped
                        paginator
                        :page="byRepoPage"
                        :rows="byRepoRows"
                        :rows-per-page-options="[10, 25, 50]"
                        :empty-text="t('scans.byRepo.empty')"
                        @page="onByRepoPage"
                    >
                        <template #cell-lastRun="{row}">
                            {{ row.lastRunAt ? d(new Date(row.lastRunAt), 'short') : '—' }}
                        </template>
                        <template #cell-lastStatus="{row}">
                            <CaomeiTag
                                v-if="row.lastStatus"
                                :tone="statusTone(row.lastStatus)"
                            >
                                {{ statusLabelWithStage(row.lastStatus, row.lastFailureStage) }}
                            </CaomeiTag>
                            <span v-else class="text-muted">—</span>
                        </template>
                        <template #cell-actions="{row}">
                            <CaomeiButton
                                variant="ghost"
                                rounded
                                size="sm"
                                :label="t('scans.byRepo.actionFilterThis')"
                                :title="t('scans.byRepo.actionFilterThis')"
                                :disabled="!!repositoryIdQuery && repositoryIdQuery === row.repositoryId"
                                @click="filterByRepository({id: row.repositoryId})"
                            >
                                <template #icon>
                                    <CaomeiIcon :icon="Funnel" />
                                </template>
                            </CaomeiButton>
                        </template>
                    </CaomeiDataTable>
                </CaomeiCard>
            </CaomeiTabContent>

            <!-- 全部运行（paginated DataTable；点击行进入 ?run= 详情）：
                 失败分类筛选条（状态 / 失败阶段 / 处置建议三维度 + 阶段分布计数） -->
            <CaomeiTabContent value="runs">
                <run-filter-bar
                    v-model:status="filters.status"
                    v-model:failure-stage="filters.failureStage"
                    v-model:failure-kind="filters.failureKind"
                    v-model:from-date="fromDate"
                    v-model:to-date="toDate"
                    :status-options="statusFilterOptions"
                    :failure-stage-options="failureStageFilterOptions"
                    :failure-kind-options="failureKindFilterOptions"
                    :failure-stage-counts="failureStageCounts"
                    :has-active-filters="hasActiveFilters"
                    :export-items="exportScopeItems"
                    :export-disabled="total === 0 || exporting"
                    :exporting="exporting"
                    @clear="clearRunFilters"
                    @export-page="exportCurrentPage"
                />
                <CaomeiCard v-if="!firstLoad" class="scans__run-list">
                    <table-scroll-hint>
                        <CaomeiDataTable
                            :data="runs"
                            :columns="runListColumns"
                            row-key="id"
                            lazy
                            paginator
                            :page="page"
                            :rows="pageSize"
                            :total-records="total"
                            :rows-per-page-options="[10, 25, 50]"
                            :loading="loading"
                            striped
                            :sort-field="sortField"
                            :sort-order="sortOrder"
                            :empty-text="t('scans.runList.empty')"
                            @page="onPage"
                            @sort="onSort"
                        >
                            <template #cell-repo="{row}">
                                <span v-if="row.owner && row.name">{{ row.owner }}/{{ row.name }}</span>
                                <span v-else class="text-muted">—</span>
                            </template>
                            <template #cell-status="{row}">
                                <div class="scans__status-tags">
                                    <span
                                        v-if="row.error"
                                        class="scans__status-wrap"
                                        :title="row.error.message"
                                    >
                                        <CaomeiTag :tone="statusTone(row.status)">
                                            {{ statusLabelWithStage(row.status, row.failureStage) }}
                                        </CaomeiTag>
                                    </span>
                                    <CaomeiTag
                                        v-else
                                        :tone="statusTone(row.status)"
                                    >
                                        {{ statusLabelWithStage(row.status, row.failureStage) }}
                                    </CaomeiTag>
                                    <span
                                        v-if="environmentalFailureCount(row) > 0"
                                        :title="t('runs.environmentalFailuresHint')"
                                    >
                                        <CaomeiTag tone="warning">
                                            {{ t('runs.environmentalFailures', {count: environmentalFailureCount(row)}) }}
                                        </CaomeiTag>
                                    </span>
                                </div>
                            </template>
                            <template #cell-mode="{row}">
                                {{ runModeLabel(row.mode, t) }}
                            </template>
                            <template #cell-threshold="{row}">
                                {{ scanSeverityLabel(row.severityThreshold, t) }}
                            </template>
                            <template #cell-executor="{row}">
                                <CaomeiTag tone="neutral">
                                    {{ runExecutorLabel(row.executorKind, t) }}
                                </CaomeiTag>
                            </template>
                            <template #cell-startedAt="{row}">
                                {{ row.startedAt ? d(new Date(row.startedAt), 'long') : '—' }}
                            </template>
                            <template #cell-alerts="{row}">
                                <span
                                    v-if="isRunResultMissing(row)"
                                    class="text-muted"
                                    :title="t('runs.resultMissingHint')"
                                >
                                    {{ t('runs.resultMissing') }}
                                </span>
                                <span v-else class="scans__alerts-wrap">
                                    <span>{{ alertsFound(row.summary) }}</span>
                                    <span
                                        v-if="unfixedAlerts(row.summary) > 0"
                                        :title="t('runs.unfixedAlertsHint')"
                                    >
                                        <CaomeiTag tone="warning">
                                            {{ t('runs.unfixedAlerts', {count: unfixedAlerts(row.summary)}) }}
                                        </CaomeiTag>
                                    </span>
                                    <span
                                        v-if="truncatedTotal(row.summary) > 0 || skippedTotal(row.summary) > 0"
                                        :title="t('runs.breakdown.listHint')"
                                    >
                                        <CaomeiTag tone="neutral">
                                            {{ breakdownTag(row.summary) }}
                                        </CaomeiTag>
                                    </span>
                                    <span
                                        v-if="deliverySkipped(row.summary) > 0"
                                        :title="t('runs.deliverySkippedHint')"
                                    >
                                        <CaomeiTag tone="warning">
                                            {{ t('runs.deliverySkipped', {count: deliverySkipped(row.summary)}) }}
                                        </CaomeiTag>
                                    </span>
                                </span>
                            </template>
                            <template #cell-fixed="{row}">
                                <span v-if="isRunResultMissing(row)" class="text-muted">—</span>
                                <span v-else>{{ summaryNumber(row.summary, 'alertsFixed') }}</span>
                            </template>
                            <template #cell-actions="{row}">
                                <CaomeiButton
                                    variant="ghost"
                                    rounded
                                    size="sm"
                                    :label="t('runs.actionViewDetail')"
                                    :title="t('runs.actionViewDetail')"
                                    @click="openRunDetail(row.id)"
                                >
                                    <template #icon>
                                        <CaomeiIcon :icon="Eye" />
                                    </template>
                                </CaomeiButton>
                            </template>
                        </CaomeiDataTable>
                    </table-scroll-hint>
                </CaomeiCard>
                <p
                    v-else
                    class="text-muted"
                >
                    {{ t('common.empty.loading') }}
                </p>
            </CaomeiTabContent>
        </CaomeiTabs>

        <!-- 详情 dialog 兜底（/scans?run=xxx 触发；queryKey='run' 直接打开 detail） -->
        <repo-history-dialog query-key="run" />
    </div>
</template>

<style lang="scss" scoped>
.scans {
    &__header {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: $space-3;
        margin-bottom: $space-5;

        h1 {
            margin: 0 0 $space-1;
        }

        p {
            margin: 0;
            font-size: $font-size-sm;
        }
    }

    &__header-actions {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: $space-2;
    }

    &__filter-banner {
        margin-bottom: $space-4;
    }

    &__filter-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: $space-2;
    }

    // 顶部汇总卡片样式随组件迁至 `scans-summary-cards.vue`
    &__tabs {
        margin-top: $space-2;
    }

    &__byrepo-toolbar {
        margin-bottom: $space-3;
    }

    // 按仓库分区的筛选栏留在页面内（仅一个字段，不拆子组件）；字段布局由 `filter-field` 承载
    &__byrepo-filter-row {
        display: flex;
        flex-wrap: wrap;
        align-items: flex-end;
        gap: $space-3;
    }

    &__window-hint {
        margin: $space-3 0 0;
        font-size: $font-size-sm;
    }

    // 运行筛选条样式随组件迁至 `run-filter-bar.vue`
    &__status-wrap {
        display: inline-flex;
        cursor: help;
    }

    &__status-tags,
    &__alerts-wrap {
        display: inline-flex;
        flex-wrap: wrap;
        align-items: center;
        gap: $space-1;
    }

    // 运行列表告警数 / 已修复列等宽数字；右对齐由列定义 align=right 负责
    :deep(.scans__num) {
        font-variant-numeric: tabular-nums;
    }
}
</style>
