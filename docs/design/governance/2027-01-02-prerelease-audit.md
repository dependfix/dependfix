# 2027-01-02 发布前检查记录（周回归 / 安全 / UI / 发布预备）

> **状态**：本记录为 docs-only 发布前审计证据；**本次不发布**（未打 tag、未触发 release / npm / Docker 发布类 `workflow_dispatch`、未修改版本或 CHANGELOG），正式发布需用户再次授权。
>
> **参数**：`tier=important`、`externalExposure=public-web`；安全审计 `standard`、UI 审计 `standard`、周回归 `weekly` profile。**基线**：`HEAD = d38b0b68`（`origin/master = d38b0b68`，含 `caomei-ui` 1.9.2 升级提交 `fb6e22b0` / `d38b0b68`；工作区干净），上次发布 `v2.1.0`（`989ca5e2`）。

## 1. 周级周期性回归（`pnpm run regression:weekly`）

| 项 | 结果 |
|:--|:--|
| 入口 / 结果 | `pnpm run regression:weekly`（profile=weekly / mode=error / dry-run 否）→ **Pass**，29 步全部通过，0 blocker / 0 warning / 0 结论未知；证据 `artifacts/review-gate/2027-01-02-weekly-regression.md` / `.json`、`artifacts/audits/2027-01-02/regression-weekly.log` |
| 测试 / 覆盖率 | `test:coverage` PASS（180.7s）：579 passed files / 3 skipped（582）；7951 passed / 11 skipped（7962）；Statements 89.88%、Branches 83.17%、Functions 90.91%、Lines 90% |
| 安全依赖审计 | `security:audit-deps` PASS（2.2s）：`No known vulnerabilities found` |
| 文档与治理门禁 | 23 项 `gates:docs` 集合全部 PASS（含 `docs:build` 18.5s、`lint:i18n` 48.1s、`lint:md:check`、`check:docs`、`check:doc-size`、`check:orphan-ids`、`i18n:audit:missing` 等）；仅既有 warning（doc-governance 4 条 / doc-size 9 条），无阻断 |
| 代码质量门 | `lint:check` PASS（187.5s；root 0 error / 10 warnings，platform 0 error / 8 warnings）；`lint:css:check` PASS（2.9s）；`typecheck` PASS（46.7s，7 项目 Done）；`build` PASS（11.8s） |
| 发布前补充回归 | `pnpm --filter @dependfix/platform build` 通过（见 §4）；`pnpm release:preflight --out-dir=artifacts/release-preflight-20270102` PASS（5 包 pack / inspect / tarball install / `dependfix --version = 2.1.0` / workspace 校验）；`verify:changelog` 与 `verify:changelog --fresh` PASS |
| 自动化补充 | UI 相关真实浏览器 / 视觉 / E2E 见 §3（本机 `regression:weekly` 不含 E2E 与视觉，另行执行） |

**边界**：`regression:weekly` 与 `2026-12-26` 记录类似，仅覆盖仓库脚本既有步骤；本机未运行真实多架构 Docker 镜像构建/拉取。

## 2. 安全审计（2027-01-02，standard）

| 检查 | 实测 / 证据 | 结论 |
|:--|:--|:--|
| 告警扫描 | `gh api repos/dependfix/dependfix/{dependabot,code-scanning,secret-scanning}/alerts?state=open`：Dependabot open 0 / dismissed 0；Code Scanning open 0 / dismissed 0；Secret Scanning open 0（只读查询 2027-01-02 12:00Z 前后） | 干净 |
| 依赖审计 | `pnpm audit --prod --audit-level=moderate --ignore-registry-errors --registry=https://registry.npmjs.org` → `No known vulnerabilities found`；全量 `pnpm audit --audit-level=moderate ...` → `No known vulnerabilities found` | 无已知漏洞 |
| 发布安全门禁 | `GH_PAT=<token> GITHUB_REPOSITORY=dependfix/dependfix pnpm run check:release-security` → **PASS**（采集时点 `2027-01-02T12:00:41.140Z`；open + dismissed：critical 0 / high 0（豁免 0）/ moderate 0 / low 0 / 无法判定 0）；WARN：stale 豁免 `GHSA-fc5q-39xc-vjpf`（picomatch <=4.0.7） | PASS（1 既有 warning） |
| 豁免有效性 | `npm view picomatch version dist-tags --json` → `4.0.7` / latest `4.0.7`（4.0.8 未发布）；`.github/release-security-exemptions.json` 与 `pnpm-workspace.yaml` `audit.ignore` 一致且仅该条；未修改任何豁免 | stale 条件未解除，保留既有豁免与追踪 |
| 审计节奏 / UI 发布门禁 | `check:audit-cadence` OK（lastAudit=2027-01-02 / nextAudit=2027-01-09 / 台账 14 条）；`check:release-audit` OK（命中 2027-01-02 UI 记录，tag v2.1.0） | 本次到期检查完成；台账已追加本次 security / ui 两条记录，复跑 OK |
| 最近变更安全复核（`v2.1.0..d38b0b68`，104 commits / 219 files） | 抽查新增/修改安全敏感面：`dependfix gate` 只读（无修复/PR/dismiss/写 API，release 默认不切 repo-v1；`gate/action.yml` 与模板仅 `contents: read` + `security-events: read`，发布写权限独立 job + `needs`）；豁免读取 v0.2/patrol 路径有 256KB 上限、路径白名单、原型链风险键过滤、symlink / `O_NOFOLLOW` / 同 fd 读取、fail-closed；新增 `alerts` 查询 `disposition` 使用 TypeORM 参数绑定；migration `4000000000000-AddScanResultWaiverColumns` 仅 additive 列 + 索引并登记进 `createDataSourceOptions().migrations`，重复执行幂等；通知豁免抑制仅 `report/enforce` 生效、`off/未知` fail-closed 不隐藏告警，test-only observe 非豁免且始终展示；既有批次 Review Gate（`artifacts/review-gate/2026-12-31-*`、`2027-01-02-*`）均 Pass；工作流权限复核无新增写权限面 | 无新增 blocker |
| 密钥 / 脱敏 / XSS | 对 `v2.1.0..HEAD` 及 tracked 源码（排除测试/文档/lockfile）扫描 token/PEM 模式：仅命中 `packages/engine/src/auth/app-provider.ts` 注释示例 `-----BEGIN RSA PRIVATE KEY-----`（既有文档注释）；diff 中 `ghp_...` 仅单测非法输入样例；无真实凭据、无 `.env` 入库；diff 未新增 `v-html` / `innerHTML` / `dangerouslyUseHTMLString`；gate/patrol 报告与错误对 token 做 redaction / 不落盘（单测覆盖） | 无泄露证据 |
| 运行面周检 | `pnpm run check:runtime-surface` → exit 2 `UNKNOWN`：本机 Docker 拉取 `caomeiyouren/dependfix:latest` 被镜像源 403 拒绝，未取得容器清单（不得记为 PASS） | 外部环境未知，非本批阻断（独立周检 workflow 负责） |

### 安全 Findings

- **Blockers**：无。
- **Warnings（既有，未放宽）**：`GHSA-fc5q-39xc-vjpf`（picomatch <=4.0.7）为既有发布豁免 stale warning；4.0.8 仍未发布，按复核条件保留。
- **Suggest / 后续**：运行面周检需在可拉取镜像的环境复验；alerts 查询 `disposition` 单测已覆盖参数化（`index.get.test.ts`），可继续沿用现有 DB 参数绑定约定；新增 v0.2 豁免与 gate 的残余边界见各实现记录（默认 release 未切台账、enforce 未开放）。

## 3. UI 审计（2027-01-02，standard）

- **审查对象**：`apps/platform` 自 `v2.1.0` 起的 UI 改动（`alerts.vue` 新增「豁免 / 观察」列与详情、`alert-run-sidebar.vue` 豁免 / 观察卡片、`run-detail-dialog.vue` 列与详情、`waiver-view.ts` 标签 / 文案、zh-CN / en-US i18n 新增 24 行、视觉基线 `alerts-*` / `run-detail-*` 更新）以及 `caomei-ui` 1.9.2 升级后的回归面。本轮为 `standard` 深度：真实浏览器覆盖亮 / 暗、zh / en、1440 与 390 移动端；未做 `deep` 全 15 视口 × 全页面笛卡尔积。
- **真实浏览器 / 视觉 / 亮暗 / 移动证据**（`artifacts/audits/2027-01-02/`）：
  - 临时审计用例（Playwright，`ui-audit-test.log`）**5 passed**（22.4s）：种子含 waived（长 `waiverId`、mitigated、2027-05-01、reviewDue）与 observed（tests/ 前缀 + `.test.`、observedReason）双条目的报告；覆盖 light/dark × zh/en 1440 及 dark zh 390，验证列表 `已豁免` / `范围外观察` 与 `Waived` / `Observed (out of scope)`、抽屉字段（豁免条目 / 类别 / 到期日 / 复审到期 / 观察依据 / 观察说明）、运行详情弹窗两行 disposition；截图 `ui-waiver-drawer-*.png`、`ui-waiver-run-detail-*.png` 共 10 张。
  - 对比度实测（`ui-audit-results.jsonl`）：light 标签 6.46:1、详情正文 6.87:1；dark 标签 7.63:1、详情正文 5.18:1（均 ≥ 4.5）；暗色下 `html.dark` 生效且卡片 / 标签有实底。
  - 视口 / 溢出：`/alerts` 原始列表在 320 / 390 / 768 / 1024 / 1440 均无页面级横向溢出；390 dark zh 抽屉 `x=39,w=351`、运行详情弹窗 `x=16,w=358`（`window.innerWidth=390`），页面 `scrollWidth===clientWidth`。
  - 视觉回归：`pnpm --filter @dependfix/platform test:visual` **38 passed（1.1m）**，无基线文件改动；`check:ui-guards` OK（无 inline width / `.dark :scope`）。
  - 全量 E2E：`pnpm --filter @dependfix/platform test:e2e` **306 passed / 2 skipped（2.2m）**，含 `alerts-waiver`（zh/en/dark/多视口）、`alerts-sidebar`、`dialog-responsive`、`mobile-nav`、`viewport-units`、`contrast-tokens`、`theme-tokens`、`accessibility-details`、`auth-a11y` 等；环境约束致首轮因 3101 端口被其他项目暂占失败（`e2e-port-conflict.log`），端口释放后完整复跑通过。
- **覆盖矩阵与边界**：覆盖 light/dark × zh/en 1440 + 390 dark zh + 列表 320–1440 无溢出；`axe-core` 未安装（仓库无该依赖，未新增依赖），以既有 `accessibility-details` / `auth-a11y` / 对比度与键盘焦点用例替代，自动 axe 规则扫描未执行；真机移动端与非 Chromium 内核未验证；临时审计用例运行后已删除，未作为永久回归资产保留。
- **caomei-ui 1.9.2 关联**：`§15.23` 已记录本次升级无平台源码改动；本次全量视觉与 E2E 在其上复核通过。

### UI Findings

- **Blockers**：无。
- **Warnings**：无。
- **Suggest（后续）**：可评估将「豁免 / 观察」列与抽屉卡片在 390 移动端 / en 的断言纳入永久 e2e（当前为本次临时审计证据）；后续具备独立 `axe-core` 依赖时补自动 a11y 规则扫描。

## 4. 发布预备（不执行发布）

- **上次发布与差异**：上次 `v2.1.0` / `989ca5e2`（2026-12-26）；`v2.1.0..d38b0b68` 共 **104 commits / 219 files / +23570 −1607**（feat 38 / docs 24 / build 21 / fix 12 / test 7 / style 1 / chore 1），无 `!` / `BREAKING` 提交（`check-breaking-commit --range v2.1.0..HEAD` 与 `check-breaking-review-gate --range` 均通过）。
- **只读版本探测**：`node scripts/create-release-plan.mjs --check` → `has_changes=true`，无 major；`release:plan` + `release:version --dry-run` 推导（未写回、`release-plan.md` 已清理）：
  - `@dependfix/core` 1.5.0 → **1.6.0**（minor，计划）
  - `@dependfix/engine` 2.1.0 → **2.2.0**（minor，计划）
  - `@dependfix/platform` 2.1.0 → **2.2.0**（minor，计划；tag-only，Docker `platform-2.2.0`）
  - `dependfix`（CLI / 根日志锚）2.1.0 → **2.2.0**（minor，计划；GitHub Release `v2.2.0`）
  - `@dependfix/mcp` 2.0.1 → **2.0.2**（patch，依赖传导）
  - `@dependfix/skills` 2.0.0 不变（不发布）
- **发布前置门禁现状**：周回归 Pass（§1）；安全告警门禁 PASS（§2）；`check:release-audit` OK（§2）；`check:audit-cadence` OK；`lint/lint:css/typecheck/test/build/gates:docs` Pass；平台构建通过；`release:preflight` PASS；`verify:changelog` / `--fresh` PASS（当前版本段）。
- **发布所需后续（待用户授权后）**：`release:plan` 人工复核 → `release:version` → `pnpm changelog` 生成新版本段并更新各 CHANGELOG → `verify:changelog --fresh` → 提交 → `release.yml`（`workflow_dispatch` 或周六 schedule）执行安全 / UI 门禁与 `release:publish`；release notes 以根 `CHANGELOG.md` 新版本段为正文，需包含本次核心变更（安全巡查与派发、豁免 v0.2 平台 P1 / report 模式、依赖安全补丁、caomei-ui 1.9.2 等）与发布包矩阵。
- **风险提示 / 处置（2027-01-02 更新，方案 C）**：检查时 `release.yml` 的周六 20:00 Asia/Shanghai 定时发布原仍启用；用户当日先要求本次不发布并临时停用 schedule，随后选择**方案 C**：恢复 `schedule` 并加装 GitHub Environment `release-approval` 人工审批（required reviewers `CaoMeiYouRen`、deployment branches 仅 `master`、无环境 secrets；仅 `schedule` 且存在可发布变更时进入审批，未批准不会进入 `release`；`workflow_dispatch` 不经过审批；详见 [定时发布 Environment 人工审批门](./2027-01-02-release-approval-environment.md) 与 [发布指南](../../guide/release.md#定时发布-environment-人工审批-2027-01-02-方案-c)）。本次未触发 release / tag / `workflow_dispatch`，也未修改版本或 CHANGELOG。

## 5. 落档与残余

- 本记录作为 `audit-ledger.md` 2027-01-02 `security` 与 `ui` 两条 standard pass 的精简摘要证据；原始日志 / 截图 / 结果在 gitignored `artifacts/audits/2027-01-02/`（含 `regression-weekly.log`、`release-security.log`、`audit-prod.log`、`audit-full.log`、`visual.log`、`e2e.log`、`ui-audit-test.log`、`ui-audit-results.jsonl`、10 张截图、`platform-build.log`）。
- **未覆盖 / 残余**：真机移动端与非 Chromium 内核未验证；`axe-core` 未安装；运行面周检本机 `UNKNOWN`（镜像源 403）；全量 E2E / 视觉为本地 Chromium；未执行真实发布 / 镜像构建 / npm 发布；定时发布 schedule 按用户后续方案 C 恢复并加装 Environment 人工审批（见 §4）。
- **发布状态**：**尚未发布**；未打 tag、未触发 release / npm / Docker 发布类 `workflow_dispatch`；等待用户再次授权。
