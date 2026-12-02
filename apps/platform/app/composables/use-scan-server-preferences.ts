import { ref, type Ref } from 'vue'
import {
    loadScanServerDefaults,
    saveScanServerDefaults,
    type ScanServerDefaults,
    type ScanServerDefaultsPatch,
} from './use-scan-preferences'

/**
 * 账号跨设备扫描偏好（`/api/scan-preferences`）的页面状态。
 *
 * 职责边界：
 * - 读取 fail-open：请求失败只置 `loadFailed`，`defaults` 保持空对象——扫描入口不因偏好读取失败而阻塞。
 * - 保存 fail-loud：失败把服务端消息留在 `saveFailed`，由设置页渲染；成功返回 `true` 供调用方提示。
 * - 保存中再次变更**不丢弃**：记入待补跑补丁，本轮收尾后合并补跑一次（写入型守卫不得吞用户动作）。
 * - 保存按**字段级补丁**发送，避免把本端未知的维度写成 `null`（读取失败 / 多标签页旧快照时尤其关键）。
 */

/** 依赖注入（单测用；缺省走真实传输层） */
export interface ScanServerPreferencesDeps {
    load: typeof loadScanServerDefaults
    save: typeof saveScanServerDefaults
}

export interface UseScanServerPreferencesReturn {
    /** 当前账号默认（已加载部分） */
    defaults: Ref<ScanServerDefaults>
    loading: Ref<boolean>
    saving: Ref<boolean>
    /** 读取失败（展示「加载失败」态；不影响写保护，补丁写入不会清空未知维度） */
    loadFailed: Ref<boolean>
    /** 保存失败的服务端消息（空串 = 无失败） */
    saveFailed: Ref<string>
    /** 加载账号默认（页面挂载 / 失败后重试） */
    load: () => Promise<void>
    /** 保存补丁；返回是否本轮保存成功（排队补跑的那次返回 false） */
    save: (patch: ScanServerDefaultsPatch) => Promise<boolean>
}

export const useScanServerPreferences = (
    deps: ScanServerPreferencesDeps = { load: loadScanServerDefaults, save: saveScanServerDefaults },
): UseScanServerPreferencesReturn => {
    const defaults = ref<ScanServerDefaults>({})
    const loading = ref(false)
    const saving = ref(false)
    const loadFailed = ref(false)
    const saveFailed = ref('')
    let pendingPatch: ScanServerDefaultsPatch | null = null

    const load = async (): Promise<void> => {
        loading.value = true
        loadFailed.value = false
        try {
            const { defaults: loaded, ok } = await deps.load()
            defaults.value = loaded
            loadFailed.value = !ok
        } finally {
            loading.value = false
        }
    }

    const save = async (patch: ScanServerDefaultsPatch): Promise<boolean> => {
        if (saving.value) {
            pendingPatch = { ...pendingPatch, ...patch }
            return false
        }
        saving.value = true
        saveFailed.value = ''
        let succeeded = false
        try {
            defaults.value = await deps.save(patch)
            // 响应是整行：写成功即证明账号状态可读，清掉此前「加载失败」态（避免成功写入后仍挂错误提示）
            loadFailed.value = false
            succeeded = true
        } catch (e: any) {
            saveFailed.value = e?.data?.message ?? e?.message ?? ''
        } finally {
            saving.value = false
        }
        const next = pendingPatch
        pendingPatch = null
        // 补跑代表用户最后一次意图：其结果（含失败提示 / 无成功 toast）覆盖本轮结论
        return next ? save(next) : succeeded
    }

    return { defaults, loading, saving, loadFailed, saveFailed, load, save }
}
