# Code Scanning v0.2 运行时、release repo-v1 受控路径与迁移准备（2026-12-29）

> **状态**：已在本仓完成实现与只读对账，并随 `b7b7e49c` 推送 `origin/master`（2026-12-30）；未发布 / 未触发 release / 未打 tag / 未重启；**未切换任何生产发布门禁**，默认仍为 `none`（不自动回放 `legacy-release`）；**未修改 momei、rss-impact-server、caomei-auth 等目标仓库**；未实现 `waiverMode=enforce`、未执行实际台账迁移。**2026-12-30 追加**：按用户裁定实现固定内置 test-only observe（范围外观察，非豁免，critical 永不 observe；见 §6）。
>
> **依据**：用户 2026-12-29 授权推进安全门禁规范迁移（v0.2 运行时 + release 受控 repo-v1 + 等价双跑 + 迁移候选 dry-run；不 push）；[v0.2 规范](./2026-12-29-dependfix-waivers-spec-v0.2.md)；[S2 实现记录](./2026-12-29-s2-readonly-gate.md)；[安全规范 §5.9](../../standards/security.md#_5-9-发布前安全告警门禁-dependabot-alerts-code-scanning-2026-10-29-用户决策)。

## 1. 实现映射

| 范围 | 实现落点 | 边界 / 语义 |
|:--|:--|:--|
| v0.2 Code Scanning 豁免运行时 | `packages/engine/src/waivers/validate-v02.ts`、`packages/engine/src/gate/repo-v1-file.ts`、`repo-v1.ts` | `schemaVersion: 2` 混合条目校验；`source=dependabot\|code-scanning`；Code Scanning `ruleId` + `location` 精确匹配（同 rule 不同文件分别登记，`alertNumber` 仅审计）；High 才能匹配，Critical 永不匹配；open 仅 `no-fix`/`mitigated`/`hard-fix`/`accepted-risk`、dismissed 仅 `false-positive`；重复 id 全废；未知字段 / 通配 / 路径穿越 / 超限 / 原型键 fail-closed；无 dismiss / PATCH / 写 API |
| repo-v1 读取兼容 | `packages/engine/src/waivers/read.ts`、`gate/repo-v1-file.ts` | `schemaVersion: 1` 原样委托 v0.1（Dependabot-only，拒绝 Code Scanning 字段），v2 走 v0.2 校验；固定路径 `.github/dependfix-waivers.json`、软链 / 非普通文件 / 256 KiB / 严格 JSON / 原型键整文件 fail-closed；只读 SHA-256 |
| release 受控 repo-v1 路径 | `packages/engine/src/gate/release-auth.ts`、`run.ts`、`types.ts`、`policy.ts`、`markdown.ts`；`packages/cli/src/gate/{args,command}.ts` | 仅 `--profile release --waiver-source repo-v1 --release-repo-v1` 且同时提供 `--release-authorized-by` / `--release-authorized-at` / `--release-authorization-ref` / `--release-audit-record` 时启用；授权元数据校验占位符 / secret / 未来日期，本地授权与审计文档必须是 `workDir` 内真实普通文件（拒软链 / 越界）；缺开关、缺元数据、元数据非法一律 fail-closed；报告记录 `releaseAuthorization`；release 下 repo-v1 统一 `mode=release`（open 仅 `no-fix`/`hard-fix`）；**默认仍 `none`（不自动回放 `legacy-release`），不自动切发布台账** |
| 只读等价双跑对账 | `packages/engine/src/gate/reconcile.ts`、`run.ts`（`runGateReconcile`）；`packages/cli/src/gate/reconcile-{args,command}.ts` | 同一次告警采集分别评估 legacy-release（或 `none` 基线）与 repo-v1；逐条分类等价 / 漏豁免 / 误放行 / 更严格 / 更宽松 / 豁免元数据差异 / 告警缺失或多余，并逐条解释；`decision`、`exitCode`、errors 不一致或告警列表截断时 fail-closed 判定不等价；Markdown / JSON 只读输出，无写 API；`gate-reconcile` 退出码 0 决策等价 / 1 差异或运行错误 / 2 调用或写错误 |
| test-only observe（2026-12-30） | `packages/engine/src/gate/observe.ts`、`policy.ts`、`types.ts`、`markdown.ts`、`reconcile.ts`、`migrate.ts`、`legacy-momei.ts` | 固定内置：Code Scanning 已知非 critical + `tests/` 前缀 / `.test.` / `.spec.` / classifications `test` / `tests` → 范围外 observe；非豁免（不入豁免文件 / `alertsWaived` / 180 天审批）；critical 永不 observe（含 dismissed / 测试路径）；unknown / 无法判定 fail-closed；Dependabot 不变；不可由仓库配置放宽；报告独立 `counts.observedOutOfScope` + `alerts.observed`（rule/location/basis/reason）；`gate-migrate` 跳过测试路径 Code Scanning 条目；`gate-reconcile` 计 `equivalent-observed` |
| 旧台账迁移候选生成（dry-run） | `packages/engine/src/gate/migrate.ts`；`packages/cli/src/gate/migrate-{args,command}.ts` | 只读 `dependfix-release`、`momei-dual` 与 `rss-impact-server-manual`（人工 Markdown 仅 dry-run 提取，不进入 legacy-release）；输出候选 JSON / Markdown 与逐条缺口、owner 确认项；**不写目标仓库、不自动迁移、不代填 owner / approvedBy / 审批日期**（候选 `readyForManualReview=false`）；拒绝输出路径覆盖源台账 / 重复输出；台账缺失 / 非法 / critical 行 fail-closed（人工表 critical 行跳过并警告） |
| 文档 / 治理同步 | 本记录、v0.2 规范状态、`docs/standards/security.md §5.9`、`docs/plan/backlog.md`、`docs/plan/todo.md`、治理索引与镜像清单 | 未修改 `AGENTS.md`；未扩大无关规范 |

## 2. 试点仓只读快照与双跑对账（2026-12-29）

快照来源：`gh api` 只读（未读取 `.env` / 未打印 token；未修改任何目标仓库；本地快照位于 `artifacts/` 外的临时目录，报告输出 `artifacts/gate-migration/2026-12-29/` 为 gitignored 本地报告）。

| 仓库 | 快照 commit | 告警快照 | legacy 侧 | repo-v1 侧 | 对账结论 |
|:--|:--|:--|:--|:--|:--|
| **CaoMeiYouRen/momei** | `6d8641a6`（2026-12-29） | Dependabot open 6 / dismissed 0；Code Scanning open 0 / dismissed 5（#43 high `js/bad-tag-filter` + #39–#42 测试路径 high） | `momei-dual`：`pass`/exit 0；`alertsWaived=3`、`observedAlerts=4`、`effectiveUnfixed=0`；`unusedWaiverEntries=5` | repo-v1 文件未迁移（缺失）→ `block`/exit 1；`alertsWaived=0`、`effectiveUnfixed=7` | 11 条告警：等价 4；**漏豁免 3**（domutils #319/#320 与 momei #43 仅存在于旧台账，repo-v1 未迁移）；**更严格 4**（#39–#42 旧门禁测试路径 observe，v0.2 不自动承接）；误放行 0 / 更宽松 0；决策不等价（`pass` vs `block`），符合迁移前预期（**2026-12-30 内置 test-only observe 后重跑：observed 4 计等价 `equivalent-observed`、更严格 0，漏豁免 3 仍因 repo-v1 未迁移；见 §6**） |
| **CaoMeiYouRen/rss-impact-server** | `b997572c`（2026-12-26） | Dependabot open 6 / dismissed 0（high domutils #370/#371）；Code Scanning open 0 / dismissed 1（#9 `js/request-forgery` **critical** dismissed） | 人工 Markdown 无法用 `legacy-release` 机器回放 → 以 `none` 基线 `block`/exit 1；`effectiveUnfixed=3` | repo-v1 文件缺失 → `block`/exit 1；`effectiveUnfixed=3` | 7 条告警逐条等价（两边均无豁免），`equivalentDecision=true` **仅表示 none 基线与未迁移 repo-v1 均为阻断，不代表人工台账已等价**；人工台账 2 条 High domutils 需 owner 迁移确认；Critical #9 永不豁免，发布仍阻断，须修复 / 复扫 / 下线 |
| **dependfix 本仓（可选）** | `00a27489`（2026-12-29） | Dependabot open 0 / dismissed 0；Code Scanning open 1 / dismissed 0（#34 high `js/polynomial-redos`，`packages/engine/src/gate/fetch.ts`） | `dependfix-release`：`block`/exit 1；唯一台账 picomatch `no-fix` 当前未命中（unused 1） | repo-v1 文件缺失 → `block`/exit 1 | 1 条 high 告警两侧均阻断；诊断仅台账健康度差异（legacy valid/unused=1 vs repo-v1=0）；**发现本仓 open high #34 当前无台账豁免，发布前须修复或按 §5.9 审批登记（本轮不代改；2026-12-30 已本地线性扫描修复，见 §5）** |

## 3. 迁移候选与缺口（dry-run）

| 仓库 / 旧格式 | 候选数 | 主要缺口 / owner 确认项 |
|:--|:--|:--|
| momei / `momei-dual` | 9（8 条 Dependabot allowlist + 1 条 Code Scanning exception #43） | 所有候选缺 `owner` / `approvedBy` / `approvedAt`；allowlist 未结构化 `ecosystem` / `scope` / `category` / `manifestPath` / `installedVersion`，`approvedPaths` 不能映射到恒不命中的 `dependencyPath`，`compensatingControls` 需按 runtime 补齐；1 条 low severity（deepmerge）不满足 v0.2 仅 High 可登记；#43 需确认 `ruleId`+`location` 精确匹配与 `reviewBy`/`expiresAt`；旧 reason（161 字符）含 `>` 字符（`--!>`）不符合纯文本约束，需 owner 改写后重填 |
| rss-impact-server / `rss-impact-server-manual` | 2（High domutils `GHSA-42h4-gpjh-8xhf` + `GHSA-67qx-9g9r-35qr`，均 2027-03-31 reviewBy） | 需 owner 确认 `ecosystem` / `scope` / `manifestPath` / `category`（release 仅接受 open `no-fix`/`hard-fix`；`mitigated` 仅 preview）与 180 天审批窗口；`reason` 须从人工表缓解措施 / 残余风险提炼；`compensatingControls` 需补齐；ticket 暂指向旧人工台账自身需确认；Critical #9 不在候选内且不可豁免 |
| dependfix / `dependfix-release` | 1（picomatch `GHSA-fc5q-39xc-vjpf`） | 旧 `target` 含版本范围，`package`/`advisory` 仅先按旧 id 推测；缺 `ecosystem` / `scope` / `manifestPath` / `compensatingControls` / `reviewBy` / `expiresAt` / `owner` / 审批；旧 `review` 文本保留在 owner 确认项 |

本地报告：`artifacts/gate-migration/2026-12-29/{momei,rss-impact-server,dependfix}-{reconcile,candidates}.{json,md}`（gitignored，未提交；只读生成，无目标仓写入）。

## 4. 验证与独立 Review Gate

- 定向测试：engine gate 12 文件 / 69 tests；CLI gate + runner 5 文件 / 69 tests；新增 v0.2 校验 / 匹配（含 caomei-auth #20、momei #43 形态与负例）、release 受控授权、双跑对账（含 error/pass 不对称、截断 fail-closed）、迁移候选（三种格式 + 非法 fail-closed）测试。
- 提交前质量门：`pnpm run lint:check` / `pnpm run typecheck` / `pnpm run build` / `pnpm test` / 文档门禁 `pnpm gates:docs`（最终结果见回执）。
- 独立 Review Gate（每批独立 artifact，均 Pass；含安全角度）：
  - `artifacts/review-gate/2026-12-29-v02-batch1a-validate.md`
  - `artifacts/review-gate/2026-12-29-v02-batch1b-runtime.md`
  - `artifacts/review-gate/2026-12-29-v02-batch2-release-repov1.md`
  - `artifacts/review-gate/2026-12-29-v02-batch3a-reconcile-engine.md`（R1 Reject → 修复 error/pass 不对称 blocker → R2 Pass）
  - `artifacts/review-gate/2026-12-29-v02-batch3b-reconcile-cli.md`
  - `artifacts/review-gate/2026-12-29-v02-batch4a-migrate-engine.md`（warning 修复后复核 Pass）
  - `artifacts/review-gate/2026-12-29-v02-batch4b-migrate-cli.md`
- 代码提交（已随 `b7b7e49c` 推送 `origin/master`）：`c873d573`（v0.2 校验与匹配）、`a634ea90`（release 受控 repo-v1）、`f7d353bb`（双跑对账引擎）、`5751b7ae`（gate-reconcile CLI）、`c9e00204`（迁移候选引擎）、`3f62435a`（gate-migrate CLI）；文档提交随本批落档（回执记录 SHA）。

## 5. 残余与待授权项

- **release 切换 repo-v1**：默认仍未切换；按仓切换需项目所有者另行授权 + 逐仓迁移 PR（owner 补全字段并复审）+ 迁移后等价双跑通过 + 审批 / 审计记录；本轮仅提供受控路径与只读验证工具。
- **逐仓旧台账迁移**：momei / rss-impact-server / caomei-auth #20 / dependfix 本仓等均未迁移；需逐仓 owner 确认，禁止静默迁移；momei 测试路径 observe 已由固定内置 test-only observe 承接（2026-12-30 用户裁定；非豁免）。
- **dependfix 本仓 open high #34**：`packages/engine/src/gate/fetch.ts` Code Scanning `js/polynomial-redos`；已于 2026-12-30 线性扫描修复（`stripTrailingSlashes`，保持原语义，补差分 fuzz / 100KB 耗时测试），并随 `5fc6d68b` / `b7b7e49c` 推送 `origin/master`；Code Scanning 复扫关闭待平台回执核验（不 dismiss）。
- **rss-impact-server Critical #9**：`js/request-forgery` dismissed critical，永不豁免；须修复 / 复扫 / 下线，人工 Markdown 台账不覆盖。
- **`waiverMode=enforce`**：未授权未实现；pipeline 默认仍 `off`。
- **推送 / 发布 / 模板生效**：提交已随 `b7b7e49c` 推送 `origin/master`（2026-12-30）；未发布 / release / tag / workflow_dispatch；`gate/templates/*` 钉定动作提交 SHA 已进入远端，如需改 tag 另行授权。
- **真实 API 直连 / Action 实跑**：试点通过 `gh api` 只读快照注入引擎回放，未读取 `.env` / 未打印 token；未执行真实 Action 端到端。

## 6. 2026-12-30 追加：固定内置 test-only observe（范围外观察）

- **用户裁定**：momei Code Scanning #39–#42 保持 observe 语义（test-only 范围外、仅观察、不算豁免、无需修代码）；据此在 v0.2 实现固定内置 test-only observe，使迁移双跑不再把这 4 条计为阻断。
- **规则定义**：仅 Code Scanning 来源；严重级为已知非 critical（`high` / `medium` / `low`）；`location` 位于 `tests/` 前缀、含 `.test.` / `.spec.`（大小写不敏感），或 `classifications` 含 `test` / `tests` → 归类 observe（`basis` / `reason` 记录判定依据；实现 `packages/engine/src/gate/observe.ts`）。`critical` 永不 observe（测试路径 / dismissed / 旧台账误标均仍阻断）；`unknown` 严重级与无法判定路径/分类 fail-closed 不 observe；Dependabot 不变；规则固定内置，不可由 `.github/dependfix.yml` / 豁免文件 / env 开启或放宽。
- **非豁免语义**：不写入 `.github/dependfix-waivers.json`、不计入 `alertsWaived` / 豁免条目 / 180 天审批、不改变告警状态；报告以 `counts.observedOutOfScope` 与 `alerts.observed`（`ruleId` / `locationPath` / `observedBasis` / `observedReason`）独立披露，JSON / Markdown / Step Summary 同步。
- **对账与迁移**：`gate-reconcile` 新增 `equivalent-observed` 与 `equivalentObserved` 指标；`gate-migrate` 跳过旧台账测试路径 Code Scanning 条目并输出 warning（不生成候选/缺口）。
- **momei 快照重跑（2026-12-29 快照 `6d8641a6`，2026-12-30 代码）**：legacy `momei-dual` pass/exit0 vs repo-v1 缺失 block/exit1；11 条告警 `equivalentAlerts=8`（其中 `equivalentObserved=4`：#39–#42 双侧范围外 observe）、`stricterInRepoV1=0`、`missingInRepoV1=3`（domutils #319/#320 + #43 仍待迁移 repo-v1 文件）、误放行 0 / 更宽松 0；`observedOutOfScope=4`（legacy 与 repo-v1 双侧一致）。momei 候选 dry-run 仍 9 条（旧 exceptions 台账本无 #39–#42；如旧台账出现测试路径 Code Scanning 条目将被跳过并 warning）。本地报告重生成于 `artifacts/gate-migration/2026-12-29/`（gitignored）。
- **验证**：独立 Review Gate 与质量门证据见回执与 `artifacts/review-gate/`。
