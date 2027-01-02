# 技术栈详解

本项目技术选型与 [momei](https://github.com/CaoMeiYouRen/momei) 对齐，优先复用已验证的成熟方案。

## 运行时

| 组件 | 版本要求 | 说明 |
|------|---------|------|
| Node.js | ^22.24.0 \|\| ^24.24.0 \|\| ^26.15.0 | 运行环境（2026-12-07 [Node.js 安全公告](https://nodejs.org/en/blog/vulnerability/december-2026-security-releases)基线；20.x 已 EOL，不再接收补丁） |
| pnpm | 最新稳定版 | 包管理器 + workspace monorepo |

> 本地开发与校验需 Node 满足上述范围（低于范围时 `scripts/check-node-engines.test.mjs` 会失败）；CI 工作流与 `action.yml` 当前固定 Node 26.15.0。

## Monorepo 结构

采用 `packages/<name>` 命名规范（npm 包名带 `@dependfix/` scope）：

| 子包 | npm 名 | 类型 | 构建 |
|------|--------|------|------|
| packages/core | `@dependfix/core` | 内部库 | tsdown |
| packages/cli | `dependfix` | CLI（unscoped） | tsdown |
| packages/github | `@dependfix/github` | 内部库 | tsdown |
| packages/action | `@dependfix/action` | Action | tsdown |
| packages/mcp | `@dependfix/mcp` | MCP Server | tsdown |
| apps/platform | — | Nuxt 应用 | Nuxt 构建 |

> 命名规范：CLI / 可执行入口使用 unscoped 名称，内部库使用 `@dependfix/*` scope。

## 全栈平台（apps/platform）

### 核心框架

> 版本以 [`apps/platform/package.json`](https://github.com/dependfix/dependfix/blob/master/apps/platform/package.json) 为准：本表只声明依赖与用途，不写具体版本号（避免依赖升级后与本表漂移）；模块类依赖的接线位置为 `apps/platform/nuxt.config.ts` 的 `modules`。

| 依赖 | 用途 |
|------|------|
| nuxt | 全栈框架 |
| vue | UI 框架 |
| vue-router | 路由 |
| caomei-ui | UI 组件库（自建；精确锁定版本，升级史：2026-09-29 完成 PrimeVue 4 迁移，2026-10-01 升级至 0.5.0，2026-10-11 升级至 0.6.0（10-12 完成回归），2026-10-25 升级至 0.7.0，2026-10-31 升级至 1.0.0-rc.1（`next` 通道），2026-11-08 升级至 1.0.0，2026-11-16 dependabot 升级至 1.2.0，2026-11-22 手动升级至 1.4.0，2026-12-05 手动升级至 1.6.0（1.5.0 + 1.6.0 合并验证；1.0.0-rc.1 实证见 [§15.16](../design/governance/caomei-ui-migration-upgrades.md#_15-16-caomei-ui-1-0-0-rc-1-升级实证-2026-10-31)，1.4.0 实证见 [§15.18](../design/governance/caomei-ui-migration-upgrades.md#_15-18-caomei-ui-1-4-0-升级实证-2026-11-22)，1.6.0 实证见 [§15.19](../design/governance/caomei-ui-migration-upgrades.md#_15-19-caomei-ui-1-6-0-升级实证-2026-12-06)），2026-12-12 手动升级至 1.7.0（实证见 [§15.20](../design/governance/caomei-ui-migration-upgrades.md#_15-20-caomei-ui-1-7-0-升级实证-2026-12-12)），2026-12-19 手动升级至 1.8.0（实证见 [§15.21](../design/governance/caomei-ui-migration-upgrades.md#_15-21-caomei-ui-1-8-0-升级实证-2026-12-19)），2026-12-26 手动升级至 1.9.1（实证见 [§15.22](../design/governance/caomei-ui-migration-upgrades.md#_15-22-caomei-ui-1-9-1-升级实证-2026-12-26)），2027-01-02 手动升级至 1.9.2（实证见 [§15.23](../design/governance/caomei-ui-migration-upgrades.md#_15-23-caomei-ui-1-9-2-升级实证-2027-01-02)）） |
| @lucide/vue | 图标组件（经 `CaomeiIcon` 传入） |
| @nuxtjs/i18n | 国际化 |

> **Nuxt 4.6 起 tsconfig 拆分**：`.nuxt/tsconfig.json` 拆为 app / server / shared / node 多份，主文件 `exclude` 含 `../server/**/*`；手工 tsconfig 必须显式覆盖 `exclude`（保留 `node_modules` / `dist` / `.data` / `localeDetector`）并同步 eslint 注释，否则 server 深层文件退出 type-aware lint 而 `nuxt typecheck` 仍绿。验证跑 `pnpm run lint:check`。

> **node project 已纳入平台 typecheck**：`nuxt typecheck` 只查主 project，平台以 `tsconfig.node.json`（仅覆盖 `experimentalDecorators`，**不**覆盖 `include` / `exclude`，继承生成值并按 `.nuxt/` 目录解析）单独跑 `vue-tsc`，覆盖 `nuxt.config.ts` / `modules/**`；验证命令为 `pnpm --filter @dependfix/platform typecheck`。

> **模板属性值不直写含 `//` 的字面量**：vue-tsc 3.3.14 引入的模板代码生成回归（[vuejs/language-tools#6322](https://github.com/vuejs/language-tools/issues/6322)，状态以 issue 为准）会让组件 prop 内的字面 URL 使 v-model 目标被误判为 ref，报 `TS2339 Property 'value' does not exist`（旧版本因逐条 `@ts-ignore` 掩盖未暴露）。URL 等含 `//` 的文本放脚本常量后以 `:placeholder` / `:href` 绑定。

### 认证

| 依赖 | 用途 |
|------|------|
| better-auth | 认证核心（SSO / 第三方登录经 `better-auth/plugins` 的 `genericOAuth` 提供，见 `apps/platform/server/utils/auth.ts`） |

#### better-auth × Nuxt 集成要点

- **SSR 会话必须用 request-scoped client**：`authClient.getSession()` 在 SSR 不转发 cookie 且无 baseURL；per-request `fetchOptions.baseURL` 不走 `withPath` 补 `/api/auth`（请求落 `/get-session` 404）→ SSR 分支必须 `createAuthClient({ baseURL: useRequestURL().origin, fetchOptions: { headers: useRequestHeaders(['cookie']) } })`（官方 Approach B；案例 `apps/platform/app/composables/use-session.ts`）。
- **原生端点优先**：用户管理/个人界面优先用 better-auth 原生端点（`authClient.*` / `authClient.admin.*`，路由 `/api/auth/*` 透传），**仅当 better-auth 无法完成任务时才自定义 API**——自建 `/api/me/*`、`/api/users/*` 代理是冗余（momei 项目实践 + 用户指令）。
- **middleware 读取 useAsyncData 必须 await 数据就绪**：同步读 `session.value` 在 SSR 首屏恒为 undefined → 全部受保护页面误跳 /login；async middleware + `watch(isPending)` 等待。
- **admin 插件自定义角色需同时配置服务端 roles 与客户端类型面**：服务端 `admin({ roles: {三角色} })` 后，客户端 `adminClient()` 类型面仍为 user/admin（`InferAdminRolesFromOption` 默认）→ setRole 传三角色需类型窄化断言（运行时由服务端校验兜底）。

### 数据库与 ORM

| 依赖 | 用途 |
|------|------|
| typeorm | ORM 框架 |
| reflect-metadata | TypeORM 装饰器依赖 |
| better-sqlite3 | SQLite（开发/测试） |
| pg | PostgreSQL（生产） |
| mysql2 | MySQL（生产备选） |

### 任务队列

| 依赖 | 用途 |
|------|------|
| bullmq | 任务队列 |
| ioredis | Redis 客户端 |

### 工具

| 依赖 | 用途 |
|------|------|
| zod | 数据校验 |
| lodash-es | 工具函数 |
| winston / winston-daily-rotate-file | 进程级结构化日志（控制台 + 本地文件按日轮转；见 [平台日志通道设计](../design/governance/platform-logging.md)） |
| nodemailer | 邮件发送 |
| @sentry/nuxt | 可观测性（错误 / 性能 / 关键生命周期事件；DSN 为空即关闭，见 [平台可观测性设计](../design/governance/platform-observability.md)） |

> 本表只列当前实际使用（`apps/platform/package.json` / `nuxt.config.ts` / 源码 import 可追溯）的依赖；曾列入但在 `apps/platform`（`package.json` / `nuxt.config.ts` / 源码）无引用的条目已移除——Sentry 已接入（官方 SaaS，`SENTRY_DSN` 为空即关闭；规划来源见 [第三方可观测性评估](../research/2026-10-27-third-party-observability-evaluation.md)）；表中 winston 行对应的平台 logger 已完成接线（进程级日志通道，见 [平台日志通道设计](../design/governance/platform-logging.md)）；Axiom 远程日志聚合已接入（配置闸门 + 自建 fetch 发送器、默认关闭、未配置零出网，见 [Axiom 远程日志聚合设计](../design/governance/axiom-remote-logging-m79.md)）。PWA / VueUse / dayjs / class-validator / dompurify 等未采用（页面渲染依赖 Vue 模板默认转义，无 `v-html` 使用面）。

## 库（packages/*）

### 构建与测试

| 工具 | 用途 |
|------|------|
| tsdown | TypeScript 库打包（Rolldown 驱动） |
| vitest | 单元测试 / 集成测试 |
| playwright | E2E 测试 |
| tsc --noEmit | 类型检查 |

### 代码质量

| 工具 | 配置 |
|------|------|
| eslint | `eslint-config-cmyr` |
| stylelint | `stylelint-config-cmyr` |
| commitlint | `commitlint-config-cmyr` |
| lint-staged | 暂存区自动 lint |
| husky | Git hooks 管理 |

### 版本管理

| 工具 | 用途 |
|------|------|
| 自研 release 脚本（`scripts/release-*.mjs`） | 子包独立版本管理 + npm 发布（`release:plan` git log 推导 bump / `release:version` 版本提升 / `release:publish` 发布，见[发布管线设计](../design/governance/release-pipeline.md)） |
| conventional-changelog + conventional-changelog-cmyr-config | CHANGELOG 生成（`pnpm changelog`，momei 同款格式） |
| commitizen + cz-conventional-changelog-cmyr | 交互式提交 |

> 仓库级脚本（发布链路 / 文档检查 / AI 治理）完整清单与调用方式见 [scripts/README.md](https://github.com/dependfix/dependfix/blob/master/scripts/README.md)。

### 发布策略

根包（`dependfix-monorepo`）是 pnpm workspace 壳，不交付任何产物，不参与版本发布。

子包（`@dependfix/core`、`dependfix` 等发布包）通过自研 release 脚本独立发版（双模式：A 本地手动提升 + B CI 定时自动，见[发布管线设计](../design/governance/release-pipeline.md)）：

| 动作 | 命令 |
|------|------|
| 生成发布计划（git log 推导 bump） | `pnpm release:plan`（产出 `release-plan.md`，人工 review/修正） |
| 消费计划并 bump 版本（含依赖传导） | `pnpm release:version`（`--dry-run` 预览 / `--force` 跳过干净检查） |
| 生成 CHANGELOG（根级 + 包级） | `pnpm changelog` |
| 发布到 npm（按 publishOrder + 打 tag） | `pnpm release:publish`（CI 中 OIDC 免 token 认证；`--dry-run` 预览） |

版本号各自独立，`@dependfix/core` 升级时通过自研依赖传导闭包自动 bump 依赖方（`@dependfix/engine` / `dependfix` / `@dependfix/mcp`）并重发：非根依赖方按 `updateInternalDependencies: "patch"` 语义 patch 跟随；主交付物 `dependfix` 额外跟随本轮所有发布包的最高 bump（根 CHANGELOG / GitHub Release 版本锚，见[发布管线设计 §4.1](../design/governance/release-pipeline.md#_4-1-依赖传导-替代-changeset-updateinternaldependencies-patch)）。依赖范围为 `workspace:*`，pnpm publish 时自动替换为实际版本。

### 工具链事实（训练数据易过时）

- **pnpm overrides 写入位置**：pnpm v11 起 `overrides` 迁移到 `pnpm-workspace.yaml`。检测文件存在性：存在则写 workspace yaml，否则写 `package.json#pnpm.overrides`（比版本号判断稳健）。
- **pnpm overrides 版本化 key**：多版本共存时分别覆盖——`"pkg@精确版本": "^target"`（精确）、`"pkg@大版本": "^target"`（major）、`"pkg@范围": "^target"`（range）三种 selector。**只覆盖与 target 同 major 且低于目标的实例**（跨 major 会破坏子工作区且根验证无法覆盖）；同包多告警取 recommendedVersion 最高者。
- **发布工具链**：npm OIDC trusted publishing 需 npm CLI >= 11.5.1 + Node >= 22.14，**初始版本无法用 OIDC 发布**（npm/cli#8544）；pnpm v11 publish 原生实现不走 npm CLI；release:publish 底层为 `pnpm publish`（自动替换 `workspace:*`）；"已发布"判定用 Node fetch 直连 registry（npm view 在 Windows 下 10s 超时必失效，教训见[经验归档 §三十二](../design/governance/experience-archive.md)）；conventional-changelog 8.x 与旧式 preset（Handlebars 模板）**不兼容**需锁版本，`transformCommit` 必须组合 `defaultCommitTransform`；CHANGELOG 版本标题日期用 HEAD commit 的 **UTC** 日期保证 CI 重跑幂等；GitHub Actions 中 GITHUB_TOKEN 的 push 不触发其他 workflow（防递归），runner 默认无 git 身份需显式配置。
- **0.x 版本语义**：0.x 即"开发期不稳定"；npm 默认不安装 prerelease 版本会阻碍预览（npx 拿不到）。预览期直接发 latest + GitHub Release 标 pre-release，稳定信号来自 1.0.0。
- **Windows 行尾纪律**：避免用 PowerShell `Set-Content` 批量改文件（引入 CRLF 噪音）；用 .NET `ReadAllText/WriteAllText`（UTF8 no BOM）保持 LF；改后立即 `git diff` 检查行尾。

## 文档站（docs/）

| 工具 | 用途 |
|------|------|
| vitepress | 文档站点生成 |
| 内置 i18n | 多语言文档 |
| 本地搜索 | 离线全文搜索 |

## AI 基建（从 momei 复用）

以下规范和方法论从 momei 项目继承：

| 规范 | 来源 | 说明 |
|------|------|------|
| PDTFC+ 工作流 | `docs/standards/ai-collaboration.md` | Plan → Do → Audit → Validate → Test → Finish |
| 搜索优先原则 | `docs/standards/ai-collaboration.md` | 修复失败 ≥ 2 次时先搜索外部信息 |
| 验证矩阵 | `docs/standards/ai-collaboration.md` | V0(范围) → V1(lint) → V2(测试) → V3(E2E) → V4(性能) → RG(审查) |
| 质量门 | `AGENTS.md` | lint + typecheck + build + test + code-review |
| 文档标准 | `docs/standards/documentation.md` | 单 H1、无跳级标题、Mermaid 图表、VitePress 容器 |
| 安全红线 | `docs/standards/security.md` | 不修改 .env、不硬编码密钥、推送前确认 |

> 详细规范内容参见 momei 项目 `docs/standards/` 目录，本项目文档继承相同约定。
