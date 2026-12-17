# 平台权限与交付链路可信收口设计（M83 设计稿）

> 状态：✅ 已归档（2026-12-18；M83 六原子全部闭环，阶段正文见 [todo 归档分片](../../plan/archive/todo-archive-phases-m83.md) / [roadmap 归档分片](../../plan/archive/roadmap-phases-m83.md)）
> 来源：用户 2026-12-17 方向选择 B+C（M83 = 平台权限与交付链路可信；文档国际化续作 A 留待下期）；
> 规划见 [todo 归档分片](../../plan/archive/todo-archive-phases-m83.md)；关联 [platform-auth-users.md](./platform-auth-users.md) /
> [pr-delivery-closure.md](./pr-delivery-closure.md) / [platform-image-variants.md](./platform-image-variants.md) /
> [Git 规范](../../standards/git.md) / [测试规范](../../standards/testing.md)
> 范围：仓库级管理员 `repo_admin` 与 `RepositoryAccess`、固定分支单线交付、平台侧同告警尝试计数、
> 平台 self-scan 基线红排查与 engines / CI 运行时一致性门禁。

## 1. 背景与目标

M82.6 已把 6 个 `package.json` 的 `engines.node` 抬到 2026-12-07 安全基线，平台权限仍停在三角色全局租户
（`guard.ts:7-8` 注释明确 `repo_admin` 登记 backlog），而仓库级授权、固定分支交付、平台尝试计数与自扫描基线红
仍缺契约。本设计冻结四条线的实现边界，供 M83.2–M83.6 逐原子落地：

1. **权限**：`repo_admin` 仅可写 `RepositoryAccess` 命中的仓库，读面仍为组织内可读。
2. **交付**：自动修复分支统一到 `dependfix/auto-fix`，同仓单线 PR 复用 / 更新，兼容旧 `dependfix/auto-fix-<fp8>`。
3. **计数**：平台交付链读写同告警尝试标记，关闭未合并 PR 消耗额度，第 3 次起跳过；强制重试沿用 `retryFailed`。
4. **基线**：按证据定位平台 self-scan 的 `better-sqlite3@13.2.0` 安装失败根因；engines 与 CI 运行时加一致性门禁。

## 2. 决策总览（D1–D6）

| 编号 | 决策（默认值；D 阶段调整须留痕） | 约束 |
|:--|:--|:--|
| D1 | `repo_admin` 为全局角色 + `RepositoryAccess(userId, repositoryId, createdAt)` 关联表；admin / org_admin 全量写，repo_admin 仅关联仓库可写，viewer 只读；读面保持组织内可读 | 新增仓库访问管理端点；仓库编辑入口分配仓库管理员（只列 `repo_admin` 用户）；用户角色选项增 `repo_admin`；删用户 / 仓库级联清理关联行；不新增多租户组织模型 |
| D2 | 自动修复固定分支统一为 `dependfix/auto-fix`；同仓单线 PR：同指纹复用、异指纹原地更新（push 固定分支 + 更新标题正文），旧指纹分支按 legacy 识别与清理 | PR 正文头写指纹标记；关闭态 PR 不阻塞重新创建；旧 `dependfix/auto-fix-<fp8>` 兼容识别 |
| D3 | 平台 `deliveryOwner='platform'` 且创建 PR 的运行启用引擎尝试判定与 `attemptRepo`；平台写 PR 正文尝试标记；强制重试由平台请求显式传入 `retryFailed` | 不新建持久计数表；不提高尝试上限（2 次已关闭 / 第 3 次跳过）；report-only / 不建 PR 运行不启用 |
| D4 | 旧 `dependfix/auto-fix-<fp8>` 分支与 PR 识别为 legacy（按指纹 supersede / 清理）；前缀匹配面全部兼容固定分支与 legacy | 不回溯删除目标仓库既有分支；默认分支保持非快进语义 |
| D5 | self-scan 先最小诊断（self-scan 日志 + 容器探针 + 本地对照）再按证据修复；slim 默认与镜像体积不变 | 不改基础镜像 tag / digest、不跳过验证链、不降级 `better-sqlite3` 到 Node 26 不兼容版本 |
| D6 | 新增单测断言当前 Node 满足根 `engines.node`，并校验 6 个 `package.json` engines 一致；CI `node-version: lts/*` 默认保持，实测不满足则钉可达基线 | 不新增 22 / 24 / 26 多线 matrix；2026-12-17 实测 `lts/*` = 26.13.1 不满足，已钉 26.15.0 |

## 3. 工作线一：仓库级管理员与访问关联（D1）

### 3.1 数据模型与迁移

- 新增实体 `apps/platform/server/entities/repository-access.ts`：
  - 列：`id`（BaseEntity）、`userId`、`repositoryId`、`createdAt`。
  - 类级索引（TypeORM 1.x 必须声明在类级）：复合唯一索引 `(userId, repositoryId)`，另对 `repositoryId` 建普通索引供仓库级级联清理查询。
  - 不建外键级联依赖；删除 / 降级时的清理点冻结为三处（幂等）：① 仓库 `DELETE /api/repos/[id]` 的
    `deleteRepository` 在事务内按 `repositoryId` 删除关联行；② `auth.ts` 的 `databaseHooks.user.delete.after`
    按 `userId` 删除关联行（better-auth 1.7.30 的 `internalAdapter.deleteUser` 经 `deleteWithHooks` 触发，
    覆盖 admin 插件的 `remove-user` 路径；用户侧无平台自建 DELETE handler）；③ `databaseHooks.user.update.after`
    在用户角色不再为 `repo_admin` 时按 `userId` 清理关联行（防降级残留 / 重新提升后旧授权复活）。
    不新增专用清理端点。
- 迁移：新迁移文件（`apps/platform/server/database/migrations/<ts>-CreateRepositoryAccess.ts`），
  创建 `repository_access` 表与两个类级索引，`up` / `down` 幂等（SQLite 二次运行不报错）。
  迁移注册到 `server/database/index.ts`，实体注册到 `entities` 数组。
- 存量库升级：无关联行即无写权限（默认最小权限），无需回填。
- `Role` 扩展：`guard.ts` 的 `Role` 含 `admin | org_admin | repo_admin | viewer`；
  `auth.ts` 中**本地访问控制映射** `const adminRoles` 增 `repo_admin: adminAccessControl.newRole({ user: [], session: [] })`
  （无用户管理权限），插件参数 `adminRoles: ['admin']` 保持不变，`roles: adminRoles` 使 better-auth `setRole`
  接受自定义 `repo_admin` 角色；仅 admin 可调用用户管理端点。

### 3.2 权限解析与统一 helper

- `requireRole(event, roles)` 保持原语义。
- 新增 `requireRepoAccess(event, repositoryId)`（无额外 options；单仓库目标）：
  1. `requireAuth` 取会话用户；
  2. `admin` / `org_admin` → 允许（调用方仍执行既有 `requireOrgResource` 校验仓库归属当前组织）；
  3. `repo_admin` → 查 `RepositoryAccess` 命中 `(userId, repositoryId)` 才允许，否则 403 `REPO_ACCESS_DENIED`；
  4. `viewer` / 未知角色 → 403 `FORBIDDEN`。
- 端点检查顺序冻结（避免状态码漂移）：
  - 仓库主资源端点（`PUT/DELETE /api/repos/[id]`、`POST /api/repos/[id]/scan`、`POST /api/repos/[id]/ai-config`）：
    先基础角色门（admin / org_admin / repo_admin 可进入，viewer 403）→ 查仓库（不存在 404 `REPO_NOT_FOUND`）
    → `requireOrgResource`（组织不匹配 403）→ `repo_admin` 走 `requireRepoAccess`（未关联 403 `REPO_ACCESS_DENIED`）。
  - 子资源端点（`PATCH /api/pr-checks/[id]`、`POST /api/pr-checks/[id]/retry`、`POST /api/runs/[id]/retry`）：
    先基础角色门 → 查子资源（不存在 404）→ 查所属仓库（不存在 404）→ `requireOrgResource` → `repo_admin` 走
    `requireRepoAccess`（未关联 403）。`repo_admin` 对已存在但未关联资源为 403、不存在 id 为 404；读面组织内可读，
    该存在性区分不构成新的信息泄露，不再声称 404/403 不可区分。
  - 全局 / 组织级写端点：直接 `requireRole(event, ['admin', 'org_admin'])`，`repo_admin` / viewer 均 403。
- 访问管理端点（冻结为独立端点，避免把用户列表塞进仓库表单契约）：
  - `GET /api/repos/[id]/access`（admin / org_admin）：返回 `{ users: [{ id, email, name }], userIds: string[] }`；
    `users` 仅列全局角色为 `repo_admin` 的用户（只读必要字段）；`userIds` 为当前已分配且仍为 `repo_admin` 的关联。
  - `PUT /api/repos/[id]/access`（admin / org_admin）：body `{ userIds: string[] }`；
    校验每个 id 均存在且 `role === 'repo_admin'`（否则 400），按差集增删关联行（事务 / 幂等）。
    不新增专用清理端点；仓库与用户删除及角色离开 `repo_admin` 分别按 §3.1 三处清理点级联。
- 写端点矩阵（按实际方法与路径；`BatchRepo` = 以仓库 id 列表为目标）：

| 端点 | admin | org_admin | repo_admin | viewer / 未登录 |
|:--|:--:|:--:|:--|:--|
| `POST /api/repos`、`POST /api/repos/batch`（全局创建 / 导入） | 允许 | 允许 | 403 | 403 / 401 |
| `PUT /api/repos/[id]`、`DELETE /api/repos/[id]` | 允许 | 允许 | 仅关联仓库 | 403 / 401 |
| `POST /api/repos/[id]/scan`、`POST /api/repos/[id]/ai-config` | 允许 | 允许 | 仅关联仓库 | 403 / 401 |
| `POST /api/repos/batch-scan`（BatchRepo） | 允许 | 允许 | 仅当请求的全部 `repositoryIds` 均关联（任一未关联 403） | 403 / 401 |
| `PATCH /api/pr-checks/[id]`、`POST /api/pr-checks/[id]/retry` | 允许 | 允许 | 仅所属仓库关联 | 403 / 401 |
| `POST /api/runs/[id]/retry` | 允许 | 允许 | 仅所属仓库关联 | 403 / 401 |
| `GET /api/repos/[id]/access`、`PUT /api/repos/[id]/access`（访问管理） | 允许 | 允许 | 403 | 403 / 401 |
| 全局 / 组织级写：credentials*、schedules*（POST / PATCH / DELETE / trigger）、`POST /api/pr-checks/poll`、`POST /api/batch-runs/[id]/resume`、organizations 设置 / AI 配置、v1 keys（POST / DELETE / rotate）、平台通知测试 | 允许 | 允许 | 403 | 403 / 401 |
| `POST /api/batch-runs/[id]/force-fail`、用户管理（`/api/auth/admin/*`） | 允许 | 403 | 403 | 403 / 401 |

- 读端点冻结：
  - **普通读面**（`requireAuth`，组织内可读、不按仓库过滤）：alerts、repos GET、credentials GET、runs GET、runs logs、
    dashboard、pr-checks GET、batch-runs GET、scan-history、scan-preferences（本人）、notification-preferences（本人）等；
    admin / org_admin / repo_admin / viewer 均可读；`repo_admin` 对未分配仓库返回 viewer 视图。
  - **保留 admin / org_admin 门槛的敏感读端点（不因 M83.2 扩大）**：`GET /api/audit-events`、`GET /api/notifications`、
    `GET /api/organizations/current/notification-settings`、`GET /api/schedules`、`GET /api/schedules/[id]`、
    `GET /api/schedules/monitor-status`、`GET /api/sandbox/self-check`、`GET /api/v1/keys`、`GET /api/repos/importable`；
    `repo_admin` / viewer 访问均 403。

> 注：`repo_admin` 的「写面」仅覆盖 Repo / BatchRepo 两列；组织级与全局写（schedules、credentials、组织设置）
> 不归属单仓库，保持 admin / org_admin 门槛。读面「组织内可读」只适用于普通读面，不改变既有敏感读端点门槛。

### 3.3 前端入口与 i18n

- `app/pages/users.vue`：角色下拉新增 `repo_admin`（`ROLES` 数组与角色 tone 映射），选项仅 admin 可达
  （better-auth 原生 `/api/auth/admin/*`）；角色标签复用 `common.role.repoAdmin`。
- 仓库编辑入口（`repo-form-dialog.vue`）：admin / org_admin 可编辑「仓库管理员」多选（数据来自
  GET `/api/repos/[id]/access`，只列 `repo_admin` 用户），保存时随 PUT `/api/repos/[id]/access`；
  新建仓库无 access 区（保存后编辑）。
- `repo_admin` 前端对未分配仓库隐藏 / 禁用写操作：冻结服务端视图字段 `canWrite: boolean`——
  `GET /api/repos` 列表与 `GET /api/repos/[id]` 详情逐项返回 `canWrite`（admin / org_admin 恒 true；
  repo_admin 按 `RepositoryAccess` 命中；viewer 恒 false）；`repo_admin` 对已分配仓库返回完整视图，
  未分配仓库返回 viewer 视图（不暴露 verifyCommands / 备注）；前端按钮据 `canWrite` 控制显隐 / disabled。
- i18n `zh-CN` / `en-US` 同步角色名、仓库管理员选择器与权限错误提示；`i18n:audit:missing` 零缺失。

## 4. 工作线二：固定分支单线交付（D2 / D4）

### 4.1 分支命名与常量

- 固定分支：`DEPENDFIX_FIXED_BRANCH = 'dependfix/auto-fix'`（每仓一条，供引擎与平台共用）。
- 自有分支精确谓词（单一事实源，供 force-with-lease / open PR 过滤 / 关闭 PR 尝试索引 / 分支清理 / 列表分类复用）：
  `isDependfixBranch(name) = name === 'dependfix/auto-fix' || /^dependfix\/auto-fix-[0-9a-f]{8}$/.test(name)`；
  不再以裸 `startsWith('dependfix/auto-fix')` 判定（避免误匹配 `dependfix/auto-fix-custom` 等非自有分支）。
  legacy 指纹仅从旧分支 8 位 hex 后缀提取；固定分支指纹只读 PR 正文标记。
- 分支创建：引擎与平台统一使用固定分支；存在同名分支时切换 / force-with-lease 覆盖。
- 强制推送边界：仅 `isDependfixBranch(name)` 命中（固定分支与 legacy）走 `--force-with-lease`
  （期望值先 `ls-remote` 实测）；默认分支与非自有分支维持非快进语义。

### 4.2 PR 正文指纹标记与单线语义

- 指纹标记格式（HTML 注释，置于正文头部）：
  `<!-- dependfix:fingerprint fp=<8 位 hex> -->`；解析取首个合法标记，非法 / 缺失返回 `null`（fail-open）。
- 查询：`findDependfixOpenPR` 过滤 `headRef === 固定分支` 或 `headRef` 命中 legacy `dependfix/auto-fix-<fp8>`；
  PR 对象解析正文指纹（固定分支读标记，legacy 优先读分支后缀）。`DependfixOpenPR` 增 `fingerprint?: string | null`。
- 去重决策 `computeFixAndPrPlan(existingPRs, fingerprint)` 冻结为三态：

| 现有 open PR 状态 | 决策 | 动作 |
|:--|:--|:--|
| 固定分支 open PR 且指纹相同（或 legacy 分支同指纹） | `skip` | 复用现有 PR，关闭其余异指纹 open PR |
| 固定分支 open PR 且指纹不同 / 缺失 | `update` | 向固定分支 push 新提交，原地更新 PR 标题与正文（不关闭该 PR），关闭其余其他 open PR |
| 无固定分支 open PR | `create` | 以固定分支创建新 PR（legacy 异指纹 open PR 关闭），正文写指纹与尝试标记 |

- 关闭态边界（D2 实证口径）：已关闭（未合并）的固定分支 PR 不阻塞重建；platform 先以 `ls-remote` 取 tip
  再 force-with-lease 覆盖同名分支，随后 `pulls.create` 新建 PR；若 GitHub 返回“已有 open PR”冲突则按
  `pr_creation_failed` 失败且保留诊断，不自动复用已关闭 PR（避免把已关闭结论写回）。该路径用 mock 契约测试
  覆盖关闭后重建与 422 冲突分支；真实 GitHub API 契约仅在具备凭据的发布前手工核验（登记残余）。
- 更新路径统一：引擎与平台共用 `updatePullRequest(octokit, owner, repo, number, { title, body })` helper，
  推送新内容到固定分支后再更新标题 / 正文；`body` 含最新指纹标记、尝试标记与 supersede 说明。
- legacy 兼容：旧 `<fp8>` 分支保持识别；同指纹 legacy open PR 命中 `skip`（不强制迁移）；
  异指纹 legacy PR 按既有 supersede 关闭；分支清理、关闭 PR 尝试索引（含 `merged_at === null` 过滤）与列表分类
  统一复用 `isDependfixBranch` 精确谓词。
- 平台交付计划 `FixAndPrDeliveryPlan` 同步增 `update` 与 `updatePR`；`deliverFixAndPr` 对 `update` 不 push 后
  重复 create，而是走更新 helper；错误码语义不变（`push_failed_*` / `pr_creation_failed`）。
- `container-executor.ts` 的 `pr_creation_failed` runUrl 兜底由 `dependfix/auto-fix-${fingerprint}` 改为固定分支
  或由 plan 携带；提取分支名 helper 对非仓库 / detached 场景保留失败兜底。

## 5. 工作线三：平台侧同告警尝试计数（D3）

### 5.1 引擎平台模式启用

- 新增内部配置 `platformPrDelivery?: boolean`（`RuntimeConfig`，无 CLI / Action / env 通道；契约冻结清单同步）：
  平台容器执行器仅在**原请求 mode 为 `fix-and-pr`**（`needsPr === true`）时置 `true`；report-only / fix-only 不置。
- 引擎 `executeMode` / `executeFixMode`：当 `deliveryOwner === 'platform'` 且 `platformPrDelivery === true` 时，
  `attemptRepo = repositories[0]`；`isRepeatedFailureTrackingEnabled` 条件为
  `(mode === 'fix-and-pr') || (mode === 'fix' && deliveryOwner === 'platform' && platformPrDelivery === true)`
  且索引 / 客户端 / attemptRepo 齐备；report-only / 非 PR 平台运行保持关闭。
- 平台传入 `retryFailed`：`ScanRequest` / `scanRequestSchema` 增可选 `retryFailed?: boolean`，
  由 `POST /api/repos/[id]/scan`（以及批量来源透传路径如适用）进入容器执行器，再注入引擎
  `RuntimeConfig.retryFailed`；默认 false。`POST /api/runs/[id]/retry` 保持既有 transient 语义，
  不改变上限；强制重试入口为手动扫描 / 显式请求参数（平台 API-only 承载）。
- 引擎尝试判定沿用 `applyRepeatedFailureSkips`：同键已关闭未合并 PR 数 ≥ 2（第 3 次）跳过并落
  `alertsSkippedByReason['repeated-failure']`；fail-open 仅少跳过，不误跳过。

### 5.2 平台 PR 正文标记与关闭计数

- 引擎运行结果 `result.attemptTracking` 回传平台；平台 `deliverFixAndPr` 用
  `collectAttemptMarkers(result.attemptTracking ?? [], result.actions)` 生成尝试标记，
  随 `generatePRBody(result, supersededNumbers, attemptMarkers, plan.fingerprint)` 写入正文头部；
  仅实际执行的告警写标记（跳过 / 未执行不写）。
- 平台创建 / 更新 PR 后正文标记格式与引擎一致：
  `<!-- dependfix:attempt key=<16hex> n=<n> fp=<可选> failed=<0|1|?> -->`，多标记按 key 去重取最大 `n`。
- 读取：沿用 `ClosedAttemptIndex`（最近 50 条 closed、未合并、前缀过滤 + 正文标记解析，运行级缓存）；
  平台与 CLI 共用同一 key 计算与解析，键 = `sha256([source, packageName, targetVersion, planStrategy])` 前 16 位；
  Code Scanning / Code Quality 不参与计数。
- 平台强制重试：显式 `retryFailed` 透传后引擎忽略命中并记录 `forced`，报告 / 日志标注人工强制；
  不提高 `REPEATED_FAILURE_ATTEMPT_LIMIT = 2`。
- 测试面：引擎平台模式启用 / report-only / fix-only 负例、尝试标记写入、关闭 PR 计数、达到上限跳过、
  fail-open、`retryFailed` 强制与平台 PR 标记断言；平台 `platform-delivery.test.ts` / `container-executor.test.ts` / 新 e2e。

## 6. 工作线四：self-scan 基线红排查与修复（D5）

- **诊断路径（冻结顺序）**：
  1. 取平台 self-scan 最近 run（如 `689eee0e1100175a` / `689c5ae02a001437`）日志与命令：确认失败命令
     `pnpm install --frozen-lockfile`、错误行 `gyp ERR! ... node -v v26.15.0`、`node-gyp v12.4.0`、`not ok`；
  2. 对照本地（Node v26.13.1 / pnpm 11.17.0，`pnpm install --frozen-lockfile` exit 0）与容器探针
     （平台 slim / full 镜像、Node 26.15.0 / 26.13.1、Alpine / musl、是否带 python3 / make / g++）；
  3. 按证据归类根因：A slim 缺编译链 / B Node 26.15.0 下 `better-sqlite3@13.2.0` 无匹配 prebuild 回退源码编译 /
     C 依赖版本兼容 / D self-scan 执行配置路径；
  4. 在最小复现中验证归类（同镜像 / 同 Node 版本 / 同命令 / 同缓存状态），输出可复算命令与关键日志行。
- **修复边界**：
  - 若为 A：不改默认 slim、不改镜像体积基线；通过 self-scan 仓库执行变体 / 仓库级配置或文档路径给出可用路径，
    并补可读诊断（不静默失败）；
  - 若为 B / C：最小依赖或执行配置修改（仅证据需要时改 `Dockerfile` / `docker/*` / 依赖声明），
    复跑最小复现与受影响的平台测试 / 门禁；
  - 若为 D：修正 self-scan 配置 / 文档口径；不通过 `--ignore-scripts` 或跳过验证链绕过。
- **证据**：诊断记录（命令 / 镜像 tag / 日志关键行 / 对照结果）+ 修复前后复现对比；平台下一次 self-scan
  回执未到达时只登记残余「待平台 run 回执」，不提前声称已绿；`platform-image-variants.md` / 部署文档同步口径。
- **红线**：不改基础镜像 tag / digest（除 D5 证明显式需要）；不降级 `better-sqlite3` 到 Node 26 不兼容版本；
  不修改无关依赖。

## 7. 工作线五：engines 与 CI 运行时一致性门禁（D6）

- 新增测试（如 `scripts/check-node-engines.test.mjs` 或 `apps/platform/docker/check-node-engines.test.mjs`）：
  - 读取根 `package.json` 的 `engines.node`，断言 `semver.satisfies(process.versions.node, rootEngines)` 为真；
  - 读取根 + `packages/{cli,engine,mcp,skills}/package.json` + `apps/platform/package.json` 共 6 处
    `engines.node`，断言完全一致（不硬编码当前 Node 版本作为期望值，负例用不满足当前版本的引擎范围断言失败）；
  - 断言失败输出当前 Node 版本与期望范围，便于 CI 定位（不检验 `check-node-version.mjs` 发布线判定，不新增 matrix）。
- CI 运行时：`node-version: lts/*` 默认保持不变；2026-12-17 推送 `379688ad` 后 Test 与 Docker QA 实测 `lts/*` = Node 26.13.1
  （低于 engines 26.15.0）、新门禁按预期失败，按 D6 将 workflows `node-version` 钉到可达基线 `26.15.0`
  （不新增 22 / 24 / 26 多线 matrix、不放宽断言）；复合 Action `action.yml` 的 setup-node 同步钉 `26.15.0`
  （避免自用 / 消费方在低于基线 Node 上执行 `pnpm test`）；后续安全补丁由 Runtime Surface Weekly / 基线评审跟进；
  `lint:check` / `typecheck` 通过。

## 8. 不变量与回滚

**不变量**：

1. viewer 只读；`repo_admin` 仅可写 `RepositoryAccess` 命中的仓库，未关联仓库 403；读面保持组织内可读。
2. `admin` / `org_admin` 既有写权限不变；用户管理仅 admin；凭据 / 组织设置 / 全局配置门槛不下放。
3. 固定分支仅作用于 `dependfix/auto-fix` 自有分支；默认分支与非自有分支保持非快进；legacy 分支按前缀兼容，不回溯删除。
4. 平台尝试计数 fail-open（读取失败 / 标记被改写只少跳过，不多跳过）；仅 `deliveryOwner='platform'`
   且将创建 PR 的运行启用；不新建持久表、不提高尝试上限。
5. 自扫描修复先诊断后最小改动；不改默认 slim / 镜像体积基线 / 基础镜像 tag（除非有证据），不跳过验证链。
6. Node engines 断言只校验声明一致性，不放宽、不新增多线 CI matrix；文档口径与实现同步。

**回滚**：

1. 权限：revert 访问端点与 `requireRepoAccess` 接线，回退到 admin / org_admin 三角色门槛；已建 `repository_access`
   表可保留（无消费）；迁移可回退（`down` 删表）。
2. 固定分支：revert 常量与 plan 三态改动，分支回退到 `dependfix/auto-fix-<fp8>`；已创建的固定分支 PR 保留（人工关闭 / 合并）。
3. 尝试计数：revert `platformPrDelivery` / `retryFailed` 透传与正文标记生成；已写 PR 标记保留但不影响旧逻辑。
4. self-scan：revert 配置 / 依赖改动并复测；不通过改镜像 tag 掩盖。
5. engines 门禁：revert 测试提交与 workflows / `action.yml` 的 Node 钉定（回退 `lts/*`）；engines 声明值仍以根 `package.json` 为权威。

## 9. 验证矩阵

| 面 | 验证 |
|:--|:--|
| 权限模型 | 实体 / 迁移幂等单测、`requireRepoAccess` 四角色与 assigned / unassigned / viewer / 未知角色；`check:contract-freeze` 含 `repository_access`；`platform typecheck` / `build` / `lint:check` / `lint:css:check` |
| 权限端点与 UI | 受控端点逐项 assigned 2xx / unassigned 403；`users.vue` 角色选项与仓库表单多选；e2e 分配 → repo_admin 访问 → 撤销 403 与可见性；`i18n:audit:missing` |
| 固定分支单线 | 引擎 / 平台单测：固定分支创建、指纹标记解析、同指纹 skip、异指纹 update、legacy skip / supersede、force-with-lease 边界、关闭后重建与 422 分支；`pnpm --filter @dependfix/engine test` + 平台定向测试 + `build` |
| 尝试计数 | 引擎平台模式启用 / report-only / fix-only 负例、关闭 PR 计数、第 3 次跳过、fail-open、`retryFailed` 强制；平台 PR 正文标记 / 更新与 e2e；定向 engine / platform 测试 |
| self-scan 基线 | 最小复现命令与日志证据、修复前后对照、容器探针结果；受影响测试 / `gates:docs`；self-scan 回执未到登记残余 |
| engines 门禁 | 新单测正 / 负例在 Test job Node 运行时通过；`lint:check` / `typecheck` |
| 审计 | 每原子 A 阶段按 [AI 协作规范 §1.3](../../standards/ai-collaboration.md) 分级；权限 / 交付 / 平台链路用 `deep`，文档 / 门禁用 `standard`；跨模块按分区并发取最严结论 |

## 10. 残余风险与关联文档

- 残余风险：受控端点矩阵依赖开发者逐项接入，漏改会产生越权或误拒（由端点测试与审计检查兜底）；
  固定分支 `update` 与关闭重建语义依赖 GitHub API 行为（mock 契约测试 + 发布前真实核验）；
  self-scan 根因可能落在镜像外配置面，修复窗口与外部回执延迟由残余登记承担。
- 关联文档：[platform-auth-users.md](./platform-auth-users.md)、[pr-delivery-closure.md](./pr-delivery-closure.md)、
  [platform-image-variants.md](./platform-image-variants.md)、[规划规范](../../standards/planning.md)、
  [开发规范](../../standards/development.md)、[测试规范](../../standards/testing.md)、[GitHub 协作规范](../../standards/github-collaboration.md)。
