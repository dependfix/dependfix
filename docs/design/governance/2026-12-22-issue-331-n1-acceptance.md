# issue #331 n=1 人工可用性验收准备记录（2026-12-22）

> **状态（2027-01-02 更新）**：项目所有者 CaoMeiYouRen 2027-01-02 决定 **豁免 n=1 人工可用性测试**，接受现有 P0 / P1 / P2 交付与自动化验证证据，并接受残余风险（无真实受试者人工可用性结论）；issue [#331](https://github.com/dependfix/dependfix/issues/331) 已关闭（completed），后续不再要求 n=1 人工测试。原 2026-12-22 裁定「按 n=1 验收（不豁免）」及准备过程作为历史记录保留，见 §6。
>
> **2026-12-22 原状态（历史）**：用户 2026-12-22 裁定 issue [#331](https://github.com/dependfix/dependfix/issues/331) **按 n=1 验收**（不放宽为豁免路径）。本轮已完成可复现夹具、步骤与可自动化预检；**真实受试者步骤尚未执行**（当前环境没有未使用过 dependfix 的人工受试者），不伪造通过，issue #331 保持 **open**，等待所有者安排受试者并回填结果。
>
> **范围**：仅记录验收准备、夹具与自动化证据；不改运行时代码、不修改第三方仓库、不将 token / 密钥落盘入库。

## 1. 验收合同（来自 issue #331 P1 与 backlog「M82 P1 人工可用性测试与 docs:dev 搜索冒烟」）

- **受试者**：1 名从未使用过 dependfix 的受试者（n=1，仅作 smoke test，不宣称统计结论）。
- **环境**：干净环境（按 README 的 Node 版本 `^22.24.0 || ^24.24.0 || ^26.15.0`、pnpm）；公开 fixture 仓库与只读 token。
- **路径**：从文档首页开始，按 quick-start 完成一次 `report-only`。
- **判定**：≤5 分钟通过；6-10 分钟或 2 次求助为 warning；>10 分钟或 >2 次求助为失败。
- **关联自动化（已通过，不替代人工）**：`docs:dev` 搜索四组查询冒烟（`403` / `OOM` / `lockfile` / `token` 前 3 条命中对应页面，控制台 0 error）见 [M86 收尾验证记录](./2026-12-20-m86-closing-verification.md)。

## 2. 可复现夹具与凭证边界

- **公开 fixture 仓库**：`CaoMeiYouRen/caomei-auth`（<https://github.com/CaoMeiYouRen/caomei-auth>，public / active / 默认分支 `master`）。
- **夹具快照（2026-12-22 核对）**：open Dependabot alerts **22** 条（high **21** / medium **1**）；涉及 `tar` 等 npm 依赖（`pnpm-lock.yaml`），告警自带修复版本信息。quick-start 默认 `severity-threshold=high` 且 `max-alerts-per-repository=20` → 默认命令返回 20 条 high（1 条 high 被截断提示）；加 `--max-alerts-per-repository 50` 返回 21 条 high、无截断。
- **只读 token（由所有者提供给受试者，不落盘 / 不入库 / 不写入报告）**：
  1. Fine-grained PAT，Repository access 仅选 `CaoMeiYouRen/caomei-auth`；
  2. Repository permissions：`Contents: Read-only` + `Dependabot alerts: Read-only`（`Metadata: Read-only` 自动基线）；
  3. 验收结束后撤销或令其过期。注意：classic PAT 若带 `repo` scope 会在日志输出 token-scope 安全警告（自动化预检实测），不宜作为受试者凭证。
- 复现时通过本地环境变量 `$GITHUB_TOKEN` 传入，不写入脚本、文档、issue 或报告。

## 3. 人工受试者执行步骤（待在干净环境完成）

> **2027-01-02 更新**：以下为 2026-12-22 历史执行步骤；所有者已豁免 n=1，不再要求执行，见 §6。

1. 准备干净临时目录（不含既有 `dependfix` / `dependfix-reports` 产物），确认 `node -v` 为受支持版本（建议 `v26.15.0`）并具备 pnpm。
2. 受试者仅获得文档站首页 URL（或本地 `pnpm docs:dev` 地址）、fixture 仓库 URL 与只读 token；不预先演示命令。
3. 从文档首页进入 quick-start，按页面执行：

   ```bash
   npx dependfix report-only --repo CaoMeiYouRen/caomei-auth --github-token "$GITHUB_TOKEN"
   ```

4. 验收人记录：开始/结束时间（或秒表）、求助次数（≤2 次）、是否在 `/tmp/...` 干净目录完成、是否生成 `dependfix-reports/dependfix-report-*.md|.json` 与 `index.json`、命令 exit code、是否改动任何受管仓库。预期：exit 0、报告落盘到 `./dependfix-reports/`、目标仓库零改动。
5. 按合同判分并回填（通过 / warning / 失败）；除非用户明确接受 warning，否则仅通过后由所有者确认关闭 issue #331。
6. 流程完成后彻底清理临时目录与 token；证据只保留脱敏摘要（不保存 token、不保存告警中的敏感字段）。

## 4. 已完成的自动化预检（2026-12-22，不替代 n=1 人工结论）

- **环境**：使用 `npx node@26.15.0` 满足 README 支持基线（本机默认 `v26.13.1` 低于 engines）；`npx dependfix@2.0.0` 全新下载运行；工作目录为全新空目录 `/tmp/opencode/n1-acceptance/run-node26150-2` 与 `run-node26150-full`（未写入仓库）。预检临时使用本机既有 gh classic token（含 `repo` scope，日志触发 `[token-scope]` 警告），仅经本地环境变量/参数传入、未落盘；受试者仍须使用上述 fine-grained 只读 token。日志与结果文件扫描无 `ghp_` / `github_pat_`。
- **默认 quick-start 命令**：`exitCode=0`，**总墙钟耗时 5,498 ms**（shell `date +%s%3N` 包裹 npx 解析与执行；结果 JSON 单仓库 `durationMs=1448`），`alertsFound=20` / `alertsFixable=20` / `alertsTruncated=1`，生成报告 Markdown + JSON + `index.json`（`dependfix-reports/`）及 `--result-json ./result.json`；`runId=dependfix-mxxjbuok-wwaprs`。
- **完整 high 告警补充预检**：加 `--max-alerts-per-repository 50` 后 `exitCode=0`，**总墙钟耗时 6,328 ms**（单仓库 `durationMs=1703`），`alertsFound=21` / `alertsFixable=21` / `alertsTruncated=0`；`runId=dependfix-mxxjch7k-89hoje`。
- **只读核对**：两次均为 `report-only` / `dryRun=true` / `createPullRequest=false`；未修改目标仓库与当前仓库工作区。
- **证据工件（gitignored）**：`artifacts/n1-acceptance/2026-12-22/evidence.json`、`run-default.log`、`run-max50.log`、`result-default.json`、`result-max50.json`、`gates-docs.log`。
- **文档质量证据**：quick-start 56 行（预算 ≤100，首个命令第 15 行）；`check:human-docs` 27 页通过；`gates:docs` 23 项通过（日志 `artifacts/n1-acceptance/2026-12-22/gates-docs.log`）。

## 5. 剩余阻塞与下一步

> **2027-01-02 更新**：本节为 2026-12-22 时点状态；所有者已豁免 n=1 并关闭 issue #331，见 §6。

- **未完成**：真实 n=1 人工受试者缺失；当前自动化环境不能替代人工可用性结论。issue #331 **保持 open**。
- **下一步（所有者 / 外部）**：安排 1 名未使用过 dependfix 的受试者 + 提供只读 token；按 §3 执行并回填耗时 / 求助次数 / 结果；如结果为通过，所有者确认后关闭 issue #331；如 warning 是否接受由所有者裁定。
- **风险**：fixture 仓库告警随时间变化（当前快照 22 open）；测试前若告警被关闭或修复，可改用 `--max-alerts-per-repository` 并记录快照，或由所有者指定同一公开仓库的其他快照；`caomei-auth` 为公开仓库，token 仅具只读权限且验收后撤销。

## 6. 所有者豁免与关闭（2027-01-02）

- **决定**：项目所有者 CaoMeiYouRen 2027-01-02 决定豁免 n=1 人工可用性测试，接受既有 P0 / P1 / P2 交付与自动化验证证据，并接受残余风险——**没有真实受试者的人工可用性结论**；后续不再要求 n=1 人工测试。
- **issue 处置**：已在 [issue #331](https://github.com/dependfix/dependfix/issues/331) 发布关闭说明评论并关闭为 completed（2027-01-02T14:25:40Z）；不删除原评论、不伪造人工通过。
- **关闭依据**：
  - M80 / M82 / M85 / M86 等 P0 / P1 / P2 交付已归档；
  - `docs/guide/quick-start.md` 56 行（预算 ≤100，首个可执行命令第 15 行）；`pnpm run check:human-docs` 扫描 27 页通过；`gates:docs` 23 项通过（含 `check:human-docs`）；
  - `docs:dev` 本地搜索自动化冒烟通过（`403` / `OOM` / `lockfile` / `token` 前 3 条命中对应页面，控制台 0 error）；
  - 本记录 §4 的 n=1 自动化预检：fixture `CaoMeiYouRen/caomei-auth`，Node v26.15.0 + `npx dependfix@2.0.0`，默认命令 exit 0（5,498 ms，20 high，截断 1），`--max-alerts-per-repository 50` exit 0（6,328 ms，21 high，无截断），均为 `report-only`、目标仓库零改动。
- **证据位置**：[M86 收尾验证记录](./2026-12-20-m86-closing-verification.md)、`artifacts/n1-acceptance/2026-12-22/`（gitignored，无 token）及 issue #331 评论；如需统计性可用性结论或重新验收，可另开 issue 跟踪。
