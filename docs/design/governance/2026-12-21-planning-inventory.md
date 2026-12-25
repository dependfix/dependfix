# 规划盘点与下一阶段候选建议（2026-12-21）

> **状态**：规划盘点与候选建议完成；用户 2026-12-21 已裁定 **D1 候选 A+C 为主组合、D2 安排 M86 归档、D3 推进 issue #331**（D4/D5 未授权）→ 已按裁定归档 M86 并立项 M87（已归档，见 [M87 归档分片](../../plan/archive/todo-archive-phases-m87.md)）（候选 B 保留待确认、候选 D 未授权）。盘点时点仍仅评估：未修改运行时代码、未安装或升级依赖、未 push；详见 [§8 用户裁定与落档](#_8-用户裁定与落档-2026-12-21)。
>
> **落档说明**：[规划规范](../../standards/planning.md) 未定义 `docs/plan/drafts/` 目录；沿用 [2026-12-19 下一阶段候选规划](./2026-12-19-next-stage-candidates.md) 的既有先例，落档于 `docs/design/governance/`，并在 [backlog.md](../../plan/backlog.md) 顶部留一行指针（不改变候选池条目数）。
>
> **盘点时点**：2026-12-21；以下为**盘点改动前基线**（`master` 工作区当时干净，`HEAD = origin/master = beb88a65`）；本轮文档改动后工作区含 4 个规划文档变更，无运行时 / 依赖 / 阶段待办文件变更。
>
> **快照说明**：§1-§7 为 2026-12-21 盘点时点快照（当时 M86 尚未归档、M87 未立项）；用户裁定、M86 归档与 M87 立项结果见 [§8](#_8-用户裁定与落档-2026-12-21)。

## 1. 规划输入（2026-12-21 实测，盘点改动前基线）

- **仓库状态**：盘点开始时 `git status --porcelain` 为空；`git rev-list --left-right --count origin/master...HEAD` = `0 0`；最新提交 `beb88a65 fix(deps): 升级 conventional-changelog-cmyr-config 至 3.1.3`。
- **当前阶段**：阶段待办文件仍为 **M86 收尾验证小阶段**（4 原子均已执行并标记 `[x]`，但阶段尚未归档）：M86.1 搜索冒烟自动化通过 / n=1 人工测试 blocked；M86.2 E2 本地对照完成 / 平台回执 deferred；M86.3 真实 rootless 探测 blocked；M86.4 本机与 CI Node engines 核验完成。
- **issue / PR**：open PR **0**；open issue **1**（#331 人类可读文档分层试点）。issue 最新评论（2026-12-20）已同步 M86.1 搜索修复与自动化冒烟结果，等待项目所有者裁定「保持 open 等 n=1 人工验收」或「接受现有证据豁免 n=1 后关闭」。
- **最近发布**：`v2.0.0` 于 2026-12-19T16:53Z 由 **schedule** release run `50512833975` 全链成功生成（probe → release 全步骤成功 → tag → GitHub Release → 派发镜像 tag）；上一版本 `v1.3.1`（2026-12-12/13）。`git for-each-ref` 实测 `v2.0.0` / `@dependfix/platform@2.0.0` / `@dependfix/engine@2.0.0` / `@dependfix/mcp@2.0.0` / `@dependfix/skills@2.0.0` / `dependfix@2.0.0`。
- **CI 现状**：最新 `beb88a65` push 的 6 个工作流全部 attempt 1 success（`50652860348` TODO / `50652860349` Pages / `50652859768` CodeQL Quality / `50652859909` CodeQL / `50652860304` Test / `50652860280` Publish Docker Image）；最近周回归 `50349388999` success（12-18）；Security Auto Fix `50577861078` success（12-20）；Runtime Surface 最新 `49484740220` workflow_dispatch success（12-15，12-14 schedule 曾失败）。
- **依赖与安全**：Dependabot open alerts **0**、Code Scanning open alerts **0**、Secret Scanning open alerts **0**；`pnpm audit --prod --audit-level=moderate --ignore-registry-errors --registry=https://registry.npmjs.org` → `No known vulnerabilities found`。`picomatch` 最新仍为 `4.0.7`（`4.0.8` 未发布），`GHSA-fc5q-39xc-vjpf` 的 high 豁免继续保留于 `audit.ignore` 与 `.github/release-security-exemptions.json`。**注意**：Release run `50512833975` 注解提示该豁免为 **stale warning**（当前无匹配 high 告警，按复核条件评估）；保留依据是 `4.0.8` 未发布，复核记录须明确写入 stale 关系与移除条件。
- **审计节奏**：`check:audit-cadence` → `tier=important / lastAudit=2026-12-19 / nextAudit=2026-12-26 / 台账 8 条`；最近 UI 审计为 caomei-ui 1.8 升级（2026-12-19 pass），Security 审计最近为 2026-12-12 pass。
- **backlog 规模**：盘点改动前 `backlog.md` 398 行 / 阶段待办文件 126 行 / `roadmap.md` 127 行；候选评估中 **3 项**（均暂缓 / 倾向不实施），待上收候选 **0 项**；长期主线 #1（network-audit 白名单）观察中；待人工验收与已知边界若干（见 §2）。`check:doc-governance` 阻断 0 / warning 0。

## 2. 盘点：已完成、未完成、风险与证据

### 2.1 近期已完成（M84–M86 与阶段外交付）

- **M84 依赖安全热修**：`vite` 6.x critical 告警以 override 6.4.6 处置并归档；**M85** 完成人类文档 P2（`/project` / `development` 入口、页面模板、`llms.txt`/frontmatter/分词评估）、平台容器隔离设计 + compose 静态护栏、选择性回滚 summary / `alertOutcomes` 计数一致性修复（`257cf089`）、E3 semver 只读评估与 overrides `semver@7: ^7.8.6` 闭环（`e0f7f6a4`）。
- **M86 可自动项**：本地搜索配置修复（`5c49c5bf`）与四组查询真实浏览器冒烟通过；`compose-isolation.test.mjs` 6 passed；`check-node-engines` 边界与 CI 14 条 `node-version` 声明核验（`433de568`）；执行记录回填（`6210d7fd`）。
- **阶段外用户反馈与依赖修复**：删除类操作统一二次确认（`4728052c` / `0104aea1` / `6132d02b`，覆盖仓库 / 凭据 / 定时计划 / 用户 / API 密钥吊销 / 账号解绑，含真实浏览器四组合证据）；`conventional-changelog-cmyr-config` 3.1.3 升级修复破坏性提交解析（`beb88a65`）。
- **发布**：`v2.0.0` 由 2026-12-19 schedule 窗口完成全链发布，证明定时发布在有变更窗口可全链成功。

### 2.2 未完成、阻塞与延期项

| 事项 | 现状 | 证据 | 解除 / 触发条件 |
|:--|:--|:--|:--|
| **M86 阶段归档** | 4 原子已执行但阶段待办文件仍为当前阶段、未归档 | [M86 归档分片](../../plan/archive/todo-archive-phases-m86.md) / [M86 记录](./2026-12-20-m86-closing-verification.md) | 用户确认后按归档流程收口；正式下一阶段规划前置 |
| **issue #331 n=1 人工可用性测试** | blocked / deferred；自动化搜索冒烟已通过 | [issue #331](https://github.com/dependfix/dependfix/issues/331)；M86 记录 §1.3 | 1 名未使用过 dependfix 的受试者、干净环境、公开 fixture 仓库 URL、只读 token、人工浏览器；或所有者按选项 B 豁免 |
| **E2 平台 self-scan lint 差异** | deferred；本地 `eslint . --max-warnings 10` exit 0（10 warnings 达上限），平台 run `68a2cad312401aeb` `pnpm lint` exit 1 且缺完整 stderr | [backlog.md](../../plan/backlog.md)「M83 平台权限与交付链路可信收口残余」；M86 记录 §2 | 平台 self-scan 完整 lint stderr / run id / 可复现容器；再由用户裁决 `max-warnings` 或镜像口径 |
| **真实 rootless / opt-in 沙箱** | blocked；当前环境 root + 仅 rootful socket，`SANDBOX_E2E_TOKEN` 未设置，`WITH_DOCKER_CLI` 默认 false | M86 记录 §3；`artifacts/m86-rootless-probe-2026-12-20.txt`（gitignored） | 非 root 用户 + rootless daemon + `WITH_DOCKER_CLI=true` 镜像 / sandbox profile + token |
| **发布链剩余取证** | 有变更 schedule 全链已由 `v2.0.0` / run `50512833975` 证实（AC2）；无变更周短路（AC1）仍无真实样本；构建复用 skip 条件与 4 tag × 3 registry 回读矩阵待做；另 `release-pipeline.md §4.8` 末句与 `guide/release.md` 自动发布启用清单第 2 项仍残留「1.3.1 待窗口 / 预计无变更短路」旧措辞 | [backlog.md](../../plan/backlog.md)「延期 / 暂缓项」；[release-pipeline.md](./release-pipeline.md) §4.8；[release.md](../../guide/release.md) 自动发布启用清单；`gh run view 50512833975` | 无变更 schedule 窗口；或用户批准 dry-run 取证；由候选 B1/B3 同步两处文档残留；不得为取证额外发版 |
| **本机 Node 版本** | 本机 `v26.13.1` 低于根 engines `^26.15.0`，`check-node-engines` 当前 Node 用例按设计失败；CI 26.15.0 通过 | M86 记录 §4；[tech-stack.md](../../guide/tech-stack.md) | 用户本地 `nvm install 26.15.0` 后复验；非代码回归 |
| **目标仓库平台环境差异** | 巡检记录：`better-sqlite3@13.2.0` 在 slim 无编译链下 `gyp ERR!`（momei / rss-image-download）、`express-template` `npm: not found`（基座回归后待复验）、koishi 缺 lockfile / Dependabot 未开启 | [backlog.md](../../plan/backlog.md)「目标仓库预存验证失败巡检观察」12-18/12-19 更新；[platform-image-variants.md](./platform-image-variants.md) §3.3 | 评估 slim / full / prebuild 策略与基线复验；不代改目标仓库 |
| **依赖豁免与临时放行** | `picomatch` high 豁免仍需保留（4.0.8 未发布），Release run `50512833975` 同时提示该豁免当前为 stale warning（无匹配 high 告警）；`minimumReleaseAgeExclude` 两条临时条目（`eslint-config-cmyr@3.0.0-beta.4`、`conventional-changelog-cmyr-config@3.1.3`）已过 60 分钟窗口，可评估移除 | [pnpm-workspace.yaml](../../../pnpm-workspace.yaml)；`.github/release-security-exemptions.json`；`npm view picomatch version` = 4.0.7；Release run 注解 | 评估后随依赖卫生批次移除过期放行；picomatch 保留依据与 stale 关系写入复核记录，≥4.0.8 发布后加 override 并清豁免 |

### 2.3 backlog 候选池与长期事项

- **候选评估中（3 项，均非当前优先）**：en-US 设计文档全量镜像（暂缓，成本高）；发布链自动更新 major tag（倾向不实施，仅保留恢复触发条件）；人类文档分层 P1 新增页英文全量翻译（暂缓，英文需求未证实）。
- **待上收候选**：0 项。
- **延期 / 暂缓**：定时发布首窗口取证（AC2 已由 v2.0.0 证实，AC1 待无变更窗口）、发布构建复用取证与发布提交 skip 条件、管理端代他人重发验证邮件（用户延后）、T705 PostgreSQL + Helm（暂缓）、T703 跨平台 Git（暂缓）、自托管 Umami（暂缓）、兼容路由与 history 模式死代码（需先迁移 AI 开关）等。
- **远期登记**：MCP 远程执行评估与拆包（P2，需 `execute` scope 与 v1 写端点，安全面大）、多租户 D3 / SAML SSO、remove-user 关联资源检查、C15 Code Scanning B 类规则真实样本、C68 Git 代理 / 镜像、T905 worktree、SQLite 单文件 / TypeORM 1.x / inode 监控等。
- **技术债与风险**：除上表外，本地根 lint 当前 `10 warnings == max-warnings 10`（零余量，新增任一 warning 即阻断）；`docs/plan/backlog.md` 中发布版本口径在本次盘点前仍写 1.3.1（已订正为 v2.0.0）；全量测试在本机受 Node 版本、容器二进制与并发负载影响偶发单点失败（已知边界，CI 为准）。

## 3. 下一阶段候选方案（不含阶段编号）

> 以下工作量均为**规划估算（执行角色）**，实施后以 `git diff --shortstat` 校准；候选不含 `M\d+` 阶段编号，未进入阶段待办文件或 backlog 候选池。

### 候选 A：平台运行环境与自扫描可信收口（推荐主方向）

- **目标**：把平台 self-scan 与目标仓库运行环境差异从「观察 / deferred」推进到可复现根因与可执行修复，减少纳管仓库因执行环境导致的安装 / 验收失败，同时不弱化门禁与安全边界。
- **范围与切片**：
  1. **A1 self-scan lint 差异定位**：取得平台 run 完整 `pnpm lint` stderr 或容器复现；对照本地 `NODE_OPTIONS=--max-old-space-size=8192 pnpm exec eslint . --max-warnings 10` 的 `10 warnings == max-warnings 10` 零余量现状，给出根因与用户裁决选项（减 warning / max-warnings 策略 / 镜像环境），必要时补诊断脚本 / 单测。
  2. **A2 目标仓库运行环境**：针对 `better-sqlite3@13.2.0` 在 slim 的 `gyp ERR!` 与 `npm: not found` 复验，核对 `platform-image-variants` 策略（prebuild / full variant / 镜像基座），补最小回归或文档决策；不代改目标仓库。
  3. **A3 沙箱 opt-in 取证**（外部条件就绪时）：按 M86 解除条件在真实 rootless daemon + token 下跑 gated report-only / self-check，回填证据；条件不可得则保持 blocked 登记。
- **验收标准**：
  1. AC1：E2 有平台完整 stderr 对照结论或有可复现容器证据；不把未证实写成通过；涉及 `max-warnings` / 镜像口径的变更须用户批准。
  2. AC2：至少一种目标仓库环境失败（`better-sqlite3` slim 或 `npm: not found`）有决策与最小回归 / 复验记录；现有 `compose-isolation` 等护栏不回退。
  3. AC3：`pnpm run lint:check`、`typecheck`、定向测试、`build`、`gates:docs` 通过；不降低安全门禁。
- **预估工作量**：3-6 commits / 8-15 files / 300-700 行（按条目拆分，单批 ≤10 files / ≤800 行）；A1 / A2 可自动推进，A3 取决于外部环境。
- **风险与外部条件**：平台日志不可得（需平台运维/用户提供）；镜像策略变更可能影响构建体积与兼容面（先设计 / 对照实验）；真实 rootless 环境不可得（不得伪造，可仅交付 A1/A2）。
- **用户需提供**：平台 self-scan 完整 stderr 或容器访问；若选 A3，需 rootless 宿主 / token。

### 候选 B：发布与验收残余证据收口（推荐轻量并行）

- **目标**：用 `v2.0.0` 的 schedule 成功事实更新发布链延期项口径，收口仍可取得的发布 / 验收证据；外部不可得项明确 deferred，不补发、不额外发布。
- **范围与切片**：
  1. **B1 发布链取证回填**：在 backlog / release-pipeline 记录 `50512833975`（v2.0.0）schedule 有变更全链成功；保留 AC1 无变更短路与构建复用 skip / 回读矩阵为待窗口项（或经用户批准 dry-run）。
  2. **B2 issue #331 / E1 收口**：在所有者提供 n=1 受试者与 fixture/token 后执行人工可用性测试并回填；否则按所有者裁定保持 deferred 或接受自动化证据关闭。
  3. **B3 验收口径同步**：核对 release 文档、backlog 版本指针与 M86 归档残余一致性。
- **验收标准**：
  1. AC1：`v2.0.0` run 事实被正确回填，旧「1.3.1 待窗口」口径不再残留；AC1 仍标注未证实（除非取得无变更样本）。
  2. AC2：issue #331 结论有可审计记录（通过 / 豁免 / 保持 open）；不由执行角色擅自关闭。
  3. AC3：`pnpm run gates:docs` 通过；不修改 release 工作流语义、不额外发布版本。
- **预估工作量**：1-3 commits / 2-5 files / 80-200 行 + 外部等待。
- **风险与外部条件**：n=1 受试者与人工浏览器依赖所有者协调；无变更窗口只能等待，不阻塞主方向。

### 候选 C：依赖与供应链卫生收口（推荐低成本并行）

- **目标**：清理已过成熟窗口的临时放行、复核长期豁免与告警零基线，降低依赖配置漂移。
- **范围与切片**：
  1. **C1 临时放行清理**：在 `pnpm install --frozen-lockfile` 复验后移除已满 60 分钟的 `minimumReleaseAgeExclude` 两条（`eslint-config-cmyr@3.0.0-beta.4`、`conventional-changelog-cmyr-config@3.1.3`），不放宽全局窗口。
  2. **C2 豁免复核**：确认 `picomatch` 仍为 4.0.7 / 4.0.8 未发布，保留 `GHSA-fc5q-39xc-vjpf` 豁免并更新复核记录；在记录中明确 Release run 的 stale warning（当前无匹配 high 告警）与保留依据 / 移除条件；发布后按台账加 override。
  3. **C3 告警基线复核**：确认 Dependabot / Code Scanning / Secret Scanning open 0 与 `pnpm audit --prod` 无已知漏洞；维持 CI 审计门禁。
- **验收标准**：
  1. AC1：临时 exclude 清理后 `pnpm install --frozen-lockfile` 通过且 lockfile 无无关 diff；全局 `minimumReleaseAge: 60` 未变。
  2. AC2：豁免台账与 `audit.ignore` 一致、无 stale 无依据新增；复核记录写明 stale warning 与保留依据 / 移除条件，结论落 backlog。
  3. AC3：`pnpm audit --prod --audit-level=moderate --registry=https://registry.npmjs.org` 通过；`lint:check` / `typecheck` 通过。
- **预估工作量**：1-2 commits / 1-3 files / 30-100 行。
- **风险与外部条件**：无外部依赖；若清理后出现解析变化按锁文件 diff 复核并回滚；picomatch 4.0.8 未发布属上游事实，不得提前移除豁免。

### 候选 D：MCP 远程执行与平台写 API 设计评估（可选能力扩展，需另行授权）

- **目标**：对 backlog「MCP 远程执行评估与拆包」做设计先行评估，明确远程触发扫描 / 重试的权限、审计、幂等、限流与拆包边界；不默认实现写能力。
- **范围与切片**：
  1. **D1 威胁模型与权限**：`execute` scope、仅 `transient` 重试、`fix-and-pr` 显式 flag、禁止任意 shell、`triggeredBy` / `api_request_log` / `audit_event`、限流与幂等。
  2. **D2 契约与拆包评估**：与现有 v1 只读端点 / `@dependfix/mcp` platform profile 的边界；是否拆 `@dependfix/mcp-platform`。
  3. **D3 用户决策**：若批准，后续实现须拆 2-3 子任务并重新做安全审计；本轮只评估。
- **验收标准**：
  1. AC1：形成设计文档或评估结论，列明允许 / 禁止操作、鉴权、审计与回滚；未授权不新增写端点。
  2. AC2：与现有平台 API 契约、MCP profile 能力面一致；不破坏只读默认安全边界。
  3. AC3：`gates:docs` 通过；评估结论登记 backlog / 设计索引。
- **预估工作量**：设计评估 1-2 commits / 2-4 files / 150-350 行；若获批实现另计 5-10 commits / 15-25 files / 600-1200 行（必须拆分）。
- **风险与外部条件**：安全面与副作用最大，涉及外部调用与写操作；无真实远程消费方与安全预算时不建议启动实现；需用户明确授权。
- **用户可达性判定（规划规范 §2.6）**：**API-only / MCP ①**（由机器 / CI / 远程 MCP 消费，沿用现有 v1 只读面与 `@dependfix/mcp` platform profile；无新增平台 Web UI；命令 / 工具输出与错误提示需可判读、凭据不回显）。

## 4. 推荐组合与不建议事项

- **推荐组合**：**A（平台运行环境与自扫描可信收口）+ C（依赖与供应链卫生收口）** 作为下一阶段核心候选，**B（发布与验收残余证据收口）** 作为轻量并行的文档 / 验收跟踪项；D 仅作为能力扩展评估候选，等 A/C 落地且用户明确需要远程执行时再评估。
  - 理由：A 直接对应 12-18/12-19 巡检中反复出现的平台环境失败与 E2 deferred，收益最高且可与 C 的低成本技术债形成主次搭配；B 大部分依赖外部人工 / 窗口，不宜单独占阶段容量；C 成本低、可清除已过期的临时供应链放行。
- **不建议做的事项**：
  - 不建议启动人类文档 P1 新增页英文全量翻译或 en-US 设计文档全量镜像（现有证据显示需求不足、维护成本高，候选保持暂缓）。
  - 不建议重启发布链自动更新 major tag（用户既有倾向不实施）。
  - 不建议为发布链取证额外触发 release / npm 发布；不得用 dry-run 之外的方式补发。
  - 不建议把多租户 D3 / SAML、PostgreSQL 迁移或 SQLite TypeORM 升级与本轮混做（前置与风险不同，保持远期）。
  - 不建议为对齐 self-scan 直接降低 `max-warnings`、放宽 `minimumReleaseAge` 或撤销安全豁免；任何门禁调整须先有 stderr / 对照证据并经用户批准。
- **顺序前置**：先完成 M86 阶段归档，再由用户从 A/B/C/D 选定组合并授权立项；未获授权前不创建阶段编号、不写阶段待办文件当前阶段条目。

## 5. 待用户决策点

| 编号 | 决策点 | 推荐 | 说明 |
|:--|:--|:--|:--|
| D1 | 下一阶段是否以 **A（平台运行环境与自扫描可信收口）** 为主方向，并同批纳入 **C（依赖卫生）**？ | **A + C** | A 需平台完整 stderr / 容器复现条件；C 可独立低成本完成 |
| D2 | **M86 归档**是否现在安排？E1/E2/rootless 残余按 blocked / deferred 写入归档残余即可，还是先补外部条件？ | **先归档 + 残余保留** | 当前 4 原子均已执行，外部项不阻塞主流程；归档后才可正式规划下一阶段 |
| D3 | issue **#331** 剩余 n=1 人工可用性测试：保持 open 等受试者，还是接受自动化搜索冒烟 + 文档 P0-P2 证据后豁免关闭？ | **由所有者决定；不擅自关闭** | 需要受试者 + fixture URL + 只读 token + 人工浏览器；自动化不能替代人工结论 |
| D4 | 是否为候选 A 提供平台 self-scan 完整 lint stderr / 容器复现环境，以及（若选 A3）rootless daemon + `SANDBOX_E2E_TOKEN`？ | **提供 stderr 优先；rootless 可延后** | 无 stderr 时 A1 只能保持 deferred；rootless 未证实不影响 A1/A2 |
| D5 | 是否授权候选 **D（MCP 远程执行 / 平台写 API）** 仅做设计评估？ | **暂不启动，留 backlog** | 涉及高安全面写操作，需另行授权与安全审计；当前先做 A/C/B |

**自动可做 / 外部边界**：M86 归档、C 依赖卫生、A2 目标仓库环境复验（代码 / 文档 / 测试范围内）、B1 发布证据回填与文档同步可由执行角色自动推进；A1 平台 stderr、A3 rootless、B2 n=1 受试者、D 授权与任何门禁 / 豁免调整需用户或外部条件。

## 6. 本次规划盘点的文档更新

- 新增本文件并登记于 [design/governance/index.md](./index.md) 与 [en-US 设计镜像清单](../../i18n/en-US/design/mirror-manifest.md)（未重译登记）。
- [backlog.md](../../plan/backlog.md)：顶部增加本次盘点指针；按 `v2.0.0` schedule run `50512833975` 实测更新「定时发布首窗口取证」与「文档位置速查」（AC2 已证实、AC1 仍待无变更窗口；旧 `1.3.1` 版本口径订正）。
- 发现但本轮未改的发布文档残留：[release-pipeline.md](./release-pipeline.md) §4.8 末句与 [release.md](../../guide/release.md) 自动发布启用清单第 2 项仍写「1.3.1 待窗口 / 预计无变更短路」；已归入候选 B1/B3 范围，避免与盘点混做。
- 未修改阶段待办文件当前阶段条目、未登记新阶段编号、未改 runtime 代码、未安装 / 升级依赖、未触发发布、未 push。

## 7. 证据索引

- 状态与提交（盘点改动前基线）：`git status --porcelain`（空）、`git rev-list --left-right --count origin/master...HEAD`（0 0）、`git log --oneline -12`、`git for-each-ref --sort=-creatordate refs/tags`（v2.0.0 2026-12-19）。
- 规划文档：[todo-archive.md](../../plan/todo-archive.md)、[roadmap.md](../../plan/roadmap.md)、[backlog.md](../../plan/backlog.md)、[archive/index.md](../../plan/archive/index.md)。
- 近期记录：[M86 收尾验证记录](./2026-12-20-m86-closing-verification.md)、[M85 并行验证与安全评估](./2026-12-20-m85-parallel-verification.md)、[人类文档 P2 评估](./2026-12-19-docs-p2-evaluation.md)、[2026-12-19 下一阶段候选](./2026-12-19-next-stage-candidates.md)、[删除确认设计](./delete-confirmation.md)。
- issue / CI / 安全：`gh issue view 331`；`gh pr list --state open`（空）；`gh api repos/dependfix/dependfix/dependabot/alerts?state=open`（0）、`code-scanning/alerts?state=open`（0）、`secret-scanning/alerts?state=open`（0）；`gh run list --branch master`（beb88a65 6 runs success）；`gh run view 50512833975`（release schedule success）；`gh release list`（v2.0.0 latest）；`pnpm audit --prod --audit-level=moderate --ignore-registry-errors --registry=https://registry.npmjs.org`（No known vulnerabilities found）；`pnpm run check:audit-cadence`（lastAudit=2026-12-19 / nextAudit=2026-12-26）；`npm view picomatch version`（4.0.7）。
- 文档门禁：`pnpm run check:doc-governance`（阻断 0 / warning 0，候选池双轴 3/3）。

## 8. 用户裁定与落档（2026-12-21）

- **D1 主组合**：用户 2026-12-21 裁定以候选 **A（平台运行环境与自扫描可信收口）+ C（依赖与供应链卫生收口）** 作为下一阶段主组合；已按规划规范登记为 M87 平台运行环境与依赖供应链卫生收口（已归档，见 [M87 归档分片](../../plan/archive/todo-archive-phases-m87.md)；5 原子：M87.1 A1 / M87.2 A2 / M87.3 A3 / M87.4 C1 / M87.5 C2+C3）。仅以 A+C 为范围，未擅自纳入候选 D；**候选 B（发布与验收残余证据收口）保留为待确认候选，未纳入 M87**（若需并行须用户另行确认）。
- **D2 M86 归档**：M86 已按阶段归档流程归档（2026-12-21）：正文迁入 [todo 归档分片](../../plan/archive/todo-archive-phases-m86.md)，概览迁入 [roadmap 归档分片](../../plan/archive/roadmap-phases-m86.md)，`todo-archive.md` / `roadmap.md` / `archive/index.md` / `archive-log.md` / `backlog.md` 同步；E1 n=1 blocked、E2 deferred、真实 rootless blocked 保留残余，不写成完成。
- **D3 issue #331**：已基于 issue 正文 / 评论与当前文档代码研判并推进（见 issue 最新进展评论与 M86 记录）；n=1 人工可用性测试仍需所有者协调 / 决策，issue 保持 open，不无证据关闭；同步修正用户可见 Action 示例版本漂移（`@v1.1.0` → 当前 `v2.0.0`）。
- **D4 / D5 未授权**：本次不提供平台 self-scan / rootless 环境，不启动候选 D 设计评估；M87.1 平台 stderr 与 M87.3 rootless 环境作为阻塞项登记。
- **首切片与阻塞**：M87 首切片为 M87.4（清理过期 exclude）→ M87.5（picomatch stale / 告警零基线复核）→ M87.2（运行环境失败诊断 / 复验，均可本地推进）；M87.1 本地 lint 余量治理可启动、平台 stderr 外部阻塞；M87.3 外部 rootless 环境阻塞。
- **候选池**：backlog 候选池仍 3 项（en-US 设计镜像 / major tag / P1 英文翻译，均暂缓或倾向不实施）；待上收 0 项。
