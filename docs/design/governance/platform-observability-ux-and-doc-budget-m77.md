# M77 平台可观测性与 UX 补齐 + 文档预算收口设计

> **状态**：已归档（2026-12-10；M77 五原子闭环，正文见 [todo 分片](../../plan/archive/todo-archive-phases-m77.md)）
> **定位**：跨模块专项设计（platform / tests / docs）。阶段 5 原子，覆盖运行日志复盘体验、API 密钥页视觉与无障碍、队列降级可观测性、e2e 列表假设清收、规范预算与门禁规则校准。
> **来源**：M76 归档后 backlog 已知边界（M63 日志聚合边界 / M73 API 密钥视觉与可达性 / Redis 同步降级提示缺口 / M62 列表假设同根因族 / 规范预算贴顶与 archive-log 规则漂移）。

## 1. 背景与证据

### 1.1 运行日志复盘体验（M63 残余）

- `repo-history-dialog.vue:525` 与 `run-detail-dialog.vue:650` 均有日志头（标题 / 丢弃提示 / 聚合-原始切换），但视觉回归只覆盖 `scans-run-detail-light.png`，其 fixture run 0 没有 `logs` 字段（`tests/visual/helpers/fixtures.ts:52-88`）→ 日志区未进入取景；暗色下丢弃 Tag 对比度未测。
- 现有 e2e 只用功能断言（日志区高度 / 丢弃提示），无视觉守卫（M63 known-issue「日志头部无视觉基线、暗色 tag 对比度未测」）。

### 1.2 API 密钥页视觉与无障碍（M73 残余）

- `apps/platform/app/pages/api-keys.vue` 有轮换弹窗与 TTL / 宽限期字段，但 `tests/visual/` 无 api-keys 基线；TTL hint 未挂 `aria-describedby`；viewer e2e 只断言无创建入口，未断言无轮换按钮（backlog M73 残余）。
- 已有 e2e 覆盖创建 / 轮换 / 到期状态（`tests/e2e/api-keys.e2e.test.ts`），可复用其 API 写入路径构造视觉数据。

### 1.3 队列降级可观测性

- `queue.service.ts:47-56` 在 Redis 不可用 / 版本过低 / 无消费者时降级 sync 并写 warn 日志；`/api/health` 仅返回版本戳与 schema（`health.get.ts` / `view/health.ts`），编排器与运维无法从健康端点判断当前是 async 还是 sync 降级。
- backlog「Redis 同步降级时 HTTP 进程执行安装的启动提示缺口」：启动日志有 warn，但健康端点无该面。

### 1.4 e2e 列表假设同根因族

- `batch.e2e.test.ts:90-100` 仍以「本轮创建的 2 个仓库恒排最前」用 `rows.nth(0)/nth(1)` 勾选；M76.3 已证实该假设在客户端分页 + `createdAt` 秒级并列下不成立，并把 scan-config / repos-crud 迁移到 `findRepoRow`。
- `abort.test.ts` 全量偶发 1 次未复现，`testing.md §6.18` 已有恢复条件，但缺一次固定复跑入口与结论登记。

### 1.5 文档预算与门禁规则漂移

- `security.md` 25,401 字符（>24,000 健康线，doc-governance 唯一存量 warning）；`dependency-fixer-records.md` 39,981 / 40,000（余量 19 字符）；`archive-log.md` 说明写「新增记录 ≤400 字符」，实际长期记录 800-2,094 字符且从未被审查命中（`doc-governance.md:59` 口径漂移）。

## 2. 范围与非目标

**范围**：上述五类问题的产品侧修复与证据；阶段预算 **10 commits / 28-31 files / 440-650 行新增**（逐原子求和：2+2+3+1+2；5 + 8-10 + 8-9 + 3 + 4；90-120 + 110-150 + 120-180 + 40 + 80-160，M77.5 另删除 160-250 行）。执行期以 `git diff --shortstat` 校准。

**非目标**：

- 不改日志聚合算法、日志接口与运行终态判定；不重排详情页布局。
- 不改 API 密钥生成 / 轮换 / 权限模型；不新增密钥管理能力。
- 不改变队列 async/sync 判定语义；health 只读披露，不新增探测连接。
- 不重写全部 e2e 列表用例；只清收同根因族的 `batch.e2e` 与固定 abort 复跑入口。
- 不调高文档阈值；不重写安全规范条款语义，只做等量压缩与规则校准。

## 3. 设计决策

| 决策 | 结论 | 理由 / 边界 |
|:--|:--|:--|
| D1 日志视觉取景 | 视觉 fixture run 0 注入确定性 logs（info/warn/error + `logsDropped`），扩展 `scans-run-detail` light + 新增 dark 两张基线 | 只重建受影响页；先前置断言日志区与丢弃提示可见，再做截图 |
| D2 API 密钥视觉与可达性 | fixtures 端点新增仅测试可达的 `apiKeys`（固定 `start` / `createdAt` / `expiresAt`；key 为占位哈希），VISUAL_FIXTURES 注入正常 / 即将到期两条（按固定 id upsert，重复运行不新增行）；新建 list light/dark + 轮换弹窗 light 基线；TTL hint 挂 `aria-describedby`；viewer 断言补轮换按钮缺失 | 不能用真实 API 创建（`start` 随机、日期随当天变化 → 二次运行漂移）；不落真实 secret；不改变轮换接口 |
| D3 队列降级可观测性 | `/api/health` 增 `queue: { mode, degradedReason? }`，由队列服务暴露**上次解析结果**（不新建 Redis 连接、不触发 probe）；未初始化时为 `unknown`；**v1 `/api/v1/health` 白名单不含 queue**（契约测试锁定） | 只读披露，不改 readiness 判定；reason 用固定枚举，不泄露连接串；v1 免认证不暴露实例队列状态 |
| D4 e2e 列表假设 | `batch.e2e` 改用 `findRepoRow(owner, name)` 后按行勾选；abort 观察项增加固定复跑入口（`pnpm exec vitest run packages/engine/src/app/abort.test.ts`）与证据登记 | 与 M76.3 同一 helper；不为绿放宽断言；abort 未复现则保持观察 |
| D5 文档预算与规则 | `security.md` 等量压缩到 ≤24,000；`dependency-fixer-records.md` 压到 ≤39,700（留 ≥300 余量）；`doc-governance.md:59` 中 archive-log 的「单条 ≤400 字符」按 doc-governance §6「连续未命中 → 降级 / 删除」删除，保留年份分片规则 | 不新增 / 不调高阈值；压缩保留规则与判据，删重复叙事；删除项写入执行批次说明 |

## 4. 原子映射

| 原子 | 决策 | 主要交付面 |
|:--|:--|:--|
| M77.1 运行日志复盘体验 | D1 | 视觉 fixtures（logs）/ 两张基线 / 前置断言 / README |
| M77.2 API 密钥页视觉与无障碍 | D2 | fixtures 端点 + 类型 + VISUAL_FIXTURES、视觉基线、TTL hint `aria-describedby`、viewer e2e、i18n |
| M77.3 队列降级可观测性 | D3 | 队列服务状态快照、health view / API、v1 白名单断言、platform / observability / deployment 文档、单测 |
| M77.4 e2e 列表假设清收与 flake 收口 | D4 | `batch.e2e`、`testing.md` 复跑入口 / 证据登记 |
| M77.5 文档预算与门禁规则校准 | D5 | `security.md` / `dependency-fixer-records.md` / `doc-governance.md` / `archive-log` 说明 |

## 5. 依赖与顺序

1. M77.1（日志视觉；独立，先建视觉数据）。
2. M77.2（API 密钥视觉 / 可达性；独立，复用 admin storageState）。
3. M77.3（health 字段；独立，避免与 UI 视觉批次同批重建基线）。
4. M77.4（e2e 清收；不依赖前三项，但避免与 M77.1 同时改测试配置）。
5. M77.5（文档预算；最后做，避免规则变化影响前四项的文档）。

## 6. 测试与门禁

- 每原子：定向测试 + `lint:check` + `typecheck`；涉及视觉跑 `test:visual` 并逐张归因（连跑两遍）。
- 平台 UI：受影响 e2e（scans / api-keys / batch）；`pnpm --filter @dependfix/platform build` 前置。
- 文档批次：`gates:docs` 22 项、`check:doc-governance`、`check-doc-size`、`check:orphan-ids`、`lint:md:check`。
- 审计：M77.1 / M77.2 涉及视觉证据面用 `standard`（M77.2 可升 deep），M77.3 `standard`，M77.4 `quick`/`standard`，M77.5 `standard`；归档批次单独审计。

## 7. 残余与后续

- 队列 health 字段只披露「上次解析结果」，不主动探测；多实例下各实例独立，聚合口径留给运维侧。
- API 密钥视觉基线使用占位密钥，真实密钥形态（长度 / 前缀）若变化需同步 fixture。
- `abort.test.ts` 若再次复现，按 `testing.md §6.18` 恢复条件保留日志与 worker 编号，不在本阶段静默 skip。
- 文档压缩为等量回收；后续新增内容仍需按 §4.4 第 29 条控制预算。
