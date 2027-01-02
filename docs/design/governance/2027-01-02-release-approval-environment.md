# 定时发布 Environment 人工审批门（方案 C，2027-01-02）

> **状态**：已实施（workflow / docs 提交后推送 master 生效；仅 dependfix，不推广其它仓）。
> **用户决策（2027-01-02）**：选择方案 C —— 保留周六 20:00 `schedule`，但定时发布需 GitHub Environment 人工审批；本批不执行正式发布动作（不手动触发 release / tag / `workflow_dispatch`）。

## 1. 背景与目标

- 2027-01-02 发布前检查通过后，用户要求本次不发布并临时停用了周六定时发布（`65ddaf31`）；随后用户选择方案 C，要求恢复定时发布并加装 Environment 人工审批，避免未授权自动发布 v2.2.0。
- 目标：保留每周定时发布自动化（`probe` → auto-version → 质量 / 安全门禁 → publish / tag / GitHub Release / Docker 派发），同时在 `release` job 之前插入人工审批 gate；不改变 `workflow_dispatch` 手动发布通道、无变更短路与 major 拦截逻辑。

## 2. GitHub Environment 配置（2027-01-02 API 实配）

- **仓库**：`dependfix/dependfix`（PUBLIC；当前用户 `CaoMeiYouRen`，id `40430746`，仓库权限 ADMIN）。
- **Environment**：`release-approval`（id `32961983698`）：
  - required reviewers：`CaoMeiYouRen`（User id `40430746`）；`prevent_self_review: false`；
  - wait timer：0；无 environment secrets（`total_count: 0`）；无 variables；
  - deployment branches：selected branches，仅 `master`（branch policy id `73743086`；`protected_branches: false`、`custom_branch_policies: true`）。
- **配置方式**：`gh api -X PUT /repos/dependfix/dependfix/environments/release-approval` + `POST .../deployment-branch-policies`（`{name:"master",type:"branch"}`）；凭据来自 `gh auth token`，未打印 token、未配置任何 secret。
- **平台边界**：GitHub 默认允许仓库管理员绕过环境保护（`Allow administrators to bypass configured protection rules`；REST API 未提供关闭字段），本仓为单所有者仓、审批人即管理员；该边界已在发布文档披露，不属于工作流旁路缺陷。

## 3. Workflow 变更（`.github/workflows/release.yml`）

- 恢复 `on.schedule`：`cron: "0 20 * * 6"` + `timezone: "Asia/Shanghai"`（每周六 20:00）；`on.push` 仍注释；`workflow_dispatch` 保留。
- 新增 `approval` job：`needs: probe`、`environment: release-approval`、`permissions: {}`（不请求 GitHub token）、无 `timeout-minutes` 覆盖；条件 <span v-pre>`${{ github.event_name == 'schedule' && needs.probe.result == 'success' && needs.probe.outputs.has_changes != 'false' && needs.probe.outputs.requires_manual_confirmation != 'true' }}`</span>；仅 schedule + probe 成功 + 存在可发布变更 + 非 major / 探测异常时请求审批。
- `release` job：`needs: [probe, approval]`；条件 <span v-pre>`${{ !cancelled() && (github.event_name != 'schedule' || (needs.probe.result == 'success' && needs.probe.outputs.has_changes != 'false' && needs.probe.outputs.requires_manual_confirmation != 'true' && needs.approval.result == 'success')) }}`</span>。`!cancelled()` 取消 GitHub 默认的 `success()` 状态检查，使 `workflow_dispatch` 在 `approval` 跳过时仍可直接发布；schedule 分支必须 `approval.result == 'success'`。
- **流程**：`schedule → probe →` 无变更跳过 `approval`/`release`；major / 探测异常由 `major-guard` 失败并跳过 `approval`/`release`；有变更且非 major 时 `approval` 进入 `release-approval` 等待 `CaoMeiYouRen` 批准，批准后 `release` 才执行 auto-version → 门禁 → publish / tag / GitHub Release / Docker 派发。`workflow_dispatch` 跳过 probe / approval。

## 4. 审批行为与安全边界

- **未批准**：`approval` 处于 `Waiting`，`release` 不启动（`needs.approval.result` 非 `success`），因此不会执行 `release:auto-version`、不会打 tag、不会发布 npm / Docker / GitHub Release。
- **拒绝**：`approval` 失败、run 失败，`release` 不运行。
- **超时**：按 GitHub 文档，等待审批的 job 若 30 天未批准会自动失败，`release` 不运行（[GitHub 文档：control-deployments §Using required reviews in workflows](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/control-deployments#using-required-reviews-in-workflows)）。
- **分支限制**：`release-approval` deployment branch policy 仅 `master`（schedule 在默认分支上注册，`GITHUB_REF=refs/heads/master`）。
- **权限最小化**：`approval` 的 `permissions: {}`（不请求 GitHub token）、无 secrets；发布写权限（`id-token: write` / `contents: write` / `actions: write` / `security-events: read`）仍只在审批后的 `release` job。
- **安全审查要点**：schedule 分支的 `release` 条件强制 `needs.approval.result == 'success'`，不存在跳过审批仍进入 release 的组合；`major-guard` 与无变更逻辑保持原条件；`approval` 条件含 `probe.result == 'success'` 防止 probe 失败时错误请求审批；`workflow_dispatch` 仅对具备仓库写权限、可手动触发的可信用户开放（既有通道，不经审批）。

## 5. 验证与 Review

- YAML 解析：`on` = `workflow_dispatch` + `schedule`（cron / timezone），jobs = `probe, major-guard, approval, release`；`approval.environment = release-approval`。
- 单测：`pnpm exec vitest run scripts/release-major-gate.test.mjs` → 5 passed（覆盖 schedule 恢复、approval 条件、release needs/if、major guard、`workflow_dispatch` 旁路）。
- 文档门禁：`pnpm run gates:docs` 23 项通过；`git diff --check` 通过。
- Review Gate：独立 code-reviewer（含安全角度）Pass；工件 `artifacts/review-gate/2027-01-02-release-approval.md`。
- 远端验证：environment GET 返回 required_reviewers=`CaoMeiYouRen`、branch policy=`master`、secrets 0；workflow 改动推送后核对远端 `release.yml`（见任务 report 证据）。
- 首次真实审批行为将在下周六 20:00 Asia/Shanghai `schedule` 窗口体现（GitHub schedule 可能延迟）；未手动触发 `workflow_dispatch` / release。

## 6. 操作、恢复与残余

- **审批操作**：Actions run → **Review deployments** → 选 `release-approval` → **Approve and deploy**（或 **Reject**）。
- **临时停用**：注释 `release.yml` 的 `schedule` 三行并推送 master（仅保留手动发布）；审批环境保留。
- **恢复**：取消三行注释并推送 master；环境审批继续生效。
- **环境维护**：`gh api -X PUT .../environments/release-approval` 更新 reviewers / branch policy；删除环境会使待审批 job 自动失败（GitHub 行为）。
- **残余 / 边界**：管理员绕过环境保护（`can_admins_bypass=true`；单所有者仓，审批人=管理员）；单审批人可用性；Waiting 审批期间占用 workflow 级 `concurrency` 组（`cancel-in-progress: false`），期间新发布 run 会排队，需先 Reject / Cancel 遗留 Waiting run；未来启用 `on.push` 前必须同步扩展 approval / probe 覆盖，否则 push 发布将跳过审批（当前 `on.push` 仍注释）；未实测真实等待态（避免触发发布链），首次真实审批将在下周六 schedule 窗口验证。
