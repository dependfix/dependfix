# 待办积压 (Backlog)

> 统一候选池，按 **长期主线任务** / **周期性回归验证层** / **短期与一次性候选任务** / **已知边界与 known-issue** 四象限区分。当前阶段见 [todo.md](todo.md)；已闭环阶段见 [todo-archive.md](todo-archive.md) 索引。
>
> **维护规则**（唯一权威声明见 [规划规范 §2.3](../standards/planning.md#_2-3-待办积压) + [§3.1](../standards/planning.md#_3-1-新需求默认走-评估-→-backlog-原则-hard-requirement)）：本文件只保留候选正文、状态与触发条件，不复制批次叙事；上收后从本文件移除，闭环记录由 `archive/` 分片与 `archive-log.md` 维护；长期主线卡在目标达成或被阶段闭环时整卡删除或改写状态。
>
> **历史规划裁定（2026-12-21）**：[2026-12-21 规划盘点与下一阶段候选建议](../design/governance/2026-12-21-planning-inventory.md) —— 用户裁定候选 **A+C** 为主组合并登记 M87（已归档，见 [M87 归档分片](archive/todo-archive-phases-m87.md)）；候选 B 待确认、候选 D 未授权；当时 3 项（现 3 项）。
>
> **2026-12-22 用户裁定**：上收巡检新增候选「长耗时仓库验证预算与超时披露」为正式 backlog 候选（登记于「候选评估中」，暂缓；不立项当前阶段、不进入实现阶段）；候选池 3 → 4、待上收 1 → 0。
>
> **2026-12-22 平台侧巡检反馈登记**：接收并登记 momei Node 运行时偏差、express-template 工具链 / 告警状态口径、rss-impact-server 超时预算与 self-scan 归属核实；新增候选「平台运行时按仓库声明解析与安装失败归因」「平台告警状态探测与报告口径校正」，候选池 4 → 6、待上收 0；详见 [平台侧反馈记录](../design/governance/2026-12-22-platform-side-feedback.md)。
>
> **2026-12-25 告警忽略 / 豁免配置评估登记**：按用户指示完成可行性与方案评估并登记候选「告警忽略 / 豁免配置」（候选评估中，不立项当前阶段、不进入实现阶段）；候选池 6 → 7、待上收 0；详见 [告警忽略 / 豁免配置评估](../design/governance/2026-12-25-alert-waiver-config-evaluation.md)。
>
> **2026-12-25 通用依赖风险检查脚本评估登记**：按用户指示完成可行性评估并登记候选「通用依赖风险检查脚本 / 包 / Action（dependfix gate）」（候选评估中，不立项当前阶段、不进入实现阶段）；候选池 7 → 8、待上收 0；详见 [通用依赖风险检查脚本可行性评估](../design/governance/2026-12-25-generic-security-gate-feasibility.md)。
>
> **2026-12-26 方案 A 立项同步**：用户选择方案 A（F2+F3 → S1/S2）并立项 **M88 平台反馈可信收口（F2 + F3）**；F2「平台告警状态探测与报告口径校正」与 F3「长耗时仓库验证预算与超时披露」从候选池上收（8 → 6）；S1/S2 保留后续候选；详见 [2026-12-26 规划评估](../design/governance/2026-12-26-next-stage-planning.md) §6 与 [todo.md §M88](todo.md)。
>
> **2026-12-29 M88 归档 + S1 实现**：用户 2026-12-29 裁定归档 M88 并推进 S1；M88（F2 + F3，2/2）已归档，F1 已随 2026-12-26 push `4240955b` 进入 `origin/master`；S1 阶段 0（只读豁免报告）已实现并落档 [S1 实证](../design/governance/2026-12-29-s1-waiver-report.md)；候选池移除已完成 F1 / S1（6 → 4），S2 保留（未授权）。详见 [M88 归档分片](archive/todo-archive-phases-m88.md)。
>
> **2026-12-30 test-only observe 语义实现（已推送）**：用户 2026-12-30 裁定 momei #39–#42 保持 observe 语义；dependfix v0.2 实现固定内置 test-only observe（Code Scanning 已知非 critical + 测试路径/文件名/分类 → 范围外 observe；非豁免、critical 永不 observe、unknown/无法判定 fail-closed、不可由仓库配置放宽；报告 `observedOutOfScope` + `alerts.observed` 独立披露；`gate-reconcile` `equivalent-observed`；`gate-migrate` 跳过测试路径条目）。momei 快照重跑 #39–#42 等价 observe、stricter 0（missing 3 仍待迁移）；已随 `b7b7e49c` 推送 `origin/master`（2026-12-30）；详见 [实现记录 §6](../design/governance/2026-12-29-v02-runtime-release-repo-v1-migration.md)。
> **2026-12-29 v0.2 运行时 / release 受控 repo-v1 / 迁移准备（已推送）**：用户 2026-12-29 授权推进安全门禁规范迁移；已本地实现 Code Scanning v0.2 豁免运行时（schemaVersion 2 / ruleId+location / fail-closed）、release 显式受控 repo-v1 路径（`--release-repo-v1` + 审批/审计元数据 fail-closed；默认仍未切换）、`gate-reconcile` 等价双跑对账与 `gate-migrate` 候选 dry-run；试点 momei / rss-impact-server / dependfix 仅只读快照对账并输出本地报告（未改目标仓库）。详见 [实现记录](../design/governance/2026-12-29-v02-runtime-release-repo-v1-migration.md)；已随 `b7b7e49c` 推送 `origin/master`（2026-12-30），未发布 / 未自动迁移 / 未实现 enforce；残余见「S2 残余」更新。
> **2026-12-29 S2 只读 gate 实现（已推送）**：用户 2026-12-29 授权启动 S2（只读 `dependfix gate` + legacy-release 固定白名单 + §5.9 / v0.1 边界修订 + Code Scanning v0.2 规范 + Secret 优先级 + 试点仓 momei / rss-impact-server 只读对账）；实现与对账见 [S2 记录](../design/governance/2026-12-29-s2-readonly-gate.md) 与 [v0.2 规范](../design/governance/2026-12-29-dependfix-waivers-spec-v0.2.md)；候选池移除 S2（4 → 3），残余（release repo-v1 切换 / v0.2 运行时 / enforce / 旧台账迁移 / 推送）登记于「S2 残余」；已随 `b7b7e49c` 推送 `origin/master`（2026-12-30），未发布 / 未触发 release。
>
> **2026-12-30 平台告警豁免 P1 + 验证预算夹取收口**：用户选择方案 A；P1a（`ScanResult` additive 列 + 多后端幂等迁移 + reconcile/summary + API/v1 契约）+ P1b（alerts/run UI、zh/en i18n、通知 report 现状 / enforce 预留）+ 验证预算夹取已完成（`84cb1e81..3663163f` 共 13 个提交，随 2026-12-30 收口提交推送 `origin/master`；见 [P1 实现记录](../design/governance/2026-12-30-platform-waiver-v02-p1.md)）。原预算候选闭环移除；P2 与逐仓迁移未授权，平台配置保持 env-only。
>
> **2026-12-25 下一阶段规划评估**：见 [规划评估](../design/governance/2026-12-25-next-stage-planning.md)（未改阶段 / 候选；待裁定）。

## 长期主线任务（可跨阶段保留）

> **状态口径**：进行中 / 观察中 / 暂停 / 已关闭。

### 主线 #1：network-audit 默认白名单持续扩展问题（G1）

- **目标**：把 network-audit 默认白名单从"按次新增"演进为"按域名 / SRI 哈希 / 输出区分"的可持续治理方案，避免每次构建工具跨 major 升级都需补白名单。
- **状态**：观察中（**「注册表域预置 + 动态发现生效 registry」方向已随 2026-10-11 M42 阶段闭环（M42.1）**；其余方向保留待评估）。
- **下一次可切片方向**（任一触发时重新评估）：
  1. 构建工具生态文档站类目预置白名单（rolldown.rs / swc.rs / rust-lang.org 等）—— 新增白名单诉求应转为"真实注册表域"申请而非"构建工具文档站"
  2. 按 SRI 哈希钉资源（推荐域动态发现）
  3. ~~**注册表域预置 + 动态发现生效 registry**（镜像站 / 企业私服被 deny-by-default 拦死 → install 失败 + 全量回滚）~~ —— **已随 2026-10-11 M42 阶段闭环（M42.1：`380e8f4` + `47f7c42` + `39df76d`）**；剩余方向保留待评估。
- **验收**：默认白名单不再按次新增；verification 阶段合法外联不被误判；剩余候选方向（SRI 哈希钉定等）任一实施或主线整体评估为长期保留后关闭本主线条目
- **2026-11-21 新增暴露面（M64.2 后）**：`NODE_USE_ENV_PROXY=1` 随审计代理注入后，Node 内置 `http/https/fetch` 也真走代理，工具链二进制 CDN 首次进入拦截面——`nodejs.org`（node-gyp 头文件）、`cdn.playwright.dev` / `playwright.azureedge.net`、`binaries.prisma.sh` 未在默认白名单，目标仓库含这些下载步骤时会 502 并被判 `network_violation`。触发：出现此类合法验证失败，或再次评估白名单治理方向时；处置方向同本主线（按需登记具体域并补测试，或推进 SRI / 配置面发现）。

## 周期性回归验证层

> **定位**：本层不是"一个任务"，而是所有长期主线的健康检查层。它不产生直接改进，只验证"没有回退"。按固定节奏执行，不参与阶段切片容量竞争。

### 固定执行入口（当前）

| 节奏 | 入口 | 最小固定组合 | 触发条件 |
|:---|:---|:---|:---|
| 阶段收口前 | `pnpm check:docs` + `pnpm run test:coverage` + `pnpm run lint:check` + `pnpm run lint:css:check` + `pnpm typecheck` + `pnpm --filter @dependfix/platform exec playwright test` | 检查归档批次合入未引入回归 | 每次阶段归档前 |
| CI 端到端 | 上述 5 项 + `pnpm build` | 裁决合并 | PR 合并前 / commit 推送后 |

> **回归入口状态（2026-10-26 核对）**：三个 profile（`regression:weekly` / `regression:pre-release` / `regression:phase-close`）+ [`.github/workflows/regression-weekly.yml`](../../.github/workflows/regression-weekly.yml) 已接线；证据落点 `artifacts/regression/current.md`（gitignored，CI 上传）。**剩余待评估**：① 发版前入口与 [`.github/workflows/release.yml`](../../.github/workflows/release.yml) 的接线口径；② 阶段收口入口是否替换「阶段收口前」手写五项组合。

### 覆盖矩阵（每条长期主线的回归覆盖状态）

| 长期主线 | 阶段收口覆盖 | CI 端到端覆盖 |
|:---|:---|:---|
| #1 network-audit 默认白名单 | ✅ `packages/engine/src/runners/verification-runner.test.ts` + `network-audit.test.ts` | ✅ `pnpm run` verification job |

> 标注 `—` 的条目表示当前缺少自动化回归覆盖，是后续回归层扩面的候选方向。

### 漂移路由规则

回归验证发现的问题不自行修复，而是按以下规则路由到对应长期主线或短期候选：

| 回归发现问题 | 路由目标 |
|:---|:---|
| network-audit 真实注册表域新增诉求 / 命令输出 URL 阻断 regression | → 长期主线 #1（network-audit 默认白名单） |
| CI 失败 | → 当前阶段批次（无活跃阶段时登记 backlog 远期） |

## 短期 / 一次性候选任务（上收后去重）

> 共享说明：本区块条目当前均处于"候选评估中"或"延期暂缓"状态；正式上收阶段后从 backlog 移除并归档至 [todo-archive.md](todo-archive.md)。评估为"暂不实现"的候选直接关闭。

### 候选评估中（待评估 / 本阶段延后项）

> **候选池概览（2026-12-29 M88 归档 + S1/S2 实现后复算）**：本区 **3 项**（`### 候选评估中` 段内 `^- \*\*` 逐行计数，双轴标签 3/3）。本区三条为 en-US 设计文档全量镜像（暂缓）、发布链自动更新 major tag（倾向不实施）、人类文档分层 P1 新增页英文全量翻译（暂缓）。评分口径见 [规划规范 §2.5](../standards/planning.md#候选池双轴评分-重要度-×-紧急度-2026-11-28)；每次上收 / 新增 / 移出后按段内实测更新本句与首行，不保留历史链路。全仓延期 / 远期项仍有未标注 P 标签（评估时补，不默认升级）；1.0 分档见 [release-1.0-readiness.md](../design/governance/release-1.0-readiness.md)。
> **1.0 门槛与分档**：分档、门槛判定与批次计划单点声明于 [release-1.0-readiness.md](../design/governance/release-1.0-readiness.md)（2026-10-30 冻结口径，不随候选上收收缩；本文件不重复维护数字）。

**2026-10-27 决策**：Axiom 后续评估，2026-12-10 已上收 M79；其余 1.0 后。P 标签仅表优先级，新增 P1 未纳入 1.0 分档。

- **en-US 设计文档全量镜像（P2 📚，2026-10-30 M52 规划登记；重要 2 / 紧急 2 / 建议：暂缓——成本高于收益）** —— 现状：en 设计镜像仅 4 篇，zh 设计文档 67 篇（含 M44.4 拆分分片）；M52.3 只做「结构映射 + 索引补全」，不重译全文。待评估：1.0 后是否按「分片 → 镜像」逐篇补齐（成本随拆分增加、双维护风险高），或长期维持映射清单 + 关键路径翻译。触发：1.0 后文档国际化需求，或用户反馈英文站信息不足时。

- **发布链自动更新 major tag（P3 🚀，2026-11-15 登记；用户倾向不实施；重要 1 / 紧急 1 / 建议：暂缓）** —— **状态**：已决策倾向不实施，仅保留恢复触发条件。背景：GitHub 官方与主流 action 按「每次发布把 `vN` 移到当前发布提交」维护（2026-11-15 实测）；本项目 2026-11-15 决策采用「具体版本 + Dependabot bump」，`v1` 冻结在 1.1.0（标签漂移影响可复现性与供应链审计）。
  - **待评估点**：`release.yml` 增「semver 比较 → 仅当前 major 最大版本时 `git tag -fa vN` + force push」，需定义幂等 / immutable releases 兼容 / 回滚口径。
  - **触发条件**：用户希望恢复 `@v1` 滚动便利；或逐仓 bump 成本不可接受。
  - **验收标准（草案，仅恢复实施时适用）**：① `vN` 指向当前 major 最大版本（semver 非字典序）；② 已指向 HEAD 跳过；③ immutable releases 开启时显式失败；④ 回滚命令与演练记录成文。
  - **不做**：不改变「具体版本」示例口径；默认不实施。
  - **风险与缓解**：可变引用削弱可复现性 → 仅作便利入口；force push 失败留中间态 → 步骤置于 tag 推送之后并 fail-fast。

- **人类文档分层 P1 新增页英文全量翻译（P3 📚，2026-12-16 M82 规划登记；重要 2 / 紧急 1 / 建议：暂缓——英文站增量，P1 新页先中文 fallback）** —— 范围：M82 P1 新增 zh 页面（report-only / fix-and-pr / token 配置 / 三篇排障页 / configuration·deployment 拆分新增子页）的 en-US 全文翻译、guide-parity / mirror 登记与 fallback 清理。
  - **复算依据**：M82 已补齐 M80 四篇任务页英文与 configuration / deployment en 主文件（`docs/i18n/en-US/guide/` 8 篇：cli / configuration / deployment / github-action / platform / quick-start / sandbox / tech-stack，2026-12-17 实测）；P1 新增 zh 页（report-only / fix-and-pr / token-configuration / reference/* / troubleshooting/* 等）仍走 VitePress fallback（`docs:check:fallback`）。
  - **验收标准（草案）**：① P1 新增页均有 en-US 对应页且不再依赖 fallback；② 指南平价 / 链接 / 锚点 / fallback 检查通过；③ guide / reference / troubleshooting 的 en 与 zh 结构可映射并同步 mirror / 索引；④ `pnpm run gates:docs` 通过。
  - **交付物（草案）**：en-US guide / troubleshooting 页 + 索引 / mirror 登记；预计 2-3 commits。
  - **触发条件**：英文站需求增强或下一轮文档规划立项时。
  - **不做**：不重译 P2 入口页 / 模板 / 全量 frontmatter；不改运行时。




### 待上收候选（评估完成，等待用户决策）

> 本节为「评估完成、等待用户决策」候选的暂存区；候选**不含 `M\d+` 阶段编号**（[规划规范 §3.1](../standards/planning.md#_3-1-新需求默认走-评估-→-backlog-原则-hard-requirement)）。
>
> 当前无待上收候选（2026-12-26 方案 A 上收 F2/F3 至 M88；其余候选仍在「候选评估中」）。

### 延期 / 暂缓项

- **定时发布首窗口取证（P2 🚀，2026-12-07 自 M75 归档移出；重要 4 / 紧急 2 / 建议：计划——受发布窗口阻塞）** —— 背景：M75.5 规划为首个 schedule 窗口取证；首窗口 run `47560880522` 在安全门禁失败（GHSA-9qc3-h48f-7h96 已由 `bcffd768` 修复），手动发布 1.3.0（run `47684420367`）仅验证发布链。**2026-12-21 回填（实测）**：2026-12-19 schedule 窗口 run `50512833975`（headSha `e5409d20`）全链成功并发布 `v2.0.0`（probe / release / auto-version / publish / tag / GitHub Release / Docker tag 派发全部步骤 success，GitHub Release `v2.0.0` 为 latest）→ **AC2（有变更轮全链）已证实**；**AC1（无变更周 probe 短路）仍缺真实样本**，留待下一个无变更 schedule 窗口（若 run 因无变更在 install 前短路则回填 AC1；有变更轮不再重复取 AC2）。**验收**：记录 run id、headSha、版本、tag 与结论；AC1 / AC2 分别记录。**不做**：不补发、不改 `release.yml`、不实现 skip 条件。

- **发布构建复用取证与发布提交 skip 条件（P2 🚀，2026-12-03 自发布窗口阶段移出；重要 3 / 紧急 2 / 建议：计划——受发布窗口阻塞）** —— 背景：发布提交会同时触发 push 腿与 release 派发腿重复构建；需明确 skip 条件（或等价语义）并取得 cold / warm 构建时长与 4 tag × 3 registry 回读矩阵真实读数。**移出原因**：读数依赖真实发布窗口的一次派发（首个窗口读数由 [M75.5 延期项](#延期-暂缓项) 采集，本项保留独立评估）；留在阶段内会阻塞归档。**恢复条件**：有可用发布窗口（或 dry-run 方案获批）后一次取证；窗口无变更时把「无读数」登记为未证实而非声称闭环。**验收**：skip 条件有正负例断言（发布提交 / 普通提交两形态触发集合）；回读矩阵脚本输出 12/12 命中且 digest / manifest 一致。**不做**：不改镜像内容与多架构来源、不为取证额外发布版本、不引入新 registry。

- **管理端代他人重发验证邮件（admin-only + 操作者审计）**（P2 🛠️，**2026-11-13 用户决定延后**）—— 背景：better-auth `/send-verification-email` 在有会话时要求 `session.user.email === body.email`（否则 400 `EMAIL_MISMATCH`），管理端代发无法复用原生端点；当前用户列表只展示未验证标签，用户到登录页自助重发。**延后原因**：用户判断「代他人触发邮件」的逻辑仍需重新推敲（权限、滥用面、与自助恢复的边界）。恢复条件：用户完成方案思考并明确授权；届时按「admin-only 端点 + 操作者审计 + 双维度限流」评估。手动置位 `email_verified` 已另行决定**不提供**（2026-11-13）。

- **T705 生产级部署**（PostgreSQL + Helm）—— 2026-08-12 用户指示暂缓排期
- **自托管 Umami 流量统计**（P3 🎨，1.0 后暂缓）—— 管理台用户量小；M65.1 落地后 Sentry 路由 transaction 可覆盖页面访问与性能，流量来源 / 留存价值不足以抵消额外服务与脚本成本（届时按 Sentry 实际数据重新评估）。触发：需要产品级使用分析且 Sentry 数据不足，或平台转为多租户 SaaS。详见 [评估](../research/2026-10-27-third-party-observability-evaluation.md)。
- **T703 跨平台 Git**（GitLab + Bitbucket）—— 2026-08-12 用户指示暂缓排期
- **ScanResult 数据层去重（upsert 唯一索引）** —— 决策暂缓：应用层去重（fingerprint + occurrenceCount / firstSeenAt / lastSeenAt / affectedRunIds）已实施且满足当前业务需求；恢复条件：出现"fix 复用同一 `scan_run_id` 跨次刷新"或"历史 fixStatus 跨次保留"需求时迁移到数据层 upsert
- **兼容路由 `/repos/[id]/runs` 与 `repo-history-dialog` history 模式物理删除**（P3 🛠️，**2026-11-15 判定暂缓**）—— 现状：兼容路由无应用内入口，但仍是 `<repo-ai-toggle>`（仓库级 AI 研判开关）的唯一挂载点；history 模式（列表视图）应用内无挂载点，`/repos?history={id}` 也无页面解析，属死代码。**暂缓原因**：直接删页会丢失 AI 开关配置 UI。恢复条件：先把 AI 开关迁移到仓库表单 / 设置页（需 UX 决策），再删除兼容路由与 history 分支（保留 `run` 模式）。

### 远期登记 / 未排期增强候选

按主题分组：

#### MCP 能力

- **C37** 语言偏好多设备同步（当前仅单一设备语言偏好；多设备切换需重新设置；触发：用户实测反馈多设备用户；前置：服务端 API i18n 基础已就绪）

- **MCP 远程执行评估与拆包（P2 🧭，2026-12-15 自候选评估中转登记）** —— 单包内本地 / 平台能力面区分已由 2026-12-14 追加临时待办落地（`5d99af2a`：`DEPENDFIX_MCP_PROFILE`、`capabilities`、工具能力面标注、platform profile 拒绝本地执行）；远程执行仍需 v1 增 `execute` scope 与 `POST /api/v1/runs`、`POST /api/v1/runs/{id}/retry`（带 `triggeredBy`、`api_request_log` + `audit_event`、限流、幂等；retry 仅 `transient`，fix-and-pr 需显式 flag，禁止任意 shell），并评估拆分为 `@dependfix/mcp`（本地执行）与 `@dependfix/mcp-platform`（平台读 + execute）。**触发条件**：13:00 巡检需要无人值守重试 / 触发扫描，或第二个消费者被 backend 混淆，或 MCP 工具面继续扩张。**不做**：不在本轮拆包、不新增 remote write、不给 remote 默认执行权限；拆包与 execute 实现需用户单独授权。详见 `docs/design/governance/mcp-server.md §2.1` 与 `docs/design/governance/platform-public-api.md §7.1`。

#### 多组织 / 多租户

- **D3** 多租户组织体系（支持多个组织/org 共存；当前 single-org 模型限制 org 切换；前置：仓库级权限模型扩展（已上收仓库级管理员条目承接）；触发：org 场景用户痛点）
- **SAML 2.0 SSO**（D2 username 等待 SAML SSO 上后再决定 username 模型；当前 better-auth OIDC 优先）

#### 用户管理

- **D8** remove-user 关联资源检查（无 user→resource 关联时暂不需要；前置：先有仓库级用户-资源关联表（本阶段上收条目落地后评估））

#### Code Scanning 规则体系

- **C15 Code Scanning B 类规则真实仓库样本核对（第二阶段）** —— 第一阶段（`sample-collector.mjs` 采集脚本 + 32 种子仓库跨 5 语言 fixture 占位 + 报告框架 `docs/research/code-scanning-b-class-samples.md`）；**剩余未闭环**：实际 GitHub API 样本采集 + 按需规则分级修正（`go/*` / `ruby/*` 补 `SUGGESTED_RULES`）。
  - **恢复条件**：CI / staging 环境具备 `GITHUB_TOKEN` 时执行 `node packages/engine/src/code-scanning/scripts/sample-collector.mjs --output=real-samples.json`，再据采集结果修正规则分级。
  - **不做**：不改 A/B/C 分层结构；不在无真实样本时臆测规则 id 变体。
  - **关联**：[docs/research/code-scanning-b-class-samples.md](../research/code-scanning-b-class-samples.md)（报告框架）
  - **按 [规划规范 §3.1](../standards/planning.md#_3-1-新需求默认走-评估-→-backlog-原则-hard-requirement) 不带 M\d+ 阶段编号**：等待用户明确决策启动

#### 网络优化

- **C68 Git 代理 / 镜像方案** —— 2026-09-04 实测发现：部分仓库（momei 25MB / caomei-auth 9MB）clone 持续超时（120s+），而大仓库（rss-impact-web 215MB）反而 12s 完成。根因：服务器到 GitHub CDN 网络质量差（实测 GitHub 下载速度 14KB/s vs 通用网络 629KB/s）。当前临时方案（超时 300s + 重试 3 次 + partial clone `--filter=blob:none`）可缓解但不治本。**只有代理才能根本解决网络问题**（tarball API 仍走 GitHub 域名，同样受限）。候选方案：
  - **方案 A：HTTP 代理** —— 配置 `http.proxy` / `https.proxy` 指向代理服务器；需运维提供代理基础设施
  - **方案 B：GitHub 镜像** —— 使用 GitHub Enterprise 镜像或自建 Git 镜像（如 Gitea/GitLab mirror）
  - **方案 C：Git 缓存代理** —— 部署 git-proxy 或 gitcache 缓存已 clone 的仓库，后续请求走缓存
  - **触发条件**：① 用户部署环境有可用代理；② clone 超时成为频繁阻塞问题；③ 运维提供镜像基础设施
  - **验收**：momei / caomei-auth clone 耗时 < 30s；无 TLS 错误；超时率 < 5%

#### 工作流

- **T905** git worktree 并行开发预案（触发条件：多 agent 并行开发成为常态；当前单 agent 工作流无需启用）

#### M62 归档残余（2026-11-19 登记）

- **展示与性能残余（P3 🎨🛠️）** —— `/scans` 单 run 详情（`repo-history-dialog`）未展示资源 / OOM 项；报告 `## Command OOM` 段未区分 `preExisting`；`assessLockfileWork` 与链路重复读 lockfile / manifest（性能项）。触发：下一阶段评估平台可观测面或告警多的仓库成本。**（展示 / OOM 面已于 M76.4 闭环，2026-12-08；性能项保留。）**

#### M63 归档残余（2026-11-20 登记）

- **v1 契约与跨库残余（P3 🛠️📚）** —— 契约快照只比对字段集合 / 分页上限（类型由 TS 与契约测试约束）；MySQL / PostgreSQL 未起真库验证组织 join；dashboard 每次全量聚合（读面放大后评估缓存）；`acknowledgedByUserId` / `upstreamId` 是否收敛进 v1 字段清单待评估。触发：v1 接入外部看板或读量上升时。
- **MCP remote 残余（P3 🚀）** —— `discover_repos` 的 `topics` / `hasDependabotConfig` 为占位默认值（已标 `probed: false`）；remote 告警过滤判据为复制 core 而非共享导出；超时 env 直接读 `process.env`、单测不可注入。触发：remote 后端进入日常使用或 core 过滤口径变更时。
- **日志聚合边界（P3 🎨）** —— 200 组上限下最坏聚合文本约 427 KB / JSON 约 833 KB（v1 由 pageSize 兜底）；`/root.`、`/app.js` 因右边界取舍不归一（非误伤）。触发：日志样本规模或外部消费方增长时。（日志头部 light/dark 视觉基线与暗色 Tag 对比度已随 M77.1 闭环，2026-12-09；commit `07b8beae`。）

## 待人工验收（真实环境，随可用性推进）

> 以下条目为需真实环境（外部凭据 / 真实 Redis / staging 等）的验证任务，保留随可用性推进。

### T701 真实凭据 3 项

平台 OAuth / OIDC / 凭据配置相关真实环境验证：

- 真实 GitHub OAuth 登录闭环（需 OAuth App 凭据）；**Google 暂不可测**：无可用 Google 账号、无法登录 Google Cloud Console 取凭据（2026-11-01 用户说明）→ `retry_condition` = 获得可用 Google 账号；2026-11-01 已决策接受未测并披露；G3.0 仍为 `pending`（无证据），资源到位后补测
- 真实 IdP OIDC 登录闭环（需 RFC 9207 iss 回显支持）
- 构建期配置凭据后按钮显示路径实测

### T702 HTTP 层状态流转

扫描 run 状态对外接口（pending → running → completed）真实环境验证：

- 状态流转时间序列正确性（pending → running → completed 端到端）
- 前端轮询体验与 stale state 处理（需后台服务 / staging 或 CI redis service）

### PR Check 真实 polling（总开关启用后）

- `ACTION_STATUS_MONITOR_ENABLED=true` 下的真实 polling 链路（手动触发端点 + 定时计划触发）需真实 GitHub 凭据与网络：
  验证「按 credential 聚合 → Octokit → 轮询写入 PRCheck」端到端；单次仓库上限与截断披露行为一并观察。

### T704 async 定时触发

定时任务真实环境验证：

- 真实 Redis >= 5 环境下 `TEMP_REDIS_INTEGRATION=true` 跑 BullMQ 集成测试
- staging / 后台服务下的调度轮询体验与 stale state 处理验证

### 沙箱执行器真实全链取证（2026-11-14 M59 归档登记）

- 需真实 GitHub token + 可达出站网络（`github.com` / registry）环境跑一次完整 `fix-and-pr`：容器内 clone → 安装 → 修复 → 验证 → 推送 → 建 PR，核对 `runUrl` / `prNumber` / 网络审计记录。
- 现有证据仅到 bootstrap 级（gated `sandbox-fix-real.test.ts`，占位 token 走 401），本机 `github.com` 出站被阻断，CI 无 token。
- **M59.2 残余（同批登记）**：沙箱自包含交付的 gated e2e 两分支（fix 无 PR / fix-and-pr 建 PR）与交付失败分支清理，均需真实容器 + token 取证；实现已交付，未取得证据即不得声称已闭环。
- 前置：先在目标环境确认沙箱可用（自检端点与部署形态见 [执行器部署与观测 §7.10](../design/governance/executor-sandbox-deployment-observability.md#_7-10-可用性自检与降级原因-m60-4-2026-11-15)）。

### 沙箱可用性自检与 opt-in 构建取证（2026-11-15 M60.4 归档登记）

- **gated report-only**：需 rootless daemon + `SANDBOX_E2E_TOKEN`，在 `WITH_DOCKER_CLI=true` 镜像下跑通一次 report-only 并核对 `GET /api/sandbox/self-check` 返回 `available: true`；当前环境无 rootless socket（仅 rootful daemon）且无 token，`sandbox-report` gated 用例按 env skip（未证实项）。
- **opt-in 构建取证**：`WITH_DOCKER_CLI=true` 真实构建平台镜像，核对容器内 `docker --version`、默认构建 `docker_cli_missing` 与 opt-in 后自检可用；Dockerfile 分支尚未实跑。
- **M85.7 归档后状态（2026-12-20）**：compose 静态安全护栏与平台降级/每仓镜像回归已交付（`d6ffd37d` / `0239e184`），默认部署仍 container-only；真实 rootless Docker、`SANDBOX_E2E_TOKEN` 与 `WITH_DOCKER_CLI=true` 镜像构建仍未证实，本段继续待人工验收（证据见 [M85 并行验证与安全评估记录](../design/governance/2026-12-20-m85-parallel-verification.md) 与 [平台容器隔离设计](../design/governance/platform-container-isolation.md)）。
- **M86.3 探测结果（2026-12-20，blocked）**：当前环境 `uid=0`（root），仅有 rootful `/var/run/docker.sock`（Docker 29.7.2，非 rootless）/ `/run/user/*/docker.sock` 不存在，`dockerd-rootless.sh` 拒绝 root，`SANDBOX_E2E_TOKEN` 未设置，`WITH_DOCKER_CLI` 默认 false；compose 静态安全护栏 6 passed，gated `sandbox-report` 按 env skip。所需解除条件（非 root 用户 + subuid/subgid、rootlesskit/slirp4netns 或 pasta、`WITH_DOCKER_CLI=true` 镜像或 sandbox profile、`SANDBOX_E2E=true` + token）见 [M86 收尾验证记录](../design/governance/2026-12-20-m86-closing-verification.md)。
- 前置：部署形态矩阵与命令见 [sandbox.md](../guide/sandbox.md)「部署形态」。

### M63 真实平台 remote 联调（2026-11-20 归档登记）

- 需真实平台实例 + `dfk_` key（read scope）与被纳管仓库，验证 `fetch_alerts` / `history` / `get_last_report` / `get_run_logs` 的 remote 结果、组织隔离与真实 429；M63 的 mcp 测试仅覆盖 mock HTTP。

### M65 可观测性真实联调（2026-11-23 归档登记）

- **Sentry**：需真实 DSN / 项目，验证事件送达、配额与 Web Vitals 实采；当前仅覆盖「未配置零出网」与封装后的脱敏 / 信封字段用例。
- **provider 日志**：需真实 Vercel / Cloudflare 只读 token + 项目目标，验证日志尾部、401 / 429 / 超时降级与配额；Vercel 跨团队需 `teamId`、Cloudflare 预览构建可能不在列表首页（已知边界）。
- **uptime / 反向代理**：真实外部 HTTP 探针与编排器 readinessProbe 未联调；`pg` / `mysql` 后端 readiness 与迁移未实测（当前为 SQLite 单测 + 本机容器取证）。
- **SMTP**：真实黑洞（接受连接不响应）与多收件人累计时长未实测；当前仅锁定 transport 三超时取值与周报节拍断言。

### M62 真实仓库 baseline 对比（2026-11-19 归档登记）

- 需 `github.com` 出站可达环境，按 M62.1 同命令集对 momei / rss-impact-server 复跑基线与短路链，核对 AC①（≥50%）真实读数；现有读数为本地夹具 81.9%。

### M62 验收措辞裁决（2026-11-19 归档登记）

- M62.1 AC②（独立词汇表 `BASELINE_SKIP_REASONS` vs 原文 `verificationSkippedByReason` 家族）与 M62.2 AC②④（标签「运行级 OOM」、失败率按状态分布解释）在执行期已按更优口径落地并经审计认可，需用户确认后回写条目原文；未确认前不在后续阶段复用旧措辞。

### 收尾未 settle 复发观察（2026-11-19 登记）

- **已于 2026-11-19 定位并修复**（M62.6）：根因为外联审计代理 `stop()` 在 CONNECT 隧道 upgrade 后等不到 `server.close()` 回调；修复与复现读数见 [M62 归档分片](archive/todo-archive-phases-m62.md) 与 [执行进程隔离 §8.6](../design/governance/executor-process-isolation.md#_8-6-残余与观察项)。
- **本条目只保留观察判据**：之后含外联（registry / GitHub）的 fix 运行若仍出现 `execution_timeout` 且宽限期未落定，先读执行日志的「诊断分类」行——`未 settle 句柄` 说明有新的未关闭句柄（按「运行期句柄」清单定位）；`在管子进程` 说明有未纳入进程树终止的孙进程；两类「无法归类」按 backlog 旧分流（`采集不可用` 先修探针、`无净增` 抓 `ps -ef --forest` 查未返回的异步等待）。
- 历史样本（保留判读价值）：`6875bb2e09401dec`（momei，2026-11-13）空窗 5m20s、在管受管子进程 0 个、最后受管命令 `git rev-parse --abbrev-ref HEAD`。

### M67.3 定时发布空跑实测（2026-11-26 归档登记）

- **未证实项**：`release.yml` 的 `probe` job 尚无真实 `schedule` run——无变更轮次是否在 install 前短路（release job skipped、run 绿）、有变更轮次的步骤集合与时长对照均待实测。
- **前置**：定时发布启用已由 M75.5「定时发布首窗口取证」承接（用户 2026-11-15 决策，观察窗 2026-11-29 到期；2026-12-03 自阶段移出，2026-12-05 上收）；`schedule` 已于 **2026-12-01 解注释启用**（首个窗口 2026-12-05）；首个窗口已触发但在安全门禁失败（新披露 high 告警，已修复），M75.5 已移入 [backlog 延期项](#延期-暂缓项) 等待下一窗口。
- **回填方式**：首个 `schedule` 无变更 run 与首个有变更 run 各记录 run id、job 状态、步骤数；写回 [release-pipeline §4.8](../design/governance/release-pipeline.md#_4-8-无变更周空跑短路-2026-11-25-d3-决策)。

### 发布管线收尾（P3）

- `release:auto-version` 完整流程待 schedule 首个成功窗口裁决（首窗口已在安全门禁失败，由 backlog 延期项「定时发布首窗口取证」继续承接）
- main 副作用路径测试观察项

### M82 P1 人工可用性测试与 docs:dev 搜索冒烟（2026-12-16 M82 规划登记）

- **n=1 可用性测试**：按 issue #331 P1 验收，需 1 名未使用过 dependfix 的受试者在干净环境（Node 版本按 README、公开测试仓库 fixture URL 执行前补齐、只读 token）从文档首页按 quick start 完成 `report-only`；≤5 分钟通过，6-10 分钟或 2 次求助记 warning，>10 分钟或 >2 次求助失败。需人工受试，自动化门禁不替代。
- **docs:dev 搜索冒烟**：本地 `pnpm docs:dev` 搜索 `403`、`OOM`、`lockfile`、`token`，每个查询前 3 条结果包含对应页面；需人工浏览器验证。
- **前置 / 回填**：M82.2 / M82.3 / M82.4 页面与搜索索引落地后执行；未执行前不声称闭环，完成后回填 [M82 归档分片](archive/todo-archive-phases-m82.md) 或后续验证记录。
- **M85.5 状态（2026-12-20，deferred）**：仍缺 n=1 人工受试者与人工浏览器（`docs:dev` 搜索冒烟），未执行、不写通过、不关闭 issue #331；责任人为项目所有者 / 用户协调，触发条件为受试者与浏览器环境可用，或用户明确安排验收。证据记录见 [M85 并行验证与安全评估记录](../design/governance/2026-12-20-m85-parallel-verification.md)。
- **M86.1 进展（2026-12-20）**：`docs:dev` 搜索冒烟已完成自动化取证——修复 VitePress 顶层 `themeConfig.search` 配置（`5c49c5bf`）并收敛本地搜索索引为用户文档范围，Playwright 实测 `403` / `OOM` / `lockfile` / `token` 四组查询前 3 条均命中对应页面、控制台 0 error；n=1 人工受试者仍缺位（需受试者、公开 fixture 仓库 URL 与只读 token），issue #331 保持 open。详见 [M86 收尾验证记录](../design/governance/2026-12-20-m86-closing-verification.md)。
- **2026-12-22 裁定与准备（用户裁定按 n=1 验收）**：用户裁定 issue #331 按 n=1 验收（不豁免）。已补齐公开 fixture `CaoMeiYouRen/caomei-auth`（22 open Dependabot alerts：21 high / 1 medium）、只读 fine-grained token 权限边界与受试者步骤；在 Node v26.15.0 + `npx dependfix@2.0.0` 下完成自动化预检（默认命令 exit 0 / 5,498 ms / 20 high 截断 1；`--max-alerts-per-repository 50` exit 0 / 6,328 ms / 21 high），证据 `artifacts/n1-acceptance/2026-12-22/`（无 token）。真实人工受试者仍待安排，不伪造通过；issue #331 保持 open。详见 [n=1 验收准备记录](../design/governance/2026-12-22-issue-331-n1-acceptance.md)。

### M83 平台权限与交付链路可信收口残余（2026-12-18 归档登记）

- **平台 self-scan 回执**：M83.5 已修复 slim 场景 `better-sqlite3` 构建授权（`allowBuilds.better-sqlite3: false` 使用包内 prebuild）；**安装回执已到达（2026-12-18 巡检）**：self-scan run `68a1813c1e001eab`（2026-12-17T22:18Z）与 `68a1d3a26c001288`（2026-12-18T04:42Z，buildCommit `a9094ce9`）冻结锁文件安装通过、日志无 `gyp ERR!`；但自扫描仍为基线红，失败命令转为 `pnpm lint`：两轮均 `verificationsFailed=1` / `commandOomKills=1`（`commandOomCommands: ["pnpm lint"]`），stderr 为 `FATAL ERROR: Ineffective mark-compacts near heap limit ... 1952 MB`（日志显示堆上限约 1952 MB；本地宿主 Node 26.13.1 实测 `heap_size_limit` 4192 MB）。按环境资源限制记录观察，不声称 self-scan 转绿、暂不改修复逻辑；若连续 ≥2 个自然日复现再评估自扫描命令 `NODE_OPTIONS` / 容器内存口径。
  - **2026-12-19 巡检回执**：self-scan run `68a2cad312401aeb`（buildCommit `e7b296d9`）随 `NODE_OPTIONS=--max-old-space-size=8192` 已不再 OOM（`commandOomKills=0`），但 `pnpm lint` 仍 `verificationsFailed=1`、exit code 1；平台日志仅留存 `@stylistic/eslint-plugin` 弃用规则提示，本地同命令 `NODE_ENV=production NODE_OPTIONS=--max-old-space-size=8192 pnpm exec eslint . --fix --max-warnings 10` 实测 exit 0（`✖ 10 problems (0 errors, 10 warnings)`，达到 `max-warnings 10` 上限）。与本地干净结果矛盾，按平台环境差异记录观察，不修改修复逻辑；若再次复现先补全平台 lint stderr 再由用户裁决 `max-warnings` / 镜像口径。
  - **M85.5 复核（2026-12-20，deferred）**：仍缺平台完整 lint stderr；本地非修复对照 `NODE_ENV=production NODE_OPTIONS=--max-old-space-size=8192 pnpm exec eslint . --max-warnings 10` 实测 exit 0（0 errors / 10 warnings，达到根脚本上限），无法据此判定平台 exit 1 根因；保持未证实，待下一轮平台 self-scan 回执 / 完整 stderr 或容器复现环境，届时由用户裁决 `max-warnings` / 镜像口径。证据见 [M85 并行验证与安全评估记录](../design/governance/2026-12-20-m85-parallel-verification.md)。
  - **M86.2 复核（2026-12-20）**：同一本地对照命令复测 exit 0 / 0 errors / 10 warnings；本轮未取得新的平台 self-scan 完整 lint stderr 或新 run 回执，E2 维持 deferred，所需材料（完整 stderr、run id / buildCommit、或可复现容器）与触发条件不变。详见 [M86 收尾验证记录](../design/governance/2026-12-20-m86-closing-verification.md)。
  - **2026-12-21 巡检回执**：self-scan run `68a55e01194011b3`（12-20，buildCommit `3c8b35ac`）与 `68a4146a0fc01db6`（12-19）仍为 `verificationsFailed=1` / `pnpm lint` pre-existing failure（exit code 1）；平台 stderr 仅留存 `@stylistic/eslint-plugin` 两条弃用规则提示（`array-bracket-spacing` / `object-curly-spacing`），仍无错误明细或 warnings 计数，维持 blocked（与 M87.1 外部阻塞一致，不猜测根因）。
  - **M87.1 复核（2026-12-21）**：根级 lint 存量 warning 由 10 收敛为 8（Sentry `sourcemaps.disable` 迁移为 `upload: false` / `injectDebugIds: false` 并关闭构建期 release 注入 / 创建；移除 OOM 接线测试未使用的 `makeCp` 参数），`pnpm run lint:check` exit 0（root 与 platform 均 0 error）；平台 self-scan 完整 `pnpm lint` stderr / 可复现容器仍不可得，维持 blocked（所需材料与触发条件同 [M86 收尾验证记录 §2](../design/governance/2026-12-20-m86-closing-verification.md)），不宣称 self-scan 通过、不降低 `max-warnings`。
  - **2026-12-22 根因复现与修复（本地）**：在 `4a37b383` 干净检出克隆按平台链复现 `pnpm lint` exit 1 / 22 warnings（0 error），额外 14 条 `@typescript-eslint/no-redundant-type-constituents` 源于干净检出缺 workspace `dist` 类型声明；`pnpm build` 后同命令 exit 0 / 8 warnings。根因为根级 `lint` 依赖 workspace 构建产物而平台 self-scan 链 `lint` 先于 `build`；本地 `lint:check` exit 0 系残留 `dist` 掩盖。已在根 `package.json` 增加 `prelint` / `prelint:check` 前置 `pnpm build`，干净克隆修复后 `pnpm lint` exit 0 / 8 warnings、`lint:check` exit 0（root 8 / platform 6），未改 `max-warnings` / 平台 / 引擎默认链；待下一轮平台 self-scan 复验（不宣称已转绿）。详见 [根因复现与修复记录](../design/governance/2026-12-22-self-scan-lint-root-cause.md)。
  - **2026-12-23 巡检回执**：self-scan run `68a7f12f190019e2`（12-22T22:20Z，buildCommit `a7195d65`，已含 `1cb286ef` prelint 修复）仍为 `verificationsFailed=1` / `pnpm lint` exit code 1；日志显示 `prelint` 已执行（`$ pnpm build`），stderr 仍只有 `@stylistic/eslint-plugin` 两条弃用规则提示（`array-bracket-spacing` / `object-curly-spacing`）、无错误明细或 warnings 计数；本地 `064f295d` 实测 `pnpm run lint:check` exit 0（root 8 / platform 6 warnings）。维持 blocked / 外部环境差异观察，待完整 stderr 或可复现容器，不猜测根因、不降低 `max-warnings`。
  - **2026-12-24 巡检回执**：self-scan run `68a93ac61cc01e0a`（12-23T22:15Z，平台 buildCommit `064f295d`，仓库 HEAD `21b1bdfa`，已含 `1cb286ef` prelint）仍为 `verificationsFailed=1` / `pnpm lint` exit code 1（`pre-existing failure (no alerts or pending fixes ...)`，`alertsFound=0`）；日志显示 `prelint` 已执行（`$ pnpm build`），stderr 仍只有 `@stylistic/eslint-plugin` 两条弃用规则提示，无错误明细或 warnings 计数；本地 `21b1bdfa` 实测 `pnpm run lint:check` exit 0（0 errors / 6 warnings）。维持 blocked / 外部环境差异观察，待完整 stderr 或可复现容器，不猜测根因、不降低 `max-warnings`。
  - **2026-12-25 巡检回执**：self-scan run `68aad6c2d98019fe`（12-25T04:40Z，平台 buildCommit `064f295d`，仓库 HEAD `00f890ee`，已含 `1cb286ef` prelint）仍为 `verificationsFailed=1` / `pnpm lint` exit code 1（`pre-existing failure (no alerts or pending fixes ...)`，`alertsFound=0`，`verificationsPassed=1` / `verificationsFailed=1`，`durationMs=588075`）；日志显示 `prelint` 已执行（`$ pnpm build`），stderr 仍只有 `@stylistic/eslint-plugin` 两条弃用规则提示，无错误明细或 warnings 计数；本地 `00f890ee` 相对平台构建仅文档 / 工作流提交，无 lint 相关改动。维持 blocked / 外部环境差异观察，待完整 stderr 或可复现容器，不猜测根因、不降低 `max-warnings`。
  - **2026-12-26 巡检回执**：self-scan run `68abcdf3fdc01646`（12-25T22:15Z，平台 buildCommit `064f295d`，仓库 HEAD `65849458`，已含 `1cb286ef` prelint）仍为 `verificationsFailed=1`（`pre-existing failure (no alerts or pending fixes ...)`，`alertsFound=0`，`verificationsPassed=1` / `verificationsFailed=1`，`durationMs=863949`）；失败形态由历次 `pnpm lint` exit code 1 变为 `timed out after 831091ms`（约 13.9 分钟），raw 日志显示 `[baseline] Skipping pre-fix baseline ... no writable work`、`[ci-alignment] ... differs`，无 stderr 错误明细；本地 `65849458` 相对平台构建仅文档 / 工作流提交，无 lint 相关改动。与已上收 M88.2（F3 长耗时验证预算与超时披露）同类长耗时验证样本，归因为平台 self-scan 外部阻塞持续（不排除容器资源 / 验证命令超时预算），维持 blocked，不降低 `max-warnings`、不改修复逻辑。
  - **2026-12-28 巡检回执**：self-scan run `68ae6121f8001931`（12-27T22:14Z，buildCommit `989ca5e2` / 2.1.0，仓库 HEAD `34fba47a`）仍 `verificationsFailed=1` / `pnpm lint` exit code 1（`pre-existing failure`，`alertsFound=0`，`vp=1`/`vf=1`，`durationMs=199141`）；stderr 仍仅两条 `@stylistic/eslint-plugin` 弃用提示；本地 `d56004a1` 根级同等命令 exit 0（0 errors / 10 warnings，恰达 `--max-warnings 10` 上限、余量 0）；12-26T22Z 批次 `68ad178b18801481` 同形。维持 blocked，待完整 stderr 或可复现容器，不猜测根因、不降低 `max-warnings`。
  - **2026-12-29 巡检回执**：self-scan run `68afaab9100016eb`（buildCommit `6239fe65`）首次发现 node-forge 告警并采样基线；基线 `pnpm lint:check` 超 600000ms、终验 `pnpm lint` 在剩余约 238s 时仍以 600000ms 启动 → `execution_timeout` / summary 缺失；本地 `0c65b245` 已修该告警并推送。维持 blocked，详见平台侧反馈 12-29 回执。
  - **2026-12-30 / 2026-12-31 巡检回执**：self-scan 连续 2 轮仍失败——`68b0f45033c017a4`（12-29T22Z，buildCommit `fda8dc82`）基线 `pnpm lint:check` 超 600000ms、`pnpm test` 基线 exit 1、终验 `pnpm lint` exit 1（stderr 仍仅两条 `@stylistic/eslint-plugin` 弃用提示）、`networkViolations=1`（`idp.example.com:443` 既有 fixture），`status=failed` / `vf=2`；`68b23de71c4010a1`（12-30T22Z，buildCommit `fda8dc82`）`alertsFound=0` 无写入跳过基线，终验 `pnpm lint` 超时 `721241ms`（limit `600000ms`）→ environment-limited / `vf=1` / `status=failed`，无 lint 错误明细。线上 buildCommit `fda8dc82` 落后本地 master 9 个提交（未部署）；维持 blocked / 平台环境差异观察，待完整 stderr 或可复现容器，不改修复逻辑、不降低 `max-warnings`。
- **真实 GitHub API 契约**：M83.3 / M83.4 固定分支 update、关闭 PR 与尝试标记往返仅 mock 单测覆盖，发布前手工核验（不阻断归档）。

### M87 归档残余（2026-12-25 登记）

- **M87.3 真实 rootless / opt-in 沙箱取证（blocked）**：未执行；需非 root rootless daemon + `SANDBOX_E2E_TOKEN` + `WITH_DOCKER_CLI=true` 镜像 / profile；M86.3 探测 blocked 结论仍适用（root/rootful/无 token/CLI false）。解除条件见 [M86 收尾验证记录 §3](../design/governance/2026-12-20-m86-closing-verification.md)；不写通过、不用宿主 rootful socket。
- **M87.1 平台 self-scan 外部复验（blocked）**：本地 warning 10→8（`ea546c16`）；`4a37b383` 干净检出复现缺 workspace `dist` 根因，`1cb286ef` 加 `prelint` / `prelint:check` 前置 `pnpm build`；平台 12-23/24/25/26 复验仍 `pnpm lint` 失败（12-25 run `68aad6c2d98019fe` exit code 1、12-26 run `68abcdf3fdc01646` 超时 `831091ms`、12-28 复验 run `68ae6121f8001931` exit code 1，本地根级余量归零 0/10 warnings），缺完整 stderr / 容器，维持 blocked，不降低 `max-warnings`（12-28T22Z 复验 `68afaab9100016eb` 新增 `execution_timeout` + summary 缺失，见平台侧反馈 12-29 回执；12-30 / 12-31 复验 `68b0f45033c017a4` / `68b23de71c4010a1` 同为平台环境超时 / exit 1，见 M83 残余 2026-12-30 / 2026-12-31 巡检回执）；详见 [根因记录](../design/governance/2026-12-22-self-scan-lint-root-cause.md)。
- 归档见 [M87 分片](archive/todo-archive-phases-m87.md)；B 待确认、D 未授权；#331 跟踪不变。

### M88 归档残余（2026-12-29 登记）

- **S2 只读 gate（2026-12-29 已实现并推送）**：原候选已移除；见 [S2 实现记录](../design/governance/2026-12-29-s2-readonly-gate.md) 与 [v0.2 规范](../design/governance/2026-12-29-dependfix-waivers-spec-v0.2.md)；legacy-release 只读回放旧台账（固定白名单 `dependfix-release` / `momei-dual`），旧门禁仍权威，release 默认不启用 repo-v1（仅显式 `--release-repo-v1` + 审批/审计元数据受控路径）/ 不切换台账；残余见下「S2 残余（2026-12-29 登记）」。
- **F1 真实仓复验（可选外部条件）**：F1（`d4d55f7e`..`3dfd111f`）已随 2026-12-26 push `4240955b` 进入 `origin/master` 并通过 CI / Docker；真实 momei / rss-image-download 平台 run 未复验，未取得前不写通过。
- **M87 残余延续**：M87.3 rootless / opt-in 沙箱取证 blocked；M87.1 平台 self-scan 外部复验 blocked（见上「M87 归档残余」）。
- **M88.2 披露边界**：真实 rss-impact-server / self-scan 平台 run 未复验；历史 run 不回填；quick-verify / 安装复检命令级超时仅日志、不进入 summary records；logs-export 归因摘要暂不带超时明细。
- **其他**：issue #331 n=1 人工受试者待安排；`security.md §5.9` / 豁免规范 v0.1 边界与旧格式发布路径待用户裁定；M88 归档不改变上述边界。


### S2 残余（2026-12-29 登记，同日后续批次更新）

- **v0.2 运行时与受控 release 路径**：已实现并推送（schemaVersion 2 校验 / Code Scanning `ruleId`+`location` 精确匹配 / fail-closed；release 仅显式 `--release-repo-v1` + 审批/审计元数据 fail-closed 允许 repo-v1）；**release 默认仍不启用 repo-v1、不切换发布台账**，按仓切换需另行授权 + 迁移 PR + 迁移后等价双跑 + 审计记录。
- **旧台账迁移**：`gate-migrate` 候选 dry-run 已实现并对 momei（9 候选）/ rss-impact-server（2 候选）/ dependfix（1 候选）生成报告；所有候选缺 owner / approvedBy / approvedAt 等 owner 确认项，未实际迁移；caomei-auth #20、momei #43 仍保留原仓旧台账；rss-impact-server 人工 Markdown 仍为人工权威（`legacy-release` 不解析，Critical #9 永不豁免须修复 / 复扫 / 下线）；禁止静默迁移。
- **试点对账结论与残余**：momei 双跑 legacy `pass` vs repo-v1 缺失 `block`（2026-12-30 内置 test-only observe 后：#39–#42 observed 4 等价，stricter 0；漏豁免 3：domutils #319/#320 + #43 仍待 repo-v1 迁移）；rss-impact-server `none` 基线与未迁移 repo-v1 均 `block`（仅代表无豁免基线，不代表人工台账等价）；dependfix 本仓发现 Code Scanning open high #34（`js/polynomial-redos`，`packages/engine/src/gate/fetch.ts`）未在旧台账；2026-12-30 已本地线性扫描修复（`5fc6d68b`），并随 `b7b7e49c` 推送 `origin/master`；Code Scanning 复扫关闭待平台回执核验（不 dismiss）。
- **`waiverMode=enforce`**：仅管理员授权，未实现；pipeline 默认仍 `off`（S1 report）。
- **推送 / 发布 / 模板生效**：S1 / S2 / v0.2 / test-only observe / P0 已随 `b7b7e49c` 推送 `origin/master`，P1 随 2026-12-30 收口提交推送；未发布 / 未触发 release / tag / workflow_dispatch / 重启；`gate/templates/*` 钉定的动作提交已进入远端（如需改为发布 tag 另行授权）。
- **试点与验证边界**：通过 `gh api` 只读快照注入引擎回放，未读取 `.env` / 未打印 token；未执行真实 Action 端到端 / 真实 token 直连 gate CLI。详见 [实现记录](../design/governance/2026-12-29-v02-runtime-release-repo-v1-migration.md)。

### 平台告警豁免 P1 残余（2026-12-30 登记）

- **P2 未授权**：`enforce` / 中心策略 / 审计 / 配额 / 逐仓迁移未实现；通知排除仅预留，当前不可达。
- **跨库迁移实测**：`4000000000000-AddScanResultWaiverColumns` 仅 SQLite 集成测试；MySQL / PostgreSQL 真库冒烟未执行。
- **UI 验证边界**：Chromium 覆盖 zh/en、light/dark、320/390/768/1024/1440 无横向溢出与视觉基线；未覆盖真机 / Firefox / Safari / 200% 缩放 / 全视口笛卡尔积。
- **真实环境**：未读 `.env` / secret，未在线调用 GitHub API；平台配置保持 env-only。
- **summary 体积观察**：`summaryJson.waiverReport` 随告警规模增长，极端仓库可评估摘要裁剪。

## 已知边界与 known-issue

### 出站审计代理的明文代理路径未纳入隧道登记集（2026-11-19 登记，持续观察）

- M62.6 只登记并销毁 CONNECT 隧道的两端 socket；明文 HTTP 代理路径的上游 `proxyReq` 不在该集合内，停止时依赖 `CONNECT_TIMEOUT_MS` 收尾（单运行生命周期内低风险）。
- 触发条件：再次出现收尾未落定且诊断分类为「未 settle 句柄」时，先核对明文代理路径；回填方式 = 为 `proxyReq` 补登记 + 关闭上限用例。

### SQLite 单文件脆弱性 + TypeORM synchronize 风险（持续观察）

- **背景**：2026-09-01 `apps/platform/data/dependfix.sqlite` 业务数据被清空事故（详见 [经验归档 §五十](../design/governance/experience-archive-§49-§69-recent-investigation.md#五十、sqlite-数据库业务数据被清空-开发环境不可恢复事故-2026-09-01)）。代码内无清空路径，最可能清空来源在代码外部（shell / CI / 运维）。
- **防御现状**：事故防御加固已完成（启动期备份 / db-restore / db-doctor / synchronize + migrationsRun 双 opt-in / e2e fixtures 双门控），规范见下方"规范挂接"。
- **持续观察项**：
  - TypeORM 1.x 升级 / 替换为 0.3.x（1.x 已停止维护）—— 当前无明确上收时机，待后续评估
  - PostgreSQL 多写者迁移 —— 当前 single-org 模型限制（依赖 D3 多租户组织体系上线），D3 未上收
  - better-sqlite3 WAL 模式启用 + auto-checkpoint 调整（减少断电时数据丢失风险）—— 已落地 `journal_mode=WAL`，但 better-sqlite3 库升级路径未评估
  - SQLite 文件 inode 监控（`fs.watch` 检测 .sqlite 文件被外部 rm / rename 触发紧急备份）—— 与启动期备份互补，可作后续加固
- **规范挂接**：[工程实践判例 EP-16](../design/governance/engineering-practice-notes.md) + [EP-17](../design/governance/engineering-practice-notes.md) + [platform.md §3.6](../standards/platform.md) + [§3.7](../standards/platform.md) + [security.md §2.1](../standards/security.md)

### E2E global-setup 串行场景 ECONNRESET 根因（持续观察）

- **已落地（部分闭环）**：~~候选 ②（Nitro h3 async generator）~~ 已 M24.2 commit `bbb8f30` 判定非根因；~~候选 ③（SQLite WAL + `busy_timeout`）~~ 已 M23.1 commit `2ffaa45` 治本落地；候选 ④（fixtures API 节流）为 M24.2 commit `bbb8f30` 登记的经验性 follow-up；helper 层兜底 `maxRetries: 2` 已 M22.7 commit `f617b56` 落地。
- **剩余未闭环**：候选 ① better-auth 1.7 transaction 关闭时序 —— 诊断基础设施已 M27.5 commit `b252f93` 落地（`AUTH_TRACE=1` / `E2E_TEST=true` 双开关），待 CI 复现一次确认是否仍存在 ECONNRESET。
- **触发条件**：CI E2E job 再次出现 global-setup 末尾 `DELETE /api/e2e/fixtures` → `ECONNRESET` 时，开启 `AUTH_TRACE=1` 跑一次定位；如复现 fixture 并发问题按经验性模板 `apps/platform/server/utils/fixtures-throttle.ts` 加 100ms 节流（见 [platform.md §3.7.1](../standards/platform.md#_3-7-1-fixtures-api-无节流默认-节流触发条件)）。

### tsdown hash:false 下 entry 与共享 chunk 文件名冲突（持续观察）

- **背景**：2026-09-28 修复 engine 多 entry（`index` + `auth`）构建产物的 dts 入口错位——`hash: false` 时 entry 与共享 dts chunk 争用 `index.d.mts`，入口声明被挤出 `index2.d.mts`，而 `packages/engine/package.json#types` 指向 `index.d.mts`，导致 `apps/platform` 解析不到 engine 导出（TS2305）。
- **已落地**：engine `tsdown.config.ts` 用 `outputOptions.chunkFileNames` 把 chunk 统一隔离到 `chunks/` 子目录，entry 名保持稳定（chunk 名解析用 `chunk.name.slice(0, -2)` 而非占位符，规避 tsdown 升级回归）。
- **持续观察项**：`packages/core` / `packages/cli` / `packages/mcp` 当前无名为 `index` 的共享 chunk（dist 无 `index2` 冲突），故未做预防性改动；若未来某包出现「多 entry 共享 dts 声明」形成名为 `index` 的共享 chunk，需同样加入 `outputOptions` chunk 隔离。
- **触发条件**：任一 `packages/*` 构建后 `dist/` 出现 `index2.d.mts` / `index2.mjs`，或下游对该包类型解析报 TS2305。

### apps/platform `.output` 不随根构建脚本重建（操作提醒）

- **背景**：根构建脚本 `pnpm -r --filter "./packages/*" build` 不含 `apps/platform`，`.output` 需单独构建。
- **影响**：类型侧由 `nuxt typecheck` 覆盖；但涉及 `packages/*/dist`（如 engine chunk 结构）变更后，容器 / 运行时冒烟前需重建 `apps/platform/.output`，否则可能引用旧产物。
- **触发条件**：① 需要容器 / 运行时冒烟验证依赖 `packages/*/dist` 的变更时；② 跑 `apps/platform` e2e 或**视觉回归**（`pnpm --filter @dependfix/platform test:visual`，M32.5）前——两者都跑 `.output` 产物，源码改动不重建则验证的是旧产物（假绿；M32.1 / M32.5 均实证）。

### 发布后镜像冒烟与历史 tag 巡检：主通道已证实、失败分支待样本（持续观察）

- **背景**：M58.4 新增 `docker.yml` 的 `post-release-smoke`（amd64 / arm64 原生 runner 拉镜像跑 `/api/health` 断言 + 历史 tag 巡检）。
- **已验证（2026-11-15，1.1.0 发布 run `43696172095`）**：① `ubuntu-24.04-arm` 原生 runner 实跑 success；② 私有 GHCR `packages: read` 登录与拉取 success；③ 历史 tag 巡检在 **amd64 腿** success（工作流条件 `matrix.arch == 'amd64'`，arm64 腿不执行该步；全量历史 checkout；summary 正文 API 不可读）；④ 两架构 `/api/health` 均为 `{"version":"1.1.0","commit":"80883880…","schema":"ok"}`。
- **仍未证实**：冒烟失败分支的 Job Summary / `::warning::` 可见性（本轮无失败样本）。
- **回填方式**：下次出现失败样本时补该分支证据；在此之前不得把「失败可见性」记为已验证。
- **触发条件**：出现冒烟失败 run 时，取该 run 的 Job Summary 与 `::warning::` 输出回填 [发布管线设计 §4.6](../design/governance/release-pipeline.md#_4-6-发布后镜像冒烟与历史-tag-巡检-2026-11-12-m58-4)。

### ACR 个人版在 arm64 主机的按 tag 拉取未实测（持续观察）

- **背景**：M58.5 收口镜像通道口径时确认：ACR 个人版按 tag 的行为依推送路径而变（0.5.0 buildx 多平台直推 → amd64 主机按 tag 得单架构；1.0.0 起 digest 合成 → registry API 回读为双平台 index，run `42381362295` 4/4）。本环境无 arm64 主机，未实测 arm64 客户端按 tag 的实际拉取结果。
- **未证实项**：arm64 主机 `docker pull <ACR tag>`（含 `--platform=linux/arm64`）是否可拿到 arm64 镜像。
- **回填方式**：在 arm 环境一次性取证，结论写回 [发布管线设计 §4.7](../design/governance/release-pipeline.md#_4-7-镜像通道矩阵与-acr-架构边界-2026-11-12-m58-5)；未回填前 ACR 继续记为「amd64 备份通道」，不得写成 arm64 运行证据。
- **触发条件**：具备 arm64 主机或需要把 ACR 作为 arm64 分发通道时。

### 宿主级 OOM 与 cgroup 标记无法解释（持续观察）

- **背景**：M46.4 的资源采集只覆盖容器 cgroup（v2/v1）；宿主级 OOM（未设容器 limit）不保证被 cgroup 捕获。M59.4 只扩展「sandbox / action 执行器 + 异常路径快照」，不采宿主 `dmesg` / `journalctl -k` 关联。
- **触发条件**：OOM 再次发生且 cgroup 标记无法解释，或 sandbox 成为主执行路径。
- **回填方式**：需要时单列候选（宿主 OOM 归因口径 + 可观测面），不得在资源采集扩展中顺手夹带。

### 全量 vitest 偶发失败（单次未复现，持续观察）

> **M76.3 已定性（2026-12-08）**：迁移测试 10 轮隔离 + 3 轮 × 8 进程并发 + 平台全量 2 轮未复现；恢复条件与复跑命令见 [testing.md §6.18](../standards/testing.md#_6-18-e2e-列表行定位与-flake-定性口径-2026-12-08)。

- **背景**：2026-10-14 M44.4 批次② 的一次全量 `pnpm test` 出现失败，但输出被调用方截断、失败明细未捕获；随后同一工作区（仅文档与注释变更）连续多次复跑均全绿，未能复现（按 [AI 协作规范 §4.7](../standards/ai-collaboration.md) 阶段 3 登记根因观察项）。
- **持续观察项**：① 再次出现时须捕获完整失败明细 + worker 编号后定位（M76.3 已对迁移测试做 10 轮 + 24 次并发定性，未复现；首要假设仍为 vitest worker 并发 / 资源竞争，其次时序敏感用例）；② 长期不复现则维持观察，恢复条件见 [testing.md §6.18](../standards/testing.md#_6-18-e2e-列表行定位与-flake-定性口径-2026-12-08)。
- **观察记录（2026-12-02）**：全量 `pnpm test` 出现 `apps/platform/server/database/migrations/1600000000000-CreateInitialSchema.test.ts > CreateInitialSchema baseline migration > drops all base tables on down` 5s 超时（1/487 files 失败，6925 passed）；单跑该文件 5 passed / 1.57s，判为并发负载下的时序敏感，非依赖解析引起（同批仅改 glob 覆盖与测试夹具）。CI Test job 未复现，维持观察。**注意：M76.3 只对 `migrations-registry.test.ts` 复跑定性，本样本（`CreateInitialSchema`）未随本轮复跑，仍按观察项保留。** **M78.5 已定性（2026-12-10）**：隔离 10 轮全部通过（每轮 5 passed），未复现；恢复条件与复跑命令见 [testing.md §6.18](../standards/testing.md#_6-18-e2e-列表行定位与-flake-定性口径-2026-12-08)，证据 `artifacts/m78.5/evidence.md`。
- **触发条件**：再次出现同形失败（本地或 CI）。

### 依赖审计豁免复核（picomatch，持续观察）

- **背景（2026-11-18）**：`master` push 的 Test job（run `44148812786`）在 prod 阻断审计失败——新发布的 `GHSA-fc5q-39xc-vjpf`（picomatch ≤ 4.0.7，**high**，单分支重复 extglob 的 ReDoS）声明 patched `>=4.0.8`，但 registry 最新仍为 4.0.7（4.0.8 未发布），overrides / `pnpm update` / `pnpm audit --fix` 均无法落地。依赖路径：`apps/platform > @nuxtjs/i18n > @intlify/unplugin-vue-i18n > @rollup/pluginutils / tinyglobby > picomatch`（构建期工具链，不进请求处理路径）。
- **处置**：按 [security.md §5.9](../standards/security.md#_5-9-发布前安全告警门禁-dependabot-alerts-code-scanning-2026-10-29-用户决策) 以 `no-fix` 登记 [`.github/release-security-exemptions.json`](../../.github/release-security-exemptions.json)（维护者 2026-11-18 确认 high 可豁免），并同步 [pnpm-workspace.yaml](../../pnpm-workspace.yaml) `audit.ignore`（§5.7：high 须先尝试修复，确无可用修复版本时按 §5.9 台账登记后方可入 `audit.ignore`）。本地复跑 prod 审计：`1 moderate (1 ignored) | 1 high (1 ignored)`，exit 0。
- **复核条件**：picomatch `>=4.0.8` 发布后加 `overrides.picomatch` 升到该线 → 复跑 `pnpm audit --prod --audit-level=moderate --registry=https://registry.npmjs.org` 通过 → 移除 `audit.ignore` 条目与 §5.9 台账条目并回填本节复核记录。
- **现状说明（2026-11-18）**：`check:release-security` 实跑 PASS（critical 0 / high 0），台账条目暂为 **stale warning**——仓库 Dependabot 尚未生成该 advisory 的告警行（advisory 已发布、告警未同步）；待告警生成后自动匹配，stale 警告消失。
- **复核记录（2026-12-21）**：`npm view picomatch version` = `4.0.7`（`dist-tags.latest` 亦为 `4.0.7`，`4.0.8` 仍未发布），保留依据仍为 `no-fix`；`pnpm-workspace.yaml` 的 `audit.ignore` 条目 `GHSA-fc5q-39xc-vjpf` 与 `.github/release-security-exemptions.json` 台账条目一致，未新增 / 放宽任何豁免。只读告警核对：Dependabot / Code Scanning / Secret Scanning open 均为 0。`pnpm audit --prod --audit-level=moderate --ignore-registry-errors --registry=https://registry.npmjs.org` exit 0（No known vulnerabilities found）；`check:release-security` exit 0 / PASS（告警汇总 open + dismissed：critical 0 / high 0（豁免 0）/ moderate 0 / low 0 / 无法判定 0），同时输出 stale warning——`dependabot GHSA-fc5q-39xc-vjpf` 当前无匹配的 high 告警。stale warning 不代表可移除豁免，解除条件保持为：`picomatch >=4.0.8` 发布后加 `pnpm-workspace.yaml` `overrides.picomatch`，复跑 prod 审计通过再移除 `audit.ignore` 条目与 `.github/release-security-exemptions.json` 台账条目。
- **触发条件**：每周回归 / 依赖升级 / `npm view picomatch version` 变化时复查。

### 依赖安全补丁的 overrides 钉定（vue-i18n 家族 / seroval，持续观察）

- **背景（2026-10-29）**：prod 阻断审计因 `vue-i18n` 家族（`GHSA-83rm-6c8r-g728`，high）与 `seroval`（`GHSA-f86p-h4j2-7qgj` / `GHSA-9wx9-5pv9-3349`，moderate）失败；advisory 声明的最小修复版本为 `vue-i18n` 家族 11.4.14、`seroval` 1.6.11（`GHSA-f86p-h4j2-7qgj` 的 patched 是 1.6.11，`GHSA-9wx9-5pv9-3349` 为 1.6.10）。
- **处置**：仅在 [pnpm-workspace.yaml](../../pnpm-workspace.yaml) `overrides` 按上述版本线钉定（`vue-i18n` 与 `@intlify/*` 用 `^11.4.14`，`seroval` 用 `~1.6.11` 收在同一 minor）；未使用 `audit.ignore` 豁免，未改动 `minimumReleaseAge`（该配置单位为分钟，本场景不构成解析障碍）。
- **范围事实**：`seroval` 钉在 `~1.6.11`（latest 已到 1.7.x，跨 minor 不会被自动采纳），`vue-i18n` 家族钉在 `^11.4.14`；同范围内的新补丁由 `pnpm update` 正常跟进，跨 minor 或放宽范围需要人工修改此处。
- **复核条件**：上游在 `vue-i18n` 家族或 `seroval` 发布新的安全修复时，评估升至该版本并同步此条；连续两个发布周期无新 advisory 时可评估放宽为上游范围。
- **触发条件**：周回归 / 依赖升级 / 审计失败定位到上述包时。

### 设计文档「文件级指针」漂移（2026-11-23 登记，持续观察）

- 现象：设计稿与源码注释写「见 `todo.md` Mxx 执行记录」但阶段归档后该段已迁出；`check:docs` 只核文件存在，核不出内容指针漂移。
- **现状（2026-11-30 实测）**：源码 84 文件 / 145 处 + `docs/design`（排除 archive）26 文件 / 53 处，合计 110 文件 / 198 处（2026-11-30 读数；2026-12-03 复测 110 文件 / 219 处）；已上收 M72.4「源码与设计稿文件级指针漂移治理」（2026-12-03 规划，同日归档闭环）。
- 处置：已随 M72.4 完成——按「`todo.md` + 段号文本（无 `#`）」形态全仓复扫并改指归档分片（复扫 0），该形态写入 §4.4 第 30 条复扫清单。

### Sentry 尾部事件（2026-11-23 登记，持续观察）

- **Sentry 尾部事件**：worker `exit(1)` 崩溃路径可能丢尾部事件——进程在事件入队后立即退出时未等待 flush；当前无复现样本，恢复条件为出现崩溃 run 缺尾部事件。

### M66 阶段残余（2026-11-25 登记，持续观察）

- **engine `auth-flow.test.ts` 偶发超时**：连续全量中出现 1 次 `expected 501 to be 401` 的 10s 超时（单跑 13 passed，与 M66 改动无 import 关系）；判为既有 flake。恢复条件：CI 复现或下次触及该文件时一并定性，不阻塞发布。

### 出站补录可复算性（2026-12-02 登记）

- **平台侧补录明细不可复算**：`scan_run` 只落 `summaryJson` 与计数，`networkAudit` 明细不落库，运行详情只展示注入状态与违规计数；「受信 registry 的 tarball 302 跨域补录」在平台路径因此只能看到计数。CLI / Action 路径可经 `RunResult.networkAudit` + 引擎日志映射复算。恢复条件：需要在平台复核补录来源时，评估明细落库（或导出）与运行详情展示；在此之前文档口径限定为「CLI / Action 可复算」。

### M67 阶段残余（2026-11-26 登记，持续观察）

- **基线红载体真实 API 与执行器作用域**：M67.2 的 issue / 草稿 PR 载体只经 server 单测 + 页面 e2e 组合验证（无稳定「基线红」夹具，真实 GitHub 创建未端到端）；`sandbox` / `github-action` 执行器不消费仓库级 `baselineRedCarrier`（UI 已按 container 条件展示，文档已声明）。恢复条件：出现可用基线红目标仓或需要把载体扩展到其它执行器时，补真实 API 取证与执行器接入。
- **视觉基线随表单字段变化**：M67.2 新增字段使 `dialog-select-open` light/dark 重建；后续若调整仓库表单布局，需按 [testing §6.7](../standards/testing.md#_6-7-视觉回归-截图识别层-apps-platform) 重新取证，不把本次基线当作布局冻结。
- **定时发布启用已上收（2026-11-30，2026-12-03 移出阶段至延期项，2026-12-05 上收 M75.5）**：M67.3 的无变更周短路（probe job）为该启用提供前置；`schedule` 已于 2026-12-01 解注释启用（首个窗口 2026-12-05），真实无变更 / 有变更轮次对照由 backlog 延期项「定时发布首窗口取证」取证并回填。

### M68 阶段残余（2026-11-28 登记，持续观察）

- **M68.4 AC2 / AC3 已上收（2026-11-30，2026-12-03 移出阶段至延期项）**：发布窗口口径的构建复用取证（skip 条件 + cold / warm 读数 + 4 tag × 3 registry 回读矩阵）由「发布构建复用取证与发布提交 skip 条件」延期项承接，依赖定时发布首个窗口；取证不足时按该项风险与缓解处置，不写成闭环。
- **沙箱镜像发布轮不自动验证**：M68.3 改为拉取式周检 + dispatch 后，发布轮不再自动跑双镜像冒烟，默认只验 `latest`（周检窗口 ≤ 7 天）；GHCR 私有包 `GITHUB_TOKEN` 登录链路已于 2026-11-27 实证（run `46026162768`，四组合 PASS）。恢复条件：需要发布轮自动验证，或发布流程调整时重新接线。
- **M68.1 原生模块端到端未取证**：变体只改安装期可执行文件面（`packages/engine` 的 fix / verify 链无代码改动，按等价论证判定）；恢复条件：以 gated docker 批次用 `PLATFORM_VARIANT=full` 跑一次 report-only 运行后回填。

### 批次续跑互斥为进程内锁（2026-11-28 登记，持续观察）

- **现状**：`POST /api/batch-runs/{id}/resume` 的并发互斥由进程内 advisory lock（`apps/platform/server/services/batch/batch-resume-lock.ts`）保证，同进程并发请求串行化；跨进程 / 多副本部署不覆盖（各自持锁，仍可能各自派生一个续跑批次）。
- **恢复条件**：引入多副本部署（多 HTTP 实例共享同一数据库）时，改为 DB 级约束（部分唯一索引 on `resumedFromBatchRunId` where `status='running'`，或数据库 advisory lock），并补跨实例并发用例；MySQL 不支持部分索引时需等价实现（唯一键 + 清理协议）。

### M70 阶段残余（2026-11-30 登记，持续观察）

- **PR Check 重试的并发与配额边界**：async 队列由 jobId 去重；同步队列模式（`QUEUE_ENABLED=false` / 无 Redis）无锁，多副本部署需分布式锁；配额从 append-only 审计事件复算，审计写失败时执行已派发但可能少计一次（`console.error` 留痕）；仅平台创建（有来源 run）的 PR 可重试，dependabot 等无来源运行返回 `PR_CHECK_RETRY_NO_SOURCE_RUN`；列表配额查询按页内仓库全量拉取事件（无时间窗 / limit）；前端可重试结论集合与服务端 `FEEDBACK_FAILURE_CONCLUSIONS` 为双份定义（当前一致，需同批维护）。恢复条件：引入多副本或需要外部 PR 重试时，改 DB 级锁 / 配额表并补跨实例用例。
- **升级探针合批的覆盖边界**：合批只覆盖常规分组路径（版本化 overrides 与成员升级为既有独立实现）；组内同时存在可批与不可批单元时多一次组级验证；安装耗时未按 cold / warm 分列。恢复条件：出现大组混合实例的成本反馈，或需要合批耗时对比数据时补读数。
- **候选池双轴证据与设计文档预算**：部分候选「可复算依据」仅有文字描述（如镜像脚本只覆盖根 `scripts` 单一形态，已随 M73.1 归档闭环），待候选批量复评时补；**`dependency-fixer-records.md` 体量已随 M71.5 闭环**（迁出 §12.1-§12.8 为 evolution 分片，2026-12-01，不调阈值；见 [todo 归档分片](archive/todo-archive-phases-m71.md)）。

### M72 阶段残余（2026-12-03 登记，持续观察）

- **override 生命周期的判据边界**：`parent>child` 仅从 lockfile `snapshots` 建图，workspace 成员作为父级时 L0 可能误列候选（L2 结构比对会整批回滚，不会误删）；真实仓库结构性覆盖（如 `tar` / `glob`）可能使首批整批回滚。恢复条件：出现 parent>child workspace 形态或整批回滚成为常态时评估。
- **M72.3 / M72.4 无残余**：v1 scope 必填化由既有 8 端点用例与类型负例覆盖；指针治理例外清单为空，复扫 0 命中。

### M73 阶段残余（2026-12-04 登记，持续观察）

- **M73.1 镜像 selector 边界**：仅接受包名（含 `@scope/name`）或 `./` 相对路径；shell 元字符 / 裸相对路径 / 通配 / 非仓库根 `working-directory` 的片段整体不执行并披露。恢复条件：出现非仓库根 `working-directory` 或复合 selector 的真实需求时重新评估。
- **预存快照的取数成本与未知态**：运行前对每个脏路径串行取 `git hash-object`（大型未跟踪树有启动开销）；「不可读」与「缺失」共用同一哨兵，若快照与提交前都不可读会被判未触碰（后续 `git add` 通常兜底失败）。恢复条件：出现启动延迟反馈，或快照读取失败成为实际风险时改为批量取哈希并区分 `UNREADABLE`。

### 目标仓库预存验证失败巡检观察（2026-12-17 登记，持续观察）

- **现象**：13:00 巡检中 5 个仓库近期 run 均为 `alertsFound=0` + `verificationsFailed=1`，日志统一为 `Verification failed for <repo>: pnpm test|pnpm install --frozen-lockfile — pre-existing failure (no alerts or pending fixes for this repository in this run), not attributed to this change`（无写入，基线红通道）；express-template / koishi-plugin-adapter-wechaty 另报 `Dependabot alerts are disabled`。
- **证据**：caomei-ui `68a037a502401770`（12-16，pnpm test，`src/composables/use-locale.test.ts` console.warn 断言失败）/ `689eee0e0b8016d7`（12-15）/ `689da476f940195b`（12-14）连续 3 日；express-template `6898d080e5801668`（12-11，pnpm test + Dependabot 未开启）；koishi-plugin-adapter-wechaty `6898d080e3001310`（12-11，install + Dependabot 未开启）；rss-image-download `6898d080d440158c`（12-11，install）；eslint-config-cmyr `6898d080b6001be8`（12-11，pnpm test）。
- **归因**：目标仓库自身预存验证失败（无告警 / 无写入，非 dependfix 缺陷）；不代改目标仓库。
- **触发条件 / 后续**：任一仓库不再复现即自然收敛；若同仓在 `alertsFound>0` 且发生写入后出现验证失败，再按 dependfix 缺陷重新研判（已由 eslint-config-cmyr 2026-12-18 触发，见下）。目标仓库开启 Dependabot alerts 后复核采集范围。
- **2026-12-18 巡检更新**：43 个纳管仓库最新 run 中，`alertsFound=0` / 无写入的预存验证失败仍集中在：express-template `68a1d3a26d8013d3`（pnpm test，`sh: line 0: npm: not found`，Dependabot alerts 仍未开启）、koishi-plugin-adapter-wechaty `68a1d3a26a801db5`（install，`ERR_PNPM_NO_LOCKFILE`，Dependabot alerts 未开启）、momei `68a1d3a25700110c` 与 rss-image-download `68a1d3a251c0138b`（install，`better-sqlite3@13.2.0` 在 slim 无编译链下 `gyp ERR! node -v v26.15.0` / `not ok`；momei 为新增样本）、caomei-ui `68a037a502401770`（12-16，pnpm test，`src/composables/use-locale.test.ts` console.warn 断言失败）。以上维持目标仓库 / 已知 slim 边界记录，不代改。
- **eslint-config-cmyr 触发重新研判（2026-12-18）**：run `68a1d3a1d4c014b1` 为 `alertsFound=1` 且实际写入（`[multi-version] semver: applying versioned overrides` → quick verify 通过），终验 `pnpm test` 因 `sh: line 0: npm: not found` 失败 → 整仓回滚、`exitCode=2`（平台 `failed`），告警未交付；`[ci-alignment] ... aligned` 且失败未被 `pre-existing` 豁免 → 不再归因为目标仓库自身红，归因为平台运行镜像移除 `npm` 的环境能力缺口（与 express-template 同根因）；已随 2026-12-18 基座回归修复（runtime 保留 npm/npx，见 [platform-image-variants.md §3.3](../design/governance/platform-image-variants.md#_3-3-基座回归与-npm-保留-2026-12-18)），风险控制转候选「平台容器执行器仓库级隔离部署化」。
- **2026-12-19 巡检更新**：46 个纳管仓库中最新 run 的问题仍集中在预存基线红与平台环境差异：momei `68a2cad30e401460`（install，`better-sqlite3@13.2.0` 在容器 `node v26.15.0` `gyp ERR! not ok`，较 2026-12-18 同形复现）、rss-image-download `68a1d3a251c0138b`（同形 install）、express-template `68a1d3a26d8013d3`（pnpm test `npm: not found`，Dependabot alerts 未开启）、koishi-plugin-adapter-wechaty `68a1d3a26a801db5`（install `ERR_PNPM_NO_LOCKFILE`，Dependabot alerts 未开启）、eslint-config-cmyr `68a1d3a1d4c014b1`（npm 缺失已由基座回归修复，待下轮 run 复验）；以上维持目标仓库 / 已知环境边界，不代改。rss-impact-server `68a2cad2fd80152a`：`alertsFound=5`、`pnpm test` 修复前即红（`[baseline] "pnpm test" already failing before this run (exit code 1)`）触发 checkpoint 选择性回滚与整仓回滚，`alertsUnfixed=5`；summary skipped=3 与日志 blocked outcomes=4 的漂移另登记候选「选择性回滚后 summary 与 alertOutcomes 计数漂移」。
- **2026-12-21 巡检更新**：45 个纳管仓库（43 个有历史 / 2 个无 run：chi-time-nlp-ts、docker-builder）回看最近 3 条共 129 个 run（2026-12-04 ~ 2026-12-20），问题 run 21 条；本轮研判最新 8 条（其余为既有样本）。momei `68a55e0116001f54` / `68a4146a0d001cff` install 预存失败 `better-sqlite3@13.2.0`（连续 3 日，维持目标仓库 / 已知 slim 边界）；rss-impact-server `68a55e010640104b` / `68a4146a01001ce6` 连续 `execution_timeout`（30 分钟上限，`pnpm test` 超时 981187ms / 930936ms，summary 为空，见 [run-failure-taxonomy](../design/governance/run-failure-taxonomy.md)「结果缺失」，已登记长耗时候选）；caomei-todo `68a4146a11801be2` Bad credentials 与 caomei-ui `68a55e0113001025` 零日志空 summary 各单次观察；dependfix self-scan 见 M83 残余 2026-12-21 回执。
- **2026-12-21 M87.2 归因同步**：目标仓库 `better-sqlite3@13.2.0` slim 安装失败与 `allowBuilds` 误配、上游缺 prebuild / Node 不兼容两类根因已在 [平台镜像工具链变体设计](../design/governance/platform-image-variants.md) §5.2 与 [验证链排障](../troubleshooting/verification.md)「原生模块安装失败」区分并给出可复制排查；momei / rss-image-download 仍为目标仓库 / slim 边界（不代改），npm/npx 保留回归由 Dockerfile runtime 断言与 smoke-test 场景 0d 的静态防回归测试锁定，express-template 尚无 2026-12-18 基座回归后的新 run 回执（修复效果按未证实记录）。
- **2026-12-22 巡检更新**：45 个纳管仓库（43 个有历史 / 2 个无 run：chi-time-nlp-ts、docker-builder）回看最近 3 条共 129 个 run（2026-12-04 ~ 2026-12-22），问题 run 19 条；本轮研判最新 8 条。12-22 批次（buildCommit `4a37b383`，9 仓）：momei `68a6d771f98011b6` install 预存失败（`better-sqlite3@13.2.0` `gyp ERR! not ok`；项目核实仓库侧无需改动，改判平台运行时偏差）；dependfix self-scan `68a6d771fc001b38` `pnpm lint` 预存失败（仓库侧 `dist` 前置缺失已修复 `1cb286ef`，待平台复验）；rss-impact-server `68a6d771edc01f7f` `alertsFound=0`、`pnpm test` 超时 699819ms（vp=4 / vf=1 / durationMs=801502，第 3 次复现）；caomei-todo / caomei-ui 已收敛；express-template `68a1d3a26d8013d3` `npm: not found` 待新 run 复验，项目确认 Dependabot alerts / security updates 已开启、open 0；rss-image-download / eslint-config-cmyr 12-11 及更早为既有样本。
- **2026-12-23 巡检更新**：45 个纳管仓库（43 个有历史 / 2 个无 run）回看最近 3 条共 129 个 run（2026-12-04 ~ 2026-12-22），规则命中 17 条、研判确认异常 16 条（另 1 条 cmyr-template-cli `6898d080ad001cdc` `alertsUnfixed=3 > alertsSkipped=2` 为 action 级计数口径，非缺陷）。12-23 批次（12-22T22:xxZ，9 仓，buildCommit `a7195d65`）：momei `68a7f12f14c01094` install 预存失败第 5 次复现（`better-sqlite3@13.2.0`，`environmentalFailures=1`，归因平台运行时偏差候选）；dependfix self-scan `68a7f12f190019e2` 仍 `pnpm lint` exit 1（见 M83 残余 2026-12-23 回执）；push-all-in-cloud `68a7f12f16401595` 正常收敛、caomei-todo `68a7f12f1b001058` completed / exit 0；rss-impact-server `68a6d771edc01f7f`（12-22，超时 699819ms，已入长耗时候选）与 12-18 既有样本维持记录。
- **2026-12-24 巡检更新**：45 个纳管仓库（43 个有历史 / 2 个无 run）回看最近 3 条共 129 个 run（2026-12-04 ~ 2026-12-23），规则命中 14 条、确认异常 13 条（另 1 条 cmyr-template-cli `6898d080ad001cdc` 为 action 级计数口径）；本轮无新增根因、无代码修复。最新整体 run `68a93ac61ec01d22`（caomei-todo）completed / exitCode=0。12-23T22:xxZ 批次（9 仓，buildCommit `064f295d`）：momei `68a93ac6188013ab`、rss-impact-server `68a93ac6070013f0`、rsshub-never-die `68a93ac61240192d`、caomei-ui `68a93ac6148014aa`、push-all-in-cloud `68a93ac61b001b58`、rss-impact-web `68a93ac616401a92`、push-all-in-one `68a93ac60fc019ae`、caomei-todo `68a93ac61ec01d22` 均正常；唯一问题 run 为 dependfix self-scan `68a93ac61cc01e0a`（`pnpm lint` exit 1，见 M83 残余 2026-12-24 回执）。既有样本（12-18 及更早）无新证据、维持记录。
- **2026-12-25 巡检更新**：45 个纳管仓库全部有历史，最新 run 均落在 2026-12-25 04:00~04:59Z；回看最近 3 条共 131 个 run（2026-12-11 ~ 2026-12-25），规则命中 12 条、无 summary 缺失 / 零时长陈旧 / alertsFailed / environmentalFailures / deliverySkipped / checksTimedOut / networkViolations。本轮无新增 dependfix 修复逻辑缺陷、无代码修复。最新整体 run `68aad6c2e1001969`（chi-time-nlp-ts）completed / exitCode=0，`alertsFound=0` / `alertsUnfixed=0` / `verificationsPassed=4` / `verificationsFailed=0`，无异常。本轮最新问题 run 3 条：express-template `68aad6c2dac013c6`（`alertsFound=0` / `vf=1`；`pnpm test` 预存失败 `EADDRINUSE :::3000`，为平台共享容器端口冲突，见下「容器执行器共享端口命名空间」）；dependfix self-scan `68aad6c2d98019fe`（`alertsFound=0` / `vp=1` / `vf=1`；`pnpm lint` exit 1，同 12-24，维持 blocked）；rss-image-download `68aad6c2cb001b2b`（`alertsFound=0` / `vf=1`；`pnpm install --frozen-lockfile` 预存失败，`better-sqlite3@13.2.0` 在 Node v26.15.0 下 `gyp ERR! not ok`，4 条门未执行，同 momei 同形证据）。历史样本：dependfix 巡检晚批 run `68aa845cfb001b20`（12-24，对应 12-25 巡检回执）/ `68a93ac61cc01e0a`（12-23，对应 12-24 巡检回执）同形 `pnpm lint` exit 1；express-template 12-18 `68a1d3a26d8013d3` 的 `npm: not found` 本轮未再出现（仓库脚本已改用 pnpm，不能单独作为 npm 保留的实仓证明）；eslint-config-cmyr 12-18 `68a1d3a1d4c014b1` 的 `npm: not found` 已不复发（12-25 最新 run 无规则命中）；cmyr-template-cli 12-11 `6898d080ad001cdc` 的 `alertsUnfixed=3 > alertsSkipped=2` 仍为 action 级计数口径（`3 alert(s) blocked across 2 package group(s)`），非缺陷。维持「不代改目标仓库」。
- **2026-12-26 巡检更新**：45 个纳管仓库全部有历史，回看最近 3 条共 131 个 run（2026-12-11 ~ 2026-12-25），规则命中 12 条、本轮新增问题 run 1 条：12-25T22:xxZ 批次（9 仓，平台 buildCommit `064f295d`）中 dependfix self-scan `68abcdf3fdc01646` 为 `pnpm lint` 超时 `831091ms`（见 M83 残余 2026-12-26 回执）；同批 caomei-todo `68abcdf400c01ce0`（最新整体 run，completed / exitCode=0）、push-all-in-cloud、momei（`cross-major` 跳过 6）、rss-impact-web（`mixed-instance` 跳过 2）、caomei-ui、rsshub-never-die、push-all-in-one（`cross-major` 跳过 2）、rss-impact-server（`transitive-only` 跳过 6）均无规则命中；12-25 04:xxZ 批次问题样本 express-template `68aad6c2dac013c6`（`EADDRINUSE :::3000`）与 rss-image-download `68aad6c2cb001b2b`（`better-sqlite3@13.2.0` install）无新 run、维持既有记录；eslint-config-cmyr 12-18 `68a1d3a1d4c014b1` 与 cmyr-template-cli 12-11 `6898d080ad001cdc` 仍为既有样本（后者 action 级计数口径，非缺陷）。本轮无新增 dependfix 修复逻辑缺陷、无代码修复。
- **2026-12-28 巡检更新**：45 个纳管仓库全部有历史（最新 run 2026-12-25T04:00Z ~ 2026-12-27T22:18Z）；回看最近 3 条共 131 个 run（2026-12-11 ~ 2026-12-27），规则命中 12 条（无 summary 缺失 / 零时长陈旧 / alertsFailed / environmentalFailures / deliverySkipped / checksTimedOut / networkViolations），无已确认 dependfix 缺陷、无代码修复；新登记待评估 1 条。12-27T22Z 批次（9 仓，buildCommit `989ca5e2` / 2.1.0）：仅 self-scan `68ae6121f8001931` 命中（`pnpm lint` exit 1，见 M83 残余 2026-12-28 回执）；caomei-todo `68ae6121f9c01e28`（最新整体 run，completed / exitCode=0）与其余 7 仓（momei `cross-major` 6、rss-impact-server `transitive-only` 6、push-all-in-one `cross-major` 2、rss-impact-web `mixed-instance` 2、push-all-in-cloud converged 1、rsshub-never-die / caomei-ui `alertsFound=0`）均无命中。12-26T22Z 批次 self-scan `68ad178b18801481` 同形（12-27 巡检 MCP 超时未回执）。既有样本（express-template / rss-image-download / eslint-config-cmyr / cmyr-template-cli）无新 run、维持记录。
- **2026-12-29 巡检更新**：45 仓全部有历史，历史 run 1,348 条（2026-10-05 ~ 12-28），回看最近 3 条共 135 个、规则命中 9 条；无已确认 dependfix 缺陷、无代码修复；新登记待评估 1 条。12-28T22Z 批次（9 仓，buildCommit `6239fe65`）：最新整体 run `68afaab911401183`（caomei-todo）completed / exitCode=0；问题 run 2 条——self-scan `68afaab9100016eb`（failed / `execution_timeout` / summary 缺失）、momei `68afaab90d001e10`（`alertsFound=8` / 跳过 8（install-baseline-failed）/ `environmentalFailures=1`；`better-sqlite3@13.2.0` `gyp ERR! not ok`，12-25~27 正常）；其余 7 仓无命中。既有样本无新 run。
- **2026-12-31 巡检更新**：45 仓全部有历史，历史 run 1,364 条，回看最近 3 条共 131 个、规则命中 16 条（新批次 5 条 + 既有样本 11 条）；12-30 13:00 巡检因同仓 busy 会话跳过，12-29T22Z 批次并入本轮补研判。本轮新增 dependfix 缺陷 1 项并修复：12-30T22Z 批次 push-all-in-cloud `68b23de71ac01f1e` 与 rss-impact-server `68b23de70a801108` 均命中 `[multi-version] minimatch: upgrade failed — versioned override did not take effect: minimatch: 11.0.15 / 11.0.10 remain below 11.0.25; changes rolled back`（`alertsFailed=1`，无写入）；根因为 `buildVersionedOverrides` 只按锁定 major 生成 `minimatch@11`，未同步提升仓库既有的跨 major selector override（`minimatch@10: 11.0.15` / `minimatch@9|10: ^11.0.10`），pnpm 不重解析这些请求线；已在本地实现修复（按替换值自身 major 归线并一并提升既有同包条目），未推送 / 待平台复验。同批其他仓正常：caomei-todo `68b23de71e4014d6`（最新整体 run，completed / exitCode=0，minimatch 11.0.10→^11.0.25 修复并开 PR #7）、caomei-ui / rss-impact-web / push-all-in-one / rsshub-never-die 均无命中，momei `68b23de7198016e2` 6 条 `cross-major` 跳过。12-29T22Z 批次（12-30 补研判）：self-scan `68b0f45033c017a4`（failed，基线 `pnpm lint:check` 超时 + 终验 `pnpm lint` exit 1，`networkViolations=1` 为 `idp.example.com:443` 既有 fixture 形态）与 momei `68b0f4502f401d34`（`environmentalFailures=1`，`install-baseline-failed` 12，`better-sqlite3@13.2.0` `gyp ERR! not ok`）；12-30T22Z 批次 self-scan `68b23de71c4010a1` 为 `pnpm lint` 超时 `721241ms`（limit `600000ms`）→ failed / `vf=1`，均维持平台环境阻塞观察，不改修复逻辑。既有样本（express-template / rss-image-download / eslint-config-cmyr / cmyr-template-cli 等）无新 run、维持记录。

### 平台侧巡检反馈观察（2026-12-22 登记，持续观察）

- **express-template 工具链与告警状态**：run `68a1d3a26d8013d3`（2026-12-18）`pnpm test` 报 `npm: not found`（当时脚本 `npm run test:e2e`）；仓库侧已改用 `pnpm run test:e2e`（`6843f16`），平台侧 12-18 基座回归已保留 `npm/npx`（[platform-image-variants.md §3.3](../design/governance/platform-image-variants.md#_3-3-基座回归与-npm-保留-2026-12-18)）。**2026-12-25 新 run `68aad6c2dac013c6`** 已推进到 `pnpm test`（不再出现 `npm: not found`，但仓库脚本已改用 pnpm，不能单独作为 npm 保留的实仓证明）；新失败为 `EADDRINUSE :::3000`，归平台共享容器端口冲突（见下「容器执行器共享端口命名空间」）；该 run `reposWithAlertsDisabled=0`，未再出现「Dependabot alerts disabled」日志，告警状态误报样本暂未复现；原候选口径校正已上收 M88.1（F2）。平台仍需明确标准 npm/pnpm/corepack 可用性或 pnpm-only 支持契约，环境缺失不得归因为目标仓库失败（详见 [平台侧反馈记录 §2.2](../design/governance/2026-12-22-platform-side-feedback.md)）。巡检「Dependabot alerts 未开启」已过时（项目确认已开启、open 0），校正已上收 M88.1（F2）。
- **self-scan lint 差异（仓库侧根因已修复，平台复验未收敛）**：run `68a6d771fc001b38`（12-22）`pnpm lint` exit 1 vs 本地 `lint:check` exit 0，已复现为仓库侧 `dist` 构建前置缺口（非平台配置差异），已在 `1cb286ef` 修复；不并入平台侧改进项。**2026-12-23 平台复验**：run `68a7f12f190019e2`（buildCommit `a7195d65`，已含 `1cb286ef`）仍 `pnpm lint` exit 1、stderr 仅两条弃用规则提示，本地 `064f295d` `lint:check` exit 0 → 复验未收敛，维持观察待完整 stderr 或可复现容器。**2026-12-24 平台复验**：run `68a93ac61cc01e0a`（buildCommit `064f295d`，仓库 HEAD `21b1bdfa`）仍 `pnpm lint` exit 1、stderr 同形，本地 `21b1bdfa` `lint:check` exit 0 → 维持观察。**2026-12-25 平台复验**：run `68aad6c2d98019fe`（buildCommit `064f295d`，仓库 HEAD `00f890ee`）仍 `pnpm lint` exit 1、stderr 同形，本地无 lint 相关改动 → 维持观察。**2026-12-26 平台复验**：run `68abcdf3fdc01646`（buildCommit `064f295d`，仓库 HEAD `65849458`）`pnpm lint` 由 exit 1 变为 `timed out after 831091ms`，仍无 stderr 明细，本地无 lint 相关改动 → 维持观察。**2026-12-28 平台复验**：run `68ae6121f8001931` 回到 `pnpm lint` exit 1（`durationMs=199141`），stderr 同形；本地 `d56004a1` 根级 0 errors / 10 warnings、余量归零（12-26T22Z `68ad178b18801481` 同形）→ 维持观察。**2026-12-29 平台复验（execution_timeout 新形态）**：run `68afaab9100016eb`（12-28T22:35Z，buildCommit `6239fe65`，发现 1 条 node-forge 告警 → 采样基线）——基线 `pnpm lint:check` 超 600000ms（墙钟 1017s，本地 2m30s）、`pnpm test` 预存失败；`[multi-version] node-forge` 应用 versioned overrides；终验 `pnpm lint` 于 23:01:14 以 600000ms 启动（剩余约 238s），23:06:14 运行级 `execution_timeout` 中止 → `status=failed` / `summary` 缺失。归因：① 容器 lint >600s（平台资源差异）；② 终验 / quick-verify 未按剩余预算夹取（见下条）；③ `idp.example.com` network_violation 为自仓测试 fixture 已知形态（平台未设审计 no-proxy 豁免）。本地 `0c65b245` 已修并推送，待复验 → 维持 blocked。**2026-12-30 / 2026-12-31 平台复验**：run `68b0f45033c017a4`（build `fda8dc82`）基线 `pnpm lint:check` 超时、终验 `pnpm lint` exit 1（stderr 同形）、`idp.example.com:443` network_violation；run `68b23de71c4010a1` 终验 `pnpm lint` 超时 `721241ms`（limit `600000ms`）；两轮均无完整 stderr 或可复现容器 → 维持 blocked。详见 [根因记录](../design/governance/2026-12-22-self-scan-lint-root-cause.md)。


### 容器执行器共享端口命名空间（2026-12-25 登记，持续观察）

- **现象**：express-template 2026-12-25 最新 run `68aad6c2dac013c6`（startedAt `2026-12-25T04:50:43.594Z`，durationMs=38654）`alertsFound=0`、`verificationsFailed=1`、无写入（基线红通道）；`pnpm test` 预存失败，测试 `app e2e测试` 的 `before all` hook 报 `Uncaught Error: listen EADDRINUSE: address already in use :::3000`（`0 passing (15ms)` / `2 failing`）。
- **证据**：`get_run_logs(grouped, warn,error)` 唯一样本为 `Verification failed for CaoMeiYouRen/express-template: pnpm test — pre-existing failure (no alerts or pending fixes for this repository in this run), not attributed to this change: exit code 2 — ... listen EADDRINUSE: address already in use :::3000`；raw 日志显示 `[baseline] Skipping pre-fix baseline ... no writable work`、`[ci-alignment] ... aligned`、`No changes to commit`、`[build] ... commit=064f295dfe78e3feea9c528ffa4499a1edecd47a source=host`，无写入。平台默认 `ContainerExecutor` 为 A 模式「平台容器内执行」（`apps/platform/server/services/executor/container-executor.ts`），平台容器自身监听 `PORT`（`apps/platform/docker-compose.yml` 注入 `PORT: 3000` 并映射 `${PORT:-3000}:3000`，Dockerfile 健康检查使用 `process.env.PORT || 3000`）；目标仓库测试绑定 `:::3000` 与平台服务处于同一网络命名空间而发生端口冲突。
- **归因**：环境 / 平台（平台容器执行器与平台服务共享网络命名空间，非瞬态；非 dependfix 修复逻辑缺陷，也不是目标仓库 CI / 测试本身在标准环境下的失败）。此前 12-18 样本因更早的 `npm: not found` 未执行到端口绑定，本轮 npm 缺口不复发后才暴露该冲突。
- **建议动作**：不为单仓库调整平台默认端口或代改目标仓库测试；平台侧评估仓库级容器隔离（`executorKind=sandbox` / [平台容器执行器仓库级隔离设计](../design/governance/platform-container-isolation.md)）规避共享端口冲突，或在 run 报告 / 日志中将 `EADDRINUSE` 这类平台端口占用显式归因为平台环境冲突并提供诊断；保持基线红通道记录，不静默豁免、不误归因目标仓库。
- **触发条件**：更多目标仓库验证命令绑定 3000 或平台端口出现同形冲突；或平台评估默认启用仓库级执行器隔离时。
- **验收草案**：① 改用仓库级隔离执行器复跑 express-template `pnpm test` 通过（不再 `EADDRINUSE :::3000`）；② 若默认容器路径仍无法隔离，run 报告 / 日志区分「平台端口占用」与「目标仓库预存失败」，补对应诊断单测 / 夹具；③ 不降低验证门禁、不把平台端口冲突并入目标仓库预存豁免。

## 文档位置速查

| 内容类型 | 位置 |
|:--|:--|
| 当前阶段活跃任务 | 无进行中阶段（M88 已归档；S1 / S2 / v0.2 / test-only observe / P0 已推送；P1 随 2026-12-30 收口提交推送；P1 残余见「平台告警豁免 P1 残余」；[todo.md](todo.md)） |
| 阶段状态 | 无进行中阶段（M88 已归档；F1 + F2 + F3 已推送并 CI/Docker 全绿；S1 / S2 / v0.2 运行时、受控 repo-v1、双跑、迁移候选 dry-run、test-only observe、平台豁免 P0 已推送；P1 随 2026-12-30 收口提交推送（默认 release 未切换）；残余：逐仓迁移 / enforce / 默认 release 切换授权 / P1 跨库迁移实测（dependfix #34 已随 `b7b7e49c` 推送待复扫核验））；候选池 3 + 待上收 0；M87.3 rootless blocked / M87.1 self-scan 复验 blocked 与多项历史残余留在本文件；E1/E2、rootless / `WITH_DOCKER_CLI` 未证实保留；M84 semver 已闭环；issue #331 保持 open；v2.0.0 已发布；A+C 已归档，B 待确认、D 未授权） |
| 已完成阶段归档 | [todo-archive.md](todo-archive.md)（阶段索引 + [archive/](archive/) 分片；M0-M88 已归档） |
| 里程碑与阶段交付 | [roadmap.md](roadmap.md)（无进行中阶段；M0-M88 已归档） |
| 长期主线 / 候选 / 待人工验收 / 已知边界 | 本文档（按四象限结构） |
| 历史归档索引 | [archive/index.md](archive/index.md) |
