# 扫描偏好设计（设备级 + 账号跨设备默认）

> 状态：✅ 已落地（设备级 2026-10-07 M37.2；账号跨设备默认 2026-12-02 M71.4）
> 提出：2026-10-05（用户诉求 —— 单仓库 / 批量扫描每次都要重选 `mode` / `severity`，重复操作多）
> 来源：[issue #136](https://github.com/dependfix/dependfix/issues/136)（2026-10-15 已关闭 —— 设备级「记住上次选择 + 自定义默认」随 M37.2 交付；跨设备默认已于 2026-11-30 上收并由 M71.4 交付（归档见 [M71 分片](../../plan/archive/todo-archive-phases-m71.md)），组织级默认未上收〔依赖 backlog 的 D3 多租户 / D1 仓库级权限〕）
> 范围：`apps/platform` 前端（composable + 单仓库 / 批量弹窗接线 + 设置页卡片）与**用户级偏好服务端**（新实体 / 迁移 / `/api/scan-preferences`）；**不改**扫描触发 API 契约
> 关联：[M37](../../plan/archive/todo-archive-phases-m37.md#m37-运行可观测性与体验记忆-m37-1-m37-6-全部已闭环-2026-10-08-归档)（M37.2 已闭环归档）、[roadmap.md §M37](../../plan/archive/roadmap-phases-m0-m38.md#m37-运行可观测性与体验记忆-2026-10-06-用户决策方案-b-2026-10-08-已闭环-归档)、[platform.md §7.3](../../standards/platform.md#_7-3-utility-抽取与跨组件共享)、[M71 归档分片](../../plan/archive/todo-archive-phases-m71.md)（M71.4 服务端跨设备默认，2026-11-30 上收）

## 1. 背景与问题

单仓库扫描配置弹窗（`repos.vue` + `scan-config-dialog.vue`）与批量扫描弹窗（`use-repo-batch-scan.ts`）在每次打开时把 `mode` / `severity` 重置为硬编码默认（`report-only` / `high`）。日常运维中用户往往固定使用某种组合（例如「修复并建 PR + 全部」），每次都需重选，且切换仓库时无法沿用。

## 2. 目标与非目标

**目标**

- 单仓库 / 批量弹窗的 `mode` / `severity` 在会话间保留（设备级）。
- 支持可配置的**显式默认**，并提供一键重置。
- 支持**账号跨设备默认**（用户级服务端），同一用户换设备 / 换浏览器时沿用同一默认。
- 解析优先级明确且可单测：**本设备显式默认 > 账号跨设备默认 > 上次选择 > 硬编码兜底**。

**非目标**

- 不改 `/api/repos/{id}/scan` 与 `/api/repos/batch-scan` 契约。
- 不改仓库级 `aiEnabled` / `aiTrigger` 继承语义。
- **不**将偏好沿用至计划（schedule）默认——计划表单有自己的默认值。
- 不做组织级统一默认（依赖 D3 多租户 / D1 仓库级角色，二者均在 backlog；组织级默认本身未上收）；账号跨设备默认已于 2026-11-30 上收（M71.4）并交付，见 [M71 归档分片](../../plan/archive/todo-archive-phases-m71.md)。
- 服务端默认不是强制策略：扫描弹窗仍可逐次改选，本设备设置始终优先。

## 3. 方案（方案 C 混合）

用户 2026-10-06 决策：localStorage 记住上次选择 + 可选配置化默认 + 重置，**无服务端实体**。

### 3.1 数据模型

单一 localStorage 键 `dependfix-scan-preferences`，值为 JSON 对象（字段全部可选）：

| 字段 | 写入方 | 含义 |
|:--|:--|:--|
| `defaultMode` / `defaultSeverity` | 设置页「扫描偏好」卡片 | 显式默认（用户主动配置） |
| `lastMode` / `lastSeverity` | 单仓库 / 批量扫描**提交**时 | 上次实际提交的操作 |

- 读取时逐字段校验（非枚举值丢弃，脏数据不整段失败）；全部字段为空时移除键。
- 「未设置」在设置页下拉中用哨兵值 `__auto__` 表示（caomei `SelectItem` 不接受空串 `value`），选中即清除该维度显式默认。

### 3.2 优先级解析

两维度**独立**解析：`defaultMode ?? serverMode ?? lastMode ?? 'report-only'`（severity 同理 → `'high'`）。
`resolveScanDefaults(preferences, serverDefaults)` 同时返回 `modeSource` / `severitySource`（`default` / `server` / `last` / `fallback`），供设置页与扫描弹窗提示「当前生效 / 默认值来源」口径。

排序理由：显式设置（本设备）> 账号级显式设置 > 隐式记忆（上次选择）> 系统兜底。把「上次选择」放在账号默认之后，
是为了让跨设备默认真的跨设备生效——否则任一台设备随便扫一次就会永久压过账号默认。

### 3.3 写入时机

- **显式默认**：设置页选择即写（无保存按钮，与语言偏好卡片一致）。
- **上次选择**：扫描**提交**时记录（弹窗打开 / 关闭不写）——「上次选择」= 上次实际执行的操作；提交失败也记录（用户下次重试仍用同组合）。
- **重置**：设置页「重置本设备偏好」清空本设备显式默认与上次选择 → 回退账号默认 / 硬编码兜底。

### 3.4 SSR 与可测性

- `preferences` 初始为空对象（构造期**不读**存储），由页面 `onMounted` 或打开弹窗时 `resolveDefaults()` 填充 → SSR 首帧与客户端值一致，无 hydration 错配。
- 存储以可选参数注入（缺省解析 `localStorage`；SSR / 无 `localStorage` 环境为 null → 回退兜底）；**存储解析与读写全路径纳入 try/catch**（安全策略下访问 `localStorage` 本身即抛错，不得冒泡打断「提交前记录偏好」这一调用方主流程）。
- 单测注入内存实现 + 抛错 getter 覆盖读写 / 脏数据 / 抛错分支（vitest node 环境无 `localStorage`）。

### 3.5 UI 落点

- `apps/platform/app/composables/use-scan-preferences.ts` —— 偏好单一事实源（类型 / 常量 / 纯函数解析 / 存储读写 / composable）。
- `apps/platform/app/utils/scan-options.ts` —— 模式 / 严重级别下拉选项（单仓库弹窗、批量弹窗、设置页三处共用；取值与 `SCAN_MODES` / `SCAN_SEVERITIES` 单测断言一致）。
- `repos.vue`（`openScanConfig` 解析默认 + `submitScanConfig` 记录）、`use-repo-batch-scan.ts`（`openBatchScan` / `submitBatchScan` 同上）。
- `repos.vue` 的两个入口（单仓库 / 批量）都在打开弹窗前 `await ensureScanServerDefaults()`（首次加载共享同一 promise，失败允许下次重试），避免慢加载时用兜底值并标错来源。
- `settings.vue`「扫描偏好」卡片分两块：**跨设备默认（保存到账号）**（`#scanServerMode` / `#scanServerSeverity`，选中即 PUT；加载失败显示错误态）+ **本设备覆盖**（`#scanDefaultMode` / `#scanDefaultSeverity` + 重置 + 生效口径提示）。
- `scan-config-dialog.vue` / `repo-batch-scan-dialog.vue` 新增 `preferenceHint` 展示行（默认值来源；取值仍全部来自父级 prop，无硬编码默认依赖）。

### 3.6 账号跨设备默认（M71.4，2026-12-02）

**D4 决策**：偏好载体取**独立用户偏好表**（每用户一行），不扩展组织配置——偏好是用户级、与组织隔离无关；
与既有 `notification_preference`（每用户多行）同构，迁移与巡检口径一致。「默认值」语义 = 非强制、可逐次覆盖。

**数据模型**：新表 `scan_preference`（迁移 `CreateScanPreference3700000000000`）

| 列 | 类型 | 说明 |
|:--|:--|:--|
| `id` / `created_at` / `updated_at` | 同 `BaseEntity` | 雪花 ID + 时间戳 |
| `user_id` | varchar(36) | 唯一索引 `idx_scan_preference_user`（每用户一行，防并发重复 upsert） |
| `mode` | varchar(32) NULL | `report-only` / `fix` / `fix-and-pr`；`NULL` = 未设置 |
| `severity` | varchar(32) NULL | `critical` / `high` / `medium` / `all`；`NULL` = 未设置 |

**API 契约**（`requireAuth`，userId 恒取会话）：

| 端点 | 语义 |
|:--|:--|
| `GET /api/scan-preferences` | 返回 `{ mode: ScanMode \| null, severity: ScanSeverity \| null }`；无行 → 双 `null` |
| `PUT /api/scan-preferences` | 字段级更新本人偏好（省略 = 保持原值，`null` = 清除该维度）；至少一个字段；`.strict()` 拒绝未知键（如 `userId`）→ 400 `SCAN_PREFERENCE_VALIDATION_FAILED` |

**权限边界**：只读写本人行，接口不接受他人 userId 参数，故不存在「A 读写 B」的通道（越权用例断言 B 读 A 视为未设置）。
任何角色（含 viewer）都可设置本人偏好——它只影响本人扫描入口默认值，不改变权限或执行参数。

**前端**：`loadScanServerDefaults()` 返回 `{ defaults, ok }`，登录态 / 网络失败 fail-open（`ok=false`，`{}`）→ 扫描入口不阻塞；
设置页据 `ok=false` 展示加载失败态。保存走 `saveScanServerDefaults(patch)`，**字段级补丁**（只发被改维度）且失败**上抛**：
整份快照在「读取失败 / 多标签页旧快照」时会把本端不知道的维度写成 `null`，静默清空账号默认——这是必须避免的组合；
服务端响应仍是整行，保存成功后回填真实状态。保存中再次变更记入待补跑补丁，不静默丢弃。
扫描页在打开弹窗前 `await` 首次加载（失败可下次重试），扫描弹窗底部展示「默认值来源：模式 …… · 严重级别 ……」，
避免账号默认被误读为强制策略。

## 4. 验收（已达成）

- [x] 单仓库 + 批量弹窗 `mode` / `severity` 会话间保留（刷新与同页重开均生效）
- [x] 无偏好时回退硬编码默认（`report-only` / `high`）
- [x] 「本设备显式默认 > 账号跨设备默认 > 上次选择 > 硬编码兜底」优先级 + 重置能力（含设置页「未设置」清除）
- [x] 同一用户两个浏览器上下文读到同一账号默认；本设备显式选择优先且清除后回落账号默认（e2e）
- [x] 未登录 / 无默认 / 请求失败均回退既有行为（fail-open，不阻塞扫描）
- [x] 跨用户隔离：只读写本人行，`GET` 他用户视为未设置；`PUT` 未知键 400（定向服务端用例）
- [x] zh-CN / en-US i18n 双侧同步；扫描弹窗标注默认值来源
- [x] composable 单测覆盖优先级解析 / 回退 / 重置 / 服务端传输 fail-open；SSR 首帧不读存储
- [x] e2e 覆盖偏好记忆 / 显式默认优先级 / 重置回退 / 批量弹窗同源解析 / 账号跨设备默认跨上下文

## 5. 风险与残余

- 设备级「上次选择」仍不跨设备（设计如此：隐式记忆不参与跨设备同步，只有显式默认同步）。
- 账号默认读取只发生一次（页面挂载），同页其它标签页修改后需刷新生效；并发保存以最后一次 PUT 为准。
- 跨库（PG / MySQL）只新增表与唯一索引，SQLite 实跑，其余按既有边界登记。
- 写入为字段级合并，多设备同时保存不同维度不会互相覆盖；同一维度仍为 last-write-wins（无版本号 / ETag）。
- 表无 `organization_id` 与用户外键：D3 多租户 / 用户删除通道落地时需加列回填 + 同步清理该表（与 `notification_preference` 同口径）。
- localStorage 被清理 / 隐私策略禁写 → 静默回退硬编码兜底，功能不报错。
- 「上次选择」为设备级且隐式（用户可能感知不到）→ 设置页展示「当前生效」提示缓解。
- 计划（schedule）默认不受影响 → 与用户「不将偏好沿用至 schedule」的边界一致。

## 6. 关联文档

- [platform.md §7.3 Utility 抽取与跨组件共享](../../standards/platform.md#_7-3-utility-抽取与跨组件共享)（有状态 composable 的 SSR 与可测性约定）
- [platform.md §7.4 caomei-ui 接线约定](../../standards/platform.md#_7-4-caomei-ui-接线约定)（`SelectItem` 不接受空串 `value`）
- [M71 归档分片](../../plan/archive/todo-archive-phases-m71.md)（M71.4 服务端跨设备默认，2026-11-30 上收）
