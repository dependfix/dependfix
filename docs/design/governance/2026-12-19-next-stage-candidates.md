# 下一阶段候选规划（2026-12-19）

> **状态**：✅ 用户 2026-12-19 最终裁定：**A+B+C，E1/E2 并行**（A 仅 P2；D 留 backlog；E3 只读评估）；已按规划规范立项 [M85](../../plan/archive/todo-archive-phases-m85.md)（7 原子，2026-12-20 已执行闭环并归档，E1/E2 deferred）。
> **规划前置**：M84 依赖安全热修已于 2026-12-19 归档（见 [todo 归档分片](../../plan/archive/todo-archive-phases-m84.md) / [roadmap 归档分片](../../plan/archive/roadmap-phases-m84.md)）；按 [规划规范 §1.1 阶段切换闸门](../../standards/planning.md#_1-1-硬性约束) 先完成归档，再产出本候选规划。

## 1. 规划输入（2026-12-19 实测；规划时点为 M84 归档后、M85 立项前）

- **仓库状态（改动前基线）**：`master`；`HEAD = origin/master = e5409d20`（`git rev-list --left-right --count HEAD...origin/master` = `0 0`）；`git status --porcelain` 为空；无未推送提交。
- **当前阶段（规划时点）**：无活跃阶段；M84（2026-12-18 安全插队，1 原子）已完成并归档，M84.1 `d532ab2d`（standard R1 Pass），Dependabot #140 `state=fixed`（M84 归档后 `todo.md` 曾骨架化；用户裁定后已立项 M85，见 [M85 归档分片](../../plan/archive/todo-archive-phases-m85.md)）。
- **最近发布 / 升级 / 提交**：最新发布 tag 为 `v1.3.1` / `@dependfix/platform@1.4.0` 等（2026-12-12 UTC / 2026-12-13 Asia/Shanghai 创建；`git for-each-ref --sort=-creatordate refs/tags`）；M84 后阶段外提交包括 `f773b1f1` 运行镜像基底回归（保留 npm/npx）、`0f72d834` engine 版本化 overrides 结论修复、`97698919`/`9cade614`/`e5409d20` caomei-ui 1.8.0 升级与基线 / 实证、`478d8374` 巡检观察与回滚计数候选。
- **待办 / 风险面**：open PR 0；open issue 仅 #331（人类可读文档分层提案，评论已接受方向，但 M82 P1 人工验收与 `docs:dev` 搜索冒烟仍在 `backlog.md`「待人工验收（真实环境，随可用性推进）」/「M82 P1 人工可用性测试与 docs:dev 搜索冒烟」 待执行）；backlog 候选评估 **6 项**（规划时；M85 上收 A/B/C 后 3 项，`backlog.md` 「候选评估中（待评估 / 本阶段延后项）」），待上收候选 0；M83.5 self-scan 2026-12-19 回执 `verificationsFailed=1`（`backlog.md`「M83 平台权限与交付链路可信收口残余」）；M84 残余 `semver` moderate `GHSA-rfgr-cjwv-66j6` 待另案评估（`backlog.md` 已知边界新增段）。
- **规划约束**：遵守 [规划规范 §1.1](../../standards/planning.md#_1-1-硬性约束)（阶段核心条目默认 4-6、上限 8；类型平衡）与 [§2.5](../../standards/planning.md#_2-5-任务详细度要求)；候选池双轴评分（重要度 × 紧急度）仅作排序输入、不替代用户阶段准入（[§2.5 候选池双轴评分](../../standards/planning.md#候选池双轴评分-重要度-×-紧急度-2026-11-28)）；本文件不改代码、不发布、不合并 PR、不关闭 issue、不创建新阶段编号。

## 2. 候选总览与排序

> 排序权重：用户既有选择与当前连续性、可执行性 / 证据充分度、风险收益、外部阻塞程度；双轴标签保留原始来源口径，不替代决策。

| 顺序 | 候选 | 方向 / 组合 | 来源与双轴 | 成本估计（规划估算，执行期以 `git diff --shortstat` 校准） | 关键前置 | 排序结论 |
|:--:|:--|:--|:--|:--|:--|:--|
| 1 | **A** | 人类文档分层 P2 + 文档国际化续作（P1 翻译可选） | `backlog.md` 「候选评估中（待评估 / 本阶段延后项）」；用户 2026-12-17 选定下期承接；P3·重要 2 / 紧急 2（决策输入优先） | P2 2-4 commits / 8-14 files / 180-400 行；P1 翻译另计 3-5 commits / 8-12 files / 500-900 行 | issue #331、M82 P1 人工验收（人工/浏览器） | **推荐主方向** |
| 2 | **C** | 选择性回滚后 summary / alertOutcomes 计数一致性修复 | `backlog.md` 「候选评估中（待评估 / 本阶段延后项）」（上收前）；P2·重要 3 / 紧急 2；run `68a2cad2fd80152a` 实据 | 2-3 commits / 3-6 files / 150-300 行 | 复现夹具与现有 checkpoint 测试 | **推荐同批工程补充** |
| 3 | **B** | 平台容器执行器仓库级隔离部署化 | `backlog.md` 「候选评估中（待评估 / 本阶段延后项）」；P2·重要 4 / 紧急 3（建议：计划） | 设计 1 commit + 实现 3-5 commits / 12-20 files / 600-1000 行（须拆子任务） | rootless Docker / 部署环境与真实 sandbox 取证（外部） | 备选主方向（安全优先时） |
| 4 | **E** | 验证残余与人工验收收口（issue #331 人工验收 / self-scan / semver moderate） | `backlog.md`「待人工验收（真实环境，随可用性推进）」/「已知边界与 known-issue」、`.session/current-task.yaml`（2026-12-18 next_steps）、M84 残余 | 1-2 文档/运维 commits / 2-4 files / 50-150 行 + 等待外部 | 受试者、平台 run 回执、npm advisory、项目所有者 | 并行前置 / 附加验证，不宜单独成阶段 |
| 5 | **D** | 发布窗口与发布链取证（schedule 首窗口 + 构建复用 / skip + 回读矩阵） | `backlog.md` 「延期 / 暂缓项」；P2·重要 4 / 紧急 2、P2·重要 3 / 紧急 2；受发布窗口阻塞 | 1-3 commits / 2-5 files / 80-200 行 + 等真实窗口 | 实际 schedule 有变更发布窗口、安全门禁、外部 registry | 留 backlog，等窗口触发 |

## 3. 候选详情

### 候选 A：人类文档分层 P2 与文档国际化续作（推荐主方向）

- **目标**：按 [人类可读文档分层设计 §5.3](./human-readable-docs.md#_5-3-p2-可跳过) 补齐 P2 入口与模板资产，提升新用户 / 开发者进入文档站的路径完整度，并处理 issue #331 的收尾验收；P1 英文翻译作为可选续作，默认留在 backlog。
- **范围条目**：
  - A1 `/project` 与 `development` 入口页及导航 / 侧栏 / 首页 / README 接线（`docs/.vitepress/config.ts`、`docs/project/*`、`docs/development/*`、`docs/index.md`、必要时 `README.md`）。
  - A2 至少 5 个页面模板（覆盖 5 类页面合同）并选 1 页实际试用（按 [human-readable-docs.md §3.2](./human-readable-docs.md#_3-2-页面合同-编号-1-8)）。
  - A3 `llms.txt` 生成评估：若实施须覆盖关键页 ≥20 个；若不生成须在规划文档记录不生成理由与重开触发。
  - A4 全量 frontmatter 与中文分词搜索评估（仅评估结论，不默认全站改格式）。
  - A5（可选，建议留 backlog）P1 新增中文页英文全量翻译与 guide-parity / mirror 登记（`backlog.md` 「候选评估中（待评估 / 本阶段延后项）」）。
  - A6 issue #331 P1 人工验收前置：n=1 可用性测试与 `docs:dev` 搜索冒烟（引用候选 E 的 E1，不重复计容量；`backlog.md`「待人工验收（真实环境，随可用性推进）」/「M82 P1 人工可用性测试与 docs:dev 搜索冒烟」）。
- **预期收益**：闭环 issue #331 P2 与用户 2026-12-17 选定方向；降低新用户 / 开发者找不到入口的问题；文档资产可复用且纯文档低风险。
- **验收标准**：
  1. AC1：`/project`、`development` 可从文档站导航 / 侧栏到达且路由无死链；`pnpm run check:docs`、`pnpm run gates:docs`、`pnpm docs:build` 全部通过。
  2. AC2：至少 5 个页面模板存在、覆盖页面类型合同，且至少 1 个实际页面引用 / 使用；`check:human-docs` 未回退。
  3. AC3：`llms.txt` 决策有文档落点；若生成则关键页 ≥20（输出路径、生成命令与门禁 / 单测纳入）；若不做则写明理由与重开条件。
  4. AC4：若批准 A5，P1 新增页全部有 en-US 对应页且 mirror / parity / fallback 门禁通过；若未批准则不留半成品翻译。
  5. AC5：E1 人工验收有结果记录（通过 / warning / fail 阈值按 `backlog.md`「待人工验收（真实环境，随可用性推进）」/「M82 P1 人工可用性测试与 docs:dev 搜索冒烟」）或显式登记未执行原因与责任人；不得以自动检查代替 n=1 可用性结论。
- **影响范围（文件 / 模块）**：`docs/.vitepress/config.ts`、`docs/project/`、`docs/development/`、`docs/index.md`、`README.md`、`docs/guide/*` / `docs/reference/*`（模板与试用页）、`docs/i18n/en-US/**`（仅 A5）、`docs/i18n/en-US/design/mirror-manifest.md`、`docs/design/governance/human-readable-docs.md`（必要时状态/决策）、`scripts/check-human-docs.mjs`（仅新增检查时）；无 `apps/` / `packages/` 运行时代码。
- **依赖与前置**：M80/M82 已归档；issue #331 与 M82 P1 人工验收待处理；用户批准 D1/D2/D3；A6 需 1 名受试者与人工浏览器；A5 需翻译预算与英文需求证据。
- **工作量估计**：A1-A4（P2 核心）预计 2-4 commits / 8-14 files / 180-400 行文档；A5 另增 3-5 commits / 8-12 files / 500-900 行；A6 为人工耗时（小时级）与等待。上述为规划估算（执行角色），实施后以 `git diff --shortstat` 校准。
- **风险与放弃条件**：导航 / 跨 locale 死链（每 commit 跑 `gates:docs`/`docs:build`）；模板维护成本（先做 5 个最小合同模板）；`llms.txt` 易过期（无自动门禁不做）；英文翻译双维护成本（默认不纳入，保留候选）；若 P2 超出文档预算或模板无人使用，停止扩面并把剩余项退回 backlog；若用户选择 B/C 主方向，A 不启动。
- **自动 / 外部**：A1-A4 可由执行角色自动推进；A6 为外部 / 人工；A5 需预算决策。

### 候选 B：平台容器执行器仓库级隔离部署化（备选主方向）

- **目标**：在恢复 npm/npx 后（`f773b1f1`，[platform-image-variants.md §3.3](./platform-image-variants.md#_3-3-基座回归与-npm-保留-2026-12-18)）降低共享平台镜像中目标仓库脚本的工具面风险，让仓库级 `executorKind=sandbox` / `sandboxImage` 在默认部署中有可落地启用与回退路径；不以隐藏 PATH 冒充安全隔离。
- **范围条目**：
  - B1 设计 / 决策记录：评估 rootless Docker、镜像预拉、compose opt-in、降级判读与迁移指引（扩写 `platform-image-variants.md` 或 [executor-sandbox-deployment-observability.md](./executor-sandbox-deployment-observability.md)）。
  - B2 部署与配置：`apps/platform/Dockerfile`、`docker-compose*.yml`、相关环境变量与自检端点，明确默认安全边界与 opt-in 路径。
  - B3 平台侧仓库执行器：`apps/platform/server` 的 `executorKind` / `sandboxImage` 解析、`sandbox_unavailable` → `container` 降级在运行详情 / 日志的可见披露；必要时仓库表单 UI（`apps/platform/app`）与 `docs/guide/sandbox.md` / `deployment.md`。
  - B4 测试与取证：单测 / e2e 覆盖每仓镜像、降级与配置校验；真实 rootless 环境若有则记录 run id 与日志，否则登记未证实。
- **预期收益**：直接降低共享执行镜像的脚本攻击面，使既有 sandbox 能力从“功能具备”变为“可部署可用”，并让降级风险可观测。
- **验收标准**：
  1. AC1：设计先冻结部署路径、默认行为、回退与不做什么（禁止挂载 `docker.sock`、DinD `--privileged`、把 PATH 隐藏当隔离）。
  2. AC2：部署文档给出可复制 opt-in / 回退命令与 `GET /api/sandbox/self-check` 判读；默认 compose 不引入隐式提权。
  3. AC3：单测 / e2e 覆盖 `sandbox_unavailable` 降级披露、每仓镜像选择、配置校验；若新增 / 修改 UI，按 [规划规范 §2.6](../../standards/planning.md#_2-6-用户可达性与-ui-交付判定-hard-requirement-2026-11-24) 覆盖入口、空态 / 错误态与主路径。
  4. AC4：`pnpm run lint:check`、`typecheck`、定向测试、`build`、`gates:docs` 通过；真实 rootless 取证缺失时明确未证实，不声称闭环。
- **影响范围（文件 / 模块）**：`docs/design/governance/platform-image-variants.md` / `executor-sandbox-deployment-observability.md`、`docs/guide/sandbox.md`、`docs/guide/deployment.md`、`apps/platform/docker*`、`apps/platform/Dockerfile`、`apps/platform/server/**`（执行器 / 自检 / repo config）、`apps/platform/app/**`（仅 UI 变更时）、平台测试与 e2e、必要时 `.github/workflows/docker.yml`。
- **依赖与前置**：rootless Docker daemon、`uidmap`、部署主机支持与真实 sandbox 环境（外部）；现有 `sandbox` / `sandbox-full` 与 `Repository.sandboxImage`；`f773b1f1` 基座回归；用户是否优先处理平台安全运行面。
- **工作量估计**：设计 1 commit + 实现 3-5 commits / 12-20 files / 600-1000 行（规划估算）；按 [规划规范 §1.1](../../standards/planning.md#_1-1-硬性约束) 必须拆 2-3 个子任务，每批 ≤10 files / ≤800 行；真实环境验证另计等待。
- **风险与放弃条件**：部署复杂度与运维门槛（默认保持安全、opt-in 可回退）；误配置可能导致沙箱不可用（降级披露与自检）；真实 rootless 环境不可得（不得用假数据关闭，可先交设计 / 文档并登记未证实）；若用户不批准平台面优先级或宿主无法支持 rootless Docker，降级为仅设计 / 文档记录，不进入实现；放弃以 PATH / 权限隐藏替代容器隔离的方案。
- **自动 / 外部**：B1/B2/B3 代码与文档实现可自动推进；真实 rootless Docker / 部署验证为外部环境依赖；安全边界与默认行为需用户裁定。

### 候选 C：选择性回滚后 summary 与 alertOutcomes 计数一致性修复（推荐同批补充）

- **目标**：修复 `packages/engine` 在 checkpoint 选择性回滚 / 降级为整仓回滚后，恢复 `allActions` / `progress` / `summary` 但未恢复 `ctx.alertOutcomes` 导致的计数漂移，确保报告、摘要与告警级结果一致。
- **范围条目**：
  - C1 复现与根因：基于 run `68a2cad2fd80152a` 的 `[rollback]` / `[summary]` 证据，核对 `packages/engine/src/app/verification-checkpoint.ts` 的 `restoreProgressAndActions`（L394-409，调用点 L468）与 `repo-fix-finalize.ts` / `result-assembly.ts` 的计数消费。
  - C2 修复：在 checkpoint 快照 / 恢复 `alertOutcomes` 或按最终 actions 重建 outcomes，并明确 skipped / blocked / passed 单元被回滚时的口径。
  - C3 回归测试：新增「group skip / 已通过单元后发生 selective rollback / degraded repo rollback」定向用例，锁定 `sum(summary.alertsSkippedByReason) === summary.alertsSkipped`、`alertOutcomes` blocked 与 summary 对齐、`alertsFixed` / `alertsUnfixed` 与最终 actions 一致。
- **预期收益**：消除已复现的 engine 计数失真，提升报告与平台 ScanResult 回写的可信度；范围小、验证清晰，适合作为下期工程正确性补充。
- **验收标准**：
  1. AC1：新增回归用例在修复前复现漂移、修复后通过（`packages/engine` 定向测试 + 全量 engine test 通过）。
  2. AC2：`sum(summary.alertsSkippedByReason)` 按告警数 / 原因单位等于 `summary.alertsSkipped`；`alertOutcomes` 汇总 blocked 与 summary 一致；回滚后 `alertsFixed` / `alertsUnfixed` 与最终 actions 一致。
  3. AC3：不改变非回滚路径既有行为；保留 `ROLLBACK_GRANULARITY_DEGRADED` 等审计类降级条目不被误截断；`pnpm run lint:check` / `typecheck` 通过。
- **影响范围（文件 / 模块）**：`packages/engine/src/app/verification-checkpoint.ts`、`verification-checkpoint-degraded.test.ts`、`verification-checkpoint.test.ts`、`repo-fix-selective-rollback.test.ts`、`repo-fix-finalize.ts`（必要时）、`result-assembly.ts`（必要时）；无平台 UI / 外部服务改动。
- **依赖与前置**：run `68a2cad2fd80152a` 证据与现有 checkpoint 单测夹具；无需外部服务；用户批准纳入下期（D2）。
- **工作量估计**：2-3 commits / 3-6 files / 150-300 行（规划估算），预计是下期最小可交付工程项。
- **风险与放弃条件**：语义选择（恢复快照 vs 重建 outcomes）可能影响失败审计保留，需先用测试锁定不变量；若无法用现有夹具复现，先补最小夹具而非改无关路径；若修复牵出跨模块契约重写，退回设计先行并拆分；用户不批准时留 backlog（触发条件不变）。
- **自动 / 外部**：全部可自动执行与验证（无需人工 / 外部）；前提是用户同意纳入。

### 候选 D：发布窗口与发布链取证（留 backlog 等窗口）

- **目标**：完成两项受发布窗口阻塞的延期取证：schedule 首窗口 AC1（无变更短路）/ AC2（有变更全链）与发布构建复用 / 发布提交 skip 条件及 4 tag × 3 registry 回读矩阵；不为取证额外发版。
- **范围条目**：
  - D1 schedule 窗口：记录实际 run id、headSha、版本、tag、probe / release 结果与时长，区分 AC1 / AC2。
  - D2 构建复用 / skip 条件：在 `.github/workflows/release.yml` / release 脚本中明确发布提交 vs 普通提交的 skip 正负例语义，补断言或单测。
  - D3 回读矩阵：取得 cold / warm 构建时长与 4 tag × 3 registry 回读 12/12 digest / manifest 一致读数；无窗口时登记未证实。
- **预期收益**：将发布链从“有设计 / 局部验证”推进到真实窗口证据闭环，减少后续发版不确定性。
- **验收标准**：
  1. AC1：无变更 schedule 窗口有 run 回执且 release job 在 install 前短路（记录 run id、headSha、版本、tag、结论）。
  2. AC2：有变更窗口全链成功或有明确失败归因记录（记录 probe / release / 版本 / tag / 时长；不伪造）。
  3. AC3：skip 条件有正负例断言（发布提交 / 普通提交两形态触发集合），相关测试通过。
  4. AC4：回读矩阵 12/12 命中且 digest / manifest 一致；若窗口不可得，明确登记“未证实”而非声称闭环；不额外发布版本。
- **影响范围（文件 / 模块）**：`.github/workflows/release.yml`、`scripts/create-release-plan.mjs` 与 release 相关脚本 / 测试、`docs/design/governance/release-pipeline.md`、`docs/guide/release.md`、`docs/plan/backlog.md`；证据日志留 `artifacts/`（不提交）。
- **依赖与前置**：真实 schedule 发布窗口（每周六 20:00 Asia/Shanghai，且窗口内有待发布变更、安全门禁通过）；GitHub / npm / ghcr / docker.io / ACR 可达；不得为取证额外发版；当前最新发布 `v1.3.1`（2026-12-13），阶段解锁需等待真实窗口。
- **工作量估计**：1-3 commits / 2-5 files / 80-200 行 + 外部窗口等待（可能跨 1 周以上）；无法承诺固定完成日。
- **风险与放弃条件**：schedule 可能延迟或窗口无变更（只能得 AC1）；发布安全门禁可能再次阻断；不改变发布内容、不伪造读数；若无窗口长期不出现，保持 backlog 并记录未证实，不阻塞其他主方向；放弃把 D 强行纳入当前阶段。
- **自动 / 外部**：CI 脚本 / 文档修改可自动；真实窗口、registry 回读为外部 / 人工观察。

### 候选 E：验证残余与人工验收收口（并行前置 / 附加验证）

- **目标**：把当前分散在 backlog / session 的未闭合验证与安全治理项收口到明确证据或明确延期，避免“已知但无主”漂移。
- **范围条目**：
  - E1 M82 P1 人工验收：n=1 可用性测试（干净环境按 README / fixture / 只读 token 完成 report-only，按 ≤5 分钟等阈值记录）与 `docs:dev` 搜索冒烟（`403` / `OOM` / `lockfile` / `token` 前 3 结果）；见 `backlog.md`「待人工验收（真实环境，随可用性推进）」/「M82 P1 人工可用性测试与 docs:dev 搜索冒烟」。
  - E2 M83.5 平台 self-scan 残余：2026-12-19 run `68a2cad312401aeb`（buildCommit `e7b296d9`）已无 OOM 但 `pnpm lint` `verificationsFailed=1`、exit 1；需补全平台 lint stderr 并与本地 exit 0 对齐，若复现由用户裁决 `max-warnings` / 镜像口径（`backlog.md`「M83 平台权限与交付链路可信收口残余」）。
  - E3 M84 残余：`semver` moderate `GHSA-rfgr-cjwv-66j6` 只读影响面 / 可修复版本评估，结论写入 `backlog.md`「已知边界与 known-issue」；是否升级 / override / 豁免需用户决定（`backlog.md` 新增段）。
  - E4 issue #331 状态收口：由项目所有者确认是否在 A 阶段结束后关闭或保留评论；执行角色不擅自关闭 issue。
- **预期收益**：让 issue / self-scan / 安全残余有明确闭环或延期条件，降低“看起来完成但证据缺口仍在”的风险。
- **验收标准**：
  1. E1 有测试记录（受试者环境、步骤、耗时、通过 / warning / fail 结论）与搜索查询结果；不能执行时登记原因、责任人与触发条件。
  2. E2 平台完整 stderr 与本地输出对照记录；若差异持续，用户裁决记录到 backlog / 相关设计；不把未证实的 self-scan 写成绿。
  3. E3 有 advisory 影响面、修复版本与决策建议；豁免必须符合 [security.md §5.9](../../standards/security.md#_5-9-发布前安全告警门禁-dependabot-alerts-code-scanning-2026-10-29-用户决策) 与台账要求（如适用）。
  4. E4 状态决策有可审计记录；未获所有者同意不关闭 issue / 不改其状态。
- **影响范围（文件 / 模块）**：`docs/plan/backlog.md`（残余状态 / 触发条件）、`docs/design/governance/audit-ledger.md`（如需记录）、`docs/guide/release.md`（若涉及发布口径）、`.github/release-security-exemptions.json`（仅在用户批准豁免时）、平台运行日志 / issue 评论；不预设代码改动。
- **依赖与前置**：E1 需 1 名未使用过 dependfix 的受试者与人工浏览器；E2 需平台 next self-scan run / 日志；E3 需 npm advisory 数据与用户决策；E4 需项目所有者；大部分为**外部 / 人工**，无法自动化承诺完成。
- **工作量估计**：1-2 docs/ops commits / 2-4 files / 50-150 行（规划估算）+ 外部等待；若 E2/E3 后续需要代码 / 依赖修改，另立原子并重新估算。
- **风险与放弃条件**：人工受试者与平台 run 无法强排（保持 deferred，不阻塞主阶段）；self-scan 环境差异可能继续（记录未证实，不以本地通过覆盖）；advisory 可能无修复版（按 security §5.9 走豁免或替换决策）；用户未授权时不做 issue 状态动作 / 依赖变更；若 E 项无法在阶段内取得外部条件，转为 backlog 触发项，不宣称闭环。
- **自动 / 外部**：E3 的扫描 / advisory 数据整理可自动；E1/E2/E4 与安全豁免决策为外部 / 人工。

## 4. 推荐方案与备选

- **推荐方案（首选）：以候选 A 为主方向，建议同批纳入候选 C，E1 / E2 / E3 作为并行前置或验收项（E4 由所有者决定）。**
  - 理由：用户 2026-12-17 已明确选定 A（文档国际化续作 / #331 P2）下期承接，A 纯文档低风险且与 open issue #331 一致；C 有明确 run 证据、成本小，可平衡“文档 + 工程正确性”类型并防止已知计数缺陷继续漂移；E 不占主方向核心容量，但其 E1/E2 是 A 验收与阶段可信的前置条件。建议阶段核心条目控制在 4-6（A 拆 3-4 + C 1），E 的人工 / 外部项按用户裁定作为前置或追加临时待办，不擅自扩为代码范围。
  - 明确**不推荐**把 D 纳入当前阶段：它受真实发布窗口阻塞，放入阶段会重演 M75 移出；保持 backlog 等窗口触发。
- **备选 1：候选 B（平台容器执行器仓库级隔离部署化）**——若用户当前优先平台运行面安全 / 已有 rootless Docker 部署条件，可选 B 为主方向（双轴重要 4 / 紧急 3 为候选池最高），但需接受设计 + 2-3 子任务与外部部署取证；可把 A 留 backlog 继续承接。
- **备选 2：候选 C 单独优先**——若希望先用最小成本修复 engine 明确缺陷，可先做 C（2-3 commits），再规划 A；代价是 issue #331 P2 延后。
- **备选 3：D 作为窗口触发项**——不单独成阶段；等真实 schedule 有变更窗口或用户明确 dry-run 授权时，再按阻塞项处理并回填读数。

## 5. 需用户裁定的决策点（≤5）

| 编号 | 决策点 | 推荐 | 理由 | 类型 |
|:--|:--|:--|:--|:--|
| D1 | 下期主方向是否确定为候选 **A**（人类文档 P2），或其他 A/B/C？ | **A** | 用户 2026-12-17 已选定下期承接；纯文档低风险，直接回应 open issue #331；阶段准入仍需明确批准。 | 用户裁定 |
| D2 | 是否把候选 **C**（选择性回滚计数一致性修复）纳入下期作为工程补充？ | **纳入** | run `68a2cad2fd80152a` 有明确证据、成本 2-3 commits，与 A 类型平衡；若否，C 留 backlog。 | 用户裁定 |
| D3 | A 的范围是否只做 **P2**（入口页 / 模板 / `llms.txt` 评估 / frontmatter 与搜索评估），还是同时纳入 **P1 新增页英文全量翻译**？ | **仅 P2** | P1 翻译在 backlog 已登记暂缓（P3），双维护成本高且英文需求未证实；可保留候选待后续触发。 | 用户裁定 |
| D4 | E1（n=1 人工可用性测试 + docs:dev 搜索冒烟）与 E2（平台 self-scan lint 差异复核）如何安排？ | **阶段内并行前置；若无法安排则登记 deferred + 责任人 / 触发** | E1 需 1 名受试者和人工浏览器、E2 需平台 run / 日志，均非自动可完成；不阻塞主方向但需明确归属。 | 外部 / 人工（需用户协调） |
| D5 | 候选 D 与 E3 的处理：发布窗口取证是否继续留 backlog（不额外发版）；是否授权并行做 `semver` moderate 只读评估？ | **D 留 backlog 等真实窗口；E3 仅只读评估，后续升级 / 豁免另批审批** | D 受外部发布窗口阻塞且禁止为取证发版；E3 需先有影响面与无修复版本证据，安全豁免必须按 §5.9 可审计。 | 用户裁定 + 外部 |

**自动可做 / 外部人工边界**：M84 归档、候选 A P2 文档 / 模板 / `llms.txt` 评估、候选 C 修复与测试、候选 B 代码与文档（不含真实环境部署）均可由执行角色自动推进；E1 需受试者 / 人工浏览器，E2 需平台 run / 日志，B 的真实 sandbox 取证需 rootless Docker 环境，D 需真实发布窗口与 registry 回读，E3 升级 / 豁免与 E4 issue 状态动作需用户 / 所有者决定。

### 5.1 用户裁定结果（2026-12-19，最终）

- **D1 主方向**：候选 **A（人类文档分层 P2）** 为主方向。
- **D2 工程补充**：候选 **B（平台容器执行器仓库级隔离）** 与 **C（选择性回滚计数一致性修复）** 均纳入下期。
- **D3 A 范围**：仅做 **P2**（入口页 / 模板 / `llms.txt` 评估 / frontmatter 与搜索评估）；**P1 新增页英文全量翻译保留 backlog**。
- **D4 E1/E2**：**E1/E2 并行**推进（E1 n=1 可用性测试 + `docs:dev` 搜索冒烟；E2 平台 self-scan lint 差异复核）；外部条件未就绪时登记未执行原因与触发条件，不写为已闭环。
- **D5 D/E3**：候选 **D 留 backlog** 等真实发布窗口；**E3 `semver` moderate `GHSA-rfgr-cjwv-66j6` 仅做只读评估**（纳入 M85.5；升级 / 豁免另批审批）。
- **裁定说明**：本最终组合在初版 A+C 裁定基础上补充纳入 B（用户 2026-12-19 指示）；上述裁定对应 **M85 立项**（7 原子：M85.1-M85.3 A、M85.4 C、M85.5 E1/E2/E3、M85.6-M85.7 B，见 [M85 归档分片](../../plan/archive/todo-archive-phases-m85.md)）。

## 6. 规划边界与下一步

- 本候选规划交付时仅规划，未创建阶段编号、未写 `todo.md` 当前阶段条目、未改代码、未 push、未合并 PR、未关闭 issue；用户 2026-12-19 裁定推荐组合后已按规划规范立项 [M85](../../plan/archive/todo-archive-phases-m85.md)（已进入执行并归档，进度与提交记录见归档分片）。
- M85 已按 [规划规范 §3.1 / §3.4](../../standards/planning.md#_3-1-新需求默认走-评估-→-backlog-原则-hard-requirement) 完成交叉核验并把选中方向拆成 7 个八要素原子立项（含 M85.6 / M85.7 B 平台隔离，现见 [M85 归档分片](../../plan/archive/todo-archive-phases-m85.md)）；候选 A P2、B、C 已从 backlog 候选池上收移除，P1 翻译 / D 保留 backlog，E1/E2/E3 纳入 M85.5 并行验证；本文件保留为候选评估与用户裁定依据。
- 当前 backlog 候选未被删除或合并（除上收项）；A / B / C 上收后候选池 6 → 3（双轴 3/3），剩余条目的触发条件与双轴标签保持不变。

## 7. 关键证据索引

- M84 归档：[todo 分片](../../plan/archive/todo-archive-phases-m84.md) / [roadmap 分片](../../plan/archive/roadmap-phases-m84.md) / [归档批次日志](../../plan/archive/archive-log.md)
- 当前规划状态：[M85 归档分片](../../plan/archive/todo-archive-phases-m85.md) / [roadmap.md](../../plan/roadmap.md) / [backlog.md](../../plan/backlog.md)
- 候选来源：`backlog.md` 「候选评估中（待评估 / 本阶段延后项）」（规划时 6 项，M85 上收后 3 项）、「延期 / 暂缓项」、「待人工验收（真实环境，随可用性推进）」（M82 P1 / M83 残余）、「已知边界与 known-issue」（M84 semver 残余）
- 设计与历史：`.session/current-task.yaml`（M84 与 next_steps）；[human-readable-docs.md](./human-readable-docs.md) §5.3 / §3.2；[platform-image-variants.md](./platform-image-variants.md) §3.3 / §6；[release-pipeline.md](./release-pipeline.md) §4.8
- 当前实测（规划前 / 归档改动前基线）：`git status --porcelain` 空；`git rev-list --left-right --count HEAD...origin/master` = 0 0；`gh pr list --state open` 空；`gh issue list --state open` 仅 #331；`node scripts/check-doc-governance.mjs` 阻断 0 / warning 0（M84 归档后）
