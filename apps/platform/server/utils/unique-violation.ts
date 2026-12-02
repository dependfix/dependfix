/**
 * 唯一约束冲突判定（跨数据库方言）。
 *
 * 用途：upsert 类端点（每用户单行偏好等）在「读 → 写」窗口内被并发请求抢先插入时，
 * 唯一索引会拒绝第二条 INSERT；捕获后重读合并再写，避免把良性并发暴露成 500。
 *
 * 覆盖形态：
 * - SQLite（better-sqlite3）：`code = SQLITE_CONSTRAINT_UNIQUE`，message 含 `UNIQUE constraint failed`
 * - PostgreSQL：SQLSTATE `23505`
 * - MySQL / MariaDB：`code = ER_DUP_ENTRY`，`errno = 1062`
 * TypeORM 把驱动原始错误挂在 `driverError`，故两处都取。
 */
export const isUniqueViolation = (error: unknown): boolean => {
    // 通用工具守卫：非对象（null / undefined / 原始值）只按字符串形态兜底，不做属性访问
    if (typeof error !== 'object' || error === null) {
        return /UNIQUE constraint failed/i.test(String(error))
    }
    const err = error as {
        code?: string
        errno?: number
        message?: string
        driverError?: { code?: string, errno?: number, message?: string }
    }
    const code = err.driverError?.code ?? err.code
    const errno = err.driverError?.errno ?? err.errno
    const message = String(err.driverError?.message ?? err.message ?? '')
    return code === 'SQLITE_CONSTRAINT_UNIQUE'
        || code === '23505'
        || code === 'ER_DUP_ENTRY'
        || errno === 1062
        || /UNIQUE constraint failed/i.test(message)
}
