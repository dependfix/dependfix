# 发布指南

本指南说明 `dependfix` 的 npm 发布流程、版本策略与发布自动化配置。

## 发布包清单

> **包清单单点声明**：发布包列表定义在 [scripts/packages.config.mjs](https://github.com/dependfix/dependfix/blob/master/scripts/packages.config.mjs)（`publishable: true` 的包进入发布链路，`npmPublishable !== false` 的包进入 npm 发布）。
> 新增发布包时：① 在该文件登记；② 补充包 README；其余（changelog 生成、release 计划映射、CI 校验）自动生效。

当前 Monorepo 的发布单元：

| 包 | 说明 | npm 地址 |
|----|------|----------|
| `dependfix` | CLI 应用入口（含 `dependfix` bin 命令，薄壳：参数解析 + runner） | https://www.npmjs.com/package/dependfix |
| `@dependfix/core` | 核心领域模型库 | https://www.npmjs.com/package/@dependfix/core |
| `@dependfix/engine` | 执行引擎（编排/采集/修复/研判，cli/mcp/platform 共享） | https://www.npmjs.com/package/@dependfix/engine |
| `@dependfix/skills` | 产品 Agent Skill 权威源（`dependfix-remediator`，纯内容包） | https://www.npmjs.com/package/@dependfix/skills |
| `@dependfix/mcp` | MCP Server（stdio 传输，10 个 tool，含 platform 日志查询；暴露扫描/修复能力） | https://www.npmjs.com/package/@dependfix/mcp |
| `@dependfix/platform` | Nuxt 管理平台（控制面：仓库/凭据管理、扫描触发、结果展示）—— **不发布到 npm，仅 docker 通道** | — |

> 依赖关系：`dependfix` 依赖 `@dependfix/core`、`@dependfix/engine` 与 `@dependfix/skills`（运行时解析 skill 内容）；`@dependfix/engine` 依赖 `@dependfix/core`；`@dependfix/mcp` 依赖 `@dependfix/core` 与 `@dependfix/engine`；`apps/platform` 依赖 `@dependfix/core`、`@dependfix/engine` 与 `dependfix`（仅 build 期，不进入发布图）。npm 发布顺序：被依赖方先行（`@dependfix/core` → `@dependfix/engine` → `@dependfix/skills` → `dependfix` → `@dependfix/mcp`）。`@dependfix/platform` 走 `npmPublishable: false` 的 tag-only 分支：跳过 `pnpm publish` 但仍创建 annotated tag，与 docker publish 通道协作（详见"platform 发布通道"）。

### platform 发布通道（独立于 npm）

`apps/platform` 是 Nuxt 应用而非 npm 库，参与 release 链路的目的是"版本号 + CHANGELOG + git tag"三件套，与 docker 镜像协作：

- **版本号**：`apps/platform/package.json:version` 独立递增，semver 由 `release:version` 维护（dependency backflow：core/engine/cli 升级时 platform 至少 patch 跟随）
- **CHANGELOG**：`apps/platform/CHANGELOG.md` 由 `pnpm changelog` 按 `path: 'apps/platform'` 过滤生成（与其他 5 个 npm 包走同套 `scripts/changelog.mjs` 流水线）
- **Git tag**：`release:publish` 检测 `npmPublishable === false` → action `tag-only`：跳过 `pnpm publish`、仍创建 `@dependfix/platform@<x.y.z>` annotated tag（保证 changelog 历史可比）
- **Docker tag**：`release.yml` 完成后主动 `workflow_dispatch docker.yml`，传 `platform_version` 入参；docker.yml 仅在 inputs 非空时打 `platform-<x.y.z>` tag（与 `latest` + `YYYY-MM-DD` + `sha-<short>` 三元组并列；master push 触发时 inputs 为空，仅打原三元组）
- **版本号治理**：`apps/platform` 加入 `packages.config.mjs` 的 `PACKAGES` 列表（`publishable: true / rootChangelog: false / publishOrder: 6 / npmPublishable: false`）；依赖 `dependabot` 的 `apps/platform/package.json` 排除（避免 dependabot 接管平台版本）
- **历史背景**：platform 改动历史已聚合进根 CHANGELOG 的 `dependfix@x.y.z` 段（如 `dependfix@0.3.3` 段内 `**platform:**` scope 多条），后续版本起改为独立 `apps/platform/CHANGELOG.md`，根段不再以 platform 内容为主。

## 版本策略

> **1.0 门槛**：1.0.0 的发布条件（G1-G8：安全清零 / 契约冻结 / 真实环境 E2E / CI 稳定性 / 覆盖率 / 文档 / 运维 / 产品指标）与批次计划见 [1.0 发布门槛与就绪度台账](../design/governance/release-1.0-readiness.md)。1.0.0 的**差异清单与发布说明骨架**见 [1.0.0 发布清单与发布说明骨架](release-1.0.md)（版本锚点 / 门禁 / 回滚 / 校验和 / 已知限制）。

- **0.x 即预览版**：当前处于开发阶段，`0.1.0` 及后续 `0.x` 版本直接作为 `latest` 发布，**不加 `beta` 等预发布后缀**。理由：
  - `0.x` 在 semver 中本身就是"初始开发、API 不稳定"语义，已充分表达预览状态；
  - npm 默认不安装带预发布后缀的版本（需显式 `dependfix@beta`），会给预览测试设置障碍。
- **稳定信号来自 `1.0.0`**：`1.0.0` 已于 2026-11-07 发布。**Action 引用使用具体版本**（示例 `uses: dependfix/dependfix@v2.2.0`）；`v1` 滚动 tag 已于 2026-11-15 冻结在 `1.1.0`，**不再随发布移动**——版本更新由目标仓库的 Dependabot / Renovate 自动 bump 引用完成（详见「Action 引用策略」）。
- **tag 推送纪律**：git 默认不推送 tag——本地开发建议 `git config --global push.followTags true`（日常 push 自动带 annotated tag）；补打 tag 后必须显式 `--tags` 推送并核验（教训见 [经验归档 §二十六](../design/governance/experience-archive.md)）。
- 版本号由自研 release 脚本管理：`pnpm release:plan` 基于 git log 自动推导各包 bump 级别（见"release:plan 生成规则"），可人工修正；`pnpm release:version` 执行版本提升（含依赖传导）；CHANGELOG 由 `pnpm changelog` 基于 conventional commits 生成（见"CHANGELOG 策略"）。设计文档见 [release-pipeline.md](../design/governance/release-pipeline.md)。

## 1.0 契约冻结与迁移

`1.0.0` 起对外契约冻结：**CLI 参数与运行模式 / Action inputs / 运行时配置与环境变量 / 报告 JSON 字段 / 平台 DB 表列**，1.x 内只增不改不删。完整清单、机检口径、弃用策略与 0.x→1.0 迁移步骤见[契约冻结清单与迁移指南](contract-freeze.md)。

- **机检**：`pnpm run check:contract-freeze`（已接入 `gates:docs`，Test / Release / 周回归同一集合）——键位从 `argsDef` / `action.yml` / `RuntimeConfig` / `RunResult` / 实体元数据抽取，与清单比对，差异即失败；同时校验 zh / en quick-start 的 CLI 参数表。
- **发布前确认**：发 `1.0.0` 前该门禁必须为绿，且迁移指南已覆盖本轮全部已发生的行为变更（0.x 期间的破坏性变更集中在引擎交付链导出异步化与 `--version` 元数据缺陷）。
- **弃用**：标记后至少保留 1 个 minor，移除只在 `2.0.0`（与[1.0 发布门槛与就绪度台账](../design/governance/release-1.0-readiness.md)的 semver 承诺一致）。

## 发布架构

| 阶段 | 触发方式 | 认证方式 | 发布命令 |
|------|----------|----------|----------|
| 首次发布 `0.1.0` | 手动（一次性） | npm 账号登录（`npm login`） | `pnpm publish`（本地） |
| 后续版本 `0.1.1+`（0.x 阶段） | **`workflow_dispatch` 手动触发** | **OIDC Trusted Publishing**（无 `NPM_TOKEN`） | `pnpm release:publish`（CI） |
| `1.0.0+`（正式版） | **手动 `workflow_dispatch`**（不经过审批）+ **定时 `schedule`（2026-12-01 启用；2027-01-02 方案 C：恢复 schedule 并加装 GitHub Environment `release-approval` 人工审批，仅 schedule 且有可发布变更时等待 CaoMeiYouRen 批准）** | OIDC Trusted Publishing | `pnpm release:publish`（CI） |

> **2027-01-02 方案 C（定时发布人工审批门）**：用户选择方案 C —— 保留每周六 20:00 `schedule`，但 `schedule` 触发且 `probe` 判定存在可发布变更（非 major、非探测异常）时，`approval` job 进入 GitHub Environment `release-approval` 等待 required reviewers（`CaoMeiYouRen`）批准，`release` job 仅在 `needs.approval.result == 'success'` 后运行；未批准不会发布（被拒绝则 run 失败；30 天未批准由 GitHub 自动失败）。`workflow_dispatch` 手动发布不经过审批。环境 branch policy 仅 `master`，不配置环境 secrets；管理员可按 GitHub 平台规则绕过环境保护（已知边界）。详见 [发布指南 §定时发布 Environment 人工审批](#定时发布-environment-人工审批-2027-01-02-方案-c) 与 [发布记录](release-records.md#定时发布人工审批门配置记录-2027-01-02-方案-c)。本批实施不执行正式发布，workflow 改动推送 master 后生效。
>
> **定时发布启用记录（2026-12-01，历史口径）**：`release.yml` 的 `on.schedule` 已按用户 2026-11-15 决策「1.1.0 后观察 2 周启用」解注释（观察窗 2026-11-29 到期，1.2.0 已于 2026-11-21 发布），首个窗口 = **2026-12-05 20:00（Asia/Shanghai）**。`on.push`（提交即发布）**仍未启用**，建议 `schedule` 稳定运行 2 周后再评估。启用前已逐项核对「自动发布启用清单」8 项现状，G3 `pending` / G4 豁免按披露口径显式记录（见下方清单与[发布记录](release-records.md#定时发布启用记录-2026-12-01-已启用)）。发布前安全告警门禁已在 `release.yml` 内强制执行（见「发布前安全检查」），定时发布同样受约束。自动发布逻辑（版本提升 + 日志生成 + 提交推送）无需额外配置。
>
> 发布底层始终是 **`pnpm publish`**（`release:publish` 内部调用它），它会自动把 `workspace:*` 依赖替换为实际版本号，保证发布产物可被消费者正常安装。**不要改用裸 `npm publish`**：npm 不会替换 `workspace:*`，会把字面量发布到 registry。

## 发布前安全检查（安全告警门禁）

每次发布（首次手动发布、`release:version` + `workflow_dispatch`、定时发布）都必须通过安全告警门禁。规则权威声明见 [安全规范 §5.9](../standards/security.md#_5-9-发布前安全告警门禁-dependabot-alerts-code-scanning-2026-10-29-用户决策)；完整阻断顺序清单（含依赖审计与平台构建）与实测时长见 [发布管线设计 §4.5](../design/governance/release-pipeline.md#_4-5-发布前门禁清单与实测时长-2026-11-12-m58-2)。

- **CI 强制**：`release.yml` 在 `Auto version` 之前做只读预检、在 `release:publish` 之前做阻断判定（均为 `pnpm run check:release-security`）；critical 一律阻断（含 dismissed，禁止豁免），high 只有登记在 [`.github/release-security-exemptions.json`](https://github.com/dependfix/dependfix/blob/master/.github/release-security-exemptions.json) 台账才放行（dismissed 同样需要），moderate / low 不阻断。token 缺失 / API 401·403·404 / 超时 / 级别无法判定均 fail-closed，不会当作「无告警」。
- **本地备用通道同样强制**：`pnpm release:publish` 在真正执行 `pnpm publish` / 打 tag 前自动运行同一门禁脚本，非零即中止——不再依赖人工「记得先跑一次」。dry-run 与纯跳过轮次（无 npm 发布、无新包 tag）不执行门禁，避免无谓消耗外部 API。**唯一绕过**是 `pnpm release:publish --skip-security=<理由>`：缺理由 / 空理由直接非零退出；带理由时理由进终端摘要，**必须**写入发布证据——绕过不等于通过。
- **采集时点**：门禁输出的**首行**固定为 `[release-security] 采集时点 <UTC ISO 8601>`（PASS / FAIL / token 缺失 / 仓库未定 / 台账异常 / 拉取异常均同格式；参数错误在 stderr 流内首行），落盘输出即可自证「什么时候查的」，不再靠文件 mtime 推断。
- **本地核对与 secret**：本地可先跑 `GH_PAT=<token> pnpm run check:release-security` 提前暴露问题（不替代 CI）；Dependabot alerts 无法用 `GITHUB_TOKEN` 读取（恒 403），仓库需配 `GH_PAT`（fine-grained 仅 `Dependabot alerts: read`，classic 需 `security_events`）；Code Scanning 用 workflow 的 `GITHUB_TOKEN` + `security-events: read`，不要求 PAT 具备该权限。
- **豁免**：high 需在台账登记 9 个字段并同步 [backlog.md](../plan/backlog.md)；open 告警用 `no-fix` / `hard-fix`，dismissed 误报用 `false-positive`，Code Scanning 必须按实例 `location` 登记（同一 rule 不同文件分别登记）。新增条目须维护者批准（AI 不得自行豁免），见 [§5.9](../standards/security.md#_5-9-发布前安全告警门禁-dependabot-alerts-code-scanning-2026-10-29-用户决策)。复核条件满足（如上游发布修复版本）后立即移除；stale 台账只告警不阻断。

### 发布前 UI 审计门禁（2026-12-05）

- **口径**：[审计规范](../standards/audit.md) §5；仅在发布包含 `apps/platform/app/**`、`apps/platform/tests/visual/**` 或 `apps/platform/public/**` 改动时要求证据（`package.json` 版本号变更不算）。
- **执行**：`release.yml` 在 `Auto version` 之前运行 `pnpm run check:release-audit`；本地发布前手动运行同一命令做早期核对。命中 UI 改动时，`docs/design/governance/audit-ledger.md` 必须有日期不早于上个 `v*` tag、结论 `pass`、`blocker=0` 的 `ui` / `both` 记录，否则中止。
- **未命中**：纯依赖 / 文档发布不额外阻断；无历史 tag 或 git 状态不可解析时输出 warning，不得据此声称已审计。
- **本地早期核对**：`pnpm run check:release-audit`（与 CI 同源）；审计完成后先登记台账再走发布提交。

## 前置配置（一次性）

### 1. npmjs.com 配置 Trusted Publisher

为每个包分别配置（**每个包只能配置一个 Trusted Publisher**）：

1. 打开 `https://www.npmjs.com/package/<包名>/access`（注意是包级设置页，不是账号设置页）；
2. 在 **Trusted Publisher** 区域点击添加；
3. 选择 GitHub Actions 并填写：
   - **Organization or user**: `dependfix`
   - **Repository**: `dependfix`
   - **Workflow filename**: `release.yml`
   - **Allowed actions**: `npm publish`
4. 五个包（`dependfix`、`@dependfix/core`、`@dependfix/engine`、`@dependfix/skills` 与 `@dependfix/mcp`）都要配置。

> ⚠️ 包必须已存在于 npm 上才能配置 Trusted Publisher（npm/cli#8544）。因此尚未发布的新包（如 `@dependfix/engine`、`@dependfix/mcp`）的首次发布必须先手动完成（见下），之后才能配置并启用 OIDC。

### 2. package.json 元数据

`repository.url` 建议与 GitHub 仓库保持一致（`dependfix/dependfix`，大小写敏感）：OIDC 的匹配依据是 npmjs.com 上配置的 Trusted Publisher，provenance 依据 GitHub Actions 环境，两者虽不读取该字段，但保持正确有利于 npm 包页展示与发包工具校验：

```json
{
    "homepage": "https://github.com/dependfix/dependfix#readme",
    "repository": {
        "type": "git",
        "url": "git+https://github.com/dependfix/dependfix.git"
    },
    "bugs": {
        "url": "https://github.com/dependfix/dependfix/issues"
    }
}
```

### 3. CI 环境要求

- **pnpm 版本**：发布走 `pnpm publish` 的 OIDC 路径。pnpm 11.0.3 存在 OIDC 回归（pnpm/pnpm#11566，已修复），CI 使用 `pnpm/action-setup@v6` 默认解析的最新 pnpm（11.x 后期 / 12.x）即可；
- `release.yml` 已配置 `permissions: id-token: write` + `security-events: read`（Code Scanning 读取）。
- **`GH_PAT` secret（Dependabot alerts）**：Dependabot alerts API 无法用 `GITHUB_TOKEN` 读取（恒 403 `Resource not accessible by integration`），需在 Settings → Secrets and variables → Actions 配置 `GH_PAT`（fine-grained 仅 `Dependabot alerts: read`，classic 需 `security_events`）。缺失时发布前安全门禁 fail-closed，发布中止。

## 首次发布（0.1.0，手动，一次性）

> 前置条件：`pnpm publish` 默认执行 gitChecks（当前分支为 `master`、工作区干净、与 remote 同步），不满足会中止发布。先确认：

```bash
git branch --show-current            # 期望 master
git status --porcelain               # 期望无输出（工作区干净）
git fetch && git log HEAD..@{u}      # 期望无输出（无落后提交）
```

正式发布：

```bash
# 1. 质量门全绿 + 发布前安全检查通过（告警门禁见「发布前安全检查」一节）
pnpm run lint:check
pnpm run lint:css:check
pnpm typecheck
pnpm test
pnpm build

# 2. 检查包内容（确认 dist / bin / README / LICENSE 都在；@dependfix/skills 为纯内容包，确认 dependfix-remediator/ 与 README 在发布内容中）
pnpm --filter @dependfix/core pack --pack-destination "$env:TEMP"   # Windows PowerShell
pnpm --filter @dependfix/engine pack --pack-destination "$env:TEMP" # Windows PowerShell
pnpm --filter @dependfix/skills pack --pack-destination "$env:TEMP" # Windows PowerShell
pnpm --filter dependfix pack --pack-destination "$env:TEMP"        # Windows PowerShell
pnpm --filter @dependfix/mcp pack --pack-destination "$env:TEMP"   # Windows PowerShell
# bash/zsh 使用：pnpm --filter @dependfix/core pack --pack-destination /tmp

# 3. 本地试跑构建产物
node packages/cli/dist/bin.mjs --help

# 4. npm 登录（一次性，pnpm publish 复用 npm 凭据）
npm login

# 5. 发布（顺序重要：被依赖方先行——@dependfix/core → @dependfix/engine → @dependfix/skills → dependfix → @dependfix/mcp）
#    必须使用 pnpm publish：它会替换 workspace:* 为实际版本
pnpm --filter @dependfix/core publish
pnpm --filter @dependfix/engine publish
pnpm --filter @dependfix/skills publish
pnpm --filter dependfix publish
pnpm --filter @dependfix/mcp publish

# 6. 打 tag（手动发布**不会**自动创建 tag，必须手动补打 `<pkg>@<version>` 格式：
#    changelog 分段锚点与 release:plan 推导基线都依赖它——参照 scripts/changelog.mjs 的
#    tags.prefix（`git rev-parse --verify <prefix><version>`）与 scripts/create-release-plan.mjs
#    的"最新 tag"基线解析；缺失时后续 changelog 分段会把全部历史并入当前版本段）
#    推荐用脚本辅助（自动检测"npm 已发布但本地无 tag"的版本并补打，锚点自动取
#    touch 该包路径的最新 commit，幂等可重跑）：
pnpm tag:released --dry-run    # 预览将创建的 tag（针对当前 package.json 版本，建议每次发布后立即执行）
pnpm tag:released              # 确认后执行补打
#    手动方式（锚点约束：每个 tag 必须指向"同时 touch 该包路径"的 commit，
#    见"CHANGELOG 策略"；锚点查询：git log -1 --format=%H -- packages/<path>）：
git tag @dependfix/core@0.1.0 <core-anchor>   # 指向 touch packages/core 的 commit
git tag @dependfix/engine@0.1.0 <engine-anchor> # 指向 touch packages/engine 的 commit
git tag @dependfix/skills@0.1.0 <skills-anchor> # 指向 touch packages/skills 的 commit
git tag dependfix@0.1.0 <cli-anchor>          # 指向 touch packages/cli 的 commit
git tag @dependfix/mcp@0.1.0 <mcp-anchor>     # 指向 touch packages/mcp 的 commit
git tag v0.1.0                                # （可选）GitHub Release 展示用
git push origin --tags
# 推送后核验（tag 曾因 CI 静默失败/本地漏推而长期不同步，教训见经验归档 §二十六）：
git fetch origin --tags && git tag | while read t; do git ls-remote --tags origin "$t" >/dev/null || echo "未同步: $t"; done

# 7. 验证
npm view dependfix version          # 期望 0.1.0，dist-tags.latest
npm view @dependfix/core version    # 期望 0.1.0
npm view @dependfix/engine version  # 期望 0.1.0
npm view @dependfix/skills version  # 期望 0.1.0
npm view @dependfix/mcp version     # 期望 0.1.0
npm view dependfix dependencies     # 期望 @dependfix/core 与 @dependfix/skills 为具体版本（非 workspace:*）
npm i -g dependfix && dependfix --version   # 或临时目录 npx dependfix --help

# 8.（可选）GitHub Release（仅 alpha / beta / rc 加 --prerelease；0.x 正式版不标，与 npm latest 一致）
gh release create v0.1.0 --generate-notes

# 9. 在 npmjs.com 为五个包配置 Trusted Publisher（见"前置配置"）
```

## 后续版本（0.1.1+）

### release:plan 生成规则

版本提升级别由 `pnpm release:plan`（`scripts/create-release-plan.mjs`）从 git log 自动推导，规则参照 semantic-release / conventionalcommits：

| commit 类型 | bump | 说明 |
|---|---|---|
| `feat` | minor | |
| `fix` / `perf` / `revert` | patch | |
| BREAKING（`!` 后缀或 `BREAKING CHANGE:` footer） | 0.x → minor；1.0.0+ → major | 0.x 阶段不直接跳到 1.0.0（0.x 语义中 minor 即可表达破坏性变更）；**例外**：只改 `package.json` 的 `engines.node`（抬补丁 / 支持下限）按 minor，发布说明须披露支持面变更 |
| `refactor` / `docs` / `chore` / `build` / `ci` / `test` / `style` | 不 bump | 变更仍会进入 CHANGELOG，随同轮其他发布附带 |

- **包影响面**：按 commit 改动路径映射（`packages/core` → `@dependfix/core`、`packages/cli` → `dependfix`、`packages/skills` → `@dependfix/skills`）；依赖传导（如 core 升级后 cli 的依赖范围更新）由 `release:version` 的传导闭包自动处理，无需手动声明；
- **主交付物版本跟随最高 bump**：`dependfix`（rootChangelog 包）版本取本轮所有发布包的最高 bump；根包自身无 feat/fix 时也会补一条（如 core minor → `dependfix` minor），保证 GitHub Release 版本与根 CHANGELOG 内容一致。根包已有更高计划级别时保留，不降级；
- **每轮只保留一个计划文件**：固定文件名为根目录 `release-plan.md`（gitignore 临时产物：生成 → 人工 review → `release:version` 消费后删除）；脚本检测到该文件已存在时会拒绝覆盖（防止丢失人工修正），需先删除或人工合并；
- **人工兜底（生成后必须 review）**：
  - breaking 判定只识别 commit 中显式标注的 `!` / `BREAKING CHANGE:` footer，未标注的破坏性变更（如以 `build:` 类型提交的纯 ESM 改造）需手动修正计划文件的 bump 级别；
  - **engines-only 例外**：breaking 提交若只改 `package.json` 的 `engines.node`（文件名全为 `package.json`，diff 增删行只有 `"node": ...`，且按文件比对未删除旧的大版本线）按 minor 处理，并在计划正文注明「engines-only breaking 按 minor 处理」；发布说明必须披露支持面变更。**删除任一 Node 大版本线、新增原本不存在的 `engines` 约束、或改动非 `package.json` 的运行时声明**均由脚本保守判 major（前两者已自动识别，第三类需人工修正计划文件）；
  - 推导基线为最新 git tag，但**排除滚动别名 tag `v1` / `v2`**：别名是可变引用（`git tag -f` 可移动），`creatordate`（annotated tag）反映创建 / 移动时间而非发布顺序，被 `--sort=-creatordate` 选中后落点不可预期（可能漏算后续提交，也可能重复计入已发布内容）；若滚动别名是**仅存**的 tag，脚本回退全量历史并输出 `::warning::`，此时推导可能重复计入已发布提交，须人工核对；若存在"手动发布但未打 tag"的版本（如 `@dependfix/skills` 0.1.0 手动发布晚于 `v0.1.0` tag），推导会包含已发布内容——按实际发布决策剔除本轮不发布的包；**根包 `dependfix` 条目不要剔除 / 降级**（`release:version` 会按本轮最高 bump 补回，人工删除只会让计划与执行摘要不一致）；
  - summary 仅为 git 追踪可读说明，不进 CHANGELOG（见"CHANGELOG 策略"），无需精心撰写。

### 常规流程

```bash
# 0.（可选）本地早期核对：无未豁免的 critical / high（CI 会在发布前强制执行同一门禁）
GH_PAT=<token> pnpm run check:release-security

# 1. 自动生成发布计划（从 git log 推导版本提升级别，生成 release-plan.md，见"release:plan 生成规则"）
pnpm release:plan

# 2. 人工 review release-plan.md：检查 bump 级别与包清单，剔除本轮不发布的包，
#    修正未标注 breaking 的破坏性变更；确认无误后继续

# 3. 版本提升（消费 release-plan.md：依赖传导计算 + 更新各包 package.json 版本，删除计划文件）
#    --dry-run 可先预览变更（版本计算 + 传导），不写回
pnpm release:version --dry-run   # 预览
pnpm release:version             # 确认后执行

# 4. 生成 CHANGELOG（基于 conventional commits 重新生成七份日志，见"CHANGELOG 策略"）
pnpm changelog
#    若 release-plan.md 正文出现「engines-only breaking 按 minor 处理」，本轮版本段必须补
#    「支持面变更」（旧 Node 范围 → 新范围）与迁移提示；GitHub Release 正文同步。

# 5. 审查并提交（含包级 CHANGELOG.md 与 package.json 版本变更）
#    标题取锚版本（= dependfix 包版本；bump 级别与最高包一致，版本号各自独立递增）
git add -A && git commit -m "chore(release): <锚版本>"

# 6. push 到 master（提交本身不触发发布；0.x 阶段发布由手动 workflow_dispatch 触发）
git push origin master

# 7. 手动触发发布：GitHub Actions → Release → Run workflow（workflow_dispatch）
```

> **本地手动发布（备用通道）**：`pnpm release:publish --otp <6-8 位数字>`。脚本固定 `--registry https://registry.npmjs.org/`（不继承本机 pnpm / npm registry 配置，避免被只读镜像配置带偏），并把 OTP 透传给每个包的 `pnpm publish`；发布成功后需用户自行 `git push` + `git push --tags`。CI OIDC 仍是默认通道，本地发布仅用于 CI 不可用时的兜底。OTP 有时效（约 30 秒），过期直接生成新码重跑即可，脚本不缓存 OTP。
> 发布前脚本会自动执行安全告警门禁（与 `release.yml` 同一脚本、同一 fail-closed 口径）；本地缺 `GH_PAT`、网络不可达或存在未豁免 critical / high 时一律中止。确需在可控风险下绕过时用 `--skip-security=<理由>`，理由会打印到终端摘要并须写入发布证据（绕过不构成门禁通过）。

#### 发布链预演与安装实测（本地，不发版）

发布前用**真实 tarball** 走一遍「打包 → 安装 → 版本断言」，把 0.6.0 那类「发出去才发现 `--version` 报 0.1.0」的返工挡在发布前：

```bash
pnpm release:preflight                 # 打包 5 个 npm 包 → 临时工程安装 → 断言 dependfix --version == 包版本
pnpm release:preflight --no-install    # 仅打包 + tarball 内容校验（离线可用）
pnpm release:preflight --out-dir=artifacts/release-preflight   # 额外写 preflight.json
```

脚本断言（`scripts/release/preflight.mjs`）：tarball 内版本 == `package.json`、无残留 `workspace:` 协议、
`bin` / `main` / `exports` 入口都在包内、安装确实用本地 tarball（lockfile 含 `file:` 而非 registry 版本）、
预演前后 `git status` 不变。实测（2026-11-01，HEAD `0ebed2b2`）：

| 路径 | 命令 | 结果 |
|:--|:--|:--|
| tarball 安装 | `pnpm release:preflight` | `dependfix --version` = `0.6.0`（= cli 包版本，元数据修复在打包产物上成立） |
| npx（本地 tarball） | `npx --yes -p ./dependfix-0.6.0.tgz dependfix --version` | `0.6.0` |
| 全局安装 | `npm i -g --prefix <tmp> ./dependfix-0.6.0.tgz` → `<tmp>/bin/dependfix --version` | `0.6.0` |
| Docker | 见下「Docker 镜像复核」 | 本环境不可复核（凭据 / 网络），已记录重试条件 |

已知边界：`pnpm pack` 打包的是当前 `dist`，必须先 `pnpm run build`（`release.yml` 已把 preflight 放在 build 之后）；
外部依赖仍需 registry（默认官方，临时工程用 `.npmrc` 钉住），离线环境用 `--no-install` 只做 tarball 校验。
安装使用 `--ignore-scripts`（当前 5 个包无原生依赖）；若未来引入需构建的原生依赖，应对 cli 补一次不带
`--ignore-scripts` 的安装。脚本依赖系统 `tar`（Linux / macOS / Windows 10+ 自带）；CI 仅在 `ubuntu-latest` 验证。

#### Docker 镜像复核（0.6.0 / 0.7.0）

- **静态检查**：`docker buildx build --check -f apps/platform/Dockerfile .` → `Check complete, no warnings found`。
- **`platform-x.y.z` tag 未落地（已定位）**：0.6.0 的 docker `workflow_dispatch` 运行 `40745976335`（2026-10-28T18:31Z）的 build job 触及 **120 分钟 job 上限**被 kill（build step 已跑 115.5 分钟），`platform-0.4.0` 从未推送。修复：build job `timeout-minutes` 提到 240 分钟（**已由 0.7.0 派发确认：build 22m03s，余量充足**）；发布构建单列并发组并禁用取消（多架构 QEMU 构建耗时长，被后续 push 取代会白烧算力）；`release.yml` 改为 `--ref v<锚版本>` 派发，镜像内容钉在发布提交上。根治方向（原生 arm runner / 按架构拆 job）已于 1.0.0 实施，见 [1.0.0 发布记录](release-records.md#_1-0-0-发布记录-2026-11-07-已执行) 镜像段。
- **补发旧版本镜像的约束**：`release.yml` 以 `--ref v<锚版本>` 派发，GitHub 按**该 tag 上的 workflow 文件**执行。对修复前创建的旧 tag（如 `v0.6.0`，其 `docker.yml` 仍是 120 分钟上限 + `cancel-in-progress: true`）不能用该路径补发；也不要用 `--ref master`（构建的是 master HEAD 内容，与版本不对应）——须新建指向该发布提交的临时分支后 `--ref <branch>`，或直接发新 tag。
- **本环境无法复核远端镜像**：GHCR 包为私有且本地 token 缺 `read:packages`；`registry-1.docker.io` 连接超时。重试条件：拿到 `read:packages` token 或 Docker Hub 可达后执行
  `docker buildx imagetools inspect ghcr.io/dependfix/dependfix:platform-<平台版本>`（应见 `linux/amd64` + `linux/arm64`），再以 `docker run --rm` 拉起镜像核对 `/api/health` 的 `version` / `commit`。
- **0.7.0 镜像已由 `workflow_dispatch` 发布，`platform-0.5.0` 存在（2026-11-03 复核）**：运行 `41439905381`（`--ref v0.7.0`，`platform_version=0.5.0`，success）产出四标签 `latest` / `2026-11-02` / `platform-0.5.0` / `sha-a049a56`，Docker Hub 与 GHCR 同步；ACR 为 amd64-only tag（见下）；`BUILD_VERSION=0.5.0` 随构建注入；多架构导出 manifest list `sha256:71f6633…a244f1`（`linux/amd64` + `linux/arm64`）。**build job 实测 22m03s**（11:54:24→12:16:27，预算 240 分钟余量充足，0.6.0 的 115.5 分钟不再复现）。注意：push 路径本身只产 `latest` / 日期 / `sha-*`，**`platform-x.y.z` 必须由 dispatch 带 `platform_version` 产生**。
- **阿里云 ACR 复核（2026-11-05，用户指定通道）**：公开仓库 `registry.cn-hangzhou.aliyuncs.com/caomeiyouren/dependfix:platform-0.5.0` 可匿名拉取，`docker run` 冒烟 **PASS**——`/api/health` 返回 `{"version":"0.5.0","commit":"a049a561…"}`、15 张业务表、迁移专用模式通过。**但该 tag 在 ACR 解析为单一 amd64 manifest**（`sha256:a6d5c93…`）：index `sha256:71f6633…` 虽按 digest 可取（内含 amd64 `6f3231a` + arm64 `df1d5a2`），标准客户端在 amd64 主机按 tag 只得到 amd64（0.5.0 样本；1.0.0 起 digest 合成后 registry 回读为双平台 index，arm64 主机实际拉取未实测）→ **ACR 不能作为 arm64 运行证据**；双架构需 GHCR（需 `read:packages`）或 Docker Hub，或按 OCI digest 拉取。**通道定位**：ACR 个人版 = **amd64 备份通道**（健康复核可用），双架构主通道为 GHCR / Docker Hub；口径见[发布管线设计 §4.7](../design/governance/release-pipeline.md#_4-7-镜像通道矩阵与-acr-架构边界-2026-11-12-m58-5)。
- **GHCR / Docker Hub 复核仍 blocked**：GHCR `failed to fetch anonymous token ... 401 Unauthorized`（token 缺 `read:packages`），Docker Hub `dial tcp ...:443: i/o timeout`；标签与 digest 取自运行日志（metadata 步骤与 buildx 导出），**不是**客户端 `imagetools inspect` 实测。**前置条件**：具备 `read:packages` token 或 Docker Hub 可达。
- **对 1.0.0 的含义**：1.0.0 的 `platform-1.0.0` 同样**必须走 `release.yml` 派发**（本地发布通道不会自动派发）。**注意**：0.7.0 这次 22 分钟**不能**作为 1.0.0 的预算证明——1.0.0 首次 QEMU 构建实测 4 小时超时被取消，已改为原生多架构（见 [1.0.0 发布记录](release-records.md#_1-0-0-发布记录-2026-11-07-已执行)）。ACR 侧按 tag 行为依推送路径而变（0.5.0 单 amd64；1.0.0 起回读双平台 index，arm64 主机未实测），arm64 用户应使用 GHCR（需 `read:packages`）或 Docker Hub。

### 发布记录

各版本的发布包、tag、发布后复核、镜像与校验和见 [发布记录](release-records.md)：[0.7.0](release-records.md#_0-7-0-发布记录-2026-11-02-已执行) / [1.0.0](release-records.md#_1-0-0-发布记录-2026-11-07-已执行) / [1.1.0](release-records.md#_1-1-0-发布记录-2026-11-15-已执行) / [1.2.0](release-records.md#_1-2-0-发布记录-2026-11-21-已执行)。

## 定时自动发布（2026-12-01 已启用，`push` 仍未启用）

> **2027-01-02 方案 C**：`release.yml` 的 `on.schedule` 已恢复（每周六 20:00 Asia/Shanghai），并加装 GitHub Environment `release-approval` 人工审批门（required reviewers `CaoMeiYouRen`；deployment branches 仅 `master`；无环境 secrets）。`schedule` 且存在可发布变更时 `approval` job 等待人工批准，批准前 `release` job 不会运行；`workflow_dispatch` 手动发布不经过审批。workflow 改动推送 master 后生效；标题沿用历史表述以保持既有锚点。详见下节。
>
> 以下为历史启用口径：`release.yml` 的 `on.schedule` 已于 2026-12-01 解注释启用（每周六 20:00 Asia/Shanghai 显式时区，参照 momei），首个窗口 2026-12-05；`on.push`（提交即发布）仍未启用。启用依据为用户 2026-11-15 决策「1.1.0 后观察 2 周启用」；回滚开关 = 注释 `on.schedule` 段并推送，即恢复手动发布（安全告警门禁已内置于 `release.yml`，见「发布前安全检查」）。

> **major 人工确认门禁（2026-12-20 加装）**：`schedule` 的只读 `probe` 判定发布计划含 `major`（破坏性 `!` / `BREAKING CHANGE:` 且不属 `engines-only → minor` 例外）或探测异常时，输出 `requires_manual_confirmation=true` 与 `major_packages`；`probe` job 自身失败（checkout / setup 等）同样因 `needs.probe.result == 'success'` 跳过自动发布。`release` job 不再继续，`Release major confirmation required` job 失败并给出人工确认提示；人工复核 `Breaking-Review:` 记录、破坏性影响与版本/迁移/发布说明后，使用 `workflow_dispatch` 手动发布。`workflow_dispatch` 不经过该探测（人工触发即人工确认）；常规 minor / patch 的 `schedule` 发布保持自动。

### 定时发布 Environment 人工审批（2027-01-02 方案 C）

- **Environment**：`release-approval`（仓库 Settings → Environments）。配置：required reviewers = `CaoMeiYouRen`；deployment branches = selected branches，仅 `master`；wait timer 0；`prevent_self_review=false`；无 environment secrets。
- **流程**：`schedule` → `probe`（只读，判定 `has_changes` / `requires_manual_confirmation`）→
  - 无变更（`has_changes=false`）：跳过 `approval` 与 `release`，run 绿；
  - major / 探测异常（`requires_manual_confirmation=true`）：`major-guard` 失败拦截，跳过 `approval` 与 `release`；
  - 有变更且非 major：`approval` job（`environment: release-approval`）进入 **Waiting** → `CaoMeiYouRen` 在 Actions run 的 **Review deployments** 批准 → `release` job 才启动（`needs: [probe, approval]` 且 `needs.approval.result == 'success'`），随后执行 auto-version → 质量 / 文档 / 安全门禁 → publish / tag / GitHub Release / Docker 派发。
- **未批准 / 拒绝 / 超时**：未批准时 `release` 永不启动（不会 auto-version、不会打 tag、不会 publish 或创建 GitHub Release）；批准人选择 **Reject** 则 `approval` 失败、run 失败；**30 天未批准** GitHub 自动判定失败；`approval` 的 `permissions: {}`（不请求 GitHub token）、无环境 secrets，写权限仍只在审批后的 `release` job。
- **手动发布**：`workflow_dispatch` 不运行 `probe` / `approval`（`release.if` 以 `!cancelled()` 覆盖 depends-on-skipped 的默认 success 状态检查），保持原手动发布通道。
- **审批操作**：Actions run → **Review deployments** → 选 `release-approval` → **Approve and deploy** / **Reject**。
- **并发与等待**：审批 job 处于 Waiting 时会占用 workflow 级 `concurrency` 组（<span v-pre>`Release-${{ github.ref }}`</span>，`cancel-in-progress: false`）；等待期间新的 `schedule` / `workflow_dispatch` 发布 run 会在同一并发组排队，需先在 Actions 对遗留 Waiting run 执行 Reject / Cancel。
- **临时停用 / 恢复**：临时停用 = 注释 `.github/workflows/release.yml` 的 `schedule` 三行并推送 master（仅保留手动发布）；恢复 = 取消注释并推送 master（审批门继续生效）。环境配置可用 `gh api` 查询 / 更新；管理员可按 GitHub 平台规则绕过环境保护（`can_admins_bypass=true`；本仓单所有者，已知边界；详见 [发布记录](release-records.md#定时发布人工审批门配置记录-2027-01-02-方案-c)）。

定时触发时 CI 自动完成：

1. `release:plan`（推导计划，无推导结果则跳过）+ `release:version`（消费计划提升版本）+ `pnpm changelog`（生成日志）+ 提交并推送 master（semantic-release 风格提交：`chore(release): x.y.z [skip ci]` + 根 CHANGELOG 版本段全文）——全流程由 `pnpm release:auto-version` 脚本化执行（无变更安全 no-op，见 [scripts/README.md](https://github.com/dependfix/dependfix/blob/master/scripts/README.md)；schedule 无变更轮次会在此前被 probe 短路，不会进入本步）；
2. 随后执行与手动发布相同的完整流程：质量门 → changelog 校验 → `release:publish`（OIDC）→ push tags。

手动发布（`workflow_dispatch`）时跳过自动版本提升步骤（版本已在本地提升并提交）。

### 自动发布启用清单（1.0.0 后）

> **现状（2027-01-02 方案 C 更新）**：`release.yml` 的 `on:` = `workflow_dispatch`（不经过审批）+ `schedule`（**2027-01-02 方案 C 恢复：每周六 20:00 Asia/Shanghai；schedule 且存在可发布变更时需 `release-approval` 环境 required reviewers `CaoMeiYouRen` 人工批准**）+ 注释的 `push`。环境 `release-approval`：deployment branches 仅 `master`，无 environment secrets；workflow 改动推送 master 后生效。历史复核（2026-12-12）：`on:` = `workflow_dispatch` + **`schedule`（2026-12-01 启用；启用时 `cron: "0 12 * * 6"`（UTC），2026-12-12 改为 `cron: "0 20 * * 6"` + `timezone: "Asia/Shanghai"`，等价时刻）**；`push`（master）**仍保留为注释**。启用依据为用户 2026-11-15 决策「1.1.0 后观察 2 周启用」（观察窗 2026-11-29 到期，1.2.0 已于 2026-11-21 发布）——**该决策覆盖「G1-G8 全绿」前置**，G3 `pending` 与 G4 豁免按披露口径记录、不写成全绿；启用后观察 2 个窗口，异常立即注释 `schedule` 恢复手动。**GitHub schedule 为 best-effort，实际触发可能延迟数小时（2026-12-05 首窗口延迟约 7h39m）；需要精确时刻时用外部定时器调用 `workflow_dispatch`。**

| # | 前置项 | 要求 | 现状（以各行标注日期为准） |
|:--|:--|:--|:--|
| 1 | 1.0 门槛 | G1-G8 全绿（见[就绪度台账](../design/governance/release-1.0-readiness.md)） | **2026-12-01 复核**：G1 ✅（2026-11-05 达标）；G2 ✅；G5 / G6 / G8 ✅（2026-11-07 1.0.0 发布后转正）；G4 ◐（1.0 发布豁免延续，冻结读数 = 2026-11-02 最近 10 次 push 的 Test 9/10、0.6.0 起 30/38）；G7 ◐（运维四项已实测，第 5 项「直推 master」已由本清单第 5 行验证；Docker 回滚面仍 blocked）；**G3 ❌ `pending`**（G3.0-G3.9 实跑待外部资源：OAuth / IdP / staging / 测试仓 / AI Key；1.0 发布豁免延续，不宣称通过） |
| 2 | 安全告警门禁 | 仓库 secret `GH_PAT` 存在（Dependabot alerts 只读）；`check:release-security` 在 release 流程绿 | **2026-12-01 复核**：`gh secret list` 含 `GH_PAT`（2026-11-07 创建）；门禁在 `release.yml` 强制（预检 + 阻断 + 发布器内三处，fail-closed），1.2.0 发布 run `44909024180` 绿 |
| 3 | 发布凭据 | 5 个 npm 包的 Trusted Publisher 指向 `release.yml`；`id-token: write` 就位 | **已由实跑证明**：1.2.0 经 `release.yml` 的 OIDC dispatch 发布成功（run `44909024180`，2026-11-21），5 包 Trusted Publisher 与 `id-token: write` 生效 |
| 4 | Workflow 权限 | `contents: write` / `actions: write` / `security-events: read` | 已就位（**2026-12-01 复核** `release.yml` permissions：`id-token: write` / `contents: write` / `actions: write` / `security-events: read`） |
| 5 | 直推 master | 自动版本的 `chore(release): x.y.z [skip ci]` 提交需能直推 master（或改为 PR + 自动合并） | **已验证可行（2026-12-01）**：经典 protection API 对 ruleset 不可见（`/branches/master/protection` 返回 404），真实约束来自 active ruleset `19830813`「保护分支规则集」（`include: ~DEFAULT_BRANCH`，rules = `deletion` + `non_fast_forward`，`bypass_actors: []`，**无 PR / required status checks 要求**）→ 普通 fast-forward 直推可行；**force push 与删分支被禁止**（`auto-version` 只用普通 push，相容）。复核命令：`gh api repos/dependfix/dependfix/rulesets`。日后若加 required checks 需改 PR + 自动合并流程 |
| 6 | 版本与日志一致 | `pnpm verify:changelog` 绿；`release:plan` 能推导计划（无变更时自动 no-op） | 已绿：1.2.0 发布 run 的 `Verify changelog is up to date --fresh` 通过；`release:plan --check` 只读探测（无变更时 `has_changes=false` 短路）已落地 |
| 7 | 回滚预案 | 镜像 tag / npm 版本 / git tag 均可回退；发布后 3 天观察窗口 | **2026-12-01 复核**（证据 `artifacts/m71.1/rollback-check.md`，gitignored）：`npm deprecate --dry-run` 无副作用、git / 镜像 tag 回退命令与「注释 `schedule` 恢复手动」步骤成文；发布后 3 天观察窗口沿用 |
| 8 | Action 引用 | 用户示例使用具体版本；滚动 tag 可选 | 示例已随 `v2.2.0` 更新为 `@v2.2.0`（README / quick-start 中英 / 指南 / 设计稿示例与 en-US 镜像；2026-12-21 复核）；**`v1` 于 2026-11-15 补移到 `80883880`（1.1.0）后冻结，不再随发布漂移**（**2026-12-01 复核**：`git rev-parse v1^{commit}` = `80883880`，1.2.0 发布未漂移；决策：标签漂移不是好事，版本更新交给 Dependabot，见[发布记录](release-records.md#_1-1-0-发布记录-2026-11-15-已执行) 与「Action 引用策略」） |

> **示例版本同步**：用户可见入口（README / 首页 / quick-start 中英）与设计稿示例的 Action 版本号需随发布更新——发布流程里与 CHANGELOG 同批做（`rg -n "dependfix@v[0-9]+\.[0-9]+\.[0-9]+" README.md docs/` 逐处核对）。

启用步骤（进度以标注为准）：

1. ✅ **配置已解注释并推送 master（2026-12-01 起生效）**：取消 `on.schedule` 注释（`workflow_dispatch` 保留为手动入口）。`schedule` 只在默认分支的 workflow 文件上注册。
2. ❌ **首窗口已运行并失败（2026-12-05，run `47560880522`）**：probe 判定有变更，但 `Pre-check release security alerts` 因新披露 high `GHSA-9qc3-h48f-7h96` 失败（已由 `bcffd768` 修复），未产出发布提交 / tag。下一实际触发的 schedule 窗口（12-12 延迟运行则计入，否则顺延 12-19）由 [backlog 延期项](../plan/backlog.md#延期-暂缓项) 继续取证；1.3.1 已消费全部待发布变更，该窗口预计走无变更短路，有变更轮改由下一有变更窗口回填。
3. ⏳ **无变更短路仍待后续窗口**：确认「无待发布变更」轮次由 probe 在 install 前短路——probe 日志含 `::notice::No version changes since …`，step output 为 `has_changes=false`，release job 整体 skipped、run 为绿；不要按 `Auto version` 的旧 no-op 文案核对。
4. 需要「提交即发布」时再取消 `on.push` 注释；建议 `schedule` 稳定运行 2 周后再开 `push`（`push` 会让每个 master 提交都尝试发布，无变更时 no-op 但占用 CI 时间）。**注意（2027-01-02 方案 C）**：`probe` / `approval` 条件仅覆盖 `schedule`；未来启用 `on.push` 前必须同步扩展审批门与 probe / major 拦截覆盖，不能直接取消注释，否则 push 发布将跳过人工审批。
5. 回滚开关：先注释掉 `push`，再注释 `schedule`，推送后即恢复手动发布；已发布的版本按「已知限制与排查」回滚（镜像 tag 回退 / `npm deprecate`）。逐条命令与 2026-12-01 复核结果见[发布记录 · 定时发布启用记录](release-records.md#定时发布启用记录-2026-12-01-已启用)。
6. **2027-01-02 方案 C**：恢复 `schedule` 并加装 GitHub Environment `release-approval` 人工审批（required reviewers `CaoMeiYouRen`；branch policy 仅 `master`；无环境 secrets）；`workflow_dispatch` 不经过审批。临时停用仍为注释 `schedule` 三行并推送；详见上节。

本地 dry-run 预演（2026-10-31，HEAD `05719601`，未推送）：

```bash
pnpm release:plan                # 基线 tag：@dependfix/mcp@0.3.0 → 计划 @dependfix/{platform,core,engine} minor + dependfix minor
pnpm release:version --dry-run   # platform 0.4.0→0.5.0 / dependfix 0.6.0→0.7.0 / engine 0.5.0→0.6.0
                                 # core 0.6.0→0.7.0 / mcp 0.3.0→0.3.1（传导 patch）
rm release-plan.md               # 计划文件为 gitignore 临时产物；dry-run 不写回任何版本
git status --porcelain           # 空（无版本 / 日志副作用）
```

> **预演范围说明**：`pnpm release:auto-version` 内含 `git commit` + 直推 master，**本地不执行**（会污染远端）；`publish` / tag / GitHub Release 同样不在预演内。因此第 5 项的 API 前置（无 PR / required status checks 阻断）已于 2026-12-01 核验，**真实 push 证据仍由首个窗口 run 提供**。

### CI 发布行为

`release.yml`（`workflow_dispatch` 手动触发 + `schedule` 定时触发；2027-01-02 方案 C 起 schedule 有变更时需 Environment 人工审批）依次执行：

1. （仅 `schedule` 触发）`Release probe` 只读探测：无变更短路（`approval` / `release` 跳过）；命中 `major` 或探测异常输出 `requires_manual_confirmation=true`，`approval` / `release` 跳过并由 `Release major confirmation required` job 失败提示人工确认；
2. （仅 `schedule` 且有可发布变更且非 major）`Release approval`：进入 GitHub Environment `release-approval` 等待 required reviewer `CaoMeiYouRen` 批准；未批准 / 拒绝 / 30 天超时不会运行 `release`；批准后进入下一步（`workflow_dispatch` 不经过本 job）；
3. `pnpm audit` 两步（全量信号 `|| true` 不阻断 + prod 阻断 `--ignore-registry-errors` + 显式公共 registry，命令同 `test.yml`）与 `Pre-check release security alerts` 只读预检：都在自动版本提升之前——审计红 / 告警红不得先提升版本并推送 master；
4. （仅 `schedule` 触发）`Auto version & changelog`：自动版本提升 + CHANGELOG 生成 + 提交推送（`pnpm release:auto-version` 脚本化执行）；
5. lint → **文档与治理门禁**（`pnpm run gates:docs`，与 `test.yml` 同集合，单点声明见 `scripts/run-doc-gates.mjs`）→ typecheck → test → build（质量门，任一失败即中止）→ `Build platform`（`pnpm --filter @dependfix/platform build`；根 build 只含 `./packages/*`，平台构建必须单独前置）；
6. `Verify changelog is up to date`：校验七份 CHANGELOG（根级 + `packages/cli` / `packages/core` / `packages/engine` / `packages/skills` / `packages/mcp` / `apps/platform`）已包含当前版本段，并用 `--fresh` 按当前 git 历史重算该段条目、拦截「生成后又有新 commit」的陈旧日志；已打 tag 的段允许人工编辑不参与比对，浅克隆 / 无 tag 时 warning 放行（不当通过证据）；该步骤依赖完整历史（`checkout` 为 `fetch-depth: 0`，改浅会使 `--fresh` 降级为 warning 放行）；
7. `Check release security alerts`：发布前安全告警门禁（`pnpm run check:release-security`）——critical 一律阻断（含 dismissed）、high 需台账豁免、API / token 异常 fail-closed（口径见 [安全规范 §5.9](../standards/security.md#_5-9-发布前安全告警门禁-dependabot-alerts-code-scanning-2026-10-29-用户决策)）；
8. `Release preflight`：`pnpm release:preflight` 用真实 tarball 安装并断言 `dependfix --version` 等于包版本（放在便宜门禁之后：被拦下的轮次不必付安装成本；见「发布链预演与安装实测」）；
9. `pnpm release:publish`：
   - **只发布"本地版本未出现在 npm registry"的包**（fetch 直连 registry 对比，见 [经验归档 §三十二](../design/governance/experience-archive.md)），无待发布版本时安全退出（天然处理包版本不同步）；
   - 在 pnpm 项目内部调用 `pnpm publish`：自动替换 `workspace:*` 为实际版本，发布顺序按 `publishOrder`（`@dependfix/core` / `@dependfix/engine` / `@dependfix/skills` 先于 `dependfix` / `@dependfix/mcp`）；
   - 通过 **OIDC trusted publishing** 认证（`id-token: write` + npmjs.com 的 Trusted Publisher 配置），无需 `NPM_TOKEN`；
   - 发布前校验 **HEAD 锚点**（HEAD 必须 touch 待发布包路径，防误在非发布提交执行）；
   - 发布成功后本地创建 `<pkg>@<version>` 格式的 annotated git tag（如 `dependfix@0.1.1`）+ `v<锚版本>` 聚合 tag（锚 = 主交付物优先，见"GitHub Release 自动化"）；
   - **幂等自愈**：npm 已发布但本地无 tag（上次发布中途失败等中间态）时自动补 annotated tag（HEAD 锚点校验通过才打，否则安全跳过），并计入 v tag 锚点解析——重跑 CI 即可全链路恢复，无需手动补打（见"tag 策略与包版本不同步"）；
10. `Push release tags`：将 `release:publish` 创建的本地 tag 推送到 GitHub（`git push <url> --tags`，显式 token URL + 推送后核验，通过 `GITHUB_TOKEN` 认证）；
11. `Create GitHub Release`（`pnpm release:github`）：读 `release-publish-result.json` 为本轮发布创建聚合 GitHub Release——tag 为 `v<锚版本>`，notes 为版本矩阵 + 根 CHANGELOG 最新段（core-only 轮次取锚包包级段）；**alpha / beta / rc 标 pre-release，0.x 正式版不标**（与 npm `latest` 一致）；**追加**：`Trigger Docker build with platform-x.y.z tag` 以 `--ref v<锚版本>` 派发 docker workflow（镜像内容钉在发布提交上，见「Docker 镜像复核」）；Release 已存在则跳过，创建失败仅警告不阻断（npm 已发布完成，可后补 `gh release create`）。docker 工作流在 merge 后自动跑双架构原生冒烟与历史 tag 巡检（失败仅告警，见[发布管线设计 §4.6](../design/governance/release-pipeline.md#_4-6-发布后镜像冒烟与历史-tag-巡检-2026-11-12-m58-4)）。

### GitHub Release 自动化

- **每轮发布创建一个聚合 GitHub Release**（非每包一个）：锚版本 = 主交付物优先（`dependfix` → `@dependfix/core` → `@dependfix/engine` → `@dependfix/skills` → `@dependfix/mcp`，即本轮实际发布列表中 rootChangelog 锚包优先、其余按 publishOrder）；
- **v tag**：`release:publish` 在全部包发布成功后创建 `v<锚版本>` annotated tag（指向发布提交，幂等不覆盖），随 `Push release tags` 全量推送并核验；
- **notes**：本轮发布包版本矩阵 + 根 CHANGELOG 最新版本段（与 release commit body 同源格式）；根段为空（core-only）时取锚包的包级 CHANGELOG 段；两处均无则跳过创建；
- **pre-release**：仅 alpha / beta / rc 版本标记 pre-release（rc 也必须标：npm 对它写 `next` dist-tag）；0.x 正式版不标（npm publish 默认写 `latest`，标 pre-release 会与用户默认安装到的版本不一致，0.6.0 实测为 Latest）。判定式是 `/(alpha|beta|rc)/i`——**其他 pre-release 标识（canary / next 等）暂不识别**，引入时须同步判据与 CHANGELOG 段抽取正则；
- **幂等与失败**：Release 已存在（重跑）跳过；创建失败 `::warning::` 不阻断 CI（可后补 `gh release create v<版本> --notes-file <file>`）；
- 首次手动发布（0.1.0）仍按上文手动 `gh release create`（CI 发布链路自此自动创建）。

## tag 策略与包版本不同步

- **发布不需要手动打 `v*` tag**：`release:publish` 只发布有变更的包，包版本不同步（例如只 bump 了 `dependfix`，`@dependfix/core` 未变）时未变更的包会被自动跳过，不存在"一个 tag 表达不了多版本"的问题；
- `release:publish` 成功后会为每个发布的包创建 `<pkg>@<version>` 格式的 git tag（changesets / lerna 生态惯例，沿用），由 CI 的 `Push release tags` 步骤推送到 GitHub，供 GitHub Release 关联与后续精确回溯；
- `v<锚版本>` 聚合 tag 用于 GitHub Release 关联（锚版本 = 主交付物优先，见"GitHub Release 自动化"）；`v1` 滚动别名 tag 与聚合 tag 命名空间不冲突（该别名已于 2026-11-15 冻结在 1.1.0、不再移动，策略见 [Action 引用策略](#action-引用策略)）；
- 注意：若发布成功但后续步骤失败导致重跑（如 CI git identity 缺失致 tag 创建失败，见 [经验归档 §三十七](../design/governance/experience-archive.md)），`release:publish` 会自动检测"npm 已发布但本地无 tag"的中间态并补打 annotated tag（HEAD 锚点校验通过时，校验失败则安全跳过）——重跑即可全链路恢复（`<pkg>@<version>` tag + `v<锚版本>` tag + GitHub Release）；仅当 HEAD 不 touch 包路径时才需手动 `pnpm tag:released` 补打；
- 首次发布的 `v0.1.0` tag 仅用于 GitHub Release 展示；`v1` 滚动 tag 已于 `1.0.0` 发布后创建（2026-11-07），并于 **2026-11-15 补移到 `1.1.0` 后冻结**（不再随发布移动）。

### Action 引用策略

- **推荐写法**：`uses: dependfix/dependfix@v2.2.0`（具体版本）或完整 commit SHA。**不推荐** `@v1` 作为长期引用——它已冻结，后续版本不会自动生效。
- **为什么不用移动 tag**：GitHub 官方确实以「发布后把 `vN` 移到当前发布提交」为推荐流程（major 变更时新建 `vN+1`，见 [官方文档](https://docs.github.com/en/actions/how-tos/create-and-publish-actions/manage-custom-actions#using-tags-for-release-management)），主流 action（`actions/checkout` / `actions/setup-node` / `docker/build-push-action` 等）也这样维护。官方同页还建议**使用方**指定 major 版本以持续获得补丁；本项目在**使用方体验**上刻意偏离该建议（优先可复现性与供应链可审计，升级靠依赖机器人 PR），并非认为官方做法有误。滚动 tag 是**可变引用**，且每次发布都要 force push。本项目用户面较小，采用「具体版本 + 依赖机器人 bump」：
  - 目标仓库启用 Dependabot 的 `github-actions` 生态后，`uses:` 引用会被自动提 PR 升级（与依赖升级同一机制，可审计、可回滚）；
  - 需要最大确定性时钉完整 SHA（Dependabot 也会为 SHA 引用保留可读注释并 bump）。
- **回滚**：回滚 `v1` 属破坏性操作（`git tag -f` + force push），仅在确认无消费者时执行；正常回滚走「发布说明 + 具体版本回退」，不改 tag。

## CHANGELOG 策略

- **release 脚本不负责生成 changelog**，仅负责版本提升（`release:version`）与发布（`release:publish`）；
- **CHANGELOG 由 `pnpm changelog` 生成**（`scripts/changelog.mjs`），基于 conventional commit 消息 + `conventional-changelog-cmyr-config`（与 momei / semantic-release-cmyr-config 生态同一套格式）：
  - **根级 `CHANGELOG.md`**：全仓库的 feat/fix/refactor 类 commit（chore/ci/docs 等类型由 preset 过滤，不进入日志；全局改动如 CI / 文档 / workspace 配置自然不展示），版本段以 `dependfix@` tag 序列划分（dependfix 为主交付物，core 单独发布的变更会随下一次 dependfix 发布段出现）；
  - **包级 `CHANGELOG.md`**（`packages/cli`、`packages/core`、`packages/skills` 等）：按 `git log -- <path>` 精确过滤——只有实际改动该包路径的 commit 才会进入对应日志（一个 commit 同时改两个包时会同时出现在两包日志中，这是真实影响面的体现）；`@dependfix/skills` 的同步脚本 `scripts/sync-skills.mjs` 属仓库根路径，不匹配任何包，其改动只进根级日志；
  - 分组语言由根 `package.json` 的 `changelog.language: "zh"` 控制（中文 emoji 分组：✨ 新功能 / 🐛 Bug 修复 / 📦 代码重构 等）；
- **全局改动归属约定**：根目录文件（`docs/`、`.github/`、`pnpm-workspace.yaml` 等）不匹配任何包的 path，不会出现在包级日志；若某全局改动确实影响包行为（如 overrides 改依赖解析），应在 commit 中落在包路径内或拆分提交，否则只记录在根级日志；
- **生成是增量追加的**：已存在的 CHANGELOG.md 只更新**未发布版本段**（版本号等于当前 pkg 版本且尚无对应 tag 的段，即最新 tag 之后的全部新增 commit），已发布历史段完整保留文件现状——历史 commit 重写或手动编辑均不被覆盖；文件不存在时首次全量生成；无未发布内容（版本等于最新 tag）时文件保持不变；
- **残留未发布段自动清理**：发布中断（如 CI 打 tag 失败）会遗留"版本低于当前版本、无对应 tag、npm 未发布"的旧版本段，后续再次提升版本时旧段不再被增量逻辑管理，残留会产生内容重复的两个版本段。生成时自动清理此类残留段（经验归档 §三十七）：本地 tag 存在 / npm 已发布（手动发布无 tag 场景）/ npm 查询失败均保守保留，仅确认未发布（registry fetch 三态 false）才删除；
- **生成时机与边界行为**：在 `release:version` 之后、publish 之前运行（此时新版本尚无 tag，未发布段输出全部新增 commit）；若在版本等于最新 tag 时运行（如 core-only 发布后、或发布后立即重跑），未发布段无新增内容（writer 可能产生的空版本段会被自动过滤），文件保持不变；
- **版本标题与 tag**：根级与包级日志的版本段均按 `dependfix@` / `@dependfix/core@` / `@dependfix/skills@` tag 序列划分（`release:publish` 自动创建）。**手动发布补 tag 约束**：分段锚点是"tag 指向的 commit 自身携带的 gitTags"，包级日志还有 `git log -- <path>` 过滤——因此补打历史 tag 时必须指向**同时 touch 该包路径**的 commit（0.1.0 补打 `dependfix@0.1.0` / `@dependfix/core@0.1.0` 指向 dc607026，该 commit 同时改动两包 eslint.config.js）；若 tag 指向纯 docs/全局 commit（如 `v0.1.0` → c213fc21），包级日志因 path 过滤看不到锚点，全部历史会并入当前版本段（表现为 changelog 非增量）；
- **依赖变更提示差异**：changesets 原会在依赖包变更时向依赖方日志写入 `Updated dependencies` 行，本方案不自动生成（npm 安装时会自动带上新依赖版本，不影响使用）；
- **依赖版本**：必须使用 `conventional-changelog@^7`（8.x 模板引擎与 cmyr-config 3.x 不兼容）。

## 已知限制与排查

| 现象 | 原因与处理 |
|------|-----------|
| 包**首次**发布时 OIDC 报错 | npm 的 Trusted Publisher 要求包已存在才能配置（npm/cli#8544）。初始版本必须手动发布（`pnpm publish` + `npm login`），之后版本可走 OIDC |
| 手动触发发布后所有包都被跳过 | 没有待发布版本（`release:version` 未执行或已发布过）；这是正常行为，不是错误 |
| 定时发布中途失败（质量门/发布挂） | master 可能处于"版本已提升未发布"状态：人工 `workflow_dispatch` 重试发布即可，或等待下一定时周期自愈（release-plan.md 未消费则幂等重跑） |
| `npm publish` 发布产物中带 `workspace:*` | 使用了裸 `npm publish`。npm 不替换 workspace 协议，必须使用 `pnpm publish`（`release:publish` 内部即走此路径） |
| OIDC 发布报 E404 / E401（pnpm 11.0.3） | pnpm 11.0.3 存在 OIDC 回归（pnpm/pnpm#11566，已修复）。升级 pnpm（或改用 `pnpm/action-setup` 默认最新版） |
| OIDC 发布报 E401 / Unable to authenticate | 检查：Trusted Publisher 的 workflow 文件名是否与 `release.yml` 完全一致（大小写敏感）；`id-token: write` 权限是否在发布 job 上；是否使用 GitHub-hosted runner |
| `pnpm changelog` 输出英文分组 | 根 `package.json` 缺少 `changelog.language: "zh"`（cmyr-config 从 cwd 的 package.json 读取语言） |
| `pnpm changelog` 报模板错误 | conventional-changelog 被解析为 8.x。必须使用 `conventional-changelog@^7`（8.x 模板引擎与 cmyr-config 3.x 不兼容） |
| CI 报 "CHANGELOG 缺少版本段" | 版本已提升但漏跑了 `pnpm changelog`（发布前必须生成并提交日志） |
| 发布被安全告警门禁拦下 | 存在 critical（含 dismissed）、未按状态登记豁免的 high、或 `GH_PAT` / 权限 / 台账问题；按 [安全规范 §5.9](../standards/security.md#_5-9-发布前安全告警门禁-dependabot-alerts-code-scanning-2026-10-29-用户决策) 修复或登记台账后，**重新走 `release:plan` → `release:version` → `pnpm changelog` 产生新发布提交**再发（新提交必须 touch 包路径，`release:publish` 的 HEAD 锚点校验会拒绝不 touch 包路径的提交；不要直接重跑 publish 步骤） |
| 包级 CHANGELOG 非增量（0.2.0 段吞掉全部历史） | `<pkg>@<version>` 锚点 tag 缺失，或指向的 commit 未 touch 该包路径（path 过滤后看不到锚点）。处理：补打/移动 tag 到 touch 该包路径的 commit 后重跑 `pnpm changelog` |
| `release:publish` 报 "Committer identity unknown" | CI runner 全局 git config 无 user.name/user.email（annotated tag 创建需要 identity；此前 identity 仅在 schedule-only 的 Auto version 步骤中配置，手动触发时缺失）。处理：release.yml 已在 Release Publish 前显式配置 github-actions[bot] 身份；旧 run 遗留的中间态（npm 已发布但 tag 缺失）直接重跑即可自愈补 tag |
| `release:publish` 报"HEAD 不是 touch `<path>` 的提交" | 在非发布提交上执行了发布（未走 release:version + changelog 提交）。处理：完成版本提升与 changelog 提交后再发布 |
| GitHub Release 未创建（CI 仅警告） | 创建失败不阻断发布（npm 已发布完成）。处理：手动补建 `gh release create v<版本> --notes-file <notes.md>`（仅 alpha / beta / rc 加 `--prerelease`），notes 可从根/包级 CHANGELOG 对应版本段截取 |
| GitHub Release 显示旧版本号 | `v<锚版本>` 以主交付物优先；正常计划路径与 `release:version` 安全网都会补入根包，锚包回退到 core 仅可能出现在绕过 `release:version` 的人工发布 / 旧计划路径 |

## 关于 provenance

- npm 官方在 trusted publishing（OIDC）下会为 `npm publish` **自动生成 provenance 声明**；`pnpm publish` 的 provenance 需要显式 `--provenance` 标志；
- 0.1.0 预览阶段不强制要求 provenance（不阻塞发布）；后续如需要，可评估在 `release:publish` 中透传 `--provenance`（CI OIDC 环境可用，本地手动发布不可用）。
