# 删除类操作统一二次确认（2026-12-20）

> 背景：用户 2026-12-20 反馈平台删除操作缺少一致的二次确认。本设计冻结删除类入口的统一交互合同、组件 / 状态机边界与验证口径。

## 1. 入口盘点

| 页面 / 入口 | 原状 | 本次处置 |
| :-- | :-- | :-- |
| `pages/repos/index.vue` 单条删除 | 直接调用 `DELETE /api/repos/[id]` | 接入统一确认对话框 + 提交态 |
| `pages/credentials.vue` 单条删除 | 直接调用 `DELETE /api/credentials/[id]` | 同上 |
| `pages/schedules.vue` 单条删除 | 直接调用 `DELETE /api/schedules/[id]` | 同上 |
| `pages/users.vue` 单条删除 | `useConfirm()` 有确认，但确认后立即关闭，无 busy / 对话框内失败重试 | 迁移到统一对话框与状态机 |
| `pages/api-keys.vue` 吊销 | `useConfirm()` 有确认，但无 busy / 失败重试 | 同上（标题 / 说明 / 危险按钮） |
| `pages/settings.vue` 解绑账号 | `useConfirm()` 有确认，但无 busy / 失败重试 | 同上 |
| 其他“清空 / 移除” | 筛选重置、选择栏清空、表单 TagsInput 删除标签、设备级偏好重置均为本地状态 / 未提交改动；`batch-runs` 续跑 / 强制失败不是删除且已有独立确认 | 不纳入删除确认（不改变既有语义） |
| 批量删除 | 平台当前无批量删除 API / 入口 | 无入口可接入；说明文本仍支持数量 / 范围插值 |

## 2. 交互与组件合同

- **组件**：`app/components/confirm-delete-dialog.vue` 基于 `CaomeiDialog`：
  - `title` / `description` 明确删除对象、范围与不可恢复性（仓库声明级联删除扫描历史 / 告警结果 / PR Check；凭据声明关联仓库失联；计划 / 用户 / 密钥 / 解绑声明各自后果）；
  - 确认按钮 `variant="primary" tone="danger"`（危险实底），取消按钮 `variant="secondary"` 且位于确认之前；
  - 打开时初始焦点显式落在取消按钮（安全操作），避免误触 Enter 直接删除；Esc / 点击遮罩遵守 `CaomeiDialog` 默认关闭约定；
  - 提交中 `loading`：确认按钮 busy 且两按钮禁用，`closable` / `closeOnOverlay` / `closeOnEsc` 关闭，状态机同时忽略重复打开 / 关闭 / 提交；
  - 失败时对话框保留，`CaomeiMessage role="alert" tone="danger"` 展示错误并允许重试；成功后关闭并由页面刷新列表 / 状态。
- **状态机**：`app/composables/use-delete-confirmation.ts` 统一 `openWith` / `clear` / `onOpenChange` / `run`；页面只提供目标元数据与删除任务 / 错误格式化。`deleteErrorMessage` 优先取服务端 `data.message`，其次 `Error.message`，兜底 `common.errors.unknown`。
- **a11y / i18n**：`CaomeiDialog` 的 title / description 提供可访问名称与描述（`role="dialog"` + `aria-labelledby` / `aria-describedby`），错误使用 `role="alert"`；zh-CN / en-US 同步新增 `*.confirm.deleteTitle/deleteDescription`、`apiKeys.revokeTitle/revokeDescription`、`settings.confirm.unlinkTitle/unlinkDescription`。

## 3. 验证

- 单元测试：`app/composables/use-delete-confirmation.test.ts` 覆盖取消不调用、成功关闭、提交中防重、失败保留可重试、错误提取（4 passed）。
- e2e：`tests/e2e/delete-confirmation.e2e.test.ts` 覆盖仓库 Esc / 取消 / 遮罩 / Enter 不删除与确认刷新、凭据提交中禁用与失败重试、定时计划与用户取消 / 确认闭环；既有 `credentials-crud` / `repos-crud` / `api-keys` 删除用例同步更新（4 + 33 passed）。
- 真实浏览器 UI 验证：仓库删除确认框在 desktop 1440×900 / mobile 390×844 × light / dark 四组合下均在视口内、无横向溢出、危险按钮实底红、取消不删除、确认后刷新；证据 `artifacts/ui-review/2026-12-20-delete-confirm/`（`evidence.json` + 4 张截图）。

## 4. 边界

- 无第三方绑定账号 e2e 夹具：`settings` 解绑走统一组件 / 状态机与单元测试覆盖，未做页面级 e2e。
- 未新增永久视觉基线（确认框为交互态；由 e2e / 真实浏览器审计覆盖）。
