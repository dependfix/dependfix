import { defineConfig, devices } from '@playwright/test'
import { E2E_FIXTURES_TOKEN, E2E_FIXTURES_TOKEN_HEADER } from './tests/e2e/helpers/fixtures-token'

/**
 * dependfix 平台 e2e 配置（参考 momei 项目模式）。
 *
 * 设计要点：
 * - 服务端使用构建产物 `.output/server/index.mjs`（对齐生产形态；CI 由 build 阶段产出）
 * - 独立端口 + 独立 SQLite 库 + 独立 AUTH_SECRET，隔离开发/测试环境
 * - globalSetup 注册首用户 admin 并保存认证状态（storageState），测试内复用
 * - CI 单 worker 串行（共享同一 SQLite 库，避免并发写冲突）；本地按需并行
 */

const e2eHost = '127.0.0.1'
const e2ePort = 3101
const e2eBaseURL = `http://${e2eHost}:${e2ePort}`
const e2eAuthSecret = 'e2e-test-secret-0123456789abcdef'

/** 测试环境变量：独立数据库 + 固定密钥 + 允许注册（globalSetup 需注册首用户）
 *  NODE_ENV=test：标注当前是测试场景（M22 阶段；M22.4 后 synchronize 默认 opt-in
 *  不再依赖 NODE_ENV；M22 阶段改用 runtimeConfig.e2eFixturesAllowed 作第二门控而非
 *  NODE_ENV=Nitro/esbuild 静态替换 process.env.NODE_ENV 导致表达式折叠失效；
 *  详见 todo.md §M22.6 风险与缓解与 platform.md §3.6 实证）。
 *  NUXT_E2E_FIXTURES_ALLOWED=true：放行 e2e/fixtures 端点（hard requirement：
 *  platform.md §3.6 + security.md §2.1.4；runtimeConfig 绕开 esbuild define）；
 *  不设该 env 时即使 E2E_TEST=true 端点也返回 404
 *  DATABASE_SYNCHRONIZE=true：生产构建默认关闭自动建表，e2e 独立库需显式开启
 *  NUXT_QUEUE_ENABLED=false：强制同步降级——Nuxt runtimeConfig 运行时覆盖只认 NUXT_ 前缀
 * （无前缀 QUEUE_ENABLED 只在构建时烘焙，运行时设置无效——本地 Redis 可达时 auto 会走
 * async 且无 worker 消费导致扫描挂起；该问题在批量扫描首次触发真实执行后才暴露）；
 * CI 无 Redis 时 auto 探测也降级同步；显式 false 保证本地/CI 一致 */
const e2eServerEnv = [
    'NODE_ENV=test',
    'E2E_TEST=true',
    'NUXT_E2E_FIXTURES_ALLOWED=true',
    // fixtures 端点共享令牌（第三道门控；服务端未配置时端点恒 404）
    `NUXT_E2E_FIXTURES_TOKEN=${E2E_FIXTURES_TOKEN}`,
    // 限流放宽与 E2E_TEST 解耦：只有同时开启才放宽（生产误带 E2E_TEST 不再关闭暴力破解防护）
    'E2E_RATE_LIMIT_RELAX=true',
    // 注册默认关闭（安全默认）：e2e globalSetup 需要开放注册以创建测试账号
    'NUXT_REGISTRATION_DISABLED=false',
    'NUXT_PUBLIC_REGISTRATION_DISABLED=false',
    'NUXT_BOOTSTRAP_ADMIN=true',
    // better-auth 显式 baseURL（生产必填；e2e 固定本端口）
    `NUXT_PUBLIC_BETTER_AUTH_URL=${e2eBaseURL}`,
    `HOST=${e2eHost}`,
    `PORT=${e2ePort}`,
    `NUXT_AUTH_SECRET=${e2eAuthSecret}`,
    `NUXT_ENCRYPTION_KEY=e2e-encryption-key-32-bytes!!!`,
    // credential.service.ts 的 getEncryptionKey() 通过 Nuxt runtimeConfig().encryptionKey 读取密钥；
    // e2e 需要在 server 进程环境直接提供 NUXT_ENCRYPTION_KEY（runtimeConfig 默认从该前缀读取）
    // 否则任何凭据加密/解密请求会抛 500
    `DATABASE_PATH=data/e2e.sqlite`,
    'DATABASE_SYNCHRONIZE=true',
    'NUXT_QUEUE_ENABLED=false',
    'BACKUP_SKIP=true', // e2e 测试无需创建启动备份（测试库是临时的，备份无意义且累积磁盘）
    // 第三方登录可用性钉死为 false：`githubAvailable` 等是**构建期**布尔，构建机若存在
    // `.env` 凭据会被烘焙进产物，让「未配置凭据时第三方登录区隐藏」用例在本地必红
    // （CI 干净检出无此问题）。运行时 `NUXT_PUBLIC_*` 覆盖把断言前提固定下来。
    'NUXT_PUBLIC_GITHUB_AVAILABLE=false',
    'NUXT_PUBLIC_GOOGLE_AVAILABLE=false',
    'NUXT_PUBLIC_OIDC_AVAILABLE=false',
    // 沙箱 e2e（gated）：仅在显式提供镜像时透传，避免空串覆盖 SandboxExecutor 默认镜像
    ...(process.env.SANDBOX_IMAGE ? [`SANDBOX_IMAGE=${process.env.SANDBOX_IMAGE}`] : []),
].join(' ')

/** CI 强制串行（共享 SQLite 库）；本地默认并行 */
const workers = process.env.CI ? 1 : undefined

export default defineConfig({
    testDir: './tests/e2e',
    globalSetup: './tests/e2e/global-setup.ts',
    fullyParallel: false,
    forbidOnly: !!process.env.CI,
    retries: process.env.CI ? 2 : 1,
    timeout: process.env.CI ? 180000 : 120000,
    workers,
    reporter: process.env.CI
        ? [['github'], ['list'], ['blob', { outputDir: 'test-results/blob-report' }]]
        : [['html', { open: 'never' }], ['list']],
    use: {
        baseURL: e2eBaseURL,
        trace: 'on-first-retry',
        // 所有测试请求携带 fixtures 令牌（含 page.request / request fixture）；
        // 手工 browser.newContext 的 global-setup 另行显式注入（见 tests/e2e/global-setup.ts）
        extraHTTPHeaders: { [E2E_FIXTURES_TOKEN_HEADER]: E2E_FIXTURES_TOKEN },
    },
    projects: [
        {
            name: 'chromium',
            use: { ...devices['Desktop Chrome'] },
        },
    ],
    webServer: {
        command: `pnpm exec cross-env ${e2eServerEnv} node .output/server/index.mjs`,
        url: e2eBaseURL,
        // 强制新进程（不复用）：runtimeConfig 覆盖 env（NUXT_QUEUE_ENABLED 等）只在进程启动时读取，
        // 复用残留进程会导致 env 变更不生效（e2e 批量扫描暴露：旧无前缀 QUEUE_ENABLED 烘焙 auto + 本地 Redis → async 挂起）
        reuseExistingServer: false,
        timeout: 600000,
    },
})
