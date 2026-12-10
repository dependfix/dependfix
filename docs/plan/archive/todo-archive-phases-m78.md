# M78 平台可观测性与凭据安全边界收口（2026-12-10 立项 / 2026-12-10 归档）

> **归档**：2026-12-10（用户指令「开始归档」）。阶段正文自 `todo.md` 迁出；相对链接按 `archive/` 目录重算（`../design` → `../../design`）。
>
> **阶段定位**：补齐运行详情暗色日志视觉与 API 密钥失效态语义，把 liveness 依赖图与 MCP 最近报告取数收口为机检 / 正确行为，并对测试 flake 与文档小项做定性与校准。
>
> **收口结论**：6 原子全部闭环。阶段窗口 `5fe1da23^..dd029192` 首父链 **12 commits**、唯一 diff **39 files / +921 −114**（含 M78 立项、Axiom / M79 排期更新、6 原子实现与测试、原子级文档同步与阶段登记；2026-12-10 实测）。推送 `dd029192` 后 Test run `48540002868` success（Visual 38 / E2E 288 passed + 2 skipped）、CodeQL ×2 / VitePress / TODO 全绿；Docker 镜像 workflow `48540002910` 在报告时点仍在运行。
>
> **审计终态**：M78.1 quick R1 Reject（孤立编号 + 前提错误）→ R2 Pass；M78.2 standard R1 Reject（lint 阻断）→ R2 Pass；M78.3 quick R1 Reject（提取器漏检）→ R2 Reject（行注释截断）→ R3 Pass；M78.4 standard R1 Pass（2 warning）→ R2 Pass；M78.5 standard R1 Reject（AC3 / AC4 未闭环 + 超时收紧）→ R2 Reject（backlog 已闭环段未删）→ R3 Pass；M78.6 quick R1 Reject（单位改错方向）→ R2 Reject（主约束列未改）→ R3 Pass。均 0 blocker。
>
> **残余**：失效 API 密钥的配额前提未自证（上限常量上调会失去 409/429 区分力）、失效行提示无视觉基线；`testing.md` 恰 200 行（零余量）；`doc-governance §4.2` 预算表被 blockquote 截断，`docs/design/governance` 与 `docs/research` 两行未被 `checkCharBudgets` 解析（存量，待 backlog 决策）；MCP 单测夹具 runId 用十六进制样例、与生产 `dependfix-<base36>-<rand>` 形态不同（不影响断言）。

## 当前阶段：M78 平台可观测性与凭据安全边界收口（2026-12-10 用户选定 A+B+C 合并）

> **目标**：补齐运行详情暗色日志视觉与 API 密钥失效态语义，把 liveness 依赖图与 MCP 最近报告取数从「注释 / 已知边界」收口为机检 / 正确行为，并对测试 flake 与文档小项做定性与校准。
>
> **来源**：M77 归档后残余（暗色日志块无独立基线、viewer 断言空断言、liveness 守卫仅注释）+ backlog 已知边界（失效 key 仍可轮换、`get_last_report` 取到 index.json、batch-runs 首行假设、archive 链接语义盲区）+ 各自权威文档登记的观察项（provider / 迁移 flake 见 testing.md §6.18、M60 状态见设计索引与设计稿、doc-governance 单位见 §4.2）。用户 2026-12-10 选择方向 A，并备注 A+B+C 合并；Axiom 账号已具备，另开 M79。
>
> **§3.4 交叉核验（2026-12-10 实测）**：
> ① 归档扫描：`rg -l "run-detail-dark|API_KEY_INACTIVE|get_last_report|batch-runs.*首行|liveness.*queue\.service" docs/plan/archive docs/plan/todo-archive.md` 命中 M77 归档分片与更早 M2/M6/M61/M63/M68 的历史登记，无同题实现提交；
> ② git log：`run-detail-dialog.vue` 最近 `07b8beae` / `54c92f21` / `6a81708a`（M77 主题 token 与更早 UI 修复）、`keys/[id]` 最近无同题、`get-last-report.ts` 最近无同题、`view/health.ts` 最近 `8e12e306`（M77.3 拆 queue-status）；均非本阶段题；
> ③ 代码 anchor：`alerts.vue:583` 挂载 `run-detail-dialog` 且无视觉基线；`rotate.post.ts` 无 `enabled` / `expiresAt` 拒绝分支；`view/health.ts` 仅注释约束；`get-last-report.ts` 非递归 `readdirSync`；`batch.e2e.test.ts` batch-runs 首行断言；`index.md:53` M60 行仍「进行中」；`doc-governance.md` archive-log 行「行数 / 字符预算」单位歧义；
> ④ 决策前提：D1–D6 见 [M78 设计稿](../../design/governance/platform-observability-security-m78.md#_3-设计决策)；
> ⑤ 同步面：backlog 的 M72 失效 key / MCP 报告 / batch-runs 首行 / CreateInitialSchema / archive 链接盲区 5 项登记 M78 承接标记；provider flake 在 testing.md §6.18、M60 状态在设计索引与设计稿、doc-governance 单位在 §4.2 登记；候选池 3 条不纳入（Axiom 另开 M79，不进入当前阶段）。
>
> **容量基线（逐原子交付物求和，规划轮估算；执行期以 `git diff --shortstat` 校准）**：阶段合计 **11 commits / 27-32 files / 480-740 行**。逐原子：M78.1 2 / 4-5 / 80-120；M78.2 2 / 6-7 / 100-150；M78.3 1 / 2 / 40-60；M78.4 2 / 4-5 / 80-120；M78.5 2 / 6-7 / 100-160；M78.6 2 / 5-6 / 80-130。**类型（按主类型计数）**：🎨2（M78.1 / M78.2）+ 🛠️1（M78.3）+ 🚀1（M78.4）+ 🧪1（M78.5）+ 📚1（M78.6）；技术债与安全语义由 M78.2 / M78.3 承担。
>
> **用户可达性判定（规划规范 §2.6）**：M78.1 / M78.2 为平台 UI 可达；M78.4 为 MCP 用户可达；M78.3 / M78.5 / M78.6 为运维与治理面（用户不可直接感知）。
>
> **执行顺序**：M78.1 → M78.2 → M78.3 → M78.4 → M78.5 → M78.6（视觉先行；文档最后避免规则漂移）。
>
> **D 阶段决策点**（条目已给默认值，D 阶段确认或调整并留痕）：D1 alerts → 侧栏 → 运行详情链路取景；D2 失效 key 返回 `409 API_KEY_INACTIVE` 且前端隐藏入口；D3 源码文本守卫（不引入 ESLint 配置分叉）；D4 递归 `summary.json` + 顶层回退；D5 flake 未复现只登记；D6 链接语义 L2 规则 + M60 状态校准。
>
> **前置 / 风险**：视觉基线连带变化 → 只重建受影响张并逐张归因；失效 key 语义变化可能影响运维流程 → 明确「创建替代」路径；源码文本守卫可能误伤动态 import → 只断言静态 import 面；flake 可能不可复现 → 保留证据并写恢复条件；文档规则变化 → 只校准说明口径。

### 进度总览

| 大条目 | 小条目 | 状态 | 提交 | 审计 | 容量 |
|:--|:--|:--|:--|:--|:--|
| M78.1 运行详情暗色日志视觉 | — | ✅ 已闭环 | bd50d5e2 + 6dc69aac + 3fa026db | Pass（R2，quick） | 计划 2 / 4-5 / 80-120；实际 3 / 5 / 76 |
| M78.2 API 密钥失效态与可达性 | — | ✅ 已闭环 | fc582a3f | Pass（R2，standard） | 计划 2 / 6-7 / 100-150；实际 1 / 8 / 177 |
| M78.3 liveness 依赖图守卫 | — | ✅ 已闭环 | fcc50afb | Pass（R3，quick） | 计划 1 / 2 / 40-60；实际 1 / 2 / 127 |
| M78.4 MCP 最近报告取数 | — | ✅ 已闭环 | ce22f2ba | Pass（R2，standard） | 计划 2 / 4-5 / 80-120；实际 1 / 9 / 193 |
| M78.5 测试稳定性定性 | — | ✅ 已闭环 | ce0ed43b | Pass（R3，quick） | 计划 2 / 6-7 / 100-160；实际 1 / 3 / 68 |
| M78.6 文档治理小项 | — | ✅ 已闭环 | 7e265ab8 | Pass（R3，quick） | 计划 2 / 5-6 / 80-130；实际 1 / 6 / 7 |

> 状态 / 提交 / 审计由执行与归档批次回填；容量为规划轮估算。**阶段实测（2026-12-10）**：六原子提交 `bd50d5e2^..7e265ab8` 唯一 diff **32 files / +648 −92**（8 commits；逐原子「实际」列为各自 commit 的改动量——文件数加总 33 含 `docs/standards/testing.md` 一处跨原子重叠，行数加总恰等于区间读数）；六原子全部闭环，阶段已于 2026-12-10 归档。

### M78.1 运行详情暗色日志视觉（P2 🎨）

- **目标**：`run-detail-dialog`（alerts 页经告警侧栏打开）的日志区在 light / dark 下有视觉基线，日志头与 Tag 可回归。
- **优先级**：P2（M77.1 / M45.4 残余；离线复盘体验）。
- **范围**：`apps/platform/tests/visual/platform-pages.visual.test.ts`（alerts 用例内新增「侧栏 → 运行详情」链路与前置断言）、`apps/platform/tests/visual/README.md`、受影响基线；必要时只读核对 `run-detail-dialog.vue` / `alert-run-sidebar.vue`。
- **验收标准**：
  - AC1：视觉用例从 alerts 打开告警侧栏并点击「运行详情」，前置断言日志区、丢弃 Tag、聚合 / 原始切换可见（假绿防护）。
  - AC2：新增 `run-detail-dark.png`（必要时同步 light），日志头与三档日志行进入取景；受影响基线逐张归因。
  - AC3：注入式反例标定记录差异像素并还原；`test:visual` 连跑两遍通过。
  - AC4：既有 alerts 侧栏 / 日志 e2e 不回归。
- **不做什么**：不改详情 / 侧栏布局；不改日志聚合算法与接口；不为过绿放宽阈值或 mask 真实差异。
- **依赖**：M77.1 日志夹具与主题 token；M45.4 侧栏链路；既有 alerts 视觉用例。
- **交付物**：2 commits / 4-5 files / 约 80-120 行（用例 + README + 1-2 张基线）。
- **风险与缓解**：侧栏到详情多一步交互 → 用既有 `openAlertsRunDrawer` 复用并加显式断言；基线连带 → 只重建 run-detail 张。
- **执行记录（2026-12-10）**：新增 `run-detail-{light,dark}` 基线；用例先断言侧栏恒 1 行（per-alert 模型）+ 短 ID + `completed`，再把日志头与三档日志行滚入 1440×900 视口（双轴）后截图；反例标定注入日志头底色 → 31986 / 31520 px 失败，还原后连跑两遍通过。第 1 轮审计 Reject（孤立编号 + 前提错误），第 2 轮 Pass；testing.md §6.7 覆盖清单同步单列提交。容量低于计划（76 行 vs 80-120）因只新增用例与两张基线、未改产品源码。

### M78.2 API 密钥失效态与可达性（P2 🎨🛡️）

- **目标**：失效（禁用 / 过期 / 宽限结束）key 不再可轮换；viewer 行内入口断言改为非空断言。
- **优先级**：P2（M72 / M77.2 残余；凭据安全语义）。
- **范围**：`apps/platform/server/api/v1/keys/[id]/rotate.post.ts`（拒绝分支 + 单测）、`apps/platform/app/pages/api-keys.vue`（入口条件）、`apps/platform/i18n/locales/{zh-CN,en-US}.json`（错误文案）、`apps/platform/tests/e2e/api-keys.e2e.test.ts`（失效态 / viewer mock 行）。
- **验收标准**：
  - AC1：`enabled=false` / 已过期 / 宽限结束的 key 轮换返回 `409`（固定错误码 `API_KEY_INACTIVE`），不生成新 key、不写成功审计。
  - AC2：前端对失效行隐藏轮换按钮并给出原因；正常 key 行为不变。
  - AC3：viewer 上下文 mock 列表返回 1 行时仍无轮换 / 吊销按钮（非空断言）。
  - AC4：rotate 单测覆盖四种状态；`api-keys.e2e` 不回归。
- **不做什么**：不改 key 生成 / scope / 宽限期语义；不新增恢复 / 复活能力；不改权限模型。
- **依赖**：`readApiKeyMetadata`（`graceEndsAt`）；api-keys 列表的 `enabled` / `expiresAt` 派生。
- **交付物**：2 commits / 6-7 files / 约 100-150 行（端点 + 页面 + i18n + 单测 + e2e）。
- **风险与缓解**：语义变化影响运维 → 错误文案给出「创建新 key」替代路径；多组织错误码 → 复用 `createLocalizedError`；viewer mock 走客户端 fetch → 用 `page.route` 拦截。
- **执行记录（2026-12-10）**：轮换端点对禁用 / 过期 / 宽限结束返回 `409 API_KEY_INACTIVE`（判定前置于配额消费与清理），管理页失效行隐藏轮换、保留吊销并给原因；单测补四状态 + 配额顺序（先打满 10 次仍 409），e2e 用 fixtures 造宽限结束 key（避开创建配额）并补 viewer 非空断言。第 2 轮 Pass；遗留建议：配额前提未自证（常量上调会失去区分力）、失效行提示无视觉基线。

### M78.3 liveness 依赖图守卫（P2 🛠️）

- **目标**：`view/health.ts` 的静态 import 面被机器锁定，禁止拉回 `queue.service` / 数据库模块。
- **优先级**：P2（M77.3 残余；liveness 独立性）。
- **范围**：新增源码文本守卫用例 `apps/platform/tests/unit/liveness-import-guard.test.ts`（复用 `apps/platform/tests/unit/sentry-config-guard.test.ts` 模式）；`apps/platform/server/services/view/health.ts` 注释 / 文档指针同步。
- **验收标准**：
  - AC1：守卫断言 `view/health.ts` 的 import 仅含 `build-info` / `schema-drift` / `queue/queue-status`，且不含 `queue.service` / `database`。
  - AC2：负例标定——临时注入 `queue.service` import 时用例必须失败（记录后还原）。
  - AC3：`lint:check` / `typecheck` / 定向用例通过。
- **不做什么**：不引入 ESLint 配置分叉；不改 health 响应字段；不覆盖运行时动态 import。
- **依赖**：M77.3 的 `queue-status` 拆分。
- **交付物**：1 commit / 2 files / 约 40-60 行。
- **风险与缓解**：文本断言对注释敏感 → 只匹配 `from '...'` 静态导入形态；新增合法 import → 同步更新白名单与注释。
- **执行记录（2026-12-10）**：守卫覆盖跨行 import / 单双引号 / 裸副作用导入，先剥离块注释与行注释再提取，精确集合断言（新增导入须显式登记）；负例注入 `queue.service`（多行 + 双引号）时两条断言同时失败。审计 3 轮：第 1 轮暴露单行单引号漏检 → 重写提取器；第 2 轮补行注释加固与 `from\s*`；第 3 轮 Pass。容量超基线（127 行 vs 40-60），主因是 4 条提取器标定用例。

### M78.4 MCP 最近报告取数（P2 🚀）

- **目标**：`get_last_report` 在标准归档布局下返回最近一次运行报告，而不是趋势索引 `index.json`。
- **优先级**：P2（backlog 已知边界；MCP 用户可达）。
- **范围**：`packages/mcp/src/tools/get-last-report.ts`（递归扫描 + 回退）、单测、`packages/mcp/README.md` 与设计 / 参考文档。
- **验收标准**：
  - AC1：`dependfix-reports/{YYYY-MM}/{runId}/summary.json` 布局下返回最大 `(YYYY-MM, runId)` 的 summary；`index.json` 不被选中。
  - AC2：顶层平铺 `*.json` 保持向后兼容；空目录 / 非法 JSON 走既有错误语义。
  - AC3：单测覆盖归档布局 / 平铺 / 空目录；`pnpm --filter @dependfix/mcp test` 通过。
- **不做什么**：不改 remote 后端；不改报告生成与目录结构；不引入新依赖。
- **依赖**：`quick-start.md` 报告目录结构；既有 `toToolError`。
- **交付物**：2 commits / 4-5 files / 约 80-120 行（实现 + 单测 + 文档）。
- **风险与缓解**：runId 为 `dependfix-<8 位 base36 时间戳>-<随机后缀>`，前缀字典序与时间序一致、同毫秒随机后缀不保证有序（取任一条都属合理近似）→ 单测钉死样例；非 `YYYY-MM` 目录 → 回退顶层扫描。
- **执行记录（2026-12-10）**：归档布局优先（按月份 + runId 取最大）、顶层 `*.json` 兜底、两种布局都跳过 `index.json`；单测 7 例含反例夹具（a003 仅 `zzz-summary.json` 覆盖宽松匹配与任意 json 两类退化）。第 2 轮 Pass；MCP 工具描述、README 双语、skill 参考表与设计稿同批收敛；遗留：测试夹具 runId 用十六进制样例，与生产形态不同（不影响断言）。

### M78.5 测试稳定性定性（P2 🧪）

- **目标**：清除 batch-runs 列表首行假设，对 provider 视觉 / `CreateInitialSchema` flake 做定性与登记。
- **优先级**：P2（测试可信度；M77.4 / M76.3 同根因族）。
- **范围**：`apps/platform/tests/e2e/batch.e2e.test.ts`、`docs/standards/testing.md §6.18`、必要时的复跑证据文件。
- **验收标准**：
  - AC1：`batch.e2e` 的 batch-runs 行改为按批次 id 锚定（不再取首行假设），连续两遍通过。
  - AC2：provider 视觉用例 10 轮隔离 + 全量复跑，复现则修根因，不复现登记「轮次 + 恢复条件」。
  - AC3：`CreateInitialSchema` 10 轮隔离复跑并回填 backlog / testing 观察项（不写成已修复）。
  - AC4：batch + scans 定向 e2e 通过；不降超时、不新增 skip。
- **不做什么**：不重写全部 e2e；不放宽断言；不复现时不停留在口头记录。
- **依赖**：既有 `findRepoRow` / id 锚定写法；testing.md §6.18。
- **交付物**：2 commits / 6-7 files / 约 100-160 行（用例 + 文档 + 证据）。
- **风险与缓解**：flake 不可复现 → 以轮次与恢复条件登记；`testing.md` 199/200 行 → 详细证据写 `artifacts/`、正文只留轮次与恢复条件，超线时等量压缩既有条目；batch-runs 列表结构变化 → 用 id 锚定避免行序依赖。
- **执行记录（2026-12-10）**：batch-runs 两处「首行」假设改为 POST 响应取批次 id → `?id=` 深链展开 → 唯一 `aria-expanded` 行锚定，派生批次按 `resumedFromBatchRunId` 反查；batch 单跑连跑两遍 5/5、batch + scans 定向 23 passed；provider 视觉 10 轮 10/10、全量 visual 38/38、CreateInitialSchema 10 轮全绿（均未复现，不写成已修复）；`testing.md` 保持 200 行、详细读数入 `artifacts/m78.5/evidence.md`（该目录已 gitignore，故交付物为 1 commit / 3 files / +68−29，低于计划 6-7 files / 100-160 行的原因是证据走外部目录 + 用例单点改动；§6.7 视觉枚举同步单列为 M78.1 的 `3fa026db`）。审计 3 轮（backlog 闭环段删除、注释理由、超时口径与提交拆分）。

### M78.6 文档治理小项（P2 📚）

- **目标**：校准 M60 设计状态、archive-log 单位口径，并把归档链接语义盲区纳入人工检查点。
- **优先级**：P2（治理债务；M77.5 遗留）。
- **范围**：`docs/design/governance/index.md`、`docs/design/governance/platform-page-decomposition.md`（状态行）、`docs/design/governance/doc-governance.md`、`docs/standards/documentation.md`、`.github/skills/code-reviewer/references/code-quality-checklist.md`。
- **验收标准**：
  - AC1：设计索引行与 M60 设计稿状态行同改为与事实一致（部分落地 / M60.4 未证实），不重写正文。
  - AC2：archive-log 行的单位口径收口——该行阈值按 `check-doc-governance` 实际计量为**字符**（200,000 / 260,000），故 `主约束` 列由「行数」订正为「字符」、说明回到字符口径并指向 §3 的行数阈值；阈值与脚本不动，保留「追加顶部 / 年份分片」。（原口径「改为行数预算」经审计实证前提有误，已改判并留痕。）
  - AC3：`documentation.md` 新增「链接文字点名章节时目标须对齐」规则，review 检查点矩阵登记对应检查动作。
  - AC4：`gates:docs` / `check-doc-governance` / `check-doc-size` / `check:orphan-ids` / `lint:md:check` 全绿。
- **不做什么**：不新增脚本门禁；不改 `check:docs` 解析器；不重写 M60 设计正文；不调高阈值。
- **依赖**：M77.5 的 archive-log 规则校准；M60 设计稿未证实边界。
- **交付物**：2 commits / 5-6 files / 约 80-130 行。
- **风险与缓解**：规则挂接遗漏 → 按检查点矩阵逐条登记；状态措辞 → 以设计稿未证实边界为准。
- **执行记录（2026-12-10）**：M60 状态两处同改「部分落地（M60.1–M60.5 已闭环，M60.4 两项未证实）」；archive-log 行 `主约束` 经审计实证由「行数」订正为「字符」（阈值与脚本不动，行数阈值指向文档规范 §3）；新增链接语义规则并补范围条款（按新写生效、矩阵定位标签豁免），governance 状态枚举补「部分落地」。审计 3 轮（原「行数预算」口径被证伪后改判）。容量低于计划（7 行 vs 80-130）因条目只改状态行与两处口径、未动正文。

### 追加临时待办（不占阶段条目编号）

> 暂无。
