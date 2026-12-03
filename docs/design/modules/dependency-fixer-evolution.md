# 依赖升级修复器 设计分片：早期设计演进记录（dependency-fixer-records.md §12.1-§12.8）

> 本分片自 [dependency-fixer-records.md](./dependency-fixer-records.md) 按连续章节迁出（章节编号全局唯一、跨文件稳定）；文中 `§N` 除显式标注文件路径者外，均指本分片或主文档的同名章节。

### 12.1 间接依赖判定：行为反馈优先于 API 字段预判断

- Dependabot API 的 `dependency.relationship` 可能为 `null`，不能作为直接/间接依赖的唯一判定依据
- 做法：try→fallback——先尝试直接升级，失败且错误为"not found in dependencies"时回退 overrides 修复

### 12.2 防护要"精确修复"而非"扩大跳过"

- 根直接依赖 + lockfile 告警的 P0 防护从"整体跳过"演进为：多版本共存 → 版本化 overrides（精确修复）；单版本 → 维持跳过
- 原则：防护降级为"跳过/人工处理"时，应追问"能否精确修复"，而不是扩大跳过范围掩盖真实问题

### 12.3 多版本共存 → 版本化 overrides

- 同一包在 lockfile 共存多个大版本时，单一 `pkg: version` 全局覆盖会误伤根声明
- 做法：对每个脆弱实例生成 `pkg@<major>: ^target`（版本化 key），只影响对应大版本线
- 约束：**只覆盖与 target 同 major 且低于目标的实例**（跨 major 会破坏子工作区且根验证无法覆盖）；同包多告警取 recommendedVersion 最高者；单版本根直接依赖维持 sub
- **既有 overrides 协同**（2026-08-09 复盘 + 2026-10-02 PR #298 修正）：目标与已有同 selector 条目取 max（剥离前缀比较），已有条目不删除、不改写形式；key 判定按**归一化 selector**——pnpm 把 selector 当 semver range 解析，`pkg@1` 与 `pkg@^1` 语义等价，命中已有等价 key 时沿用其原写法，避免同一 selector 并存两种写法（否则会同时写出 `brace-expansion@^1` 与 `brace-expansion@1`）；归一化只收敛裸 major / caret major / major 通配等价类，`~1`、`^1.2`、精确版本等保持区分。
- **生命周期退出**（M72.1，2026-12-03）：上述「不删除」只保证写入安全；冗余条目的退出由独立的 `--override-lifecycle` 开关承担——L0 只读判定 + L2 试删实证（lockfile 无 diff 才删），判据与证据口径见 [§12.21](./dependency-fixer-records.md#_12-21-安全驱动-overrides-生命周期清理-m72-1-2026-12-03)，本节不重复。

### 12.4 单版本根直接依赖：推荐版本 >= 锁定版本时可安全修复（C10）

- 12.2 的"单版本 → 维持跳过"细化为**按版本关系判定**（2026-08-06）：
  - 推荐版本 >= 锁定版本 → root 可修：直接升级保留前缀不降级；override 回退为**精确版本**（`extractPrefix` 从裸 lockfile 版本取 `''`），精确版本 >= 锁定版本，不降级声明
  - 推荐版本 < 锁定版本 → sub（全局 overrides 会降级声明，run 30929090403 教训不变）
  - lockfile 无版本信息 → sub（无法判断降级风险，保守）
- 语义：以"是否降级声明"为唯一判据，而非一刀切跳过

### 12.5 workspace 成员包直接依赖识别（C11）

- 12.2 的"根直接依赖"判定扩展为"根 + 全部 workspace 成员包"（2026-08-06）：
  - pnpm-workspace.yaml `packages` glob 展开（字面路径 / `dir/*` / `dir/**` / `**`，递归收集子目录；`.` 与排除模式除外）
  - 成员包直接依赖 + 单版本 + 推荐 < 锁定 → sub（修复前会错误走全局 override 降级成员声明）
  - 已知限制：`!` 排除模式未处理（多算 sub，保守方向）；`**` 递归不跟随符号链接

### 12.6 跨线告警显式授权升级（T405，--allow-major-upgrade）

- PR #28 复盘的"跨线告警不自动修复"（推荐版本 major 不在 lockfile 实例 majors → 当前线内无修复版本）在默认行为下**保持不变**：不修复、不标 fixed/converged、计入 skipped 并提示人工。
- `--allow-major-upgrade`（CLI 专属，**无 env 通道**，Action 结构性禁用）显式授权后，**仅**以下跨线告警进入自动跨线链路（2.0.2）：
  - **根 package.json** 直接依赖（`isRootDirectDependency`，修复器只改根 manifest——workspace 成员独占声明维持人工，Review Gate P2-2 修正）
  - lockfile 中该包**单版本**（`readLockfileVersions` 长度 1）
- 处理流程：快照 → `upgradeDependency`（改根声明，install 失败内建回滚）→ **升级后实例复核**（重读 lockfile：仍存在 `< recommended` 的脆弱实例——workspace 成员同 range / 传递依赖 pin 残留——则回滚 + failed，不进入验证，避免误标 fixed 且下一轮被最高实例掩盖误判 converged）→ **强制完整验证**（`verifyProject`：install + lint + build + typecheck + test，非 lint-only——跨线 breaking change 面大，类型面破坏 lint / build 均无法兜底（lint 只跑规则、tsdown 的 `dts` 只发射声明、vitest 走 esbuild 转译）；test 用于捕获「lint/build 通过但测试无法运行或失败」的破坏；无 `typecheck` / `test` 脚本的仓库对应命令自动跳过并记 `SCRIPT_NOT_FOUND` 审计）→ 全部通过保留 / 任一失败 `restoreTrackedFiles` 回滚并计 failed。验证动作入 allActions（报告可审计，Review Gate P2-3 修正）。
- **维持人工的场景**（即使开启）：
  - 间接依赖跨线（全局 override 会波及所有实例与声明，破坏面不可控）
  - workspace 成员独占声明（root 未声明——修复器 `upgradeDependency` 仅改根 manifest，必然失败）
  - 多版本共存跨线（版本化 overrides 跨 major 会破坏依赖方 range 导致 install 失败；全局 override 会降级根声明——C10 教训）
- 同包多条跨线告警按包聚合，取最高 `recommendedVersion` 为升级目标（镜像 `dedupeFixableAlerts` 语义，Review Gate P2-1 修正）
- 统计口径：跨线升级成功 → fixed；失败（install 失败 / 实例残留 / 验证失败）→ failed；维持人工 → skipped。不误标纪律延续（PR #28）。

### 12.7 目标仓库专属配置 `.github/dependfix.yml`（C85）

- **动机**：配置随仓库走（与 `dependabot.yml` / `mergify.yml` 同范式），管理大量仓库时无需在中央逐仓库维护名单；目标仓库可在自己的仓库内声明保护策略并随代码 review（受下方「中央优先」约束：仅在中央未指定该字段时生效）。
- **读取时机与位置**：`<workDir>/.github/dependfix.yml`。工作区即目标仓库检出——平台在 clone 之后才构造 `DependfixApp`（`container-executor.ts`），CLI 直接在工作区内运行，Action 由工作流 checkout 后运行。因此**不走 contents API**：省 API 配额、无需 base64 处理、CLI / 平台 / Action 三条路径共用同一实现。
- **首批字段**：仅 `overrideProtect`（与中央配置同名同语义，判定仍复用唯一事实源 `matchesOverrideProtect`）。
- **优先级：中央配置优先**。中央（env `DEPENDFIX_OVERRIDE_PROTECT` / CLI `--override-protect`）一旦指定该字段，目标仓库声明即被**整体忽略**（不按仓库 glob 逐条合并）——防止目标仓库通过声明弱化中央保护策略；中央未指定（含解析为空）时目标仓库声明生效。生效来源经日志区分（仓库生效 → `info`；被中央覆盖 → `debug`）。
- **降级矩阵**（一律**回退中央配置**、不中断修复）：文件缺失（预期常态，仅 `debug`）/ 空文件（等价未声明，无告警）/ 非普通文件（符号链接 · 目录 → **不跟随链接**读取检出目录之外的内容）/ 超过大小上限（256 KiB）/ 读取失败 / YAML 非法 / schema 不匹配（类型错误）→ `warn` 告警并忽略该文件；未知顶层键 → `warn` 列出后忽略（向前兼容后续版本新增字段，同时避免拼写错误静默失效）；`overrideProtect` 内的原型链风险键（`__proto__` / `constructor` / `prototype`）→ `warn` 丢弃（与 env / CLI 入口共用 `isSafePrototypeKey` 口径）。
- **不做什么**：不替代中央配置（两者并存）；不改 `dependabot.yml` 语义；不做全量配置项迁移（后续字段按需扩展 `repoConfigSchema`）；不新增 contents API 探测（读取走本地检出，见上）。

### 12.8 升级失败取证留痕与安装失败证据（2026-10-16）

- **动机**：失败原因原先只落在 `FixAction.error`，而平台执行后工作目录（含 `dependfix-reports/`）被整体清理、平台仅持久化引擎日志与 `summary`——「抓到告警、已修复 0」的运行事后没有失败原因可查。生产实证：四次 run 中 11 次依赖升级全部失败，日志里只有 `applying versioned overrides`，没有任何失败文本。
- **失败就地留痕（计数与日志成对）**：依赖升级链的三处**升级动作**失败分支（版本化 overrides / 跨线升级 / 成员级升级）在失败计数自增的同一处输出 `warn`——`[<scope>] <包名>: upgrade failed — <失败文本>`（成员级升级带成员 manifest 路径），由 `app/upgrade-failure.ts` 的 `recordUpgradeFailure` 统一承载。**就地**而非收尾统一输出的理由：平台按执行超时截断时只保留截断前已产生的日志（`MemoryLogger` 快照早于引擎收尾），收尾输出可能整段丢失。日志文本与报告 Fix Actions 表同源，且**不写入 `allErrors`**——失败判定与出口码口径不变。**范围说明**：链上其余失败分支（升级后的实例残留 / 快速验证 / 完整验证 / 锁文件修复）本就有各自的 `warn`，本条目只补齐此前仅计数不留痕的三处。
- **安装失败证据形态（2026-10-18 更新）**：安装失败文本由 `fixers/dependency/overrides-io.ts` 的 `describeInstallError` 组装——**进程级信号在前、诊断在后**：`<signal SIGTERM, timed out | signal SIGKILL | exit code N | spawn error ENOENT>: <stderr+stdout 合并诊断 或 err.message 回退>`。pnpm 11 的安装脚本错误常写 stdout、stderr 为空，因此诊断必须同时读取两路；截断/脱敏口径以 [§12.11](./dependency-fixer-records.md#_12-11-安装诊断的-stdout-证据、有界落定与基线快速失败-2026-10-18) 为单一事实源（本段不再重复具体字符数）。
- **单一事实源**：进程信号抽取与渲染集中在 `fixers/process-signals.ts`，lockfile 修复链与依赖升级链共用；诊断文本由 `getInstallDiagnostics` 统一组装（stderr + stdout、先脱敏后摘要），lockfile 链再用尾部优先截断保留根因。两链的进程信号渲染与诊断读取同源；外层包装不同——lockfile 链写入 `environmental install failure (<signals>): <evidence>`，依赖升级链写入 `pnpm install failed: <signals>: <detail>`。
- **不做什么**：不改失败判定与出口码 / 回滚语义；不改告警选择与 override 策略；不做平台侧报告归档与 `actions` 落库（保留期与磁盘策略需单独决策）。
