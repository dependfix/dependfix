# 下一阶段规划评估（2026-12-26，F1 本地交付后）

> **后续更新（2027-01-02）**：issue #331 已由项目所有者豁免 n=1 人工可用性测试并关闭（completed）；本文中 #331「保持 open / 待受试者」为 2026-12-26 评估时点记录，保留不改。
>
> **状态**：规划评估草案（docs-only）；**未创建 / 启动阶段、未改 `todo.md` 当前阶段、未改 backlog 候选状态、未实现 F2/F3/S1/S2 或任何代码 / 依赖 / 告警 / `AGENTS.md`、未 push / 发布 / 触发 release / 打 tag**。下一阶段方向、候选上收、F1 推送与发布相关授权均待用户裁定。
>
> **基线**：本地 `HEAD = bd396d06`（`master`，工作区干净）；`origin/master = 65849458`；本地领先远端 **8 个提交**（F1 7 个本地提交 `65849458..3dfd111f` + 2026-12-26 定时巡检登记 `bd396d06`），**未 push**。远端 CI 仅覆盖 `65849458`：Test `51789879847`、CodeQL `51789878414`、CodeQL - Code Quality `51789878206`、Deploy VitePress `51789879845`、Security Auto Fix `51899095551`、Weekly Regression `51828655182` 均 success；F1 本地提交尚未经过远端 CI。
>
> **摘要**：F1 两原子已按 2026-12-25 方案 I 本地完成（7 批提交，未建阶段、未 push）；候选池仍 8 项 / 待上收 0。建议下一阶段优先 **F2（告警状态探测与报告口径校正）+ F3（长耗时验证预算与超时披露）** 完成平台反馈小阶段收尾，随后进入 **S1 豁免规范只读阶段 0**；S2 受 `security.md §5.9` / 豁免 v0.1 边界、Code Scanning 与旧格式发布路径前置约束，建议在授权裁定后再并行或续作。F1 推送 / 真实仓复验与 2026-12-26 周期审计到期（`nextAudit=2026-12-26`）需先由用户裁决。

## 1. 现状基线与可复算依据（2026-12-26）

| 项 | 实测 / 证据 | 说明 |
|:--|:--|:--|
| 仓库 / 提交 | `git status --porcelain` 空；本地 `HEAD = bd396d06`；`origin/master = 65849458`；`git rev-list --left-right --count origin/master...HEAD` = `0 8` | F1 与巡检登记均只在本地；未 push |
| 远端 CI | 最近 `gh run list --branch master`：`65849458` 的 Test / CodeQL / CodeQL - Code Quality / Pages 均 success；定时 Security Auto Fix `51899095551`、Weekly Regression `51828655182` success | 2026-12-26 只读查询；本地 8 提交无远端 CI 结论 |
| 最近发布 | `v2.0.0`（Latest，2026-12-19）；上一版 `v1.3.1`（2026-12-12） | `gh release list --limit 5`；本评估不触发 release |
| 告警基线 | Dependabot / Code Scanning / Secret Scanning open 均 0（`gh api ...?state=open&per_page=1` 均 0） | 2026-12-26 只读查询 |
| 依赖审计 / 节奏 | `pnpm audit --prod --audit-level=moderate --ignore-registry-errors --registry=https://registry.npmjs.org` → `No known vulnerabilities found`（出现一次网络 socket 重试后完成）；`check:audit-cadence` OK：`tier=important / lastAudit=2026-12-19 / nextAudit=2026-12-26 / 台账 8 条` | **周期审计 2026-12-26 到期**；本次 docs-only 未执行审计 |
| Issue / PR | open issue 仅 #331（n=1 人工可用性验收，updated 2026-12-24）；open PR 1 条 #357（Dependabot h3 1.15.11→2.1.2，updated 2026-12-24） | 保持原状态；不合并 / 不关闭 |
| F1 本地交付 | 7 个本地提交（解析核心 / 测试 / 探测 / 容器接线 / 迁移与落库 / UI 与 e2e / 设计文档）`65849458..3dfd111f`；设计见 [F1 设计稿](./2026-12-25-platform-runtime-declaration-f1.md)；本地验证记录于 `artifacts/review-gate/2026-12-25-platform-runtime-f1.md`（gitignored） | 未建阶段 / 未 push；真实 momei / rss-image-download 平台复验未执行；sandbox/action 不采集运行时快照；范围声明保守不判定 |
| 12-26 巡检新增 | 定时巡检登记 `bd396d06`：dependfix self-scan `68abcdf3fdc01646` 失败形态由 `pnpm lint` exit 1 变为 **超时 `831091ms`**（约 13.9 分钟，无 stderr 明细），归平台外部阻塞持续；同批 momei / rss-impact-server 等 8 仓无规则命中 | 为 F3 增加同形长耗时 / 超时样本；不改变 M87.1 blocked，不降低 `max-warnings` |
| M87 归档状态 | M87.1 平台 self-scan 外部复验 blocked（12-23/24/25/26 均失败，12-26 超时）；M87.3 rootless blocked；M87.2/M87.4/M87.5 完成 | 保留 `backlog.md`「M87 归档残余」；不占新阶段容量、不写闭环 |
| 候选池 / 预算 | `### 候选评估中` 机械复算 **8 项**、双轴标签 8/8、待上收 **0**；backlog 463 行 / **59,951 字符**（距 60,000 阻断线 49 字符，已有 >45,000 warning）；roadmap 24,981 字符 / todo 713 字符 | 本次不修改 backlog（避免越过字符阻断线）；新指针只写 governance 索引 / 镜像清单 |
| 既有治理资产 | [豁免规范 v0.1](./2026-12-25-dependfix-waivers-spec-v0.1.md)、[豁免评估](./2026-12-25-alert-waiver-config-evaluation.md)、[gate 可行性评估](./2026-12-25-generic-security-gate-feasibility.md)、[平台侧反馈登记](./2026-12-22-platform-side-feedback.md)、[平台容器隔离设计](./platform-container-isolation.md) | 仅规范 / 评估；未实现 S1/S2 或端口隔离 |

## 2. 候选核查与下一阶段建议

### 2.1 现有 8 项候选核查（2026-12-26）

| # | 候选（backlog 状态 / 双轴） | 最新事实 / 核查 | 建议 |
|:--|:--|:--|:--|
| 1 | en-US 设计文档全量镜像（P2 暂缓；2 / 2） | 无新增英文需求；与 #3 同属成本项 | 保持暂缓，不入主线 |
| 2 | 发布链自动更新 major tag（P3；1 / 1） | 维持固定版本 + Dependabot bump；无新需求 | 维持不实施 |
| 3 | 人类文档 P1 新增页英文全量翻译（P3 暂缓；2 / 1） | 仍走 VitePress fallback；#331 n=1 仍 pending | 保持暂缓 |
| 4 | 长耗时仓库验证预算与超时披露（P2 暂缓；3 / 3） | rss-impact-server 12-19/20/22 三次超时（699–981s）；**12-26 新增 self-scan 超时 `831091ms` 同形样本**；无新代码根因 | **建议作为下一阶段优先候选（F3）**；原暂缓状态需用户明确上收 |
| 5 | 平台运行时按仓库声明解析与安装失败归因（P2 计划；4 / 3） | **F1 已在 2026-12-25/26 本地实现 7 提交（`65849458..3dfd111f`）**，含解析 / 探测 / 落库 / UI 与单测；尚未 push / 建阶段 / 真实仓复验；候选状态仍保留，避免重复实现 | 不重复启动 F1；转为「F1 推送 / CI 授权 + 真实仓复验 + 残余（sandbox/action/range）跟踪」待裁定 |
| 6 | 平台告警状态探测与报告口径校正（P2 暂缓；3 / 3） | 旧误报样本 express-template `68a1d3a26d8013d3`（已开启却报未开启）；12-25 新 run `68aad6c2dac013c6` `reposWithAlertsDisabled=0`，误报未复现但四态语义（未配置 / 权限 / 实际未开启 / 历史快照）与探测时间仍缺 | **建议作为下一阶段优先候选（F2）**；原暂缓需用户明确上收 |
| 7 | 告警忽略 / 豁免配置（P2 计划；4 / 3） | 规范 v0.1 已落档但未实现；未获 §5.9 修订授权；阶段 0 仅只读解析 / 报告 / `waiverMode=report`（默认 off）不触发布台账 | **建议作为后续候选（S1）**；可在 F2/F3 后启动或按容量并行，不需 §5.9 修订 |
| 8 | 通用依赖风险检查脚本 / 包 / Action（dependfix gate）（P2 计划；4 / 3） | gate 评估完成；release `repo-v1` 受 §5.9 / v0.1 边界 / Code Scanning 静态分析缺口 / 旧格式白名单 / Secret 授权约束 | **建议暂缓到政策裁定后（S2）**；仅可先做只读 CLI 核心 + `none` / `legacy-release` 报告路径，不能默认切换发布台账 |

**过期 / 重复结论**：8 项候选均未失效；#5 已有本地 F1 成果，不重复登记为新候选；#4 与平台侧反馈 §2.4 为同一候选（不重复）；本评估将 12-26 self-scan 超时并入 #4 同形证据（`backlog.md` 未改，待字符预算允许或用户授权后回填），不另立重复候选。**不新增候选**：express-template `EADDRINUSE :::3000`（平台共享端口命名空间，已知观察 `backlog.md §容器执行器共享端口命名空间`）保留观察，暂不自动升级为阶段候选；若用户要求处理，需单独评估（诊断披露或仓库级隔离，属平台容器隔离设计范围）。

### 2.2 推荐候选切片与验收

**交付形态（规划规范 §2.6）**：**F2 / F3 选择 UI**（报告 / run 详情展示属于面向用户的结果查看；交付必须通过既有运行详情 / 报告入口可见，UI 验收下限：入口位置与权限可见性、主路径阅读、空态 / 错误态披露、e2e / 浏览器证据，仅接口单测不算可用）。**S1 / S2 选择 API-only / CLI**（S1 仅新增报告 / summary 计数与既有输出字段，供既有 CLI / CI / 报告消费方使用，理由满足 §2.6 ②「已由既有界面完整承载」+ ①「机器 / CI 消费」；S2 交付形态本身即 CLI / Action 界面，满足 §2.6 ③；若后续要求新增独立 Web 页面或写操作，须另立 UI 原子并重做验收）。

| 候选 / 切片 | 目标与范围 | 可证伪验收 / 证据 | 依赖 / 外部条件 | 风险 / 放弃条件 | 粗估 |
|:--|:--|:--|:--|:--|:--|
| **F2 告警状态探测与报告口径校正**（拆 1 原子，可再拆 2 提交；UI） | 平台区分「未配置 / token 权限 403 / 实际未开启 / 历史快照」四态；报告 / run 详情展示探测时间与来源；消除 express-template 旧「未开启 / 非 token 权限问题」误报；不操作 GitHub 告警 | ① 四态矩阵 + 403 文案 + 历史快照 + 探测时间测试通过；② express-template 回放不再输出「未开启」，未知不写作未开启；③ 不修改仓库设置、不 dismiss / 忽略告警；④ `lint:check` / `typecheck` / 定向测试 / `gates:docs` 通过；⑤ UI 验收下限（§2.6）：运行详情 / 报告入口与权限可见、历史快照 / 未知错误态可读、Chromium e2e 或浏览器证据（仅接口单测不算可用） | 平台告警抓取错误分类 / 报告 / 仓库发现代码；旧 run `68a1d3a26d8013d3` + 新 run `68aad6c2dac013c6` 证据；GitHub API 只读复核可选 | 把权限错误误判未开启 → 错误码 + 文案 + 状态源多重判断；旧历史快照覆盖新结论 → 展示时间戳 / 来源；若需大改 UI / 持久化 → 先收口报告 / API / 最小文案 | 2–3 commits / 4–7 files / 150–350 行 |
| **F3 长耗时验证预算与超时披露**（拆 1 原子，可再拆 2 提交；UI） | 报告 / run 详情显式披露长耗时 / 超时命令、耗时、预算缺口与归因；评估可选仓库级超时 / 跳过配置（默认值不变）；超时不并入 `pre-existing` 豁免；不代改 rss-impact-server / self-scan / 不改全局 30 分钟默认值 | ① rss-impact-server 三次样本 + self-scan 12-26 样本回放显示超时命令 / 耗时 / 上限 / 摘要；② 可选仓库级配置正负例通过且默认行为不变；③ 超时不生成「预存失败可豁免」、不静默空 summary；④ 门禁通过；⑤ UI 验收下限（§2.6）：运行详情 / 报告入口可见、无超时/空 summary 错误态可读、Chromium e2e 或浏览器证据（仅接口单测不算可用） | 平台报告 / run 详情 / 执行器超时配置；已有 rss-impact-server 与 self-scan 证据；目标仓库项目侧根因不阻塞（不得编造） | 放宽预算增加占用 → 默认不变、仅显式 opt-in / 只披露；与既有失败归因混淆 → 保留 `environment-limited` 不豁免；若需改全局上限 / 目标仓测试 → 停止另请裁定 | 2–3 commits / 4–6 files / 150–300 行 |
| **S1 豁免规范阶段 0：只读解析 + 报告**（拆 1 原子；API-only / CLI） | Dependabot fetcher 补 `dependency.scope` → `scope`、条件性精确 `dependency.version_requirement` → `installedVersion`；实现 `.github/dependfix-waivers.json` v0.1 安全读取 / 校验 / 精确匹配 / 过期 / 无效 / unused / reviewDue / digest 报告计数；`waiverMode=report`（默认 off）；不改修复 / PR / 通知 / 平台持久化，不读旧格式 | ① fetcher 字段缺失 / 范围 / `null` 单测通过（不虚构成匹配）；② v0.1 schema / 安全读取 / 精确匹配 / 到期 / 无效 / 重复 / unused / reviewDue 单测与 fail-closed 负例；③ `waiverMode=off` 输出与现状兼容，`report` 仅新增统计且不改修复 / 通知 / DB；④ 定向 / 全量相关测试、`lint:check` / `typecheck` / `build` / `gates:docs` 通过 | v0.1 规范 / schema / 示例；仅 `github-dependabot` 源（pnpm-audit / 静态分析永不匹配）；无需 §5.9 修订（不用于发布放行 / 不读旧格式） | 版本范围 / 缺失误匹配 → fail-closed + 负例；旧消费者不识别新字段 → additive / 默认 0；若同时要求 enforce / 旧格式迁移 / release 放行 → 停下先走 §5.9 + v0.1 边界授权 | 3–4 commits / 6–10 files / 250–450 行 |
| **S2 通用只读 gate + legacy-release 报告路径**（拆 2 子项；API-only / CLI + Action） | 按 gate 评估方案 D：只读 `dependfix gate` CLI（`reportVersion: 1` JSON / Markdown / Step Summary、profile、退出码矩阵）+ `legacy-release` 只读适配（固定白名单含 `momei-dual`）+ `none`；`repo-v1` 仅非 release 只读预览；不修复 / PR / dismiss、不替换现行发布台账 / 旧门禁权威 | ① 缺失 / 403 / 429 / 超时 / 分页超限 / 未知严重级 / 无效台账 fail-closed 与 `reportVersion: 1` 契约测试；② `legacy-release` 回放与旧脚本 diff 对账；`none` / `release` 不启用 `repo-v1`；③ 无写操作 / 修复 / PR / dismiss 断言；只读 Action / 模板仅 `contents: read` + `security-events: read`，发布 job 独立写权限负例；④ 门禁通过 | gate 评估 `cc09e178`；旧发布台账 / §5.9；S1 解析器（仅 `repo-v1` 预览需要）；**release `repo-v1` 需用户授权 + 审计** | 命令与写模式混淆 → 独立只读入口 + 无写 API 测试；legacy 口径漂移 → 固定白名单 + 与旧门禁双跑；若要求 release 直接切 `repo-v1` / 接 Code Scanning 豁免 → 停下等 §5.9 / v0.1 边界 / v0.2 授权；Action 供应链顾虑 → 先交付 CLI + 报告 | 4–6 commits / 10–16 files / 500–900 行（建议拆 2 子项，单子项 ≤10 files / ≤800 行） |

**S1/S2 合规前置（不默认）**：① 现行 `security.md §5.9` 规定 `.github/release-security-exemptions.json` 是发布前 High 唯一落点，修改判定 / 台账 / workflow 须同步该节 + review 检查点矩阵（须用户授权）；② v0.1 §1 声明 `.github/dependfix-waivers.json` 非发布豁免、禁止跨台账替代，release `repo-v1` 需先获授权修订边界并定义中心 / 管理员授权与审计；③ v0.1 静态分析源永不匹配，Code Scanning 豁免需 v0.2 扩展或迁移期保留旧门禁；④ 旧格式兼容仅显式白名单 / 固定文件 / 同策略校验，Markdown 不解析；⑤ `dependfix gate` 不改变 pipeline `waiverMode`（默认 off / enforce 仅管理员授权）；⑥ `audit` fallback 建议 v1 不提供（至少 release 禁止）；Secret 名统一与试点仓待裁定。

## 3. 组合方案与推荐

| 方案 | 组合与顺序 | 容量 / 依赖 | 结论 |
|:--|:--|:--|:--|
| **方案 A（推荐）** | **先收尾平台反馈小阶段：F2 + F3（2 候选 / 2–4 原子）→ 再启动安全治理阶段 0：S1 → S2（政策前置后）** | F2 + F3 约 4–6 commits / 8–13 files / 300–650 行；S1 3–4 commits / 6–10 files / 250–450 行；S2 待政策 | **推荐**：与 2026-12-25 方案 I 已定顺序一致；F2/F3 有直接证据、无发布政策阻塞、容量可控；S1 作为只读报告随后，S2 等 §5.9 / v0.1 边界裁定。推荐前先处理 2026-12-26 审计到期与 F1 推送授权 |
| 方案 B | **安全治理优先**：S1 → S2（仅 report-only / legacy-release）→ 再 F2 + F3 | S1 可独立；S2 release `repo-v1` 仍卡政策 | 备选：若用户更看重豁免报告价值可先 S1；但平台反馈 F2/F3 仍会继续产生误报 / 长耗时未披露样本 |
| 方案 C | **并行混合小批**：F2 + F3 + S1（最多 3 候选，4–6 原子）→ S2 | 跨平台 + core/engine 两域，审查 / 测试面扩大；总容量约 7–10 commits / 15–23 files | 备选：容量充足且用户希望安全治理提前时考虑；否则不推荐作为默认 |
| 方案 D | **先做 F1 收尾 / 周期审计，不立新阶段**：F1 push / CI 授权 + 真实仓复验 + 2026-12-26 审计登记，再决定 F2/F3/S1/S2 | 依赖用户授权与外部环境；无新实现 | 作为前置 / 过渡方案；可与方案 A 合并为一个阶段的首个前置批次，而非独立长阶段 |

**不推荐进入下一阶段主线**：MCP 远程写（候选 D 未授权）；大规模 en-US 全量翻译 / 设计镜像（成本高、无新需求）；major tag 滚动（用户倾向不实施）；rootless / opt-in 沙箱主阶段（M87.3 blocked）；Secret Scanning 接入（当前未开展，先单独立项评估）；平台端口命名空间隔离默认改造（仅已知观察，代改默认执行器风险高，先不纳入）。

## 4. 待用户裁定项（≤6）

| # | 待裁定项 | 建议 |
|:--:|:--|:--|
| 1 | **下一阶段组合与候选上收**：选择方案 A / B / C / D；是否正式上收 F2、F3（原暂缓候选）纳入当前阶段；是否同时上收 S1 或等 F2/F3 后；容量按 2–4 原子还是 4–6 原子 | **推荐方案 A**：先 F2 + F3（完成平台反馈收口），随后 S1；若容量允许可把 S1 作为第 3 候选并行 |
| 2 | **F1 本地提交处理**：是否授权推送本地 8 个提交（F1 7 个 + 巡检 1 个）并等待 CI；推送前须按 2026-12-26 git 规则执行 git log 审计、确认目标分支 / 动作是否可能触发自动发布并取得单独人工确认（概括性授权不替代 release 确认）；是否安排真实 momei / rss-image-download 平台复验 | 建议先授权推送并完成 CI（当前不 push）；真实仓复验视平台部署 / 回执可选，不伪造；如不推送则明确本地累积策略 |
| 3 | **2026-12-26 周期审计**：`check:audit-cadence` 显示 `nextAudit=2026-12-26`（tier=important，lastAudit=2026-12-19）；是否在下一阶段启动前执行 security + ui 周期审计并登记 ledger | 建议先完成到期审计并更新 `audit-ledger.md`，或将其作为下一阶段首个前置批次；本次 docs-only 未执行审计 |
| 4 | **M87 残余与外部环境**：M87.3 rootless / M87.1 self-scan 外部复验（新 12-26 样本为超时 `831091ms`）；是否提供 rootless / self-scan 环境或维持 blocked；express-template 端口冲突是否另案 | 维持 blocked / 不占阶段容量、不降 `max-warnings`；外部环境未提供前不写通过；端口冲突保留观察，不默认纳入 |
| 5 | **issue #331 n=1 人工验收**：保持 open 等待受试者 / 人工浏览器，还是安排验收 / 关闭策略 | 保持 open，由用户安排 1 名受试者；不以自动检查替代 n=1 |
| 6 | **§5.9 / 豁免 v0.1 边界与旧格式 / 发布路径**：是否授权修订 `security.md §5.9` + v0.1 边界（release `repo-v1` 的中心 / 管理员授权、审计、Code Scanning 豁免走 v0.2 或保留旧门禁）；是否接受 legacy-release 只读过渡窗口（固定白名单含 `momei-dual`）、试点仓、Secret 名统一（`DEPENDFIX_ALERTS_TOKEN` 等）、`audit` fallback 禁用 | 未授权前保持现行 §5.9 台账权威；S1 仅 `waiverMode=report`；S2 仅 report-only / legacy-release；release 不自动切 `repo-v1`；如授权须同步 review 检查点矩阵并写明审批 / 审计 |

## 5. 证据与未覆盖边界

- **只读命令 / API 证据（2026-12-26）**：`git status --porcelain`（空）；`git rev-list --left-right --count origin/master...HEAD` = `0 8`；`git log --oneline -9`；`gh run list --branch master --limit 15 --json ...`；`gh release list --limit 5`；`gh api repos/dependfix/dependfix/{dependabot,code-scanning,secret-scanning}/alerts?state=open&per_page=1`（均 0）；`gh issue list --state open`（#331）；`gh pr list --state open`（#357）；`pnpm audit --prod --audit-level=moderate --ignore-registry-errors --registry=https://registry.npmjs.org`（No known vulnerabilities found）；`pnpm run check:audit-cadence`（nextAudit=2026-12-26 / 台账 8 条）；`pnpm run check:doc-governance`（候选池 8/8、双轴 8/8、backlog 59,951 字符 warning 0 阻断）。
- **文档 / 实现依据**：F1 [设计稿 §1–§7](./2026-12-25-platform-runtime-declaration-f1.md)；[2026-12-25 规划评估 §6](./2026-12-25-next-stage-planning.md) 用户裁定；[平台侧反馈登记](./2026-12-22-platform-side-feedback.md)；[豁免规范 v0.1](./2026-12-25-dependfix-waivers-spec-v0.1.md)；[gate 可行性评估](./2026-12-25-generic-security-gate-feasibility.md)；[M87 归档分片](../../plan/archive/todo-archive-phases-m87.md)；`backlog.md` 巡检记录与 M87 残余；F1 本地 Review Gate 记录 `artifacts/review-gate/2026-12-25-platform-runtime-f1.md`（gitignored）。
- **未验证 / 未覆盖**：F1 本地 7 提交（另有巡检 / 规划 / 审计本地提交，当前本地共 11 提交）尚未 push、未经远端 CI；真实 momei / rss-image-download 平台复验未执行；2026-12-26 周期审计尚未执行；M87.3 rootless / M87.1 self-scan 外部复验 blocked；#331 n=1 缺受试者；S1/S2 未实现；本文件未创建阶段 / 未改 `todo.md` / 未改 backlog 候选状态 / 未改代码 / 依赖 / 告警 / `AGENTS.md`、未 push / 发布 / 触发 release / 打 tag。
- **去向**：保留为下一阶段用户决策输入；用户裁定后按规划流程上收候选并正式立项（本文件不产生阶段编号）。

## 6. 用户裁定登记（2026-12-26）

- **用户选择**：2026-12-26 决策卡 `dec_b7636f08` 选择 **方案 A：F2+F3 → S1/S2**（见 §3 推荐组合）。已按规划规范立项 **M88 平台反馈可信收口（F2 + F3）**，当前阶段任务与切片见 [todo.md](../../plan/todo.md)；F2/F3 从 backlog 候选上收（候选池 8 → 6）。
- **本轮范围**：先 F2（告警状态探测与报告口径校正）、F3（长耗时验证预算与超时披露）按预算推进；**S1 只读豁免报告与 S2 只读 gate 留待后续阶段另立项**；**本轮不实施 S2**，不改 `security.md §5.9` / 豁免 v0.1 政策边界，不改告警处置 / 不 dismiss / 不忽略告警。
- **保留项**：F1 本地 7 提交（`65849458..3dfd111f`）未 push 保留；M87 残余（M87.3 rootless、M87.1 self-scan）、#331 n=1、§5.9 / v0.1 边界、旧格式/发布路径与外部复验等待裁定项保持原状态；不 push / 不发布 / 不触发 release / 不打 tag。
- **去向**：方案 A 已登记 M88 当前阶段；待用户对 F1 推送 / 后续 S1/S2 与残余项继续裁定。
