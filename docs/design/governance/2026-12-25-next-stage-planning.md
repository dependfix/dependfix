# 下一阶段规划评估（2026-12-25，M87 归档后）

> **状态**：规划评估草案（docs-only）；**已登记 2026-12-25 用户裁定：选择方案 I（平台反馈可信收口小阶段 → 后续安全治理阶段 0）**，详见 §6。本轮仅实施 F1 两原子（不创建阶段编号、未改当前阶段待办/阶段状态、未改 F2/F3 或 S1/S2 状态）；未改其他仓库 / GitHub 告警 / `AGENTS.md`、未自动发布。其余待裁定项维持原状态。
>
> **后续**：F1 已于 2026-12-25/26 本地交付（未 push）；F1 后下一阶段规划评估见 [2026-12-26 评估](./2026-12-26-next-stage-planning.md)。
>
> **基线**：`master` `HEAD = origin/master = 7293f614`（2026-12-25，工作区干净）；M87 阶段已归档（见 [M87 roadmap 归档分片](../../plan/archive/roadmap-phases-m87.md) / [M87 todo 归档分片](../../plan/archive/todo-archive-phases-m87.md)）；当前无进行中阶段。
>
> **推荐摘要**：推荐 **方案 I（平台反馈可信收口小阶段优先 → 后续依赖安全治理阶段 0 + gate report-only / legacy-release）**。平台反馈 3 项已有可复算记录（部分真实仓复验仍待外部回执），范围可自动推进；豁免规范 v0.1 与 `dependfix gate` 的价值已评估，但 release 使用新台账涉及 `security.md §5.9` + v0.1 边界修订授权、Code Scanning 静态分析缺口、发布授权/审计与旧格式过渡，需先裁定政策前置，不建议作为无授权前提下的首个阶段。MCP 远程写、大规模英文翻译、major tag 滚动、rootless/opt-in 沙箱主阶段均不推荐作为下一阶段主线（分别未授权、成本高、已有偏好、外部 blocked）。

## 1. 现状基线与可复算依据（2026-12-25）

| 项 | 实测 / 证据 | 说明 |
|:--|:--|:--|
| 仓库 / 提交 | `HEAD = origin/master = 7293f614`；`git status --porcelain` 空；最近提交 `7293f614` M87 归档、`cc09e178` gate 评估、`31461b6a` 豁免规范 v0.1、`6bae41b8` 豁免评估 | 工作区干净；无未推送提交 |
| CI | head `7293f614`：Test `51786275426`、CodeQL `51786274330`、CodeQL - Code Quality `51786274193`、Deploy VitePress site to Pages `51786275585` 均 success | 2026-12-25 查询 `gh run list --branch master`；未触发 Docker / release |
| 最近发布 | `v2.0.0`（Latest，2026-12-19）；上一版 `v1.3.1`（2026-12-12） | `gh release list --limit 3`；无新版本等待发布 |
| 告警基线 | Dependabot / Code Scanning / Secret Scanning open 告警均 0（`gh api ...?state=open&per_page=1 --jq 'length'` 均 0） | 2026-12-25 只读查询 |
| 依赖审计 / 审计节奏 | `pnpm audit --prod --audit-level=moderate --ignore-registry-errors --registry=https://registry.npmjs.org` → `No known vulnerabilities found`；`check:audit-cadence` OK：`tier=important / lastAudit=2026-12-19 / nextAudit=2026-12-26 / 台账 8 条` | 无新 critical / high 证据 |
| Issue / PR | open issue 仅 #331（2026-12-24 更新）；open PR 1 条：`#357 build(deps): bump h3 from 1.15.11 to 2.1.2`（Dependabot） | 未合并 / 未关闭；#331 的 n=1 人工验收仍待安排 |
| M87 归档状态 | 4/5 原子完成：M87.1 `ea546c16` + `4a37b383` 复现基线 / `1cb286ef` 根因修复；M87.2 `306464aa`；M87.4 `7a25f072`；M87.5 `03c1b81b`；**M87.3 rootless blocked**、**M87.1 平台 self-scan 复验 blocked**（12-25 run `68aad6c2d98019fe` 仍 `pnpm lint` exit 1） | 残余见 `backlog.md`「M87 归档残余（2026-12-25 登记）」；不写闭环 |
| 候选池 | `### 候选评估中` 机械复算 **8 项**（双轴标签 8/8），待上收候选 **0**；候选清单见 §2.1 | 候选 B 保持待确认、候选 D 未授权（历史规划裁定；未纳入 M87） |
| 归档基线 | roadmap 125 行 / 24,981 字符；todo 17 行 / 713 字符；todo-archive 87 行 / 7,131 字符 / 76 索引行；backlog 461 行 / 59,998 字符（本次变更后终态；改动前 459 / 59,999）；archive-log 259 行 | 见 [archive/index.md](../../plan/archive/index.md) §4；backlog 既有 >45,000 warning |
| 未授权 / 边界 | M87 归档残余（M87.3 rootless / M87.1 self-scan）；候选 D（MCP 远程写）未授权；D4 未授权提供 self-scan/rootless 环境；无阶段创建 / 无候选上收 | 本评估不改变任何授权状态 |
| 已有治理资产 | [豁免文件规范 v0.1](./2026-12-25-dependfix-waivers-spec-v0.1.md)、[豁免评估](./2026-12-25-alert-waiver-config-evaluation.md)、[gate 可行性评估](./2026-12-25-generic-security-gate-feasibility.md)、[平台侧反馈登记](./2026-12-22-platform-side-feedback.md) | 仅评估 / 规范，未实现 |

## 2. 候选核查与矩阵

### 2.1 现有 8 项候选与最新事实核查

| # | 候选（backlog 原状态 / 双轴） | 最新事实 / 重复与过期核查 | 下一阶段建议 |
|:--|:--|:--|:--|
| 1 | en-US 设计文档全量镜像（P2 暂缓；重要 2 / 紧急 2） | 仍为全量设计镜像长期项；无新增英文需求证据；与 #3 同属 i18n 成本项，非同一范围 | 保留暂缓，不进入下阶段主线 |
| 2 | 发布链自动更新 major tag（P3；倾向不实施；1 / 1） | 维持「具体版本 + Dependabot bump」；无新需求；force push / immutable releases 风险仍在 | 维持不实施，仅留恢复触发条件 |
| 3 | 人类文档分层 P1 新增页英文全量翻译（P3 暂缓；2 / 1） | 仍走 VitePress fallback；成本高、需求未证；#331 的 n=1 仍 pending | 保留暂缓，不进入下阶段主线 |
| 4 | 长耗时仓库验证预算与超时披露（P2 暂缓；3 / 3） | 与 12-22 平台侧反馈 §2.4 **同一候选**（非重复登记）：rss-impact-server 12-19 / 12-20 / 12-22 三次 `pnpm test` 超时（699-981s；12-19/20 触发 30 分钟上限、无 summary）；2026-12-25 巡检无新增该仓根因 | **建议纳入平台反馈小阶段**（原双轴暂缓，需用户明确上收；否则保留候选） |
| 5 | 平台运行时按仓库声明解析与安装失败归因（P2 计划；4 / 3） | 2026-12-22 反馈：momei `.nvmrc=26.13.1` / `engines.node=26.x` / `packageManager=pnpm@11.17.0` 与平台 Node 26.15.0 / pnpm 11.18.0 不一致，`better-sqlite3@13.2.0` gyp 失败第 4/5 次复现；rss-image-download 12-25 同形 `68aad6c2cb001b2b`；不代改目标仓 | **建议平台反馈小阶段第 1 优先** |
| 6 | 平台告警状态探测与报告口径校正（P2 暂缓；3 / 3） | express-template 实际 alerts 已开启且 open 0，但旧 run `68a1d3a26d8013d3` 被报告「未开启 / 非 token 权限问题」；四态口径（未配置 / 权限 / 实际未开启 / 历史快照）仍缺 | **建议纳入平台反馈小阶段**（暂缓项需用户授权上收；若不上收保留候选） |
| 7 | 告警忽略 / 豁免配置（P2 计划；4 / 3） | M87.5 仅复核本仓告警零基线与 picomatch stale，未实现豁免；规范 v0.1（`31461b6a`）仍为草案；多仓旧台账 / 5 仓迁移映射未变；候选仍有效 | 保留为后续安全治理阶段 0 候选（**S1**）；只需正常上收授权，§5.9 / v0.1 边界授权仅涉及 release repo-v1 与 S2 发布路径 |
| 8 | 通用依赖风险检查脚本 / 包 / Action（dependfix gate）（P2 计划；4 / 3） | gate 评估（`cc09e178`）完成但未实现；方案 D 只读 CLI + 独立 Action；`security.md §5.9` 发布台账 / v0.1 边界 / Code Scanning 静态分析永不匹配 / 旧格式兼容前置未变 | 保留为后续安全治理阶段 0 候选（**S2**），在 S1 后 / 或按授权并行 |

**过期 / 重复结论**：8 项候选均未因 M87 归档失效；#4 与平台侧反馈 §2.4 为同一候选（已合并口径，不新增重复候选）；#7/#8 未被 M87.5 或 gate 评估实现，不误删；`picomatch` 4.0.8 未发布，本仓发布豁免仍有效；无新候选写入 backlog（本轮仅规划评估）。

### 2.2 推荐候选详细矩阵

| 候选 | 目标 / 范围 | 可证伪验收标准 | 依赖 / 外部条件 | 风险 / 放弃条件 | 粗估工作量 | 可自动推进 |
|:--|:--|:--|:--|:--|:--|:--:|
| **F1 运行时按仓库声明解析与安装失败归因** | 平台按目标仓 `.nvmrc` / `engines.node` / `packageManager` **安全解析** Node / pnpm（白名单、版本格式校验、缺省回退与来源披露）；run 报告 / 日志展示解析到的版本、来源与「平台运行时偏差 vs 目标仓失败」；不代改 momei / rss-image-download，不改平台默认安全边界 | ① 合法 / 缺失 / 范围 / 恶意或无效声明 / 无可用预装版本回退的解析单测与夹具通过；② 平台 run 报告含 resolved Node / pnpm + source / fallback，momei / rss-image-download 回放按已核实声明或未知/缺省回退处理、不臆断平台偏差；③ 定向 / 全量相关测试、`lint:check`、`typecheck`、`gates:docs` 通过；无实仓回执时明确未证实，不伪造；④ 不改默认镜像 digest / 目标仓配置 / `max-warnings` | 平台执行器 / 编排 / 报告代码；`.nvmrc` / `engines` / `packageManager` 证据；真实目标仓复验为可选外部条件 | 安全解析引入任意字符串/命令执行 → 仅白名单解析、绝不执行仓库值、失败回退默认并 warning；多运行时镜像扩大运维面 → 首期只做解析 / 回退 / 归因，镜像矩阵另案；若需改目标仓配置则放弃该子项 | 3-5 commits / 8-12 files / 400-700 行 | 是（真实复验外部可选） |
| **F2 告警状态探测与报告口径校正** | 区分「未配置 Dependabot / token 权限 403 / 实际未开启 / 历史快照」；报告展示探测时间与来源，消除 express-template 旧「未开启 / 非 token 权限问题」误报；补状态矩阵 / 夹具测试；不操作告警 | ① 四态矩阵与 403 文案 / 历史快照 / 探测时间测试通过；② express-template 回放报告不再输出「未开启」，按最新探测展示 enabled / open 0 或无探测数据，不把未知写成未开启；③ `lint:check` / `typecheck` / 相关测试 / `gates:docs` 通过；不修改仓库设置、不关闭告警 | 平台告警抓取错误分类 / 报告 / 仓库发现代码；`68a1d3a26d8013d3` 证据；GitHub API 只读复核可选 | 把权限错误误判未开启 → 错误码/文案/状态源多重判断；旧历史快照覆盖新结论 → 展示时间戳与来源、未知不误报；若需大范围 UI / 持久化改版 → 先收口报告/API/最小文案，UI 另拆 | 2-3 commits / 4-7 files / 150-350 行 | 是 |
| **F3 长耗时仓库验证预算与超时披露** | 报告 / run 详情显式披露长耗时 / 超时命令的耗时、预算缺口与归因；评估可选仓库级超时 / 跳过配置（默认值不变）；超时不并入 `pre-existing` 豁免；不代改 rss-impact-server / 不提高全局默认预算 | ① rss-impact-server 12-19/20/22 样本回放中，报告 / run 详情显示超时命令、耗时、预算 / 上限与摘要；② 可选仓库级配置正负例测试通过且默认行为不变；③ 超时不生成「预存失败可豁免」结论、不静默空 summary；④ `lint:check` / `typecheck` / 相关测试 / `gates:docs` 通过 | 平台报告 / run 详情 / 执行器超时配置；已有三次 run 证据；rss-impact-server 项目侧根因核实不阻塞（但不得编造） | 放宽预算增加资源占用 → 默认不变、仅显式 opt-in/只披露；与既有失败归因混淆 → 保留 `environment-limited` 不豁免；若需提高全局 30 分钟上限或改目标仓测试 → 停止并另请用户裁定 | 2-3 commits / 4-6 files / 150-300 行 | 是（实仓复验可选） |
| **S1 豁免规范阶段 0（只读解析 + 报告）** | 先补 Dependabot fetcher `dependency.scope` → `scope`、精确 `dependency.version_requirement` → `installedVersion`（`NormalizedSecurityAlert` 可选字段 + 单测）；实现固定 `.github/dependfix-waivers.json` v0.1 只读解析 / 匹配 / 过期 / 无效 / 报告计数；`waiverMode=report`（默认 `off`），不改修复 / PR / 通知 / 平台持久化，不读旧格式；规则以 [豁免规范 v0.1](./2026-12-25-dependfix-waivers-spec-v0.1.md) 为准 | ① fetcher `scope` / 精确版本（缺失、范围、`null` 均不虚构成匹配）单测通过；② v0.1 schema / 安全读取 / 精确匹配 / 到期 / 无效 / 重复 / unused / reviewDue 单测与 fail-closed 负例通过；③ `waiverMode=off` 报告输出与现状兼容，`report` 仅新增报告 / summary 计数且不改修复 / 通知 / DB 行为；④ `lint:check` / `typecheck` / 定向测试 / `build` / `gates:docs` 通过 | fetcher 字段、v0.1 规范 / schema / 示例；仅 `github-dependabot` 源（静态分析 / pnpm-audit 不匹配）；无需 §5.9 修订（不用于发布放行 / 不读旧格式） | 版本范围 / 缺失导致误匹配 → fail-closed + 负例；旧消费者不识别新字段 → additive / 缺省 0 回退；若同时要求 enforce / 旧格式迁移 / release 用途 → 停下先走 §5.9 + v0.1 边界授权与 Code Scanning 政策裁定 | 3-4 commits / 6-10 files / 250-450 行 | 是 |
| **S2 通用只读 gate + legacy-release 报告路径** | 按 gate 评估方案 D：实现只读 `dependfix gate` CLI（`reportVersion: 1` JSON / Markdown / Step Summary、profile、退出码矩阵）与 `legacy-release` 只读适配（固定白名单含 `momei-dual`）+ `none`；`repo-v1` 仅非 release 只读预览；不自动修复 / PR / dismiss、不替换现行发布台账、旧发布门禁保留权威；按容量可拆「CLI 核心 / 只读 Action + templates」两子项 | ① 缺失 / 403 / 429 / 超时 / 分页超限 / 未知严重级别 / 无效台账文件 fail-closed 与 `reportVersion: 1` 契约测试通过；② `legacy-release` 对现行台账只读回放与旧脚本 diff 可对账，`none` / `release` 不启用 `repo-v1`；无写操作 / 修复 / PR / dismiss API 断言；③ 只读 Action / 模板（若纳入）仅 `contents: read` + `security-events: read`，release 发布 job 独立写权限负例通过；④ `lint:check` / `typecheck` / test / build / `gates:docs` 通过 | gate 评估 `cc09e178`；旧发布台账格式与 `security.md §5.9`；S1 解析器（仅 `repo-v1` 预览需要）；release repo-v1 需用户授权；legacy 过渡不改发布台账 | 命令与写模式边界混淆 → 独立只读入口 / 无写 API 测试；legacy 适配口径漂移 → 固定白名单 + 与旧门禁双跑；若要求 release 直接切 `repo-v1` / 接 Code Scanning 豁免 → 停下等待 §5.9 / v0.1 边界 / v0.2 与授权；若 Action 供应链有顾虑 → 先交付 CLI 与报告 | 4-6 commits / 10-16 files / 500-900 行（建议拆 2 子任务，单子任务 ≤10 files / ≤800 行） | 是（真实仓试点外部可选） |

**S1/S2 显式合规前置（不可默认）**：① 现行 `security.md §5.9` 规定 `.github/release-security-exemptions.json` 是发布前 High 唯一登记落点，修改须同步该节与 review 检查点矩阵（须用户授权）；② 豁免规范 v0.1 §1 声明 `.github/dependfix-waivers.json` 不是发布豁免、禁止跨台账替代，release 使用 `repo-v1` 需先获用户批准修订边界并定义中心/管理员授权与审计；③ v0.1 静态分析源永不匹配，Code Scanning 豁免需 v0.2 扩展或迁移期保留旧门禁（现有 caomei-auth / momei Code Scanning 条目不得静默迁入新文件）；④ 旧格式兼容仅显式白名单 / 固定文件 / 同策略校验，Markdown 不解析；⑤ `dependfix gate` 不改变 pipeline `waiverMode`（默认 `off`、`enforce` 仅管理员授权）；⑥ `audit` fallback 建议 v1 不提供，至少 release 禁止；Secret 名统一与试点仓选择待裁定。

### 2.3 残余 / 外部项（不计为下一阶段候选）

| 项 | 状态 / 证据 | 下一步 |
|:--|:--|:--|
| M87.3 真实 rootless / opt-in 沙箱取证 | **blocked**：未执行；M86.3 探测结论仍适用（root、仅 rootful socket、无 `SANDBOX_E2E_TOKEN`、`WITH_DOCKER_CLI` 默认 false；compose 护栏 6 passed；gated 用例 env skip） | 保留 `backlog.md`「M87 归档残余」；等外部环境另行授权，不占下一阶段容量 |
| M87.1 平台 self-scan 复验 | **blocked**：仓库侧 warning 10→8 与根因修复 `1cb286ef` 已交付；平台 12-23/24/25 复验（`68a7f12f190019e2` / `68a93ac61cc01e0a` / `68aad6c2d98019fe`）仍 `pnpm lint` exit 1，缺完整 stderr / 可复现容器 | 保留残余；待平台复验或完整 stderr/容器后复核，不降低 `max-warnings` |
| issue #331 n=1 人工可用性测试 | open；2026-12-22 已准备 fixture / 只读 token / 自动化预检；缺 1 名受试者与人工浏览器 | 保持 open，用户安排受试者；不以自动检查替代 |
| open PR #357（Dependabot h3 1.15.11 → 2.1.2） | open；不在本规划范围，未合并 / 未关闭；当前 open 告警 0 | 按常规依赖 PR 审查处理，不纳入阶段候选 |
| 其他平台观测（express-template `npm: not found` 复验、rss-impact-server 项目侧根因） | 12-22 平台反馈记录；新 run 回执 / 项目侧根因未完成；不伪造 | 保留观测；影响 F1/F3 的复验证据，不阻塞代码 / 夹具实现 |

## 3. 组合方案对比与推荐

| 方案 | 组合与顺序 | 容量 / 依赖 | 结论与理由 |
|:--|:--|:--|:--|
| **方案 I（推荐）** | **先平台反馈可信收口小阶段**：F1 运行时解析（拆 2 原子：解析/优先级与回退；运行时选择/日志归因）+ F2 告警状态探测 + F3 长耗时披露 → 完成 / 归档后再启动 **安全治理阶段 0**：S1 豁免只读报告 → S2 gate report-only / legacy-release | 平台小阶段：约 7-11 commits / 16-25 files / 700-1350 行（规划估算；可先取 F1+F2 约 5-8 commits / 12-19 files / 550-1050 行）；安全治理阶段：S1 3-4 commits / 6-10 files / 250-450 行，S2 4-6 commits / 10-16 files / 500-900 行；S2 发布 repo-v1 仍受 §5.9/授权前置阻塞 | **推荐**：平台反馈 3 项有 momei / rss-image-download / express-template / rss-impact-server 直接证据，范围可控、可本地自动化测试（真实复验为可选外部），先降低平台误归因 / 报告可信度，且无发布政策阻塞；安全治理在后续以 S1 只读报告先行，不触发布台账，待政策授权再做 release 切换。注意 P2/P3 原标签暂缓，需用户明确授权上收 |
| 方案 II | **安全治理优先**：S1 → S2 report-only / legacy-release → 再平台反馈 F1/F2/F3 | S1 依赖 fetcher 字段；S2 依赖 gate 评估 + 旧台账白名单；release 使用 `repo-v1` 仍须 §5.9 + 边界授权；平台失败 / 报告误归因继续累积 | 不推荐作为首个阶段：安全治理价值高，但合规前置多（§5.9、v0.1 边界、Code Scanning、发布授权/审计、旧格式/Secret 裁定），用户未裁定前 release 无法验证真实价值，容易把阶段耗在政策等待；可作为方案 I 后继或方案 III 部分并行 |
| 方案 III | **并行混合小批**：F1 运行时解析 + F2 告警状态 + S1 豁免只读报告（约 3-4 原子）→ 后续 F3 / S2 | 跨平台 + engine/core 两个模块域，审查 / 测试面扩大；S1 可自动但需先做 fetcher 字段；总容量偏高 | 备选：若用户希望安全治理提前且容量充足，可考虑；否则不推荐——同一阶段混合平台与核心告警解析，依赖 / 评审复杂度高，且 S2 仍被政策前置卡住 |
| 方案 IV | **文档 / 国际化续作**：候选 1/3 + issue #331 n=1（不启动平台 / 安全治理） | 文档全量镜像 / 翻译成本高；#331 仍等人工受试者；无新需求证据 | 不推荐作为下阶段主线：维持 `en-US` 关键路径与暂缓候选即可；若用户有英文站强需求再单独立项 |

**不推荐作为下一阶段主线的项**：**MCP 远程写 / 远程执行**（候选 D 未授权，涉及远程写安全、权限、平台契约，不在本阶段范围）；**大规模英文翻译 / 全量设计镜像**（高成本、双维护、无新增需求证据）；**发布链 major tag 滚动**（用户倾向不实施；固定具体版本更可复现）；**真实 rootless / opt-in 沙箱轻量主阶段**（M87.3 外部环境 blocked；D4 未授权；等外部条件后另行评估，不阻塞平台反馈或安全治理）；**Secret Scanning 接入**（五仓当前均未接入，先不在下一阶段扩展；后续独立评估）。

## 4. 待用户裁定项（≤6）

| # | 待裁定项 | 建议 |
|:--:|:--|:--|
| 1 | **下一阶段方向 / 组合与容量**：方案 I / II / III / IV；是否批准上收暂缓候选 F2（告警状态探测）与 F3（长耗时披露）；容量按 4-6 原子如何拆分 | 推荐 **方案 I**：平台反馈小阶段优先（F1 拆 2 原子 + F2 + F3，共 4 原子）；容量不足时先 F1+F2，F3 保留候选；安全治理 S1/S2 留待后续阶段 |
| 2 | **M87 归档残余处置**：M87.3 rootless blocked / M87.1 平台 self-scan 复验 blocked | 保留 `backlog.md`「M87 归档残余」，不占下一阶段容量；等外部环境 / 平台复验或完整 stderr 后另案复核；不降低 `max-warnings`、不写通过 |
| 3 | **issue #331 n=1 人工验收**：保持 open 等待受试者，或另行安排/关闭策略 | 保持 open，由用户安排 1 名受试者与人工浏览器；不将自动化预检替代 n=1；本规划不改 issue 状态 |
| 4 | **是否授权修订 `security.md §5.9` / 豁免规范 v0.1 边界**（含 release `repo-v1` 的授权 / 审计模型、Code Scanning 静态分析豁免走 v0.2 或保留旧门禁） | 未授权前保持现行 §5.9 台账权威；S1 仅 `waiverMode=report`，S2 仅 report-only / legacy-release，不启用 release `repo-v1`；授权时须同步 review 检查点矩阵并写明审批/审计 |
| 5 | **旧格式兼容与发布路径**：是否允许 legacy 只读适配窗口（固定白名单、含 `momei-dual`）、试点仓选择、token/Secret 名统一、`audit` fallback 是否禁用 | 建议：legacy 仅显式白名单 / 非 release 预览或 S2 `legacy-release` 过渡；release 不自动切新台账；试点先 caomei-auth + caomei-ui；Secret 统一 `DEPENDFIX_ALERTS_TOKEN` + `GITHUB_TOKEN`/可选 `CODE_SCANNING_TOKEN`；v1 不提供 `audit` fallback |
| 6 | **外部条件 / 平台侧复验**：是否另提供 rootless / self-scan 环境；平台反馈真实仓回执（express-template 新 run、rss-impact-server 项目侧根因）如何安排 | 不阻塞本地代码 / 夹具推进；外部环境未提供时按 blocked / 未证实登记；express-template 新 run 与 rss 根因结论到达后再回填证据 |

## 5. 证据与未覆盖边界

- **仓库 / 文档依据**：M87 归档提交 `7293f614`；gate 评估 `cc09e178`（[文档](./2026-12-25-generic-security-gate-feasibility.md)）；豁免规范 v0.1 `31461b6a`（[规范](./2026-12-25-dependfix-waivers-spec-v0.1.md)）；豁免评估 `6bae41b8`（[评估](./2026-12-25-alert-waiver-config-evaluation.md)）；[平台侧反馈登记](./2026-12-22-platform-side-feedback.md)；[M87 roadmap 归档分片](../../plan/archive/roadmap-phases-m87.md) / [todo 归档分片](../../plan/archive/todo-archive-phases-m87.md)；[backlog](../../plan/backlog.md)；[archive/index.md](../../plan/archive/index.md) §4；[security.md](../../standards/security.md) §5.9。
- **命令 / API 证据（2026-12-25 只读）**：`git status`/`git rev-parse HEAD @{u}`；`gh run list --branch master --limit 8`（4 success）；`gh release list --limit 3`（v2.0.0 latest）；`gh api repos/dependfix/dependfix/{dependabot,code-scanning,secret-scanning}/alerts?state=open&per_page=1`（均 0）；`pnpm audit --prod ...`（No known vulnerabilities found）；`pnpm run check:audit-cadence`（OK / lastAudit 2026-12-19 / nextAudit 2026-12-26 / 8 条）；`gh issue list --state open`（#331）；`gh pr list --state open`（#357）。
- **未验证 / 边界**：momei / rss-image-download / express-template / rss-impact-server 的真实复验当前未在本任务重跑（沿用 2026-12-22 / 12-25 记录）；平台 `/api/sandbox/self-check` 真实取证 blocked；M87.1 平台 self-scan 缺完整 stderr / 可复现容器；#331 无人工受试者；本评估未实现任何候选、未改运行时代码 / 依赖 / 其他仓库 / GitHub 告警 / `AGENTS.md`、未创建阶段编号或修改阶段待办、未触发发布。
- **去向**：保留为下一阶段决策依据；用户裁定后由正式规划流程上收候选并立项（本文件不产生阶段编号）。

## 6. 用户裁定登记（2026-12-25）

- **用户选择**：**方案 I** —— 先平台反馈可信收口小阶段（F1 拆 2 原子 + F2 + F3）→ 再安全治理阶段 0（S1 只读报告 → S2 report-only / legacy-release）。登记于决策卡 `dig_5b4d418b / dec_28f33fa0`（2026-12-25）。
- **本轮范围（F1 两原子，仅平台侧）**：① 安全解析目标仓 `.nvmrc` / `engines.node` / `packageManager`（白名单、版本格式校验、优先级、缺失 / 无效 / 范围 / 未预装回退、来源披露）；② 运行时选择 / 日志 / 报告展示解析版本、来源与回退，并按安装 / 验证类失败信号区分「平台运行时偏差」与「目标仓失败（声明可核实且一致）」；不可核实时输出 `unknown`，不臆断。
- **边界**：F1 只诊断与披露，不安装 / 不切换运行时、不改默认镜像 digest、不改目标仓配置（momei / rss-image-download）、不改 `max-warnings` / 安全边界；真实目标仓复验不可得时如实标未验证。测试使用合成 fixture（momei 声明 / rss-image-download 未核实形态）回放。
- **未改变项**：未创建阶段编号、未改 `todo.md` / 阶段状态 / 候选池；F2、F3 与 S1、S2 及 §4 其余 5 项待裁定保持原状态；`security.md §5.9`、豁免规范 v0.1 边界未修订、未实现 S1/S2。
- **实现与审查记录**：F1 设计及证据见 [F1 平台运行时声明解析与失败归因](./2026-12-25-platform-runtime-declaration-f1.md)；Review Gate 记录见 `artifacts/review-gate/`。
