// retry.ts — PR Check 失败后的人工重试派发（有配额、有指纹幂等）。
//
// 定位（口径见 docs/design/governance/pr-feedback-loop.md §8）：
// 用户在 PR Check 详情点击「重试」时，重新触发**既有修复链**一次（复用 `triggerScanForRepository`
// 与运行级重试同一路径），不引入新的修复逻辑、不自动重试、不创建第二个 PR。
//
// 约束：
// - 只对失败终态且 PR 仍开启（`prState=open`）的行开放；成功 / pending / 已关闭 PR 一律拒绝；
// - 配额按「仓库 + PR 编号 + HEAD SHA」计（`retry-quota.ts`，上限 2 次，对齐引擎同告警尝试上限）；
// - 同仓库已有 pending / running 运行时拒绝（不复用「合并」语义，避免用户误以为已重新执行）；
// - 来源运行由服务端派生（前端只给 PRCheck id）：参数取最近一次同 PR 运行的
//   `mode` / `severityThreshold` / `executorKind`，并写入新 run 的 `retriedFromRunId`。
import { In, type DataSource } from 'typeorm'
import { isFeedbackFailureConclusion } from './decision'
import { loadRetryQuota, toRetryQuota, type PrCheckRetryQuota } from './retry-quota'
import { AuditEvent } from '#server/entities/audit-event'
import type { PRCheck } from '#server/entities/pr-check'
import { ScanRun } from '#server/entities/scan-run'
import { ensureDatabaseInitialized } from '#server/database'
import { scanRequestSchema } from '#server/schemas/scan'
import { isTerminalScanRunStatus } from '#server/services/scan-run-status'
import { ScanAlreadyCompletedError, triggerScanForRepository } from '#server/services/scan-trigger.service'

/** 拒绝原因（端点映射为稳定错误码）。 */
export type PrCheckRetryRejectReason =
    | 'not-failure'
    | 'pr-terminal'
    | 'quota-exhausted'
    | 'no-source-run'
    | 'in-flight'

/** 重试派发结果：受理时带新 run 与刷新后的配额；拒绝时带原因与当前配额。 */
export type PrCheckRetryOutcome =
    | { ok: true, runId: string, runStatus: string, quota: PrCheckRetryQuota }
    | { ok: false, reason: PrCheckRetryRejectReason, quota: PrCheckRetryQuota, detail?: string }

/** 重试需要的 PRCheck 字段子集（便于单测构造）。 */
export type RetryablePrCheck = Pick<
    PRCheck,
    'id' | 'repositoryId' | 'prNumber' | 'headSha' | 'conclusion' | 'prState'
>

/**
 * 派发一次人工重试。
 *
 * @param params.prCheck 目标 PR HEAD 行（须已加载，不依赖 relations）
 * @param params.triggeredByUserId 操作者（写入新 run 与审计）
 */
export async function retryPrCheck(params: {
    prCheck: RetryablePrCheck
    triggeredByUserId: string
}): Promise<PrCheckRetryOutcome> {
    const { prCheck } = params
    const ds = await ensureDatabaseInitialized()
    const quota = await loadRetryQuota(ds, prCheck)

    // 顺序即判定顺序：先判「是否可重试的场景」，再判配额与并发，最后才建 run（避免无谓写库）。
    if (prCheck.prState !== 'open') {
        return { ok: false, reason: 'pr-terminal', quota }
    }
    if (!isFeedbackFailureConclusion(prCheck.conclusion)) {
        return { ok: false, reason: 'not-failure', quota }
    }
    if (quota.remaining <= 0) {
        return { ok: false, reason: 'quota-exhausted', quota }
    }

    const runRepo = ds.getRepository(ScanRun)
    const inFlight = await runRepo.findOne({
        where: { repositoryId: prCheck.repositoryId, status: In(['pending', 'running']) },
        select: { id: true },
    })
    if (inFlight) {
        return { ok: false, reason: 'in-flight', quota }
    }

    const source = await runRepo.findOne({
        where: { repositoryId: prCheck.repositoryId, prNumber: prCheck.prNumber },
        order: { createdAt: 'DESC' },
    })
    if (!source || !isTerminalScanRunStatus(source.status)) {
        return { ok: false, reason: 'no-source-run', quota }
    }
    const parsed = scanRequestSchema.safeParse({
        mode: source.mode,
        severityThreshold: source.severityThreshold,
        ...(source.executorKind ? { executorKind: source.executorKind } : {}),
    })
    if (!parsed.success) {
        // 历史脏值（模式 / 阈值不在当前枚举内）：拒绝而非静默降级，避免以错误参数重跑修复链
        return { ok: false, reason: 'no-source-run', quota, detail: 'stored run params not reusable' }
    }

    let outcome: Awaited<ReturnType<typeof triggerScanForRepository>>
    try {
        outcome = await triggerScanForRepository(prCheck.repositoryId, parsed.data, {
            retriedFromRunId: source.id,
            triggeredByUserId: params.triggeredByUserId,
        })
    } catch (error) {
        // 入队半成功后 worker 抢先终态：与 `POST /api/runs/{id}/retry` 同口径按「已有进行中 / 已结束」处理，
        // 不让罕见竞态退化成 500（该错误不写配额审计，因为本次并未真正派发新执行）。
        if (error instanceof ScanAlreadyCompletedError) {
            return { ok: false, reason: 'in-flight', quota }
        }
        throw error
    }
    if (outcome.merged) {
        return { ok: false, reason: 'in-flight', quota }
    }

    try {
        await recordRetryAudit(ds, {
            repositoryId: prCheck.repositoryId,
            prNumber: prCheck.prNumber,
            headSha: prCheck.headSha,
            conclusion: prCheck.conclusion,
            runId: outcome.run.id,
            userId: params.triggeredByUserId,
        })
    } catch (error) {
        // 配额事实源写失败：执行已派发（不可回滚），只能留痕并按已用 +1 回报，避免用户重试后配额少计。
        console.error(`[pr-check-retry] audit write failed for ${prCheck.repositoryId}#${prCheck.prNumber}@${prCheck.headSha}:`, error)
    }

    return {
        ok: true,
        runId: outcome.run.id,
        runStatus: outcome.run.status,
        quota: toRetryQuota(quota.used + 1),
    }
}

/** 写 `pr_check_retry` 审计事件（配额计数事实源；异常抛给调用方决定「已派发但配额未知」的回报口径）。 */
async function recordRetryAudit(ds: DataSource, params: {
    repositoryId: string
    prNumber: number
    headSha: string
    conclusion: string
    runId: string
    userId: string
}): Promise<void> {
    const repo = ds.getRepository(AuditEvent)
    await repo.save(repo.create({
        type: 'pr_check_retry',
        severity: 'info',
        repositoryId: params.repositoryId,
        // 运行关联只记在 payload（`runId`）：审计写库不依赖 run 行存在，避免触发路径异步落库时的外键耦合
        scanRunId: null,
        // 字段顺序是配额 LIKE / 解析口径的一部分（`retry-quota.ts` 按键取值，顺序不影响解析）
        payloadJson: JSON.stringify({
            repositoryId: params.repositoryId,
            prNumber: params.prNumber,
            headSha: params.headSha,
            conclusion: params.conclusion,
            runId: params.runId,
            userId: params.userId,
        }),
        notified: false,
        notifiedVia: null,
    }))
}
