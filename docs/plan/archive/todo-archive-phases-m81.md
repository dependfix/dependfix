# M81 MCP 可信与运行观测收口（2026-12-15 立项 / 2026-12-16 归档）

> **归档**：2026-12-16（用户指令「开始归档」）。阶段正文自 `todo.md` 迁出；原文逐行保留（阶段正文无相对链接；原始进度表重复行按原文保留）。
>
> **阶段定位**：收口 MCP 本地执行工作目录隔离与远程巡检可读性（`history` 状态 / 失败字段、验证失败日志摘要），把引擎跳过计数统一到告警级口径；同时将平台运行镜像 Node 基座抬到 2026-12-07 安全发布 26.15.0，清除 Runtime Surface Weekly finding。
>
> **收口结论**：M81 六原子全部闭环（M81.1 设计稿与接口契约、M81.2 运行镜像 Node 基座抬升、M81.3 MCP run_scan 工作目录隔离、M81.4 MCP history 状态与失败字段、M81.5 验证失败日志摘要与失败用例、M81.6 跳过计数按告警级收敛）；阶段窗口 `380bf261..9437ebd8` 首父链 **20 commits**、唯一 diff **48 files / +1425 −144**（M81 规划 1 + 六原子及其执行登记 / 收口 17 + 阶段状态同步 1 + 阶段外平台 Web 页脚候选登记 1；2026-12-16 实测）。逐原子容量与 commit 见进度总览表；M81.3 因引擎交付凭据通道跨包修复面拆为 2 commit（8 + 9 文件）。
>
> **审计终态**：M81 规划 standard R1 → R2 Pass；M81.1 standard R1 → R2 Pass；M81.2 standard Pass（含 Docker 超时收紧 quick 复审）；M81.3 deep R1 Reject（RG-B01 推送凭据缺失）→ R2 Reject（RG-B02 App 占位 token / RG-B03 通用 extraheader 外泄面）→ R3 Pass；M81.4 standard Pass；M81.5 分区并发（引擎 standard R1 → R2 Pass；平台 quick R1 → R2 Pass）合并 Pass；M81.6 standard R1 Pass（RG-W01 max-params 修复）→ R2 Pass；阶段状态同步 quick Pass。证据落点 `artifacts/review-gate/`（gitignored）与各原子执行记录。
>
> **推送与 CI**：阶段收口提交 `9437ebd8` 已推送 `origin/master`（归档时 ahead 0）；Test `49544481744` / Publish Docker Image `49544481791` / CodeQL `49544478398` / CodeQL Code Quality `49544478629` / Deploy VitePress Pages `49544481874` / Run TODO to Issue `49544481764` 均 success。
>
> **残余**：M81.3 `resolveRemoteBranchTip` 失败静默（既有行为）与 GitHub Enterprise 主机不在 scoped key 范围（退化为 origin 凭据，不泄露）；GitHub App 路径未做真实 push 联调；M81.5 `sanitizeOutput` 规则面窄于平台 `sanitizeString`（日志聚合路径由 `cleanLogMessage` 覆盖）、`truncateWithMarker` 极端小预算边界、平台样例为手写 warn 夹具；M81.6 跨线 / 成员调用侧 `relatedAlerts` 过滤无直接测试；`fix` 模式本地提交随隔离目录清理（持久交付用 `fix-and-pr`）。人类文档分层 P1 仅保留 backlog 候选，是否上收由后续规划研判（用户 2026-12-15 指示）。

## 当前阶段：M81 MCP 可信与运行观测收口（2026-12-15 用户决策）

> **口径说明**：用户 2026-12-15 指令「开始规划下一阶段的任务」，方向选择「A 可信与可观测收口」，Runtime Surface Weekly 失败选择「并入下一阶段」，并备注「A+B」。按分期执行口径，本期 M81 = A 组 4 条 backlog 候选 + 运行面 Node 安全基座；B「人类文档分层 P1」留在 backlog 作下期候选。
>
> **阶段优先级**：P1（含运行面安全基座与正确性收口；原子优先级 P1-P2）。
>
> **目标**：收口 MCP 本地执行工作目录隔离（不串仓）与远程巡检可读性（`history` 状态 / 失败字段、验证失败日志摘要），把引擎跳过计数统一到告警级口径；同时将运行镜像 Node 基座抬到 2026-12-07 安全发布（26.15.0），清除 Runtime Surface Weekly finding。
>
> **来源**：backlog 候选 4 条（2026-12-14 登记：`run_scan` 工作目录隔离 / `history` 状态与失败字段 / 验证失败日志摘要 / 受保护与多版本跳过计数）；Runtime Surface Weekly run `49318978690` 失败（2026-12-14T15:14Z，Node v26.13.1 < 26 线最新安全发布 v26.15.0）；用户 2026-12-15 决策（并入本阶段）。
>
> **§3.4 交叉核验（2026-12-15 实测）**：
> ① 归档扫描：`rg -n "已闭环|不计入本批|不计入 M\d+|ahead=0.*已推" docs/plan/todo-archive.md docs/plan/archive/todo-archive-phases-*.md` 及候选关键词扫描 → 仅 M80 归档残余 / 候选登记，无同题实现（M80 归档明确 4 项留 backlog / 待办）。
> ② git log 核验：`git log --all --grep='跳过计数按告警级'（配合候选关键词 工作目录隔离 / 失败分类字段 / 命令输出摘要）` → 仅候选登记（`9348dd1e` / `b9b84d70` / `7b583125`）与 `7d8f9f38`（只修 `repo-fix-group.ts` 的 mixed-instance 分支）；相关路径无同题实现。
> ③ 代码 anchor：`packages/mcp/src/tools/run-scan.ts:107-109` 为 `workDir: process.cwd()`；`history.ts:60-68` 的 `PlatformRun` 无 `failureCode / failureStage / failureKind` 且 `getHistoryRemote`（71-100）输出不含 `status`；`verify-project.ts:649-677` 两处 warn 未拼 `error`；四处跳过计数见 `override-protect.ts:55` / `family-upgrade.ts:432-433` / `upgrade-alert.ts:160,194-195` / `repo-fix.ts:453-470`；`apps/platform/Dockerfile:34` 为 `node:26.13.1-alpine@sha256:6bd9ab43…`。
> ④ 运行面：Runtime Surface Weekly run `49318978690` 结论 FAIL，finding `node:v26.13.1`（high，低于 v26.15.0）；`nodejs.org/dist/index.json` 2026-12-07 安全发布三线为 22.24.0 / 24.24.0 / 26.15.0（均 `security=true`）。
> ⑤ 结论：无重复实施，4 候选 + 运行面基座可上收；文档 P1（B）不同题、保留 backlog。
>
> **基线（2026-12-15 实测；测量方 = 规划角色；命令可复算）**：
> - 候选池 7 项 / 待上收 0 项；本阶段上收 4 项 + 新登记 1 项（Node 声明基线同步）→ 上收后候选池 4 项。
> - `packages/mcp` 10 tools（含 `capabilities`）；`pnpm --filter @dependfix/mcp test`、`pnpm --filter @dependfix/engine test` 基线由各原子执行期取值。
> - 运行镜像：`caomeiyouren/dependfix:latest` Node v26.13.1 / Alpine 3.24.4（run `49318978690` 采集）；Node 三线最新 security 发布 22.24.0 / 24.24.0 / 26.15.0（2026-12-07）。
> - 文档门禁：`gates:docs` 23 项；`check:doc-governance` 阻断 0 / warning 0；候选池双轴 7/7；`check:docs` 307 个 md；todo 21 行 / 580 字符；roadmap 127 行 / 24,973 字符；backlog 424 行 / 38,155 字符。
> - 经验：`.session/wisdom.md` 活跃 19 条（< 20 阈值）。
>
> **容量基线（逐原子交付物求和，规划轮估算；行数口径 = 新增行 insertions；测量方 = 规划角色；执行期以 `git diff --shortstat` 校准）**：阶段合计 **10 commits / 24-35 files / 740-1,340 行**（逐原子 commits 1+2+2+1+2+2；files 3+5-7+4-6+3-5+5-8+4-6；行数取各原子上 / 下界之和）。逐原子：M81.1 1 / 3 / 150-250；M81.2 2 / 5-7 / 60-120；M81.3 2 / 4-6 / 200-350；M81.4 1 / 3-5 / 60-120；M81.5 2 / 5-8 / 150-280；M81.6 2 / 4-6 / 120-220。**类型（按主类型计数）**：🛠️3（M81.1 / M81.3 / M81.6）+ 🛡️1（M81.2）+ 🚀1（M81.4）+ 🎨1（M81.5）；技术债 / 安全 / 能力扩展满足。**🎨 缺口显式登记**：独立用户体验项仅 1（M81.5），M81.4 远程可读性同属体验收益但主类型归能力扩展；**🧪 覆盖**随各原子同批（M81.5 含日志摘要与 digest 回归，无独立测试原子）；用户 2026-12-15 选定 A 组主题（安全 + 正确性 + 可观测），按 M68 / M79 先例显式登记缺口。
>
> **用户可达性判定（规划规范 §2.6）**：M81.2 为 API-only ①（机器 / CI 消费：Docker 构建 workflow、`runtime-surface-weekly.yml` 与部署脚本；交付形态为镜像与构建期门禁）；M81.3 / M81.4 为 API-only ③（MCP 工具面，工具描述 / 输出 / 错误提示即界面）；M81.5 为 API-only ②（既有运行详情日志面板、`/api/v1/runs/{id}/logs` 与 MCP `get_run_logs` 承载，无新 UI）；M81.6 为 API-only ②（既有报告 / 平台运行视图与告警结果消费，不新增 UI）；M81.1 为治理设计稿（非用户 UI）。
>
> **执行顺序**：M81.1（设计稿与契约）→ M81.2（运行面安全基座，先清周检 finding）→ M81.4（MCP history，小步）→ M81.6（引擎跳过计数，独立）→ M81.3（MCP run_scan 隔离，clone 面较大）→ M81.5（验证失败日志摘要，跨引擎 / 平台，最后）。
>
> **D 阶段决策点**（条目已给默认值，D 阶段确认或调整并留痕）：D1（M81.3）工作目录隔离形态：默认 fix / fix-and-pr 自动 `mkdtemp` clone（report-only 不 clone），是否额外暴露显式 `work_dir` 参数（默认不加，留作可选）；D2（M81.4）history 缺失字段映射为 `undefined`（JSON 省略，保持旧客户端兼容），不映射 `null`；D3（M81.5）日志摘要优先复用 `formatVerificationError` / `summarizeVerificationOutput`，D 阶段确认按 UTF-8 字节截断到 ≤1.5KB（留前缀余量，低于 log-digest 单条 2KB 上限），必要时调整截断 helper；D4（M81.6）同包相关告警集合按 `packageName` 收集（与 mixed-instance 同形），`family-upgrade` / `upgrade-alert` 需确认同包多 advisory 是否同受保护再定计数；D5（M81.2）仅抬运行镜像与构建期门禁（26 线 26.15.0，22 / 24 线基线不动）并同步 deployment 文档，engines / AGENTS / 用户文档声明基线不在本阶段（已登记 backlog 候选，破坏性变更需用户确认）。
>
> **前置 / 风险**：
> - M81.2：Docker Hub 直连在当前环境超时，digest 需经镜像 mirror（`docker.m.daocloud.io` 实测可读 manifest index）解析并在 CI 构建复核；镜像重建后 Runtime Surface Weekly 回执需推送后 dispatch 补录（未回执前不得声称周检转绿）。
> - M81.3：clone 需要 `GITHUB_TOKEN`（复用）；Windows 路径 / 清理用 `os.tmpdir()` + `mkdtemp` + `finally`；不改变 report-only 行为。
> - M81.4 / M81.6：字段 / 计数口径变化需回归 MCP 契约测试与引擎报表聚合测试，避免旧客户端 / 巡检误读。
> - M81.5：日志摘要可能暴露凭据 / 超长膨胀 → 复用既有脱敏与截断，长度低于 digest 2KB 上限，防 `errorTruncated` 误置；跨引擎 / 平台两模块按分区并发审计（>8 文件或两模块）。

### 进度总览

| 大条目 | 小条目 | 状态 | 提交 | 审计 | 容量 |
|:--|:--|:--|:--|:--|:--|
| M81.1 设计稿与接口契约 | — | [x] 完成 | `1a570068` | Pass（standard） | 1 / 3 / +157 |
| M81.2 运行镜像 Node 基座抬升 | — | [x] 完成 | `133b16ee` | Pass（standard） | 4 / 8 / +36 −24 |
| M81.3 MCP run_scan 工作目录隔离 | — | [x] 完成 | `869c4872` + `fb9910fe` | Pass（deep R3） | 2 / 17 / +568 −18 |
| M81.4 MCP history 状态与失败字段 | — | [x] 完成 | `cf2673fc` | Pass（standard） | 1 / 6 / +137 −3 |
| M81.5 验证失败日志摘要与失败用例 | — | [x] 完成 | `ad8c1b08` + `2178ef6e` | Pass（standard 分区） | 2 / 6 / +205 −16 |
| M81.6 跳过计数按告警级收敛 | — | [x] 完成 | `d0441afb` + `1d097021` | Pass（standard） | 2 / 10 / +156 −29 |

> **规划记录（2026-12-15）**：用户指令「开始规划下一阶段的任务」；方向选择 A「可信与可观测收口」+ Runtime Surface 失败「并入下一阶段」，备注「A+B」按两期处理（本期 A + 安全基座；文档 P1 留 backlog 下期候选）。候选池 7 → 4（上收 4、新登记 1：Node 声明基线同步）。规划审计结果执行期回填。

### M81.1 设计稿与接口契约（P2 🛠️📚）

- **目标**：冻结 M81 五项行为的契约与决策（工作目录隔离 / history 字段 / 失败日志摘要 / 跳过计数口径 / 运行面基线），供后续原子按同一口径实现；落治理设计稿并登记索引与 en 镜像。
- **优先级**：P2（设计先行，阻塞 M81.2 - M81.6 的边界确认）。
- **范围**：新增 `docs/design/governance/mcp-trust-observability-m81.md`（≤400 行）；`docs/design/governance/index.md`；`docs/i18n/en-US/design/mirror-manifest.md`。
- **验收标准**：
  - AC1：设计稿含五项行为契约（M81.2 运行面 Node 基座 + 构建期门禁 / M81.3 clone 隔离生命周期 / M81.4 可选字段 / M81.5 摘要截断与 digest 可见性 / M81.6 告警级跳过计数）、D1-D5 决策、边界与回滚、验证矩阵。
  - AC2：`pnpm run gates:docs` 通过；设计稿 ≤400 行；索引与 mirror manifest 有登记。
  - AC3：不含运行时源码改动；不在设计稿中提前写实现代码；明确不变量（report-only 不 clone、旧客户端字段兼容、脱敏 / 长度上限、保护策略不变）。
- **不做什么**：不实现代码 / 不改测试 / 不改门禁；不展开 B（人类文档分层 P1）。
- **依赖**：4 条 backlog 候选（2026-12-14）+ 运行面周检 run `49318978690`。
- **交付物**：1 commit / 3 files / 150-250 行。
- **风险与缓解**：设计稿超 400 行 / 范围膨胀 → 只冻结契约与决策，实现细节留原子；与现有 `mcp-server.md` 冲突 → 设计稿引用既有 §2.1 / §2.2 口径并交叉链接。
- **执行记录（2026-12-15）**：设计稿冻结五项行为契约（M81.2 运行面 Node 基座与构建期门禁 / M81.3 clone 隔离生命周期 / M81.4 四可选字段 / M81.5 摘要截断与 digest 可见性 / M81.6 告警级跳过计数）、D1-D5 决策、不变量与回滚、验证矩阵与残余风险；治理索引与 en 镜像清单登记。验证：`pnpm run gates:docs`（23 项）、`lint:md:check`、`check:docs`、`docs:check:mirror`、`check:doc-size`、`check:doc-governance` 通过；设计稿 155 行（≤400）。A 阶段 standard R1 Pass（建议已收口）→ R2 quick Pass；RG-W01 已随本条同步关闭。

### M81.2 运行镜像 Node 基座抬升（P1 🛡️）

- **目标**：把平台运行镜像基底从 Node 26.13.1 抬到 2026-12-07 安全发布 26.15.0，同步构建期基线门禁与部署文档，消除 Runtime Surface Weekly finding。
- **优先级**：P1（安全基线；周检 finding high）。
- **范围**：`apps/platform/Dockerfile`（FROM tag + manifest list digest + 注释）、`apps/platform/docker/check-node-version.mjs`（26 线基线 26.15.0；22 / 24 线不动；注释与失败提示公告链接同步 2026-12 安全发布）、`apps/platform/docker/check-node-version.test.mjs`、`apps/platform/docker/smoke-test.sh`（注释公告口径）、`docs/guide/deployment.md` + `docs/i18n/en-US/guide/deployment.md`（镜像 tag）。
- **验收标准**：
  - AC1：Dockerfile FROM 为 `docker.io/library/node:26.15.0-alpine@sha256:<manifest list digest>`（覆盖 amd64 / arm64）；`docker build`（或 CI Docker 构建）确认镜像 `node -v` = v26.15.0 且构建期 `check-node-version --min-line=26` 通过。
  - AC2：`NODE_SECURITY_BASELINE['26']` = 26.15.0；单测覆盖 `26.13.1` 失败 / `26.15.0` 通过，失败提示 / 注释公告链接指向 2026-12 安全发布；`smoke-test.sh` 断言仍通过。
  - AC3：`pnpm run check:runtime-surface`（本地重建镜像或 dispatch）PASS / 无 finding；deployment zh / en 镜像 tag 与 Dockerfile 一致；`gates:docs` 通过；推送后 Docker workflow 与 runtime-surface dispatch run id 回填。
- **不做什么**：不改 `package.json` engines / AGENTS / 用户文档支持基线（见 D5，已登记 backlog 候选）；不改镜像构建阶段 / 变体 / APK 逻辑；不修改 `scripts/check-runtime-surface.mjs`；不写豁免条目。
- **依赖**：Runtime Surface Weekly run `49318978690`；Node 三线 2026-12-07 安全发布；镜像 mirror 可解析 digest。
- **交付物**：2 commits / 5-7 files / 60-120 行。
- **风险与缓解**：Docker Hub 直连超时 → mirror 解析 manifest list 后在 CI 构建复核；周检回执依赖推送后镜像重建 → 未回执前保留「周检待复验」残余，不写已绿。
- **执行记录（2026-12-15）**：Runtime Surface Weekly run `49318978690`（schedule，headSha `98c1a45e`）命中 high `node:v26.13.1`（低于 26 线最新安全发布 `26.15.0`）。`133b16ee` 将 `apps/platform/Dockerfile` 基座切到 `node:26.15.0-alpine@sha256:86e5f875d14818ce8131f24a3e8936c20694140045b8f03b645e60534852424e`（经 `docker.m.daocloud.io` 解析 OCI image index，含 linux/amd64 + linux/arm64/v8），`check-node-version.mjs` 仅抬 26 线基线到 `26.15.0`（22 / 24 线按 D5 保留），单测覆盖 `26.13.1` 拒绝 / `26.15.0` 通过，smoke-test 与失败提示同步 2026 年 12 月安全发布；同批文档同步 deployment zh / en 镜像 tag。验证：定向 vitest 10 passed、`pnpm run lint:check` 0 error、`pnpm run typecheck` 7 包通过、`check:docs` / `lint:md:check` / `gates:docs`（23 项）/ `dependfix-docs build` 通过；首次推送 run `49469452902` 在 amd64 推送 ACR 时挂起超过 65 分钟（Docker Hub / GHCR 已推完），已取消；同批给 `docker.yml` 三个 push 步骤加 60 分钟上限（历史成功 ACR 慢推最长 53m56s；job 90 分钟维持），避免单 registry 挂起占满 job 预算。A 阶段 standard depth Pass；复验：Docker `workflow_dispatch` run `49480691386` success（head `78d65b2f`，amd64 17m37s），Runtime Surface Weekly `49484740220` success（Node v26.15.0 / Alpine 3.25.0，PASS 无 finding），RG-W01 关闭。

### M81.3 MCP run_scan 工作目录隔离（P2 🛠️）

- **目标**：MCP local profile 下 `run_scan` 的 fix / fix-and-pr 在隔离临时目录 clone 目标仓库并以该目录为 `workDir`，不再对 MCP 启动目录执行安装 / 修复 / 验证；report-only 不 clone。
- **优先级**：P2（正确性与隔离；候选重要 5）。
- **范围**：`packages/mcp/src/tools/run-scan.ts`（workDir 选择 / clone 生命周期 / finally 清理）、新增 clone helper（如 `packages/mcp/src/workdir.ts`，D1）、`packages/mcp/src/tools/run-scan.test.ts`、`packages/mcp/README.md` + `README.en-US.md`（必要时）、`docs/design/governance/mcp-server.md`（隔离口径指针）。
- **验收标准**：
  - AC1：fix / fix-and-pr 在 `mkdtemp()` 隔离目录 clone 目标仓库，DependfixApp `workDir` 指向隔离目录；测试断言安装 / 验证 / 变更文件均在隔离目录。
  - AC2：运行前后 MCP 启动目录变更集合对比无新增（允许运行前已有改动；不把 `.gitignore` 等收尾写入误判）；report-only 不 clone、不改变既有行为与耗时断言。
  - AC3：clone 失败 / 仓库不可达 / 缺 `GITHUB_TOKEN` 返回结构化错误且 finally 清理临时目录；Windows 路径使用 `os.tmpdir()` + `mkdtemp`。
  - AC4：`pnpm --filter @dependfix/mcp test`、`pnpm run lint:check`、`pnpm typecheck` 通过；新增用例覆盖 clone / 清理 /（D1 若选）显式 `work_dir` 路径。
- **不做什么**：不改变 report-only 语义、不新增 remote execute / 写端点、不向目标仓库额外写入、不改 `fix_dependency` 的既有 `workDir` 参数语义。
- **依赖**：M81.1 契约；M80 临时待办 `5d99af2a` 的 profile 守卫；`GITHUB_TOKEN` env（复用）。
- **交付物**：2 commits / 4-6 files / 200-350 行。
- **风险与缓解**：clone 成本 / 凭据泄漏 → 复用 env token、错误脱敏、临时目录 finally 清理；新增参数兼容 → D1 默认不加，若加则仅可选且旧调用不变。
- **执行记录（2026-12-15）**：`869c4872` 引擎交付类 git 命令支持凭据环境注入（`buildGitCredentialEnv` 以 GitHub 主机作用域 `http.https://github.com/.extraheader` 注入 Basic Auth、不写入 URL / argv / `.git/config`、过滤 git trace 变量；`pushBranch` / `ls-remote` / fix 自包含推送按需注入；GitHub App 占位 token 不注入、沿用 origin 凭据）；`fb9910fe` MCP `run_scan` 的 fix / fix-and-pr 在 `os.tmpdir()` 下 `mkdtemp` 隔离目录浅克隆目标仓库执行、finally 清理（含失败）、错误脱敏、report-only 不 clone；文档同步不写启动目录仓库文件（报告沿用 `DEPENDFIX_MCP_REPORT_DIR` / 默认目录）与 fix 本地提交不保留（持久交付用 fix-and-pr）。验证：engine 全量 147 文件 / 2258 passed / 1 skipped、mcp 12 文件 / 92 passed（含真实本地 git clone 与 urlmatch 作用域用例）、engine / mcp build 通过、`pnpm typecheck` 7 项目通过、`pnpm run lint:check` 0 error / 9 存量 warning、`gates:docs` 23 项通过、mutation 3/3（删 finally cleanup / 跳过 fix 克隆 / 删 token 脱敏）。A 阶段 deep R1 Reject（RG-B01 推送凭据缺失）→ R2 Reject（RG-B02 App 占位 token / RG-B03 通用 extraheader 外泄面）→ R3 Pass；RG-W05 规模按引擎 8 文件 + MCP 9 文件双 commit 拆分落痕。残余：RG-S04 `resolveRemoteBranchTip` 失败静默、RG-S05 GitHub Enterprise 主机不在 scoped key 范围（退化为 origin 凭据，不泄露）；GitHub App 路径无真实 push 联调。AC2 口径：不写启动目录仓库文件，报告目录仍按既有配置输出。

### M81.4 MCP history 状态与失败字段（P2 🚀🎨）

- **目标**：remote `history` 透传平台 `/api/v1/runs` 的 `status` / `failureCode` / `failureStage` / `failureKind` 可选字段，失败 run 可直接识别。
- **优先级**：P2（远程巡检可读性；候选重要 4）。
- **范围**：`packages/mcp/src/tools/history.ts`（HistoryResult 类型 + PlatformRun 字段 + 映射）、`packages/mcp/src/tools/history.test.ts`、`packages/mcp/src/remote-backend.test.ts`、`packages/mcp/README.md` / `README.en-US.md`（输出字段说明，若需要）。
- **验收标准**：
  - AC1：remote `history` 对失败 run 返回四可选字段（`status=failed` / `failureKind=transient` 可读）；缺字段 / null 映射为 `undefined` 不报错。
  - AC2：现有字段与 local 后端输出行为不变，旧客户端忽略新增可选字段；platform v1 字段清单不改。
  - AC3：契约测试覆盖四字段齐全 / 缺字段 / null 降级与 local 不变；`pnpm --filter @dependfix/mcp test` 通过。
- **不做什么**：不新增写入端点、不改本地 history 语义、不改平台 `/api/v1` 字段清单、不批量拉 run 详情。
- **依赖**：M81.1 契约；`apps/platform/server/schemas/api-v1-fields.ts:77,90-92` 与 `docs/guide/api-v1.md` 已返回四字段。
- **交付物**：1 commit / 3-5 files / 60-120 行。
- **风险与缓解**：旧平台缺字段 → 可选类型 + undefined 降级用例；类型膨胀 → 只加可选字段、不改现有键。
- **执行记录（2026-12-15）**：`cf2673fc` 为 platform history 的每条 run 增加可选 `status` / `failureCode` / `failureStage` / `failureKind`；`optionalString` 将缺失 / null / 空串映射为 undefined 并经条件展开省略键；契约测试覆盖四字段齐全、null / 缺失 / 空串降级与 local 输出不变；README 中英与 mcp-server.md 同步字段说明。验证：`pnpm --filter @dependfix/mcp test` 84 passed、`pnpm --filter @dependfix/mcp build` 通过、`pnpm run lint:check` 0 error、`pnpm typecheck` 7 项目通过、`pnpm run gates:docs`（23 项）通过、编号标记扫描零命中。A 阶段 standard R1 Pass（RG-S01 空串用例已随提交补入）。

### M81.5 验证失败日志摘要与失败用例（P2 🎨🧪）

- **目标**：`pre-existing` / `environment-limited` 验证失败时 warn 日志与平台 grouped / raw digest 展示失败命令输出摘要（首个失败用例名或退出码 / stderr 尾部，脱敏限长），能区分目标仓库真实红与环境差异。
- **优先级**：P2（运维排障体验；候选重要 4）。
- **范围**：`packages/engine/src/app/verify-project.ts`（两处 warn 拼 `formatVerificationError` 摘要）、`packages/engine/src/runners/verification-runner.ts`（如需复用 / 调整 `summarizeVerificationOutput`）、`packages/engine/src/app/verify-project*.test.ts`、`apps/platform/shared/log-digest.ts`（仅当 digest 断言需调整模板归一 / 保留 exit code；不做语义变更）、`apps/platform/tests/unit/log-digest.test.ts`、`apps/platform/server/api/runs/runs-logs*.test.ts`。
- **验收标准**：
  - AC1：两处 warn 日志包含 `formatVerificationError` 摘要（`exit code N` + 截断后的 stdout/stderr 尾部）；grouped digest `sample` 含首个失败用例名或退出码，不再只有命令级 warning。
  - AC2：摘要复用既有脱敏（`sanitizeString` / 执行层脱敏）并按 UTF-8 字节截断到 ≤1.5KB（低于 digest 单条 2KB 上限）；不泄露 token / URL 内嵌凭据；`errorTruncated` 不因摘要超长误置 true。
  - AC3：现有日志 digest 契约测试不回归；补引擎 warn 摘要 / 脱敏 / 截断单测与平台 digest 断言；`pnpm --filter @dependfix/engine test`（定向）、platform 相关测试、`lint:check`、`typecheck` 通过。
- **不做什么**：不保留完整 stdout、不改 RunResult / summaryJson schema、不引入 AI 日志研判、不改 logsJson 采集与丢弃逻辑、不改 M81.4 的 history 字段。
- **依赖**：M81.1 契约；`verification-runner.ts:387` 的 `formatVerificationError` / `:372` 的 `summarizeVerificationOutput`；`apps/platform/shared/log-digest.ts` 清洗与 2KB 单条上限。
- **交付物**：2 commits / 5-8 files / 150-280 行。
- **风险与缓解**：日志膨胀 / 脱敏面 → 复用既有函数并单测，长度控制低于 2KB；warn 文案断言兼容 → 保留原前缀并追加摘要，更新定向断言；跨引擎 / 平台两模块 → 按分区并发审计并合并结论。
- **执行记录（2026-12-15）**：`ad8c1b08` 引擎两处验证失败 warn（pre-existing / environment-limited）追加 `formatVerificationError` 摘要；`formatVerificationError` 经 `sanitizeOutput` 兜底脱敏并按 UTF-8 字节截断到 1.5 KB 上限；新增 `boundVerificationLogMessage` 将整条 warn 约束在 2 KB 上限；补多字节截断 / 首个失败用例名 / 凭据脱敏 / 超长前缀单测。`2178ef6e` 平台 digest grouped + raw 契约断言（长摘要不触发 `errorTruncated`、sample 保留退出码与失败用例名）。验证：引擎定向 3 文件 56 passed、引擎全量 148 文件 / 2262 passed / 1 skipped、platform log-digest 1 文件 28 passed、engine build 通过、`pnpm typecheck` 7 项目通过、`pnpm run lint:check` 0 error / 9 存量 warning、编号标记扫描零命中。A 阶段分区并发：引擎 standard R1 Pass（RG-W01 整条 warn 预算 → 修复 → R2 Pass）、平台 quick R1 Pass（RG-W01 raw 断言 → 修复 → R2 Pass），合并结论 Pass；残余：`sanitizeOutput` 规则面窄于平台 `sanitizeString`（日志聚合路径由 `cleanLogMessage` 覆盖）、`truncateWithMarker` 极端小预算边界、平台测试手写 warn 夹具、平台全量本地因依赖链接陈旧未跑（CI 裁决）。

### M81.6 跳过计数按告警级收敛（P2 🛠️）

- **目标**：同包多条 advisory 命中受保护 / peer-only / 多版本 override 保护时，跳过计数与告警级 `alertsUnfixed` 同口径（按告警数累加），消除巡检「未解释的未修复」误判。
- **优先级**：P2（结果口径正确性；候选重要 3）。
- **范围**：`packages/engine/src/app/override-protect.ts`（`handleOverrideProtection` / `addSkipped` 支持数量或调用方统一）、`packages/engine/src/app/family-upgrade.ts`（`blockedAttempt` 按同包相关告警数记录）、`packages/engine/src/app/upgrade-alert.ts`（override-protected / peer-only 分支按告警数）、`packages/engine/src/app/repo-fix.ts`（多版本 override 保护循环按 `packageAlerts` 累加并补记明细）、对应 `*.test.ts` / `repo-fix-baseline.test.ts`。
- **验收标准**：
  - AC1：同包 2 条 advisory 命中受保护 / peer-only / 多版本保护时 `alertsSkipped` 与 `alertsSkippedByReason` 均按 2 累加，`recordSkippedAlerts` 明细逐条（不再只代表 1 条），`alertsUnfixed <= alertsSkipped + alertsTruncated`。
  - AC2：单告警既有行为不变；同包多 advisory 在 group 路径的既有修复（mixed-instance / cross-major）行为不回退。
  - AC3：定向测试覆盖四处多 advisory 形态与单 advisory 回归；`pnpm --filter @dependfix/engine test`（或定向）通过。
- **不做什么**：不改保护策略判定本身、不改 `alertsUnfixed` 计算、不调整跳过原因枚举、不修改家族 / 多版本语义。
- **依赖**：`7d8f9f38`（repo-fix-group skip 分支已按告警级）；`addSkipped(summary, reason, count)` 已支持 count（`packages/core/src/report/summary-counters.ts:36`）；`recordSkippedAlerts` 接收数组。
- **交付物**：2 commits / 4-6 files / 120-220 行。
- **风险与缓解**：多版本 override 同包第二条告警语义未取证 → D 阶段先补最小复现确认是否同受保护，再统一计数；家族锁步 `blockedAttempt` 目前只拿单 alert → 需把同包相关告警集合传入或按 packageName 过滤上下文告警（D4）；计数口径变化影响报表 → 回归报表聚合测试与巡检断言。
- **执行记录（2026-12-15）**：`d0441afb` 收敛四处跳过计数（`handleOverrideProtection` count 参数、家族锁步 `blockedAttempt`、`upgradeAlert` override-protected / peer-only、多版本 override 保护循环），分组 / 跨线 / 成员调用侧统一按同包 `relatedAlerts`（major 按 `packageName`、member 按 `packageName` + `manifestDir`）计数并逐条记录明细；`1d097021` 补四处多 advisory 用例与单 advisory 回归、集成用例补不变量断言。D4 实证：保护判定按 packageName、peer-only 为包级结论、家族整族放弃，同包告警均同受保护。验证：engine 全量 146 文件 / 2249 passed / 1 skipped、定向 3 文件 44 passed、`pnpm -r build` 与 engine build 通过、`pnpm typecheck` 7 项目通过、`pnpm run lint:check` 0 error / 9 存量 warning、编号标记扫描零命中。A 阶段 standard R1 Pass（RG-W01 `max-params` 已修）→ R2 quick Pass；RG-S01（major / member 调用侧过滤无用例）接受为残余。
