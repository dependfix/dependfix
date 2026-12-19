# M84 依赖安全热修（Vite critical）（2026-12-18 立项 / 2026-12-19 归档）

## 阶段概览

M84（用户 2026-12-18 安全插队授权；1 原子）：修复 Dependabot alert #140（GHSA-p4f5-76q4-ffq7 / CVE-2026-140097，critical，`docs>vitepress>vite` 解析 6.4.5）；不涉及其他依赖 / 镜像 / 发布链。

## 归档结论

- **已闭环**：M84.1 Vite critical 依赖修复（`d532ab2d`）。
- **关键结果**：`pnpm-workspace.yaml` overrides `vitepress>vite` `^6.4.4` → `^6.4.6`，`pnpm-lock.yaml` 最小同步 `vite` 6.4.5 → 6.4.6；`docs:build` / `gates:docs` / `typecheck` / `lint:check` / `frozen-lockfile` 通过；Dependabot #140 推送后 `state=fixed`，`pnpm audit` 无 vite advisory（仅剩另案 `semver` moderate `GHSA-rfgr-cjwv-66j6`）。
- **容量**：阶段窗口 `d532ab2d^..6c3747d8` 首父链 3 commits、唯一 diff 6 files / +49 −23（2026-12-19 实测；`git diff --shortstat d532ab2d^..6c3747d8`）。
- **审计**：M84.1 standard R1 Pass（W01-W02 / S01-S02 已收口；证据 `artifacts/review-gate/2026-12-18-m84-1-vite-critical.md`）。
- **推送与 CI**：归档时本地 `HEAD = origin/master = e5409d20`（`git rev-list --left-right --count HEAD...origin/master = 0 0`）；M84 窗口内提交与后续阶段外提交均已同步 `origin/master`。
- **残余**：`semver` moderate `GHSA-rfgr-cjwv-66j6` 另案评估（登记 backlog 已知边界）；M83.5 平台 self-scan 2026-12-19 回执 `verificationsFailed=1` 仍留 backlog 跟踪。

逐原子任务与验收见 [todo 归档分片](todo-archive-phases-m84.md)。
