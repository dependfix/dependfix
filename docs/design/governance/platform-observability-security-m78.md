# M78 平台可观测性与凭据安全边界收口设计

> **状态**：已归档（2026-12-10；6 原子全部闭环，执行记录见 [M78 todo 归档分片](../../plan/archive/todo-archive-phases-m78.md)）
> **定位**：跨模块专项设计（platform / engine / mcp / docs）。阶段 6 原子，覆盖运行详情暗色视觉、API 密钥失效态与可访问性断言、liveness 依赖图守卫、MCP 报告取数修复、测试稳定性定性、文档治理小项。
> **来源**：M77 归档后残余（暗色日志块无独立基线 / viewer 断言为空断言 / liveness 守卫仅注释）与 backlog 已知边界（API 密钥失效仍可轮换、MCP `get_last_report`、batch-runs 首行假设、archive 链接语义盲区）及各自权威文档的观察项（provider / 迁移 flake 见 testing.md §6.18、M60 状态见设计索引与设计稿、doc-governance 单位见 §4.2）。

## 1. 背景与证据

### 1.1 运行详情暗色日志视觉缺失

- `alerts.vue:583` 挂载 `run-detail-dialog`（经告警侧栏 `@view-detail` 打开）；其日志块与 `repo-history-dialog` 同构，但 `tests/visual/__screenshots__/` 仅有 `scans-run-detail-{light,dark}.png`（覆盖 `repo-history-dialog`），`run-detail-dialog` 无任何视觉基线（M45.4 / M77.1 已登记盲区）。
- M77.1 已把两处日志块改为主题感知 token 并补齐 `repo-history-dialog` 的 light/dark 基线；`run-detail-dialog` 仅靠样式同源，回归不会被像素比对捕获。

### 1.2 API 密钥失效态仍可轮换 / viewer 断言为空断言

- `apps/platform/server/api/v1/keys/[id]/rotate.post.ts` 只校验存在性与角色，未拒绝 `enabled=false`、已过期或宽限结束的 key（当时 backlog 登记的已知边界，已随本阶段收口）。
- `api-keys.vue` 行内「轮换 / 吊销」仅在 `canManage` 时渲染，但 viewer 列表恒空，`api-keys.e2e.test.ts` 的「无轮换 / 吊销按钮」断言当前卷为空断言（M77.2 残余）。

### 1.3 liveness 依赖图只有注释约束

- `server/services/view/health.ts` 已改为只 import `build-info` / `schema-drift` / `queue/queue-status`，但「不得 import `queue.service`」仅靠注释（M77.3 残余）；无机器守卫，后续改动拉回 worker / database 依赖不会被检出。

### 1.4 MCP `get_last_report` 取到趋势索引而非最近报告

- `packages/mcp/src/tools/get-last-report.ts` 对报告目录做非递归 `readdirSync().sort()` 取末项；标准归档布局下顶层只有 `dependfix-reports/index.json`（趋势索引），返回的不是最近 RunResult（backlog 已知边界）。

### 1.5 测试稳定性残余

- `batch.e2e.test.ts` 的 batch-runs 列表原按首行取本轮批次（`createdAt DESC, id DESC`，秒级并列由 id 决定）→ 已改为批次深链 + 唯一展开行锚定（见 §7 与 testing.md §6.18）。
- `pr-checks` provider 日志视觉用例 2026-12-09 出现 2 次失败、随后 4 次全绿，未定位（testing.md §6.18 已登记观察；2026-12-10 隔离 10 轮未复现）。
- 全量 `pnpm test` 的 `CreateInitialSchema` 超时样本已随本阶段隔离 10 轮复跑（未复现，保持观察项）。

### 1.6 文档治理小项

- `docs/design/governance/index.md:53` 与 `platform-page-decomposition.md:3` 同写「🔶 进行中（M60.1 落地）」，M60 已归档，状态与事实不符（两处需同批校准）。
- `doc-governance.md §4.2` archive-log 行「主约束 = 行数」但说明写「字符预算」，单位表述歧义（M77.5 已删除单条字符阈值，未清单位）。
- `check:docs` 的归档链接语义盲区：链接文字点名已迁出章节而目标仅为文件顶部时，门禁只看目标存在性（当时 backlog 2026-11-16 登记的盲区，已随本阶段收口）。

## 2. 范围与非目标

**范围**：上述六类问题的产品侧修复、机器守卫与证据；阶段预算 **11 commits / 27-32 files / 480-740 行新增**（逐原子 2+2+1+2+2+2；4-5+6-7+2+4-5+6-7+5-6；80-120+100-150+40-60+80-120+100-160+80-130）。执行期以 `git diff --shortstat` 校准。

**非目标**：

- 不改运行详情 / 告警侧栏的布局与交互结构；不重排日志块。
- 不改 API key 生成 / scope / 宽限期语义；失效 key 轮换改为拒绝（`409`），不新增管理能力。
- 不改 liveness 响应字段与 readiness 判定。
- 不改 MCP remote 后端；只修本地报告取数。
- 不为 flake 放宽超时 / 断言；不复现时只登记证据与恢复条件。
- 不重写 M60 设计正文；只校准状态与未证实边界。
- 不改 `check:docs` 解析器语义（链接语义盲区走文档规则 + review 检查点）。

## 3. 设计决策

| 决策 | 结论 | 理由 / 边界 |
|:--|:--|:--|
| D1 运行详情视觉 | 在 alerts 视觉用例内打开「告警 → 侧栏 → 运行详情」链路，新增 `run-detail-dark` 基线（必要时补 light）；前置断言日志区三要素 | 复用既有 fixtures 与 M77.1 日志数据；不新增测试文件；不改变详情布局 |
| D2 失效 key 轮换 | 后端对 `enabled=false` / 已过期 / 宽限结束返回 `409 API_KEY_INACTIVE`（不生成新 key、不写审计成功）；前端隐藏其轮换入口；viewer 断言改为「mock 列表有行时仍无轮换 / 吊销按钮」 | 语义：失效 key 无法认证，轮换只会产生无法解释的新 key；管理员应走创建或恢复流程。不改创建 / 吊销语义 |
| D3 liveness 守卫 | 源码文本单测（复用 `sentry-config-guard` 模式）断言 `view/health.ts` 的 import 仅 `build-info` / `schema-drift` / `queue-status`，且不含 `queue.service` / `database` | 机器守卫优先于注释；不引入 ESLint 配置分叉 |
| D4 MCP 取数 | 递归扫描 `YYYY-MM/<runId>/summary.json`（跳过 `index.json`），按 `YYYY-MM + runId` 取最大；顶层 `*.json` 作为向后兼容回退 | runId 为雪花 ID 可按字典序；仍只读，不改报告生成 |
| D5 测试稳定性 | `batch-runs` 行改为按批次 id 锚定；provider 视觉 flake 做 10 轮隔离 + 全量复跑，未复现则登记（不写已修复）；`CreateInitialSchema` 做 10 轮隔离复跑并回填观察项 | 与 M76.3 / M77.4 同口径；不降超时、不加 skip |
| D6 文档小项 | 设计索引 M60 行与 M60 设计稿状态行同改「部分落地（M60.1–M60.5 已闭环，M60.4 的 gated report-only 与真实镜像构建未证实）」；doc-governance archive-log 行的 `主约束` 由「行数」订正为「字符」（阈值 200,000 / 260,000 与脚本不动，行数阈值指向文档规范 §3）；`documentation.md` 新增「链接文字点名章节时目标须对齐」规则并在 review 检查点矩阵登记检查动作 | 不新增脚本门禁；状态行属元信息，与「不重写正文」不冲突；单位口径以 `check-doc-governance` 的实际计量（字符）为准，原「改行数预算」口径已由 AC2 改判取代 |

## 4. 原子映射

| 原子 | 决策 | 主要交付面 |
|:--|:--|:--|
| M78.1 运行详情暗色日志视觉 | D1 | visual 用例（alerts → 侧栏 → 详情）、`run-detail-*` 基线（4-5 files）、README |
| M78.2 API 密钥失效态与可达性 | D2 | rotate 端点 + 单测、api-keys 页面、e2e（viewer / 失效态） |
| M78.3 liveness 依赖图守卫 | D3 | 源码文本守卫用例、health 注释 / 文档指针 |
| M78.4 MCP 最近报告取数 | D4 | `get-last-report.ts` + 单测、MCP README / 参考文档 |
| M78.5 测试稳定性定性 | D5 | batch-runs 列表锚定、provider 视觉 / 迁移 flake 复跑证据、testing.md |
| M78.6 文档治理小项 | D6 | 设计索引 + M60 设计稿状态行、doc-governance 单位、documentation.md + 检查点矩阵 |

## 5. 依赖与顺序

1. M78.1（视觉；独立，复用 M77.1 日志夹具）。
2. M78.2（凭据语义；独立，先改后端再改前端 / e2e）。
3. M78.3（守卫；独立，1 文件用例）。
4. M78.4（MCP；独立）。
5. M78.5（测试稳定性；依赖 M78.1 的视觉套件稳定后再跑全量轮次）。
6. M78.6（文档最后，避免规则变化影响前五项文档）。

## 6. 测试与门禁

- 每原子：定向测试 + `lint:check` + `typecheck`；改 `packages/*/src` 后 `pnpm -r build` 再 typecheck；MCP 改动跑 `pnpm --filter @dependfix/mcp test`。
- M78.1：`test:visual` 连跑两遍 + 注入式反例标定；受影响基线逐张归因。
- M78.2：rotate 端点单测（禁用 / 过期 / 宽限结束 / 正常）、`api-keys.e2e`（viewer mock 行、失效入口）。
- M78.3：守卫用例负例（注入 `queue.service` import 必须失败）。
- M78.4：临时报告目录用例（归档布局 / 顶层平铺 / 空目录）。
- M78.5：`--repeat-each` / 10 轮隔离的轮次与恢复条件写入 testing.md，明细证据写 `artifacts/`；全量 e2e 定向。
- M78.6：`gates:docs`、`check:doc-governance`、`check-doc-size`、`check:orphan-ids`、`lint:md:check`。

## 7. 残余与后续

- M78.1 只覆盖 1440×900；390 与 en-US 文本宽度仍为已知边界。
- M78.2 不改「已吊销 key 的再创建」流程；多组织下 `API_KEY_INACTIVE` 的错误码文案需 i18n 双语。
- M78.3 守卫是源码文本断言，不覆盖运行时动态导入；运行时依赖面仍由 CI bundle 观察。
- M78.4 报告目录若出现非 `YYYY-MM` 分片，回退顶层扫描并保持只读。
- M78.5 flake 若 10 轮仍不复现，保持观察项，不写成已修复。证据落点：`testing.md` 当前 199 行（健康上限 200），详细输出写 `artifacts/`，正文只留轮次与恢复条件；超线时等量压缩既有条目，不调阈值。
- Axiom 远程日志聚合：用户 2026-12-10 确认账号可用并选定 `dependfix` 数据集；M78 保持 6 原子，Axiom 另开 M79（已于 2026-12-12 归档，见 [M79 设计稿](./axiom-remote-logging-m79.md) 与 [归档分片](../../plan/archive/todo-archive-phases-m79.md)）。
