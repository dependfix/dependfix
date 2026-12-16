# M82 文档可读性与支持面收口（2026-12-16 立项 / 2026-12-16 归档）

> **归档**：2026-12-16（用户指令「开始归档」）。阶段正文自 `todo.md` 迁出；原文逐行保留（阶段正文仅 1 处 `backlog.md` 相对链接已按 `archive/` 目录改为 `../backlog.md`；原始进度表按执行期记录保留）。
>
> **阶段定位**：把人类文档平面从「入口可用」推进到「可自助排障与英文可读」（配置 / 部署长页拆分、5 个 top task how-to 与 3 篇排障页、用户文档去编号 / 黑话、4 篇英文任务页、跨 locale 断链修复与死链 allowlist、`check:human-docs` 扩面与规范同步）；同时给平台补全站页脚，并把 Node 声明支持面与构建期门禁抬到 2026-12-07 安全发布三线最低值。
>
> **收口结论**：M82 六原子全部闭环（M82.1 设计稿与契约、M82.2 配置 / 部署页面拆分、M82.3 任务 how-to 与排障页、M82.4 用户文档清理 / 英文同步与门禁收口、M82.5 平台 Web 页脚、M82.6 Node 声明支持基线同步）；阶段窗口 `6e7741e2^..a364e179` 首父链 **30 commits**、唯一 diff **108 files / +2595 −1200**（M82 立项 1 + 平台巡检 self-scan 观察登记 1 + 六原子实现与执行登记 27 + 收口后 CI 测试断言修复 1；2026-12-16 实测）。逐原子容量与 commit 见进度总览表；M82.5 重建 30 张视觉基线 PNG（37 张中 30 张变化）。
>
> **审计终态**：M82 规划 standard R1 Reject（RG-B01 / RG-B02）→ R2 quick Pass；M82.1 standard R1 Reject（RG-B01）→ R2 quick Pass；M82.2.1 standard R1 Reject（RG-B01）→ R2 quick Pass；M82.2.2 standard R1 Pass；M82.3.1 standard R1 Reject（RG-B01 不存在的 CLI 参数）→ R2 quick Pass；M82.3.2 standard R1 Reject（3 blocker）→ R2 quick Pass；M82.4.1 standard R1 Reject（RG-B01）→ R2 quick Pass；M82.4.2 standard 双分区并发双 Pass；M82.4.3 standard R1 Pass；M82.4.4 standard R1 Pass；M82.5 deep R1 Pass；M82.6 分区并发（引擎 deep R1 Pass / 文档 standard R1 Pass）；收口后 CI 修复 `a364e179` 为测试断言校正（未单独审计）。证据落点 `artifacts/review-gate/`（gitignored）与各原子执行记录。
>
> **推送与 CI**：收口提交 `4d6d0a83` 推送后 CI 因 `check-guide-parity.test.mjs` env 抽取下限断言（配置拆分后主入口 13 < 40）出现 Test / Coverage / Docker QA 失败，`a364e179` 校正断言（主入口 ≥10 + `docs/reference/configuration.md` ≥40）并推送 `origin/master`（归档时 ahead 0）；最新 head Test `49825334520` / Deploy VitePress Pages `49825334403` / CodeQL `49825328919` / CodeQL Code Quality `49825329356` / Run TODO to Issue `49825334543` 均 success；旧 head `4d6d0a83` 的 Publish Docker Image `49821535714` 失败为同一测试断言根因，因 Docker workflow 路径过滤未对 test-only commit 触发重建。
>
> **残余**：P1 新增中文页的英文全量翻译保留 backlog 候选（先中文 + fallback）；`check-guide-parity` 的 `cli` / `action` pair 的 en 侧仍固定指向 en quick-start（新 en 任务页未被该机检覆盖，已人工逐行比对）；M82 P1 的 n=1 人工可用性测试与 `docs:dev` 搜索冒烟登记 backlog 待人工验收；`smoke-test.sh` 未本地执行（静态等价 + 单测）；4 篇 en 任务页实际 552 行超出规划预估（1:1 全文翻译的结构性结果）；M82.4.2 去编号实际 17 文件超出 8-10 文件预算（锚点原子性合并提交）。

## 当前阶段：M82 文档可读性与支持面收口（2026-12-16 用户决策方案 A）

> **口径说明**：用户 2026-12-16 在范围选择中选定 **方案 A = 人类文档分层 P1（4 原子）+ 平台 Web 页脚（1）+ Node 声明支持基线同步（1）**（共 6 原子）；
> 此前 2026-12-15 指示 P1 仅留 backlog 待研判，本轮研判后由用户上收。方案 A 同时构成：① Node `engines` 破坏性变更与 `AGENTS.md` 修改授权；
> ② 平台页脚沿用 backlog 候选契约；③ P1 按 M80 设计稿 §5.2 上收（配置 / 部署拆分、5 how-to、3 排障页、去编号 / 黑话、新增任务页英文、20 条实测 en-US 断链修复与 `ignoreDeadLinks` 前缀白名单、`documentation.md` §2 / §3 / §6 同步）。
>
> **阶段优先级**：P2（含 Node 安全声明面；原子 P1-P3）。
>
> **目标**：把人类文档平面从「入口可用」推进到「可自助排障与英文可读」：拆分配置 / 部署长页，补 5 how-to 与 3 排障页，清编号 / 黑话，补任务页英文并修跨 locale 断链与 `ignoreDeadLinks` 白名单，扩 `check:human-docs` 与文档规范；同时给平台 Web 加全站页脚，并把 Node 声明支持基线抬到 2026-12-07 安全发布三线最低值。
>
> **来源**：上收 backlog 候选 3 条（2026-12-16 按方案 A 移出）；[issue #331](https://github.com/dependfix/dependfix/issues/331)（OPEN，P0 已由 M80 归档）；Node 2026-12-07 安全发布（22.24.0 / 24.24.0 / 26.15.0，规划轮复核 index.json）；用户 2026-12-16 决策方案 A。
>
> **规划输入（2026-12-16）**：open issue 1（#331，OWNER）；open PR 0；最近 10 次 run 全 success（head `9437ebd8`）；M81 已归档（本地 `fc425092` / `970d4e1b` 待推送）。
>
> **§3.4 交叉核验（2026-12-16 实测）**：
> ① 归档扫描（规范 pattern）：`rg -n "已闭环|不计入本批|不计入 M\d+|ahead=0.*已推" docs/plan/todo-archive.md docs/plan/archive/todo-archive-phases-*.md | wc -l` → 269 行均为历史阶段表 / 状态行；
> 最近 M78-M81 分片按候选关键词扫描 → 5 行（M80 残余 P1 翻译 / 拆分 / 原 21 条量级断链，M81 注明 P1 留候选 / 页脚候选登记），无同题实施；#331 P0 已由 M80 通过（7 原子），P1 未开工。
> ② git log 核验：`git log --all --oneline --grep='人类文档分层 P1\|Node 声明支持基线\|平台 Web 页脚'` → 仅 `ff36a2dd` 页脚登记与 `970d4e1b` M81 归档；
> `git rev-list HEAD ^origin/master --grep=... --count` → 1（M81 归档文案），`--all --grep` → 2；相关路径 `git log --oneline -- ...` 无同题实现；M81.2（`133b16ee`）运行镜像已 26.15.0，声明面与 22 / 24 线门禁仍 2026-11-11 基线。
> ③ 代码 anchor：`configuration.md` 437 / en 428、`deployment.md` 438 / en 535；`docs/i18n/en-US/guide/` 仅 4 篇；
> `docs/troubleshooting/` 不存在；`config.ts:178 ignoreDeadLinks: true`；`check-human-docs.mjs:27-36` `SCAN_FILES` 8 页；
> `documentation.md §3` 无 `docs/troubleshooting/*` 行；`default.vue:255-264` 无 footer；6 个 `package.json` `engines.node = ^22.23.5 || ^24.22.3 || ^26.13.1`；
> `check-node-version.mjs:28-33` 22 / 24 线旧值、26 线 26.15.0。
> ④ 基线（2026-12-16 规划角色实测；命令可复算）：`wc -l` configuration zh/en 437/428、deployment zh/en 438/535、en quick-start 400、tech-stack zh/en 165/140；
> `docs/guide` + `docs/reference` 编号 `M` 24 / `AC` 8 / `T` 5（`rg -o '\bM[0-9]{1,3}(\.[0-9]+)?\b' docs/guide docs/reference | wc -l` 等；
> PCRE2 `(?<![A-Za-z])M[0-9]+` 为 25，多计 release-records base64 校验和）；黑话逐词 收口 3 / 闭环 9 / 事实源 3 / 原子 0 / 挂接 0 / 消费方 0（`rg -o --no-filename '<词>' docs/guide docs/reference | wc -l`）；
> en-US guide 4 篇；`ignoreDeadLinks:false` 临时探针（cp 备份 → 替换 → `pnpm --filter dependfix-docs build` → 还原）115 条 dead link，
> 其中 en-US 20 条（原 21 条量级收窄为 20 条实测），其余 95 条为仓库源码指针类；视觉基线 37 张图（`find apps/platform/tests/visual -name '*.png' | wc -l`）；
> Node 声明面命中 6 个 package.json、AGENTS、README / 首页徽章 zh+en、guide 四篇 zh + en quick-start / tech-stack、skill 副本 2 份（历史设计 / CHANGELOG / 夹具不追改）；
> `gates:docs` 23 项；`check:human-docs` 扫 8 页 / quick-start 56 行 / 首个命令第 15 行；候选池 5 项 / 待上收 0（上收 3 + 新登记 1 → 余 3）。
> ⑤ 决策前提矛盾核验：N/A（无「参考 NNN 实施」类矛盾前提；2026-12-15 指示 P1 留 backlog → 2026-12-16 用户选方案 A 上收，时间顺序一致并留痕）。
> ⑥ backlog 同步：3 条候选已从 `backlog.md` 移除并同步概览与速查表，新登记「人类文档分层 P1 新增页英文全量翻译」1 条，候选池 5 → 3（双轴 3/3）；#331 P1 的 n=1 人工可用性测试与 `docs:dev` 搜索冒烟登记待人工验收段；无重复实施，可上收且与用户方案 A 一致。
> **容量基线（逐原子交付物求和，规划轮估算；行数口径 = 新增行 insertions；测量方 = 规划角色；执行期以 `git diff --shortstat` 校准）**：阶段合计 **14 commits / 65-80 files（视觉基线图按实测另计） / 1,570-2,590 行**；
> 逐原子 commits 1+2+2+4+2+3、files 3+10-14+6-8+22-29+4-6+20（M82.1 1 / 3 / 150-250；M82.2 2 / 10-14 / 400-620；
> M82.3 2 / 6-8 / 250-420；M82.4 4 / 22-29 / 570-940；M82.5 2 / 4-6 / 120-220；M82.6 3 / 20 / 80-140）。**类型**：
> 🛠️1（M82.1）+ 🎨2（M82.2 / M82.5）+ 🚀1（M82.3）+ 🧪1（M82.4）+ 🛡️1（M82.6）；满足用户体验 ≥2 + 技术债 ≥1 + 能力扩展 ≥1 + 测试覆盖 ≥1，另安全项 1。M82.2 / M82.3 / M82.4 / M82.6 按 §2.2 拆 `#### M82.x.y` 子任务（各 ≤10 文件 / ≤800 行，独立提交验收）；
> M82.5 视觉基线图另立 `test(platform)` 提交。
> **用户可达性判定（规划规范 §2.6）**：M82.1 治理设计稿（非用户 UI）；M82.2 / M82.3 / M82.4 为 **UI（文档站页面）**，入口路由 = 侧栏「指南 / 参考 / 排障」与 `/guide/*`、`/reference/*`、`/troubleshooting/*`，
> 验收 = M80 页面合同 1-8 + `docs:build` 路由 / 锚点 + `check:human-docs` 正文检查；M82.5 为 UI（平台页脚，真实浏览器 1440×900 / 390 截图、暗色对比度与视觉基线；
> 只读页脚不涉及空态 / 错误态 / 一次性凭据）；M82.6 为 API-only ①（机器 / CI 与发布包消费者：`engines`、构建期 Node 门禁、随包文档 / 徽章，无平台 UI）。
>
> **执行顺序**：M82.1 → M82.2 → M82.3 → M82.4 → M82.5 → M82.6（独立破坏性批次最后）。
>
> **D 阶段决策点**（默认值；D 阶段确认或调整并留痕）：
> - D1（M82.2）：`configuration.md` 留来源 / 常用 / 示例 / 环境变量用法；新增 `reference/configuration.md`、`guide/token-configuration.md`、`reference/platform-environment.md`；旧 URL 与锚点保留（M82.1 冻结映射，不依赖 301）。
> - D2（M82.2 / M82.3）：`deployment.md` 留部署主链路；schema 漂移与故障排查迁入 `troubleshooting/deployment.md`，运维实测改指 `deployment-ops-drills.md`；M82.3 补 `scan-queue.md` 与 `verification.md`；三篇统一症状 → 原因 → 修复 → 验证。
> - D3（M82.2-M82.4，D 阶段前须用户确认）：M80 四篇任务页完整英文化；configuration / deployment zh·en 主文件平价（en 子页走 fallback 并登记）；P1 新页先中文 + fallback，英文全量翻译入 backlog 候选；n=1 测试与 `docs:dev` 冒烟登记待人工验收。
> - D4（M82.4）：`ignoreDeadLinks` 改 VitePress 数组 allowlist（1.6.4 字符串为精确匹配，前缀用 RegExp / 函数谓词），仅放源码指针前缀并逐条写理由；修 20 条 en-US 断链；同步 `documentation.md §2 / §6`，新死链 fail-closed。
> - D5（M82.4）：`documentation.md §3` 增 `docs/troubleshooting/*.md` 行（≤200 / 201-400 / >400 分片）；guide ≤500；`check:human-docs` 扩到 `guide` 允许清单 + `reference` + `troubleshooting`，编号 / 黑话零命中并补覆盖。
> - D6（M82.5）：`default.vue` 的 `<main>` 后加 `<footer class="platform__footer">`（GitHub / 文档随 locale / `© 2026 CaoMeiYouRen · MIT License`）；i18n `common.footer.*`；登录注册不加；不 sticky / fixed、不加版本 / issue / 备案号；沿用语义 token 与 37 基线。
> - D7（M82.6）：6 处 `engines.node` = `^22.24.0 || ^24.24.0 || ^26.15.0`；`check-node-version.mjs` 22 / 24 线同步（26 线保持 26.15.0）；同步 AGENTS / README / 徽章 / guide 四篇 zh + en 两篇 / skill 副本；tech-stack 公告链接改 2026-12-07；历史稿 / CHANGELOG / 夹具不追改；破坏性提交独立成批写 `Breaking-Review: owner 2026-12-16 approved` + `BREAKING CHANGE:`；不改镜像。
>
> **前置 / 风险**：
> - M82.2：拆分会触动大量锚点与 `check-guide-parity`，先由 M82.1 冻结映射；en 主文件标题 / 键位与 zh 平价；旧锚点由脚本兜底。
> - M82.4：20 条 en-US 断链与 95 条源码指针混杂，allowlist 过宽掩盖真断链 / 过窄构建红 → 先修断链再逐前缀登记并测命中；扩面暴露存量在 M82.4.2 按批清理，不压低扫描面。
> - M82.5：全站页脚改变短页基线 → 先定位受影响页，重建后连跑两遍视觉；locale 映射与 390 / 暗色对比度需浏览器证据。
> - M82.6：`engines` 收窄属破坏性变更 → 已获方案 A 授权，独立提交写 `Breaking-Review:` / `BREAKING CHANGE:`；22 / 24 线抬高同步测试与门禁（镜像不换）；AGENTS 仅改声明行（已授权）。
> - P1 的 n=1 人工可用性测试与 `docs:dev` 搜索冒烟已登记 [backlog.md](../backlog.md) 待人工验收（m82 条目），不阻塞门禁与收口；M82.4 执行时复核。

### 进度总览

| 大条目 | 小条目 | 状态 | 提交 | 审计 | 容量 |
|:--|:--|:--|:--|:--|:--|
| M82.1 设计稿与契约 | — | [x] 完成 | `42624f56` | Pass（standard R2） | 1 / 3 / +211 |
| M82.2 配置 / 部署页面拆分 | — | [x] 完成 | `f2307a8e` + `67949a33` | Pass（standard R2 / R1） | 2 / 15 / — |
| M82.3 任务 how-to 与排障页 | — | [x] 完成 | `6b91d20d` + `81e66dae` | Pass（standard R2） | 2 / 8 / — |
| M82.4 用户文档清理、英文同步与门禁收口 | — | [x] 完成 | `62bb8b58` + `ea97157a` + `aea058df` + `797a8864` | Pass（standard，M82.4.1 R2 / M82.4.2 双分区 / M82.4.3 / M82.4.4） | 4 / — / — |
| M82.5 平台 Web 页脚 | — | [x] 完成 | `ac3f006e` + `aac048eb` | Pass（deep） | 2 / 45 / +142+PNG |
| M82.6 Node 声明支持基线同步 | — | [x] 完成 | `0d773866` + `a6067bb3` + `533051e6` + `6d0dbffa` | Pass（deep 分区 + standard 分区） | 4 / 26 / — |

> **规划记录（2026-12-16）**：用户选择方案 A；上收 3 候选 + 新登记英文翻译 1 条，候选池 5 → 3；审计结果回填。

### M82.1 设计稿与契约（P2 🛠️📚）

- **目标**：冻结三条工作线契约（人类文档 P1 页面拆分 / 导航 / 英文与 fallback / allowlist / 扫描面与预算；平台页脚视觉与 i18n；Node 声明支持基线矩阵），供后续原子统一落地。
- **优先级**：P2（设计先行，阻塞 M82.2-M82.6）。
- **范围**：新增 `docs/design/governance/docs-readability-and-support-m82.md`（≤400 行）；`docs/design/governance/index.md`；`docs/i18n/en-US/design/mirror-manifest.md`。
- **验收标准**：
  - AC1：设计稿含三线契约：P1 URL / 锚点映射与拆分清单、5 how-to + 3 排障页主题与导航落点、英文范围与 fallback、allowlist 前缀清单与 20 条断链修复策略、D5 阈值与扫描面；页脚三组内容 / locale / 无障碍与视觉策略；Node 声明矩阵（6 package.json / AGENTS / 文档 / 徽章 / skill / `check-node-version` 22-24 线）与破坏性记录口径；D1-D7、边界与回滚、验证矩阵。
  - AC2：`gates:docs` 通过；设计稿 ≤400 行；治理索引与 en 设计镜像清单有登记；不含运行时源码 / 实现代码。
  - AC3：明确不变量（旧 URL 与锚点可达、allowlist 仅源码指针前缀且 fail-closed、P1 新页 fallback、页脚不遮挡主体且登录注册不加、Node 声明仅改三线基线且历史文档不追改）。
- **不做什么**：不实现页面拆分 / 页脚 / 声明改动；不改测试 / 门禁脚本；不展开 P2 入口页 / 模板 / `llms.txt` / 全量翻译。
- **依赖**：已上收 3 候选（2026-12-16 移出 backlog）+ issue #331 P1 + M80 设计稿 §5.2 / §6 + 用户方案 A；M82.6 Node 2026-12-07 基线。
- **交付物**：1 commit / 3 files / 150-250 行。
- **风险与缓解**：范围膨胀 → 只冻结契约与决策，实现细节留各原子；与 `human-readable-docs.md` 冲突 → 增量契约并交叉链接。
- **执行记录（2026-12-16）**：`42624f56` 新增 `docs/design/governance/docs-readability-and-support-m82.md`（209 行）并登记治理索引 / en 设计镜像清单；冻结 P1 URL / 锚点映射（配置 / 部署两页全仓入站锚点表）、5 how-to 与 3 排障页、侧栏顶层「排障」分组、英文范围与 fallback、七类源码指针 allowlist 前缀（AGENTS 20 / `.github/agents/` 19 / `.github/skills/` 33 / `apps/platform/` 17 / `scripts/` 4 / `.lintmdrc` 1 / `.ai/` 1，合计 95 条探针命中；20 条 en-US 断链修复落点）、`documentation.md` §2/§3/§6 唯一负责原子（M82.4.3 / M82.2.2 / M82.4.1 / 矩阵挂接 M82.4.4）、页脚三组内容与 locale、Node 声明矩阵（声明面文件集合 + 排除清单）与破坏性记录口径、D1-D7、不变量 / 回滚 / 验证矩阵。验证：`gates:docs` 23 项通过（262 页 / 1072 锚点命中，fallback 251 root page）、`lint:md:check` 通过；探针 `ignoreDeadLinks: false` 实测 115 条 dead link（en-US 20 / 源码指针 95，配置已还原）。A 阶段 standard R1 Reject（RG-B01 allowlist 未冻结 + 5W/3S）→ 全收口 → R2 quick Pass（0 blocker，0 新 blocker；遗留 RG-W06 错误层级负例由 M82.4.3 补测、RG-S04 todo 文案 / RG-S05 deployment 预算目标由 M82.2.2 同步）。

### M82.2 配置 / 部署页面拆分（P2 🎨📚）

- **目标**：按 D1 / D2 把 `configuration` / `deployment` 长页拆成「任务入口 + 参考表 + 排障页」，保留旧 URL / 锚点并同步 en 对应主文件。
- **优先级**：P2（文档可读性主路径）。
- **范围**：`docs/guide/{configuration,deployment}.md` 与对应 `docs/i18n/en-US/guide/*`；新增 `docs/reference/configuration.md`、`docs/guide/token-configuration.md`、`docs/reference/platform-environment.md`、`docs/troubleshooting/deployment.md`；
  引用面 `reference/index.md` / `guide/{platform,sandbox,auto-merge,contract-freeze}.md` / `docs/.vitepress/config.ts` 按需同步。
- **验收标准**：
  - AC1（配置拆分）：主文件保留常用配置 / 来源 / 示例 / 环境变量用法；全配置项与 env 表进 `reference/configuration.md`，Token how-to 进 `token-configuration.md`，平台 env 进 `reference/platform-environment.md`；旧 URL 与既有入站锚点可达（无死链，映射由 M82.1 核验）；en configuration 与 zh 标题 / 键位平价。
  - AC2（部署拆分）：主文件保留启动 / 资源 / 镜像 / 环境变量 / 探针 / 卷 / 备份 / 升级 / 反代 / 安全注意；schema 漂移与故障排查进 `troubleshooting/deployment.md` 且遵循「症状 → 原因 → 修复 → 验证」；运维实测改短指针；en deployment 与 zh 平价且链接可解析。
  - AC3：`gates:docs` / `check:docs` / `docs:check:anchors` / `lint:md:check` / `check-guide-parity` 通过；拆分后 guide 页 ≤500 行、`troubleshooting/deployment.md` ≤200 行；无未审计旧锚点悬空。
  - AC4：按子任务拆 2 个独立提交批（配置拆分 / 部署拆分），每批 ≤10 文件、独立可验证。
- **不做什么**：不新增 report-only / fix-and-pr / 后两篇排障页（M82.3）；不改 runtime 源码；不全量英文翻译；不改 `ignoreDeadLinks`（M82.4）；不删除旧 URL。
- **依赖**：M82.1 契约（D1 / D2 / D3 / D5）；M80 设计稿 §5.2；现有 en configuration / deployment 与 `check-guide-parity`。
- **交付物**：2 commits / 10-14 files / 400-620 行（M82.2.1 5-7 files / 220-340 行；M82.2.2 5-7 files / 180-280 行；各独立提交验收，见下方小条目）。
- **风险与缓解**：锚点 / 链接断裂 → 先冻结映射，改后全量 `check:docs` + `docs:check:anchors`；en / zh 平价失败 → 同批更新标题 / 键位；膨胀 → 按 D5 阈值控制。

#### M82.2.1 配置拆分

- **目标**：按 D1 拆分 zh / en configuration，旧 URL 与锚点保留。
- **验收标准**：AC1 + M80 页面合同 + D5 预算；`gates:docs` / `check:docs` / `check-guide-parity`。**交付物**：1 commit / 5-7 files / 220-340 行。**依赖**：M82.1 D1 / D3 / D5。
- **执行记录（2026-12-16）**：`f2307a8e`（7 files）：`configuration.md` 与 en 镜像收敛为入口页（来源 / 常用速查 / 配置示例 / 环境变量用法；保留 6 个原 H2 + 远程日志聚合 H3 + M4 旧锚点 stub，约 78 行）；新增 `reference/configuration.md`（49 行全配置项表 + AI 说明 + 名单策略语义）、`guide/token-configuration.md`（权限矩阵 / PAT 创建 / 验证 / 常见问题 / 对比与边界）、`reference/platform-environment.md`（平台 env 完整参考，链接改 `../guide/deployment.md`）；`reference/index.md` 与侧栏登记新页；en configuration 全部指回 zh 新页的链接改 GitHub 绝对 URL（消除 7 条潜在跨 locale 死链，旧 en 配置页 `executor-process-isolation` 跨 locale 死链随平台表迁出消失 → M82.4.3 探针 en-US 断链基线预计 20 → 19）。验证：`gates:docs` 23 项、`check:docs`（314 md）、`check-guide-parity` 4 对、`lint:md:check` 通过；A 阶段 standard R1 Reject（RG-B01 en 跨 locale 相对链接 / W01 Config file 合并顺序 / W02 M4 锚点 stub）→ 全收口 → R2 quick Pass。

#### M82.2.2 部署拆分

- **目标**：按 D2 拆分 deployment 与首篇排障页，运维实测改短指针。
- **验收标准**：AC2 / AC3；zh / en 平价；`troubleshooting/deployment.md` 结构合规且 ≤200 行。**交付物**：1 commit / 5-7 files / 180-280 行。**依赖**：M82.1 D2 / D3 / D5；M82.2.1 落点。
- **执行记录（2026-12-16）**：`67949a33`（8 files）：新增 `troubleshooting/deployment.md`（112 行，症状速查 + schema 漂移恢复清单按「症状 → 原因 → 修复 → 验证 → 确认配置」组织 + 故障排查表）；`guide/deployment.md`（357 行）保留部署主链路与旧锚点 stub（schema 漂移 / 故障排查短指针，2 条配置链接改指平台环境变量页）；en deployment（362 行）同步 18 个 H2 结构，移除已迁出的 schema 漂移 / 运维实测 / 故障排查全文并改短指针，配置链接改 GitHub 绝对 URL；`guide/platform.md` 与 `standards/platform.md` 入站链接改指新页；`standards/documentation.md §3` 增 `docs/troubleshooting/*.md` 阈值行（≤200 / 201-400 / >400）；参考索引与侧栏顶层「排障」分组登记部署排障。验证：`gates:docs` 23 项、`check:docs`（315 md）、`check-doc-size`、`lint:md` 通过；A 阶段 standard R1 Pass（RG-W01 en 备份段悬空指代、RG-S02 新页 2 处「收口」、RG-S03 参考索引未列首篇排障页 → 同批收口）。

### M82.3 任务 how-to 与排障页（P2 🚀📚）

- **目标**：补齐 5 个 top task how-to 入口与剩余 2 篇排障页，让 report-only / fix-and-pr / Token / 平台部署 / GitHub Action 五条任务与部署 / 队列 / 验证三类故障各有独立页面并接入索引与侧栏。
- **优先级**：P2（文档入口与自助排障）。
- **范围**：新增 `docs/guide/report-only.md`、`docs/guide/fix-and-pr.md`、`docs/troubleshooting/scan-queue.md`、`docs/troubleshooting/verification.md`（deployment 排障页已由 M82.2 交付）；
  按需更新 `github-action.md` / `platform.md` / `token-configuration.md` 指针；`reference/index.md`、`docs/.vitepress/config.ts` 导航 / 侧栏；en 新页按 D3 走 fallback 并过 `docs:check:fallback`。
- **验收标准**：
  - AC1：5 个 top task how-to 全部可达并列入参考索引（report-only / fix-and-pr 新页；Token 配置由 M82.2 页；GitHub Action / 平台部署由既有任务页与拆分后 deployment 承接，交叉链接双向一致）。
  - AC2：3 篇排障页齐备（deployment / scan-queue / verification），统一「症状 → 原因 → 修复 → 验证」，`docs/guide` / `reference` / `troubleshooting` 内链无死链。
  - AC3：新页符合 M80 页面合同 1-8（本页解决什么 / 前置 / 最短路径 / 验证 / 失败与修复 / 为什么 / 下一步）；新页无 `M` / `AC` / `T` 编号与 6 黑话；`check:human-docs` 新页纳入或 M82.4 扩面用例覆盖。
  - AC4：`gates:docs` / `check:docs` / `docs:build` / `docs:check:fallback` 通过；导航 / 侧栏无死链；两子任务各自独立提交（how-to / 排障两篇）。
- **不做什么**：不重写 M80 四篇任务页英文（M82.4）；不迁移 configuration / deployment 存量章节（M82.2）；不改门禁脚本与 `ignoreDeadLinks`（M82.4）；不加 P2 入口页 / 模板 / `llms.txt`。
- **依赖**：M82.1 D2 / D3 / D5；M82.2 拆分页与 `troubleshooting/deployment.md`；M80 页面合同。
- **交付物**：2 commits / 6-8 files / 250-420 行（M82.3.1 4-5 files / 150-240 行；M82.3.2 2-3 files / 100-180 行；见下方小条目）。
- **风险与缓解**：导航 / fallback 死链 → 同批更新侧栏与索引并跑 `check:docs` / `docs:build`；职责重复 → M82.1 冻结入口归属；英文兜底 → 登记 fallback / mirror 并在 M82.4 复验。

#### M82.3.1 两篇 top task how-to

- **目标**：新增 report-only / fix-and-pr how-to 并接入参考索引与侧栏。
- **验收标准**：AC1 / AC3；与 cli / token / deployment / github-action 双向可达；`gates:docs` / `check:docs`。**交付物**：1 commit / 4-5 files / 150-240 行。**依赖**：M82.1 D2 / D3 / D5；M82.2.1 token 页。
- **执行记录（2026-12-16）**：`6b91d20d`（6 files）：新增 `guide/report-only.md`（84 行）与 `guide/fix-and-pr.md`（68 行），按页面合同 1-8 组织；参考索引新增「任务指南」5 条入口；侧栏「指南」加入只读扫描 / 修复并提 PR；github-action / token-configuration / 新页互链；基线红交付参数写明 CLI 用 `DEPENDFIX_ON_BASELINE_RED`、Action 用 `on-baseline-red`（修正 R1 误写 CLI 参数）。验证：`gates:docs` 23 项、`check:docs`（317 md）、`lint:md` 通过；新页编号 / 黑话扫描 0 命中；A 阶段 standard R1 Reject（B1）→ 修复 → R2 quick Pass。

#### M82.3.2 两篇排障页

- **目标**：新增 scan-queue / verification 排障页，与 deployment 页构成 3 篇。
- **验收标准**：AC2 / AC3；三篇结构统一；导航 / 索引双向可达；`docs:build` / `docs:check:fallback`。**交付物**：1 commit / 2-3 files / 100-180 行。**依赖**：M82.1 D2 / D3 / D5；M82.2.2 落点；M82.3.1 导航。
- **执行记录（2026-12-16）**：`81e66dae`（5 files）：新增 `troubleshooting/scan-queue.md`（110 行）与 `troubleshooting/verification.md`（106 行），统一「症状 → 原因 → 修复 → 验证」；参考索引排障节与侧栏排障分组补齐 3 篇；按源码修正队列 Redis 键命令（`zcard bull:scan:prioritized` / `llen bull:scan:active`，priority ≥ 1 落 prioritized zset、active 为 LIST）、`QUEUE_ENABLED=true` 的 Redis failover 语义与真实日志关键字，同步修正 `troubleshooting/deployment.md` 同类命令；verification 页补平台「基线红交付载体（`baselineRedCarrier`）」、`ENVIRONMENT_ERROR` 报告审计 / 环境性失败计数口径与 `--override-protect` 正确定义。验证：`gates:docs` 23 项、`check:docs`（319 md）、`lint:md` 通过；三页编号 / 黑话扫描 0 命中；A 阶段 standard R1 Reject（3 blocker + 2 warning）→ 全收口 → R2 quick Pass。

### M82.4 用户文档清理、英文同步与门禁收口（P2 🧪🛠️📚）

- **目标**：用户文档编号 / 黑话清零，补齐 M80 四篇任务页英文，修复 en-US 跨 locale 断链并把 `ignoreDeadLinks` 改为源码指针 allowlist，扩大 `check:human-docs` 扫描面并同步 `documentation.md §2 / §3 / §6`。
- **优先级**：P2（可读性与门禁可信）。
- **范围**：M82.1 D3 / D4 / D5 冻结的用户文档路径；`docs/guide` / `reference` / `troubleshooting` 去编号 / 黑话；
  `docs/i18n/en-US/guide/{cli,github-action,platform,sandbox}.md` 翻译；`docs/i18n/en-US/guide/{configuration,deployment,tech-stack}.md` 等 20 条跨 locale 断链修复；
  `docs/.vitepress/config.ts`（allowlist）；`scripts/check-human-docs.mjs` + `scripts/run-doc-gates.mjs` / 测试；`documentation.md §2 / §3 / §6`；索引 / mirror 登记。
- **验收标准**：
  - AC1：cli / github-action / platform / sandbox 四篇 en-US 任务页存在并通过指南平价 / fallback / 链接检查；P1 新页 fallback 登记完整；新页英文范围符合 D3。
  - AC2：`docs/guide`、`reference`、`troubleshooting` 中 `M\d+` / `AC\d+` / `T\d{3,}` 与 6 黑话零命中（规划基线：guide+reference `M` 24 / `AC` 8 / `T` 5；黑话逐词 收口 3 / 闭环 9 / 事实源 3 / 原子 0 / 挂接 0 / 消费方 0；执行期同一 `rg` 口径复测归零）；`check:human-docs` 按 D5 扩面，补旧 / 新 / 缺 / 允许清单用例。
  - AC3：`ignoreDeadLinks` 从 `true` 改数组 allowlist（RegExp / 函数谓词覆盖仓库源码指针前缀，条条命中且写理由，无通配放行全站）；实测 20 条 en-US 跨 locale 断链修复；allowlist 配置下 `pnpm --filter dependfix-docs build` 通过且无未豁免 dead link；`documentation.md §2 / §3 / §6` 同步（含 troubleshooting 阈值行、源码指针与 allowlist 口径）。
  - AC4：门禁 / 文档测试（含 `run-doc-gates.test.mjs` / `check-human-docs` 单测）更新并通过；`gates:docs` / `check:docs` / `check:doc-governance` / `lint:md:check` / `check:orphan-ids` 通过；guide + reference 无新增死链。
  - AC5：按 4 个子任务独立提交批（见下方 `#### M82.4.y`）；不修改运行时源码。
- **不做什么**：不翻译 P1 新增 zh 页全文（D3 默认；已登记 backlog 候选）；不改平台 / CLI / Action / MCP 代码；不把 `ignoreDeadLinks` 恢复永久 `true`；不清历史归档 / CHANGELOG 编号；不把 n=1 人工测试与 `docs:dev` 搜索冒烟作为阻塞（已登记待人工验收）。
- **依赖**：M82.1 D3 / D4 / D5；M82.2 / M82.3 落定；现有 `check-human-docs.mjs`、`check-docs.mjs`、`documentation.md`。
- **交付物**：4 commits / 22-29 files / 570-940 行（M82.4.1 4-6 files / 250-380 行；M82.4.2 8-10 files / 120-220 行；M82.4.3 7-8 files / 120-200 行；M82.4.4 3-5 files / 80-140 行；见下方小条目）。
- **风险与缓解**：allowlist 过宽掩盖真断链 → 仅源码指针前缀、每条测试命中并写理由；扩面暴露存量 → 先 M82.4.2 清理再扩；英文结构与 zh 漂移 → 同批跑 parity / fallback；翻译遗漏 → 按 4 篇任务页清单与 link checker 核验。

#### M82.4.1 英文任务页

- **目标**：补齐 cli / github-action / platform / sandbox 四篇 en-US 任务页并登记 fallback / 导航 / mirror。
- **验收标准**：AC1；4 篇 en 与 zh 页面合同一致；`check-guide-parity` / `docs:check:fallback` / `check:docs`。**交付物**：1 commit / 4-6 files / 250-380 行。**依赖**：M82.1 D3；M82.2 / M82.3 落点。
- **执行记录（2026-12-16）**：`62bb8b58`（6 files）：新增 en-US `guide/{cli,github-action,platform,sandbox}.md`（与 zh 源逐节对应的全文英译），en 侧栏加入 4 篇；`documentation.md §6` 新增 P1 英文范围与 fallback 条款（hard requirement，矩阵挂接由 M82.4.4 落地）；跨 locale 目标统一 GitHub 绝对 URL、同 locale 用相对链接。验证：`gates:docs` 23 项、`check:docs`（323 md）、`check-guide-parity` 4 对、`lint:md` 通过；A 阶段 standard R1 Reject（RG-B01 en cli 配置链接指错 locale + 2 warning）→ 全收口 → R2 quick Pass。残余：`cli` / `action` parity pair 的 en 侧仍固定 en quick-start（新 en cli/github-action 页未被该机检覆盖，已人工逐行比对结构 / 键位）；M82.6.2 声明面须同步新增 en cli / platform 的 Node 基线。

#### M82.4.2 去编号与黑话

- **目标**：按 D5 清理 `docs/guide` / `reference` / `troubleshooting` 编号与黑话（基线见阶段头 ④）。
- **验收标准**：AC2（编号与 6 黑话零命中，含 M82.2 / M82.3 新页）；不改历史归档 / CHANGELOG 语义。**交付物**：1 commit / 8-10 files / 120-220 行。**依赖**：M82.1 D5；M82.2 / M82.4.1 落定。
- **执行记录（2026-12-16）**：`ea97157a`：三目录 25 篇同口径散文扫描零命中（清理前基线 `M 23 / AC 8 / T 6 / 闭环 9 / 事实源 3 / 收口 2`）；改写为可读表述或发布记录指针，版本标题 / 日期 / run id / 证据数字保留。实际改动 17 文件（含设计稿与归档页发布记录锚点同步）超出 8-10 文件预算，属同一逻辑变更（标题去编号 + 全仓锚点同步，拆分会造成锚点断裂，按锚点原子性合并提交）；旧 M4 锚点（`#m4-名单策略优先级语义-t403`）全仓无站内入站，随去编号移除并记录；YAML 示例注释残留编号一并清理。验证：`gates:docs` 23 项、`check:docs`（323 md）、`check-guide-parity` 4 对、`lint:md` 通过；A 阶段 standard 分区并发（内容 12 文件 / 锚点同步 5 文件）双 Pass。

#### M82.4.3 跨 locale 断链与 allowlist

- **目标**：修 20 条 en-US 断链，把 `ignoreDeadLinks` 改为 RegExp / 函数谓词源码指针 allowlist。
- **验收标准**：AC3；build 通过且无未豁免 dead link；allowlist 负例仍失败。**交付物**：1 commit / 7-8 files / 120-200 行。**依赖**：M82.1 D4；M82.2 / M82.3 落定；VitePress 1.6.4 类型。
- **执行记录（2026-12-16）**：`aea058df`（10 files）：新增 `docs/.vitepress/dead-links.mjs`（7 类源码指针前缀 + 归一化谓词，拒绝站点路由 / 绝对路径 / 残留 `..` / 百分号编码与反斜杠；`apps/platform` 支持目录本身与子路径）与 30 项单测；`config.ts` `ignoreDeadLinks: [isAllowedSourcePointer]`；修复剩余 16 条 en-US 跨 locale 相对死链（原 20 条中配置表迁出 1 条、部署拆分合并 ops / queue / release 指针 3 条，均在途中消除；16 条改 GitHub 绝对 URL 并去掉链接文字中的章节点名）；`documentation.md §2` 登记 allowlist 规则与 `docs/i18n` 虚拟路径盲区声明。验证：临时 `ignoreDeadLinks: false` 探针 115 → 95 条且全部为源码指针、en-US 死链 0；allowlist 下 `dependfix-docs build` 通过；`check:docs`（323 md）、`gates:docs` 23 项、`lint:md` 通过；`vitest dead-links` 30 passed。A 阶段 standard R1 Pass（RG-W01 规范旧表述 / RG-W02 i18n 盲区精度 / RG-S02 百分号编码 / RG-S03 负例 → 同批收口）。

#### M82.4.4 门禁与规范同步

- **目标**：扩大 `check:human-docs` 扫描面、同步 `documentation.md §2 / §3 / §6`（含 troubleshooting 阈值行）与门禁测试。
- **验收标准**：AC4；门禁 / 规则单测覆盖新扫描面与 allowlist 四态；`gates:docs` / `check:doc-governance`。**交付物**：1 commit / 3-5 files / 80-140 行。**依赖**：M82.4.1-M82.4.3 落定；现有门禁脚本与 `documentation.md`。
- **执行记录（2026-12-16）**：`797a8864`（3 files）：`check-human-docs.mjs` 新增 `GUIDE_SCAN_ALLOWLIST`（19 篇 docs/guide，含新增任务 / 参考页）与 `SCAN_DIRS`（reference / troubleshooting 递归），保留 `SCAN_FILES` 8 篇 P0，目录缺失 / 允许清单缺页 fail-closed；单测覆盖扩面目录与嵌套子目录命中、guide 页命中、缺页 / 目录缺失、allowlist 四态（命中通过 / 无豁免报 finding / 未命中报问题 / 理由过短），真实仓库断言 `docs/guide` 与允许清单逐一相等（20 passed）；`code-quality-checklist` 矩阵补 allowlist 与排障阈值两行（同 locale 规则补全）。验证：定向 vitest 2 文件 / 36 passed、`node scripts/check-human-docs.mjs` 扫描 27 页 OK、`eslint` / `lint:check`（0 error / 9 存量 warning）/ `typecheck`（7 项目）通过、`gates:docs` 23 项通过；A 阶段 standard R1 Pass（RG-W01 P0 显式断言 / RG-W02 头注释指针 / RG-S01 四态用例 / RG-S02 删除未用 files 选项 / RG-S03 矩阵措辞 → 同批收口）。

### M82.5 平台 Web 页脚（P3 🎨）

- **目标**：平台默认布局底部提供极简全站页脚（GitHub / 文档 / 版权许可三组入口），补齐可达入口，不干扰主体，登录注册页保持独立。
- **优先级**：P3（体验增强）。
- **范围**：`apps/platform/app/layouts/default.vue`、`apps/platform/app/assets/styles/main.scss`、`apps/platform/i18n/locales/{zh-CN,en-US}.json`（可选共享组件）；`apps/platform/tests/visual/` 受影响基线重建与必要断言；不改文档站页脚。
- **验收标准**：
  - AC1：默认布局各页底部可见页脚，含 GitHub 仓库 / 文档 / 版权许可三组；文档链接随语言（zh-CN → `https://dependfix.cmyr.dev/`，en → `https://dependfix.cmyr.dev/en-US/`）；外链 `target="_blank" rel="noopener noreferrer"`；登录 / 注册页不显示。
  - AC2：1440×900 与 390 视口无横向溢出、长页随流滚动、短页贴底；暗色对比度可读并复用 `--app-text-muted` / `--app-border`；不遮挡主体 / 分页器；不 sticky / fixed。
  - AC3：`i18n:audit:missing` 无缺键；平台定向 e2e 与视觉测试通过并重建受影响基线（连跑两遍稳定）；视觉证据覆盖默认布局短页 / 长页、390 与暗色。
  - AC4：`pnpm --filter @dependfix/platform build` / `pnpm typecheck` / `lint:check` / `lint:css:check` 通过；共享组件（如新增）有单测或 e2e 断言；不引入新依赖。
- **不做什么**：不改文档站页脚；不加版本号 / commit / issue / 备案号；不做多列站点地图、sticky / fixed；不改登录注册独立布局；不引第三方图标库。
- **依赖**：已上收平台页脚候选（2026-12-15 用户需求；2026-12-16 移出 backlog）；`default.vue` / `main.scss` / i18n 现状；37 张既有基线。
- **交付物**：2 commits（实现 4-6 files / 120-220 行；受影响视觉基线重建另立 `test(platform)` 提交，图数执行期实测）。
- **风险与缓解**：全站基线变化 → 先定位受影响短页，重建后复跑两遍；locale 映射错 → 抽常量并断言；暗色对比不足 → 用语义 token 并出对比度证据；短页被撑高 → 流式布局，390 实测。
- **执行记录（2026-12-16）**：`ac3f006e`（5 files）在默认布局 `<main>` 后新增 `<footer class="platform__footer">`：GitHub 仓库、随 locale 文档链接（`zh-CN` → `https://dependfix.cmyr.dev/`，`en` → `https://dependfix.cmyr.dev/en-US/`）、版权许可；外链 `target="_blank" rel="noopener noreferrer"`；语义 token 与响应式 flex 流式布局（`.platform__body flex:1` 短页贴底、长页随流），登录注册独立布局不显示；i18n `common.footer.*` 中英四键；新增 `platform-footer.e2e.test.ts` 4 用例（中英链接 / 外链属性 / 版权、390 无横向溢出、login/register 无页脚）。`aac048eb`（30 PNG）重建页脚影响的视觉基线（37 张中 30 张更新；login 2 / mobile-header 2 / alerts-right 2 / dialog-import-repos 1 未变）。CLS 处理：初版 45px 触发现有 `loading-skeleton` CLS 0.1129 > 0.1，收紧页脚 padding / 行高后通过（未放宽测试阈值）；语义 token 对比度复算 light 7.58:1 / dark 6.96:1。验证：platform build、typecheck、lint:check（0 error / 9 存量）、lint:css:check、i18n:audit:missing / duplicates 通过；定向 e2e 5 passed；视觉 update 后不带 update 连跑两遍 38 passed。A 阶段 deep R1 Pass（RG-S01 URL 映射抽常量 / RG-S02 1440 溢出断言为 suggest，未阻断）。

### M82.6 Node 声明支持基线同步（P2 🛡️）

- **目标**：把 Node 声明支持面与构建期门禁抬到 2026-12-07 安全发布三线最低值（22.24.0 / 24.24.0 / 26.15.0），消除声明面落后于安全公告与运行镜像基座的漂移；不改已抬升的运行镜像（26.15.0）。
- **优先级**：P2（安全声明面；方案 A 已确认破坏性变更与 AGENTS 授权）。
- **范围**：根 + `packages/{cli,engine,mcp,skills}/package.json` + `apps/platform/package.json` 的 `engines.node`；
  `AGENTS.md` Node 声明行（已授权）；`README.md` 与 `docs/index.md` / `docs/i18n/en-US/index.md` 徽章；`docs/guide/{quick-start,cli,platform,tech-stack}.md` 与 `docs/i18n/en-US/guide/{quick-start,tech-stack}.md`；
  `tech-stack` 安全公告链接改 2026-12-07 公告（执行期核实 URL）；`packages/skills/dependfix-remediator/SKILL.md` 与 `skills/dependfix-remediator/SKILL.md` 副本；
  `apps/platform/docker/check-node-version.mjs`（22 / 24 线 22.24.0 / 24.24.0，26 线保持 26.15.0）与测试。
- **验收标准**：
  - AC1：6 个含 `engines` 的 package.json 与 AGENTS / README 徽章 / 首页徽章 zh+en / guide 四篇 zh + en quick-start·tech-stack 两篇 / skill 副本口径一致为 `^22.24.0 || ^24.24.0 || ^26.15.0`；`rg` 旧基线仅剩历史归档 / CHANGELOG / 历史设计稿 / 测试夹具（明确排除清单）。
  - AC2：`check-node-version.mjs` `NODE_SECURITY_BASELINE['22'] = '22.24.0'`、`['24'] = '24.24.0'`、`['26'] = '26.15.0'`；单测覆盖 22.23.5 / 24.22.3 拒绝与 22.24.0 / 24.24.0 / 26.15.0 通过；smoke-test 仍通过；tech-stack 公告链接指向 2026-12-07 安全发布。
  - AC3：破坏性提交独立成批 `build(deps)!: ...`，footer 含 `Breaking-Review: owner 2026-12-16 approved` 与 `BREAKING CHANGE:`；文档 / AGENTS / skill 更新在后续独立提交；`pnpm install --frozen-lockfile` / `lint:check` / `typecheck` / `pnpm --filter @dependfix/platform build` 通过。
  - AC4：不改 `apps/platform/Dockerfile` 26.15.0 基座与运行镜像；不回溯历史设计稿 / CHANGELOG / 测试夹具；skill 副本与 sync 脚本一致（无未同步差异）。
- **不做什么**：不改运行镜像 / Dockerfile；不改 26 线基线（保持 26.15.0）；不回溯历史设计稿 / CHANGELOG / 测试夹具；不改除 Node 声明行外的 AGENTS；不调包版本号或 CHANGELOG。
- **依赖**：Node 2026-12-07 安全发布三线；M81.2 运行镜像已 26.15.0；用户 2026-12-16 方案 A 授权（engines 破坏性 + AGENTS 修改）；`check-node-version.mjs` 现状。
- **交付物**：3 commits / 20 files / 80-140 行（M82.6.1 8 files / 30-50 行；M82.6.2 10 files / 40-70 行；M82.6.3 2 files / 10-20 行；见下方小条目）。
- **风险与缓解**：engines 收窄破坏性 → 独立提交 + `Breaking-Review:` / `BREAKING CHANGE:` + 用户授权；门禁不同源 → 同批更新 22 / 24 线与测试；历史引用误改 → 按排除清单；skill 漂移 → sync 脚本更新并核验。

#### M82.6.1 破坏性声明与 Node 门禁

- **目标**：6 个 package.json `engines.node` 统一 `^22.24.0 || ^24.24.0 || ^26.15.0`，同步 `check-node-version` 22 / 24 基线与测试并独立破坏性提交。
- **验收标准**：AC1 engines / AC2 / AC3；`pnpm install --frozen-lockfile` / `pnpm typecheck`；记录格式合 git §3.9。**交付物**：1 commit / 8 files / 30-50 行。**依赖**：Node 2026-12-07 发布；方案 A 授权；M81.2 镜像。
- **执行记录（2026-12-16）**：`0d773866`（8 files）破坏性提交 `build(deps)!`：根 / cli / engine / mcp / skills / platform 六处 `engines.node` = `^22.24.0 || ^24.24.0 || ^26.15.0`；`check-node-version.mjs` 22 / 24 线基线 22.24.0 / 24.24.0、26 线保持 26.15.0，头注释与失败提示同步 2026-12-07 公告；单测覆盖 22.23.5 / 24.22.3 拒绝、22.24.0 / 24.24.0 / 26.15.0 通过与 `--min-line=26`；提交 footer 含 `Breaking-Review: owner 2026-12-16 approved`（在 `BREAKING CHANGE:` 之前）。验证：`pnpm install --frozen-lockfile` exit 0（本机 Node v26.13.1 对新 engines 仅打印 unsupported warning）、`check-node-version` 10 passed、`lint:check` / `typecheck` / platform build 通过；A 阶段 deep R1 Pass（RG-W01 lockfile 第三方 engines 排除说明 / RG-W02 smoke-test 静态等价口径 / RG-S01-03 文档注释与交付口径回填，均收口记录）。

#### M82.6.2 文档 / AGENTS / 徽章 / guide

- **目标**：同步 AGENTS 声明行（已授权）、README 与首页徽章 zh+en、guide 四篇 zh + en 两篇与 tech-stack 安全公告链接。
- **验收标准**：AC1；`rg` 旧基线仅剩排除清单；`lint:md:check` / `gates:docs`。**交付物**：1 commit / 10 files / 40-70 行。**依赖**：M82.6.1；2026-12-07 公告 URL；AGENTS 授权。
- **执行记录（2026-12-16）**：`533051e6`（16 files，单一语义机械替换）：AGENTS.md 仅改运行环境声明行；README 与中英首页 Node 徽章 URL 新基线；guide 同步 `quick-start` / `cli` / `platform` / `tech-stack` 与新增 `report-only` / `fix-and-pr`，en 同步 `quick-start` / `cli` / `platform` / `tech-stack`（新增英文页亦含旧基线）；tech-stack 公告链接改 2026-12-07；`check-node-version.mjs` / `check-runtime-surface.mjs` 仅注释示例更新。`rg` 旧基线残留仅 CHANGELOG、`docs/design/**`、`docs/plan/**`、测试夹具与 `pnpm-lock.yaml` 第三方 metadata（已补设计稿排除清单与指南清单）。验证：`gates:docs` 23 项、`check:docs`（323 md）、`lint:md`、`lint:check`、`typecheck`、platform build 通过。`a6067bb3`（2 files）：`i18n-anchor-check` 忽略规则允许 `©` / `·` 语言中立符号，避免中英同值版权声明被误报，补单测 13 passed。A 阶段分区并发：引擎 deep Pass / 文档 standard Pass（残留以静态等价说明，未在本地执行镜像 `smoke-test.sh`）。

#### M82.6.3 skill 副本同步

- **目标**：用 sync 脚本同步 `packages/skills/dependfix-remediator/SKILL.md` 与 `skills/dependfix-remediator/SKILL.md`。
- **验收标准**：AC4；`node scripts/sync-skills.mjs` 无未同步差异；不引入额外 AGENTS / 技能改动。**交付物**：1 commit / 2 files / 10-20 行。**依赖**：M82.6.2 定稿；现有 sync 脚本。
- **执行记录（2026-12-16）**：`6d0dbffa`（2 files）权威源前置声明更新为 `^22.24.0 || ^24.24.0 || ^26.15.0`（2026-12-07 安全公告基线）并经 `node scripts/sync-skills.mjs` 同步根副本；`sync-consistency` 单测 2 passed，再次运行 sync 无差异。A 阶段与 M82.6.1 同分区 deep Pass。

