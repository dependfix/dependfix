# 依赖升级修复器 设计分片：运行口径与演进记录（dependency-fixer.md §6-§12）

> 本分片自 [dependency-fixer.md](./dependency-fixer.md) 按连续尾部章节迁出（章节编号全局唯一、跨文件稳定）；文中 `§N` 除显式标注文件路径者外，均指本分片或主文档的同名章节。

## 6. 增量修复 vs 批量修复

### 6.1 M1 策略：增量修复

每个包单独调用 `upgradeDependency()` 一次：

```
for (const alert of fixableAlerts) {
    const result = await upgradeDependency({
        packageName: alert.packageName,
        targetVersion: alert.recommendedVersion,
        workDir,
    })
    results.push(result)
    if (!result.success) break // 一个失败则停止（调用方可配置）
}
```

### 6.2 设计理由

| 维度 | 增量修复 | 批量修复 |
|------|---------|---------|
| 失败隔离 | 单个包失败不影响其他包的结果 | 一个失败需全部回滚或跳过 |
| 回滚粒度 | 单包回滚（1 个文件 diff） | 全量回滚成本高 |
| 故障定位 | 直接知道哪个包出问题 | 需要逐一排查 |
| M1 适用性 | ✅ M1 单仓库告警量通常 < 100，逐个处理可接受 | ❌ 复杂度不划算 |

调用方（T109 CLI 编排器）负责策略选择。本模块只提供单次升级能力，不内置循环。

---

## 7. 错误分类

| 错误码常量 | 场景 | 是否可恢复 |
|-----------|------|:---:|
| `PACKAGE_NOT_FOUND` | 目标包不在 `package.json` 的任何依赖组中 | 是（跳过此包） |
| `PNPM_INSTALL_FAILED` | `pnpm install` 退出码 ≠ 0 | 否（回滚后停止） |
| `BACKUP_FAILED` | 备份文件写入失败 | 否（无法回滚，停止） |
| `ROLLBACK_FAILED` | 回滚文件还原失败 | 否（需人工介入） |
| `IO_ERROR` | 读取/写入 `package.json` 失败 | 否 |

所有错误通过 `AppError` 抛出，`code` 使用上述枚举值。

---

## 8. 测试策略

### 8.1 单元测试（`packages/cli/src/fixers/dependency/index.test.ts`）

| # | 场景 | 验证 |
|---|------|------|
| 1 | 正常升级 dependencies 中的包 | `success: true`, `fromVersion` 正确, `toVersion` 为精确值, `package.json` 已更新 |
| 2 | 正常升级 devDependencies 中的包 | `fromVersion` 来自 `devDependencies` |
| 3 | 正常升级 optionalDependencies 中的包 | `fromVersion` 来自 `optionalDependencies` |
| 4 | major 升级检测（`^4.x` → `5.0.0`） | `isMajor: true` |
| 5 | minor 升级检测（`^4.17.0` → `4.19.1`） | `isMajor: false` |
| 6 | 包不在任何依赖组中 | `success: false`, `error` 包含 `PACKAGE_NOT_FOUND` |
| 7 | `pnpm install` 失败 | 回滚 → `package.json` 恢复原值, `success: false` |
| 8 | 工作目录无 `package.json` | `success: false`, `error` 包含路径信息 |
| 9 | scoped 包名正常升级 | `packageName: '@babel/traverse'`, 依赖组查找正确 |
| 10 | 版本号前缀 `~` `>=` `<` 正常解析 | `parseMajorVersion` 覆盖各前缀格式 |

### 8.2 集成测试（临时项目 Fixtures）

在测试中动态创建最小 pnpm 项目：

```
test-tmp/
├── package.json       # { dependencies: { "lodash": "^4.17.20" } }
├── pnpm-lock.yaml     # 正常 lockfile（需预先生成或 mock）
└── .gitignore
```

测试流程：
1. 写入临时 `package.json` + `pnpm-lock.yaml`
2. 调用 `upgradeDependency({ packageName: 'lodash', targetVersion: '4.17.21', workDir })`
3. 验证 `package.json` 中版本变为 `"4.17.21"`
4. 验证 `pnpm-lock.yaml` 已更新（lodash 版本变化）
5. 清理临时目录

> 依赖：需 `pnpm` 在测试环境可执行。若 CI 环境无 pnpm 二进制，集成测试用 `it.skip()` 跳过。

### 8.3 测试依赖

```json
// 无需新增依赖
// - fs-extra: 已在 deps 中（文件读写）
// - zx: 已在 deps 中（执行 pnpm install）
// - vitest: 已在 devDeps 中
```

---

## 9. 实现文件清单

| 文件 | 说明 |
|------|------|
| `packages/cli/src/fixers/dependency/index.ts` | `upgradeDependency()` + 内部 helpers（替换现有 stub） |
| `packages/cli/src/fixers/dependency/index.test.ts` | 10 个单元测试 |
| `packages/cli/src/fixers/dependency/__fixtures__/` | 临时项目 directory（集成测试动态创建，不需静态文件） |

> 不新增 npm 依赖。所有所需工具已在 `packages/cli/package.json` 中。

---

## 10. 数据流

```
T104 (filter) 过滤后的 NormalizedSecurityAlert[]
    │
    │  fixable=true, fixStrategy='upgrade', recommendedVersion='4.17.21'
    ▼
T105 (upgradeDependency)
    │
    ├── 读取 package.json → 查找目标包 → 获取 fromVersion
    ├── 备份 package.json + pnpm-lock.yaml
    ├── 修改 package.json（精确版本）
    ├── 执行 pnpm install --no-frozen-lockfile
    │       │
    │       ├── 成功 → 清理 → 返回 DependencyFixResult { success: true }
    │       └── 失败 → 回滚 → 返回 DependencyFixResult { success: false, error }
    │
    ▼
T107 (验证执行器)
    │
    │  pnpm install --frozen-lockfile → pnpm lint → pnpm build → pnpm typecheck → pnpm test
    ▼
T108 (报告生成器)
```

---

## 11. 非目标 / 已解决

- ~~不处理 transitive（间接）依赖的升级（M5 AI 研判）~~ → **M2 已实现** `overrideTransitiveDependency()`，通过 pnpm overrides 修复间接依赖
- 不处理 workspace 协议（`workspace:*`）的版本替换
- 不处理 git/file 协议的依赖版本
- ~~不支持 pnpm overrides / pnpm.patchedDependencies~~ → **M2 已实现**，支持 `pnpm-workspace.yaml` 和 `package.json#pnpm.overrides` 双路径
- 不在此层判断升级后是否破坏 lint/build/typecheck/test（T107 负责）
- 不引入 semver 包做完整版本比较
- 不支持跨工作区批量升级（M4 T401）
- 不生成 `pnpm list --json` 做重验证（性能不划算）

---

## 12. 设计演进记录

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
- **安装失败证据形态（2026-10-18 更新）**：安装失败文本由 `fixers/dependency/overrides-io.ts` 的 `describeInstallError` 组装——**进程级信号在前、诊断在后**：`<signal SIGTERM, timed out | signal SIGKILL | exit code N | spawn error ENOENT>: <stderr+stdout 合并诊断 或 err.message 回退>`。pnpm 11 的安装脚本错误常写 stdout、stderr 为空，因此诊断必须同时读取两路；截断/脱敏口径以 [§12.11](#_12-11-安装诊断的-stdout-证据、有界落定与基线快速失败-2026-10-18) 为单一事实源（本段不再重复具体字符数）。
- **单一事实源**：进程信号抽取与渲染集中在 `fixers/process-signals.ts`，lockfile 修复链与依赖升级链共用；诊断文本由 `getInstallDiagnostics` 统一组装（stderr + stdout、先脱敏后摘要），lockfile 链再用尾部优先截断保留根因。两链的进程信号渲染与诊断读取同源；外层包装不同——lockfile 链写入 `environmental install failure (<signals>): <evidence>`，依赖升级链写入 `pnpm install failed: <signals>: <detail>`。
- **不做什么**：不改失败判定与出口码 / 回滚语义；不改告警选择与 override 策略；不做平台侧报告归档与 `actions` 落库（保留期与磁盘策略需单独决策）。

### 12.9 验证链与既有失败基线（默认链 / 既有失败归因 / 零告警按需采样）

- **默认链纳入 typecheck（M44.1，2026-10-14）**：默认验证链由 `install → lint → build → test` 扩为 `install → lint → build → typecheck → test`。**顺序硬约束**：typecheck 必须排在 build 之后——workspace 包的 `tsc` 依赖前置包已发射的 `dist` 声明（实测移出 `packages/{core,engine,cli}/dist` 后 `pnpm --filter @dependfix/platform typecheck` 报大量 `TS2307 Cannot find module`）；typecheck 排在 test 之前保持「类型错误优先于测试运行」的短路顺序；基线采样自 M46.3 起使用完整链（§12.13），不再受首失败前缀覆盖；M62.1 起安装命令失败即短路（见 §12.9「基线短路」条）。**动因（假绿实证）**：既有四条命令互不重叠地都不做类型检查（lint 只跑规则 / `dts` 只发射声明 / vitest 走 esbuild 转译），依赖升级引入的类型面破坏被判 `verificationPassed = true` 并交付成 PR——消费方 `nodemailer.Transporter` 在依赖升到 10.x 后不再存在（TS2503），直到目标仓库 CI 才红。**边界**：`"build": "tsc"` 形态的仓库 build 本身即类型检查，此时本命令为冗余（只增耗时，无害）而非新增防线；覆盖默认链的自定义命令（`--commands` / 平台 `verifyCommands` / action `commands`）须自行保留 `typecheck` / `test`——`--commands` 是**整链替换**，默认链扩展不会自动跟随；本仓库自用链（`.github/workflows/security-auto-fix.yml`）的这一一致性由 `pnpm run check:verify-chain` 门禁校验（判定口径见 `scripts/check-verify-chain.mjs` 头注释）。
- 已知限制：install/lint/build/typecheck 通过 ≠ 运行时功能正确（test 已纳入默认链，但仍无法覆盖未写成测试的运行时行为）；命令语义不实（如 `"typecheck": "tsc --noEmit || true"`）无法机检；「typecheck / test 长期为红」由命令级既有失败基线豁免；基线链采样**安装失败即短路**（M62.1，见下条「基线短路」），修复后验证仍首失败即停；验证耗时逐包完整链（含 typecheck / test，test 通常为最慢一步）；快照回滚不还原 node_modules；**既有失败基线已做区分（命令级）**——采样时机、豁免判定、两个口径（`verificationPassed` / `verificationBlocking`）与代价口径见本节内「零告警仓库按需跳过修复前基线采样」条（单一事实源）；**退出码 / 平台 run 状态口径已同步（2026-10-09 修复）**——「仅存在既有失败」的运行不再判失败：`PRE_EXISTING_FAILURE` 纳入 `SKIPPED_AUDIT_CATEGORIES`、既有失败验证 action（`preExisting`）不计入失败动作、仓库成功判定改用归因口径（`isRepoVerificationBlocked`，与门禁单一事实源）——这类运行的退出码为 0/1（平台 `completed`），不再触发 `engine_exit_2` 误标 `failed`；本次改动引入的失败（`verificationBlocking === true`）仍判失败（exit 2）不变；test 另引入三条新失败路径——占位 test 脚本（`npm init` 默认的 `exit 1`）/ 测试依赖网络·密钥·浏览器等外部资源 / 套件耗时超单命令超时（10 分钟），三者均按当前口径判失败并回滚。
- **环境性安装失败与非归因口径（2026-10-13）**：容器内 `pnpm install` 环境性失败（无 stderr 诊断）归 `ENVIRONMENT_ERROR` 并**不归因本次运行**（机制、信号保留与平台侧映射详见 [pnpm-lockfile-fixer.md §2.4](./pnpm-lockfile-fixer.md)）；**零告警仓库另跳过 lockfile repair**（保留修复后验证链——其 `verificationPassed` 是多仓库运行出口码判定的成功信号），既消除「零告警 + 环境性安装失败 + 既有基线失败」被 `engine_exit_2`「所有仓库失败或全量回滚」误标的最大放大器，又不退化多仓成功判定；`pnpm install` 执行方式（`--no-frozen-lockfile`）与锁文件修复策略链语义不变。**基线成本**：修复前基线采样对零告警仓库的开销已按「按需采样」收口（见下条）。
- **验证链成本收口：零告警按需跳过基线采样 / 0 写入跳过后验证（2026-10-16 / 2026-11-09）**：零告警仓库按需跳过修复前基线采样——基线采样的实质作用只有一条——命令行级「修复前即红」集合，供修复后验证做 `preExisting` 豁免（出口码 / 门禁谓词的全部下游消费者均挂在 `FixAction.preExisting` 与 `PRE_EXISTING_FAILURE` 类别上；`verificationPassed` 是原始全绿信号，与基线无关）。零告警仓库（依赖告警与 Code Scanning 告警均计入 `alertsCount`）本次对该工作区无任何写操作，且此时运行尚未采样过基线 ⇒ 工作区仍是 pristine，故「修复后失败」与「若采样的基线同样失败」等价——**不采样但保留豁免**（run 级归因局限同 `verification-gate.ts` 所述：共享 workDir 下无法逐仓库区分）。落地三点：① **只读抓取前置**——`prepareRepoFix` 拆为只读告警抓取（`fetchRepoFixInputs`）与写盘段（`prepareRepoFixSets`），先取告警再决定是否付基线成本；② **采样点收敛为「首个有工作的仓库」**——运行级「首采一次 + 跨仓库复用」语义不变，全零告警运行省去整条基线链（该 run 的零告警仓库仍各自跑修复后验证链）；③ **无改动即豁免**——零告警且尚无基线时以 `verifyProject` 的 `noChanges` 选项替代采样（复用既有 `preExisting` 链路与类别，报告文案注明来源：`no alerts or pending fixes for this repository in this run`）。**不变量**（定向用例锁定）：单仓「零告警 + 既有失败」仍为 exit 0（`verificationPassed=false` + `verificationBlocking=false`）；「健康零告警 + 真实失败」仍为 exit 1；有告警仓库的采样 / 修复 / 验证 / 回滚链路零行为差异。**已知边界**：零告警仓库若处理在有工作的仓库之后，仍复用运行级首采基线（口径不变）；采样点之前的前置仓库会先跑一轮验证链（暖态），对「同命令同工作区」的判定无实质影响；**有告警但 0 写入跳过后验证（2026-11-09）**：收尾时若 `progress.alertsCount > 0 && progress.fixed === 0 && !progress.lockfileRepaired`（本次没有实际写盘：告警全部跳过 / 仅跨 major 未授权 / 升级尝试失败并已回滚 / lockfile repair 未改文件）且预算仍可用（`hasBudgetForNextStep`），则跳过修复后验证——工作区仍为 pristine，验证没有对象；**预算已耗尽时不走该分支**，一律记 `budget`（阻断交付）。结果写 `verificationPassed=undefined` + `verificationBlocking=false` + `verificationSkipped='no-write'`：无改动即无可归因失败，该仓库无交付内容、不回滚、不记 `VERIFICATION_FAILED`，也不阻断同一运行内其他仓库的交付（与 `budget` 的「改动未验证 ⇒ 阻断整次运行交付」区分）。**零告警仓库不适用**（仍需 `verificationPassed` 作为唯一成功信号）；判据基于**实际写入**而非仅「是否有工作」（lockfile repair 真正改文件或有成功升级动作时仍照常验证）；采样触发面按「可写工作」判定（可修复依赖 / 成员清单 / 自动修复模板告警；跨 major 未授权只否决 lockfile 告警这一贡献）。**已知边界**：`peer-only` / `override-protected` / 锁定版本已达标等「标称可修复但实际不写盘」的告警仍会触发一次基线（写盘前无法精确预判，方向保守）。展示口径见 [report-generator.md](./report-generator.md) 与平台运行详情。
- **基线采样只读链（2026-11-17）**：默认链的 `pnpm lint` 是**写模式**（`--fix`），基线采样会在 pristine 工作区改写文件——「修复前基线 = 未改动工作区」的前提被破坏，归因与回滚都会失真。`resolveVerifyCommands` 新增 `readOnlyLint`：**仅基线采样**在目标仓库存在 `lint:check` 脚本时把 `pnpm lint` 换成 `pnpm lint:check`；无该脚本时回退 `pnpm lint`（不假设脚本存在）；自定义链不替换（显式配置优先）。修复后验证仍走原链（保留自动修复能力）。**命令名等价**：基线只读链的失败集合含 `pnpm lint:check` 时同时视为 `pnpm lint` 失败（`expandLintCommandAliases`，既有失败豁免与 quick-verify「已知红不重跑」两处消费点共用），否则命令名分叉会让既有失败被误归因本次并回滚合法修复。**边界**：只读承诺仅覆盖默认链——`--mirror-ci-scripts` 追加的镜像脚本可能是写模式，且 `pnpm run x` 与默认链命令名永不等值、不参与别名。**别名的代价**：当 `lint ⊂ lint:check`（本仓即如此：`lint:check` 额外跑平台 lint）时，基线因平台 lint 红、修复后 `pnpm lint` 因新引入错误红，会被判为既有失败（本次改动引入的 lint 回归被豁免）——与既有「命令级豁免」粒度同类，方向是「宁可少交付」之外唯一能保住合法修复的折中，故接受并在此登记。自仓复跑（2026-11-17）：`install --frozen-lockfile` / `lint:check` / `build` / `typecheck` / `test` 全绿（根 `pnpm test` 425 文件 / 6267 passed），交付验证不再依赖 `pre-existing` 豁免。
- **默认链的框架前置步骤（M69.2，2026-11-28）**：根级 Nuxt 3+ 仓库自动在 install 后插入 `nuxt prepare`，边界与短路口径见 [验证链与 CI 口径对齐 §8.1](../governance/verification-ci-alignment.md)。
- **基线短路：安装失败即停止后续采样（M62.1，2026-11-17）**：`sampleVerificationBaseline` 以 `stopOnFailureWhen: isInstallCommand` 采样——安装命令（`pnpm install …` / `corepack pnpm@x install …`）失败后**不再 spawn** 后续命令：同一工作区 / 同一 lockfile 下它们必然同因失败，继续跑只烧预算（红仓库单轮基线是最大成本项）。非安装命令失败**不短路**，lint / build / typecheck / test 各自保留独立读数。被短路的命令经 `SampleBaselineOptions.onSkipped` 回报为 `{ command, reason: 'install-baseline-failed' }`，写入 `RepositoryResult.baselineSkippedCommands` 与 `summary.baselineSkippedCommands`（按**命令**计数），报告 `## Baseline Skipped` 段**逐条**披露（仓库 + 命令 + 原因），平台运行详情只显示运行级**命令总数**（逐条见报告；summary 快照不携带命令列表）。**语义边界**：未采样 ≠ 通过，也 ≠ 「已确认既有失败」——它不进 `verificationSkippedByReason` 家族（该家族表示终验未执行，此处终验照常执行），未采样命令的终验失败按既有保守口径**归因本次改动**（未知不算既有）。**代价**：① 坏 lockfile 仓库修复安装成功后，长期为红的 test 不再获得基线豁免 → 宁可少交付也不交付坏 PR（与 §12.12 交付正确性同向）；② 环境性安装失败（网络超时 / OOM / 单命令超时）同样触发短路，lint / build / typecheck / test 读数一并消失，其终验失败按本次归因（与「环境性失败不归因」相邻但不冲突：归因对象是**修复后**的验证失败，环境性安装失败本身仍记 `ENVIRONMENT_ERROR`）；③ `quickVerifyProject` 的「基线已红命令不重跑」只认基线中真实失败的命令，未采样命令不在其中——install 红 + 自动修复型 Code Scanning 告警的仓库会在批级 quick-verify 重跑一次 lint（成本面已登记残余，见 todo M62.1 执行记录）；④ **统计范围**：`baselineSkippedCommands` 只计入**采样仓库自身**（多仓共享 workDir 时运行级首采只对该仓可信），不是全运行所有仓库的合计；⑤ 运行级取消导致的未执行命令**不登记**为未采样（取消未执行不得伪装既有失败，见 §12.13）。
- **验证链注入 env 与目标仓库测试断言的冲突面（2026-10-16 实证）**：`buildSpawnEnv` 总是构造子进程 env，并在**父环境无代理**时注入审计代理（`HTTP_PROXY` / `HTTPS_PROXY` / `ALL_PROXY` 指向本地拦截代理；`NO_PROXY` / `no_proxy` 自 2026-11-21 起为用户项 + 回环基线的合并值，此前为置空）——这正是「工具验证自身」时的形态：版本化 override 探针与修复后验证都会把该 env 传进**目标仓库自己的测试进程**。目标仓库的测试若断言「宿主环境无代理」（本仓库 `verification-runner.test.ts` 有两例），在该 env 下必然假红 → 探针判失败并回滚，外部现象是「抓到告警、修复 0」而失败点只能靠链差推理（2026-10-16 定时 run：3 个版本化 override 探针全失败、PR 零升级，根因即此）。**已落地处置：测试侧对宿主 env 免疫**（用例隔离时清零并还原全部代理形态、大小写各半），**不改注入条件**（「无代理才注入 + 有既有代理不覆盖」是网络审计的设计前提；2026-11-21 仅调整 `NO_PROXY` 合并语义与补充 `NODE_USE_ENV_PROXY`）；通用面（目标仓库自身的同类断言）属产品级设计问题，暂以「`quick-verify` 失败日志带失败命令 + 脱敏原因」保证可观测性。

### 12.10 安装类命令的超时口径与版本化 overrides 合批（2026-10-17）

- **超时口径单一事实源**：同类 `pnpm install` 调用（依赖升级安装 / 锁文件诊断 / frozen 校验 / 修复策略）此前四处各持一份硬编码超时（120s / 120s / 120s / 180s），与验证链单命令 10 分钟上限口径分裂——实测探针安装间隔 2m01s / 2m39s 与 120s 上限吻合，说明大量安装是**被超时打断**而非"装完失败"。收敛为 `packages/engine/src/fixers/install-timeouts.ts`：缺省 300s（依据：实测成功安装 30s–3min）、经 `DEPENDFIX_INSTALL_TIMEOUT_MS` 覆盖、越界 / 非法回退默认。验证链单命令上限**刻意不同源**（前者是"装依赖"、后者是"跑目标仓库脚本"，预算与性质分离）。
- **执行方式**：安装 / 锁文件修复 / 验证类命令统一走受管异步执行（`runners/process-control.ts`），命令启动前检查运行级取消（已取消则不启动），登记 PID 以便按进程树终止（见 [executor-process-isolation.md §8](../governance/executor-process-isolation.md#_8-执行超时与运行级取消-2026-10-17) 的契约）。
- **版本化 overrides 合批**：可修包 ≥ 2 时，先尝试**一次写盘 + 单次安装 + 组级验证**（`applyVersionedOverridesBatch` + `app/repo-fix-batch.ts`）；**非环境性**失败（普通安装失败或组级验证失败）→ 回滚到合批前快照 → 回退**逐包**路径。**合批只做加速**：成功时为每包各产出一条版本化 override 动作（报告表 / PR 正文 / 内容指纹 / 提交信息口径与逐包路径逐字一致）；非环境性失败时不产出动作、不计数、不写审计条目——真实归因交由逐包路径给出，故 `alertsFixed` / `alertsFailed` / 出口码在两种路径下语义等价。**环境性失败例外（见 [§12.11](#_12-11-安装诊断的-stdout-证据、有界落定与基线快速失败-2026-10-18)）**：信号终止 / 超时（且非运行级中止）时跳过逐包重试，记 `ENVIRONMENT_ERROR`（不归因本次运行）并停止后续成员 / 分组安装链；运行级中止按 `ABORTED` 独立上报，不写 `ENVIRONMENT_ERROR`。
- **单包不启用合批**：条目数 = 1 时行为与改动前完全一致（避免为优化引入无谓分支）。
- **公开 API 面变化（明示）**：`applyVersionedOverridesBatch` / `VersionedOverridesPlan` / `VersionedOverridesApplyResult` 经 `fixers/dependency` 出口对 `@dependfix/engine` 消费者可见（新增，非破坏性）；`LockfileFailureCategory` 联合类型新增 `'ABORTED'`（破坏性：穷举 switch 的消费者需补分支）；`repairLockfile` / `classifyLockfileFailure` 由同步改异步（破坏性，仓库内消费方已同批适配）。

### 12.11 安装诊断的 stdout 证据、有界落定与基线快速失败（2026-10-18）

- **stdout 证据（pnpm 11）**：pnpm 11 把安装脚本（`prebuild-install` / `node-gyp` / `postinstall`）的错误写到 **stdout**，stderr 为空是常态。旧的 `describeInstallError` / `classifyLockfileFailure` 只读 stderr，导致「`exit code 1` + `no stderr diagnostics`」这类无根因文本。现由 `fixers/process-signals.ts` 的 `getInstallDiagnostics` 统一读取 **stderr + stdout**：只有一路有内容时保持原纯文本形态（不破坏既有报告列），两路都有时按 `stderr:` / `--- stdout ---` 标注；每路头 2,000 + 尾 1,800 字符摘要（单路上限 4,000，两路合并约 8,000），先脱敏后截断，避免大输出撑爆日志与报告、也避免凭据落在截断边界。lockfile 链的失败详情再用尾部优先截断（500 字符）保留 `gyp` / `ELIFECYCLE` 等根因。`toExecLikeError` 同时回填 `stdout`，lockfile 链的 `verifyFrozenLockfile` / 策略错误与依赖升级链的 `describeInstallError` 共用该口径。
- **可读提示**：`classifyInstallFailure` 在既有 `minimumReleaseAge` 之外新增两类——`prebuild-install ... timed out` / `gyp ERR! find Python` / `node-gyp rebuild` → 「原生模块构建失败：预编译包下载可能超时且环境缺 Python / 构建工具链，安装 `python3/make/g++`（full 变体：平台 `--build-arg PLATFORM_VARIANT=full` / 沙箱 `sandbox-full`）或确保 prebuild 可达」；`ERR_PNPM_IGNORED_BUILDS` → 「pnpm 忽略了未批准的构建脚本，仅对可信依赖补 `allowBuilds` / `onlyBuiltDependencies`」。只匹配错误码，不匹配普通成功安装也会打印的 `Ignored build scripts` 警告，避免误导排查方向。
- **有界落定（2s 宽限期）**：`runners/process-control.ts` 与 `runners/verification-runner.ts` 不再只等 `close`。直接子进程 `exit` 后启动 `STREAM_CLOSE_GRACE_MS`（2s）宽限：`close` 正常到来则立即落定；孙进程仍持有 stdout/stderr 时主动 `destroy` 管道并用已捕获输出落定；超时路径在杀进程后同样启动该兜底。若宽限期结束时仍未观察到直接子进程 `exit`（不可中断状态 / kill 未生效），结果标记 `terminationUnconfirmed`，调用方不得把「放弃等待」当成「已终止」。生产实证（run `6852f841180016bb`，push-all-in-cloud）：5 分钟安装超时因孙进程持有管道拖到 12 分钟，直接吃掉单仓 30 分钟预算。
- **修复前基线快速失败**：`verify-project.ts` 的 `findInstallBaselineFailure` 只识别默认链的安装命令（`pnpm install …` / `corepack pnpm@x install …`），不把 lint / build / test 的既有失败当成安装问题。`ensureVerificationBaseline` 额外返回**当前仓库**的基线（运行级首采记录 `repo`，多仓复用时不把 A 仓的安装失败套到 B 仓）；`repo-fix-finalize.ts` 的 `recordInstallBaselineFailure` 输出 `PRE_EXISTING_FAILURE`（含失败命令与诊断，跳过类白名单不计出口码），`processRepoFix` 据此跳过版本化 overrides / 跨线 / 成员 / 分组升级四条安装链。**边界**：lockfile repair 与修复后验证照常启动——若 `--frozen-lockfile` 失败是 lockfile 漂移而非环境问题，修复后可让下一轮正常运行；repair 未改文件且无成功升级时按 §12.9 的 0 写入语义跳过终验。**出口码语义**：环境破损（基线安装失败 / 合批环境性失败）按既有非归因口径不计入失败动作与出口码，可能出现「有证据、0 修复、exit 0」；平台不得把 exit 0 当成修复成功，需结合 `errors` / `alertsFixed` 判定。告警账目证据（run `6852f84106801968`，rss-impact-server）：`gh api '/repos/CaoMeiYouRen/rss-impact-server/dependabot/alerts?state=open&per_page=100' --jq length` = 26；默认上限保留 20、截断 6；跨大版本跳过 4（nodemailer 10.0.5 / 10.0.6 / 10.0.9、@opentelemetry/core 2.8.0）。
- **合批 / 逐包环境性短路**：`applyVersionedOverridesBatch` 的结果新增 `environmental`（信号终止 / 超时，由 `isEnvironmentalInstallError` 判定；`aborted` 优先返回 false，中止是独立类别 `ABORTED`）。合批失败为环境性时跳过逐包重试并记 `ENVIRONMENT_ERROR`（不归因本次运行）；逐包安装遇环境性失败时同样记 `ENVIRONMENT_ERROR`、不产出失败动作 / 不计 `alertsFailed`，并立即停止本仓库剩余安装尝试（含成员 / 分组升级）。**非环境性**（普通 exit 1）仍保留逐包回退，用于隔离单个坏 override。
- **运行镜像工具链变体（2026-11-26 M68.1 更新）**：`python3 make g++` 只保留在 **full 变体**（`executor-base`，供 `sandbox-full` 与平台 `--build-arg PLATFORM_VARIANT=full`）；**默认平台镜像为 slim**（`executor-base-slim`，只有 `git`），编译链不再无条件随运行镜像分发。目标仓库的原生模块优先下载 prebuild；下载失败或无对应 prebuild 时回退 `node-gyp` 源码编译，slim 镜像会以 `gyp ERR! find Python` 失败，`classifyInstallFailure` 的提示据此指向可落地的 full 变体（平台 `PLATFORM_VARIANT=full` / 沙箱 `sandbox-full`）。工具链不是充分条件——node headers / prebuild 源（`nodejs.org`、GitHub Releases、`~/.cache/node-gyp`）仍需可达，部分模块另需 `linux-headers`（当前未装，已知边界）。**校验**：`docker/check-toolchain.mjs` 逐项探测（busybox `command -v a b c` 部分缺失仍可能 exit 0，不能作为门禁），构建期与 `smoke-test.sh` 场景 0b 双向断言（slim 必须全缺 / full 必须齐全）。**体积实测（2026-10-18 审计方同 digest 基础镜像的工具链增量成本，非本次变体差值；本次变体前后读数见 [platform-image-variants.md](../governance/platform-image-variants.md#_5-实测读数-2026-11-26-linux-amd64-本机-docker-29-7-2) §5）**：`/usr` +约 303MB、content size +约 110MB、`docker images` disk +约 421MB；执行仍为非 root 容器。变体取舍与回退路径见 [平台镜像工具链变体设计](../governance/platform-image-variants.md)。
- **不做什么**：不持久化 pnpm store（该事项已上收 M47.4）；不在运行摘要 / UI 展示截断与跨大版本跳过数（P2 backlog）；不做通用 `deadlineAt` / 剩余预算机制（P2 backlog）；不改 `EXECUTION_TIMEOUT_MS` / `DEPENDFIX_INSTALL_TIMEOUT_MS` 缺省值；不改验证链条数与顺序、告警选择与锁文件修复策略链语义。

### 12.12 交付正确性：零修复、安装既有失败、override 生效与收敛判定（2026-10-18）

生产复盘（`rss-image-download#103` / `hexo-cloudflare-counter#114` / `cookie-cloudflare#84` / `nest-template#2421`）暴露四类「PR 建了但不可信」的独立缺口，本批按 **P0 交付正确性** 收口：

- **零修复不交付**：`commitLocalChanges` / `executeFixAndPrMode` 原先只看 `hasGitChanges`；`.gitignore` / `pnpm-workspace.yaml` 的 allowBuilds 等 side-effect 改动也能让零修复运行产生 commit + PR（`nest-template#2421`：0 升级 / 0 锁文件修复，PR 只有 `.gitignore`；CI 以基线同一个 `ERR_PNPM_BROKEN_LOCKFILE` 失败）。现由 `app/delivery.ts` 的 `hasDeliverableFixes` 统一判定：至少一个成功且非 noOp 的 `dependency-upgrade`（排除 `PR #N` 记录）/ `code-scanning-fix` / `lockfile-repair`；零修复时跳过提交 / PR；PR 路径回滚本次运行产生的脏工作区（commit 模式保留工作区供检查；运行前已有用户改动时两路径都不自动回滚）。`tryLockfileRepair` 对「lockfile 已合规、内容未变」标记 `noOp`（`LockfileRepairResult.changed === false`），不再把「无需修复」计成修复动作。
- **修复后安装仍既有失败不交付**：`PRE_EXISTING_FAILURE` 只表示「不归因本次改动」，不等于「PR 的 CI 会绿」。若修复后验证中安装命令仍以 `preExisting: true` 失败（如目标仓库 lockfile 本身损坏），普通 PR 的 CI 必然同因失败。现由 `hasPreExistingInstallFailure` 在提交 / PR 前拦截；若 lockfile repair 让安装转绿（修复后无该失败 action），仍允许交付。新增 `app/skipped-delivery.ts` 承载跳过交付时的回滚（复用 `rollbackChanges`，保留 `preExistingDirty` 保护面）。
- **override 生效校验（所有写入路径）**：`pnpm install` 成功 ≠ override 真正生效。通用 override 已存在、但被更具体的路径级规则压过时，pnpm 可能认为 lockfile 已最新而不重解析——日志报「升级成功」、实际无 diff、commit 被跳过（`cmyr-skills-agents` 的 `undici` 7.28.0 实证）。现 `overrideTransitiveDependency` 与 `applyVersionedOverridesBatch` 在 install 后回读 **全部** 锁定实例（`override-verification.ts`）：单包 override 要求所有实例 >= 目标；版本化 override 只校验对应 major 的实例；仍有低于目标者 → 回滚 + 失败（不再有「假成功」）。原先仅覆盖「无 `pnpm-workspace.yaml` + pnpm v10+」的风险分支，现覆盖 workspace 写入路径。
- **收敛判定按全部实例**：`applyGroupUpgrades` 原先用 `readLockfileVersion`（最高版本）判断「已收敛」；`cookie-cloudflare` 的 `undici` 7.30.0 让 5.28.4 / 5.29.0 被误判为已修复，报告 `Converged: 1` 但 10 条 `< 6.28.0` 告警仍在。现按 `readLockfileVersions` 全量判定：**最高实例 < 目标**时仍走常规升级（no-downgrade 保护只在最高实例已达标时生效）；**最高实例 >= 目标且全部实例 >= 目标**才算 `alertsConverged`；**最高实例 >= 目标但仍有低实例**（低 major / 其它 manifest）时按 advisory 受影响区间细分（2026-11-17 起）：低实例全部不在区间 → 计 `alertsConverged`；部分仍受影响 → `mixed-instance`；全部仍受影响 → `cross-major`（warn 文案 `<reason>; lower-major instance needs manual review`），详见下条「跨 major 判定前移」。
- **安装基线失败后的告警结论与有界重试（2026-11-17）**：安装基线失败时依赖升级链整体跳过，此前不产生任何告警级结论 → 运行级收官只剩 `[summary] N alert(s) not fixed — no skipped outcome recorded`。现收尾按两条出口处置：
  - **锁文件修复真正改写文件**（`progress.lockfileRepaired`）→ 按预算重试**一次**升级链（`retryUpgradeChain`），并写 `INSTALL_BASELINE_RETRY` 审计条目（跳过类白名单，不影响 exit code）；重试链自身产出告警结论。
  - **其余情形**（repair 未生效 / 预算不足 / 无 repair 对象）→ 逐告警记 `skipped('install-baseline-failed')` + `alertsSkippedByReason` 计数，报告与平台按该原因展示，不再落到「无跳过结论」兜底。
  - **边界**：只重试一次（不递归、不无限重试）；预算门与既有 `budgetAllows` 同源，重试前的**安装复检**用基线失败命令原样再跑一次并按剩余预算夹取超时（复检不过则保持「整链跳过」结论）；`code-scanning` / `code-quality` 告警不参与该结论（独立修复链）；**重试路径不补记** `install-baseline-failed`——重试链若在预算 / 环境性失败处提前中断，剩余告警可能没有显式结论（回落收官兜底行），故 AC①「每条告警有原因」限定为**非重试路径**；重试失败会产生失败动作（exit 1 / 交付拦截），这是「正常链路本会失败」的等价结果，不是回归；重试后不再补跑 lockfile repair（repair 在链前，重试写入的 overrides 由各步骤自身安装判据兜住）；坏 lockfile 仓库的 `cross-major` / `mixed-instance` / `transitive-only` 细分会被统一记成 `install-baseline-failed`（链路整体未执行，平台不应读成「无跨 major 告警」）；`fixable` 但无推荐版本的告警仍按既有「无推荐版本」边界处理，不落该原因；同名 token 跨两个域：`SKIP_REASONS`（告警级链跳过）与 `BASELINE_SKIP_REASONS`（命令级基线未采样）都含 `install-baseline-failed`，平台两处文案已区分，勿混读。
- **跨 major 判定前移与 advisory 区间过滤（2026-11-17）**：跨 major / 混合实例 / 仅传递依赖三类形态统一由 `app/cross-major.ts` 的纯读谓词判定，**基线采样前置与修复链共用同一套谓词**（此前前置用简化的 `crossMajorOnly`、链路另算 `manualCrossMajorAlerts`，两处会漂移）：
  - `isManualCrossMajorAlert`：需跨 major 且不满足自动准入（开关开 + 根直接依赖 + 单实例，准入**不放宽**）；
  - `isTransitiveOnlyCrossMajor`：开关已开且告警**本身是传递依赖** → 跳过原因记 `transitive-only`（`dependencyType` 优先，缺失时回退「非根直接依赖」——workspace 成员直接依赖不算传递依赖）；
  - `isNonWritableMixedInstance`：最高实例已达标、仍有低于目标的实例，且这些实例所在大版本线**没有目标**（版本化 override 不会写盘）→ 判「无可写工作」，不付基线。区间只决定链路里的归因（受影响 → `mixed-instance` / `cross-major` 跳过；不受影响 → `alertsConverged`），不改变「该包是否写盘」（写盘与否由「低 major 线是否有目标」决定；**顶层大版本线覆盖**同样按区间过滤）；有 `dependencyPath` 时路径级补丁会独立写盘，不判无工作；同包多 advisory 覆盖低 major 时 `hasWritableOverrideWork` 为真，同样不判无工作；
  - `assessLockfileWork`：全部 lockfile 告警都属上述两类时判「无可写工作」，跳过修复前基线（与「零告警 / 全部不可修复」同语义）。
  - **区间来源**：`NormalizedSecurityAlert.vulnerableRange`（dependabot `security_vulnerability.vulnerable_version_range`；pnpm-audit legacy `vulnerable_versions` / modern `via[].range`）。GitHub 形态是**逗号分隔**（`>= 1.0.0, < 4.17.21`），判定前归一化为空格形态再解析；区间缺失 / 无法解析 / 版本非法一律**保守视为受影响**（不放宽跳过）。
  - **版本化 overrides 同步过滤**：`buildVersionedOverrides` 的**顶层大版本线覆盖**只对「低于目标**且**仍受影响」的实例生成；低于目标但已不在区间的实例不写覆盖（混合实例不再为无效实例付费安装）。**边界**：路径级补丁（`parent>child`，来自 `dependencyPath`）不按区间过滤（保守多修），且存在路径级补丁时不判「无工作」。
  - **跳过原因拆分**：`cross-major`（group 路径：全部低实例仍受影响；链路：任何非 `transitive-only` 的人工跨 major）/ `mixed-instance`（group 路径：部分受影响）/ `transitive-only`（开关开且告警本身是传递依赖，`dependencyType` 优先，缺失时回退「非根直接依赖」）；三者都在 `SKIP_REASONS` 与报告「Skipped & Truncated」段可区分。
  - **边界**：低于目标但已不在区间的实例全部收敛时按 `alertsConverged` 计（不计跳过）；「混合实例仍需人工」时 group 路径保留原 `cross-major` / `mixed-instance` 语义，不放宽 `allowMajorUpgrade` 准入。
- **不做什么**：不改 `PRE_EXISTING_FAILURE` 的归因 / 出口码口径（仍不归因、不改出口码；但修复后安装仍红时阻断普通 PR 交付，二者不矛盾）；不改验证链 / 安装链顺序；不做 draft PR / issue 降级通道（P2 backlog）；不做「目标仓库 CI 命令对齐 / 默认分支 workflow 健康预检」（该事项已上收 M47.1，已于 §12.14 落地）；不把路径级 override 的生效校验细化为 `parent>child` 映射（当前跳过，由完整验证兜底）。

### 12.13 基线完整链与单元回滚粒度（M46.3，2026-10-21）

- **基线完整链**：`sampleVerificationBaseline` 改用 `runVerification({ stopOnFailure: false })`——首条**非安装**命令失败后仍执行后续命令，逐条保留 `CommandResult`。`success` 在任一命令失败时为 false，`failedCommand` / `failure` 记录**首条**失败；修复后验证（`verifyProject`）仍使用默认「首失败即停」，避免改变交付链语义。这样 `pnpm install` **通过**、后续命令失败时不再遮蔽 `pnpm test` 的既有失败（`nest-template` 形态：install 红 + jest `No tests found` 是历史动因，但 M62.1 起安装命令失败即短路，该形态下 `test` 不再被 spawn、也就不会进入 `baselineFailedCommands`——其终验失败按「基线缺失命令」保守归因本次，取舍见 §12.9「基线短路」代价①），`test` 命令的基线失败（安装通过时）得以进入 `baselineFailedCommands`，修复后同命令失败被标 `PRE_EXISTING_FAILURE`，不误归因本次改动。
- **豁免口径不变**：仍按「同一命令在基线中也失败」豁免；基线缺失的命令保守归因本次。`SCRIPT_NOT_FOUND` 继续走跳过类审计；`No tests found` / 工具链缺失表现为命令失败，由完整链采样后按同命令既有失败豁免（**仅限安装命令通过的仓库**：安装命令失败即短路，其后命令无基线读数，按保守口径归因本次），不新增独立错误类别。运行级取消仍立即停止，不把「取消未执行」伪装成既有失败。
- **单元 checkpoint**：在依赖修复单元（版本化 overrides 合批 / 单包、跨 major、成员升级、分组合批 / 逐包回退）**开始前**记录工作树 checkpoint，单元成功时保留为可回退基线。实现用 `git stash create` 生成游离 commit 对象（不移动 HEAD、不新增 ref；工作区干净时用 HEAD），保存 `actions.length`、`allErrors.length`、`RepoFixProgress` 计数与 `RunSummary` 快照；恢复用 `git read-tree --reset -u <checkpoint>`（HEAD 不动，改动回到工作区 / 暂存区）。仅覆盖已跟踪文件；未跟踪的 AI 新建文件不纳入本批（记录为已知边界）。**建立失败（2026-11-09）**：分类判据（含静默失败的结构化探测）与证据口径见 [run-failure-taxonomy.md §5.9](../governance/run-failure-taxonomy.md#_5-9-基线完整链与单元回滚粒度-m46-3)；本层实现细节：`RepoFixCtx.checkpointFailures` 以 `仓库:分类` 做 run 级去重（同因只记一条降级审计），审计消息含 stderr 尾部、`git status --porcelain`、`git rev-parse HEAD` 与是否中止；异常路径 stderr 可能为空（异常消息在 detail）；abort 档由同批 `ABORTED` 计入退出码，本类别自身仍为跳过类。
- **默认回滚粒度（用户 2026-10-21 确认）**：`rollbackGranularity = 'unit'`。修复后完整验证仍存在「本次引入失败」时，`finalizeRepoFix` 取当前仓库**最近一个 checkpoint**，截断该 checkpoint 之后的 actions / 恢复进度与 summary，并重跑一次完整验证：
  - 重验通过 → 保留更早已通过 probe 的单元并继续交付（记录 `[rollback] selective rollback applied`）。
  - 重验仍失败 / 无 checkpoint / 恢复失败 → 记录 `ROLLBACK_GRANULARITY_DEGRADED`（跳过类审计，含仓库、原因与影响范围），随后由 `enforceVerificationGate` 执行整仓 `git reset --hard HEAD` 逃生回滚。
- **逃生开关**：`--rollback-granularity=repo` / `DEPENDFIX_ROLLBACK_GRANULARITY=repo` 关闭单元回滚，保持既有整仓回滚；默认 `unit`。`preExistingDirty` 保护面不变（运行前有用户改动时禁用选择性回滚，门禁也不自动整仓回滚），整仓回滚仍保留为最终逃生路径。
- **边界与风险**：① 只尝试一次「回退最近单元 + 重验」，不在失败路径做多单元递归搜索（最多一次完整验证链额外开销；仅当首次 lockfile repair 真正改文件时才重做 repair）；② 无 checkpoint / checkpoint 恢复失败 / checkpoint 之后存在失败单元动作或实质性错误 → 记 `ROLLBACK_GRANULARITY_DEGRADED` 并整仓回滚（不抹掉失败审计；审计类降级条目 `ROLLBACK_GRANULARITY_DEGRADED` 不计入该判定，截断时保留，判定基线为 checkpoint 的 `substantiveErrorsLength`）；③ 多仓共享 `workDir` 时 checkpoint 带仓库归属，但文件级改动无法按仓拆分，仍按当前仓库最近 checkpoint 处理并在降级审计中说明；④ `git read-tree` 恢复把改动放回暂存区，最终 commit / PR 内容不变；`preExistingDirty=true` 时禁用选择性回滚（沿用门禁保护面）；⑤ checkpoint 对象不写 ref，退出前无须清理，由 git GC 回收。
- **影响面**：`RuntimeConfig` 新增**可选** `rollbackGranularity`（缺省按 `unit` 处理，避免破坏既有程序化调用；平台 `scan-orchestrator` / CLI / env 可显式覆盖）；`ROLLBACK_GRANULARITY_DEGRADED` 为跳过类审计，不改变 exit code / 平台 `failed` 判定（checkpoint 建立失败的中止档由同批 `ABORTED` 条目计入退出码）。

### 12.14 验证链与目标仓库 CI 口径对齐（M47.1，2026-10-23）

- **问题**：PR 正文 `Verification` 区块来自 engine 本地验证链，与目标仓库 CI 不是同一口径（典型：CI 只跑 `lint / build / test`，默认链还跑 `typecheck`），红绿平铺导致「PR 是否真的过 CI」不可判读。
- **落点**：`packages/engine/src/github/ci-alignment.ts` 只读默认分支检出的 `.github/workflows/*.yml|yaml`（只解析 `jobs.*.steps[].run`），把 lint / build / typecheck / test 四类语义项与本次**实际执行**的命令集比对；`verifyProject` 完成处写入 `RunResult.ciAlignment`（同仓库多次验证取命令并集，并复用首轮健康预检）。PR 正文新增「CI 口径」区块（固定行预算，`formatCiAlignmentSection`），Markdown 报告新增 `Verification Alignment` 段（`describeCiAlignment`），文案事实源在 `@dependfix/core`。解析边界（文件数 / 字节 / 非普通文件上限）、健康预检与完整降级矩阵见 governance 稿。
- **降级口径**：无 workflow / 非法 YAML / 非 GitHub Actions / 超解析上限 / 软链等非普通文件 → `unreadable`（「未能读取 CI 配置」）；CI 无可识别语义项 / 本次为自定义链 → `inconclusive`；默认分支健康预检失败 / 限流 / 超时只 warn，不标注失败结论。**任一降级均不阻断运行、不改 exit code 与交付判定**。平台侧本批零代码改动（`RunResult` 经进程内结果直接回到 `platform-delivery.generatePRBody`）。
- **不承诺**：只描述命令口径，不预测 CI 结果；不按 workflow 替换验证命令；不覆盖 GitHub Actions 之外的 CI。完整设计与已知边界见 [verification-ci-alignment.md](../governance/verification-ci-alignment.md)。

### 12.15 lockfile 修复日志的「已合规」与「修复生效」语义（M47.2，2026-10-23）

- **问题**：`tryLockfileRepair` 对「lockfile 本就合规、`repairLockfile` 未改动文件」与「真的改写了 lockfile」输出同一句 `Lockfile repaired for …`，读者把前者读成「修好了但没提交」（2026-10-17 生产复盘）。
- **落点**：`packages/engine/src/app/helpers.ts#tryLockfileRepair` 按 `repairLockfile` 的 `changed` 分流——`changed === false` → `Lockfile already compliant for <repo> — no repair needed`；`changed === true` → `Lockfile repair applied for <repo> (strategy: …)`（语义不变，措辞与前者区分）；`changed` 缺省（类型可选，当前无生产路径）→ `Lockfile repair completed for <repo> (change status unknown)`，不把「可能改动」说成「已修复」；失败路径文案不变。`FixAction.noOp` 判据与日志同源（同一个 `noChange`），不出现「日志说已合规、动作却算交付」的错位。
- **契约核对**：旧串 `Lockfile repaired` 在**生产源码**零残留（`rg -n "Lockfile repaired" packages apps --glob '!**/*.test.ts'` = 0）；测试保留负例断言、规范 / 规划文档保留问题陈述，故「全仓」口径不成立、不作为验收判据；报告 / PR 正文 / 通知均不解析该日志文案，消费的是 action 的 `success / noOp / strategy / diff` 结构化字段。
- **不做什么**：不改 `changed` 判定（`fixers/pnpm` 的内容比较）；不改 `noOp` 对交付判定的既有语义（noOp 不计可交付修复）。**2026-11-13 补充**：基线已知损坏时禁用「已合规」、报告与日志按包聚合、平台收尾异常不翻转成功结论——口径与边界见 [run-conclusion-semantics.md](../governance/run-conclusion-semantics.md)。

### 12.16 环境性失败判据单点化与升级链路归因对齐（M47.3，2026-10-23）

- **判据单点化**：`fixers/process-signals.ts#isEnvironmentalInstallError` 是**唯一**判据，lockfile 诊断链（`classifyLockfileFailure` 把受管执行结果适配成同形错误后调用）与依赖升级链（`isInstallEnvironmentalFailure`）共用。规则按序：运行级取消（`aborted`）→ 非环境性（中止是独立类别 `ABORTED`）；信号终止 / 超时 → 环境性；有 stderr 诊断 → 非环境性；stderr 为空 → 环境性（静默非零退出）。**stdout 不参与归因判定**：pnpm 11 把安装脚本错误（`gyp ERR!` / `prebuild-install`）写到 stdout，那类原生构建失败仍按环境性与否的既有口径处理（stdout 只作证据保留，见 §12.11 与 [pnpm-lockfile-fixer.md §2.4](./pnpm-lockfile-fixer.md)）。升级链因此与诊断链同口径：`ERR_PNPM_*` / 解析失败等**有 stderr** 的失败照常归因仓库，静默非零退出不再被误报为仓库失败。
- **归因接线（四条路径 / 三个代码点）**：常规分组与拆组逐包（`upgradeAlert` 一个代码点覆盖两条路径）、跨线（`repo-fix.ts` 的 `major-upgrade`）、workspace 成员（`repo-fix-member.ts`）在安装结果为 `environmental` 时——① 由 `app/environmental-failure.ts#markEnvironmentalInstallFailure` 记一条 `ENVIRONMENT_ERROR` 审计（`stage: 'fix'`）并 warn；② 产出的 `FixAction` 带 `environmentalFailure: true`；③ 不增 `progress.failed`（即 `RepositoryResult.failed`）。多版本逐包与合批路径沿用 §12.11 的既有口径（记审计、不产出失败动作）。
- **计数与出口码**：**计数单位是「安装尝试」而非「故障事件」**——同一次环境故障可产生多条审计（升级链一次 + 后续 lockfile repair 的诊断 / 策略链各一次），故该字段用于可见性而非故障去重。`computeSummary` 跳过 `environmentalFailure` 动作（不进 `alertsFailed`，也不进 `alertsFixed`）；`environmentalFailures` 仍**只**按 `ENVIRONMENT_ERROR` 审计条目计数（单一事实源，避免同事件双计）；`computeExitCode` 谓词不变（跳过类类别 + `hasFailures` 排除该标记）——「零修复且全部环境性」运行 exit 0、平台 `completed` + 「环境性失败 N」，`alertsUnfixed` 仍如实计入未修复告警（不因不归因而假装已修）。真实失败动作照常进 exit code 与 `alertsFailed`。
- **停止语义**：环境性安装失败后停止本仓库剩余的**升级类**安装尝试（同一次环境故障重复试装只会重复同因失败并耗尽单仓预算）——合批 / 多版本逐包（既有）、成员升级（停止剩余成员并让调用方跳过分组链）、常规分组（停止组内后续包并只对本组已应用改动跑一次组级验证，通过则计 fixed、失败则整组回滚并计验证失败后停止）、跨线（`stopReason='environmental'`，跳过成员 / 分组链）。**边界**：`finalizeRepoFix` 的 lockfile repair 仍按既有流程执行（它是独立的锁文件修复动作，不在「升级类安装」范围）。
- **不回填**：历史 run 的 `scan_run.environmental_failure_count` 与 `summary` 快照不变，仅新 run 生效（不做数据迁移）。
- **风险登记**：判据在升级链上比改前**更宽**（静默非零退出现在也算环境性）——仓库自身失败若只把诊断写到 stdout（pnpm 11 的 `gyp` / `prebuild-install` 形态）会被记为环境性（不增 `alertsFailed`、不计 exit code）；缓解是 stdout 证据仍进 `FixAction.error`、失败日志带 detail、`environmentalFailures` 单列可见，人工可复查。反向风险（真实环境故障被归因仓库）由「有 stderr → 非环境性」的保守判定与判据反例用例兜住。
- **不做什么**：不改 `failure_kind` 枚举与平台分类表（`ENVIRONMENT_ERROR → install + transient` 仍为防御性映射）；不改验证链、出口码数值语义与交付守卫谓词；不把 stdout 诊断纳入归因判定；不回填历史数据。

### 12.17 家族锁步升级（M48.1，2026-10-24）

- **单一事实源**：家族清单与计划在 `fixers/dependency/families.ts`（`resolveFamily` / `planFamilyUpgrade` 纯函数，四家族：vitest / typescript-eslint / jest / react）；成员版本解析在 `family-versions.ts`；编排在 `app/family-upgrade.ts`；写盘在 `fixers/dependency/manifest-upgrades.ts`（与单包升级共用「校验 → 备份 → 一次写盘 → 一次 install → 整体回滚」实现）。
- **计划语义**：触发包始终按告警推荐版本判定（同 major 内的补丁升级同样写盘）；其它成员只在低于目标线时解析目标版本——`major` 维度取该 major 下最高稳定版（排除预发布），`version` 维度要求精确版本已发布。已在目标线的成员不降级、不重复写盘；不在 manifest / 协议声明（`workspace:` / `catalog:` 等）的成员记 `familyMemberSkipped` 并继续。
- **peer 校验**：`eslint` 不属于同 major 家族，只按成员目标版本的 `peerDependencies.eslint` 校验已安装版本（`eslint@9 + typescript-eslint@8` 为合法组合）；`ts-jest` 不参与锁步，按已安装版本的 `peerDependencies.jest` 校验目标 jest。不兼容（可解析且不满足）→ 整族放弃；range 无法解析时 fail-open 并记 `peerCheckSkipped`。
- **同版本冲突**：`typescript-eslint` 等 `version` 锁步家族中，若某成员已高于目标版本，精确同版本锁步将要求降级 → 整族放弃（`FAMILY_LOCKSTEP_FAILED`），不做静默混装。
- **registry 解析**：基地址取 `npm_config_registry` → 目标仓库 `.npmrc` 裸 `registry=` → 官方 registry；工厂与默认 resolver 统一归一化 URL（userinfo 剥离、仅 http(s)、不跟随重定向），错误消息只暴露 host。packument 按包缓存（成功缓存、失败驱逐，避免长驻进程把瞬时故障永久化；resolver 数量有上限）；单次请求 10s 超时。失败（不可达 / 4xx / 线内无稳定版）→ 整族放弃，不猜版本写入。
- **失败与留痕**：解析 / peer / 写入失败 → `FixAction.error` 以 `FAMILY_LOCKSTEP_FAILED` 开头 + 同名审计类别（计入出口码）；安装的环境性失败走 `ENVIRONMENT_ERROR`（不计入失败，动作带 `environmentalFailure`）；`override-protect` 命中任一成员 → `OVERRIDE_PROTECTED` + 跳过计数 + `noOp` 动作（不归因失败）。
- **边界**：只覆盖同一 manifest 内的直接依赖（跨 manifest 家族不做合并）；只有「至少两个成员需要写盘」时才走家族写入，否则退回既有单包路径；`dry-run` 不解析 registry、不写盘；不做自动家族推导与间接依赖家族合并；不承诺 TypeScript 编译器兼容矩阵。

### 12.18 CI 独有脚本纳入验证链（M48.2，2026-10-24）

- **执行源与接线**：`parseWorkflowCommands` 的 ok 结果新增 `runFragments`（原始命令 + `recognized|unrecognized` + workflow；与展示用 `unrecognized` 刻意分离，仅镜像计划时收集）。语义项只有在**与默认链同形的单一形态**下记 `recognized`（带 flag / env 赋值 / corepack 钉定者归 `unrecognized`，避免既不执行也不披露）。`planCiMirrorCommands(workDir)` 只接受单一形态 `pnpm|npm|yarn [run|run-script] <script>` 且脚本存在于根 `package.json#scripts`；带 flag / 额外参数 / env 赋值 / corepack 钉定 / `docker` / `gh` / 任意 shell 记 `unsupported-command`（install 类命令除外，视为已覆盖），脚本不存在记 `script-not-found`，超 3 条记 `over-limit`；只校验形态与存在性，不审计脚本体。`RuntimeConfig.mirrorCiScripts`（CLI `--mirror-ci-scripts` / Action `mirror-ci-scripts` / `DEPENDFIX_MIRROR_CI_SCRIPTS`，默认 `false`）经 `app/verify-project.ts#resolveVerifyCommands` 唯一入口在默认链后追加，因而同时服务修复后验证与修复前基线采样，自动获得同一超时（`DEPENDFIX_VERIFY_TIMEOUT_MS`，默认 10 分钟）、同一取消面与 `preExisting` 归因；首失败由既有 `runVerification` 短路。显式自定义链整链替换、**不与 mirror 叠加**。
- **契约与边界**：`CiAlignmentRecord.mirrored` / `mirrorSkipped`（**两者均可选**，兼容历史 JSON；`mirrored` 只含实际执行集）；`FixAction.commandSource`（`default` / `repo-config` / `ci-mirror`）逐条标注报告来源；PR 正文「CI 口径」增加「已镜像执行 N 条 / 跳过 M 条」（开启时 0 条也展示，占固定 ≤5 行预算首位）；多次验证 `mirrored` 取并集、`mirrorSkipped` 去重。workflow 缺失 / 非法 YAML / 超解析上限 → 不镜像且只记日志（缺失 workflow 为 info、解析失败 warn；不阻断），`unreadableReason` 仍按既有口径进入报告 / PR 正文；平台不新增开关、`verifyCommands` 优先级不变；不执行 `docker build` / `gh` / 任意 shell，不解析 matrix / secrets / services，mirror 字段不参与 M47.1 的 `status` 判定。

### 12.19 peer-only 同 major 回退：提升 manifest 直接依赖（2026-11-24）

- **问题**：部分实例只以 peer 身份存在（`pkg@ver(peer@x)`），pnpm 不会用 overrides 改写它们，于是同 major 内可修告警表现为「override 未生效 → 回滚 → 需人工」，无法交付（`rss-to-memos-sync` 的 vite 8.3.1 → ^8.3.3、`sharp-cloud-uploader` 同形态）。
- **判定与定位**：`classifyPeerOnlyFailure`（既有）判定「全部未达标实例都是 peer 实例」后，先尝试提升**声明该包为直接依赖**的 manifest，再决定是否落 `needs_manual`。提升点由 `fixers/dependency/peer-only-promotion.ts` 定位：优先读 `pnpm-lock.yaml` 的 `importers`（pnpm 记录的「安装组 → 声明」映射，`readLockfileImporterDeclarations`），缺失时回退根 `package.json`（锁文件落后但声明已存在）。
- **D1 决策（回退形态 / 锁定范围 / 回滚单元）**：① 只在**唯一**声明该包的 manifest 上提升单包字段（多声明 → 需人工，不自动多写，避免半族状态）；② **只在同一条版本线内提升**——目标 major 与候选 manifest 声明的 major 不一致即判需人工（不跨 major 升降）；③ 一次写盘 + 一次 install（复用 `applyManifestUpgrades`）；④ 回滚单元是「提升前该 manifest + `pnpm-lock.yaml` 的逐字节快照」，install 失败或提升后回读仍有低于目标的实例即整体还原，与 override 路径的备份链互不干扰；⑤ 不改 overrides 优先级、不改 `peerDependencies`。
- **版本线护栏**：版本化 override 的单 plan 可能带多个 key（同包多 major 共存）。提升目标取自 `collectFailingOverrideLines` 判出的**唯一未达标线**（key 的 selector major + 该线目标版本），禁止按 `Object.values(...)[0]` 任取；多条线同时未达标 → 不提升、落需人工。无 selector 的通用 key（`pkg: ^x`，单 major 主路径）按目标 major 定线、回读不按 major 过滤（与 override 的「覆盖全部实例」语义一致）；selector 解析接受 `8` / `^8` / `~8` / 完整 semver。失败线必须在 `rollback` **之前**归因——回滚会把本次已修好的另一条线也还原，事后重算会把单线形态误判成多线。提升后回读按该线过滤，避免用另一条线的实例「证明」成功。
- **接线**：单包 override（`overrideTransitiveDependency`）与**单 plan** 版本化 override（`applyVersionedOverridesBatch` 的 `plans.length === 1` 分支）在 peer-only 回滚后调用提升；合批（≥2 plan）不做提升——回滚已撤销整批 overrides，逐包提升会放大安装次数与预算，该形态仍走 `repo-fix-batch.ts` 的既有 `peer-only` 跳过（**无**文件 / 版本建议判据，属已知强度差异）。
- **三态可判读**：`DependencyFixResult.promotion`（`promoted` / `needs-manual` + 检查过的文件 + 原因 + 版本建议 + `isMajor`）。已提升 → 成功动作且 `FixAction.filePath` 指向提升点（报告细节列显示 `from → to (packages/xxx/package.json)`）；需人工 → 仍记 `peer-only` 跳过（不污染 `alertsFailed`）并落一条 `noOp` 动作携带判据（`peer-only-outcome.ts` 单点写入），**不带** `filePath`（文件未改动）；跳过 → 其它 skip reason。
- **失败传播**：提升安装的环境性失败（OOM / 超时 / 信号）以 `environmental` 透传，调用方据此停止后续安装尝试，而不是记「需人工」；快照 / 还原自身失败（只读工作区等）降级为需人工且不抛异常，保证「跳过而非失败」的口径不被打断。
- **边界与不变量**：提升后实例仍不足（consumer pin 死 / 另一个 peer 约束）→ 还原并落需人工，不谎报成功；从未写盘（无候选 / 多候选 / manifest 不可读 / 备份失败）不产生任何文件改动（含不残留 `.promote.bak`）；`dry-run` 不触发（调用方在写盘链路内）。

### 12.20 常规分组升级的组内合批（M70.1，2026-11-29）

- **问题**：常规分组（`upgradeGroups` / 前缀启发式）此前虽按组校验，但组内仍**逐包安装**——同组 K 个 minor/patch 单元要付 K 次安装，安装成本是分组的主要收益来源，未真正收敛。
- **单元与批次**：批次单元 = 同一 `manifestDir`（规范化后比较）的一次 minor/patch 跃迁；组内 ≥2 个可批单元时走一次 `applyManifestUpgrades`（一次写盘 + 一次安装），随后一次组级验证（`quickVerifyProject`）。单单元不启用合批，行为与改动前一致。
- **入批判定（`planManifestUpgradeBatch`，先命中先排除）**：不可修 / 无目标（`not-batch-eligible`）→ 家族锁步或家族探测异常（`family-lockstep` / `family-lockstep-error`）→ 间接依赖（`not-direct-dependency`）→ 协议声明 `workspace:` / `catalog:` 等（`non-semver-declaration`）→ 安全守卫（`already-converged` / `mixed-instance` / `cross-major`）→ 跨 major（`major`）→ 保护名单（`override-protected`）→ 调用方显式回退（`reverted`）。**未入批一律留给既有逐包路径**，因此收敛 / 跳过的记账口径（`alertsConverged`、`alertsSkippedByReason`）与改动前逐字一致。
- **成功路径**：按 `updates` 逐单元产出 `FixAction`（`from` / `to` / `isMajor` 取自批结果），`progress.fixed` 按单元数累计（与逐包「一包一次」同口径），工作区保持已应用状态并刷新快照基线。
- **失败路径**：非环境性失败（安装 / 组级验证）→ 批次助手回滚到批次起点（快照含成员 manifest）→ 日志点明回滚单元包名 → 回退既有逐包路径（逐包自带安全守卫与单包回滚）。环境性失败 → 记 `ENVIRONMENT_ERROR`（`markEnvironmentalInstallFailure`）并停止本仓库后续升级安装；运行级取消优先于环境性判定，记 `ABORTED` 且不写 `ENVIRONMENT_ERROR`。预算中止直接返回，不再启动新安装。
- **checkpoint**：批次调用前记录 `group:<name>:batch` 检查点（与既有安装前路径同源）；逐包回退时每包各自记录检查点。
- **不变量**：合批只做加速，不改变「按变更单元回滚」的失败语义、不新增跳过原因、不改变 `sum(alertsSkippedByReason) === alertsSkipped`；`dry-run` 不入批（计划器在 dry-run 下返回空单元）。
