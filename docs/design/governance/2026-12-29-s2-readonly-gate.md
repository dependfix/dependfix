# S2 通用只读安全门禁与 legacy-release 实现记录（2026-12-29）

> **状态**：已在本仓完成 S2 阶段 0 实现与政策落档；已随 `b7b7e49c` 推送 `origin/master`（2026-12-30）；未发布 / 未触发 release / 未打 tag / 未重启服务 / 未修改 momei、rss-impact-server 等目标仓库。未实现 `waiverMode=enforce`、旧格式自动迁移、release 默认 `repo-v1` 切换；平台持久化 / API / UI / 通知已由 2026-12-30 P0/P1 收口（见 [P1 实现记录](./2026-12-30-platform-waiver-v02-p1.md)）。**2026-12-29 后续批次**已实现并推送 v0.2 运行时、release 受控 `repo-v1` 路径、等价双跑对账与迁移候选 dry-run（默认 release 仍未切换；见 [实现记录](./2026-12-29-v02-runtime-release-repo-v1-migration.md)）。
>
> **依据**：用户 2026-12-29 裁定（启动 S2 只读 gate + legacy-release 报告路径并配套修订 §5.9 / v0.1 边界 / Code Scanning v0.2 规范 / Secret 优先级 / 试点仓）；[通用依赖风险检查脚本 / 包 / Action 可行性评估](./2026-12-25-generic-security-gate-feasibility.md)（方案 D）；[告警豁免文件规范 v0.1](./2026-12-25-dependfix-waivers-spec-v0.1.md) 与 [v0.2](./2026-12-29-dependfix-waivers-spec-v0.2.md)；[S1 实现记录](./2026-12-29-s1-waiver-report.md)。

## 1. 实现映射

| 范围 | 实现 / 落点 | 边界 |
|:--|:--|:--|
| 只读 `dependfix gate` CLI | `packages/cli/src/gate/{args,command,index}.ts`；`packages/cli/src/cli/runner.ts` 首部路由（不进入 `createPipeline` 写路径）；`gate --help` 路由 | 只读；无修复 / PR / dismiss / 写 API；配置错误 exit 2 不产正式报告 |
| gate 纯策略 / 类型 / 报告契约 | `packages/engine/src/gate/{types,tokens,policy,markdown}.ts` | `reportVersion: 1` JSON；严重级词表 `critical\|high\|medium\|low\|unknown`（API `medium`/`moderate` 归一 `medium`）；列表每段 ≤200 条且 counts 精确 |
| 只读 GitHub 采集 | `packages/engine/src/gate/fetch.ts` | 仅 GET `/repos/{repo}/{dependabot\|code-scanning}/alerts`（open + dismissed）；10s 超时；429/5xx/限流 403 总尝试 ≤3（最多重试 2 次）；分页 100/页、≤20 页；越界 Link / 非数组 / 缺 token / 401/403/404 / 超时 → 源失败 fail-closed；token 不进入结果 / 日志 |
| 豁免来源（S2 允许） | `none`（默认）；`legacy-release`（固定白名单只读回放）；`repo-v1`（非 release 只读预览，复用 S1 `readWaiverFile` 校验；按 open/dismissed 做 category 绑定；release 默认硬拒绝） | release 默认拒绝 `repo-v1`（2026-12-29 后续批次受控路径需显式 `--release-repo-v1` + 审批 / 审计元数据）；release 不切换发布台账；S1 解析器仅 repo-v1 预览复用 |
| legacy-release 固定白名单 | `packages/engine/src/gate/{legacy,legacy-io,legacy-dependfix,legacy-momei}.ts`：`dependfix-release`（`.github/release-security-exemptions.json`）；`momei-dual`（momei allowlist + exceptions 双台账） | 不接受自由路径 / URL；`momei-exceptions` / 人工 Markdown 不单独支持；rss-impact-server 人工 Markdown 不机器解析；旧门禁仍为权威 |
| legacy 语义 | `dependfix-release`：9 字段 / critical 拒绝 / high only / 状态×category 绑定 / Code Scanning `location` 精确；`momei-dual`：allowlist 三元组、dismissed `false-positive`（dismiss reason 子串）、open 仅 Dependabot 无补丁（defer）可用 `no-fix` / `hard-fix`、测试路径 Code Scanning observe（2026-12-30 起与 v0.2 固定内置 test-only observe 同源对齐）、缺字段 / 重复身份 / 非 JSON fail-closed | 台账文件缺失 / 非法 / 重复 key / 软链 / 超限 / 越界 realpath fail-closed；与旧门禁语义逐项单测对照 |
| 只读 Action | `gate/action.yml`（composite） | 9 个授权输入；无 AI / 修复 / PR / commit / push / 清理 / override 输入；版本钉定 `pnpm/action-setup@v6.1.1`、`actions/setup-node@v7.2.0`、`actions/upload-artifact@v7.0.2`；本地构建 CLI 后调用 gate，env 传 token，捕获退出码后末步传播，失败仍上传 artifact |
| 只读模板 | `gate/templates/daily.yml`、`weekly.yml`、`release.yml` | gate job 仅 `contents: read` + `security-events: read`；`release.yml` gate 与 publish 分 job、publish `needs: gate` 且独立写权限；daily/weekly 仅非 release `repo-v1`；release 默认 `waiver-source=none`、不启用 `repo-v1`；模板中 gate action 钉定动作提交 SHA |
| Secret 优先级 | 见 §2；`packages/engine/src/gate/tokens.ts` | 仅 env / Action input；禁止命令行参数与打印 / 落盘 |
| 政策文档 | `docs/standards/security.md §5.9` 修订；review 检查点矩阵 §5.9 行扩展；`2026-12-25-dependfix-waivers-spec-v0.1.md` 边界说明；新增 v0.2 规范 | 未改 `AGENTS.md` 与其他规范；AGENTS 未授权不动 |
| 试点对账 | momei（legacy-release `momei-dual`）、rss-impact-server（`none`，人工 Markdown 不解析）只读快照回放，见 §4 | 旧台账保留权威；未改目标仓库文件；未自动迁移 |

## 2. Secret 解析优先级（仅 env / Action input）

| 来源 | 优先级（左高右低） | 说明 |
|:--|:--|:--|
| Dependabot | `DEPENDFIX_ALERTS_TOKEN` > `ALERTS_TOKEN` > `DEPENDABOT_ALERTS_TOKEN` > `DEPENDABOT_TOKEN` > `SECURITY_ALERTS_TOKEN` > `GH_PAT` > `DEPENDFIX_GITHUB_TOKEN` > `GH_TOKEN` > `GITHUB_TOKEN` | 首选新名 `DEPENDFIX_ALERTS_TOKEN`；兼容既有发布门禁名（`GH_PAT` / `DEPENDABOT_ALERTS_TOKEN` 等）与仓库既有 CLI/技能名（`ALERTS_TOKEN` / `DEPENDFIX_GITHUB_TOKEN`）；`GITHUB_TOKEN` 通常 403，仅作末位兜底 |
| Code Scanning | `CODE_SCANNING_TOKEN` > `SECURITY_ALERTS_TOKEN` > Actions 下 `GITHUB_TOKEN` > `GH_PAT` > `GH_TOKEN` > `GITHUB_TOKEN` | 保持现有门禁：Actions 用 `GITHUB_TOKEN` + `security-events: read`；本地可显式专用 token |

- Action 输入 `dependabot-alerts-token` 映射 env `DEPENDFIX_ALERTS_TOKEN`，`github-token` 默认为工作流 token（`github.token` 表达式）并映射 `GITHUB_TOKEN`；不打印 / 不写入 JSON / Markdown / artifact；错误详情经 `safeSummary` 清洗并截断 ≤200 字符。
- 空值 / 纯空白忽略；缺 token 源失败 `missing-token`（fail-closed，不视为无告警）。

## 3. 退出码 / 决策矩阵（CLI）

| 状态 | release | daily / weekly / phase-close |
|:--|:--|:--|
| 无未豁免 Critical/High、源 OK、台账有效 | `pass` / exit 0 | `pass` / exit 0（`invalidWaiverEntries>0` 或未豁免 >0 则 `report` / exit 0） |
| 未豁免 Critical/High（含 dismissed） | `block` / exit 1 | 默认 `report` / exit 0；`--fail-on high` 命中 → `block` / 1；`--fail-on critical` 仅 Critical → `block` / 1 |
| 源失败（缺 token / 401 / 403 / 404 / 429·5xx 重试耗尽 / 超时 / 分页超限 / 非数组 / 未知严重级） | `error` / exit 1 | `error` / exit 1 |
| 豁免文件级失败（缺失 legacy 台账 / 非法 JSON / 软链 / 超限等） | `error` / exit 1 | `error` / exit 1 |
| 豁免条目级无效 | `error` / exit 1 | warning，不产生豁免；单独存在时 `report` / exit 0（不因 `--fail-on` 升级；命中对应未豁免告警时按阈值阻断） |
| `--fail-on` 传入 release、release 传 `--no-code-scanning` / `--baseline`、release 默认传 `--waiver-source repo-v1`（无 `--release-repo-v1`）、未知 profile / flag、duplicate flag、`legacy-release` 缺/非法 `--legacy-format` | 配置错误 exit 2（stderr，不产正式报告） | 同左（非适用项） |

- `reportVersion: 1` 字段：`toolVersion`、`profile`、`repository`、`generatedAt`、可选 `commit`、`decision`、`exitCode`、`failOn`、`codeScanningEnabled`、`summaryText`、`sources[]`、`counts`（`openAlertsRaw` / `dismissedAlertsRaw` / `inScopeAlerts` / `alertsFound` / `alertsWaived` / `effectiveUnfixed` / `alertsBlocking` / `expiredWaiverEntries` / `reExposedAlerts` / `invalidWaiverFiles` / `invalidWaiverEntries` / `duplicateWaiverMatches` / `unusedWaiverEntries` / `reviewDueEntries` / `waiverFileDigest` / 可选 `newAlerts` / `observedAlerts` / `observedOutOfScope`）、`alertsBySeverity`、`alerts{blocking,waived,reviewDue,observed,nonBlocking,truncated}`（2026-12-30 追加 `observed` 列表与 `observedOutOfScope` 内置 test-only observe 字段）、`waiver`、`errors[]`、`warnings[]`。
- 输出：`--json-out` / `--md-out` / `--output-dir`（`gate-report.json` / `gate-report.md`）/ `--step-summary`（追加 Markdown）；无输出路径时 stdout 输出 Markdown。写文件仅写显式路径，不改动工作区其他文件。

## 4. 试点仓只读对账（2026-12-29）

**只读快照**（`gh api` 只读，open + dismissed；未改任何目标仓库文件，对账结束时两仓 `git status --porcelain` 均为空）：

| 仓库 | 快照 | 旧台账 / 格式 | 对账方法 |
|:--|:--|:--|:--|
| **CaoMeiYouRen/momei**（`6d8641a6`） | Dependabot open 6 / dismissed 0；Code Scanning open 0 / dismissed 5（#43 `js/bad-tag-filter` high dismissed；#39–#42 测试路径 dismissed high） | `.github/security/dependency-risk-allowlist.json` + `.github/security/security-alert-exceptions.json`（`momei-dual`）；旧门禁 `scripts/security/check-github-security-alerts.mjs` | 以只读快照注入 gate `fetchImpl`，分别跑 `release` 与 `daily` 的 `--waiver-source legacy-release --legacy-format momei-dual`；与 momei 旧门禁源码语义对照（旧脚本执行会读取仓库本地 `.env`，按本轮边界不读取 secret/.env，未直接执行旧脚本；语义由 `legacy-momei.test.ts` fixture 覆盖） |
| **CaoMeiYouRen/rss-impact-server**（`b997572`） | Dependabot open 6 / dismissed 0（含 high `domutils` #370/#371）；Code Scanning open 0 / dismissed 1（#9 `js/request-forgery` **critical** dismissed） | `docs/security-waivers.md` 人工 Markdown（2 条 High domutils 有条件豁免，reviewBy 2027-03-31；未记录 Code Scanning critical #9）；无自动脚本 | 旧 Markdown 不自动解析（`legacy-release` 固定白名单不含该人工载体）；仅以 `--waiver-source none` 只读跑 `daily` / `release` 对照旧台账人工说明，旧台账保留权威 |

**对账结论**：

- **momei**：gate `release` 与 `daily` 均 `pass` / exit 0；`openAlertsRaw=6`、`dismissedAlertsRaw=5`、`inScopeAlerts=3`、`alertsWaived=3`（domutils #319/#320 命中 allowlist 三元组；Code Scanning #43 命中 false-positive exception）、`observedAlerts=4`（#39–#42 测试路径 dismissed observe，momei 旧门禁语义；2026-12-30 起 v0.2 内置 test-only observe 同样计入 `observedOutOfScope`）、`effectiveUnfixed=0`；severity `critical 0 / high 7 / medium 4 / low 0 / unknown 0`；warning `unused waiver entries: 5`（旧台账中当前无匹配项的 allowlist / 其他条目）；源状态均 `ok`（2 页/源）；digest `8430b2ea409155ead547004697be10eb93021e6cadcab3cb4077159ae8f7c009`。与 momei 旧门禁的 allowlist / exception / test-only observe 语义逐项一致；旧门禁与旧双台账保留，不切换。
- **rss-impact-server**：旧人工 Markdown 无法被 `legacy-release` 机器回放 → gate 以 `none` 只读输出：`daily` → `report` / exit 0（`effectiveUnfixed=3`）；`release` → `block` / exit 1（`alertsBlocking=3`；high domutils #370/#371 open + Code Scanning #9 **critical dismissed**，Critical 永不豁免）。人工台账未登记 #9 critical，且 `domutils` 两条 High 仍 open（上游已有 patched 4.1.0，人工台账仍按 2027-03-31 复核）；本轮不代改目标仓，旧人工台账继续权威，迁移需 owner 决策（见 v0.2 规范 §5）。
- **阻塞 / 未覆盖**：不过读取真实 secret，未通过 gate CLI 直接调用真实 GitHub API（以 `gh api` 只读快照注入 engine 回放）；Action 模板引用 gate action 提交 SHA（已随 `b7b7e49c` 进入远端，改为发布 tag 待另行授权）；未迁移任何旧条目。

## 5. 验证与审查

- 定向测试：engine gate 8 files / 36 tests（types/tokens/policy/markdown/repo-v1/legacy/dependfix/momei/fetch/run）；CLI gate + runner 34 tests；`action-template.test.ts` 5 tests；全部通过。
- 全量门禁：`pnpm run build` exit 0；`pnpm run typecheck` 7 projects Done；`pnpm run lint:check` 0 error（既有 warnings）；`pnpm test` 在补齐文档镜像清单后复跑通过（见回执）；文档门禁 `gates:docs` / `check:docs` / `check:doc-governance` 本批提交前复跑通过；`check:contract-freeze` 通过（未新增根 CLI 参数 / 新 `DEPENDFIX_*` 契约面）。
- 独立 Review Gate（code-reviewer + security 视角，每批独立 artifact，均 Pass；R1 Reject 已修复后 Pass）：
  - `artifacts/review-gate/2026-12-29-s2-batch1-gate-core.md`（核心策略，R2 Pass）
  - `artifacts/review-gate/2026-12-29-s2-batch2-report-repov1.md`（Markdown + repo-v1，R2 Pass）
  - `artifacts/review-gate/2026-12-29-s2-batch3a-legacy-dependfix.md`（legacy IO + dependfix-release，R2 Pass）
  - `artifacts/review-gate/2026-12-29-s2-batch3b-legacy-momei.md`（momei-dual，Pass）
  - `artifacts/review-gate/2026-12-29-s2-batch4a-gate-fetch.md`（fetch，Pass）
  - `artifacts/review-gate/2026-12-29-s2-batch4b-gate-run.md`（runGate，R2 Pass）
  - `artifacts/review-gate/2026-12-29-s2-batch5-gate-cli.md`（CLI，R2 Pass）
  - `artifacts/review-gate/2026-12-29-s2-batch6a-gate-action.md`（Action，R2 Pass）
  - `artifacts/review-gate/2026-12-29-s2-batch6b-gate-templates.md`（模板与契约测试，Pass）
- 代码提交（已随 `b7b7e49c` 推送 `origin/master`）：`c6829fca`（核心判定与 token）、`a55a474d`（Markdown + repo-v1）、`a5bd20fd`（legacy IO + dependfix-release）、`e859bab5`（momei-dual + 白名单）、`ad6a695e`（fetch）、`0370b001`（runGate + 防绕过）、`f4d286b7`（gate CLI）、`2a67ce5f`（gate Action）、`6375053d`（模板 + 契约测试）；文档提交随本批落档（回执记录 SHA）。

## 6. 残余与后续待授权项

- **release `repo-v1` 切换**：默认仍未切换；受控路径（显式开关 + 审批 / 审计元数据 fail-closed）与双跑对账已实现，按仓切换仍需另行授权 + 迁移 PR + 等价双跑 + 审计记录（见后续实现记录）。
- **v0.2 运行时实现**：已实现并推送读取 / 校验 / 匹配 / gate 集成 / 双跑 / 候选 dry-run；平台持久化 / 通知由 2026-12-30 P0/P1 收口实现（P2 enforce 与逐仓迁移仍未授权）。
- **`waiverMode=enforce`**：未授权未实现；pipeline 默认仍 `off`（仅 S1 report）。
- **旧台账迁移**：caomei-auth #20、momei #43、rss-impact-server 人工台账均未迁移；需逐仓 owner PR 与等价双跑。
- **推送 / 发布 / 模板生效**：所有提交已随 `b7b7e49c` 推送 `origin/master`（2026-12-30）；gate action 模板钉定动作提交已进入远端，改为发布 tag 仍待另授权；未触发 release / tag / workflow_dispatch / 重启。
- **真实 GitHub API 直连**：gate CLI 真实 API 运行与 Action 实跑未在本地执行（无 token 环境 / 不读取 secret）；以只读快照 + mock 回放验证。
- **已知非阻塞警告**：legacy 健康度计数为兼容旧门禁的近似口径；`baseline` 读取为操作者本地输入；Action 前置校验 exit 2 路径 outputs 不全；`repo-v1` 匹配与 S1 `evaluate.ts` 存在实现重复（后续可抽公共匹配层）；`rss-impact-server` 人工 Markdown 无机器适配器。
