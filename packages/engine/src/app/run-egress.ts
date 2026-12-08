// run-egress.ts — 运行级外联审计的生命周期接线（app 主流程只保留两个调用点）。
//
// 拆出理由：`app/index.ts` 已压在 max-lines 上限，审计的启动 / 收口 / 结果附加属于可独立测试的
// 机械接线，集中在此处也避免主流程继续膨胀。

import { redactNetworkTarget, type FixError, type RunResult } from '@dependfix/core'
import { discoverRegistryHosts } from '../runners/registry-discovery'
import { buildRedirectAuditEntries, discoverTarballRedirectHosts } from '../runners/tarball-redirect-discovery'
import {
    getActiveEgressAudit,
    isRunEgressAuditDisabled,
    startRunEgressAudit,
    stopRunEgressAudit,
    type RunEgressSnapshot,
} from '../runners/egress-audit'

/**
 * 启动运行级审计（allowlist 含 workDir 配置面动态发现的 registry host）。
 *
 * 企业私服 registry 的 tarball 常经 302 跳到独立 CDN 域：配置面发现只给出 registry host，
 * 故额外做一次「受信 registry 的 302 跨域补录」（只读 Location、不跟随、fail-open），
 * 把补录域并入白名单，并以 `registry-redirect` 记录留痕。
 */
export async function beginRunEgressAudit(workDir: string): Promise<void> {
    // 显式关闭审计（离线 / 受限网络）时不产生任何补录探测外联
    if (isRunEgressAuditDisabled()) {
        return
    }
    const discovery = discoverRegistryHosts(workDir)
    const redirects = await discoverTarballRedirectHosts({
        registryHosts: discovery.hosts,
        registryEndpoints: discovery.endpoints,
        workDir,
    })
    if (redirects.warning) {
        console.warn(`[network-audit] tarball 302 补录探测降级（fail-open）：${redirects.warning}`)
    }
    if (redirects.hosts.length > 0) {
        const pairs = redirects.evidence.map((item) => `${item.registry} -> ${item.host}`).join(', ')
        console.info(`[network-audit] tarball 302 跨域补录 ${redirects.hosts.length} 个域：${pairs}`)
    }
    await startRunEgressAudit({
        extraAllowedDomains: [...discovery.hosts, ...redirects.hosts],
    })
    const audit = getActiveEgressAudit()
    if (audit && redirects.evidence.length > 0) {
        audit.addEntries(buildRedirectAuditEntries(redirects.evidence))
    }
}

/** 停止审计并返回快照（未启动时为 undefined）。 */
export async function finishRunEgressAudit(): Promise<RunEgressSnapshot | undefined> {
    return stopRunEgressAudit()
}

/**
 * 把审计结果附加到 RunResult（有记录时）：`networkAudit` 全量、`networkViolations` 只含违规，
 * 同时把违规计数写入 summary 供平台列表 / 详情 / 导出读取。
 */
export function attachRunEgressResult(
    runResult: RunResult,
    snapshot: RunEgressSnapshot | undefined,
    errors?: FixError[],
): boolean {
    // 注入状态与记录条数解耦：没有外联记录也要披露「代理是否生效」——
    // 「未拦截」不等于「没有外联」，既有 HTTP(S)_PROXY 环境下 deny-by-default 实际不生效。
    const status = snapshot?.injection
        ?? (isRunEgressAuditDisabled() ? 'disabled' : 'unavailable')
    runResult.networkAuditInjection = {
        status,
        ...(status === 'existing-proxy'
            ? { note: '环境已有 HTTP(S)_PROXY，审计代理未注入：deny-by-default 未生效，仅记录命令输出 URL' }
            : {}),
    }
    runResult.summary.networkAuditInjection = status
    // 豁免面只在代理实际注入时才有意义：既有代理 / 关闭 / 不可用时 NO_PROXY 未参与注入。
    const exemptHosts = status === 'injected' ? (snapshot?.exemptHosts ?? []) : []
    if (exemptHosts.length > 0) {
        runResult.networkAuditExemptHosts = [...exemptHosts]
        runResult.summary.networkAuditExemptHosts = exemptHosts.length
    }
    if (!snapshot || snapshot.entries.length === 0) {
        return false
    }
    runResult.networkAudit = snapshot.entries
    runResult.networkViolations = snapshot.violations
    runResult.summary.networkViolations = snapshot.violations.length
    runResult.summary.networkAudited = snapshot.entries.length
    if (snapshot.violations.length === 0) {
        return false
    }
    // 违规不写成「成功」：记一条非跳过类审计错误，使出口码不为 0（平台据此不判「验证通过」）
    errors?.push({
        repository: '*',
        stage: 'verify',
        category: 'NETWORK_VIOLATION',
        message: `non-allowlisted outbound target(s) blocked: ${snapshot.violations
            .map((entry) => `${entry.method} ${redactNetworkTarget(entry.target)}`)
            .slice(0, 5)
            .join(', ')}`,
    })
    return true
}
