# F3 长耗时验证预算与超时披露（M88.2，2026-12-26）

> **状态**：已实现（2026-12-26，M88.2 F3）；本地提交，未 push / 未发布。仅披露超时事实与预算缺口；**不修改全局 30 分钟默认上限**、不代改 rss-impact-server / self-scan / 其他目标仓库、不把超时并入 `pre-existing` 豁免、不改告警处置 / `security.md §5.9` / 豁免 v0.1 边界。

## 1. 目标与背景

rss-impact-server 12-19 / 12-20 连续两次 `pnpm test` 超时（930936ms / 981187ms）并在 30 分钟处触发 `execution_timeout - operation timeout after 1800000ms`、`summary={}`；12-22 `pnpm test` 超时 699819ms（`vp=4 / vf=1 / durationMs=801502`）；dependfix self-scan 12-26 `pnpm lint` 超时 831091ms（`pre-existing failure (no alerts or pending fixes ...)`，`summary` 仅剩 vp/vf/duration 计数）。历史实现只在错误文本里留下 `timed out after Xms`，平台 summary 没有命令 / 上限 / 缺口，运行级超时更是 `summaryJson = null`，离线复盘无法区分「跑太慢」与「仓库本来红」。

F3 在报告与平台运行详情显式披露超时命令、耗时、上限与预算缺口；运行级超时合成最小摘要；超时保持 environment-limited（不构成既有失败豁免证据）。

## 2. 口径与字段

| 项 | 口径 |
|:--|:--|
| 命令级超时 | `CommandResult.timedOut`（单命令超时）→ `FixAction.timedOut` + `timeoutMs`；`FixAction.error` 追加 `(limit <ms>ms)`（旧测试 / 无 `timeoutMs` 时保持原字符串） |
| 生效上限 | `CommandResult.timeoutMs` = `params.commandTimeoutMs ?? resolveCommandTimeoutMs()`（实际传给执行器的值，不靠猜） |
| 预算缺口 | `gapMs = max(0, durationMs - timeoutMs)`；`timeoutMs` 未记录时为缺省（报告显示 `—`；UI 显示本地化「上限未记录 / 预算缺口未记录」，不编造） |
| 汇总计数 | `RunSummary.verificationTimeouts`（按验证命令实例计） |
| 逐条记录 | `RunResult.verificationTimeouts[]`（`repository / command / durationMs / timeoutMs? / gapMs?`，最多 10 条）；平台快照键 `verificationTimeoutRecords` |
| 运行级超时 | 引擎无 result 时平台合成 `summary.executionTimeout = { code:'execution_timeout', limitMs, durationMs, gapMs, command, commandTimeoutMs, phase }`；`limitMs` 取 run 的 `executionTimeoutMs` 列（缺省回退全局默认 1800000ms） |
| 命令定位 | 引擎在每条验证命令开始 / 结束写 `[verify] <repo>: running "<command>" (...)` 与 `[verify] <repo>: finished "<command>" (...)` 日志（`verification-command-log.ts`）；平台反向取最后一条 `[verify]` 行，`running` 才写入 `command`，`finished` 则判定「无在跑命令」（不把已完成命令误报为超时命令） |
| 归因 | 超时 / OOM / 终止未确认属 environment-limited，不作为既有失败证据；**`noChanges`（零告警）分支不再豁免环境受限命令**（历史「超时被写成 pre-existing failure」口径校正） |
| 仓库级配置 | 已由 M55 提供（`executionTimeoutMs / verifyCommandTimeoutMs / installTimeoutMs / cloneTimeoutMs`，优先级 仓库 > env > 默认，封顶不变）；F3 不新增配置项、不改默认值与全局 30 分钟上限 |

## 3. 实现落点

- **Core**：`packages/core/src/report/verification-timeouts.ts`（`VerificationTimeoutRecord` / `buildVerificationTimeoutRecord` / 报告 `## Verification Timeouts` + 迁出的 `appendCommandOomSection`）；`run-summary.ts` 新增 `verificationTimeouts`；`types.ts` `FixAction.timedOut / timeoutMs` 与 `RunResult.verificationTimeouts`；`markdown-generator.ts` Summary 行 + 段落调用。
- **Engine**：`verification-runner.ts` 记录 `CommandResult.timeoutMs`、支持 `onCommandStart / onCommandEnd` 回调、超时错误附上限；`verification-command-log.ts` 统一 `[verify]` 日志格式（命令单行化 + 500 字符截断）；`verify-project.ts` / `helpers/index.ts` / `repo-fix-finalize.ts` 接入日志回调，动作透传 `timedOut / timeoutMs`，环境受限命令在所有分支（含 `noChanges`）不标 `preExisting`；`result-assembly.ts` 计算 `summary.verificationTimeouts` 与逐条记录（仅来自 `verifyProject` 的验证动作；`quickVerifyProject` / `probeInstallOk` 只写日志、不产出 `FixAction`，其命令级超时不进入 summary）。
- **Platform**：`run-summary-snapshot.ts` 复制 `verificationTimeoutRecords`、新增 `buildExecutionTimeoutSummary` + `extractLastRunningVerificationCommand`（日志解析按 `[verify] ... running/finished` 反向定位，最后一条为 finished 时判定无在跑命令）；`scan-orchestrator.service.ts` 的 failed 分支在无 result + `execution_timeout` 时写入合成摘要（`setFailedRunSummary`，不伪造告警计数）；`run-long-running.vue` 在 `run-detail-dialog` 与 `repo-history-dialog` 展示验证超时记录 / 执行超时摘要 / 历史无明细提示（未知上限 / 缺口显示本地化「未记录」）；zh-CN / en-US 文案同步；e2e fixtures 支持新 summary 字段。

## 4. 验收与证据

- AC1（合成样本回放）：`apps/platform/server/utils/run-summary-snapshot.test.ts` 按 4 个样本回放断言——rss-impact-server 12-19 / 12-20（`executionTimeout` 含 `command: pnpm test`、`limitMs: 1800000`、`durationMs: 1800600`、`gapMs: 600`、`commandTimeoutMs: 600000`、`phase: verify`，summary 非空；其中 1800600ms / 600ms 为合成建模值，实测证据为 30 分钟上限 + 930936ms / 981187ms 命令超时）；12-22（`durationMs: 699819`、`timeoutMs: 600000`、`gapMs: 99819`）；self-scan 12-26（`pnpm lint`、`durationMs: 831091`、`gapMs: 231091`）。Core `verification-timeouts.test.ts` 覆盖报告段渲染 / 转义 / 缺口计算 / Summary 行。
- AC2（归因与配置）：`verify-project-timeouts.test.ts` 断言 `noChanges + 超时` 不标 `preExisting`、无 `PRE_EXISTING_FAILURE`、日志 `not eligible for pre-existing exemption`；M55 `execution-limits` 现有正负例 / 默认值测试保持不变（未改配置面）。
- AC3（UI / 门禁）：Chromium e2e `alerts-sidebar.e2e.test.ts`（run-detail-dialog）与 `scans.e2e.test.ts` case 13（repo-history-dialog：验证超时记录、执行超时摘要、历史无明细提示、普通 run 不渲染）；`lint:check` / `typecheck` / 定向测试 / `gates:docs` 通过（最终读数见 M88.2 执行记录）。

## 5. 边界与残余

- 历史 run（本次改动前）没有 `timeoutMs` / `[verify]` 日志 / `verificationTimeoutRecords`：已完成的历史超时 run 仅能显示已有 summary 计数与旧错误文本；历史 `execution_timeout` run 只显示「历史记录未保存明细」提示，不回填。
- 合成样本中历史 run 的命令级上限 / 合成 durationMs / gapMs 按建模值回放（证据文档未记录当时仓库级覆盖值与精确 finishedAt）；引擎从本版起记录实际生效 `timeoutMs`，后续样本按实测显示。
- 真实 rss-impact-server / self-scan 平台 run 复验未执行（无新平台回执）；以合成样本回放 + fixture e2e 验证，不伪造实仓结论。
- 报告 / 平台 summary 只汇总**修复后验证**（`verifyProject`）产生的超时动作（`FixAction.timedOut`）；`quickVerifyProject` 与安装复检（`probeInstallOk`）只写 `[verify]` 日志、不产出 `FixAction`，其命令级超时不进入 `summary.verificationTimeouts` / `verificationTimeoutRecords`（但触发运行级 `execution_timeout` 时仍可经日志定位在跑命令）；仅基线采样超时但终验通过的运行也不在 records 中（基线超时事实仍在日志与 `[baseline] ... environment-limited` warn）。
- 预算缺口定义为「已耗时 − 生效上限」，不估算「再给多少预算能跑完」；命令文本最长 500 字符（超出截断加 `…`）。
- 仓库级超时配置沿用 M55（本阶段不新增跳过类配置；默认 30 分钟执行上限不变）。
