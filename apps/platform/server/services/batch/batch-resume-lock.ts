/**
 * 批次续跑的进程内互斥锁。
 *
 * 为什么需要：`resumeBatchRun` 的「无进行中子项 / 无 running 派生批次」是读后写检查，
 * 两个并发请求可以同时通过两层检查，各自派生一个续跑批次（sync 执行器下会真的跑两轮）。
 *
 * 口径（见 `docs/design/governance/platform-scheduled-batch.md` §5.4）：采用**进程内 advisory lock**——
 * - 锁的粒度是来源批次 id，覆盖「检查 → 派生批次 → 记录审计」整段；
 * - 拿不到锁的请求按「该批次续跑正在进行中」拒绝（HTTP 409 / `BATCH_RUN_RESUME_ALREADY_RESUMING`），
 *   与「已有 running 派生批次」同一对外语义，不新增错误码；
 * - 边界：只覆盖同一平台进程（当前部署形态为单实例 HTTP 进程；worker 进程不暴露该端点）。
 *   多副本部署需要 DB 级约束（部分唯一索引 / advisory lock），已登记 backlog 已知边界。
 */

const inFlight = new Set<string>()

/** 尝试获取续跑互斥锁；false = 已有同批次的续跑在进行中。 */
export function tryAcquireBatchResumeLock(batchRunId: string): boolean {
    if (inFlight.has(batchRunId)) {
        return false
    }
    inFlight.add(batchRunId)
    return true
}

/** 释放续跑互斥锁（幂等；未持有时无副作用）。 */
export function releaseBatchResumeLock(batchRunId: string): void {
    inFlight.delete(batchRunId)
}

/** 当前持锁的批次 id（便于排障与断言）。 */
export function listBatchResumeLocks(): string[] {
    return [...inFlight]
}
