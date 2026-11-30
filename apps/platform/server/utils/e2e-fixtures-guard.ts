/**
 * e2e fixtures 端点访问闸门（纵深防御）。
 *
 * 背景：`/api/e2e/fixtures` 无用户会话鉴权（e2e 造数需要），只能依赖运行时开关。
 * 早期仅 `E2E_TEST + e2eFixturesAllowed` 两道门控，任一环境变量误配即暴露「无鉴权数据注入 / 删除」。
 * 本闸门增加第三道共享令牌：值经 `NUXT_E2E_FIXTURES_TOKEN` 注入，由 playwright 配置与测试侧
 * 同源读取，生产部署未设置时端点恒 404（fail-closed）。
 *
 * 语义：
 * - 开关未开启 / 未配置令牌 → 404（不暴露端点存在性）
 * - 令牌缺失或不匹配 → 401（常量时间比较，避免计时侧信道）
 */
import { timingSafeEqual } from 'node:crypto'
import { createError, type H3Event } from 'h3'

/** 令牌请求头名称（测试侧与 fixtures 端点共用同一常量值）。 */
export const E2E_FIXTURES_TOKEN_HEADER = 'x-e2e-fixtures-token'

export interface E2eFixturesRuntimeConfig {
    e2eFixturesAllowed?: boolean
    e2eFixturesToken?: string
}

/**
 * 校验 e2e fixtures 请求是否放行；不满足时抛出 h3 错误。
 *
 * @param event h3 事件（读取请求头）
 * @param config 运行时配置（`e2eFixturesAllowed` / `e2eFixturesToken`）
 */
export const assertE2eFixturesAccess = (event: H3Event, config: E2eFixturesRuntimeConfig): void => {
    if (process.env.E2E_TEST !== 'true' || !config.e2eFixturesAllowed || !config.e2eFixturesToken) {
        throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    }

    const provided = event.headers.get(E2E_FIXTURES_TOKEN_HEADER) ?? ''
    const expected = config.e2eFixturesToken
    const providedBuffer = Buffer.from(provided, 'utf8')
    const expectedBuffer = Buffer.from(expected, 'utf8')
    if (providedBuffer.length !== expectedBuffer.length || !timingSafeEqual(providedBuffer, expectedBuffer)) {
        throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
    }
}
