import { describe, expect, it } from 'vitest'
import { isUniqueViolation } from './unique-violation'

describe('isUniqueViolation', () => {
    it.each([
        ['SQLite code', { code: 'SQLITE_CONSTRAINT_UNIQUE' }],
        ['PostgreSQL SQLSTATE', { code: '23505' }],
        ['MySQL code', { code: 'ER_DUP_ENTRY' }],
        ['MySQL errno', { errno: 1062 }],
        ['TypeORM driverError 包装', { driverError: { code: 'SQLITE_CONSTRAINT_UNIQUE' } }],
        ['message 兜底', { message: 'UNIQUE constraint failed: scan_preference.user_id' }],
    ])('识别 %s', (_label, error) => {
        expect(isUniqueViolation(error)).toBe(true)
    })

    it.each([
        ['普通错误', new Error('boom')],
        ['其他 SQL 错误', { code: 'SQLITE_ERROR', message: 'no such table' }],
        ['非对象字符串', 'boom'],
        ['null', null],
        ['undefined', undefined],
        ['空对象', {}],
    ])('不误判 %s', (_label, error) => {
        expect(isUniqueViolation(error)).toBe(false)
    })
})
