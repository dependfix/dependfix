import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { setupMemoryDatabase, teardownMemoryDatabase } from '../../tests/api-helper'
import { runScanForRepository } from './scan-orchestrator.service'
import { ensureDatabaseInitialized } from '#server/database'
import { Repository } from '#server/entities/repository'
import { resolveRuntimeResolution, type RuntimeResolution } from '#server/utils/runtime-declaration'

/**
 * 执行器 runtime 快照 → 编排层 → `ScanRun.runtimeJson` 落库装配守卫（F1）。
 * 仅容器执行器产出 runtime；无产出（action / sandbox / 旧测试 mock）保持 NULL。
 */
const { containerIsAvailable, containerExecute, probePlatformRuntimeVersions } = vi.hoisted(() => ({
    containerIsAvailable: vi.fn(),
    containerExecute: vi.fn(),
    probePlatformRuntimeVersions: vi.fn(),
}))

vi.mock('./executor/container-executor', () => ({
    ContainerExecutor: class {
        isAvailable = containerIsAvailable
        execute = containerExecute
    },
}))
vi.mock('./executor/sandbox-executor', () => ({
    SandboxExecutor: class {
        async probeAvailability() {
            return { available: true, serverVersion: 'test' }
        }
    },
}))
vi.mock('#server/utils/guard', () => ({
    requireAuth: vi.fn(async () => ({ user: { id: 'u1', email: 'admin@test.dev' } })),
    requireRole: vi.fn(async () => ({ user: { id: 'u1', email: 'admin@test.dev' } })),
}))
vi.mock('./notification', () => ({
    notifyEnvEvent: vi.fn(async () => undefined),
}))
vi.mock('./runtime-declaration-probe', async (importOriginal) => {
    const actual = await importOriginal<typeof import('./runtime-declaration-probe')>()
    return {
        ...actual,
        probePlatformRuntimeVersions: (...args: unknown[]) => probePlatformRuntimeVersions(...args),
    }
})

const makeResult = () => ({
    summary: { alertsTotal: 0, severityCounts: {} },
    alerts: [],
    actions: [],
    errors: [],
})

const runtimeFixture = (): RuntimeResolution => resolveRuntimeResolution({
    status: 'ok',
    nvmrc: '26.13.1\n',
    packageJson: JSON.stringify({ engines: { node: '26.x' }, packageManager: 'pnpm@11.17.0' }),
}, { nodeVersion: '26.15.0', pnpmVersion: '11.18.0' })

const createRepo = async (): Promise<string> => {
    const ds = await ensureDatabaseInitialized()
    const repo = await ds.getRepository(Repository).save(ds.getRepository(Repository).create({
        owner: 'demo',
        name: `runtime-${Math.random().toString(36).slice(2, 8)}`,
        platform: 'github',
        packageManager: 'pnpm',
        defaultBranch: 'main',
        executorKind: 'container',
    }))
    return repo.id
}

describe('scan-orchestrator runtime declaration persistence', () => {
    beforeAll(() => setupMemoryDatabase())
    afterAll(() => teardownMemoryDatabase())

    beforeEach(() => {
        vi.clearAllMocks()
        containerIsAvailable.mockResolvedValue(true)
        probePlatformRuntimeVersions.mockResolvedValue({ nodeVersion: '26.15.0', pnpmVersion: '11.18.0' })
    })

    it('persists executor runtime snapshot into runtimeJson and returns it on the run record', async () => {
        const repoId = await createRepo()
        const runtime = runtimeFixture()
        containerExecute.mockResolvedValue({
            result: makeResult(),
            error: undefined,
            exitCode: 0,
            logsJson: JSON.stringify([{ timestamp: new Date().toISOString(), level: 'info', message: '[runtime] ok' }]),
            runtime,
        })

        const run = await runScanForRepository(repoId, { mode: 'report-only', severityThreshold: 'high' })

        expect(probePlatformRuntimeVersions).toHaveBeenCalledTimes(1)
        expect(run.runtimeJson).toBeTruthy()
        expect(JSON.parse(run.runtimeJson ?? '{}')).toEqual(runtime)
    })

    it('leaves runtimeJson NULL when the executor does not return runtime (sandbox / action path)', async () => {
        const repoId = await createRepo()
        containerExecute.mockResolvedValue({ result: makeResult(), error: undefined, exitCode: 0 })

        const run = await runScanForRepository(repoId, { mode: 'report-only', severityThreshold: 'high' })

        expect(run.runtimeJson).toBeNull()
    })
})
