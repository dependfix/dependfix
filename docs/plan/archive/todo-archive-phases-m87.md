# M87 平台运行环境与依赖供应链卫生收口（2026-12-21 立项 / 2026-12-25 归档）

> **归档**：2026-12-25（按 [规划规范 §1.1 阶段切换闸门](../../standards/planning.md#_1-1-硬性约束) 与 [§4 阶段归档流程](../../standards/planning.md#_4-阶段归档流程) 执行）。阶段正文自 `todo.md` 迁出；原文保留，相对链接按 `archive/` 目录改指（`../design/*` → `../../design/*`、`archive/*` → 同目录、`backlog.md` → `../backlog.md`）。
>
> **阶段定位**：用户 2026-12-21 裁定 D1 以候选 **A（平台运行环境与自扫描可信收口）+ C（依赖与供应链卫生收口）** 为主组合，登记 5 原子（M87.1 A1 self-scan lint / M87.2 A2 运行环境诊断 / M87.3 A3 rootless 取证 / M87.4 C1 过期 exclude 清理 / M87.5 C2+C3 豁免与告警复核）；**候选 B 保持待确认、候选 D 未授权，均不纳入 M87 归档**（D4/D5 未授权，不提供 self-scan / rootless 环境）。
>
> **收口结论**：**4/5 原子完成**——M87.1（`ea546c16` + 2026-12-22 复现基线 `4a37b383` 与根因修复 `1cb286ef`；平台 self-scan 复验仍外部 blocked）、M87.2（`306464aa`）、M87.4（`7a25f072`）、M87.5（`03c1b81b`）；**M87.3 真实 rootless / opt-in 沙箱取证外部环境 blocked，未完成**。不把外部阻塞项写成完成或已闭环。
>
> **残余**：M87.3 rootless blocked（非 root rootless daemon + `SANDBOX_E2E_TOKEN` + `WITH_DOCKER_CLI=true` 镜像 / sandbox profile；M86.3 探测结论仍适用）；M87.1 平台 self-scan 复验 blocked（12-25 run `68aad6c2d98019fe` 仍 `pnpm lint` exit 1）；均已登记 `backlog.md`「M87 归档残余（2026-12-25 登记）」。候选 B 保留待确认、候选 D 未授权；issue #331 维持既有待人工验收跟踪，不在本阶段关闭。
>
> **推送与 CI**：M87 原子提交均已包含于 `origin/master`；本归档提交按授权推送 `origin/master` 并监控 CI（回执见任务交付记录）。

## 当前阶段：M87 平台运行环境与依赖供应链卫生收口（2026-12-21 用户裁定 A+C 立项）

> **口径说明**：用户 2026-12-21 对 [2026-12-21 规划盘点](../../design/governance/2026-12-21-planning-inventory.md) 裁定 **D1：以候选 A（平台运行环境与自扫描可信收口）+ C（依赖与供应链卫生收口）作为下一阶段主组合**；D2：安排 M86 归档（已完成，见 [M86 归档分片](todo-archive-phases-m86.md)）；D3：对 issue #331 研判并推进；D4/D5 未授权（不提供 self-scan / rootless 环境、不启动候选 D 设计评估）。本阶段严格仅承接 A（A1 / A2 / A3）与 C（C1 / C2+C3 合并为 M87.5）；**候选 B 不纳入本阶段，保留为待确认候选（发布与验收残余证据收口，若需并行须用户另行确认）**，候选 D 未授权不启动。
>
> **阶段优先级**：P2-P3（A1 / A2 / A3 与 C1 为 P2；C2+C3 P3）。
>
> **目标**：降低平台 self-scan lint 差异与目标仓库运行环境失败（slim 原生构建、npm 保留、lint 余量）带来的不确定性；清理已过期的依赖供应链临时放行并复核长期豁免 / 告警零基线；外部不可得项如实登记 blocked，不降低门禁或安全边界。
>
> **来源**：用户 2026-12-21 裁定 D1 A+C；盘点候选 A（平台运行环境与自扫描可信收口）与 C（依赖与供应链卫生收口）；M86 归档残余（E2 deferred、rootless blocked、E1 n=1 blocked）；backlog 残余（M83 self-scan、目标仓库巡检 `better-sqlite3@13.2.0` / `npm: not found`、picomatch 豁免、`minimumReleaseAgeExclude` 两条过期放行）。
>
> **规划输入（2026-12-21）**：`master` 工作区干净；本地 HEAD `ee23f888`（M86 归档后规划盘点提交，基于 `origin/master=3c8b35ac` 的 Dependabot 批量升级）；open PR 0 / open issue 1（#331）；M86 已于 2026-12-21 归档；backlog 候选池 3 项（本阶段不上收候选池条目）。
>
> **§3.4 交叉核验（2026-12-21 实测）**：
> ① 归档扫描：`rg -n "minimumReleaseAgeExclude|picomatch|self-scan|better-sqlite3@13\.2\.0" docs/plan/todo-archive.md docs/plan/archive/todo-archive-phases-*.md` → 52 行，均为 M83 / M85 / M86 等历史记录或残余说明，无 A/C 同题闭环。② git log 核验：`git log --all --oneline --grep='minimumReleaseAgeExclude\|picomatch\|self-scan\|better-sqlite3'` 命中历史升级 / 豁免 / 验证与规划记录（代表性：`fd45a274` picomatch 豁免、`05de4194` 本仓 better-sqlite3 构建授权关闭、`beb88a65` preset 升级、M85 / M86 记录），无本阶段目标实现提交。③ 代码 / 文档 anchor：`pnpm-workspace.yaml:5` `minimumReleaseAge: 60`、`:108-112` 两条 `minimumReleaseAgeExclude` 仍在；`:102-107` `audit.ignore` 含 `GHSA-fc5q-39xc-vjpf`；`.github/release-security-exemptions.json:6-13` 保留 no-fix 条目；`backlog.md:241-244` E2 deferred、`:387-389` 目标仓库巡检；`platform-image-variants.md` §3.3 / §5.1 记录 npm 保留与 better-sqlite3 归因；`package.json:61` 根 lint `--max-warnings 10`，`apps/platform/package.json:41` `--max-warnings 11`。④ 决策前提一致：用户 2026-12-21 明确 A+C 裁定；M86 已归档；无「参考 NNN 实施」类矛盾前提。⑤ backlog 同步：本阶段不改变候选池条目数（仍 3 项）；A/C 来自规划盘点而非候选池；B 保留待确认、D 未授权。⑥ 规划前基线：M86 归档后 `todo.md` 曾骨架化；`backlog.md` 400 行 / 候选 3 项 / 待上收 0；终态读数见 [archive/index.md](index.md) §4；`gates:docs` 23 项；`check:doc-governance` 阻断 0 / warning 0；open issue 1 / PR 0。
>
> **容量基线（逐原子交付物求和，规划估算；行数口径 = 新增行 insertions；测量方 = 规划角色，执行期以 `git diff --shortstat` 校准）**：阶段合计 **6-9 commits / 10-18 files / 240-640 行**；逐原子 commits 2-3 + 1-2 + 1 + 1 + 1-2、files 3-6 + 2-4 + 2-3 + 1-2 + 2-3、行数 100-250 + 60-160 + 40-100 + 10-30 + 30-100。**类型**：🛡️/🧪 M87.1 + 🛠️/🧪 M87.2 + 🧪 M87.3 + 🛠️ M87.4 + 🛡️/📚 M87.5（A + C 已由用户裁定；无新增平台 UI）。
>
> **用户可达性判定（规划规范 §2.6）**：M87.1 / M87.2 / M87.3 / M87.4 为验证 / 工具链 / 镜像与依赖配置项，**API-only ②**（由 CI / 本地命令回执、脚本、测试与既有文档承载，无新增平台 Web UI）；M87.5 为 **API-only ②**（安全告警 API 只读核对、依赖审计与 backlog / 豁免记录，无平台界面）；不新增 UI。
>
> **执行顺序与首切片**：首切片 = **M87.4（清理过期 exclude）→ M87.5（豁免与告警基线复核）→ M87.2（运行环境失败文档 / 诊断回归）**，可并行 / 无外部阻塞；**M87.1** 的本地对照与 warning 余量治理可启动，平台 self-scan 完整 stderr 为外部阻塞；**M87.3** 依赖外部 rootless 环境，先探测、不可得即登记 blocked。阻塞清单：① 平台 self-scan 完整 `pnpm lint` stderr / 可复现平台容器；② rootless daemon + `SANDBOX_E2E_TOKEN` + `WITH_DOCKER_CLI=true` 镜像构建环境；其余原子无外部前置。
>
> **已决决策（用户 2026-12-21）**：
> - D1：A+C 主组合；D2：M86 归档；D3：#331 研判推进；D4/D5 未授权（不提供 self-scan / rootless 环境，不启动候选 D 设计评估）。
>
> **D 阶段默认决策点（执行时确认或调整并留痕）**：
> - D20（M87.1）：不降低根 `--max-warnings 10`，优先消除 / 修复可安全判定的存量 warning（至少收敛 2 条以留余量）；平台 stderr 未取得时按 blocked 记录，不猜测根因。
> - D21（M87.2）：不改默认 slim / 基础镜像 digest / 目标仓库配置；以文档决策、诊断提示测试或等效回归锁定，不代改目标仓库。
> - D22（M87.3）：无 rootless daemon / token 时只登记 blocked；不使用宿主 `/var/run/docker.sock` 冒充、不伪造 gated e2e 通过。
> - D23（M87.4）：仅移除已过 60 分钟成熟窗口的精确版本 exclude；移除后先 `pnpm install --frozen-lockfile` 复验，不改全局 `minimumReleaseAge: 60`。
> - D24（M87.5）：`picomatch` 4.0.8 未发布继续保留豁免并记录 stale 关系的依据；不新增 / 放宽其他豁免；告警基线只读复核，发现新 critical 立即按安全流程另行处理。
>
> **前置 / 风险**：
> - M87.1：根 lint 当前 10 warnings 恰达 `max-warnings 10` 上限；收敛 warning 可能触及文件拆分 / 弃用 API 迁移 → 逐条最小改动并跑 `lint:check` / `typecheck` / 相关测试；平台 stderr 缺失 → 记录 blocked 与所需材料。
> - M87.2：目标仓库 `allowBuilds: true` 触发隐式 node-gyp 与 slim 无编译链、npm 保留回归可能混淆 → 以实测文档 / 现有测试 anchor 区分，避免大改镜像。
> - M87.3：环境不可得 → 仅探测与登记，不阻塞其他原子。
> - M87.4：移除 exclude 后若解析 / 冻结安装异常 → 还原条目并记录；lockfile 不应出现无关变更。
> - M87.5：stale warning 与“无 open high 告警”易被误读为可移除 → 复核记录写明 4.0.7 / 4.0.8 未发布与解除条件；不得将 moderate / low 升格为阻断或豁免 critical。

### 进度总览

| 大条目 | 小条目 | 状态 | 提交 | 审计 | 容量 |
|:--|:--|:--|:--|:--|:--|
| M87.1 平台 self-scan lint 差异定位与本地 lint 余量治理 | — | [x] 完成（本地 warning / 根因修复；平台 self-scan 复验 blocked） | `ea546c16`；2026-12-22 复现基线 `4a37b383` / 根因修复 `1cb286ef` | deep R1 Pass → quick R2 Pass（0B/0W）；根因修复 standard Pass（0B/2W/2S） | 2 / 6 / +24−11（主执行）；根因修复 7 / +54−3 |
| M87.2 目标仓库运行环境失败诊断与复验 | — | [x] 完成 | `306464aa` | standard Pass（0B/0W） | 1 / 4 / +56−2 |
| M87.3 真实 rootless / opt-in 沙箱环境取证（外部条件） | — | [ ] blocked（外部 rootless 环境未得；未执行） | — | — | 1 / 2-3 / 40-100（未执行） |
| M87.4 清理过期 minimumReleaseAgeExclude 并冻结安装复验 | — | [x] 完成 | `7a25f072` | quick Pass（0B/0W） | 1 / 1 / 5 |
| M87.5 依赖安全豁免（picomatch stale）与告警零基线复核 | — | [x] 完成 | `03c1b81b` | quick Pass（0B/1W 已收口） | 1 / 1 / 1 |

> **规划记录（2026-12-21）**：用户裁定 A+C；M86 已归档；B 保留待确认候选、D 未授权；待办按盘点候选 A/C 登记 5 原子；执行记录与审计结果执行期回填。
> **审计证据**：各原子独立 Review Gate 记录落 `artifacts/review-gate/`（gitignored）；M87 立项与 M86 归档记录 `artifacts/review-gate/2026-12-21-m86-archive-m87-planning.md`。

### M87.1 平台 self-scan lint 差异定位与本地 lint 余量治理（P2 🛡️🧪）

- **目标**：推进 E2 平台 self-scan 与本地 `pnpm lint` 差异的可复现根因；在平台 stderr 不可得时，先收敛本地根级 lint 存量 warning 余量（当前 10 warnings 恰达 `max-warnings 10` 上限），不降低门禁。
- **范围**：`package.json` / 相关源码或测试（仅收敛可通过现有规则判定的存量 warning）、必要诊断记录与 `docs/design/governance/2026-12-20-m86-closing-verification.md` 或后续验证记录、`docs/plan/backlog.md` E2 状态。不改平台 self-scan 修复逻辑 / 镜像口径 / `max-warnings`。
- **验收标准**：
  - AC1：记录本地非修复 lint 对照命令、exit code 与 warnings 读数；根级 warning 由 10 收敛至少 2 条且 `pnpm run lint:check` exit 0（root 与 platform 均 0 error），不增加规则豁免。
  - AC2：取得平台 self-scan 完整 `pnpm lint` stderr / 可复现容器时，记录根因与用户裁决建议并回填；未取得时登记 blocked（原因 / 所需材料 / 触发条件），不宣称 self-scan 通过。
  - AC3：`pnpm run lint:check`、`pnpm run typecheck`、定向测试与 `pnpm run build` 通过（若触及构建面）；不把本机 Node 26.13.1 的 engines 失败计作本原子回归。
- **不做什么**：不降低 `--max-warnings` / 关闭核心规则 / 全仓大拆分；不改平台镜像与 self-scan 命令语义；不伪造平台 stderr。
- **依赖**：`package.json:61` / `apps/platform/package.json:41`；`backlog.md`「M83 平台权限与交付链路可信收口残余」；平台 self-scan 完整 stderr / 容器（外部）；Root lint 10 warnings 基线（2026-12-21）。
- **交付物**：2-3 commits / 3-6 files / 100-250 行（warning 治理 + 验证记录 / 状态回填）。
- **风险与缓解**：warning 收敛触及弃用 API 或超行文件 → 先选低风险项，逐条运行 lint / 定向测试；平台差异不可得 → 保持 blocked，不猜根因。
- **执行记录（2026-12-21）**：`ea546c16` 将 Sentry `sourcemaps.disable` 迁移为 `sourcemaps: { upload: false, injectDebugIds: false }` 并关闭构建期 `release` 注入 / 创建（保持 release 由 runtimeConfig 构建版本戳提供，`_sentryRelease` 不再被覆盖为 commit SHA），同步 `sentry-config-guard.test.ts` 与可观测性设计稿；移除 OOM 接线测试未使用的 `makeCp` 参数；M86 验证记录 §2 与 backlog E2 段回填复核。根级 lint 存量 warning 10 → 8（platform 7 → 6，均 0 error），`pnpm run lint:check` / `typecheck` / 定向测试 / `pnpm --filter @dependfix/platform build` / `pnpm run build` / `gates:docs` / `check:docs` 通过；未降低 `--max-warnings`、未关闭规则、未加豁免。平台 self-scan 完整 `pnpm lint` stderr / 可复现容器仍不可得，登记 blocked（原因 / 所需材料 / 触发条件见 M86 验证记录 §2），不宣称 self-scan 通过。审计 deep Round 1 Pass（0 blocker / 3 warning / 1 suggest；RG-W1 / RG-W2 已修）→ quick Round 2 Pass（0 blocker / 0 warning；RG-W3 随本记录收口；`artifacts/review-gate/2026-12-21-m87-1-lint-warning-governance.md`）。**2026-12-22 后续**：已通过 `4a37b383` 干净检出克隆复现平台 self-scan `pnpm lint` exit 1 根因（workspace `dist` 缺失使 root lint 22 warnings，`pnpm build` 后 8 warnings）并在根 `package.json` 增加 `prelint` / `prelint:check` 前置 `pnpm build`（落盘 `1cb286ef`）；干净克隆复测 exit 0，待下一轮平台 self-scan 复验，详见 [根因复现与修复记录](../../design/governance/2026-12-22-self-scan-lint-root-cause.md)。
- **归档时状态（2026-12-25）**：根因修复 `1cb286ef` 已含于 `origin/master`（标准 Review Gate Pass：0 blocker / 2 warning / 2 suggest；`artifacts/review-gate/2026-12-22-self-scan-lint-root-cause.md`）；平台 self-scan 后续复验 12-23 run `68a7f12f190019e2`、12-24 run `68a93ac61cc01e0a`、12-25 run `68aad6c2d98019fe` 仍 `pnpm lint` exit 1（日志仅见 `@stylistic/eslint-plugin` 两条提示，无完整 stderr），**平台复验未收敛，维持外部 blocked**；不写完成、不降低 `max-warnings`。残余登记 `backlog.md`「M87 归档残余（2026-12-25 登记）」。

### M87.2 目标仓库运行环境失败诊断与复验（P2 🛠️🧪）

- **目标**：对巡检暴露的目标仓库运行环境失败（`better-sqlite3@13.2.0` 在 slim 的 `gyp ERR!` 与 `npm: not found` 基座回归复验）形成可核对的归因、处置建议与最小回归，减少误判为 dependfix 修复失败。
- **范围**：`docs/design/governance/platform-image-variants.md`（§3.3 / §5.1 补充 / 校正 `allowBuilds` 与变体指引）、`docs/troubleshooting/verification.md`（如适用）、必要的 `classifyInstallFailure` / 镜像构建断言 / 单测（`scripts/check-better-sqlite3-allow-builds.test.mjs` 或相关平台测试）、`docs/plan/backlog.md` 巡检观察同步。不改目标仓库、不代改 `npm` 保留决定、不改默认镜像 digest。
- **验收标准**：
  - AC1：文档区分「目标仓库 `allowBuilds.better-sqlite3: true` 触发隐式 node-gyp + slim 无编译链」与「上游原生模块无 prebuild / 真不兼容」并提供可复制排查 / 变体选择指引；`npm` 保留回归有复验说明或测试证据。
  - AC2：必要诊断提示 / 构建不变量有单测或定向测试覆盖并通过；不改变默认 slim、基础镜像 tag / digest 与目标仓库。
  - AC3：`pnpm run gates:docs` 与相关定向测试通过；不伪造 momei / rss-image-download 实仓复验结论（无真实运行回执时明确未证实）。
- **不做什么**：不改目标仓库配置、不代跑外部仓库修复、不以 `--ignore-scripts` 绕过、不新增镜像变体或引入新依赖。
- **依赖**：`platform-image-variants.md` §3.3 / §5.1；`backlog.md` 目标仓库巡检 12-18 / 12-19；`scripts/check-better-sqlite3-allow-builds.test.mjs`；无外部阻塞（实仓回执为可选验证）。
- **交付物**：1-2 commits / 2-4 files / 60-160 行（文档 + 测试 / 诊断）。
- **风险与缓解**：把目标仓库配置与镜像能力混淆 → 在文档和测试中显式列两个根因与区分命令；镜像策略变更可能影响供应链 → 本原子不变更默认镜像。
- **执行记录（2026-12-21）**：`306464aa` 在 [platform-image-variants.md](../../design/governance/platform-image-variants.md) 新增 §5.2 两类根因对照与可复制排查、§3.3 npm 保留复核（含实仓未证实边界）、§7 验证证据，并在 [verification.md](../../troubleshooting/verification.md) 新增「原生模块安装失败」节；`scripts/check-better-sqlite3-allow-builds.test.mjs` 新增 prebuild 存在与 Dockerfile / smoke-test npm/npx 断言锁定；backlog 巡检观察同步归因。定向测试 28 passed（含 classifyInstallFailure 既有用例），`gates:docs` 23 项、`lint:check` / `typecheck` / `pnpm --filter @dependfix/platform build` 通过；未改默认 slim / digest / 目标仓库。审计 standard Pass（0 blocker / 0 warning；`artifacts/review-gate/2026-12-21-m87-2-runtime-diagnosis.md`）。

### M87.3 真实 rootless / opt-in 沙箱环境取证（P2 🧪）

- **目标**：在外部环境条件可用时完成真实 rootless daemon + `SANDBOX_E2E_TOKEN` + `WITH_DOCKER_CLI=true` 下的 gated report-only / self-check 取证；不可得时保持 blocked 并记录证据，不伪造通过。
- **范围**：只读 / 受控环境探测（uid、`docker context`、`/run/user/*/docker.sock`、`docker info`、rootless 启动器、`SANDBOX_E2E_TOKEN`、`WITH_DOCKER_CLI`）、复跑 `apps/platform/docker/compose-isolation.test.mjs`、验证记录与 `docs/plan/backlog.md` 状态回填。不改 Dockerfile / compose / 平台默认安全边界。
- **验收标准**：
  - AC1：记录探测环境与结果；若可用，执行 `sandbox-report` gated report-only 并记录 self-check `available: true` 与运行证据（TOKEN 不落盘 / 不进入提交）。
  - AC2：若不可得，明确登记 blocked 与解除条件（非 root + subuid/subgid、rootlesskit/slirp4netns 或 pasta、`WITH_DOCKER_CLI=true` 镜像 / sandbox profile、`SANDBOX_E2E` + token），不写通过。
  - AC3：compose 静态安全护栏回归通过；gated 用例保持按 env skip，不挂载宿主 rootful socket、不提权。
- **不做什么**：不使用宿主 `/var/run/docker.sock` 冒充 rootless；不修改 Dockerfile 默认 / compose 安全不变量；不在缺 token 时伪造 e2e。
- **依赖**：M85.6 / M85.7 与 M86.3 探测结论；外部 rootless daemon / token / `WITH_DOCKER_CLI=true` 镜像（D4 本次未授权提供环境）。
- **交付物**：1 commit / 2-3 files / 40-100 行验证记录与状态回填（无运行时变更）。
- **风险与缓解**：外部环境长期不可得 → 保持 blocked，不阻塞首切片；误用 rootful socket → 以静态护栏与命令证据双重校验。
- **归档时状态（2026-12-25）**：**未执行（外部环境 blocked）**。D4 未授权提供 self-scan / rootless 环境；M86.3 探测结论仍适用（`uid=0` root、仅 rootful `/var/run/docker.sock`、无 `/run/user/*/docker.sock`、`SANDBOX_E2E_TOKEN` 未设置、`WITH_DOCKER_CLI` 默认 false；compose 静态安全护栏 6 passed；gated `sandbox-report` 按 env skip）。解除条件（非 root + subuid/subgid、rootlesskit/slirp4netns 或 pasta、`WITH_DOCKER_CLI=true` 镜像 / sandbox profile、`SANDBOX_E2E=true` + token）见 [M86 收尾验证记录](../../design/governance/2026-12-20-m86-closing-verification.md) §3；不写通过、不使用宿主 rootful socket 冒充 rootless。残余登记 `backlog.md`「M87 归档残余（2026-12-25 登记）」。

### M87.4 清理过期 minimumReleaseAgeExclude 并冻结安装复验（P2 🛠️）

- **目标**：移除已超过 60 分钟成熟窗口的临时放行条目，恢复 `minimumReleaseAgeExclude` 最小化并验证冻结安装不受影响。
- **范围**：`pnpm-workspace.yaml`（移除 `eslint-config-cmyr@3.0.0-beta.4` 与 `conventional-changelog-cmyr-config@3.1.3` 两条及对应注释；若列表为空按既有格式清理键或保留空列表由检查结果决定）、`pnpm-lock.yaml`（预期无 diff）、必要时记录至 `docs/plan/backlog.md` / 验证记录。不改全局 `minimumReleaseAge: 60`，不改依赖版本。
- **验收标准**：
  - AC1：两条 exclude 移除后 `pnpm install --frozen-lockfile` 通过（registry 可达）且 `pnpm-lock.yaml` 无无关 diff；`git diff` 仅预期文件。
  - AC2：`minimumReleaseAge: 60` 保持不变；无新增整包放行或放宽全局窗口。
  - AC3：`pnpm audit --prod --audit-level=moderate --ignore-registry-errors --registry=https://registry.npmjs.org` 通过；`git diff --check` 通过（如涉及文档更新跑 `gates:docs` 对应子集）。
- **不做什么**：不为通过安装放宽 `minimumReleaseAge`；不升级 / 降级依赖；不动 `overrides` 安全钉定。
- **依赖**：`pnpm-workspace.yaml:108-112`；两条 release 发布均已超过 60 分钟窗口（2026-12-20 发布，2026-12-21 盘点时已成熟）；registry 可达（本机/CI 既有依赖安装条件）。
- **交付物**：1 commit / 1-2 files / 10-30 行。
- **风险与缓解**：移除后解析策略异常 → 回滚该两条并记录；lockfile 出现无关变化 → 停止并复核而非接受。
- **执行记录（2026-12-21）**：`7a25f072` 删除 `minimumReleaseAgeExclude` 两条精确版本放行及注释（ESLint 配置包 2026-12-18 发布、changelog 配置包 2026-12-20 发布，均已超 60 分钟窗口）。`pnpm install --frozen-lockfile` 通过（Lockfile is up to date / 1641 条 supply-chain 策略通过），pnpm-lock.yaml 无 diff；`pnpm audit --prod --audit-level=moderate --ignore-registry-errors --registry=https://registry.npmjs.org` 通过（No known vulnerabilities found）；`git diff --check` 通过；`minimumReleaseAge: 60` 保持不变。审计 quick Pass（0 blocker / 0 warning；`artifacts/review-gate/2026-12-21-m87-4-minimum-release-age-exclude.md`）。

### M87.5 依赖安全豁免（picomatch stale）与告警零基线复核（P3 🛡️📚）

- **目标**：在维持安全门禁的前提下复核长期 `picomatch` 豁免（4.0.8 未发布、当前为 stale warning）与仓库安全告警零基线，更新可审计记录而不放宽策略。
- **范围**：`docs/plan/backlog.md`（依赖审计豁免复核 / 已知边界更新）、必要时 `.github/release-security-exemptions.json` / `pnpm-workspace.yaml` 注释仅作复核说明（不改变有效豁免），只读核对 Dependabot / Code Scanning / Secret Scanning open alerts 与 `pnpm audit`、`check:release-security` / `check:audit-cadence` 输出。
- **验收标准**：
  - AC1：核对 `picomatch` 最新版本仍为 4.0.7 / 4.0.8 未发布，确认 `audit.ignore` 与 `.github/release-security-exemptions.json` 一致；在 backlog 记录 stale warning 事实、保留依据与解除条件（4.0.8 发布后加 override 并移除两处豁免）。
  - AC2：记录 Dependabot / Code Scanning / Secret Scanning open 告警计数（预期均 0）与 `pnpm audit --prod --audit-level=moderate --ignore-registry-errors --registry=https://registry.npmjs.org` 结果；`pnpm run check:release-security` 通过（若可运行，stale warning 与结论分别记录）。
  - AC3：不新增 / 放宽任何豁免，不修改 `audit.ignore` 生效条目；如发现新 critical / high 告警，记录并按安全规范另行上报，不擅自豁免；`pnpm run check:doc-governance` / `gates:docs` 对文档改动通过。
- **不做什么**：不在 4.0.8 未发布时移除 `picomatch` 豁免；不为消除 stale warning 盲目删审计配置；不处理 normal PR / issue 状态。
- **依赖**：`pnpm-workspace.yaml:102-107`；`.github/release-security-exemptions.json`；`backlog.md`「依赖审计豁免复核」；npm registry / GitHub API 只读访问（已有）。Release run `50512833975` 注解提示 stale warning。
- **交付物**：1-2 commits / 2-3 files / 30-100 行复核记录与状态同步。
- **风险与缓解**：stale warning 被误读为可移除 → 复核记录显式写明 4.0.7 与 4.0.8 未发布；`check:release-security` 需要 `GH_PAT` / 网络 → 不可得时记录未运行原因并使用 gh api 只读告警计数 + `pnpm audit` 作为替代证据。
- **执行记录（2026-12-21）**：`03c1b81b` 在 [backlog.md](../backlog.md)「依赖审计豁免复核（picomatch，持续观察）」追加复核记录：`npm view picomatch version` = 4.0.7（4.0.8 未发布），`audit.ignore` 与 `.github/release-security-exemptions.json` 一致且未修改；Dependabot / Code Scanning / Secret Scanning open 均为 0；`pnpm audit --prod --audit-level=moderate --ignore-registry-errors --registry=https://registry.npmjs.org` 通过；`check:release-security` PASS（告警汇总全 0）并输出 stale warning，不据此移除豁免。审计 quick Pass（0 blocker / 1 warning：todo 状态回填已在本记录收口；`artifacts/review-gate/2026-12-21-m87-5-security-exemption-review.md`）。

## 归档收口（2026-12-25）

- **收口状态**：4/5 原子完成（M87.1 / M87.2 / M87.4 / M87.5）；**M87.3 真实 rootless / opt-in 沙箱取证 blocked（外部环境未得，未执行）**；M87.1 本地 warning 治理与根因修复完成，但平台 self-scan 复验仍 blocked（12-25 run `68aad6c2d98019fe` `pnpm lint` exit 1）。不把 blocked 写成完成或闭环。
- **证据保留**：M87.1 `ea546c16` + `4a37b383`（复现基线）/ `1cb286ef`（根因修复）；M87.2 `306464aa`；M87.4 `7a25f072`；M87.5 `03c1b81b`；执行 / 状态登记 `b16d52c5`、`e56ebb44`、`8224741f`、`4c9cd311`。Review Gate 记录见 `artifacts/review-gate/2026-12-21-m87-*.md` 与 `2026-12-22-self-scan-lint-root-cause.md`（gitignored）。
- **归档动作**：`todo.md` §M87 → 本分片；`todo.md` 骨架化为无进行中阶段；`todo-archive.md` 索引新增 M87 行（倒序首位）；`roadmap.md` M87 行 / 当前阶段 / 详情链接同步；`roadmap-phases-m87.md` 概览归档；`archive-log.md` 追加批次记录；`archive/index.md` §4 基线同步；`backlog.md` 新增「M87 归档残余（2026-12-25 登记）」并更新文档位置速查。
- **残余去向**：M87.3 rootless blocked 与 M87.1 平台 self-scan 外部复验 blocked 均保留于 `backlog.md`「M87 归档残余（2026-12-25 登记）」，不删除、不写成已闭环；候选 B 保持待确认、候选 D 未授权（未纳入 M87）；issue #331 维持既有待人工验收跟踪，未关闭。
- **Review / 门禁**：独立 Review Gate 记录 `artifacts/review-gate/2026-12-25-m87-archive.md`；文档门禁（`lint:md:check` / `check:docs` / `check:doc-governance` / `docs:check:mirror` / `docs:build` / `docs:check:anchors` / `docs:check:fallback` / `check:doc-size` / `check:orphan-ids` / `check:human-docs` / `git diff --check`）结果见该记录与任务交付。
