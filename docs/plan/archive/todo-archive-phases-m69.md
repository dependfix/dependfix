# M69 执行链与并发正确性收口（2026-11-28 规划 / 2026-11-28 归档）

> **归档**：2026-11-28（同规划日归档批次；正文自 `todo.md` 保真迁出，未回改）。
>
> **阶段定位**：把四处「声明口径与实际实现不一致」的正确性缺口收敛——MCP `pnpm_audit` 声称无 token 可用却仍强制 token、Nuxt / 框架类仓库默认验证链缺 `prepare` 前置、批次续跑并发校验为读后写、契约抽取器对 `@Column(() => X)` 嵌入列与 env 解构缺少覆盖判据。
>
> **收口结论**：M69.1 / M69.2 / M69.3 / M69.4 四原子全部闭环。阶段窗口 **11 commits**（`5793d69f..77d929d5`）、唯一 diff **30 文件 / +750 −77**（2026-11-28 实测，`git diff --shortstat 5793d69f 77d929d5`；规划容量 8-10 commits / 14-22 files / 590-1,070 行：commits 与文件数超上界，来自各原子「代码 + 测试 + 文档 + 闭环登记」成对交付及 M69.1 / M69.2 的专项文档面）。Review Gate：M69.1 quick R1 Reject（1B / 2W）→ R2 Pass；M69.2 standard R1 Pass（3W）→ R2 Pass（max-lines 经拆文件消除）；M69.3 standard R1 Pass（1W / 5S，W 已补测并做 mutation 验证）；M69.4 standard R1 Pass（2W / 3S，S 已修、W 记录）。
>
> **残余**：① M69.1 MCP stdio 真实无 token 端到端调用未覆盖（机制上无全局 token 中间件）；`index.test.ts` 依赖 SDK 私有字段 `_registeredTools`；② M69.2 workspace 成员形态（本仓 `apps/platform`）根级探测不命中仍需显式声明；版本门控取首个数字串（跨主版本范围按低版本跳过）；真实 Nuxt 仓库 OOM 消除未端到端取证；③ M69.3 多副本部署不覆盖进程内锁（backlog 已登记恢复条件）；锁位于参数校验前，并发窗口内第二请求可能先拿 `already-resuming`（同 409）；④ M69.4 判据仅识别字面量函数形态；实体目录扫描非递归。

## 当前阶段：M69 执行链与并发正确性收口（2026-11-28 规划）

> **目标**：把四处「声明口径与实际实现不一致」的正确性缺口收敛——MCP `pnpm_audit` 声称无 token 可用却仍强制 token、Nuxt / 框架类仓库默认验证链缺 `prepare` 前置、批次续跑并发校验为读后写、契约抽取器对 `@Column(() => X)` 嵌入列与 env 解构缺少覆盖判据——使降级回退、默认验证链、并发互斥与契约哨兵都按文档承诺工作。
>
> **来源**：M68 归档后按 `backlog.md` 既有优先级直接上收 4 条候选（P2 / P2 / P3 / P3）：`pnpm_audit` token-free 回退意图与实现不一致（2026-10-31 M53.1 收口登记）、Nuxt / 框架类仓库默认验证链缺 `prepare` 前置（2026-10-30 批量运行超时复盘派生）、批次续跑并发原子性（2026-11-21 M64.4 登记）、契约抽取器覆盖 `@Column(() => X)` 嵌入列与 env 解构（2026-10-31 M53.1 收口登记）。用户 2026-11-28 指令「从 backlog 按优先级规划并立项下一阶段」，故无需再等独立启动决策；M68 遗留的发布窗口取证与 dependabot 迁移**不纳入本阶段**（保持 backlog 登记）。
>
> **§3.4 五步交叉核验（2026-11-28 实测；已有实现只列缺口，不重复上收）**：
> ① 归档扫描：`pnpm_audit|prepare 前置|续跑并发|嵌入列` 于 `docs/plan/archive/` + `todo-archive.md` 命中 6 篇分片，均为**前置实现或登记**（M28 新增 tool、M63 v1 面、M66 续跑入口），无四条的原子闭环记录；
> ② `git log --all --grep`：`9207481d`（新增 `pnpm_audit` tool，保留 `requireToken`）/ `4a47ef8f`（默认验证链纳入 typecheck）/ `6416a922`（tool 清单对齐）/ `5cf2d227`（runScan 字段对齐）/ `8b6dd9eb` + `0cfc9551`（契约冻结门禁与候选登记）——均为前置，无整项重复；
> ③ 代码 anchor：`packages/mcp/src/tools/pnpm-audit.tool.ts:48` 仍 `requireToken()` 且有 token 缺失即返回错误；`packages/engine/src/runners/verification-runner.ts:177` 注释明确「需 `nuxt prepare` 之类前置的仓库默认链不成立，走 `--commands` / 平台 `verifyCommands`」，即探测未实现；`apps/platform/server/services/batch/batch-resume.ts` 的「无进行中子项 / 无 running 派生批次」为读后写检查，无事务锁 / 唯一约束；`scripts/docs/check-contract-freeze.mjs:22` 明确 `@Embedded`、`@Column(() => X)` 等形态为 fail-closed 未覆盖；
> ④ 决策前提：D1（M69.1）token 可选形态；D2（M69.2）`prepare` 探测落点（默认链插入 vs 仓库配置模板）；D3（M69.3）互斥实现（事务条件插入 / 部分唯一索引 / advisory lock）；D4（M69.4）抽取器扩展 vs 哨兵 fail-closed 维持；
> ⑤ backlog 同步：上收 4 条（候选池 17 → 13、待上收 2 不变），删除上收正文；无新增候选、无阶段编号外溢。
>
> **容量基线（逐原子交付物求和，规划轮估算；行 = diff 改动量含删除；测量方 = 规划角色；执行期以 `git diff --shortstat` 校准）**：8-10 commits / 14-22 files / 590-1,070 行。**类型（按主类型计数）**：🛡️1（M69.1）+ 🛠️3（M69.2 / M69.3 / M69.4）；类型平衡建议（UX ≥ 2）未满足——候选池现有 P2 / P3 中无 UX 类且本轮主题为正确性收口，用户 2026-11-28 指令按既有优先级选题，已在 roadmap 记录理由；测试覆盖随各原子同批交付。
>
> **用户可达性判定（规划规范 §2.6）**：四条均为 API-only ③——M69.1 为 MCP tool（命令帮助 / 输出 / 错误提示即交付面），M69.2 / M69.3 为执行链与平台 API 行为（由既有运行详情 / 批次入口承载，无新增 UI 需求），M69.4 为 CI 文档门禁脚本（退出码与命中清单即交付面）。
>
> **执行顺序**：M69.1（最小、MCP 面）→ M69.3（平台并发）→ M69.4（CI 脚本）→ M69.2（引擎链，影响面最大，最后）。
>
> **D 阶段决策点**：D1（M69.1）token 参数化（可选参数 / 直接移除调用）；D2（M69.2）`prepare` 探测形态（`nuxt.config.*` 存在即插入 vs 仓库级 `verifyCommands` 模板 vs 两者）；D3（M69.3）互斥实现（事务内条件插入 / 部分唯一索引 / advisory lock）；D4（M69.4）扩展抽取器 vs 维持 fail-closed 并补文档判据。
>
> **前置 / 风险**：`pnpm_audit` 去掉 token 后仍须对 audit 自身失败硬失败（无 lockfile / pnpm 缺失 / JSON 解析失败），绝不静默空跑；`prepare` 插入不得改变既有五步链语义与报告计数，探测失败必须安全回退；并发互斥不得改变续跑拒绝原因枚举与 HTTP 409 映射；契约抽取器扩展只能减少误判，不得放宽 fail-closed 三类判据。

### 进度总览

| 大条目 | 小条目 | 状态 | 提交 | 审计 | 容量 |
|:--|:--|:--|:--|:--|:--|
| M69.1 `pnpm_audit` 无 token 回退恢复 | — | ✅ 已闭环 | 2（`14470058` / `1539b743`） | quick R1 Reject（1B / 2W）→ R2 Pass | 实际 2 commits / 9 files / +46 −37 |
| M69.2 Nuxt / 框架类默认验证链 `prepare` 前置 | — | ✅ 已闭环 | 2（`c153fa98` / `326bcc9b`） | standard R1 Pass（3W）→ R2 Pass（1W 迁文件） | 实际 2 commits / 7 files / +349 −8 |
| M69.3 批次续跑并发原子性 | — | ✅ 已闭环 | 2（`fe6cb157` / `5c1e2b61`） | standard R1 Pass（1W / 5S，W 已补测） | 实际 2 commits / 6 files / +142 −2 |
| M69.4 契约抽取器嵌入列与 env 解构覆盖 | — | ✅ 已闭环 | 1（`77d929d5`） | standard R1 Pass（2W / 3S，S 已修 / W 记录） | 实际 1 commit / 3 files / +62 −5 |

> 状态 / 提交 / 审计由执行与归档批次回填；`提交` 列填该条目自身 commit 区间与数量，`审计` 列填 Review Gate 轮次结论。

### M69.1 `pnpm_audit` 无 token 回退恢复（P2 🛡️）

- **目标**：`pnpm_audit` MCP tool 在无 `GITHUB_TOKEN` 时按设计承诺走本地 audit 回退（当前实现保留 `requireToken()`，缺失即返回错误），使「无 GitHub token / 403 场景」的文档口径与行为一致。
- **优先级**：P2（回退能力在最需要的场景不可用；M53.1 收口登记，2026-10-31）。
- **范围**：
  - `packages/mcp/src/tools/pnpm-audit.tool.ts:34-52`：移除强制 `requireToken()` 依赖（或改为可选 token 透传），保留 audit 自身失败硬失败语义；
  - `packages/mcp/src/tools/pnpm-audit.tool.test.ts`：补无 token 成功路径与既有错误路径回归；
  - tool 描述 / `docs/design/pnpm-audit-fallback.md` 与 MCP 文档同步「不需要 GitHub token」口径。
- **验收标准**：
  - AC1：`GITHUB_TOKEN` 未设置时 `pnpm_audit` 返回 `ok: true` 且告警条目与有 token 时一致（fixture 断言）；
  - AC2：audit 自身失败（无 lockfile / pnpm 不可用 / JSON 解析失败）仍为硬失败（`ok: false` + 错误码），不因去 token 而变成静默空结果；
  - AC3：定向 `pnpm --filter @dependfix/mcp test -- pnpm-audit` 通过；`lint:check` / `typecheck` 通过。
- **不做什么**：不改 CLI `--alerts-source pnpm-audit` 路径；不改 `fetchPnpmAuditAlerts` 解析语义；不引入 pnpm registry token 形态。
- **依赖**：`packages/mcp/src/tools/errors.ts:10` `requireToken`；`9207481d` 原始实现；backlog「`pnpm_audit` 的 token-free 回退意图与实现不一致」。
- **交付物**：2 commits / 4-6 files / 120-220 行——① tool 与测试 ② 文档 / 描述同步。
- **风险与缓解**：误把 audit 失败当空结果 → 保留 fail-closed 用例；其它 tool 的 token 模式被误改 → 只动 `pnpm-audit.tool.ts`，不改 `errors.ts` 语义。

#### M69.1 执行记录（2026-11-28 闭环）

- **D1 决策**：直接移除 `requireToken()` 调用（不引入可选 token 参数）——本地 pnpm audit 不读 GitHub 凭据，保留参数只会继续制造「需要 token」的错觉；将来若需要 registry token 按入参显式扩展，不复用 `GITHUB_TOKEN`。
- **交付**：`pnpm-audit.tool.ts` 去掉 token 守卫并保留 `try/catch + toToolError` 硬失败；`index.ts` 的 tool description 与 `index.test.ts` 描述断言同步；无 token 用例升级为全字段 `toEqual`；中英 README、`mcp-server.md`（tool 表 + §4.4 例外）、`platform-public-api.md` 口径同步。
- **证据**：`pnpm exec vitest run packages/mcp` → 10 files / 65 tests passed；`pnpm --filter @dependfix/mcp build` 通过；`lint:check` 0 error（8 存量 warning）；`typecheck` 通过；`gates:docs` 22 项。Review Gate：quick R1 Reject（RG-B01 客户端 description 未同步 / RG-W01 英文 README / RG-W02 断言不足）→ 修复后 R2 Pass。
- **残余**：`index.test.ts` 依赖 MCP SDK 私有字段 `_registeredTools`（大版本升级时需调整）；真实无 token 的 MCP stdio 端到端调用未覆盖（机制上无全局 token 中间件，无 token 路径可达）。

### M69.2 Nuxt / 框架类仓库默认验证链 `prepare` 前置（P2 🛠️）

- **目标**：`nuxt.config.*` 存在的目标仓库默认验证链在 lint 之前自动补 `nuxt prepare`（或在仓库创建 / 导入时写入等价 `verifyCommands` 模板），消除 `.nuxt/tsconfig.json` 缺失导致的 ESLint OOM 与假红。
- **优先级**：P2（momei 两次复现约 2GB 堆上限 OOM，GC 挣扎 4-5 分钟；2026-10-30 复盘派生）。
- **范围**：
  - `packages/engine/src/runners/verification-runner.ts:160-200`：默认链构造与探测插入点（`nuxt.config.*` 探测）；
  - `packages/engine/src/runners/verification-runner.test.ts`（或等价链构造单测）：探测命中 / 未命中 / prepare 失败三态；
  - 平台侧 `verifyCommands` 模板（若 D2 选该分支）：仓库创建 / 导入默认值；
  - `docs/design/`（验证链口径）与帮助文案同步。
- **验收标准**：
  - AC1：含 `nuxt.config.ts|js|mjs` 的仓库默认链为 `install → prepare → lint → build → typecheck → test`（单测断言链）。
  - AC2：无框架配置文件时链保持原五步不变；`prepare` 失败按该步失败归因，不静默跳过，且不误判为环境性失败。
  - AC3：报告与 `verifySkipped` 计数不因新增步骤漂移（定向 engine 单测 + 既有 summary 断言通过）。
- **不做什么**：不为单仓硬编码框架判断；不引入其它框架（vite / next）专用前置；不改沙箱 / 容器执行器契约。
- **依赖**：`verification-runner.ts:177` 现状注释；`4a47ef8f` 默认链 typecheck 纳入；平台 `verifyCommands` 既有字段。
- **交付物**：2-3 commits / 4-6 files / 200-350 行——① 探测与链构造 ② 平台模板 / 文档 ③ 测试。
- **风险与缓解**：探测误判导致多余步骤 → 只认配置文件存在且 install 成功后再执行；prepare 拖长执行时长 → 记录步骤耗时，超预算按既有超时口径处理；与「自用验证链」口径分叉 → 同步 `check-verify-chain` 语义声明。

#### M69.2 执行记录（2026-11-28 闭环）

- **D2 决策**：只在引擎默认链做根级探测插入（不走「仓库创建时写 `verifyCommands` 模板」分支）——模板分支要动平台仓表单与既有数据迁移，且会与用户显式配置冲突；引擎探测对存量仓库立即生效、零数据迁移。
- **交付**：`buildDefaultVerifyCommands(workDir)`（`verification-runner.ts`）在 install 之后、lint 之前插入 `pnpm exec nuxt prepare`；`runVerification` 与 `verifyProject` 的默认分支共用（基线与终验同链），自定义链仍整链替换。门控：根级 `nuxt.config.{ts,js,mjs,cjs}` + `nuxt` 主版本 ≥ 3；未声明 nuxt 不插；版本不可解析 / `package.json` 不可读按「需要」；配置文件探测异常按不存在。
- **证据**：`vitest run packages/engine` → 132 files / 2069 passed / 1 skipped（新增 14 用例：12 纯函数 + 2 spawn 接线）；spawn 接线用例锁定「prepare 失败 → `failedCommand` 为该步且后续命令不 spawn」；`lint:check` 0 error（8 存量 warning）、`typecheck`、engine build、`gates:docs` 22 项、`check:verify-chain` OK。Review Gate：standard R1 Pass（3W）→ R2 Pass（新增 max-lines warning 已通过拆出接线用例文件消除）。
- **残余**：① workspace 成员形态（本仓 `apps/platform`）根级探测不命中，仍需 `--commands` / `verifyCommands` 显式声明；② 版本门控取首个数字串，跨主版本范围（如 `>=2 <4`）会按低版本跳过；③ 真实 Nuxt 仓库端到端（OOM 是否消除）未取证。

### M69.3 批次续跑并发原子性（P3 🛠️）

- **目标**：`POST /api/batch-runs/[id]/resume` 的「无进行中子项 / 无 running 派生批次」判定从读后写改为同进程并发安全（进程内 advisory lock；多副本需 DB 级约束，已登记边界），两个并发请求不再同时通过。
- **优先级**：P3（sync 路径会重复执行一轮；async 由队列 jobId 去重兜底）。
- **范围**：
  - `apps/platform/server/services/batch/batch-resume.ts`：判定与写入收进单事务 / 条件插入；
  - `apps/platform/server/entities/batch-run.ts`：若选部分唯一索引，补迁移与实体声明；
  - `apps/platform/server/services/batch/*.test.ts`：并发双请求用例（Promise.all）。
- **验收标准**：
  - AC1：并发两次续跑同一批次只有一次创建派生批次，第二次返回 `already-resuming`（409）或等价拒绝原因；
  - AC2：既有拒绝原因枚举（`not-found` / `in-progress` / `already-resuming` / `nothing-to-resume` / `invalid-params`）与 HTTP 映射零回归；
  - AC3：`pnpm --filter @dependfix/platform test -- batch-resume` 通过；迁移测试在内存库可跑。
- **不做什么**：不做自动续跑；不改续跑候选口径（failed+transient / dispatched）；不改批次执行器并发模型。
- **依赖**：`batch-resume.ts` 现状；backlog「批次续跑并发原子性（2026-11-21 M64.4 登记）」。
- **交付物**：2 commits / 3-5 files / 120-220 行——① 事务 / 约束实现 ② 并发测试与文档。
- **风险与缓解**：SQLite 写锁与事务嵌套 → 用单事务条件写并补内存库用例；迁移在既有库的兼容 → 迁移幂等 + 启动期 `migrationsRun` 行为不变。

#### M69.3 执行记录（2026-11-28 闭环）

- **D3 决策（偏离原「事务条件插入 / 部分唯一索引」表述，记录理由）**：改用**进程内 advisory lock**（`batch-resume-lock.ts`）。理由：① 默认 SQLite 的 `BEGIN` 为 deferred，「事务内条件写」在 PostgreSQL READ COMMITTED 下仍可能双写；② 部分唯一索引（`resumedFromBatchRunId` where `status='running'`）MySQL 不支持，需另造唯一键 + 清理协议，成本高且引入新失败面；③ 当前部署形态为单实例 HTTP 进程（双进程形态下 worker 的 Nitro 仅监听容器内 unix socket，无外部调用方），进程内锁可确定性修复「两个并发请求各自派生批次」的实际缺陷。**未动实体 / 迁移**：无 DB 结构变更，回滚 = revert 本批两个提交。
- **交付**：`resumeBatchRun` 在 not-found（含组织）检查后取锁，拿不到复用既有 `already-resuming`（409，无新增错误码）；主体拆为 `resumeBatchRunLocked`，`try/finally` 归还锁；锁内仍按原顺序复查子项状态与 running 派生批次（前置串行化，不替代原检查）。
- **证据**：平台定向 `server/services/batch` + `server/api/batch-runs` → 11 files / 124 passed；并发用例断言「执行器 1 次 + `batch_run_resumed` 审计 1 条」；拒绝路径（in-progress）后转 transient 可再次成功；**mutation 验证**：去掉 `finally` 后用例转红、复原后全绿；`lint:check` 0 error（8 存量 warning）、`typecheck`、`gates:docs` 22 项、`check:docs` / doc-governance 阻断 0。
- **残余**：多副本部署不覆盖（进程内锁各自持有），恢复条件已登记 [backlog §批次续跑互斥为进程内锁](../backlog.md)；锁位于参数校验之前，并发窗口内第二个请求可能先拿到 `already-resuming` 而非真实原因（同为 409，窗口极小，已在设计稿声明）。

### M69.4 契约抽取器嵌入列与 env 解构覆盖（P3 🛠️）

- **目标**：`check:contract-freeze` 的实体抽取覆盖 `@Column(() => X)` 嵌入列（递归嵌入类型）与 env 解构 / 非字面量 `readEnv` 实参，消除「抽取产出错误列名」与「哨兵未拦」两类盲区。
- **优先级**：P3（当前为响亮失败，不会静默漏键；仓库首次引入该形态时才会误判）。
- **范围**：
  - `scripts/docs/check-contract-freeze.mjs`：抽取器扩展或哨兵判据补强（D4 决策）；
  - `scripts/docs/check-contract-freeze.test.mjs`：嵌入列 / 递归嵌入 / env 解构 / 非字面量实参四组用例；
  - `docs/design/governance/contract-freeze.md`（若存在）与帮助文案同步。
- **验收标准**：
  - AC1：`@Column(() => X)` 嵌入列被正确展开为列名集合（或明确 fail-closed 并给出可读原因），不再产出错误列名；
  - AC2：env 解构与非字面量 `readEnv` 实参按 fail-closed 报错并指名文件与行；
  - AC3：`node scripts/docs/check-contract-freeze.mjs` 对现有清单零回归；定向 `pnpm vitest run scripts/docs/check-contract-freeze.test.mjs` 通过。
- **不做什么**：不改契约清单内容；不放宽既有 fail-closed 三类判据；不引入 TypeORM 运行时依赖做元数据反射。
- **依赖**：`check-contract-freeze.mjs:22` 现状注释；`8b6dd9eb` 原始实现；backlog 候选（2026-10-31 M53.1 收口登记）。
- **交付物**：2-3 commits / 3-5 files / 150-280 行——① 抽取器 / 哨兵 ② 用例 ③ 文档。
- **风险与缓解**：正则式抽取误伤正常列 → 先补用例再改实现，清单回归作为硬断言；递归嵌入深度无界 → 设深度上限并 fail-closed。

#### M69.4 执行记录（2026-11-28 闭环）

- **D4 决策**：维持 fail-closed 并补判据（不实现递归展开嵌入类型）——契约清单登记物理列名，递归展开需解析被引用类的列声明，收益与误报风险不匹配；显式失败要求改用显式列名更可控。
- **交付**：`check-contract-freeze.mjs` 新增 `hasEmbeddedColumnDecorator()`（`@Column(() => 类型)` 等列装饰器的字面量函数参数形态 → fail-closed，避免按成员名登记出错误列名）；`lineOf()` 让 env 解构 / 非常量 `readEnv` / 实体装饰器问题带 `文件:行号`；用例断言精确行号；`contract-freeze.md` 与脚本头注释同步判据（仅识别字面量箭头函数 / 函数表达式）。
- **证据**：`vitest run scripts/docs/check-contract-freeze.test.mjs` → 31 passed（新增 2 用例，含精确行号断言）；`node scripts/docs/check-contract-freeze.mjs` → 真实仓库各类 OK（含 extractor-coverage）；`lint:check` 0 error（8 存量 warning）、`typecheck`、`gates:docs` 22 项。Review Gate：standard R1 Pass（2W / 3S）——S01 死代码 / S02 行号断言过宽已修，W02 已落到注释与文档。
- **残余**：① RG-W01 偏离记录——计划「四组用例（含递归嵌入）」实际为「嵌入列 + env 两类」两年组，递归嵌入随 D4 不做、无独立用例；② 判据仅识别字面量函数形态，`@Column(标识符)` 与别名导入不覆盖（已在文档声明）；③ 实体目录 `readdirSync` 非递归（存量行为，子目录实体同样不扫描）。
