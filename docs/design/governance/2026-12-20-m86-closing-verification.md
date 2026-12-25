# M86 收尾验证记录（E1 / E2 / rootless / Node engines，2026-12-20）

> **状态**：M86 小阶段执行与归档记录（2026-12-21 归档）；M86.1 自动化搜索冒烟完成、n=1 人工测试 blocked；M86.2 本地 lint 对照完成、平台回执 deferred；M86.3 真实 rootless 验证 blocked（环境不具备）；M86.4 Node engines 边界与 CI 声明核验完成（本机 Node 26.13.1 按设计失败）。未闭环外部项按 blocked / deferred 保留，不写成完成；后续归属见 [M86 归档分片](../../plan/archive/todo-archive-phases-m86.md) 与 [M87 归档分片](../../plan/archive/todo-archive-phases-m87.md)。
>
> **范围**：按 [M86 归档分片](../../plan/archive/todo-archive-phases-m86.md) 与用户 2026-12-20 授权，仅收口 E1 / E2 / 真实 rootless / 本机与 CI Node 版本及 `check-node-engines` 环境核验；不扩展 backlog 其他候选、不改平台运行时 / 镜像 / 外部配置、不关闭 issue #331。

## 1. M86.1 E1：docs:dev 搜索冒烟与 n=1 人工验收

### 1.1 发现与修复

- **缺陷**：`docs/.vitepress/config.ts` 原先把 `search: { provider: 'local' }` 写在 `locales.root.themeConfig` / `locales['en-US'].themeConfig` 内；VitePress 1.6.4 的本地搜索插件只读取顶层 `site.themeConfig.search?.provider`，导致 `__VP_LOCAL_SEARCH__` 为 false、搜索框完全不渲染。
- **结果范围**：启用本地搜索后，默认索引覆盖全部 docs（含 `plan/design/standards/research` 内部文档），四个验收查询的前 3 条被归档/设计稿占据，未命中用户任务页。
- **修复**（独立提交 `5c49c5bf`）：
  - 将 `search.provider: 'local'` 移到顶层 `themeConfig`，两个 locale 通过浅合并继承。
  - 通过受支持的 `search.options._render` 跳过 `plan/`、`design/`、`standards/`、`research/`（含 `i18n/en-US/...` 与 `en-US/...` 形态）的索引；用户文档（`guide/`、`reference/`、`troubleshooting/`、`project/`、`development/` 等）保留；保留 frontmatter `search: false` 语义。
  - 新增 `scripts/docs/check-local-search-config.test.mjs`（2 passed）锁定顶层配置与过滤语义。
- **独立审查**：`artifacts/review-gate/2026-12-20-issue-331-search.md`（Pass，0 blocker / 0 warning）。

### 1.2 自动化搜索冒烟结果（真实浏览器）

- 环境：本地 `vitepress dev`（`http://127.0.0.1:5200`）+ Playwright 1.66.0 Chromium（headless）；首页加载后点击 `.DocSearch-Button` 打开本地搜索框并逐查询采集。
- 证据工件：`artifacts/docs-search-smoke-2026-12-20.json`（`allPassed: true`，`consoleErrors: []`）。
- 读取方式说明：VitePress dev 首次打开搜索结果需要等待约 5s 加载本地搜索索引（`/@localSearchIndex` → `/@localSearchIndexroot`），脚本等待结果可见后采集。

| 查询 | 对应页面 | 前 3 条结果（页面） | 命中 |
| :-- | :-- | :-- | :--: |
| `403` | `/guide/token-configuration` | `/guide/api-v1#_1-认证`、`/guide/cli#失败与修复`、`/guide/token-configuration#token-配置` | ✅ |
| `OOM` | `/troubleshooting/verification` | `/troubleshooting/verification#安装超时-oom-环境受限`、`/guide/tech-stack#数据库与-orm`、`/guide/deployment#资源规格` | ✅ |
| `lockfile` | `/guide/report-only` | `/project/#工作方式`、`/project/#项目定位`、`/guide/report-only#为什么` | ✅ |
| `token` | `/guide/token-configuration` | `/guide/token-configuration#验证-token-权限`、`/guide/token-configuration#token-配置`、`/guide/configuration#github-认证-token-权限映射` | ✅ |

- 构建产物校验：`docs/.vitepress/dist/assets/chunks/@localSearchIndexroot`（34 页）与 `@localSearchIndexen-US`（9 页）均不含 `plan/design/standards/research` 页面；`VPLocalSearchBox` 资源存在；`pnpm run gates:docs` 23 项通过。
- 覆盖边界：仅实测 zh-CN 四个查询；en-US 索引存在且仅含用户文档，但未单独做 UI 点击冒烟。

### 1.3 n=1 人工可用性测试（2026-12-22 用户裁定按 n=1 验收；夹具与自动预检完成，待人工受试者）

- **2026-12-22 更新**：用户裁定 issue #331 **按 n=1 验收**（不走豁免）；已完成公开 fixture（`CaoMeiYouRen/caomei-auth`）、只读 token 边界、受试者步骤与 Node 26.15.0 下的 `npx dependfix report-only` 自动化预检（默认与 `--max-alerts-per-repository 50` 两次 exit 0）；真实受试者步骤仍待人工执行，issue #331 保持 open。详见 [issue #331 n=1 验收准备记录](./2026-12-22-issue-331-n1-acceptance.md)；证据 `artifacts/n1-acceptance/2026-12-22/`（gitignored，无 token）。
- **当时状态（2026-12-20）**：未执行（automation 不能替代人工受试者）。
- **原因（2026-12-20 当时状态）**：当前自动化会话没有 1 名未使用过 dependfix 的受试者，也没有干净环境人工浏览器操作；`report-only` fixture 仓库 URL 与只读 token 当时仍需受试者 / 所有者提供（2026-12-22 已定 fixture 为 `CaoMeiYouRen/caomei-auth`，见 [n=1 验收准备记录](./2026-12-22-issue-331-n1-acceptance.md)）。
- **责任人与触发条件（2026-12-22 更新）**：项目所有者 / 用户协调受试者与浏览器环境；fixture 已定为 `CaoMeiYouRen/caomei-auth`，当前待所有者向受试者发放只读 fine-grained token 并安排受试者，触发条件为受试者与 token 就绪。
- **边界**：不写通过、不关闭 issue #331；[backlog.md](../../plan/backlog.md)「M82 P1 人工可用性测试与 docs:dev 搜索冒烟」保持待人工验收（搜索冒烟自动化结果已回填）。

## 2. M86.2 E2：平台 self-scan lint 差异复核

- **本地非修复对照（2026-12-20 实测）**：`NODE_ENV=production NODE_OPTIONS=--max-old-space-size=8192 pnpm exec eslint . --max-warnings 10` → **exit 0**，输出 `✖ 10 problems (0 errors, 10 warnings)`（达到根脚本 `max-warnings 10` 上限，未超限）；日志 `artifacts/m86-e2-lint-2026-12-20.log`。
- **平台回执**：本轮未取得新的平台 self-scan 完整 `pnpm lint` stderr / 新 run 回执；既有 2026-12-19 run `68a2cad312401aeb`（buildCommit `e7b296d9`）仍为 `verificationsFailed=1` / exit code 1，未见完整 stderr。
- **状态**：**deferred（未证实）**。无法判定平台 exit 1 是 warning 数、eslint 版本 / 配置还是镜像文件面引起。
- **M87.1 复核（2026-12-21）**：
  - 本地非修复对照（收敛前）：根级 `NODE_ENV=production NODE_OPTIONS=--max-old-space-size=8192 pnpm exec eslint . --max-warnings 10` → exit 0 / `0 errors / 10 warnings`（达到上限）；平台 `pnpm --filter @dependfix/platform exec eslint . --max-warnings 11` → exit 0 / `0 errors / 7 warnings`。日志 `artifacts/m87-lint-root-baseline.txt` / `artifacts/m87-platform-lint-baseline.txt`（执行期采集）。
  - 本地 warning 收敛（2 条）：`apps/platform/nuxt.config.ts` 的 Sentry `sourcemaps.disable` 迁移为 `sourcemaps: { upload: false, injectDebugIds: false }` 并关闭构建期 `release` 注入 / 创建（保持 release 由 runtimeConfig 构建版本戳提供；消除 `@typescript-eslint/no-deprecated`，同步 `sentry-config-guard.test.ts` 与 [平台可观测性设计](./platform-observability.md)）；`packages/engine/src/runners/verification-runner.oom-wiring.test.ts` 移除未使用的 `makeCp` 参数（消除 `@typescript-eslint/no-unused-vars`）。
  - 收敛后复核：根级 `0 errors / 8 warnings`、平台 `0 errors / 6 warnings`，`pnpm run lint:check` exit 0；未降低 `--max-warnings`、未关闭规则、未新增豁免。`pnpm run typecheck` / 定向测试 / `pnpm --filter @dependfix/platform build` 通过（本机 Node 26.13.1 engines WARN 不计作本原子回归）。
  - 平台 self-scan 差异：本轮未取得完整 `pnpm lint` stderr / 可复现容器；2026-12-21 巡检回执仍为 `verificationsFailed=1` / `pnpm lint` 基线失败且平台日志仅留 `@stylistic/eslint-plugin` 弃用规则提示，无法判定根因。**维持 blocked**（所需材料：平台完整 lint stderr、run id / buildCommit、或可复现容器；触发条件：回执可得或复现环境就绪，届时由用户裁决 `max-warnings` / 镜像口径），不宣称 self-scan 通过。
- **2026-12-22 后续（根因已复现）**：基于 `4a37b383` 干净检出克隆复现 `pnpm lint` exit 1 / 22 warnings（缺 workspace `dist`），`pnpm build` 后 exit 0 / 8 warnings；已在根 `package.json` 增加 `prelint` / `prelint:check` 前置 `pnpm build`，待下一轮平台 self-scan 复验。详见 [根因复现与修复记录](./2026-12-22-self-scan-lint-root-cause.md)。
- **所需输入**：平台 self-scan 完整 lint stderr（含执行命令与退出码）、run id / buildCommit、或可复现平台环境的容器；若差异持续，由用户裁决 `max-warnings` / 镜像口径。
- **边界**：不修改 `max-warnings` / 镜像口径 / 修复逻辑，不把 self-scan 写成绿；[backlog.md](../../plan/backlog.md)「M83 平台权限与交付链路可信收口残余」保持观察。

## 3. M86.3 真实 rootless Docker 环境验证

- **实际环境探测（2026-12-20，证据 `artifacts/m86-rootless-probe-2026-12-20.txt`）**：
  - 当前 `uid=0`（`root`）；仅存在 rootful socket `/var/run/docker.sock`；`/run/user/0/docker.sock` 与 `/run/user/*/docker.sock` 均不存在。
  - `docker info`：Server `29.7.2`，`SecurityOptions=["name=seccomp,profile=builtin"]`（非 rootless）；`docker context ls` 仅 `default`（`unix:///var/run/docker.sock`）。
  - `/usr/bin/dockerd-rootless.sh --version` 作为 root 执行输出 `This script must be executed as a non-privileged user` 并以 1 退出。
  - `SANDBOX_E2E_TOKEN` 未设置；`WITH_DOCKER_CLI` 环境变量未设置；`apps/platform/Dockerfile:251` `ARG WITH_DOCKER_CLI=false`、`apps/platform/docker-compose.build.yml:23` 默认 `false`。
- **静态护栏复跑**：`pnpm exec vitest run apps/platform/docker/compose-isolation.test.mjs` → **6 passed**（默认 compose 不挂载 socket / 不 privileged / CLI=false；sandbox override 只挂载 rootless socket 且要求 profile + PUID/PGID）。
- **gated e2e 边界**：`apps/platform/tests/e2e/sandbox-report.e2e.test.ts:24-29` 要求 `SANDBOX_E2E=true` 与 `SANDBOX_E2E_TOKEN`，缺任一按 env skip；本轮未执行 gated 用例，不伪造通过。
- **状态**：**blocked（环境不具备）**。真实 rootless daemon / report-only 全链仍为未证实。
- **解除条件（需用户 / 外部宿主提供）**：
  1. 非 root 用户（uid > 0）及 `subuid` / `subgid` 映射；
  2. `rootlesskit` + `slirp4netns` 或 `pasta`，以 `XDG_RUNTIME_DIR=/run/user/<uid>` 启动 `dockerd-rootless.sh`，生成 `/run/user/<uid>/docker.sock`；
  3. 以 `WITH_DOCKER_CLI=true` 构建平台镜像或启用 `docker-compose.sandbox.yml` profile（仅挂载 rootless socket，不使用宿主 `/var/run/docker.sock`）；
  4. `SANDBOX_E2E=true` + 可读目标仓库 Dependabot alerts 的 `SANDBOX_E2E_TOKEN`（及可用 `SANDBOX_IMAGE`）；
  5. 验收：`GET /api/sandbox/self-check` 返回 `available: true`，gated `sandbox-report` report-only 完成且 container / sandbox 告警数一致。
- **不做**：不使用宿主 `/var/run/docker.sock` 冒充 rootless；不挂载 socket / 不提权 / 不修改 Dockerfile 默认；不在缺 token 时伪造 e2e 通过。

## 4. M86.4 本机 / CI Node 版本与 check-node-engines 核验

### 4.1 环境矩阵（2026-12-20 实测）

| 环境 | Node 版本 | 是否满足根 engines `^22.24.0 \|\| ^24.24.0 \|\| ^26.15.0` | 说明 |
| :-- | :-- | :--: | :-- |
| 本机宿主 | `v26.13.1`（pnpm 11.17.0） | ❌ | 低于 26 线安全发布 `26.15.0`；`scripts/check-node-engines.test.mjs` 当前版本用例按设计失败 |
| CI `.github/workflows/*.yml` | `26.15.0` | ✅ | 全部 `actions/setup-node` 声明 |
| 根 `action.yml` | `26.15.0` | ✅ | Action setup-node 声明 |

- **边界值核验**：`22.24.0` / `24.24.0` / `26.15.0` 满足；`22.23.5` / `24.23.9` / `26.13.1` 不满足（`semver.satisfies` 实测，单测覆盖）。
- **门禁语义**：`scripts/check-node-engines.test.mjs` 现有 6 个 package.json engines 一致性 + 当前 Node 满足根范围断言保持不变；本机 26.13.1 失败是环境不满足支持面，不是代码回归。

### 4.2 可执行收尾

- `scripts/check-node-engines.test.mjs` 新增：
  - 边界版本正 / 负例（22.24.0 / 24.24.0 / 26.15.0 通过；22.23.5 / 24.23.9 / 26.13.1 失败）；
  - `readCiNodeVersions` / `evaluateCiNodeVersions`：读取 `.github/workflows/*.yml` 与 `action.yml` 的 `node-version` 声明，断言全部满足根 engines（当前 14 条声明；含 1 条负例测试指出文件:行号）。
- 验证：`pnpm exec vitest run scripts/check-node-engines.test.mjs -t "边界版本|CI"` → 3 passed / 4 skipped（仅筛选新增用例）；完整文件运行 → 1 failed（当前 Node 26.13.1 不满足 engines，预期）/ 6 passed。
- 文档同步：`docs/guide/tech-stack.md` 运行时表补充本地校验与 CI Node 26.15.0 说明。
- **本机升级 / 复验路径（需用户执行）**：`nvm install 26.15.0 && nvm use 26.15.0` 后执行 `pnpm exec vitest run scripts/check-node-engines.test.mjs`；或使用 CI 的 Node 26.15.0 环境复验。未修改 `engines.node`、CI Node 版本或镜像底包。
- **环境旁注**：全量测试在本机需 `GIT_CONFIG_GLOBAL=/dev/null`（避免容器内失效的全局 gpgsig 导致临时仓库 commit 失败），仍会有 2 个与本阶段无关的环境失败：`check-node-engines`（本机 Node 26.13.1，按设计）与 `process-control` 缺失二进制用例（容器 spawn EIO）。

## 5. 验收结论与残余

| 原子 | 状态 | 证据 | 残余 / 阻塞 |
| :-- | :-- | :-- | :-- |
| M86.1 E1 | 部分完成（搜索冒烟自动化通过；n=1 blocked） | `5c49c5bf`；`artifacts/docs-search-smoke-2026-12-20.json`；`artifacts/review-gate/2026-12-20-issue-331-search.md` | 缺 n=1 受试者、fixture 仓库 URL、只读 token、人工浏览器；issue #331 保持 open |
| M86.2 E2 | 本地对照完成；平台差异 deferred | `artifacts/m86-e2-lint-2026-12-20.log`；M85.5 §2 | 缺平台 self-scan 完整 lint stderr / 容器复现环境；不写绿 |
| M86.3 rootless | blocked（探测与静态护栏完成） | `artifacts/m86-rootless-probe-2026-12-20.txt`；compose 护栏 6 passed | 缺非 root rootless daemon + `SANDBOX_E2E_TOKEN` + `WITH_DOCKER_CLI=true` 构建环境 |
| M86.4 Node engines | 完成（边界 / CI 声明核验 + 文档） | `scripts/check-node-engines.test.mjs`；`docs/guide/tech-stack.md` | 本机 Node 26.13.1 需用户升级到 26.15.0 后复验当前版本断言 |

**总述**：可自动验证项已按证据完成；外部 / 人工项（n=1 受试者、平台完整 lint stderr、真实 rootless daemon / token）已如实列为阻塞并给出解除条件，不伪造通过。

## 6. 归档记录（2026-12-21）

- 本阶段按 [规划规范](../../standards/planning.md) 完成归档：阶段正文见 [todo 归档分片](../../plan/archive/todo-archive-phases-m86.md)、概览见 [roadmap 归档分片](../../plan/archive/roadmap-phases-m86.md)；M86 三个提交均已包含于 `origin/master`。
- 未闭环项随归档保留：E1 n=1 人工测试 blocked、E2 平台 self-scan lint 差异 deferred、真实 rootless / opt-in 镜像 blocked；issue #331 保持 open 并更新 2026-12-21 研判进展。
- 后续阶段：用户 2026-12-21 裁定候选 **A（平台运行环境与自扫描可信收口）+ C（依赖与供应链卫生收口）**，登记为 M87（已归档，见 [M87 归档分片](../../plan/archive/todo-archive-phases-m87.md)）；候选 B 保留待确认、候选 D 未授权。
