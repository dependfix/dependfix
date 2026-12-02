import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { expectError, makeEvent, setupMemoryDatabase, teardownMemoryDatabase } from '../../../tests/api-helper'
import scanPreferencesGet from './index.get'
import scanPreferencesPut from './index.put'
import { ensureDatabaseInitialized } from '#server/database'
import { ScanPreference } from '#server/entities/scan-preference'
import type { ScanMode } from '#shared/scan-preference-values'


/** 会话用户可切换（覆盖「A / B 互不可见」的跨用户隔离断言） */
const guardState = vi.hoisted(() => ({ userId: 'u1' }))

vi.mock('#server/utils/guard', () => ({
    requireAuth: vi.fn(async () => ({
        user: { id: guardState.userId, email: `${guardState.userId}@test.dev` },
        session: { user: { id: guardState.userId, email: `${guardState.userId}@test.dev`, role: 'admin' } },
    })),
}))

const call = (handler: (event: never) => unknown, method: string, url: string, body?: unknown) =>
    handler(makeEvent(method, url, body) as never)

interface ScanPreferenceResponse {
    mode: string | null
    severity: string | null
}

describe('scan-preferences API', () => {
    beforeAll(() => {
        setupMemoryDatabase()
    })

    afterAll(() => {
        teardownMemoryDatabase()
    })

    beforeEach(async () => {
        guardState.userId = 'u1'
        const ds = await ensureDatabaseInitialized()
        await ds.getRepository(ScanPreference).clear()
    })

    it('GET 未设置时返回空偏好（null = 未设置）', async () => {
        const res = await call(scanPreferencesGet, 'GET', '/api/scan-preferences') as ScanPreferenceResponse
        expect(res).toEqual({ mode: null, severity: null })
    })

    it('PUT 写入后 GET 读到同一份偏好；单维度更新不影响另一维度', async () => {
        const first = await call(scanPreferencesPut, 'PUT', '/api/scan-preferences', {
            mode: 'fix',
            severity: 'all',
        }) as ScanPreferenceResponse
        expect(first).toEqual({ mode: 'fix', severity: 'all' })

        const second = await call(scanPreferencesPut, 'PUT', '/api/scan-preferences', { severity: 'critical' }) as ScanPreferenceResponse
        expect(second).toEqual({ mode: 'fix', severity: 'critical' })

        const read = await call(scanPreferencesGet, 'GET', '/api/scan-preferences') as ScanPreferenceResponse
        expect(read).toEqual({ mode: 'fix', severity: 'critical' })
    })

    it('PUT null 清除单个维度（回落到上次选择 / 系统兜底）', async () => {
        await call(scanPreferencesPut, 'PUT', '/api/scan-preferences', { mode: 'fix-and-pr', severity: 'all' })
        const cleared = await call(scanPreferencesPut, 'PUT', '/api/scan-preferences', { mode: null }) as ScanPreferenceResponse
        expect(cleared).toEqual({ mode: null, severity: 'all' })

        const clearedAll = await call(scanPreferencesPut, 'PUT', '/api/scan-preferences', {
            mode: null,
            severity: null,
        }) as ScanPreferenceResponse
        expect(clearedAll).toEqual({ mode: null, severity: null })
    })

    it('PUT 非法枚举 / 未知键 / 空 body 均 400 且带机器可读 code', async () => {
        const invalidMode = await expectError(Promise.resolve(
            call(scanPreferencesPut, 'PUT', '/api/scan-preferences', { mode: 'destroy' }),
        ), 400)
        expect(invalidMode.data?.code).toBe('SCAN_PREFERENCE_VALIDATION_FAILED')

        const unknownKey = await expectError(Promise.resolve(call(scanPreferencesPut, 'PUT', '/api/scan-preferences', {
            mode: 'fix',
            userId: 'u2',
        })), 400)
        expect(unknownKey.data?.code).toBe('SCAN_PREFERENCE_VALIDATION_FAILED')

        const emptyBody = await expectError(Promise.resolve(
            call(scanPreferencesPut, 'PUT', '/api/scan-preferences', {}),
        ), 400)
        expect(emptyBody.data?.code).toBe('SCAN_PREFERENCE_VALIDATION_FAILED')

        // 非法请求不落库
        const read = await call(scanPreferencesGet, 'GET', '/api/scan-preferences') as ScanPreferenceResponse
        expect(read).toEqual({ mode: null, severity: null })
    })

    it('跨用户隔离：A 的偏好对 B 不可见，B 的写入不覆盖 A', async () => {
        guardState.userId = 'u1'
        await call(scanPreferencesPut, 'PUT', '/api/scan-preferences', { mode: 'fix', severity: 'medium' })

        guardState.userId = 'u2'
        const bRead = await call(scanPreferencesGet, 'GET', '/api/scan-preferences') as ScanPreferenceResponse
        expect(bRead).toEqual({ mode: null, severity: null })

        await call(scanPreferencesPut, 'PUT', '/api/scan-preferences', { mode: 'fix-and-pr' })

        guardState.userId = 'u1'
        const aRead = await call(scanPreferencesGet, 'GET', '/api/scan-preferences') as ScanPreferenceResponse
        expect(aRead).toEqual({ mode: 'fix', severity: 'medium' })
    })

    it('并发首写：两次 PUT 均成功且只留一行（唯一冲突后重读合并，不产生 500）', async () => {
        const results = await Promise.all([
            call(scanPreferencesPut, 'PUT', '/api/scan-preferences', { mode: 'fix' }),
            call(scanPreferencesPut, 'PUT', '/api/scan-preferences', { severity: 'all' }),
        ]) as ScanPreferenceResponse[]
        // 两侧都必须成功（冲突路径被兜底，而不是 500 / 抛错）
        expect(results).toHaveLength(2)
        const read = await call(scanPreferencesGet, 'GET', '/api/scan-preferences') as ScanPreferenceResponse
        expect(read).toEqual({ mode: 'fix', severity: 'all' })
        const ds = await ensureDatabaseInitialized()
        expect(await ds.getRepository(ScanPreference).count({ where: { userId: 'u1' } })).toBe(1)
    })

    it('GET 过滤库里被手工写入的非法枚举值（按未设置返回）', async () => {
        const ds = await ensureDatabaseInitialized()
        await ds.getRepository(ScanPreference).save(ds.getRepository(ScanPreference).create({
            userId: 'u1',
            mode: 'bogus' as unknown as ScanMode,
            severity: 'all',
        }))
        const read = await call(scanPreferencesGet, 'GET', '/api/scan-preferences') as ScanPreferenceResponse
        expect(read).toEqual({ mode: null, severity: 'all' })
    })

    it('串行两次 PUT 只保留一行（upsert 行为）', async () => {
        await call(scanPreferencesPut, 'PUT', '/api/scan-preferences', { mode: 'fix' })
        await call(scanPreferencesPut, 'PUT', '/api/scan-preferences', { mode: 'report-only' })
        const ds = await ensureDatabaseInitialized()
        const rows = await ds.getRepository(ScanPreference).find({ where: { userId: 'u1' } })
        expect(rows).toHaveLength(1)
        expect(rows[0]?.mode).toBe('report-only')
    })
})
