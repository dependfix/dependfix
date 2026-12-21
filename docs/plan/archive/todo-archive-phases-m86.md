# M86 收尾验证小阶段（2026-12-20 立项 / 2026-12-21 归档）

> **归档**：2026-12-21（按 [规划规范 §1.1 阶段切换闸门](../../standards/planning.md#_1-1-硬性约束) 与 [§4 阶段归档流程](../../standards/planning.md#_4-阶段归档流程) 执行）。阶段正文自 `todo.md` 迁出；原文逐行保留（相对链接按 `archive/` 目录改指：`../design/*` → `../../design/*`）。
>
> **阶段定位**：用户 2026-12-20 授权启动的收尾验证小阶段（4 原子：M86.1 E1 搜索冒烟 + n=1 阻塞登记 / M86.2 E2 self-scan lint 差异复核 / M86.3 真实 rootless Docker 探测 / M86.4 本机与 CI Node engines 校验）。
>
> **收口结论**：4/4 原子按授权范围执行并回填：M86.1 搜索配置修复与自动化冒烟通过，n=1 人工受试者 blocked；M86.2 本地 lint 对照 exit 0（10 warnings 达上限），平台 self-scan 完整 stderr 不可得，deferred；M86.3 环境探测与 compose 静态护栏 6 passed，真实 rootless blocked；M86.4 Node engines 边界与 CI 声明核验完成，本机 Node 26.13.1 按设计失败。未把未验证项写成已完成。
>
> **容量**：M86 相关 3 commits（`5c49c5bf` + `433de568` + `6210d7fd`；`git diff --shortstat e0f7f6a4..6210d7fd` = 11 files / +392 −25，2026-12-21 实测；阶段外后续 delete-confirmation / changelog preset 等提交不计入）。
>
> **推送与 CI**：M86 三个提交均已包含于已推送的 `origin/master`；本归档与 M87 立项文档提交未 push。
>
> **残余**：E1 n=1 人工可用性测试与 fixture/token/人工浏览器 blocked；E2 平台 self-scan lint 差异 deferred；真实 rootless Docker / `SANDBOX_E2E_TOKEN` / `WITH_DOCKER_CLI=true` 镜像构建 blocked；issue #331 保持 open（2026-12-21 研判更新）；均见 `backlog.md` 与 [M86 记录](../../design/governance/2026-12-20-m86-closing-verification.md)。

## 当前阶段：M86 收尾验证小阶段（2026-12-20 用户授权启动）

> **口径说明**：用户 2026-12-20 裁定「批准 E3；处理 issue #331；可启动收尾验证小阶段」。本阶段仅承接 E1、E2、真实 rootless 环境验证与本机 / CI Node 版本及 `check-node-engines` 环境核验四项收尾事项，不纳入 backlog 其他候选或新功能；issue #331 作为 E1 相关入口独立跟踪，不在本阶段擅自关闭。
>
> **阶段优先级**：P2-P3（M86.3 真实 rootless P2 / M86.4 Node engines 门禁 P2；M86.1 E1 P3 / M86.2 E2 P3）。
>
> **目标**：把 M82 / M83 / M85 遗留的收尾验证转为可审计执行记录：当前环境可自动验证的项完成并留证；受试者、平台回执、rootless daemon 等外部 / 人工项明确阻塞条件与所需输入，不伪造通过。
>
> **来源**：用户 2026-12-20 授权启动；`backlog.md`「M82 P1 人工可用性测试与 docs:dev 搜索冒烟」「M83 平台权限与交付链路可信收口残余」「沙箱可用性自检与 opt-in 构建取证」；M85.5 / M85.6 / M85.7 归档残余；M83.6 `check-node-engines` 门禁与本机 Node 26.13.1 低于 engines 基线。
>
> **规划输入（2026-12-20）**：`master` 工作区基于 E3 闭环提交 `e0f7f6a4`；open PR 0 / open issue 1（#331）；M85 已于 2026-12-20 归档；backlog 候选池 3 项（本阶段不从候选池上收）。
>
> **§3.4 交叉核验（2026-12-20 实测）**：
> ① 归档扫描：`rg -n "docs:dev 搜索冒烟|check-node-engines|真实 rootless|rootless Docker|self-scan" docs/plan/todo-archive.md docs/plan/archive/todo-archive-phases-*.md` → 50 行，均为 M82 / M83 / M85 的既有记录或残余说明，无收尾验证同题闭环。
> ② git log 核验：`git log --all --oneline --grep='收尾验证\|rootless 环境\|check-node-engines'` → 仅 `85b4b98a`（M83.6 engines 门禁实现），无 rootless / E1 / E2 收尾验证实现提交。
> ③ 代码 / 文档 anchor：`scripts/check-node-engines.test.mjs` 已断言当前 Node 满足根 engines（本机 26.13.1 按设计失败）；`apps/platform/tests/e2e/sandbox-report.e2e.test.ts:24-29` 依赖 `SANDBOX_E2E_TOKEN` 并按 env skip；`backlog.md:228-233` 记录 E1 待人工验收、`:237-239` 记录 E2 deferred、`:185-190` 记录 rootless / `WITH_DOCKER_CLI=true` 未证实。
> ④ 决策前提一致：用户 2026-12-20 明确授权启动收尾验证小阶段；M85 已归档，E3 已闭环；无「参考 NNN 实施」类矛盾前提。
> ⑤ backlog 同步：本阶段不上收候选池条目；E1 / E2 / rootless 条目保留在「待人工验收」并在执行后回填状态，Node engines 环境说明写入验证记录与必要指南。
> ⑥ 规划前基线：`todo.md` 21 行 / 659 字符；`roadmap.md` 127 行 / 24,970 字符；`backlog.md` 395 行 / 34,167 字符 / 候选 3 项；`gates:docs` 23 项；`check:doc-governance` 阻断 0 / warning 0；open issue 1 / PR 0。
>
> **容量基线（逐原子交付物求和，规划估算；行数口径 = 新增行 insertions；测量方 = 规划角色，执行期以 `git diff --shortstat` 校准）**：阶段合计 **4-7 commits / 10-15 files / 300-650 行**；逐原子 commits 1-2 + 1 + 1 + 1-2、files 3-5 + 2-3 + 3 + 3-5、行数 100-250 + 40-100 + 60-140 + 100-220。**类型**：🧪2（M86.1 / M86.2）+ 🛡️/🧪1（M86.3）+ 🛠️/🧪1（M86.4）。
>
> **用户可达性判定（规划规范 §2.6）**：M86.1 为文档站 UI 验证（本地搜索入口 + 正文搜索结果；验收为真实浏览器证据）；M86.2 / M86.3 / M86.4 为验证型 / **API-only ②**（平台回执与日志、环境探测命令、单元测试与文档说明，无新增平台 UI）。
>
> **执行顺序**：M86.1 与 M86.4 可并行；M86.2 与 M86.3 依赖外部回执 / 宿主条件，可先探测并记录阻塞，不阻塞其他原子。
>
> **已决决策（用户 2026-12-20）**：
> - 启动收尾验证小阶段，聚焦 E1、E2、真实 rootless、Node engines 四项；不扩展到 backlog 其他大项。
>
> **D 阶段默认决策点（执行时确认或调整并留痕）**：
> - D16（M86.1）：`docs:dev` 搜索冒烟用现有 Playwright + Chromium 自动化补充取证；n=1 受试者缺位时只登记阻塞，不写通过、不关闭 issue #331。
> - D17（M86.2）：无新平台 self-scan 完整 lint stderr 时维持 deferred；不改 `max-warnings` / 镜像口径 / 修复逻辑。
> - D18（M86.3）：无可用 rootless daemon 或 `SANDBOX_E2E_TOKEN` 时只登记 blocked 与所需环境条件；不使用宿主 `/var/run/docker.sock` 冒充、不伪造 gated e2e 通过。
> - D19（M86.4）：保持 `engines.node` 与 `check-node-engines` 门禁不弱化；本机 Node 26.13.1 失败按环境不满足记录，CI 26.15.0 为满足基线。
>
> **前置 / 风险**：
> - M86.1：本地 dev server 端口占用与搜索索引异步加载 → 使用显式端口并等待结果可见；人工受试者不可得 → 明确登记阻塞。
> - M86.2：平台完整 stderr 不可得 → 保留 M85.5 结论与所需材料，不把未证实写成绿。
> - M86.3：当前容器以 root 运行且仅有 rootful socket → 按实测记录阻塞；不做宿主 socket 挂载或提权。
> - M86.4：本地无 Node 26.15.0 二进制 → 以边界单测 + CI 工作流声明静态核验 + 文档说明收口，不伪造本地全绿。

### 进度总览

| 大条目 | 小条目 | 状态 | 提交 | 审计 | 容量 |
|:--|:--|:--|:--|:--|:--|
| M86.1 E1 收尾验证（docs:dev 搜索冒烟 + n=1 阻塞登记） | — | [x] 完成（搜索冒烟通过；n=1 blocked） | `5c49c5bf` | Pass（搜索修复） | 1 / 2 / +57−2 |
| M86.2 E2 self-scan lint 差异复核（按既有结论收口） | — | [x] 完成（本地对照；平台 deferred） | `433de568` | Pass（M86 收口） | 1 / 2 / 40-100 |
| M86.3 真实 rootless Docker 环境验证（探测 / 阻塞登记） | — | [x] 完成（探测 / 护栏；rootless blocked） | `433de568` | Pass（M86 收口） | 1 / 3 / 60-140 |
| M86.4 本机 / CI Node 版本与 check-node-engines 门禁核验 | — | [x] 完成 | `433de568` | Pass（M86 收口） | 1 / 3 / 100-220 |

> **规划记录（2026-12-20）**：用户授权启动收尾验证小阶段；待办按四项既有残余登记；审计结果执行期回填。
> **审计证据**：M86.1 搜索修复 `artifacts/review-gate/2026-12-20-issue-331-search.md`；M86 收尾验证 `artifacts/review-gate/2026-12-20-m86-closing-verification.md`（均 gitignored）。

### M86.1 E1 收尾验证（docs:dev 搜索冒烟 + n=1 阻塞登记）（P3 🧪）

- **目标**：在既有 E1 范围内完成当前环境下可执行的 `docs:dev` 搜索冒烟并留下可复现证据；n=1 人工可用性测试若无可执行受试者，如实登记阻塞条件与责任归属，不写通过。
- **范围**：`docs/.vitepress/config.ts`（本地搜索启用与索引范围，若验证暴露缺陷）、`scripts/docs/check-local-search-config.test.mjs`（配置回归测试）、`docs/design/governance/2026-12-20-m86-closing-verification.md`（验证记录）、`docs/plan/backlog.md`（E1 状态回填）。
- **验收标准**：
  - AC1：`pnpm docs:dev`（或等价本地 dev server）+ 真实浏览器打开文档首页，存在本地搜索入口且可点击 / 键盘打开搜索框；控制台无 error。
  - AC2：搜索 `403`、`OOM`、`lockfile`、`token` 各取前 3 条结果，均包含对应页面（分别 `/guide/token-configuration`、`/troubleshooting/verification`、`/guide/report-only`、`/guide/token-configuration`），结果记录写入验证文档 / 工件。
  - AC3：n=1 人工受试者测试未执行时登记原因、责任人、触发条件，不宣称通过、不关闭 issue #331。
- **不做什么**：不替代人工可用性测试；不改用户文档正文重写；不改平台运行时 / CLI / Action；不引入新依赖（浏览器验证使用现有 Playwright 安装）。
- **依赖**：E1 既有定义（`backlog.md`「M82 P1 人工可用性测试与 docs:dev 搜索冒烟」）；M85.5 记录；本机 Playwright / Chromium 与 docs dev server。
- **交付物**：1-2 commits / 3-5 files / 100-250 行（配置修复 + 测试 + 验证记录）；验证记录路径 `docs/design/governance/2026-12-20-m86-closing-verification.md`（与 M86.4 共用）。
- **风险与缓解**：本地 dev server 端口占用 / 启动慢 → 使用显式端口并等待就绪；搜索索引异步加载 → 等待结果可见后再采集；人工受试者不可得 → 明确登记阻塞，不以自动化替代。
- **执行记录（2026-12-20）**：`5c49c5bf` 修复 VitePress 本地搜索顶层配置与索引范围（`docs/.vitepress/config.ts` + `scripts/docs/check-local-search-config.test.mjs`，旧配置导致搜索框不渲染）；Playwright 实测 `403` / `OOM` / `lockfile` / `token` 前 3 条均命中 `/guide/token-configuration`、`/troubleshooting/verification`、`/guide/report-only`、`/guide/token-configuration`，控制台 0 error；证据 `artifacts/docs-search-smoke-2026-12-20.json` 与 [M86 收尾验证记录](../../design/governance/2026-12-20-m86-closing-verification.md)。n=1 人工受试者仍 blocked（缺受试者、fixture URL、只读 token、人工浏览器），未写通过、未关闭 issue #331；AC1-AC2 达成、AC3 按阻塞登记。

### M86.2 E2 self-scan lint 差异复核（按既有结论收口）（P3 🧪）

- **目标**：按 M85.5 既有结论复核 E2（平台 self-scan `pnpm lint` 与本地 exit 0 差异）：重新核验本地非修复 lint 对照与平台回执可得性；无新平台完整 stderr 时保持 deferred 并明确条件，不把 self-scan 写成绿。
- **范围**：`docs/design/governance/2026-12-20-m86-closing-verification.md`（E2 复核记录）、`docs/plan/backlog.md`（M83 残余状态同步）；必要时只读查询平台回执；不改平台代码 / 镜像 / `max-warnings`。
- **验收标准**：
  - AC1：本地对照命令 `NODE_ENV=production NODE_OPTIONS=--max-old-space-size=8192 pnpm exec eslint . --max-warnings 10`（或 `pnpm run lint:check` 等效）执行并记录 exit code / warnings 读数（预期 exit 0）。
  - AC2：核对是否有新的平台 self-scan 完整 lint stderr / run 回执可读；若有则记录根因与用户裁决建议，若无则记录 deferred 原因与触发条件（保留 M85.5 结论）。
  - AC3：不修改 `max-warnings` / 镜像口径 / 修复逻辑，不将未证实项写成通过。
- **不做什么**：不猜测平台 stderr；不降低 lint 门禁；不改平台镜像 / 部署。
- **依赖**：M85.5 的 E2 记录；平台 self-scan 回执（外部）；本地 Node 26.13.1 环境说明（M86.4）。
- **交付物**：1 commit / 2-3 files / 40-100 行验证与状态记录。
- **风险与缓解**：本地 Node 低于 engines 只产生 warning 不改变 lint exit；平台日志不可得 → 记录未证实与所需材料（完整 stderr / run id / 容器复现环境）。
- **执行记录（2026-12-20）**：`NODE_ENV=production NODE_OPTIONS=--max-old-space-size=8192 pnpm exec eslint . --max-warnings 10` → exit 0 / 0 errors / 10 warnings（达到上限，未超限；日志 `artifacts/m86-e2-lint-2026-12-20.log`）；未取得新的平台 self-scan 完整 lint stderr / 新 run 回执，维持 deferred，所需材料与触发条件见 [M86 收尾验证记录](../../design/governance/2026-12-20-m86-closing-verification.md)；未改 `max-warnings` / 镜像口径。AC1-AC3 达成（按未证实口径）。

### M86.3 真实 rootless Docker 环境验证（环境能力探测 / 阻塞登记）（P2 🧪）

- **目标**：在当前宿主探测真实 rootless Docker / `SANDBOX_E2E_TOKEN` / `WITH_DOCKER_CLI=true` 镜像构建条件；若不可得，记录实际阻塞证据、所需环境条件与受影响的验证边界，不伪造通过。
- **范围**：只读环境探测（当前用户、`docker context`、`/run/user/*/docker.sock`、`docker info`、rootless 启动器可执行性）、复跑 `apps/platform/docker/compose-isolation.test.mjs` 与 gated e2e skip 检查；`docs/design/governance/2026-12-20-m86-closing-verification.md`、`docs/plan/backlog.md`（沙箱待人工验收状态）。不改 Dockerfile / compose / 平台代码 / 外部配置。
- **验收标准**：
  - AC1：记录真实探测输出（当前 uid、rootful / rootless socket、daemon 可用性、rootless 启动器限制），明确是否存在可用的 rootless daemon + `SANDBOX_E2E_TOKEN`。
  - AC2：若不可得，登记阻塞项（需要的宿主 / 用户 / socket / token / `WITH_DOCKER_CLI=true` 构建环境）与解除条件；若可得，执行 gated report-only 并记录 run / 自检证据。
  - AC3：复跑 compose 静态安全护栏测试通过（默认 compose 不挂载 socket / 不 privileged / CLI=false；sandbox override rootless-only），确认 gated 用例按 env skip 而非伪造通过。
- **不做什么**：不使用宿主 `/var/run/docker.sock` 冒充 rootless；不挂载 socket / 不提权 / 不修改 Dockerfile 默认；不在缺 token 时伪造 e2e 通过。
- **依赖**：M85.6 / M85.7 设计与护栏；宿主 rootless daemon / 非 root 用户 / `SANDBOX_E2E_TOKEN`（外部）。
- **交付物**：1 commit / 3 files / 60-140 行验证记录与状态回填；无运行时变更（若需修复则另立）。
- **风险与缓解**：当前环境以 root 运行且仅有 rootful socket → 按证据登记 blocked；容器 / 嵌套 Docker 限制 → 记录限制来源与所需宿主条件，不改平台默认安全边界。
- **执行记录（2026-12-20）**：探测确认 `uid=0`、仅 rootful `/var/run/docker.sock`、无 `/run/user/*/docker.sock`、Docker 29.7.2 非 rootless、`dockerd-rootless.sh` 作为 root 拒绝执行、`SANDBOX_E2E_TOKEN` 未设置、`WITH_DOCKER_CLI` 默认 false（证据 `artifacts/m86-rootless-probe-2026-12-20.txt`）；`pnpm exec vitest run apps/platform/docker/compose-isolation.test.mjs` → 6 passed；gated e2e 按 env skip。真实 rootless 验证 blocked（所需条件见 [M86 收尾验证记录](../../design/governance/2026-12-20-m86-closing-verification.md)），未伪造通过。AC1-AC3 达成（按 blocked 口径）。

### M86.4 本机 / CI Node 版本与 check-node-engines 门禁核验（P2 🧪）

- **目标**：核验本机与 CI 的 Node 版本相对 `engines.node`（`^22.24.0 || ^24.24.0 || ^26.15.0`）的满足关系，补齐 `scripts/check-node-engines.test.mjs` 边界用例与 CI 版本一致性校验 / 文档说明，使本机 26.13.1 失败可被明确归因为环境不满足而非代码回归。
- **范围**：`scripts/check-node-engines.test.mjs`（边界版本用例 / 必要时新增 CI node-version 一致性断言）、`docs/design/governance/2026-12-20-m86-closing-verification.md`（环境矩阵与复现命令）、必要时 `docs/guide/tech-stack.md` / `docs/guide/real-env-matrix.md`（本机升级说明，如缺失）。不改 engines 声明、不弱化门禁、不改 CI Node 版本（如需变更另立用户决策）。
- **验收标准**：
  - AC1：单测覆盖边界：`22.24.0` / `24.24.0` / `26.15.0` 通过，`22.23.x` / `24.23.x` / `26.13.1` 失败；6 个 package.json engines 一致断言保持。
  - AC2：核对 `.github/workflows/*.yml`（与 `action.yml` 如适用）Node 版本声明均满足根 engines；若新增断言，其正负例在单测中可验证。
  - AC3：环境说明记录本机 Node 26.13.1 不满足 engines（`check-node-engines` 按设计失败）与 CI Node 26.15.0 满足；给出本地升级 / 复验命令（如 `nvm install 26.15.0`）。
- **不做什么**：不放宽或删除 `check-node-engines`；不把本机 Node 26.13.1 失败记作代码回归；不改 CI Node 版本或镜像底包（除非用户另行授权）。
- **依赖**：M83.6 门禁（`scripts/check-node-engines.test.mjs`）；本机 Node 26.13.1 / CI 26.15.0；`package.json` engines 基线。
- **交付物**：1-2 commits / 3-5 files / 100-220 行（测试 + 文档 + 状态记录）。
- **风险与缓解**：本地无 Node 26.15.0 二进制 → 以边界单测 + CI 声明静态核验代替本机通过，不伪造本地绿；CI 版本漂移 → 单测静态校验 workflow 版本声明，发现漂移即失败并记录。
- **执行记录（2026-12-20）**：`scripts/check-node-engines.test.mjs` 新增 `22.24.0` / `24.24.0` / `26.15.0` 通过与 `22.23.5` / `24.23.9` / `26.13.1` 失败边界用例，以及 `.github/workflows/*.yml` + `action.yml` 共 14 条 `node-version` 声明的根 engines 满足性静态校验（`-t "边界版本|CI"` 3 passed / 4 skipped）；本机 Node 26.13.1 下当前版本断言仍按设计失败（1 failed / 6 passed），CI 26.15.0 满足；`docs/guide/tech-stack.md` 补充本地校验与 CI 版本说明。未改 engines / CI Node 版本 / 镜像。AC1-AC3 达成。

## 归档收口（2026-12-21）

- 收口状态：4 原子已执行并回填，阶段归档；未闭环外部项按 blocked / deferred 保留，不写成完成。
- 后续归属：M87 以用户 2026-12-21 裁定 A+C 立项（见 [M87 todo](../todo.md) 与 [规划盘点](../../design/governance/2026-12-21-planning-inventory.md)）；issue #331 研判与推进同步见 issue 评论与 [M86 记录](../../design/governance/2026-12-20-m86-closing-verification.md)。
