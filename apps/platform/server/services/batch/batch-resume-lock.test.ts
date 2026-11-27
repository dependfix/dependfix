import { describe, expect, it } from 'vitest'
import { listBatchResumeLocks, releaseBatchResumeLock, tryAcquireBatchResumeLock } from './batch-resume-lock'

describe('batch-resume-lock', () => {
    it('同一批次第二次获取失败，释放后可再次获取', () => {
        expect(tryAcquireBatchResumeLock('batch-a')).toBe(true)
        expect(tryAcquireBatchResumeLock('batch-a')).toBe(false)
        expect(listBatchResumeLocks()).toContain('batch-a')

        releaseBatchResumeLock('batch-a')
        expect(tryAcquireBatchResumeLock('batch-a')).toBe(true)
        releaseBatchResumeLock('batch-a')
    })

    it('不同批次互不影响', () => {
        expect(tryAcquireBatchResumeLock('batch-b')).toBe(true)
        expect(tryAcquireBatchResumeLock('batch-c')).toBe(true)
        releaseBatchResumeLock('batch-b')
        releaseBatchResumeLock('batch-c')
        expect(listBatchResumeLocks()).not.toContain('batch-b')
    })

    it('释放未持有的批次无副作用（幂等）', () => {
        expect(() => releaseBatchResumeLock('never-held')).not.toThrow()
        expect(listBatchResumeLocks()).not.toContain('never-held')
    })
})
