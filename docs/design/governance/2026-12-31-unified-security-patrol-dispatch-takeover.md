# 统一安全巡查派发接线与 caomei-auth/momei 定时任务接管记录（2026-12-31）

> **状态**：已按用户 2026-12-31 裁定（`dec_78679f0f` 及人工补充回答）完成实现与本机操作：新增仓库白名单与 local-super-agent 派发接线（`--dispatch` / `--dry-run`）；暂停 caomei-auth `44fd425a-221f-4139-878b-b7b08a333e50`；新建每日 12:30 统一安全巡查任务 `0d26cabf-97e1-4a4d-9e01-0461939e1d72`；momei 原任务暂保留。**未 push、未发布、未触发 release/tag/workflow_dispatch，未修改 `.github` workflow 或 `AGENTS.md`**。
>
> **关联**：[第一阶段实现记录](./2026-12-31-unified-security-patrol-phase1.md) · [规划草案](../../plan/drafts/2026-12-31-unified-security-patrol.md) · 本机配置 `~/.config/dependfix/patrol.json`（0600，不入 Git）

## 1. 用户裁定与执行边界

- 统一安全巡查只从 `CaoMeiYouRen/caomei-auth` 与 `CaoMeiYouRen/momei` 开始，`caomei-todo` 不纳入；不做只读影子试点。
- 人工回答补充：先授权代码缺口，暂停 caomei-auth `44fd425a`，momei 暂保留（momei 原任务尚不能完全平替每日 CI/issue/PR 职责）。
- 盘点结论：caomei-auth 仅 `44fd425a`「CI 失败巡检修复」显式覆盖 security advisories / Dependabot / Code Scanning；momei 无独立依赖告警巡查任务（`7b66827f` 为每日 CI 与 issue/PR，`3a2525c9` 为每周安全 + UI diff 审计，`b361d0ca` 已禁用），按人工回答保留不动。

## 2. 代码实现

| 范围 | 落点 | 语义 |
|:--|:--|:--|
| 仓库范围白名单 | `packages/engine/src/patrol/{types,config,repos,collector,policy}.ts` | 配置新增可选 `repos`（严格 `owner/repo`、去重语义大小写不敏感、默认不限制以保持兼容；`repos: []` 在 selector 层也 fail-closed 不全选）；筛选在 archived/old/fork/disabled 之后计入 `excluded.notAllowed`；`configDigest` 纳入 `repos` 与 `dispatch`；项目映射优先精确 `owner/repo`，裸名仅在唯一时使用 |
| local-super-agent 派发 | `packages/engine/src/patrol/dispatch.ts`、`cli.ts` | 新增 `--dispatch` 与 `--dry-run`（需与 `--dispatch` 联用）；默认仅派发 `blocking=true`、目标项目在 `knownProjects` 白名单内且已映射的告警，`dispatch.includeNonBlocking` 可显式放开；POST 本机 `/api/v1/dispatch`，沿用稳定 `idempotency_key`；`dispatch_records.status=dispatched`（且项目一致）的记录跨采集轮次保留并跳过（collector upsert 不覆盖终态）；成功/失败更新状态并写 `dispatch_sent` / `dispatch_failed` 审计事件；错误与 token 脱敏，不打印仓库名/token |
| 凭据与网关 | `packages/engine/src/patrol/{config,dispatch,cli}.ts` | 仅内存解析 `LOCAL_SUPER_AGENT_TOKEN` → `GATEWAY_SUPERVISOR_TOKEN` → `GATEWAY_TOKEN`，不落盘、不进入报告/日志；非 dry-run 缺凭据 fail-fast；`gatewayUrl` 仅允许本机 loopback http(s)（拒绝 userinfo/外部地址），`LOCAL_SUPER_AGENT_URL` 空白回退默认本机地址 |
| 入口 | `package.json`、`scripts/security-patrol/run.mjs` | 新增 `pnpm run patrol:dispatch`（等价于 `node scripts/security-patrol/run.mjs --dispatch`）；`patrol:shadow` 保留兼容 |
| 本机状态 | `packages/engine/src/patrol/store.ts` | 新增查询/更新 dispatch 状态方法，复用既有 0600 SQLite schema，无迁移 |

## 3. 本机配置（0600，不入 Git）

`~/.config/dependfix/patrol.json`（权限 `600`，目录权限由既有 `~/.config/dependfix` 管理）：

- `repos`: `CaoMeiYouRen/caomei-auth`、`CaoMeiYouRen/momei`
- `knownProjects`: `caomei-auth`、`momei`
- `projects`: 仅上述两仓到各自项目映射
- `dispatch`: `gatewayUrl=http://127.0.0.1:4318`、`includeNonBlocking=false`
- 不含任何 token/secret；本机既有 `~/.local/share/dependfix/patrol.sqlite` 与 `patrol/` 维持 0600/0700。

## 4. OpenChamber 定时任务 before/after

| 项目 | 任务 | id | 计划（Asia/Shanghai） | before | after |
|:--|:--|:--|:--|:--|:--|
| caomei-auth | CI 失败巡检修复 | `44fd425a-221f-4139-878b-b7b08a333e50` | daily 12:00 | enabled | **disabled（暂停）** |
| caomei-auth | 阶段待办推进 | `ddb6882d-09b4-4ebe-8749-d670a6059d7a` | daily 18:00 | enabled | enabled（未动） |
| momei | 每日待办推进 | `95b6a427-1d6c-48da-9eb3-1a4ae1fd02b0` | daily 18:00 | enabled | enabled（保留） |
| momei | 每日 CI 与 issue/PR 修复 | `7b66827f-8f45-4d53-bb06-5c49f3c12951` | daily 12:00 | enabled | enabled（保留） |
| momei | momei 周审计（安全 + UI） | `3a2525c9-489d-4c11-8818-9a41172813fc` | cron `0 13 * * 5` | enabled | enabled（保留） |
| momei | momei 月度深审（安全 + UI） | `b361d0ca-f5e6-48e6-a176-dcb648dcdcdc` | cron `59 11 1 * *` | disabled | disabled（未动） |
| dependfix | 统一安全巡查（caomei-auth + momei） | `0d26cabf-97e1-4a4d-9e01-0461939e1d72` | daily 12:30 | 不存在 | **enabled（新建）** |

其他项目（caomei-todo / caomei-ui / dependfix 其他任务）一律未动；`automation.list` 为空；新任务与旧任务无重叠，旧 caomei-auth 任务已禁用后不会与新任务重复；新任务仅运行 `pnpm run patrol:dispatch`，只读 GitHub 并按幂等键向 local-super-agent 派发阻断级告警。

## 5. 验证证据

- 手工只读 dry-run（`node scripts/security-patrol/run.mjs --config ~/.config/dependfix/patrol.json --db /tmp/opencode/patrol-dryrun-20261231.sqlite --output-dir /tmp/opencode/patrol-dryrun-20261231 --dispatch --dry-run`，exit 0）：
  - `repos listed/selected/excluded: 504/2/502 (public 2, private 0)`；`excluded`: archived 41 / old 260 / fork 133 / notAllowed 68；
  - `alerts open/dismissed: 58/9`；`source failures: 0`；`shadow items: 64 (needs mapping 0)`；
  - `dispatch dry-run: would dispatch 32 (considered 32, already 0, skipped unmapped 0, non-blocking 32)`；
  - 报告 items 仅含 `CaoMeiYouRen/caomei-auth` 与 `CaoMeiYouRen/momei`，无 `caomei-todo`，无 token 形态字符串；临时 SQLite 中 64 条 `shadow_suggested`、无 `dispatch_sent`（证明 dry-run 无派发写入）。
- 单元测试：`packages/engine/src/patrol` 8 files / 26 tests passed（新增 allowlist、空白名单 fail-closed、dispatch 幂等/跨采集轮次保留 dispatched/项目白名单/失败脱敏/dry-run/token 优先级、CLI dispatch dry-run 与缺 token fail-fast/配置校验场景）。
- 质量门（复审修复后重跑）：`pnpm run lint:check` exit 0（0 error / 8 既有 warning）；`pnpm run lint:md:check` exit 0；`pnpm run typecheck` exit 0（全部 workspace 包与 docs）；`pnpm run build` exit 0；`pnpm run gates:docs` 23 项通过（含 mirror manifest、link/anchor、fallback 312 页）；全量 `pnpm test` 577 files passed / 3 skipped，7925 tests passed / 11 skipped；`git diff --check` 通过。
- 独立 Review Gate：第 1 轮 Reject（RG-B1：collector upsert 覆盖 `dispatched` 状态导致跨运行重复 POST），修复后复审 Pass（含 RG-W1 项目白名单、RG-W2 缺 token fail-fast、RG-W4 空 allowlist fail-closed、RG-W5 loopback/空 env 边界修复；其余 warning/suggest 记录于残余）。

## 6. 残余与待确认

- 首次真实 12:30 运行将派发约 32 条阻断级 High 告警任务（本机队列按项目并发排队）；`Medium/Low` 默认仅记录不派发，如需纳入可显式设置 `dispatch.includeNonBlocking=true`。
- 派发回执/告警关闭对账闭环、issue/PR/私有漏洞元数据、源失败分类增强与 High 60 天 waiver 字段映射仍未实现。
- caomei-auth `44fd425a` 暂停后其原有 CI 失败修复、PR/issue 处置与发布门禁不再由该任务承担；是否另设任务承接需人工确认。
- momei 任务按人工回答保留；因无专属依赖告警巡查任务，统一巡查任务暂不替代 momei 每日 CI/issue/PR。
