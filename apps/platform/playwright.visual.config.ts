import { fileURLToPath } from 'node:url'
import { defineConfig, devices } from '@playwright/test'
import { E2E_FIXTURES_TOKEN, E2E_FIXTURES_TOKEN_HEADER } from './tests/e2e/helpers/fixtures-token'

/**
 * 字体确定性：CI（ubuntu-latest + Playwright install-deps）只有 WenQuanYi Zen Hei，
 * 本地容器若装 Noto CJK，`html lang` 会优先选 Noto，导致同基线两边渲染不同。
 * 视觉套件进程统一拒绝 Noto CJK，保证本地与 CI 落到同一字体。
 */
const visualFontConfig = fileURLToPath(new URL('./tests/visual/fontconfig.conf', import.meta.url))
if (!process.env.FONTCONFIG_FILE || process.env.CI) {
    process.env.FONTCONFIG_FILE = visualFontConfig
} else if (process.env.FONTCONFIG_FILE !== visualFontConfig) {
    console.warn(`[visual] FONTCONFIG_FILE 已被预设为 ${process.env.FONTCONFIG_FILE}，视觉基线字体可能与 CI 不一致`)
}

/**
 * dependfix 平台视觉回归（截图识别层）独立配置。
 *
 * 与 `playwright.config.ts`（e2e 功能层）**完全隔离**：独立 testDir / 端口 / SQLite 库 /
 * 认证状态目录，不并入 `pnpm test:e2e` 的 `testMatch` 与断言语义。
 *
 * 环境固定、阈值口径、维护协议与覆盖边界以 [测试规范 §6.7](../../docs/standards/testing.md)（`视觉回归`）
 * 为唯一权威；`tests/visual/README.md` 记录读基线须知（M31 已裁定差异 / 已知盲区）。
 *
 * 服务端复用 e2e 的构建产物（`.output/server/index.mjs`）→ **取证 / 更新基线前必须先 build**，
 * 否则比对的是过期产物（可假绿）。
 */

const visualHost = '127.0.0.1'
const visualPort = 3102
const visualBaseURL = `http://${visualHost}:${visualPort}`

/** 与 playwright.config.ts 的 e2eServerEnv 同源，差异仅端口与库文件：视觉库独立，
 *  避免 e2e 累积数据（repos-crud 等用例会留下记录）污染基线。上游调整该 env 时须同步此处。 */
const visualServerEnv = [
    'NODE_ENV=test',
    'E2E_TEST=true',
    'NUXT_E2E_FIXTURES_ALLOWED=true',
    // fixtures 端点共享令牌（第三道门控；服务端未配置时端点恒 404）
    `NUXT_E2E_FIXTURES_TOKEN=${E2E_FIXTURES_TOKEN}`,
    // 限流放宽与 E2E_TEST 解耦（同 e2e 配置）
    'E2E_RATE_LIMIT_RELAX=true',
    // 注册默认关闭（安全默认）：视觉 globalSetup 需要开放注册以创建 admin
    'NUXT_REGISTRATION_DISABLED=false',
    'NUXT_PUBLIC_REGISTRATION_DISABLED=false',
    'NUXT_BOOTSTRAP_ADMIN=true',
    // better-auth 显式 baseURL（生产必填；视觉回归固定本端口 3102）
    `NUXT_PUBLIC_BETTER_AUTH_URL=${visualBaseURL}`,
    `HOST=${visualHost}`,
    `PORT=${visualPort}`,
    'NUXT_AUTH_SECRET=e2e-test-secret-0123456789abcdef',
    'NUXT_ENCRYPTION_KEY=e2e-encryption-key-32-bytes!!!',
    'DATABASE_PATH=data/visual.sqlite',
    'DATABASE_SYNCHRONIZE=true',
    'NUXT_QUEUE_ENABLED=false',
    'BACKUP_SKIP=true',
    // 登录页第三方登录区：视觉环境用 public 可用性布尔模拟「凭据已配置」状态，
    // 覆盖品牌图标与描边按钮形态（真实 OAuth 凭据不入测试环境；provider 服务端未启用，
    // 本套件只截图 + 断言渲染，不点击登录按钮）。
    'NUXT_PUBLIC_GITHUB_AVAILABLE=true',
    'NUXT_PUBLIC_GOOGLE_AVAILABLE=true',
].join(' ')

export default defineConfig({
    testDir: './tests/visual',
    globalSetup: './tests/visual/global-setup.ts',
    fullyParallel: false,
    forbidOnly: !!process.env.CI,
    /* 截图层不做重试：不稳定即失败并归因，不用重试掩盖抖动 */
    retries: 0,
    workers: 1,
    timeout: 60000,
    expect: {
        toHaveScreenshot: {
            animations: 'disabled',
            caret: 'hide',
            /* 双轴口径（见 docs/standards/testing.md §6.7「阈值口径」）：
               - threshold 0.1：pixelmatch 的 maxDelta = 35215 × threshold²（0.1 → 352），可检出
                 「同明度色相 / 灰度替换」类实底色变（实测 neutral 实底 → 主色的色对 delta ≈ 1084，
                 0.2 档的 1409 会判为同色 → 整块按钮色变逃逸）。抗噪由 Playwright 的
                 `includeAA: false` 承担（抗锯齿像素经邻域判定后不参与计数），故此处收紧不会放大抖动。
               - maxDiffPixels 100：色差轴之外的第二个盲区轴。实测「少面积 × 高色差」变更
                 （开关拇指 164 px，远超色阈值）会被 200 的面积预算吞掉；降至 100 后可检出。
               两个数值的测量与前后对照取证记录见 docs/standards/testing.md §6.7。 */
            maxDiffPixels: 100,
            threshold: 0.1,
            scale: 'css',
        },
    },
    reporter: process.env.CI
        ? [['github'], ['list'], ['blob', { outputDir: 'test-results/visual-blob' }]]
        : [['html', { open: 'never', outputFolder: 'playwright-report/visual' }], ['list']],
    /* 基线快照随仓库提交（可在 PR 中 review 差异）；失败产物 -actual / -diff 落于 outputDir */
    snapshotPathTemplate: 'tests/visual/__screenshots__/{testFilePath}/{arg}{ext}',
    outputDir: 'test-results/visual',
    use: {
        baseURL: visualBaseURL,
        storageState: 'tests/visual/.auth/admin.json',
        trace: 'off',
        screenshot: 'off',
        video: 'off',
        // 所有测试请求携带 fixtures 令牌（含 request fixture）；手工 browser.newContext 另行注入
        extraHTTPHeaders: { [E2E_FIXTURES_TOKEN_HEADER]: E2E_FIXTURES_TOKEN },
    },
    projects: [
        {
            name: 'chromium-visual',
            use: {
                ...devices['Desktop Chrome'],
                viewport: { width: 1440, height: 900 },
                deviceScaleFactor: 1,
                locale: 'zh-CN',
                timezoneId: 'Asia/Shanghai',
                colorScheme: 'light',
                reducedMotion: 'reduce',
            },
        },
    ],
    webServer: {
        /* 强制新进程（不复用）：与 e2e 一致，env 只在进程启动时读取 */
        command: `pnpm exec cross-env ${visualServerEnv} node .output/server/index.mjs`,
        url: visualBaseURL,
        reuseExistingServer: false,
        timeout: 600000,
    },
})
