# 平台 self-scan `pnpm lint` 预存失败根因复现与修复（2026-12-22）

> **状态**：已在干净检出克隆中复现根因并完成本地最小修复；待下一轮平台 self-scan 复验，不宣称 run `68a6d771fc001b38` 已转绿。
>
> **范围**：根 `package.json`（`lint` / `lint:check` 前置构建钩子）、本记录、[backlog](../../plan/backlog.md)、阶段待办文件（现见 [M87 归档分片](../../plan/archive/todo-archive-phases-m87.md)）与 [M86 收尾验证记录](./2026-12-20-m86-closing-verification.md) 回填，以及索引（[governance/index.md](./index.md)）与镜像登记（[mirror-manifest.md](../../i18n/en-US/design/mirror-manifest.md)）；不改平台执行器 / 镜像 / `max-warnings` / 引擎默认验证链顺序 / 其他项目。

## 1. 现象与对照

- **本地工作区（2026-12-22）**：`pnpm run lint:check` exit 0（root 0 error / 8 warnings，platform 0 error / 6 warnings）；`pnpm lint` exit 0（8 warnings）。
- **平台 self-scan**：run `68a6d771fc001b38`（buildCommit `4a37b383`，2026-12-22）`pnpm lint` 预存失败 exit 1（`verificationsFailed=1` / `verificationsPassed=1`）；平台日志仅留存 `@stylistic/eslint-plugin` 两条弃用规则提示，无完整 warning 明细与计数。
- **干净检出复现（commit `4a37b383`）**：`git archive 4a37b383` 解包后执行 `pnpm install --frozen-lockfile` + `pnpm --filter @dependfix/platform exec nuxt prepare`，**未执行 `pnpm build`**；随后 `pnpm lint` → **exit 1**，`✖ 22 problems (0 errors, 22 warnings)`，`ESLint found too many warnings (maximum: 10)`。
- **同目录补跑 `pnpm build` 后**：同一条 `eslint . --max-warnings 10` → **exit 0**，`✖ 8 problems (0 errors, 8 warnings)`。

额外 14 条 warning 均为 `@typescript-eslint/no-redundant-type-constituents`（平台 server 对 `RunResult` / `AuthProvider` / `CheckAttribution` / `RunSummary` / `FixError` 等类型的联合/交叉类型告警），与本地 8 条 `max-lines` / `@typescript-eslint/no-deprecated` 存量完全不同。

## 2. 根因与责任归属

- 根 ESLint 对 `apps/platform/**` 启用 `@typescript-eslint/no-redundant-type-constituents` 等 type-aware 规则，使用 `apps/platform/tsconfig.json`；平台 server import 的 workspace 包（`@dependfix/core` / `@dependfix/engine` / `dependfix`）类型入口指向 `packages/*/dist/index.d.mts`。`dist` 已被 gitignore，**干净检出天然没有这些声明**。
- 平台 self-scan 的仓库级验证链为 `pnpm install --frozen-lockfile → nuxt prepare → pnpm lint → pnpm build → pnpm typecheck → pnpm test`：`lint` 排在 `build` 之前。干净检出中缺少 workspace `dist` 时，平台 server 的 workspace 类型解析为 error type（退化为 any），触发 14 条额外 warning，使总数从 8 变为 22，越过 `--max-warnings 10` → exit 1。
- 本地 `pnpm run lint:check` exit 0 是因为工作区已存在历史构建产物 `packages/*/dist`（每个包均有 `.d.mts`），掩盖了 lint 对构建产物的前置依赖；此前本地与平台结论矛盾并非 Node 版本（复现使用本机 Node 26.13.1）、eslint 版本、`max-warnings` 漂移或平台执行器缺陷。
- CI 已显式处理该前置：`.github/workflows/test.yml`、`docker.yml` 与 `release.yml` 在 `pnpm run lint:check` 前先构建 `core+engine+cli`，注释明确「CI 中 `pnpm i` 不构建 workspace 包，必须先构建否则 lint/typecheck 类型解析失败（本地开发因存在 dist 不触发）」；平台 self-scan 自用链缺少该前置，属于**本仓库自用验证链/脚本前置缺口**，平台按配置链执行无责。
- 平台日志缺完整 stderr 导致历史无法据此判定；本次通过干净检出克隆独立复现，证据链不再依赖平台完整 stderr。但平台下一轮 run 复验前不写「self-scan 已转绿」。

## 3. 最小修复

- 在根 `package.json` 增加 pnpm 生命周期钩子：
  - `"prelint": "pnpm build"`
  - `"prelint:check": "pnpm build"`
- 效果：运行 `pnpm lint`（平台 self-scan 与 GitHub Action 自用链使用）或 `pnpm run lint:check` 前自动构建 workspace 包（仅写 gitignored `packages/*/dist`），无需改平台仓库配置、引擎默认链顺序或 `.github/workflows/security-auto-fix.yml`（后者受 `check:verify-chain` 顺序契约约束）。
- 不降低 `--max-warnings`、不关闭规则、不加豁免、不修改平台代码 / 镜像 / 其他仓库。
- 代价：CI `lint:check` 会在既有显式构建后再构建一次（约十秒级）；换取干净检出自洽与平台 self-scan 修复。
- 干净克隆补齐钩子后的对照（2026-12-22）：`pnpm lint` exit 0 / 8 warnings（1m52s）；`pnpm run lint:check` exit 0（root 8 / platform 6，2m42s）。证据工件（gitignored）：`artifacts/self-scan-lint-diff/`。
- 本地质量门（2026-12-22）：`pnpm run lint:check` exit 0（root 8 / platform 6）、`pnpm run typecheck` exit 0、`pnpm run check:verify-chain` OK、`pnpm run gates:docs` 23 项通过。

## 4. backlog 候选事实核实（2026-12-22）

- 针对本地未推提交 `3e6c3b32` 新增候选「长耗时仓库验证预算与超时披露」，对照平台 `history` / `get_run_logs`：
  - **准确**：`CaoMeiYouRen/rss-impact-server` 的 12-19（`68a4146a01001ce6`）与 12-20（`68a55e010640104b`）确有 alerts（css-what / glob 等）、进入修复/验证链，基线预检与终验 `pnpm test`（`$ jest --config jest.config.ts`）均超时（`timed out after 930936ms` / `981187ms`），并触发 30 分钟 `execution_timeout - operation timeout after 1800000ms`，失败无 result → `summary={}`；12-22（`68a6d771edc01f7f`）`alertsFound=0`、`verificationsPassed=4` / `verificationsFailed=1`、`durationMs=801502`（约 13.4 分钟）、`timed out after 699819ms`，走基线红通道（无写入、预存失败不归因本次、exitCode 0）。
  - **最小修正**：12-22 的日志显示 `[baseline] Skipping pre-fix baseline ... no writable work → no writes` 且仅执行一次验证即超时；原候选「基线预检与终验连续超时」只严格适用于 12-19/12-20。已将候选现象句改为区分 12-19/12-20（基线+终验均超时）与 12-22（基线预检跳过、终验超时）；同时将「连续第 3 日复现」改为「第 3 次复现（12-19 / 12-20 / 12-22；12-21 无该仓新 run，不写作连续自然日）」，是否满足 12-21 登记的「连续第 3 日」条件留待用户裁定。其余归因、建议与验收草案与证据一致；用户 2026-12-22 后续裁定将候选上收为正式 backlog 候选（候选评估中、暂缓，不立项当前阶段），见 [backlog](../../plan/backlog.md)。

## 5. 残余风险与后续

- 下一轮平台 self-scan（buildCommit 含本修复后）需复核 `pnpm lint` 是否 exit 0 与 warning 读数；若仍失败，需取得完整 lint stderr / warning 计数再研判，不提前声称转绿。
- 本次修复仅覆盖 dependfix 本仓脚本；引擎默认链仍为 `install → lint → build → …`，通用型 monorepo 若同样存在「lint 依赖 workspace 构建产物」需由目标仓库配置前置构建或在后续评估默认链顺序（本任务不改默认链 / 平台 / 其他仓库）。
- 本地提交后未 push、未发布。
