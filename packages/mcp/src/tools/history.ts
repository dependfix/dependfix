import { queryRepoHistory } from '@dependfix/engine'
import { isValidRepoIdentifier } from '@dependfix/core'
import { platformErrorToTool, platformGet, resolveBackend, resolvePlatformRepo } from '../platform'
import { toToolError } from './errors'

/** `history` 返回结构 */
export type HistoryResult =
    | {
        ok: true
        repo: string
        truncated?: boolean
        runs: Array<{
            runId: string
            startedAt: string
            durationMs: number
            repositories: string[]
            summary: Record<string, unknown>
            repoStats: Array<Record<string, unknown>>
            /** 平台侧交付 PR 地址（platform profile；local 报告无此字段） */
            runUrl?: string | null
            /** 平台侧交付 PR 编号（platform profile；非 PR 交付为 null） */
            prNumber?: number | null
            /** 平台侧运行状态（platform profile；旧平台缺字段或 null 时不输出） */
            status?: string
            /** 平台侧失败归一化码（platform profile；缺字段或 null 时不输出） */
            failureCode?: string
            /** 平台侧失败阶段（platform profile；缺字段或 null 时不输出） */
            failureStage?: string
            /** 平台侧失败处置建议（platform profile；缺字段或 null 时不输出） */
            failureKind?: string
        }>
    }
    | { ok: false, error: string }

/**
 * `history`：查询某仓库的历史运行摘要（倒序时间：最新在前）。
 * 复用 cli `queryRepoHistory`（读 dependfix-reports/index.json 聚合索引，
 * 与 `get_last_report` 的单文件语义不同）；报告目录可用 `DEPENDFIX_MCP_REPORT_DIR` 覆盖。
 */
export const getHistory = async (input: { repo: string }): Promise<HistoryResult> => {
    if (!isValidRepoIdentifier(input.repo)) {
        return { ok: false, error: `repo 格式非法（预期 owner/repo，收到 ${input.repo}）` }
    }
    if (resolveBackend() === 'remote') {
        return getHistoryRemote(input.repo)
    }
    try {
        const reportDir = process.env.DEPENDFIX_MCP_REPORT_DIR ?? './dependfix-reports'
        const entries = queryRepoHistory(input.repo, reportDir)
        return {
            ok: true,
            repo: input.repo,
            runs: entries.map((e) => ({
                runId: e.runId,
                startedAt: e.startedAt,
                durationMs: e.durationMs,
                repositories: e.repositories,
                // 桥接：RunSummary/ArchiveRepoStats 无索引签名，显式转 unknown 再收窄
                summary: e.summary as unknown as Record<string, unknown>,
                repoStats: e.repoStats as unknown as Array<Record<string, unknown>>,
            })),
        }
    } catch (error) {
        return toToolError(error)
    }
}

interface PlatformRun {
    id: string
    status?: string | null
    startedAt: string | null
    finishedAt: string | null
    createdAt: string
    runUrl: string | null
    prNumber: number | null
    summary: Record<string, unknown> | null
    failureCode?: string | null
    failureStage?: string | null
    failureKind?: string | null
}

/** 平台可选字符串字段：缺失 / null / 空串统一映射为 undefined（JSON 序列化省略）。 */
const optionalString = (value: unknown): string | undefined =>
    typeof value === 'string' && value.length > 0 ? value : undefined

const getHistoryRemote = async (repo: string): Promise<HistoryResult> => {
    const [owner, name] = repo.split('/')
    try {
        const platformRepo = await resolvePlatformRepo(owner, name)
        if (!platformRepo) {
            return { ok: false, error: `平台未纳管仓库 ${repo}` }
        }
        const response = await platformGet<{ items: PlatformRun[], total: number }>('/api/v1/runs', {
            repositoryId: platformRepo.id,
            pageSize: 100,
        })
        return {
            ok: true,
            repo,
            truncated: response.items.length < response.total,
            runs: response.items.map((run) => {
                const started = run.startedAt ?? run.createdAt
                const durationMs = run.finishedAt ? Math.max(0, Date.parse(run.finishedAt) - Date.parse(started)) : 0
                const status = optionalString(run.status)
                const failureCode = optionalString(run.failureCode)
                const failureStage = optionalString(run.failureStage)
                const failureKind = optionalString(run.failureKind)
                return {
                    runId: run.id,
                    startedAt: started,
                    durationMs,
                    repositories: [repo],
                    summary: run.summary ?? {},
                    repoStats: [],
                    runUrl: run.runUrl ?? null,
                    prNumber: run.prNumber ?? null,
                    ...(status !== undefined ? { status } : {}),
                    ...(failureCode !== undefined ? { failureCode } : {}),
                    ...(failureStage !== undefined ? { failureStage } : {}),
                    ...(failureKind !== undefined ? { failureKind } : {}),
                }
            }),
        }
    } catch (error) {
        return platformErrorToTool(error)
    }
}
