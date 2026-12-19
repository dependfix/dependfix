# Git 工作流规范 (Git Workflow Standards)

## 1. 分支管理

| 分支 | 职责 |
|------|------|
| `master` | 主分支：稳定代码、版本发布与最终合并结果 |

补充约束：
- 不为 `fix`、`docs` 维护长期专用分支，修复类工作直接在 `master` 完成。
- 若某项工作需要隔离，创建短生命周期任务分支，合并后删除。

## 2. 合并与集成

- **Review 前置**: 任何改动进入 commit 前必须经过至少一轮 review。
- **未闭环不得提交**: review 指出问题但未形成结论的，不得 commit 或发起合并。

## 3. 提交规范

所有 `git commit` 操作必须遵循以下约束（与 [AGENTS.md 提交规范](../../AGENTS.md#提交规范-commit-convention) 一致）：

1. **必须使用 `conventional-committer` skill**：任何代码、文档、配置或脚本的提交都必须通过 `conventional-committer` skill 执行。禁止直接使用 `git commit -m "..."` 裸提交。
2. **格式要求**：提交消息必须符合 Conventional Commits 规范，格式：`<type>(<scope>): <description>`，且 `description` 统一使用**中文或用户使用的语言**。
3. **质量前置**：提交前必须确认 A 阶段（`Code Auditor (代码审计员)`）已放行，且 `pnpm run lint:check`（无 `--fix` 的门禁命令；涉及 CSS / SCSS / Vue 样式时另跑 `pnpm run lint:css:check`）、`pnpm typecheck` 和必要的定向测试均已通过。质量门禁未通过时不得提交。
4. **原子粒度**：一个提交对应一个逻辑变更，关联且仅关联 `todo.md` 中的一个原子条目。
5. **分批提交（长任务强制）**：单次提交规模建议与拆分规则见 [规划规范 §1.1 任务粒度约束](./planning.md#_1-1-硬性约束)；按"可独立验证"的顺序分批次提交，每批独立过 Review Gate；锁文件（pnpm-lock.yaml）等随其所属批次提交。
6. **推送禁令**：`git commit` 后不得自动执行 `git push`，推送仅限用户明确要求时执行。提交完成后应告知用户"已提交到本地，等待推送确认"。授权窗口见 [GitHub 协作规范 §4](github-collaboration.md#_4-推送授权)。

### 3.1 提交消息格式

提交消息必须符合 Conventional Commits 规范，格式：`<type>(<scope>): <subject>`，可选正文。

**提交策略（先评估后提交）**：

1. 先评估改动规模，决定单次提交还是分批提交（分批规则见 [规划规范 §1.1 任务粒度约束](./planning.md#_1-1-硬性约束)）。
2. 再判断类型：**默认单类型提交**；多类型提交仅用于改动互相关联较大、不宜拆分的情况。
3. 最后选择最合适的类型生成提交消息。

**单一类型修改**：

```
<type>(<scope>): <subject>
<空行>
- <正文条目>
```

**多类型修改（例外，少用）**：仅当改动互相关联较大、不宜拆分时使用。选择一个最大的类型作为主类型，其他类型的改动放在正文中说明；按以下顺序决定主类型：`feat` > `refactor`/`perf` > `fix` > 其他。无关改动混入同一提交硬凑多类型属于反模式，应先拆分为独立批次。

**特例分类（强制）**：

- README、API、.md、markdown 等文件及其改动一律视为 `docs`。
- unit、e2e、test 等测试文件及其改动一律视为 `test`。**紧耦合例外**：同一逻辑变更的**测试支撑**（为测试提供的生产侧属性如 `data-*` + 依赖它的既有基线 / 用例）允许随该 `feat` / `fix` commit 同行，正文须注明「属测试支撑」；测试支撑与所属 `feat` / `fix` 拆分后中间态会红时不得拆开。**本例外不改变** [development.md §5.1.20](./development.md) 对「重构支撑与业务行为变更必须分 commit」的要求（`.md` 说明文档仍按 `docs` 特例单独提交）。
- 无法确定分类时一律视为 `chore`。

**类型表**：

| 类型 | 说明 | 示例作用域 |
| --- | --- | --- |
| `feat` | 新功能 | user、payment |
| `fix` | 漏洞修复 | auth、data |
| `docs` | 文档 | README、API |
| `style` | 代码风格 / 格式化 | formatting |
| `refactor` | 代码重构 | utils、helpers |
| `perf` | 性能优化 | query、cache |
| `test` | 测试 | unit、e2e |
| `build` | 构建系统 | webpack、npm |
| `ci` | 持续集成配置 | workflows、dependabot |
| `chore` | 其他修改 | scripts、config |
| `revert` | 代码回滚 | - |

**主题行（subject）规则**：

- `type` 与 `scope` 必须为英文。
- 采用祈使语气；首字母不大写；末尾不加句点。
- 最长 120 字符（推荐上限，刻意短于 commitlint 的 140 字符硬限制以留缓冲，避免误触发）。
- 主题使用简体中文或用户指定的语言；若无必要，主题中不使用括号备注，需要备注的内容放到正文中。

**正文规则**：

- 以 `-` 作为列表符号；每行最长 120 字符，内容精简。

### 3.2 单文件跨 type 改动需提前规划 commit 拆分

- 单文件同时改 2 个不同 type 的逻辑（如 `ImportReposDialog.vue` 同时含 `fix C48` + `chore C47`）时，不能直接 `git add` 整个文件——commit 拆分需分三步：
  1. 先 `git restore --staged <file>` 或 `git reset`，只 edit 保留其中一个逻辑的 diff
  2. `git add <file>` + `git commit`（commit 1）
  3. 再 edit 加回第二个逻辑 + `git add <file>` + `git commit`（commit 2）
- 实现阶段提前识别"单文件跨 type"会节省后续 reset/re-edit 成本。
- 替代方案：将不同 type 改动拆分到不同文件（新增组件 / helper），从源头避免单文件跨 type；**拆分前确认每个提交可独立编译**：存在跨提交依赖（类型 / 参数先被后续编排消费、或正文说明依赖新模块）时必须合批——「每提交可独立编译」优先于「文件数不超过阈值」；拆出不可编译的中间提交，审计会按提交级回归处理。 文件已顶格 `max-lines` 时要落行为变更，先把纯搬迁 / 日志辅助拆成独立提交（搬迁提交声明唯一差异），再落行为。

### 3.3 阶段任务分批提交避免单次大 diff 成本失控

- 阶段任务（T-编号 / M-编号）按依赖与职责切分为多个 atomic commit（如 B1 RuntimeAdapter 抽象层仅 2 文件 225 行 + 125 行测试已 lint auto-fix 触发 11 文件改动，独立 style commit 隔离连锁反应）。
- 单次大 diff 成本失控的典型症状：审计耗时指数级上升、Review Gate Reject 概率增加、回滚粒度过粗、lint auto-fix 副作用传染其他文件。
- 按"可独立验证"的顺序分批提交，每批独立过 Review Gate，锁文件（pnpm-lock.yaml）等随其所属批次提交。
- 简单说明**做了什么**及**为什么这么做**。
- 使用中文或用户指定的语言。
- 若无必要可不写正文；条目不得太多，内容简单时应当无正文。

### 3.4 reset 重做 atomic commit（仅在 commit 未推送时适用）

- 当 commit 误把跨子批次改动纳入（如 commit 1 含 commit 2 应有的 i18n key）时，可 `git reset --soft HEAD~1` 回滚到 commit 前状态、重新分两次提交——比 `git commit --amend` 更彻底地保持原子粒度。
- **仅在 commit 未推送（ahead of remote）时适用**；已推送的 commit 必须靠后续 commit 修复或 revert，不能 reset（会与其他开发者历史冲突）。
- stage 前先 `git diff --staged` 确认本次 commit 内容边界——避免误把跨子批次改动纳入同一 commit。
- 与 [§3.2 单文件跨 type 改动需提前规划 commit 拆分](#_3-2-单文件跨-type-改动需提前规划-commit-拆分) 配套——§3.2 处理 staged diff 误纳（`git restore --staged`），§3.4 处理已 commit 但未推送的误纳（`git reset --soft`）；详见 [归档 §二十四](../design/governance/experience-archive.md)。

### 3.5 lint auto-fix 接受策略（不要回滚，独立 chore commit 接受）

- ESLint `--fix` 自动修改（如 `@typescript-eslint/array-type` 规则偏好 `T[]` 写法替换 `Array<T>`、`@typescript-eslint/consistent-type-imports` 加 `type` 关键字等）是合规修改——两种写法 TypeScript 等价，规则要求即合规。**应该接受 + 独立 `chore` commit**——不要回滚。
- 详见 [归档 §四十二](../design/governance/experience-archive-§41-§48-archive-batch.md#四十二、coverage-阈值对-refactor-顺序敏感-纯-rename-commit-可触发无关覆盖债务清算-2026-08-27-ci-run-33068271005-修复)
- 修正：lint auto-fix 是合规修改，**不要回滚**。如不希望与 docs 提交混杂，应在 commit 前 `git restore --staged <file>` 排除；如已 uncommitted，作为 standalone chore commit 独立接受。
- 实操：在每次 commit 前过一遍 lint（门禁用 `pnpm run lint:check`，本地自动修复用 `pnpm lint`；另 `pnpm run lint:md` / `pnpm typecheck`）确认 0 error；如发现 working tree 有未提交 lint auto-fix 改动，按本节策略处理（接受并独立 commit）。

### 3.6 commit message 信息密度规范

commit message 应聚焦于"当次提交的改动"+"可供事后复查的信息"，避免堆砌与 git diff / CI 实测输出重叠的冗余。

**正文硬性约束**：

- 正文条目 1-5 条；超过必须压缩或拆分到独立 commit
- 内容简单时应当无正文——主题行已能完整说明"做了什么"
- 若有正文，每行最长 120 字符，只说明**做了什么**及**为什么这么做**

**应包含**：

- 改动总览（哪些文件/模块，改了什么）
- 关联 todo 条目（M\d+\.\d+ / T\d+ 等）
- 关键决策（多路径选择 + 为什么选这条）
- 问题原因 / 结论（事后复查视角，含关联 commit 引用）
- 跨模块影响时说明关联模块与同步关系

**不应包含**（git diff / CI 实测输出已涵盖，堆砌无增量价值）：

- 执行了哪些命令（如 `pnpm run check:docs` / `pnpm run lint:check` / `pnpm typecheck` 等）
- 执行结果数字（如 "links: 103" / "lint:md 0 error" / "1001/1008 passed"）
- 改动行数（如 "+189/-3"）
- 无依据的表述（如「确切路径需源码进一步确认」——无依据就别写）
- 与本 commit 实际改动关联度低的结论段（应归属在 hotfix 修复 commit 而非 docs 登记 commit）

**硬约束自动拦截**：`scripts/commitlint/` 提供 4 个 commitlint plugins 在 `.husky/commit-msg` hook 阶段自动拦截上述违规：

- 规则集与正文硬性约束一一对应（不写执行命令 / 不写执行结果数字 / 不写改动行数 / 不写无依据表述与关联度低的结论段）
- 拦截失败时返回 exit=1，git commit 直接拒绝
- 规则实现 + 单测详见 [scripts/commitlint/](../../scripts/commitlint/) 目录
- **`no-diff-stats` 的误伤**：规则 `[+-]\d+(?=\s|$|[,，])` 会把**日期**（`2026-09-30` → 命中 `-30`）、**色号**（`teal-700` → 命中 `-700`）与**带连字符的代码 token**（`$space-1` → 命中 `-1`）判为 diff 行数 → 被 husky 拦截。**规避**：主题 / 正文避免「连字符 + 数字」紧跟空白；日期改写为「2026 年 9 月 30 日」，色号改写为 token 名（如 `primary-solid`）或让数字后紧跟非空白字符，代码常量改写为自然语言（如「4px 档 / 8px 档」）。**补充（2026-10-09 M38 归档批次蒸馏）**：除「连字符 + 数字」外，规则还会命中「**数字 + 可选空白 + diff 统计量词**」形态（量词为 `行` / `files` / `commits` 等，空白可缺省）——如 `M38 行` / `M38行`（编号尾部数字 + 量词「行」）、`19 commits`（数量 + `commits`）；非 diff 统计量词（如「5 个」）不受影响。**规避**：编号与量词避免紧邻（改写为「M38 条目」「19 条提交」），或调整语序让数字后紧跟非空白字符。
  - **补充（2026-11-16 M61 批次）**：规则还会把「数字-数字」区间（如「第 16-20 条」）判为 diff 行数差（命中 `-20`）→ 规范条款区间写「第 16 至 20 条」或汉字区间。

**同族规则清单（写正文前一次性规避）**：`no-diff-stats`（连字符 + 数字 / 改动行数）、`no-results-numbers`（百分比与执行结果数字，如「下降 12%」）、`no-exec-commands`（命令字面量，如「在包目录内运行测试」而非写出带 `--filter` 的命令）。三者都在 `commit-msg` 阶段拦截并 exit=1；被拦时按报错精确改写，不要重试原消息。

**commit 前轻量级审核**：执行方 self-check 4 项必查 + 触发 code-auditor quick depth 条件详见 [ai-collaboration.md §2.5 commit 前轻量级审核流程](./ai-collaboration.md)。

### 3.7 提交态自洽：amend / 提交前必须核对全部关联文件入库

修复一个功能点时，**支撑文件必须与修复点同 commit 入库**——类型扩展 / 字段透传 / i18n key / 测试 mock 等任一项留在工作区未暂存，都会造成"提交态不自洽"（类型谎言 / i18n 裸 key / 测试断链），工作区看似正常但提交后运行时半失效。

- **执行与审计口径**：`git commit` / `git commit --amend` 前先 `git status` 逐项确认关联文件已暂存（不只修复点文件）；Review Gate 以「提交态自洽」而非「工作区自洽」为准。
- **反例**：M29.7 修复 commit 只含 4 文件（纯函数 + 组件 + 测试 + e2e 注释），`disabled` 透传 + i18n key 未暂存 → A 阶段审计 RG-B3 Reject（详见 [归档 §六十五](../design/governance/experience-archive-§49-§69-recent-investigation.md#六十五、m30-归档批次经验沉淀)）
- **锁文件随安装连带升级**：为新增依赖跑 `pnpm install` 会把其它包 range 内的依赖一并升到最新（`--frozen-lockfile` 拦不住）。提交前 `git diff -U0 pnpm-lock.yaml` 逐 hunk 核验，只保留目标依赖的 importer / packages / snapshots 条目，其余还原后再跑 `--frozen-lockfile` 验证。
- **门禁类改动必须在干净 HEAD 上复跑**：`lint:check` / `gates:docs` / typecheck 等门禁的改动提交后，先 `git status` 清空再跑一次——工作区跑绿只能证明「fix 通道刚修好」，不能证明提交态入口通过（`--fix` 修掉但未写回索引会出现「本地绿、HEAD 红」）。

### 3.7.1 lint-staged 的 `git add` 任务会连带暂存工作区其它已改文件

本仓 `package.json` 的 lint-staged 段曾在 `*.{js,ts}` / `*.<style>` / `*.md` 规则里配置无 pathspec 的 `git add`——lint-staged 自身会为改动文件重暂存，该任务额外把工作区其它已改文件一并入索引（实测：`test(platform)` 提交误入 `docs/standards/testing.md`，直到 `git show --stat` 才暴露）。**现行规则**：上述三条规则不再配置 `git add`，且改为**文件级任务**（lint-staged 传入文件列表：`eslint --fix` / `lint-md --fix`，不再带 `.` 或全仓 glob）——仓库级 formatter 会修改非暂存文件并被 lint-staged 连带暂存；`packages/skills/**` 因生成物落在 `skills/**`（超出 glob 范围），保留带 pathspec 的 `git add skills/dependfix-remediator`——这是唯一例外，husky 仍会打印 tasks use git add 告警。

**做法**：① 提交前 `git status --short` 核对范围（多 commit 场景用下方 complement-stash 隔离）；② 每次提交后 `git show --stat HEAD` 逐条核对文件清单；③ 误入时用 `git reset --soft HEAD~1` + `git restore --staged .`。**文件级任务仍可能连带暂存文档**：即使已移除裸 `git add`，lint-staged 的「Staging changes from tasks」会按任务前后 `git diff` 差异重暂存，拆批提交时未暂存的文档可能被带入当前 commit（`docs/standards/platform.md` 被吞进 feat commit 两次复现）——拆批前先把未暂存文档 `git stash` 或还原到 HEAD，每组 `git add` 后 `git diff --cached --name-only` 核对，提交后再 `git show --stat HEAD` 复核；误入后按步骤 ③ 重做（重做前重新隔离工作区）。

**行尾陷阱（2026-11-16 M61 批次）**：对 CRLF 文件仅改注释时，`lint-staged` 的 `eslint --fix` 会把整文件转 LF，产生数百行伪 diff——触及疑似 CRLF 文件前先检查行尾，注释级修订单独成格式化批次或登记残余。

**多 commit 隔离用 complement-stash（补集非空判断 + 补集数组）**：多 atomic commit 场景需隔离其它改动时——① **stash 前必须判断补集数组非空**：若目标是当前全部改动（补集为空），`git stash push -m x --`（无路径）会**暂存全部改动**，随后 `git add` 落空、commit 报 `nothing to commit`（`git stash pop` 后无数据丢失）；补集为空时直接 `git add` 目标并提交。② 求补集：`git status --porcelain` 取全量路径 → `comm -23` 求补集 → `git stash push -u -- <补集>` 隔离，提交后 `git stash pop`（目标与补集不相交，pop 无冲突），再 `git show --stat HEAD` 核对文件数。
- **配套操作陷阱（2026-10-14 M43.5 实测）**：① `git add -N`（intent-to-add）的新文件会让 `git stash push` 报 `Entry … not uptodate. Cannot merge` → 先 `git reset -- <新文件>` 退回未跟踪状态再 stash；② 多 commit 隔离脚本必须带 **EXIT trap 恢复补集**——commit 被 commitlint / hook 拒绝时 `set -e` 会在 `git stash pop` 之前退出，补集改动滞留 stash。

### 3.7.2 未提交工作区做变更 / 还原：禁用 `git checkout --` / `git restore`

在**未提交**的工作区上做临时变更（如 mutation 验证、探针植入）后还原时，**不得**使用 `git checkout -- <file>` / `git restore <file>`——这两条会把文件**整文件回退到 HEAD**，把尚未提交的**本次实现**一并抹掉（M37.2 审计实测踩中：settings.vue 未提交改动被回退，靠审计开始时捕获的完整 diff 逐字重建 + `git hash-object` 校验才复原）。

**做法**：变更前先留可还原凭据——`cp <file> /tmp/...`（或 `git diff > patch`）；还原时从备份 `cp` 回来（或 `git apply -R patch`），随后 `git diff --stat` / `git status` 确认工作区与变更前一致。**探针 / 脚手架文件**用明确路径一次删除一个，禁止递归删除。

**边界**：本禁令只针对**工作区内容**的还原；`git restore --staged <file>`（仅把路径移出索引，不改工作区内容，用于 §3.2 / §3.4 / §3.7.1 的 staged diff 治理）不受约束。

### 3.8 git 隔离语义：签名 + hooks，commit / push 双向隔离，不提供 opt-in

- **硬约束**：作用对象为被修复仓库的 `git commit` / `git push`（含 `push --delete`）必须复用 `git-isolation.ts` 的 4 个隔离常量（`GIT_COMMIT_*` / `GIT_PUSH_*` 的 SIGNING / HOOKS），`--no-verify` 置于对应子命令之后；不得提供签名 / hooks opt-in。
- **细节与边界**：隔离参数表、作用对象 4 处 push + commit 侧、`-c` 不写回配置、重开条件、不做边界与取证口径见 [ai-delivery-protocols.md §5](../design/governance/ai-delivery-protocols.md#_5-git-隔离语义与参数)。

### 3.9 破坏性提交人工审查

**判定**：提交主题含 `!`（`<type>[(<scope>)]!:`）或 footer 含 `BREAKING CHANGE:` 即属破坏性提交，两种形态都须走本节审查。`BREAKING CHANGE:` footer **必须存在**——只写 `!` 不合规（发布链以 footer 生成发布说明，`!` 可能照样 bump 版本却不进 CHANGELOG）；只写 footer 不带 `!` 合法，建议补齐 `!` 便于按 header 识别。连字符 `BREAKING-CHANGE:` 不进 CHANGELOG 发布说明（`noteKeywords` 仅识别空格形态），但 `release:plan` 仍按 breaking 推导 bump——版本抬升而发布说明缺失，故本项目按缺 footer 处理。历史存量 footer-only 破坏性提交不回补 `!`。

footer 必须与正文空行分隔；无空行分隔的列首裸 `BREAKING CHANGE:` 不视为合法 footer（`release:plan` 仍可能按 breaking 推导，作者须改为标准 footer 并走审查）。

**时机**：`git add` 之后、`git commit` 之前；`--amend` 前同样执行。

**主体**：项目所有者或其明确授权的确认人。A 阶段 Review Gate、作者自检与 `conventional-committer` 的格式检查均不替代这道确认；确认记录是自证标识，审计只校验存在性、位置与格式。

**记录格式**：与 `BREAKING CHANGE:` 同处 footer 区，且**必须位于其之前**（写在之后会被并入发布说明的 note 文本）。

```
Breaking-Review: <确认人标识> <YYYY-MM-DD> <approved|approved-with-migration>
Migration: <迁移路径；仅 approved-with-migration 必填，可指向关联文档>
BREAKING CHANGE: <破坏面说明>
```

引用上述模板写文档时须缩进或放入行内代码：机检只把末尾的 trailer 块当作 footer（并忽略 `git commit -v` 注释行、并入 `-s` 追加的 Signed-off-by 块），正文中间列首的裸模板行不参与判定。

- **确认人标识**：单个无空格 token；默认 `owner`，授权人写其 GitHub 用户名。公开仓库不写真实姓名与邮箱——提交历史会永久保留并被 fork / 镜像。
- **结论枚举**：仅 `approved` 与 `approved-with-migration`。后者必须在 footer 区（与 `BREAKING CHANGE:` 同处末尾 trailer 区，可位于任一 trailer 块）提供非空 `Migration:` 行（迁移路径，可指向关联文档），未给视为未通过；「同意但延后到下一窗口」不是提交时点结论，延后即不提交。
- **历史不回补**：已入历史的破坏性提交不追溯补记录。

**重确认**：确认后提交树或提交消息文本发生任何变化（含 `--amend`）都须重新确认；比较时 `Breaking-Review:` 行本身不计入。

**批次**：破坏性提交独立成批，不与无关改动混批；破坏面实现与其审查记录、支撑文件必须同 commit 入库（口径同 §3.2 / §3.3，且不违反 §3.7 提交态自洽）。

**engines-only**：只抬升或收窄 `package.json` 的 `engines.node` 支持范围的破坏性提交同样需要本审查记录（收窄受支持运行时对下游可见）；版本提升级别仍按 [发布指南的 engines-only → minor 例外](../guide/release.md) 推导，审查记录与 bump 级别互不替代。

**执行分工**：A 阶段（Review Gate）命中破坏性标记时须运行 `node scripts/check-breaking-review-gate.mjs --staged --message-file <拟定消息文件>`（提交前，核对暂存区与拟定消息）或 `--range <base..head>`（已提交 / CI），核对 `Breaking-Review:` 人工确认记录、变更真实影响、版本 / 迁移 / 发布说明；任一缺失按 blocker 退回（检查点见 [code-quality-checklist 破坏性变更审查（必查项）](../../.github/skills/code-reviewer/references/code-quality-checklist.md#破坏性变更审查-必查项)）。消息记录本体由 `conventional-committer` 在提交前写入，提交后用 `git log -1 --format=%B` 复核。

**机检状态（2026-11-25 已落地；2026-12-20 增补 Review Gate 机检）**：`commit-msg` 与 CI 共用 `scripts/check-breaking-commit.mjs`——本地经 `.husky/commit-msg` 的 `--message-file`，CI 经 `--range`（push 取 `before..HEAD`、PR 取 `base.sha..HEAD`、dispatch 跳过；范围为完整 SHA 且起点不可解析时——强推 / 未 fetch——跳过该校验并打印告警，非法 rev 与环境错误仍按 exit 2 中断）。Review Gate 使用 `scripts/check-breaking-review-gate.mjs` 复用记录校验并检查同提交披露文档证据（提交前暂存区 / 已提交范围）。机检只校验记录/披露证据的存在、位置与格式，不替代人工确认，也不追溯历史提交；机器人 PR（Dependabot / dependfix）的合并路径不受本条约束。

## 4. AI 行为准则

- **禁止擅自推送**: commit 后不得自动执行 `git push`，推送仅限用户明确指令；授权窗口（含定时任务等场景）见 [GitHub 协作规范 §4](github-collaboration.md#_4-推送授权)。
- **工作区检查**: 每次改动前先 `git status` 确认工作区干净。
- **远程同步**: 开始前拉取远程更新（`git fetch` + `git pull --rebase`）。
