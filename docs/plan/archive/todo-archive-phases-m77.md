# M77 平台可观测性与 UX 补齐 + 文档预算收口（2026-12-08 立项 / 2026-12-10 归档）

> **归档**：2026-12-10（用户指令「开始归档」）。阶段正文自 `todo.md` 迁出；相对链接按 `archive/` 目录重算（`../design` → `../../design`）。
>
> **阶段定位**：补齐运行日志与 API 密钥页的视觉 / 无障碍守卫，把队列降级与 e2e 列表假设收口为可观测 / 可回归项，并等量压缩规范预算、校准文档门禁规则。
>
> **收口结论**：5 原子全部闭环。阶段窗口 `16a4e4fc..1d626e83` 实测 19 commits / 42 files / +909 −133（2 规划 + 12 实现 / 测试 + 5 计划记录）；推送后 Test / CodeQL ×2 / VitePress / Docker / TODO 全绿（push `1d626e83`）。
>
> **审计终态**：M77.1 standard R1 Reject（孤立编号）→ R2 Pass；M77.2 standard R1 Reject（新基线缺注入标定）→ R2 Pass；M77.3 standard R1 Pass（3 warning）→ R2 Pass；M77.4 quick R1 Pass（2 warning）→ R2 Pass；M77.5 standard R1 Reject（压缩误删动作项）→ R2 Pass；apiKeys 夹具补测 quick Pass。均 0 blocker。
>
> **残余**：`run-detail-dialog` 暗色日志块无独立视觉基线；v1 api-keys viewer 行内按钮断言为空断言；en-US 宽度与 390 视口未覆盖；`/api/health` 无鉴权暴露本实例队列状态（D3 已接受）；`security.md` 余量 106 字符；`batch-runs` 首行假设与 provider 日志用例偶发失败已分别登记 backlog / testing.md §6.18。

## 当前阶段：M77 平台可观测性与 UX 补齐 + 文档预算收口（2026-12-08 用户选定 A+B）

> **目标**：补齐运行日志与 API 密钥页的视觉 / 无障碍守卫，把队列降级与 e2e 列表假设从「已知边界」收口为可观测 / 可回归项，并等量压缩规范预算、校准文档门禁规则。
>
> **来源**：M76 归档后 backlog 已知边界（M63 日志聚合边界、M73 API 密钥视觉与可达性、Redis 同步降级提示缺口、M62 列表假设同根因族、规范预算贴顶与 archive-log 规则漂移）。用户 2026-12-08 选择 A+B 合并推进。
>
> **§3.4 交叉核验（2026-12-08 实测）**：
> ① 归档扫描：`rg -l "日志头部视觉|api-keys.*基线|Redis 同步降级|batch.e2e|archive-log.*400" docs/plan/archive docs/plan/todo-archive.md` 仅命中 M73/M72/M46/M76 与 `todo-archive-phases-m6-m7-t711` 的残余 / 历史登记与 M76 列表 flake 结论，无同题实现提交；
> ② git log：`api-keys.vue` 最近 `61296650`（注释清理）、`view/health.ts` 最近 `52598aaa`（M65 health 新增）、`batch.e2e.test.ts` 最近 `59d4cbdd`（注释清理）——均非同题；
> ③ 代码 anchor：`repo-history-dialog.vue:525` / `run-detail-dialog.vue:650` 日志头存在且无视觉基线；`tests/visual/helpers/fixtures.ts` run 0 无 `logs`；`api-keys.vue` 轮换弹窗存在但无视觉基线、TTL hint 无 `aria-describedby`；`health.get.ts` 仅版本 / schema；`batch.e2e.test.ts:90-100` 仍用 `rows.nth`；`security.md` 25,401 字符、`dependency-fixer-records.md` 39,981 字符；`doc-governance.md:59` archive-log 400 字符说明与存量不符（M77.5 收口后：`security.md` 23,894 / `dependency-fixer-records.md` 39,699，archive-log 单条阈值已按 §6 删除）；
> ④ 决策前提：D1–D5 见 [M77 设计稿](../../design/governance/platform-observability-ux-and-doc-budget-m77.md#_3-设计决策)；
> ⑤ backlog 同步：M63 日志聚合边界 / M73 API 密钥视觉 / Redis 降级 / M62 列表假设登记 M77 承接标记；候选池 3 条不纳入。
>
> **容量基线（逐原子交付物求和，规划轮估算；执行期以 `git diff --shortstat` 校准）**：阶段合计 **10 commits / 28-31 files / 440-650 行**（新增行；M77.5 删除约 160-250 行、净负）。逐原子：M77.1 2 commits / 5 files / 90-120 行；M77.2 2 / 8-10 / 110-150；M77.3 3 / 8-9 / 120-180；M77.4 1 / 3 / 40；M77.5 2 / 4 / 新增 80-160 + 删除 160-250。**类型（按主类型计数）**：🎨2（M77.1 / M77.2）+ 🚀1（M77.3）+ 🧪1（M77.4）+ 📚1（M77.5）；技术债与测试覆盖由各原子的定向用例与视觉 / e2e 守卫承担（不重复计入主类型）。
>
> **用户可达性判定（规划规范 §2.6）**：M77.1 / M77.2 为平台 UI 可达；M77.3 为运维 / 编排器可达；M77.4 / M77.5 为测试与治理面（用户不可直接感知）。
>
> **执行顺序**：M77.1 → M77.2 → M77.3 → M77.4 → M77.5（视觉批次先行；文档规则最后，避免规则漂移）。
>
> **D 阶段决策点**（条目已给默认值，D 阶段确认或调整并留痕）：D1 日志视觉取景（fixture 注入 logs + light/dark）；D2 API 密钥视觉与 `aria-describedby`、viewer 断言；D3 health `queue` 快照不触发 probe；D4 batch.e2e 迁 `findRepoRow` + abort 固定复跑；D5 文档等量压缩与 archive-log 规则修订。
>
> **前置 / 风险**：视觉基线连带变化 → 只重建受影响张并逐张归因；API 密钥视觉数据不得落真实 secret；health 字段多实例口径 → 只披露本实例；文档压缩可能删掉判据 → 逐段保留规则与触发条件。

### 进度总览

| 大条目 | 小条目 | 状态 | 提交 | 审计 | 容量 |
|:--|:--|:--|:--|:--|:--|
| M77.1 运行日志复盘体验 | — | ✅ 2026-12-09 | 07b8beae / b257a448 / ff4f9d52 | standard R1 Reject → R2 Pass | 实际 10 文件 / +170 −54 |
| M77.2 API 密钥页视觉与无障碍 | — | ✅ 2026-12-09 | 14cb096d / 67da859f | standard R1 Reject → R2 Pass | 实际 10 文件 / +218 −8 |
| M77.3 队列降级可观测性 | — | ✅ 2026-12-09 | 8e12e306 / 02f6cbed | standard R1 Pass（3W）→ R2 Pass | 实际 12 文件 / +203 −17 |
| M77.4 e2e 列表假设清收与 flake 收口 | — | ✅ 2026-12-09 | 6ad3d943 / c5a61e3b / b6ec064e | quick R1 Pass（2W）→ R2 Pass | 实际 3 文件 / +15 −8 |
| M77.5 文档预算与门禁规则校准 | — | ✅ 2026-12-09 | d1b78de8（+ 本条登记） | standard R1 Reject → R2 Pass | 实际 3 文件 / +31 −32 |

> 状态 / 提交 / 审计由执行与归档批次回填；容量为规划轮估算。

### M77.1 运行日志复盘体验（P2 🎨）

- **目标**：运行详情日志区在 light / dark 下有视觉基线，日志头（标题 / 丢弃提示 / 聚合-原始切换）与 Tag 对比度可回归。
- **优先级**：P2（离线复盘体验；M63 日志聚合边界残余）。
- **范围**：`apps/platform/tests/visual/helpers/fixtures.ts`（run 0 注入 `logs` 与 `logsDropped`）、`apps/platform/tests/visual/platform-pages.visual.test.ts`（scans 运行详情 light/dark 用例与前置断言）、`apps/platform/tests/visual/README.md`（覆盖边界）、`apps/platform/tests/visual/__screenshots__/` 受影响基线。必要时只读核对 `repo-history-dialog.vue` / `run-detail-dialog.vue` 的日志头样式。
- **验收标准**：
  - AC1：视觉 fixture run 0 含 ≥3 条确定性日志（info / warn / error）且 `logsDropped > 0`；截图前断言日志区、丢弃 Tag、聚合 / 原始切换均可见（假绿防护）。
  - AC2：`scans-run-detail` light 基线更新并新增 dark 基线，两张均覆盖日志头与 Tag；受影响基线逐张归因（仅日志区变化）。
  - AC3：暗色下丢弃 Tag 文本与背景计算对比度 ≥ 4.5:1（在 `platform-pages.visual.test.ts` 内复用 `contrast-tokens.e2e.test.ts` 的计算样式断言方式，机检而非仅人工记录；不新增测试文件）。
  - AC4：`test:visual` 连跑两遍通过；既有 `/scans?run=` 日志功能 e2e 不回归。
- **不做什么**：不改日志聚合算法 / 日志接口 / 运行终态；不重排详情布局；不为过绿放宽视觉阈值或 mask 真实差异。
- **依赖**：M76.4 详情结构；M63 日志聚合边界残余；`logs` fixture 字段（M63 e2e 已用）。
- **交付物**：2 commits / 5 files / 约 100 行（fixtures + 用例 + 2 张基线 + README）。
- **风险与缓解**：暗色基线受字体 / 主题 token 影响 → 与既有 visual 环境一致并连跑两遍；日志区高度变化连带布局 → 前置断言锁定内容后只归因日志块。
- **执行记录（2026-12-09）**：D1 采用规划默认值（fixture 注入 logs + light / dark 取景）。实现中实测暗色日志头沿用亮色 surface，soft 档丢弃 Tag 对比度仅约 1.5:1 → 同源改为 `--app-surface` / `--app-border` 主题 token，三档日志文本切到语义 token；`run-detail-dialog` 同口径同步（同一日志块实现，暂无独立 dark 基线，登记为残余）。基线 light 更新 + dark 新增，注入 `letter-spacing` 反例标定 dark 4539 px / light 4595 px 失配后还原，连跑两遍通过；scans e2e 18 passed。审计 standard：R1 Reject（孤立规划编号 1 blocker）→ 修复 → R2 Pass（0 blocker；provider 日志用例 flake 已按 §6.18 登记）。实际范围 10 文件 / +170 −54（含 2 张基线 + 1 条测试规范观察），超出规划估算（5 文件 / 90–120 行），原因：暗色可读性修复需动全局语义 token 与两个同构件。

### M77.2 API 密钥页视觉与无障碍（P2 🎨♿）

- **目标**：api-keys 页有视觉基线；TTL / 宽限期提示可被读屏关联；viewer 只读入口有 e2e 断言。
- **优先级**：P2（M73 残余；凭据管理可达性）。
- **范围**：`apps/platform/app/pages/api-keys.vue`（`aria-describedby` / 只读隐藏逻辑，如缺）、`apps/platform/i18n/locales/{zh-CN,en-US}.json`（必要时提示文案）、`apps/platform/server/api/e2e/fixtures.post.ts`（仅测试可达的 apiKeys 夹具：固定 `start` / `createdAt` / `expiresAt`）、`apps/platform/tests/e2e/helpers/fixtures.helper.ts`（类型）、`apps/platform/tests/visual/helpers/fixtures.ts`（VISUAL_FIXTURES）与 `platform-pages.visual.test.ts`、`apps/platform/tests/e2e/api-keys.e2e.test.ts`（viewer 只读 / 关联断言）、视觉基线。
- **验收标准**：
  - AC1：fixtures 端点新增仅测试可达的 `apiKeys`（固定 `id` / `start` / `createdAt` / `expiresAt`，key 为占位哈希、不落真实 secret；按固定 id upsert，重复运行不新增行），VISUAL_FIXTURES 注入正常 / 即将到期两条；新增 list light/dark 与轮换弹窗 light 基线；截图前断言行数与到期标签，并断言第二次运行仍为 2 行。
  - AC2：TTL / 宽限期提示与输入框有 `aria-describedby` 关联（组件断言或 e2e `toHaveAttribute`）。
  - AC3：viewer 上下文打开 `/api-keys`：无创建 / 轮换按钮，页内 403 提示可见（e2e 断言）。
  - AC4：`test:visual` 连跑两遍通过；`api-keys.e2e` 既有用例不回归。
- **不做什么**：不改密钥生成 / 轮换 / 权限模型；不新增密钥管理能力；不在视觉数据中使用真实密钥。
- **依赖**：M73.4 / M73.5 残余；`tests/visual/.auth/admin.json` 与 viewer storageState；api-keys e2e 既有写入路径。
- **交付物**：2 commits / 8 files / 约 110-150 行（页面 / i18n / fixtures 端点 + 类型 / visual 用例 / 2-3 张基线）。
- **风险与缓解**：视觉数据泄露 → 仅占位哈希与固定前缀；动态字段（start / 日期）由 fixtures 钉死，避免二次运行漂移；viewer 上下文缺 storageState → 用既有 viewer 文件并前置断言登录态；基线连带 → 只重建 api-keys 张。
- **执行记录（2026-12-09）**：D2 调整——「即将到期」样本改用相对 `expiresInDays`（固定 `expiresAt` 会随时间脱离 7 天窗口），该行日期文本由 `data-visual-mask` 遮蔽、到期标签保留在基线内并前置断言；实测连续四次 seed 后页面仍为 2 行（按固定 id upsert），用例内另做一次二次注入 + reload 断言。fixtures 的 `key` 写 `hashApiKey(generateApiKey())` 随机摘要（明文即弃，不产生可用凭据）。基线：list light / dark + 轮换弹窗 light；反例标定注入新增层内部样式后 light 8271 px / dark 8583 px / rotate 6790 px 失配，还原后连跑两遍 36 passed；api-keys e2e 10 passed。审计 standard：R1 Reject（新基线缺 §6.7 注入标定 1 blocker + 固定哈希可认证 1 warning）→ 修复 → R2 Pass（0 blocker / 0 warning；S01 viewer 无 key 行时「无轮换按钮」为真空断言、S04 覆盖枚举改由 README 单一清单承载，均登记为已知边界）。实际范围 10 文件 / +218 −8，超规划 110–150 行，原因：e2e 新增 aria-describedby 用例 + 幂等二次注入 + 视图遮蔽与覆盖声明同步。
- **残余**：viewer 列表恒空，「无轮换 / 吊销按钮」断言只能证明表头入口缺失；en-US 宽度稳定性与 390 视口未覆盖。

### M77.3 队列降级可观测性（P2 🚀）

- **目标**：运维可从 `/api/health` 判断当前队列模式与降级原因，且不新增 Redis 连接或探测副作用。
- **优先级**：P2（部署可观测性；Redis 同步降级提示缺口）。
- **范围**：`apps/platform/server/services/queue/queue.service.ts`（暴露上次解析快照）、`apps/platform/server/services/view/health.ts`、`apps/platform/server/api/health.get.ts`、`apps/platform/server/schemas/api-v1-fields.ts`（**v1 白名单保持不含 queue**）、health / v1 单测；`docs/standards/platform.md §10.7`、`docs/design/governance/platform-observability.md §5.1` 与 §7（字段集合与预算口径）、`docs/guide/deployment.md`（health 探针字段）、`docs/design/governance/run-failure-taxonomy.md §5.12`（health 字段口径指针）。
- **验收标准**：
  - AC1：health 返回 `queue: { mode: 'async' | 'sync' | 'unknown', degradedReason?: 'redis_unavailable' | 'redis_version_too_old' | 'no_consumer' }`；`reason` 只来自固定枚举，不含连接串 / 版本原文。
  - AC2：字段读取**不触发**新的 Redis 探测 / 连接（单测 mock 计数 0）；health 原有字段与 readiness 判定不变；**v1 `/api/v1/health` 响应集合不变**（白名单不含 queue，契约测试通过）。
  - AC3：队列尚未初始化时返回 `unknown`；已初始化且 sync 降级时 reason 与启动日志口径一致。
  - AC4：定向单测通过；`platform typecheck` / `lint` 通过。
- **不做什么**：不改 async/sync 判定语义；不新增健康检查失败条件；不暴露 Redis 地址 / 版本原文。
- **依赖**：M65 health 端点；`queue.service.ts:47-56` 降级分支。
- **交付物**：3 commits / 8 files / 约 120-180 行（服务快照 + view + API + 单测 + v1 白名单断言 + 4 处文档）。
- **风险与缓解**：health 被编排器高频调用 → 只读内存快照；多实例口径不同 → 文档声明「本实例」；快照过期 → 在启动 / 降级时更新；v1 免认证暴露 → 决策为不加入白名单并以契约测试锁定。
- **执行记录（2026-12-09）**：D3 采用规划默认值。实现拆出无依赖模块 `queue/queue-status.ts`（只类型导入 `QueueMode`），`view/health.ts` 只读该模块——避免把 queue.service → worker / orchestrator / 数据库带进 liveness 模块图；快照在队列资源装配成功后写入（创建失败保持 `unknown`）。`/api/health` 增 `queue: { mode, degradedReason? }`，reason 固定三值且与启动 warn 分支同源（仅显式 `QUEUE_ENABLED=false` 不计降级）；v1 `/api/v1/health` 显式 `includeQueue: false`，白名单契约不变。单测 49 passed（含主降级路径 `QUEUE_ENABLED=true` + Redis 不可用、false + 旧版本静默、装配失败保持 unknown）。审计 standard：R1 Pass（0 blocker / 3 warning：liveness 依赖图、日志口径、主降级路径缺用例）→ 修复 → R2 Pass（0 blocker / 0 warning）。实际范围 12 文件 / +203 −17，超规划 8–9 文件，原因：拆出无依赖快照模块 + 全量字段契约与三处文档同步。
- **残余 / 已接受风险**：`/api/health` 无鉴权会暴露本实例编排状态（`no_consumer` 等），已按 D3 决策以固定枚举披露、v1 不含 queue；「health 不得 import queue.service」目前仅有注释约束（机器守卫候选，未立项）；多实例聚合口径留在运维侧。

### M77.4 e2e 列表假设清收与 flake 收口（P2 🧪）

- **目标**：清除 `batch.e2e` 的「新仓库恒排最前」假设，给 abort 观察项一个固定复跑入口与证据登记。
- **优先级**：P2（测试可信度；M76.3 同根因族）。
- **范围**：`apps/platform/tests/e2e/batch.e2e.test.ts`、`docs/standards/testing.md §6.18`（补 abort 复跑入口 / 本次证据）、必要时 `findRepoRow` 复用。
- **验收标准**：
  - AC1：`batch.e2e` 改为按 `owner + name` 定位两行（`findRepoRow`）后勾选，不再使用 `rows.nth(0)/nth(1)` 假设；用例连续两遍通过。
  - AC2：abort 观察项登记固定复跑命令与本次实测结果（未复现需写恢复条件，不静默 skip）。
  - AC3：全量 e2e 定向（batch + scans）通过；不降低超时阈值、不新增 skip。
- **不做什么**：不重写全部 e2e 列表用例；不放宽断言；不把未复现写成已修复。
- **依赖**：M76.3 `findRepoRow`；`testing.md §6.18` 恢复条件。
- **交付物**：1 commit / 3 files / 约 40 行。
- **风险与缓解**：`batch.e2e` 位于 `/repos` 且复用同一搜索框 → 直接使用 `findRepoRow`，无需新选择器；abort 仍偶发 → 保留观察与日志，不阻塞其余原子。
- **执行记录（2026-12-09）**：D4 采用规划默认值。`batch.e2e` 勾选改为按 owner + name 经 `findRepoRow` 定位（选中集合按 id 键控，二次 fill 不影响已选行）；abort 登记固定复跑命令与 2026-12-09 五轮隔离复跑结果（每轮 4 passed、未复现、未做并发进程轮次）；`batch-runs` 列表首行假设属同根因族但超出本原子范围 → 登记 backlog 已知边界（id 锚定修复方向）。审计 quick：R1 Pass（0 blocker / 2 warning：abort 轮次口径、batch-runs 首行假设）→ 收口 → R2 Pass（4/4 关闭）。

### M77.5 文档预算与门禁规则校准（P2 📚）

- **目标**：把 `security.md` 压回健康线、`dependency-fixer-records` 留出余量、`archive-log` 规则与实际一致，且不丢规则判据。
- **优先级**：P2（治理债务；M76 归档遗留）。
- **范围**：`docs/standards/security.md`、`docs/design/modules/dependency-fixer-records.md`、`docs/design/governance/doc-governance.md`、`docs/plan/archive/archive-log.md` 说明或 `.github/skills/code-reviewer/references/code-quality-checklist.md`（如新增检查点）。
- **验收标准**：
  - AC1：`security.md` ≤ 24,000 字符，`check-doc-governance` warning 归零；压缩只删重复叙事 / 历史案例，保留规则、阈值、触发与判据。
  - AC2：`dependency-fixer-records.md` ≤ 39,700 字符（余量 ≥300）；章节结构与历史记录链接不破坏。
  - AC3：`doc-governance.md:59` 中 archive-log 的「单条 ≤400 字符」说明按 §6「规则连续未命中 → 降级 / 删除」处置：删除该未执行阈值，保留「追加到顶部 / 年份分片」规则并写明长度由文档字符预算与人工分片管理；`doc-governance.md:59` 同步。
  - AC4：`gates:docs`、`check-doc-governance`、`check-doc-size`、`check:orphan-ids`、`lint:md:check` 全绿。
- **不做什么**：不调高阈值；不改安全规范条款语义；不重写历史归档正文。
- **依赖**：M76 归档后读数；`doc-governance` 字符预算表。
- **交付物**：2 commits / 4 files / 新增约 80-160 行 + 删除约 160-250 行（净负）。
- **风险与缓解**：压缩丢判据 → 逐段 diff 审阅并保留检查点矩阵引用；规则修订影响后续批次 → 只校准说明口径，不改执行逻辑。
- **执行记录（2026-12-09）**：D5 采用规划默认值。`security.md` 25,401 → **23,894**（doc-governance warning 归零），`dependency-fixer-records.md` 39,981 → **39,699**（余量 301），`doc-governance.md:59` 删除 archive-log「单条 ≤400 字符」未执行阈值、保留追加顶部 / 年份分片并写明由字符预算与人工分片管理；`doc-governance §10` 登记本批批次行。压缩仅删重复叙事 / 历史案例与实现机制细节，规则 / 阈值 / 触发 / 判据逐项保留。审计 standard：R1 Reject（压缩静默删除「发布说明需提示」动作项 1 blocker + 4 warning）→ 恢复动作项并等量再压 → R2 Pass（0 blocker；W05 计数差 1 / W06 执行记录已在收口前收口）。**未采纳的 suggest**：备份「单次 >10 分钟超大库」已知边界仅存于归档、未单列 backlog；`doc-governance` 主约束「行数 / 字符预算」单位歧义属存量；§3 被否决中间件候选取向未迁入 engineering-practice-notes。门禁：`gates:docs` 22 项、`check-doc-governance` 0/0、`check-doc-size` 超阈值 0、`check:orphan-ids` 0、`lint:md:check` 通过。
- **残余**：`security.md` 余量 106 字符，后续小改会再触 warning，需按 §4.4 第 29 条控制预算。

### 追加临时待办（不占阶段条目编号）

> 暂无。
