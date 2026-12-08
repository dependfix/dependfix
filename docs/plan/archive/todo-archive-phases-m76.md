# M76 验证链兼容与安全债收口（2026-12-07 立项 / 2026-12-08 归档）

> **归档**：2026-12-08（用户指令「开始归档」）。阶段正文自 `todo.md` 迁出；相对链接按 `archive/` 目录重算（`../design` → `../../design`）。
>
> **阶段定位**：消除「审计代理 × HTTP mock 测试面」导致的验证链假红，闭合 minimatch 安全债，收敛测试 flake 与运行详情可观测性残余，并清理文档门禁尾部盲区。
>
> **收口结论**：5 原子全部闭环。阶段窗口 `cc428566^..e73be53c` 实测 20 commits / 79 files / +1132 −247（3 前置修复 + 2 规划 + 12 实现 + 3 计划记录 = 20）。推送后 Test / CodeQL ×2 / VitePress / Docker / TODO 全绿；M76.1 AC4 由 dispatch run `48077584094` 取证（env 生效、无 Nock 假红、报告含 `networkAuditExemptHosts`）。
>
> **审计终态**：M76.1 deep R1 Reject → R2 Pass；M76.2 deep Pass；M76.3 standard R1 Reject → R2 Pass；M76.4 deep Pass（4 warning 全收口）；M76.5 standard R1 Reject → R2 内容 Pass → R3 提交计划 Pass。
>
> **残余**：`abort.test.ts` 全量偶发 1 次（未复现，恢复条件见 [testing.md](../../standards/testing.md#_6-18-e2e-列表行定位与-flake-定性口径-2026-12-08)）；`batch.e2e` 等仍依赖「新仓库排最前」的用例属列表行定位同根因族；平台 provider log 脱敏与 CI 真跑未在本阶段覆盖（既有边界）。

## 当前阶段：M76 验证链兼容与安全债收口（2026-12-07 用户确认立项）

> **目标**：消除「审计代理 × HTTP mock 测试面」导致的验证链假红，闭合 minimatch 安全债，收敛测试 flake 与运行详情可观测性残余，并清理文档门禁尾部盲区。
>
> **来源**：2026-12-07 自仓 Security Auto Fix 根因取证（`NODE_USE_ENV_PROXY` × nock，12-05 / 12-07 跳过 PR）；Dependabot 现存 3 条 minimatch 告警；backlog 测试 flake 观察项、M62 / M59 残余与 `check:orphan-ids` / 外链盲区登记。用户同日选定方案 A（5 原子）。设计与决策见 [M76 设计稿](../../design/governance/verification-compat-security-debt-m76.md)。
>
> **§3.4 交叉核验（2026-12-07 实测）**：
> ① 归档扫描：`rg -l "nock|审计代理|minimatch|AC[0-9]|Command OOM|migrations-registry" docs/plan/archive docs/plan/todo-archive.md` 仅命中历史记录与未闭环说明，无同题实现提交；
> ② git log：`egress-audit.ts` 最近 `49fdb3ac` / `d486b7ba` / `f9bcf5eb`；`check-orphan-ids.mjs` 最近 `b470f88b`；`repo-history-dialog.vue` 最近 `54c92f21`；`sandbox-executor.ts` 最近 `fd833a08`——均非同题；
> ③ 代码 anchor：`egress-audit.ts:110` 只读 `process.env.NO_PROXY || process.env.no_proxy`，`DEPENDFIX_AUDIT_NO_PROXY` 在代码 / workflow 0 命中（规划文档除外）；`check-orphan-ids.mjs:78` 的 `PLANNING_ID_RE` 不含 `AC\d`；`repo-history-dialog.vue` 的 `resource` / `oom` 0 命中；`sandbox-executor.ts:664` 的 125 分支返回无 `logsJson`；`pnpm-workspace.yaml:93` / `:100` 为 minimatch 两条豁免；锁内 `minimatch@10.2.6` / `11.0.9` 仍在；
> ④ 决策前提：D1–D7 见 [设计稿 §3](../../design/governance/verification-compat-security-debt-m76.md#_3-设计决策)；
> ⑤ backlog 同步：候选池 3 条不变（Axiom / en-US 镜像 / major tag 均不纳入）；M75.5 与发布构建复用继续留延期项；M62 展示残余、沙箱日志、vitest / e2e flake、AC\d 与外链盲区登记 M76 承接标记。
>
> **容量基线（逐原子交付物求和，规划轮估算；执行期以 `git diff --shortstat` 校准）**：阶段合计 11-20 commits / 38-52 files / 860-1550 行。逐原子：M76.1 3-5 commits / 15-17 files / 350-550 行；M76.2 1-2 / 2-5 / 80-180；M76.3 2-4 / 4-8 / 120-260；M76.4 2-4 / 5-9 / 160-300；M76.5 3-5 / 12-13 / 150-260。**类型（按主类型计数）**：🛠️2（M76.1 / M76.3）+ 🔒1（M76.2）+ 🎨1（M76.4）+ 📚1（M76.5）。**类型平衡说明**：用户选定方案 A 为债务 / 可靠性驱动，UX 仅 1（低于 §1.1 的 UX ≥2 建议值），缺口由 M76.4 运行详情可观测性承担；后续阶段再补 UX 面。
>
> **用户可达性判定（规划规范 §2.6）**：M76.4 为平台 UI 可达（运行详情 / 报告展示）；M76.1 为操作者 / CI 可达（配置面与报告字段）；M76.2 / M76.3 / M76.5 为运维与治理面（用户不可直接感知）。
>
> **执行顺序**：M76.1 → M76.2 → M76.3 → M76.4 → M76.5（验证链兼容先行；M76.2 可与 M76.1 并行评估但不同批提交；文档门禁最后避免规则漂移）。
>
> **D 阶段决策点**（条目已给默认值，D 阶段确认或调整并留痕）：D1 `DEPENDFIX_AUDIT_NO_PROXY` 仅合入 `NO_PROXY`，不扩 allowlist；D2 报告新增 `networkAuditExemptHosts`；D3 自仓 workflow 改用新 env 并保留回退；D4 minimatch 先 11.x、`readdir-glob@4` 实验失败即保留豁免；D5 flake 修复优先、不可复现则隔离并写恢复条件；D6 OOM 复用既有字段、沙箱补诊断行；D7 `AC\d` 正则扩展 + 仅治理 `docs/` 内相对外链。
>
> **前置 / 风险**：M76.1 的 no-proxy 面可能被误用为绕过审计 → 仅操作者级、报告披露、非白名单 host 仍 502；M76.2 的 `readdir-glob@4` 可能破坏 archiver → 实验分支 + 构建 / 打包取证；M76.3 flake 可能不可复现 → 保留证据并隔离；M76.4 视觉基线可能连带变化 → 只重建受影响页；M76.5 正则扩展误伤 → 先负例再清存量。

### 进度总览

| 大条目 | 小条目 | 状态 | 提交 | 审计 | 容量 |
|:--|:--|:--|:--|:--|:--|
| M76.1 审计代理与 HTTP mock 兼容 | — | ✅ 已闭环（AC4 已取证） | 5cc1155b / d72b6e49 / c6f1cb50 | deep R1 Reject → R2 Pass（条件放行） | 3 commits / 28 files / +361 −52 |
| M76.2 minimatch 安全面收口 | — | ✅ 已闭环 | 51e6cc5f | deep R2 Pass | 1 commit / 4 files / +26 −55 |
| M76.3 测试稳定性收口 | — | ✅ 已闭环 | 76c8829e | standard R1 Reject → R2 Pass | 1 commit / 5 files / +68 −33 |
| M76.4 运行详情残余可观测性 | — | ✅ 已闭环 | 80a1d53e / 648a020a / fe4464f7 | deep Pass（warning 已收口） | 3 commits / 12 files / +237 −35 |
| M76.5 文档门禁尾部 | — | ✅ 已闭环 | 61296650 / 59d4cbdd / 0bb39b1a / 6ead5c6e | standard R1 Reject → R2 内容 Pass（B03 已按实际提交收口） | 4 commits / 30 files / +181 −55 |

> 状态 / 提交 / 审计由执行与归档批次回填；容量为规划轮估算。

**执行记录（2026-12-08）**：

- M76.1：`DEPENDFIX_AUDIT_NO_PROXY` 操作者级豁免（host 校验 / NO_PROXY 合并 / 沙箱 buildSpec 转发 / 报告 `networkAuditExemptHosts` / workflow 接线 / 契约与配置文档）+ 集成用例；A 阶段 deep R1 Reject（dogfood 测试不免疫、compose 未转发）→ R2 Pass（条件放行）。AC4 取证：workflow_dispatch run `48077584094`（head `5e33c978`）success——日志显示 `DEPENDFIX_AUDIT_NO_PROXY` 生效、无 Nock 假红、exitCode 0；报告 JSON `networkAuditExemptHosts` 为 2 项（`api.github.com` / `idp.example.com`）且 Markdown 渲染 Egress Audit。
- M76.2：`overrides.minimatch@11: ^11.0.10` + `overrides.readdir-glob: ^4.0.0`；锁内 11.0.9 / 10.2.6 消失，两条 `audit.ignore` 移除，`security:audit-deps` 转 clean；install / 全量 test / typecheck / packages build / platform build 全绿。
- M76.5：`PLANNING_ID_RE` 扩展 `AC\d{1,3}`（含负例与区间边界）+ 存量 14 个编号清零；新增 `guide-external-links` 门禁（指南 16 个 md）+ 14 处站外链接改 GitHub 绝对 URL；A 阶段 standard R1 Reject（规则清单三处八类、backlog 未整段收口）→ R2 内容 Pass（B03 提交计划待收口）→ R3 Pass；checklist 检查点行随 `76c8829e` 提交（`testing.md §6.18` 行属 M76.3），M76.5 计数 30 不含该共享 hunk。
- M76.3：迁移 / auth-flow / e2e 三类 flake 定性——迁移 10 轮隔离 + 24 进程并发、auth-flow 10 轮隔离 + 8 进程并发均未复现；scan-config / repos-crud 定位为客户端分页 + `createdAt` 秒级并列导致新建仓库行跨页，新增 `findRepoRow`（列表搜索）替换等待，`--repeat-each=3 --workers=1` 66 passed、全量 e2e 284 passed / 2 skipped；观察记录已落 `testing.md §6.18`。
- M76.4：`repo-history-dialog` 复用 `useRunOom` 展示内存上限 / 峰值 / 命令级与运行级 OOM（`/scans?run=` 与 report 同源）；`## Command OOM` 增 `Pre-existing` 列；沙箱 125 / 无显式结果分支统一 `sandboxFailureResult` 诊断行（退出码 / 阶段 / 镜像 + 空输出合成日志）；e2e 正 / 负成对用例（含「无数据不渲染」）+ `scans-run-detail-light.png` 基线重建（仅该张，连跑两遍 32 passed）。

### M76.1 审计代理与 HTTP mock 兼容（P1 🛠️）

- **目标**：目标仓库使用 nock 等 HTTP mock 时，验证链不再因审计代理假红；操作者可声明 no-proxy 域，报告披露实际豁免面。
- **优先级**：P1（验证链是交付正确性前置；2026-12-07 自仓实证）。
- **范围**：`packages/engine/src/runners/egress-audit.ts` / `env-hardening.ts`（env 解析与合并）、`packages/core/src/report/types.ts` / `run-summary.ts` / `markdown-generator.ts`（字段与报告）、`.github/workflows/security-auto-fix.yml`（自仓接线）、`docs/standards/security.md §5.3.1`、`docs/design/modules/dependency-fixer-records.md §12.9`、`docs/guide/contract-freeze.md`（§4 env 清单 / §5 报告字段）、`docs/design/modules/data-model.md`（`RunResult` 字段定义）、`apps/platform/server/services/executor/sandbox-executor.ts` 与 `sandbox-executor.test.ts`（`buildSpec` env 转发）、`docs/guide/configuration.md` 与 `docs/i18n/en-US/guide/configuration.md`（`DEPENDFIX_AUDIT_NO_PROXY` 行）、定向单测。
- **验收标准**：
  - AC1：`DEPENDFIX_AUDIT_NO_PROXY`（逗号分隔、host 校验、空值 / 通配 / URL 拒绝）在父环境无代理时合入 `NO_PROXY` / `no_proxy`；非豁免 host 仍 502 并记违规。
  - AC2：`RunResult` / `summary` / Markdown 报告输出 `networkAuditExemptHosts`；未设置时字段省略、空数组不渲染、Markdown 不渲染空段；注入状态仍为 `injected`。
  - AC3：走 `verification-runner.ts` / `process-control.ts` 的注入路径做集成用例（子进程 env 含 `NO_PROXY` / `no_proxy` 且命中豁免 host）；未设置该 env 时行为与现状一致。
  - AC4：自仓 workflow 改用新 env 后 `check:verify-chain` 通过；推送后记录一次 schedule / dispatch run id 且结论 success、基线不再假红，作为最终证据；保留回退到 step `no_proxy` 的说明。
  - AC5：`check:contract-freeze`（`report-run-result` / `config-env`）通过，`gates:docs` 无新增阻断；`data-model.md` 字段定义同步。
  - AC6：平台 sandbox `buildSpec` 在非 report-only 分支转发 `DEPENDFIX_AUDIT_NO_PROXY`；host 校验 / 裁剪复用 engine 的单一实现（导出 helper，避免平台再写一套），report-only 不含；`sandbox-executor.test.ts` 断言容器 spec env。
- **不做什么**：不关闭审计代理、不扩默认 allowlist、不做目标仓库自声明 no-proxy、不把命令输出 URL 当豁免依据、不做平台 UI（字段留待后续）。
- **依赖**：D1 / D2 / D3；[设计稿 §3](../../design/governance/verification-compat-security-debt-m76.md#_3-设计决策)；`contract-freeze.md` 与 `configuration.md` 冻结面；§12.9 既有冲突面记录。
- **交付物**：3-5 commits / 15-17 files / 350-550 行，按独立验收拆三批——① env 合并 + `egress-audit.test.ts` + `verification-runner.test.ts` + `configuration.md` zh/en + `contract-freeze` config-env + `sandbox-executor` 转发与 spec 用例（8-10 files；AC1 / AC3 / AC6 / AC5）；② 报告字段 + `contract-freeze` report-run-result + `data-model.md` + Markdown + 单测（5-6 files；AC2 / AC5）；③ 自仓 workflow 接线 + 文档 + run 证据（3-4 files；AC4）。
- **风险与缓解**：豁免面被滥用 → 仅操作者级 + 报告披露；大小写 / host 校验错误 → 正负例；自仓接线失败 → 保留 step `no_proxy` 回退并先跑定向；`security.md` 已 24,938 字符（>24k 预警）→ 新增内容控制在该节内并评估下一次规范压缩，不调阈值。

### M76.2 minimatch 安全面收口（P1 🔒）

- **目标**：闭合 `#136`（11.0.9 → 11.0.10）；评估 `readdir-glob@4` 覆盖以闭合 `#135` / `#127` 并移除对应 `audit.ignore`。
- **优先级**：P1（现存安全告警；发布门禁虽不阻断 moderate / low，但属未清债务）。
- **范围**：`pnpm-workspace.yaml`（overrides / audit.ignore）、`pnpm-lock.yaml`、`docs/standards/security.md §5.7` 与 `docs/plan/backlog.md` 豁免记录、依赖证据（install / audit / build / test / platform build）。
- **验收标准**：
  - AC1：`minimatch@11` 覆盖生效，锁内 11.0.9 消失；`#136` 关闭。
  - AC2：`readdir-glob@4` 实验：install / build / 全量 test / `apps/platform` build 全绿且 nitro 打包无异常；成功则移除两条 `audit.ignore` 并确认 `#135` / `#127` 关闭。
  - AC3：`security:audit-deps` exit 0，无新增豁免；失败路径保留原豁免并写明复核条件。
- **不做什么**：不强制升级其他 v3 / v5 consumers；不新增 high 豁免台账条目；不改审计门禁阈值。
- **依赖**：D4；`readdir-glob@4.0.0` 已发布；`archiver@8` 仍声明 `^3.0.0`；[设计稿 §1.2](../../design/governance/verification-compat-security-debt-m76.md#_1-2-依赖安全面)。
- **交付物**：1-2 commits / 2-5 files / 80-180 行——① `minimatch@11` override + 锁（`pnpm-workspace.yaml` / `pnpm-lock.yaml`）；② `readdir-glob@4` 实验与豁免记录（同两文件 + `security.md §5.7` / `backlog.md`）；③ 审计 / 构建证据。
- **风险与缓解**：`readdir-glob@4` API / 行为差异 → 实验分支 + 打包取证；覆盖导致 archiver 运行时异常 → 保留 3.x 并只做 11.x 覆盖；锁文件冲突 → 与 M76.1 不同批提交。

### M76.3 测试稳定性收口（P2 🛠️）

- **目标**：对全量并发下的迁移测试偶发失败、auth-flow 超时与 e2e 等待超时逐一定性；能修则修，不能复现则隔离并写恢复条件。
- **优先级**：P2（影响验证可信度，但不直接阻断交付）。
- **范围**：`apps/platform/server/database/migrations/migrations-registry.test.ts`、`packages/engine/src/auth/auth-flow.test.ts`、`apps/platform/tests/e2e/scan-config.e2e.test.ts` / `repos-crud.e2e.test.ts`、必要的测试夹具 / 超时配置、`docs/standards/testing.md` 观察记录。
- **验收标准**：
  - AC1：迁移测试在全量并发下连续多轮通过，或给出并发隔离根因与修复；证据落运行日志。
  - AC2：auth-flow 超时与 e2e 等待超时各自给出「修复 / 隔离 / 未复现」结论与恢复条件；不得静默 skip。
  - AC3：`pnpm test` 与受影响 e2e 定向跑通过；不降低现有超时阈值掩盖问题。
- **不做什么**：不为绿而放宽断言 / 阈值；不重写测试框架；不把偶发失败记为已修复。
- **依赖**：D5；2026-12-07 迁移失败样本；backlog `全量 vitest 偶发失败`、`平台 e2e 偶发等待超时`、M66 auth-flow 残余。
- **交付物**：2-4 commits / 4-8 files / 120-260 行——① 迁移测试并发修复 / 隔离（`migrations-registry.test.ts` + 夹具）；② auth-flow 与 e2e 等待（`auth-flow.test.ts` / `scan-config.e2e.test.ts` / `repos-crud.e2e.test.ts`）；③ 观察记录（`testing.md`）。
- **风险与缓解**：flake 不可复现 → 记录证据与观察条件，不猜根因；隔离可能掩盖回归 → 隔离项加入固定复跑入口。

### M76.4 运行详情残余可观测性（P2 🎨）

- **目标**：单 run 详情展示资源 / OOM；`## Command OOM` 区分 `preExisting`；沙箱 125 / 空回传输出诊断行，避免「无执行日志」不可归因。
- **优先级**：P2（离线复盘与用户排障体验）。
- **范围**：`apps/platform/app/components/repo-history-dialog.vue`、`packages/core/src/report/markdown-generator.ts`、`apps/platform/server/services/executor/sandbox-executor.ts`、对应单测 / e2e / 视觉基线。
- **验收标准**：
  - AC1：详情在运行详情入口（`/scans` 单 run / 仓库历史）展示命令级资源 / OOM 字段，与 summary 口径一致；按既有权限可见性（viewer 只读）验证，无数据时不渲染空块。
  - AC2：`## Command OOM` 对 `preExisting` 动作给出区分标识，不改变失败率与错误类别；JSON 字段语义明确区分「省略 / 空数组」，Markdown 空段不渲染。
  - AC3：沙箱 125 / 无显式结果分支落诊断行（退出码 / 阶段 / 镜像引用），空日志不再是唯一信息。
  - AC4：受影响页视觉基线逐张归因；e2e / 单测通过。
- **不做什么**：不新增错误类别；不改运行终态判定；不重做详情页布局；不追求全量历史 run 回填。
- **依赖**：D6；M62 展示残余、M59 沙箱日志残余；`repo-history-dialog.vue` 当前无 `resource` / `oom` 字段。
- **交付物**：2-4 commits / 5-9 files / 160-300 行——① 详情资源 / OOM（`repo-history-dialog.vue` + e2e）；② 报告分段（`markdown-generator.ts` + 单测）；③ 沙箱诊断行（`sandbox-executor.ts` + 单测）；④ 视觉基线（受影响页）。
- **风险与缓解**：详情字段口径与 summary 分叉 → 同一数据源；视觉基线连带变化 → 只重建受影响页；诊断行泄露敏感信息 → 复用 `sanitizeErrorMessage`。

### M76.5 文档门禁尾部（P3 📚）

- **目标**：`check:orphan-ids` 覆盖 `AC\d` 并清理存量；治理 `check:docs` 对 `docs/` 内外链的盲区。
- **优先级**：P3（治理债务，不阻断交付）。
- **范围**：`scripts/check-orphan-ids.mjs` / `scripts/check-orphan-ids.test.mjs`；9 个文件的 `AC[0-9]` 存量（生产：`pr-check-logs/index.ts`、`api-keys.vue`、`repos/[id].ts`、`repos/index.ts`；测试：`batch.e2e.test.ts`、`pr-check-logs/index.test.ts`、`action-status-monitor.test.ts`、`repos/[id].test.ts`、`keys.test.ts`）；`docs/standards/documentation.md` 与外链检查脚本（如新增）。实测口径：`rg -n "AC[0-9]" packages apps scripts --glob '!**/node_modules/**'` = 14 个编号 / 9 文件 / 12 行（2026-12-07）。
- **验收标准**：
  - AC1：`PLANNING_ID_RE` 覆盖 `AC\d`，新增正例 / 负例；扩展后 `check:orphan-ids` 复扫存量 0 命中（含测试名与行内注释，14 个编号 / 9 文件 / 12 行）。
  - AC2：`docs/` 内相对链接指向 `docs/` 外目标的形态有明确规则（改为 GitHub 绝对 URL 或规范声明），并有检查或抽样证据。
  - AC3：`gates:docs`、`lint:md:check`、`check:orphan-ids` 全绿。
- **不做什么**：不全量重写历史链接；不把链接文字点名章节的语义检查做成重门禁；不改 `AC` 编号语义。
- **依赖**：D7；backlog `check:orphan-ids 未覆盖 AC\d` 与 `归档链接盲区` 登记。
- **交付物**：3-5 commits / 12-13 files / 150-260 行，按独立验收拆三批（合并脚本为正负例单文件）——① 门禁 + 生产注释（`check-orphan-ids.mjs` + `check-orphan-ids.test.mjs` + 4 生产文件，6 files）；② 测试名 / 注释清理（5 测试文件）；③ 外链规则 + `documentation.md`（1-2 files）。
- **风险与缓解**：正则误伤（如 `ACME`）→ 负例与边界断言；测试名清理可能改变用例可读性 → 保留描述性文字、只删编号；外链规则扩大门禁面 → 先登记规则 + 抽样，不阻断全量构建。

### 追加临时待办（不占阶段条目编号）

> 暂无。
