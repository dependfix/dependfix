# M84 依赖安全热修（Vite critical）（2026-12-18 安全插队 / 2026-12-19 归档）

> **归档**：2026-12-19（下一阶段规划前置；按 [规划规范 §1.1 阶段切换闸门](../../standards/planning.md#_1-1-硬性约束) 与 [§4 阶段归档流程](../../standards/planning.md#_4-阶段归档流程) 执行）。阶段正文自 `todo.md` 迁出；原文逐行保留（相对链接按 `archive/` 目录改指：`../standards/*` → `../../standards/*`）。
>
> **阶段定位**：用户 2026-12-18 授权的安全插队；修复 Dependabot alert #140（GHSA-p4f5-76q4-ffq7 / CVE-2026-140097，critical，`docs>vitepress>vite` 解析 6.4.5）。
>
> **收口结论**：M84.1 Vite critical 依赖修复已完成（`d532ab2d`，standard R1 Pass）；推送 `a9094ce9` 后 Dependabot #140 `state=fixed`；阶段无未完成原子。
>
> **容量**：阶段窗口 `d532ab2d^..6c3747d8` 首父链 3 commits、唯一 diff 6 files / +49 −23（2026-12-19 实测；`git diff --shortstat d532ab2d^..6c3747d8`）。
>
> **残余**：`pnpm audit` 剩余 `semver` moderate `GHSA-rfgr-cjwv-66j6` 另案评估；M83.5 self-scan 2026-12-19 回执 `verificationsFailed=1` 仍在 backlog 跟踪。

## 当前阶段：M84 依赖安全热修（2026-12-18 用户授权安全插队）

> **口径说明**：用户 2026-12-18 指示将 Dependabot alert #140（GHSA-p4f5-76q4-ffq7 / CVE-2026-140097，critical，`docs>vitepress>vite` 解析 6.4.5）作为安全问题立即插队修复。本项属 [规划规范 §3.1](../../standards/planning.md#_3-1-新需求默认走-评估-→-backlog-原则-hard-requirement) 插队例外清单第 2 类（依赖链中高危漏洞）；M83 已于 2026-12-18 归档，本项直接作为当前阶段唯一原子（P0 🛡️）。
>
> **阶段优先级**：P0。**容量评估（§3.1.1）**：新建阶段仅 1 原子（2 files / 约 10 行），无既有阶段容量冲突，不触发再平衡。
>
> **目标**：将 `vitepress>vite` override 抬至 `^6.4.6` 并同步 lockfile，使 `docs>vitepress>vite` 不再解析到受影响版本 6.4.5；Dependabot #140 关闭且文档构建 / 门禁无回归。

### 进度总览

| 大条目 | 小条目 | 状态 | 提交 | 审计 | 容量 |
|:--|:--|:--|:--|:--|:--|
| M84.1 Vite critical 依赖修复 | — | [x] 完成 | `d532ab2d` | Pass（standard R1） | 1 / 2 / +10−9 |

### M84.1 Vite critical 依赖修复（P0 🛡️）

- **目标**：修复 Dependabot #140（vite critical RCE advisory）中的 `docs>vitepress>vite` 解析链。
- **范围**：`pnpm-workspace.yaml` overrides `vitepress>vite: ^6.4.4` → `^6.4.6`；`pnpm-lock.yaml`（vite 6.4.5 → 6.4.6，最小变更）；不改根 `vite ^8.4.2`（不在 advisory 受影响区间）、不改其他依赖。
- **验收标准**：
  - AC1：lockfile 中 `vite@6.4.5` 清除，`docs>vitepress>vite` 解析为 6.4.6；`pnpm install --frozen-lockfile` 通过。
  - AC2：`pnpm run docs:build` 或 `gates:docs` 通过（VitePress 正常构建）；`pnpm run lint:check` / `typecheck` 通过。
  - AC3：推送后 Dependabot alert #140 关闭（2026-12-18 推送 `a9094ce9` 后复核 `state=fixed`）。
- **不做什么**：不改其他依赖 / 基础镜像 / 发布链；不执行大范围 `pnpm audit fix` 升级。
- **依赖**：Dependabot alert #140（GHSA-p4f5-76q4-ffq7）；用户 2026-12-18 安全插队授权；`pnpm-workspace.yaml:34-35`。
- **交付物**：1 commit / 2 files / 5-20 行。
- **风险与缓解**：Vite 6.4.6 属 6.x 安全补丁线且依赖与原 6.4.5 一致；若文档构建异常回滚 override 并保留告警跟踪；VitePress peer 兼容 6.x。
- **执行记录（2026-12-18）**：`d532ab2d`（2 files / +10−9）：`pnpm-workspace.yaml` overrides `vitepress>vite` ^6.4.4 → ^6.4.6 + GHSA/CVE 注释；`pnpm-lock.yaml` 最小同步 vite 6.4.5 → 6.4.6（integrity 与相关快照引用，未刷新其它传递依赖）。验证：冻结锁文件安装 exit 0（npmjs registry）；`pnpm why vite` 显示 docs>vitepress 解析 6.4.6、root 8.4.2 不变；`docs:build` exit 0；`gates:docs` 23 项；`typecheck` 7 项目 Done；`lint:check` 0 error / 9 存量 warning；`pnpm audit` 已无 vite advisory（仅剩另案 semver moderate，另案评估）。审计 standard R1 Pass（W01 roadmap 压回 25k 内 / W02 行号修正 / S01-S02 已收口；证据 `artifacts/review-gate/2026-12-18-m84-1-vite-critical.md`）。推送 `a9094ce9` 后复核 Dependabot alert #140 `state=fixed`（2026-12-18）；残余仅另案 semver moderate（另案评估）。
