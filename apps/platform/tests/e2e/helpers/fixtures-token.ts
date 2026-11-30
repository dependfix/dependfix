/**
 * e2e fixtures 令牌（测试侧单一来源）。
 *
 * 服务端经 `NUXT_E2E_FIXTURES_TOKEN` 注入同名值，playwright 配置与 global-setup
 * 从这里导出，避免两处字面量漂移。该令牌只在测试进程与测试服务器之间共享，
 * 不进入生产部署（生产未设置时 fixtures 端点恒 404）。
 */
export const E2E_FIXTURES_TOKEN = 'e2e-fixtures-token-0123456789abcdef'

/** 与 `server/utils/e2e-fixtures-guard.ts` 保持一致的请求头名。 */
export const E2E_FIXTURES_TOKEN_HEADER = 'x-e2e-fixtures-token'
