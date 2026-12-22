# 2026-12-22 巡检平台侧问题反馈接收与登记

> **状态**：已接收、核实归因并登记（2026-12-22）；仅记录改进项与验收方向，不进入实现阶段，不改平台代码 / 镜像或目标仓库。
>
> **来源**：2026-12-22 定时巡检平台侧问题反馈（用户转来目标仓库核实结论）。项目内对应文档：[backlog](../../plan/backlog.md)、[platform-image-variants](./platform-image-variants.md)、[self-scan lint 根因记录](./2026-12-22-self-scan-lint-root-cause.md)。

## 1. 归类总览

| 项 | 归因 | 2026-12-22 状态 / 载体 |
|:--|:--|:--|
| momei Node 运行时与项目基线偏差 | **平台侧**（运行时选择 + 安装失败归因/日志采集） | backlog 候选「平台运行时按仓库声明解析与安装失败归因」 |
| express-template 缺少 npm | **平台侧环境**（历史缺口已基座回归，待实仓复验 + 支持契约明确）；仓库侧脚本已改用 pnpm | backlog「平台侧巡检反馈观察」 |
| express-template 告警状态口径 | **平台侧**（探测 / 报告口径需校正） | backlog 候选「平台告警状态探测与报告口径校正」 |
| rss-impact-server 长耗时超时 | **平台侧改进**（预算 / 分段超时 / summary 披露）联动已上收候选；目标仓库侧根因核实进行中 | backlog 候选「长耗时仓库验证预算与超时披露」+ 本记录 |
| dependfix self-scan lint 差异 | **仓库侧**（workspace build 前置缺失，已修复） | [根因记录](./2026-12-22-self-scan-lint-root-cause.md)；不并入平台侧改进项 |

## 2. 平台侧问题与建议方向

### 2.1 Node 运行时未按目标仓库声明解析（momei）

- **证据**：momei run `68a6d771f98011b6`（2026-12-22T01:57:28Z，第 4 次复现；已观测 12-18 / 12-19 / 12-20 / 12-22，12-21 无该仓新 run 证据）在平台 `node v26.15.0` / `pnpm 11.18.0` 下执行 `pnpm install --frozen-lockfile` 失败，日志为 `better-sqlite3@13.2.0` 的 `gyp ERR! node -v v26.15.0` / `gyp ERR! not ok`（`better-sqlite3` 被批准构建后进入 node-gyp）。
- **目标仓库核实（项目侧无需改动）**：momei 基线 `.nvmrc=26.13.1`、`engines.node=26.x`、`packageManager=pnpm@11.17.0`；`better-sqlite3@13.2.0` 自带预编译 N-API 二进制；本地 Node 26.13.1 / 26.x 正常。平台基座固定 Node 26.15.0 / pnpm 11.18.0（`apps/platform/Dockerfile:35,50-52`），未按目标仓库 `.nvmrc` / `engines` / `packageManager` 选择运行时。
- **影响**：目标仓库安装基线连续失败、后续 5 条验证命令未运行；巡检记录曾将其归为目标仓库 / slim 边界，造成归因偏差与平台侧问题被遮蔽。
- **建议 / 验收方向**：评估安全解析目标仓库 `.nvmrc` / `engines.node` / `packageManager`（白名单、版本格式校验、缺省回退与解析来源披露），在 run 详情 / 报告明示解析到的 Node/pnpm 版本与来源；区分「平台运行时偏差」「目标仓库依赖/配置问题」并补日志归因；正负例与真实/夹具复验通过；不代改目标仓库、不默认放宽安全边界。当前 `platform-image-variants.md` §3.3 旧记录将 momei 列为目标仓库 / slim 边界，以本记录改判为准（rss-image-download 未获新回执，不追改）。

### 2.2 平台镜像工具链与 npm 支持契约（express-template）

- **证据**：express-template run `68a1d3a26d8013d3`（2026-12-18T04:44:36Z）`pnpm test` 报 `sh: line 0: npm: not found`（脚本当时为 `npm run test:e2e`）。
- **已核实结论**：仓库侧已把 test 脚本改为 `pnpm run test:e2e`（本地提交 `6843f16`），消除仓库侧根因；平台侧 2026-12-18 基座回归已在 runtime 保留 `npm/npx`，Dockerfile 构建期断言与 smoke-test 场景 0d 锁定（`platform-image-variants.md` §3.3），但**尚无该仓基座回归后的新 run 回执**，实仓复验未完成。
- **平台侧剩余方向**：明确标准 `npm` / `pnpm` / `corepack` 可用性契约或显式支持 pnpm-only 项目（当前 Dockerfile 有意移除 corepack / yarn）；环境工具链缺失必须归因为平台环境问题，不得误归因目标仓库验证失败。触发：新 run 复验、或引入支持矩阵 / 仓库级隔离时。

### 2.3 告警状态探测与报告口径（express-template）

- **证据**：express-template run `68a1d3a26d8013d3`（2026-12-18T04:44:09Z）记录 `Dependabot alerts disabled for CaoMeiYouRen/express-template: ... Dependabot alerts are disabled for this repository ...（非 token 权限问题）`；项目确认 alerts / security updates 均已开启、open 0，巡检报告该结论已过时。
- **平台侧问题**：当前实现以 GitHub 403 精确文案归 `ALERTS_DISABLED`（`packages/engine/src/github/errors.ts`）并提示「非 token 权限问题」（`packages/engine/src/app/token-hints.ts`）；仓库发现侧 `hasDependabotConfig` 仅探测 `.github/dependabot.yml` 存在性（`packages/engine/src/github/repository-discovery.ts`）。配置存在、实际启用状态、token 权限、历史 403 快照之间存在口径差异，平台探测 / 报告需校正并保留探测时间与证据。
- **建议 / 验收方向**：区分「未配置 / 403 权限不足 / 实际未开启 / 历史状态」四类，报告展示探测时间与来源，不用旧状态长期覆盖当前结论；express-template 报告不再误报未开启；补状态矩阵与历史快照单测及夹具 / 实仓验证。

### 2.4 长耗时验证预算与超时披露（rss-impact-server）

- **证据**：run `68a6d771edc01f7f`（12-22，`pnpm test` 超时 699819ms，vp=4/vf=1/duration 801502ms）、`68a55e010640104b`（12-20，981187ms + `execution_timeout - operation timeout after 1800000ms`、summary 为空）、`68a4146a01001ce6`（12-19，930936ms + 30 分钟上限、summary 为空）。
- **联动**：已上收候选 [「长耗时仓库验证预算与超时披露」](../../plan/backlog.md)（2026-12-22 用户裁定，候选评估中 / 暂缓）统一承接平台侧验证超时预算、分段超时、报告与 run 详情 summary 披露；rss-impact-server 项目侧根因核实仍在进行，后续结论另行补充。不重复登记候选、不改变默认超时 / 不把环境受限超时并入预存豁免。

## 3. 已澄清为非平台侧：self-scan lint 差异

- **证据**：self-scan run `68a6d771fc001b38`（12-22）`pnpm lint` exit 1 vs 本地 `pnpm run lint:check` exit 0；干净检出 `4a37b383` 复现为仓库侧 root lint 依赖 workspace `dist` 而 self-scan 链 `lint` 先于 `build`，非平台 / 命令配置差异；已在本地提交 `1cb286ef` 增加 `prelint` / `prelint:check` 前置 `pnpm build` 并复测通过。详见 [根因复现与修复记录](./2026-12-22-self-scan-lint-root-cause.md)。不并入平台侧改进项；待下一轮平台 self-scan 复验。

## 4. 边界与后续

- **不做**：本轮不实现平台运行时解析 / 镜像 / 告警探测改造；不代改 momei / express-template / rss-impact-server；不自动上收新候选为阶段任务；不 push / 不发布。
- **待平台 / 用户决策**：① Node/pnpm 运行时解析方案与安全边界（含 `.nvmrc` / `engines` / `packageManager` 优先级）；② npm/pnpm/corepack 支持契约（是否保留 corepack / 是否声明 pnpm-only）与 express-template 新 run 复验；③ 告警状态探测口径与旧记录清理策略；④ 长耗时超时候选是否进入阶段及 rss-impact-server 项目侧核实结论回填。
