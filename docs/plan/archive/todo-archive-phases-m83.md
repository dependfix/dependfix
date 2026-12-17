# M83 平台权限与交付链路可信收口（2026-12-17 立项 / 2026-12-18 归档）

> **归档**：2026-12-18（用户指令「开始归档」）。阶段正文自 `todo.md` 迁出；原文逐行保留（3 处相对链接按 `archive/` 目录改指：`../design/*` → `../../design/*`、`archive/index.md` → `index.md`；原始进度表按执行期记录保留）。
>
> **阶段定位**：把平台写权限从全局 `admin` / `org_admin` 收敛到可分配的仓库级管理员；把引擎与平台的自动修复分支收敛为固定单线并让平台交付链路接入同告警尝试计数；定位并修复平台 self-scan `better-sqlite3@13.2.0` 原生构建失败；为 engines 与 CI 运行时加一致性门禁。
>
> **收口结论**：M83 六原子全部闭环（M83.1 设计稿与契约、M83.2 仓库级管理员与访问关联、M83.3 固定分支单线交付、M83.4 平台侧同告警尝试计数、M83.5 自扫描基线红排查与修复、M83.6 engines 与 CI 运行时一致性门禁）；阶段窗口 `58a73244..bc41dff9` 首父链 **35 commits**、唯一 diff **109 files / +3762 −430**（M83 立项 1 + 巡检观察登记 1 + 六原子实现 / 文档 / 登记 31 + 推送后 CI 修复 / 视觉基线与收口 2；2026-12-18 实测）。逐原子容量与 commit 见进度总览表。
>
> **审计终态**：M83 规划 standard R1 Reject → R2 Pass；M83.1 standard R1 Reject（B1/B2）→ R2 Pass；M83.2.1 standard R1 Pass；M83.2.2 standard R1 Reject（2B/6W/3S）→ R2 quick Pass（分区 R2 并入）；M83.3.1 deep R1 Reject（B1/B2）→ R2 quick Pass；M83.3.2 standard R1 Reject（B1/W1-W3）→ R2 quick Pass；M83.4.1 standard R1 Pass（warning/suggest 收口）→ R2 quick Pass；M83.4.2 standard R1 Pass（suggest 收口）→ R2 quick Pass；M83.5 standard R1 Pass（W/S 收口）→ R2 quick Pass；M83.6 standard R1 Pass（W01/S01 收口）→ R2 quick Pass → CI 实测后 quick R3 Reject（`action.yml` 仍 `lts/*`）→ R4/R5 quick Pass；证据落点 `artifacts/review-gate/`（gitignored）与各原子执行记录。
>
> **推送与 CI**：推送 `dd51c0e9`（SSH 443）后 Test `50104378327` / Publish Docker Image `50104378453` / Deploy VitePress Pages `50104378178` / CodeQL `50104376027` / CodeQL Code Quality `50104375327` / Run TODO to Issue `50104378392` 全 success；旧 head `379688ad` / `13cf59ce` 失败已按失败点修复（engines 门禁 Node 26.15.0 钉定、todo 30000 字符阻断、视觉基线 2 张重建；Pages 外部 500 随重跑恢复）。归档时本地 todo 回填 `bc41dff9`（ahead 1）与归档提交待推送。
>
> **残余**：M83.5 平台下一次 self-scan 回执未到达（待平台 run 回执后确认转绿，用户 2026-12-18 由后续会话确认关闭）；真实 GitHub API 固定分支 update / 关闭 / 尝试标记往返仅 mock 单测覆盖（发布前手工核验）；宿主 nvm 当前 Node 26.13.1 低于 engines 基线，本地门禁复验使用下载的 Node 26.15.0 二进制。

## 当前阶段：M83 平台权限与交付链路可信收口（2026-12-17 用户决策 B+C）

> **口径说明**：用户 2026-12-17 在下一阶段方向选择中选定 **A 文档国际化续作 + B 运行环境与交付可信 + C 平台权限与交付模式**，
> 并按「全部纳入、分期执行」确认 **M83 = B + C（平台权限与交付链路可信），A 留待 M83 归档后作为下期候选**。
> 本阶段收口四条线：仓库级管理员 `repo_admin` 与 `RepositoryAccess`、固定分支单线交付、平台侧同告警尝试计数、
> 平台自扫描基线红与 engines/CI 运行时一致性门禁。12-19 发布窗口两项旧延期项仍留 backlog，
> 待窗口落地后评估，不占本阶段容量。
>
> **阶段优先级**：P1-P3（主区间 P1-P2：M83.2 权限边界与 M83.5 自扫描基线红为 P1；M83.6 为 P3；其余 P2）。
>
> **目标**：把平台写权限从全局 `admin` / `org_admin` 收敛到可分配的仓库级管理员；把引擎与平台的自动修复分支收敛为固定单线
> 并让平台交付链路接入同告警尝试计数；定位并修复平台 self-scan `better-sqlite3@13.2.0` 原生构建失败，
> 同时为 engines 与 CI 运行时加一致性门禁。
>
> **来源**：用户 2026-12-17 方向选择（A+B+C）与分期确认（M83=B+C）；backlog 远期项 D1 `repo_admin` / B2 固定分支单线 /
> 平台侧同告警尝试计数 / engines 与 CI 运行时一致性门禁；backlog 已知边界「自扫描 dogfood 基线红」2026-12-16 观察记录
> （self-scan run `689eee0e1100175a`）；[platform-auth-users.md](../../design/governance/platform-auth-users.md) §3.3 / §11 决策点 1；
> [platform-image-variants.md](../../design/governance/platform-image-variants.md) §5。
>
> **规划输入（2026-12-17）**：open issue 1（#331，OWNER；P0 / P1 已由 M80 / M82 落地，P2 留待下期 A）；open PR 0；
> 当前 head `58a73244` 的 Test / CodeQL / CodeQL Code Quality / Deploy VitePress Pages / Run TODO to Issue 均 success；
> M82 已于 2026-12-16 归档（`origin/master = 58a73244`，ahead 0）；候选池 3 项（本阶段不移出候选池，新增下期文档 P2 候选 1 项后为 4 项）。
>
> **§3.4 交叉核验（2026-12-17 实测）**：
> ① 归档扫描：`rg -n "已闭环|不计入本批|不计入 M\d+|ahead=0.*已推" docs/plan/todo-archive.md docs/plan/archive/todo-archive-phases-*.md | wc -l` → 270 行均为历史阶段表 / 状态行；
> 关键词仅命中 M68.1 slim/full 工具链设计（`todo-archive-phases-m68.md:71`）、M7.1「repo_admin 不实现登记 backlog」（`todo-archive-phases-m6-m7-t711.md:102`）、
> M70 尝试计数边界、M19 B2 候选登记，无同题闭环实施。
> ② git log 核验：`git log --all --grep='repo_admin|RepositoryAccess|固定分支|尝试计数|engines 与 CI|better-sqlite3'`
> → 仅历史设计 / 规划登记（`b0a0d33b` / `299acc0a` / `b4406fb9` / `41f49902` / `fbedf1a0`）；`git rev-list HEAD ^origin/master --count` = 0；
> 相关路径最近提交为 M81/M48 交付链（`869c4872` 凭据注入、`32730040` 预存改动、`82d39195` lease 覆盖、`916aad2b` push 失败细分），
> 无本阶段同题实现。
> ③ 代码 anchor：`apps/platform/server/utils/guard.ts:7-8` 三角色且注释「repo_admin 登记 backlog」；`platform-auth-users.md:64` 与 `:227`
> 明确 M7.1 不实现 repo_admin；写端点 `requireRole(event, ['admin', 'org_admin'])` 分布于 repos / schedules / credentials 等；
> `pr-creator.ts:84` `DEPENDFIX_BRANCH_PREFIX = 'dependfix/auto-fix-'`、`:143` 提取指纹、`:166` 去重决策；
> `container-executor.ts:447-457` 平台将引擎降级为 `mode: 'fix' + createPullRequest: false` 且 `deliveryOwner: 'platform'`；
> `repeated-failure.ts:95-100` 仅 `mode === 'fix-and-pr'` 启用尝试判定；`index.ts:496` 仅 fix-and-pr 设置 `attemptRepo`；
> `platform-delivery.ts` `generatePRBody` 未传尝试标记；6 package.json engines 为 `^22.24.0 || ^24.24.0 || ^26.15.0`，
> workflows 仍为 `node-version: lts/*`；`Dockerfile:31` 默认 `PLATFORM_VARIANT=slim`、`:123` 注明 better-sqlite3 需源码编译。
> ④ 决策前提矛盾核验：无「参考 NNN 实施」类矛盾前提；用户 2026-12-17 方向选择为 M83 上收授权，D1 与 B2 长期 deferred 状态一致，
> M82.6 抬升 engines 后触发器（engines 下限调整）已命中，self-scan 观察仍为未证实根因。
> ⑤ backlog 同步：移除 M83 上收的 4 条远期项（D1 / B2 / 平台侧同告警尝试计数 / engines 与 CI 一致性门禁）与自扫描已知边界段；
> 候选池保持 3 项，新增「人类文档分层 P2 入口页、页面模板与 llms.txt」候选 1 条（用户已指定下期承接），候选池 3 → 4（双轴 4/4）。
> ⑥ 规划前（变更前）基线（用于容量估算；2026-12-17 规划角色实测，命令可复算）：todo.md 21 行 / 679 字符；
> roadmap.md 124 行 / 24,678 字符；backlog.md 393 行 / 31,418 字符 / 候选 3 项；终态基线见 [archive/index.md](index.md) §4。
> `gates:docs` 23 项；`check:doc-governance` 阻断 0 / warning 0 / 归档索引 71 行；开放 issue 1 / PR 0。
> **容量基线（逐原子交付物求和，规划轮估算；行数口径 = 新增行 insertions；测量方 = 规划角色；执行期以 `git diff --shortstat` 校准）**：
> 阶段合计 **10 commits / 49-67 files / 1,420-2,700 行**；逐原子 commits 1+2+2+2+2+1、files 3+18-20+14-18+8-12+4-10+2-4、
> 行数 150-250 + 500-850 + 400-750 + 220-420 + 120-350 + 30-80。
> **类型**：🛠️3（M83.1 / M83.4 / M83.5）+ 🛡️1（M83.2）+ 🚀1（M83.3）+ 🧪1（M83.6）；M83.2 兼 🎨（仓库权限 UI），M83.3 兼 🛠️，M83.5 兼 🧪。
> **🎨 独立用户体验项缺口显式登记**：本阶段以权限边界与交付链正确性为主，仅 M83.2 含 UI 入口（用户 2026-12-17 已选定 B+C 方向）。
> M83.2 / M83.3 / M83.4 按 §2.2 拆 `#### M83.x.y` 子任务（各 ≤10 文件 / ≤800 行，独立提交验收）。
> **用户可达性判定（规划规范 §2.6）**：M83.1 治理设计稿（非用户 UI）；M83.2 为 **UI**（仓库编辑入口的仓库管理员分配 + 用户管理角色下拉，
> 角色可见性、403 提示与 e2e 主路径）；M83.3 为 API-only ②（由既有 GitHub PR / 运行结果 / 交付记录承载，不新增平台 UI）；
> M83.4 为 API-only ②（由平台 PR 正文尝试标记、运行报告与日志承载）；M83.5 为 API-only ①（平台 self-scan 运行日志 / 回执与容器探针）；
> M83.6 为 API-only ①（CI 门禁与单测）。
>
> **执行顺序**：M83.1 → M83.2 → M83.3 → M83.4 → M83.5 → M83.6（M83.3 先于 M83.4，因固定分支影响尝试标记的关闭 PR 索引与 PR 复用）。
>
> **D 阶段决策点**（默认值；D 阶段确认或调整并留痕）：
> - D1（M83.2）：`repo_admin` 为全局角色 + `RepositoryAccess(userId, repositoryId)` 关联表（class-level 复合唯一索引）；
>   admin / org_admin 不受限，repo_admin 仅可写关联仓库，viewer 只读；读面保持组织内可读；
>   用户管理增加角色选项、仓库编辑表单提供仓库管理员多选（仅列 repo_admin 用户）；删除用户 / 仓库时级联清理关联行；不新增多租户组织模型。
> - D2（M83.3）：固定分支统一为 `dependfix/auto-fix`（每仓一条）；单线 PR 语义为同一仓库仅一个 open PR、内容变化原地更新 PR
>   而非堆积分支与 supersede 关闭（PR 正文头写入指纹标记供去重判定）；D 阶段先以定向测试 / 真实 GitHub API 契约确认关闭后重建 PR 的边界，
>   再定更新路径；引擎与平台同口径。
> - D3（M83.4）：尝试计数载体沿用 PR 正文 HTML 尝试标记（不新建持久表）；平台 `deliveryOwner='platform'` 且将创建 PR 的运行启用
>   `attemptRepo` 与引擎尝试判定；平台写 PR 正文时补尝试标记；强制重试沿用引擎 `retryFailed` 配置并由平台明确可注入入口（不提高尝试上限）。
> - D4（M83.3 / M83.4）：旧 `dependfix/auto-fix-<fp8>` 分支保持识别为 legacy（按指纹 supersede / 清理）；
>   `DEPENDFIX_BRANCH_PREFIX` / 分支清理 / 关闭 PR 索引 / PR 过滤均兼容固定分支与 legacy 前缀；不回溯删除目标仓库已有分支。
> - D5（M83.5）：先做最小诊断（平台 self-scan 日志 + 26.15.0-alpine 容器探针）区分 slim 缺编译链 / Node 26.15.0 下 better-sqlite3
>   prebuild / 版本不兼容 / 配置路径；若为 slim 缺工具链，不改默认 slim 与镜像体积，通过 self-scan 执行变体 / 仓库配置或文档路径解决
>   并补可读诊断；若为依赖不兼容再升依赖；不改基础镜像 tag / digest 除非有明确安全基线依据。
> - D6（M83.6）：新增单测断言 `semver.satisfies(process.versions.node, rootEngines)` 与 6 package.json engines 一致性；
>   CI `node-version: lts/*` 保持（若实测不满足 engines 则钉当前满足基线的 LTS 版本并留证）；不新增 22 / 24 多线 matrix。
>
> **前置 / 风险**：
> - M83.2：写端点面广，漏改会产生越权或误拒 → 设计稿先冻结受控端点矩阵，统一 `requireRepoAccess` helper + 单测 / e2e 四角色矩阵；
>   better-auth admin 插件对自定义角色的 `setRole` 校验需实测；迁移对 SQLite 存量库需幂等与二次运行测试。
> - M83.3：固定分支改变指纹提取与 PR 去重契约，与 M48「同指纹跳过 / 异指纹 supersede」、M67 分支清理、尝试计数耦合 →
>   设计稿 D2 先冻结 PR 正文指纹标记与关闭 / 重建语义；legacy 前缀兼容单测覆盖；引擎与平台双侧回归。
> - M83.4：平台目前强制 `mode: 'fix'`，启用尝试判定需避免误伤 report-only / fix 模式；沿用 fail-open 读取语义，失败只少跳过不多跳过；
>   补平台 PR 正文标记断言与关闭 PR 计数 e2e / 单测。
> - M83.5：根因尚未证实（slim 缺工具链与 Node 26.15.0 prebuild / 版本问题均可能）→ 先最小诊断再改；平台每日 self-scan 外部回执可能有延迟，
>   未取得 run 回执前不得声称已绿，保留观察记录。
> - M83.6：`lts/*` 漂移风险 → 单测在 Test job 执行（当前 Node 与根 engines 同源断言）；若 CI 实测不满足，钉版本而非放宽断言。
> - 发布窗口两项延期项（定时发布首窗口取证 / 发布构建复用取证与 skip 条件）仍留 backlog，待 12-19 窗口后再评估；本阶段不预占容量。

### 进度总览

| 大条目 | 小条目 | 状态 | 提交 | 审计 | 容量 |
|:--|:--|:--|:--|:--|:--|
| M83.1 设计稿与契约 | — | [x] 完成 | `0b4063fe` | Pass（standard R2） | 1 / 3 / +262 |
| M83.2 仓库级管理员与访问关联 | M83.2.1 / M83.2.2 | [x] 完成 | `afdd1923` + `3b2e6dfa` + `40a5e2c8` + `41450044` + `d6b56954` + `c5d9c5e3` + `edfe9013` | Pass（M83.2.1 standard×2 / M83.2.2 standard R2 + 分区 R2） | 7 / 46 / +1546−108 |
| M83.3 固定分支单线交付 | M83.3.1 / M83.3.2 | [x] 完成 | `a7900f81` + `31969273` + `34e26e8b` + `670b6ace` | Pass（M83.3.1 deep R2 + M83.3.2 standard R2） | 25 / +989−253 |
| M83.4 平台侧同告警尝试计数 | M83.4.1 / M83.4.2 | [x] 完成 | `a2597703` + `bdd968b1` + `d7591377` + `6d9d019f` | Pass（M83.4.1 standard R2 + M83.4.2 standard R2） | 21 / +368−17 |
| M83.5 自扫描基线红排查与修复 | — | [x] 完成（待平台 run 回执） | `05de4194` + `7747d3a0` | Pass（standard R2） | 7 / +93−7 |
| M83.6 engines 与 CI 运行时一致性门禁 | — | [x] 完成（CI 全绿） | `85b4b98a` + `379688ad` + `7f76c4a7` + `13cf59ce` + `450d28ee` + `f19df300` + `bdc7bca7` + `dd51c0e9` + `bc41dff9` | Pass（standard R2 / quick R5） | 1 / 3 / +134 |

> **规划记录（2026-12-17）**：用户方向 A+B+C，分期 M83=B+C、下期 A；backlog 见 §3.4 ⑤；审计结果执行期回填。

### M83.1 设计稿与契约（P2 🛠️📚）

- **目标**：冻结 `repo_admin` + `RepositoryAccess` 权限模型、固定分支单线、平台侧同告警尝试计数、self-scan 修复边界与 engines/CI 门禁四线契约，供 M83.2 - M83.6 实现。
- **优先级**：P2（设计先行，阻塞 M83.2 - M83.6）。
- **范围**：新增 `docs/design/governance/platform-permission-delivery-m83.md`（≤400 行）；`docs/design/governance/index.md`；
  `docs/i18n/en-US/design/mirror-manifest.md`（3 文件；其他设计稿指针由 M83.2 / M83.5 同步）。
- **验收标准**：
  - AC1：设计稿含四线契约（D1 权限矩阵与受控端点清单 / D2 固定分支命名、PR 正文指纹标记、单线复用与关闭重建、legacy 兼容 /
    D3 尝试标记读写时机、`attemptRepo`、强制重试入口、fail-open / D5 self-scan 诊断路径、失败区分与修复边界 / D6 一致性门禁口径）、
    D1-D6 决策、不变量、回滚与验证矩阵。
  - AC2：`pnpm run gates:docs` 通过；设计稿 ≤400 行；治理索引与 en 设计镜像清单有登记；不含运行时源码 / 实现代码。
  - AC3：明确不变量（viewer 只读；repo_admin 仅关联仓库可写；固定分支仅作用于 `dependfix/auto-fix` 自有分支，默认分支保持非快进；
    平台尝试计数 fail-open；不改运行镜像 tag / digest 除非 D5 证明显式需要）。
- **不做什么**：不实现权限 / 交付 / 计数 / self-scan 修复；不改测试 / 门禁脚本；不展开下期 A（#331 P2 与英文翻译）；不改发布窗口延期项。
- **依赖**：用户 2026-12-17 方向与分期确认；已上收 backlog 远期 D1 / B2 / 平台侧同告警尝试计数 / engines 与 CI 门禁；M83.5 观察证据（2026-12-16 记录）；
  `platform-auth-users.md`；`pr-delivery-closure.md`；`platform-image-variants.md`；M82.6 engines 基线。
- **交付物**：1 commit / 3 files / 150-250 行。
- **风险与缓解**：四线契约范围膨胀 → 只冻结契约与决策，实现细节留各原子；与 M48 指纹语义冲突 → 设计稿显式列兼容 / 回滚矩阵；
  slim 决策与 self-scan 修复张力 → D5 先列诊断路径与边界，不预判实现。
- **执行记录（2026-12-17）**：`0b4063fe` 新增 `docs/design/governance/platform-permission-delivery-m83.md`（260 行），并登记治理索引 / en 设计镜像清单；冻结四线契约与 D1-D6：仓库级权限（`repo_admin` / `RepositoryAccess` 类级复合唯一索引、两处级联清理点、受控端点矩阵、敏感读端点保留 admin / org_admin 门槛、`canWrite` 视图字段）、固定分支单线（`dependfix/auto-fix` 与 `isDependfixBranch` 精确谓词、PR 正文指纹标记、三态去重与关闭重建边界、legacy 兼容）、平台尝试计数（`platformPrDelivery` / `retryFailed` 注入、PR 正文尝试标记、fail-open）、self-scan 诊断路径与修复边界、engines / CI 一致性门禁；明确不变量、回滚与验证矩阵。验证：`gates:docs` 23 项通过、`lint:md:check` 通过、`lint:check` 0 error / 9 存量 warning、`typecheck` 7 项目 Done。A 阶段 standard R1 Reject（B1 敏感读端点扩大面 / B2 端点方法与路径矛盾 + 4W/3S）→ 全收口（回填敏感读清单、精确路径、两处级联点、精确分支谓词、adminRoles 分离、404 / 403 顺序、canWrite 字段）→ R2 quick Pass（0 blocker / 0 warning；1 suggest 措辞已同批对齐）。

### M83.2 仓库级管理员与访问关联（P1 🛡️）

- **目标**：实现 `repo_admin` 角色与 `RepositoryAccess` 关联，支持 admin / org_admin 分配仓库管理员并让 repo_admin 仅对关联仓库执行写操作，
  补齐 UI 与四角色测试。
- **优先级**：P1（权限边界与多用户治理）。
- **范围**：新增 `apps/platform/server/entities/repository-access.ts`；`user.ts` / `database/index.ts`（实体注册与迁移接线，命名按 D1 输出）；
  `server/utils/guard.ts`（`Role` 扩展 + `requireRepoAccess` helper）；受控写端点（按 D1 矩阵，覆盖 `repos/[id]` / `repos/[id]/scan` /
  `repos/batch` / `repos/batch-scan` / `schedules*` 等）；新建仓库访问管理 API 或用户 / 仓库既有入口（D1 冻结）；
  `app/pages/users.vue` 角色选项 + `app/pages/repos` 权限配置 UI + `i18n/locales/{zh-CN,en-US}.json`；`platform-auth-users.md` /
  必要文档同步；单测 / e2e。
- **验收标准**：
  - AC1：实体与迁移：`RepositoryAccess` 含 `userId` / `repositoryId` / `createdAt`，类级复合唯一索引 `(userId, repositoryId)`
    （TypeORM 1.x 类级声明）；实体注册、迁移幂等（二次运行 / 既有库升级测试）、`check-contract-freeze` 的 db-tables 通过。
  - AC2：权限解析：`Role` 含 `repo_admin`；admin / org_admin 全量写通过，repo_admin 仅对 `RepositoryAccess` 命中的仓库写通过
    （未分配仓库 403，覆盖 D1 端点矩阵每个端点），viewer 写 403；用户管理可设置 `repo_admin`，仓库编辑入口可分配 / 撤销仓库管理员
    （只列 repo_admin 用户），repo_admin 前端对未分配仓库隐藏 / 禁用写操作。
  - AC3：测试与文档：单测覆盖 `requireRepoAccess`（assigned / unassigned / admin / org_admin / viewer）、删除用户与仓库级联清理；
    e2e 覆盖分配 → repo_admin 访问 → 撤销 403 与 UI 可见性；`platform typecheck` / `build` / `lint:check` / `lint:css:check` /
    `i18n:audit:missing` 通过；`platform-auth-users.md` 更新为四角色口径。
- **不做什么**：不新增多租户 / 多组织模型；不改凭据 / 用户 / API 密钥 / 组织设置的既有 admin / org_admin 门槛；不引入跨组织访问；
  不把读面按仓库过滤（保持组织内可读）。
- **依赖**：M83.1 D1；`guard.ts:8`；`platform-auth-users.md` §3.3 / §11；`users.vue`；migrations 与契约冻结 db-tables。
- **交付物**：2 commits（M83.2.1 数据模型与权限解析 9-10 files / 260-450 行；M83.2.2 端点 / UI / e2e / 文档 9-10 files / 240-400 行）；
  合计 18-20 files / 500-850 行。
- **风险与缓解**：写端点面广漏改 → D1 冻结端点矩阵 + 统一 helper + 四角色用例逐端点覆盖；better-auth admin 插件自定义角色
  `setRole` 兼容 → D 阶段先实测；SQLite 存量迁移 → 幂等与二次运行测试；UI 误伤 admin 自我保护 → 复用既有禁止自改角色 / 保护用例。

#### M83.2.1 数据模型与权限解析

- **目标**：新增 `RepositoryAccess` 实体与迁移、`Role` 扩展及 `requireRepoAccess` helper，并补实体 / guard 单测与契约冻结登记。
- **验收标准**：AC1 实体 / 迁移 / 唯一索引 / 级联清理；AC2 helper 四角色与 assigned / unassigned 分支；`check-contract-freeze` 通过。
- **交付物**：1 commit / 9-10 files / 260-450 行。
- **依赖**：M83.1 D1；现有 migrations / guard / user 实体。
- **执行记录（2026-12-17）**：按来源文件拆分两批提交（共 15 files / +536 行，每批 ≤10 files）：
  - `afdd1923`（5 files / +226）新增 `RepositoryAccess` 实体（类级复合唯一索引 `(user_id, repository_id)` + `repository_id` 索引）、`3800000000000-CreateRepositoryAccess` 迁移与幂等 / 索引列 / 复合唯一单测，注册实体与迁移并同步 `contract-freeze.md` db-tables。验证：迁移 + 注册 2 files / 10 passed、`check-contract-freeze` 11 项 OK、platform typecheck Done、lint 0 error；A 阶段 standard R1 Pass（warning 索引列断言已补 `PRAGMA index_info` 与同用户异仓库用例）。
  - `3b2e6dfa`（10 files / +310−13）Role 扩展 `repo_admin`；`requireRepoAccess`（admin / org_admin 放行、repo_admin 查关联、未关联 403 `REPO_ACCESS_DENIED`、viewer / 未知 403 `FORBIDDEN`）；`repo-access` 辅助（空值 fail-closed / 删除幂等）；`auth.ts` 本地四角色权限映射（`repo_admin` 空权限、插件 `adminRoles: ['admin']` 不变）与 `user.delete.after` 级联清理钩子；本地化错误码与双语词典。验证：定向 guard / repo-access / localized-error / auth-access 4 files / 68 passed、platform typecheck Done、`i18n:audit:missing` none、lint 0 error / 9 存量 warning；A 阶段 standard R1 Pass（warning 用户删除钩子 / 四角色配置测试已补；suggest 空值 guard 与 JSDoc 已收口）。
  - 已知边界：`repo_admin` 前端类型 / 用户下拉 / 端点接线在 M83.2.2；用户删除钩子仅经单测验证清理调用，未做真实 `remove-user` 端到端。

#### M83.2.2 端点 / UI / e2e / 文档

- **目标**：按 D1 端点矩阵接入写权限守卫，补仓库管理员分配 UI、用户角色选项、i18n、e2e 与文档同步。
- **验收标准**：AC2 / AC3；受控端点逐项 assigned 2xx / unassigned 403；repo_admin 角色分配与撤销 e2e；平台门禁全绿。
- **交付物**：1 commit / 9-10 files / 240-400 行。
- **依赖**：M83.2.1；`users.vue` / `repos` 表单；i18n 与 e2e。
- **执行记录（2026-12-17）**：按端点 / 界面 / 文档拆分 5 批提交（共 46 files / +1546−108；每批 ≤10 files）：
  - `40a5e2c8`（10 files / +437−23）：新增 `GET/PUT /api/repos/[id]/access`（仅列 `repo_admin` 用户 / 校验角色 / 事务差集）；仓库列表 / 详情 `canWrite` 与视图脱敏；PUT/DELETE 接线 `requireRepoAccess`（事务内清理授权行）；`user.update.after` 角色离开 `repo_admin` 清理；`user.delete.after` 级联与 `repo-access` 辅助。审计 standard R1 Pass（W：删除事务、测试断言、角色降级清零 → 修复）→ R2 quick Pass。
  - `41450044`（7 files / +137−24）：`scan` / `ai-config` 接线 `requireRepoAccess`；`batch-scan` 对 repo_admin 要求全部请求仓库关联且角色缺失 fail-closed；`requireRole` 返回可选 session；未关联 / 批量负例测试。审计 standard R1 Pass（W：session fail-closed、同组织未关联负例、JSDoc → 修复）→ R2 quick Pass。
  - `d6b56954`（6 files / +89−18）：PR Check ack / retry 与运行重试接入 `repo_admin` + `requireRepoAccess`，检查顺序角色 → 404 → 组织 → 关联；独立 seed 不落库与 404 先于校验断言。审计 standard R1 Pass（W：JSDoc、测试独立性 → 修复）→ R2 quick Pass。
  - `c5d9c5e3`（10 files / +331−25）：`platform.ts` Role 四角色 / `RepoView.canWrite`；用户管理角色选项；仓库编辑弹窗仓库管理员多选（请求序号 / 加载成功才保存 / 变更加判断 / 保存中禁用）；仓库列表写操作与导入 / 添加 / 批量入口收敛；i18n 中英同步；`platform-auth-users.md` 四角色口径 + 设计稿第三处清理点；新增 `repo-admin.e2e.test.ts`（UI 多选分配、写边界 403、按钮禁用、编辑隐藏分配区、旧会话撤销 403）。审计 standard R1 Reject（2B：孤立编号 / 授权加载失败清空；6W + 3S）→ 全收口 → R2 quick Pass。
  - `edfe9013`（4 files / +13−6）：导航拆分 `canAccessAdmin` / `canManageAdminSettings`（repo_admin 不显示无权设置入口）；`ROLE_RANK` 排序断言与 unit fixture 必填 `canWrite`。纳入界面分区 R2 复审。
  - 验证：platform typecheck Done；platform build 通过（46.1s）；定向单测 11 文件 135 passed（复审修复后复跑 4+3 文件 36/23 passed）；e2e `repo-admin.e2e.test.ts` 1 passed（5.1s）；`gates:docs` 23 项；`i18n:audit:missing` none；`lint:md:check` / `lint:css:check` 通过；`lint:check` 0 error / 9 存量 warning。
  - 已知边界：真实 `remove-user` / `set-role` HTTP 级联仅单测 + 静态核对；授权加载失败 / 竞态分支无自动化用例（suggest）；`/pr-checks` 页对 repo_admin 仍显示写按钮由服务端 403 兜底。

### M83.3 固定分支单线交付（P2 🚀）

- **目标**：把自动修复分支从按指纹派生收敛为固定单线 `dependfix/auto-fix`（D2 口径），同一仓库单线复用 PR 并兼容旧指纹分支，
  保持指纹去重、force-with-lease 与尝试计数正确。
- **优先级**：P2（交付链路与 PR 噪声治理）。
- **范围**：`pr-creator.ts`（分支常量 / 指纹提取 / PR 过滤去重）、`attempt-history.ts`（关闭 PR 前缀过滤）、`engine/src/app/index.ts`
  （fix-and-pr 分支 / PR 正文标记 / 更新）、`platform-delivery.ts`（plan / branchName / PR 更新）、
  `container-executor.ts`（错误 runUrl 兜底 / 分支清理）、`pr-feedback/branch-cleanup.ts`（前缀兼容）；单测 / e2e；
  `pr-delivery-closure.md` 等设计 / 指南同步。
- **验收标准**：
  - AC1：引擎与平台新建修复分支均为固定 `dependfix/auto-fix`（同仓一条）；PR 正文头扫描 / 写入内容指纹标记，同指纹命中 open PR 复用、
    内容变化按 D2 原地更新（或 D2 确认的关闭 / 重建路径）且不再累积 supersede 旧分支；旧 `dependfix/auto-fix-<fp8>` 分支识别为 legacy 并按 D4 收敛。
  - AC2：固定分支 push 仅对此自有分支使用 `--force-with-lease`（默认分支 / 非自有分支保持非快进）；关闭 / 失败 PR 的索引、分支清理与
    `dependfix/auto-fix` 前缀匹配覆盖固定分支与 legacy，无意外删除默认分支或其他分支风险。
  - AC3：单测 / 集成测试覆盖同指纹复用、异指纹更新、legacy 分支兼容、force-with-lease、PR 正文指纹标记解析失败 fail-open；
    `pnpm --filter @dependfix/engine test`、定向 platform 测试、`pnpm typecheck` / `lint:check` / `build` 通过；文档口径同步。
- **不做什么**：不改变 `dependfix/auto-fix` 之外的默认分支 push 语义；不改 PR 标题 / CI 等待 / 归因 / 自动合并契约；不新增持久表；
  不回溯清理目标仓库历史分支。
- **依赖**：M83.1 D2 / D4；`pr-creator.ts:84,143,166`；`index.ts:496` 交付链；`platform-delivery.ts`；`container-executor.ts:447-457`；
  M48 / M67 设计口径；尝试计数（M83.4 紧随其后）。
- **交付物**：2 commits（M83.3.1 引擎固定分支 / 指纹标记 / 去重 / 测试 8-10 files / 260-450 行；M83.3.2 平台接入 / 兼容 / 测试 / 文档
  6-8 files / 140-300 行）；合计 14-18 files / 400-750 行。
- **风险与缓解**：固定分支 PR 关闭 / 重建语义依赖 GitHub → D2 先冻结并用契约测试 / 真实 API 核对；legacy 前缀误伤 → 独立 helper + legacy 用例；
  引擎 / 平台双侧漂移 → 共用常量与纯函数 + 双侧测试；尝试计数关闭 PR 前缀过滤需兼容固定分支与 legacy → M83.4 同批回归。

#### M83.3.1 引擎固定分支与指纹标记

- **目标**：引擎侧实现固定分支 `dependfix/auto-fix`、PR 正文指纹标记读写与同指纹复用 / 异指纹更新，兼容 legacy 指纹分支。
- **验收标准**：AC1 / AC2 / AC3 引擎侧：固定分支名 / PR 正文标记解析、复用 / 更新、legacy `dependfix/auto-fix-<fp8>` 兼容、force-with-lease 仅限自有前缀；engine 定向单测与 `typecheck` / `lint:check` / `build` 通过。
- **交付物**：1 commit / 8-10 files / 260-450 行。
- **依赖**：M83.1 D2 / D4；`pr-creator.ts:84,143,166`；`attempt-history.ts:14,86`；`index.ts:496`。
- **执行记录（2026-12-17）**：按核心实现与补测拆两批提交（共 14 files / +593−173）：
  - `a7900f81`（10 files / +496−166）：新增 `fix-branch-plan.ts`（`DEPENDFIX_FIXED_BRANCH` / `isDependfixBranch` / 指纹标记解析 / 三态 plan / `updatePullRequest`）；`pr-creator.ts` 固定分支 + 指纹标记写入、`listDependfixBranches` 精确谓词、lease 仅自有分支；`attempt-history.ts` 固定分支与 legacy 纳入；`app/index.ts` 固定分支与 update 路径、`closeSupersededPRs` 传 `keepBranchRef` 保护共享固定分支；`repo-alerts.ts` 迁出仓库解析控制行数；受影响测试同步并补 skip/update/负例。审计 deep R1 Reject（B1 列表前缀过宽 / B2 缺 engine build 证据，W1 缺边界测试 / W2 共享分支误删 / W3 注释 / S1 legacy 显式 null 回退）→ 修复后 R2 quick Pass。
  - `31969273`（4 files / +97−7）：`fix-fingerprint.test.ts` 标记往返 / 非法输入 / 写入校验；`attempt-history.test.ts` 固定分支入选与近似前缀排除；`pr-creator-push-lease.test.ts` 固定分支 lease 与 `dependfix/auto-fix-custom` 拒绝；`branch-cleanup.test.ts` 共享固定分支保留。
  - 验证：`pnpm --filter @dependfix/engine build` exit 0（dist 含 `DEPENDFIX_FIXED_BRANCH` / `isDependfixBranch` / `updatePullRequest`）；engine typecheck exit 0；engine 全量 148 files / 2275 passed / 1 skipped；14 文件 `eslint --max-warnings 0` exit 0；`check-orphan-ids` 0 命中；平台 typecheck Done / build 通过（1m05s）。
  - 已知边界：真实 GitHub API 关闭后重建 / 422 / `pulls.update` 行为仅 mock 单测验证（设计已登记残余）。

#### M83.3.2 平台接入与 legacy 兼容

- **目标**：平台交付计划与容器执行器接入固定分支、PR 正文指纹标记与 legacy 处理，并同步设计 / 指南口径。
- **验收标准**：AC1 / AC2 / AC3 平台侧：`planFixAndPrDelivery` / `deliverFixAndPr` 分支与 PR 更新、错误 runUrl 兜底、分支清理前缀兼容与 legacy 用例；定向 platform 测试与 `typecheck` / `lint:check` / `build` 通过。
- **交付物**：1 commit / 6-8 files / 140-300 行。
- **依赖**：M83.3.1；`platform-delivery.ts`；`container-executor.ts:447-457`；`branch-cleanup.ts`。
- **执行记录（2026-12-17）**：按代码测试与设计文档拆两批提交（共 11 files / +396−80）：
  - `34e26e8b`（8 files / +384−73）：`platform-delivery.ts` plan 固定分支 + 三态（skip / update 原地 `updatePullRequest` / create）、`closeSuperseded()` 统一 best-effort 关闭（skip 也关闭并存异指纹旧 PR、保留共享分支）、push lease 改 `isDependfixBranch`、更新失败文案去重、`updated` 标记；`container-executor.ts` runUrl 兜底固定分支、update 不计 draft carrier；`pr-feedback/branch-cleanup.ts` 与 `sandbox-delivery-cleanup.ts` 改精确谓词；对应测试补 update / skip supersede / 固定 lease 正负例 / 近似前缀 / 更新草稿断言。
  - `670b6ace`（3 files / +12−7）：`pr-delivery-closure.md`、`pr-feedback-loop.md`、`ai-delivery-protocols.md` 同步固定分支单线、skip 关闭旧 PR、精确清理谓词与尝试计数边界。
  - 验证：平台定向 4 files（platform-delivery / container-executor / pr-feedback service / sandbox-delivery-cleanup）124 passed；platform typecheck Done；platform build 通过；改动文件 eslint `--max-warnings 0` exit 0；`gates:docs` 23 项通过。
  - 已知边界：真实 GitHub API update / 关闭 PR / 删分支契约仅 mock 单测覆盖（设计登记残余）；平台侧尝试标记读写留待 M83.4。

### M83.4 平台侧同告警尝试计数（P2 🛠️）

- **目标**：让平台交付链路读写同告警尝试标记，平台创建的未合并已关闭修复 PR 消耗尝试额度并在达到上限后按 CLI / Action 口径跳过。
- **优先级**：P2（交付结果口径一致性）。
- **范围**：`packages/engine/src/app/repeated-failure.ts`（平台交付启用条件）、`packages/engine/src/app/index.ts`（平台 `deliveryOwner` 路径设置
  `attemptRepo`）、`packages/engine/src/github/fix-fingerprint.ts` / `attempt-history.ts`（按 D3 导出 / 适配，如需）、
  `apps/platform/server/services/executor/container-executor.ts`（平台模式透传 / 强重试入口）、
  `apps/platform/server/services/executor/platform-delivery.ts`（PR 正文尝试标记，`generatePRBody` 传参）、
  `platform-delivery.test.ts` / `container-executor.test.ts` / 新 e2e / `docs/design/governance/pr-delivery-closure.md`（平台侧口径更新）。
- **验收标准**：
  - AC1：平台将创建 PR 的运行（`deliveryOwner='platform'` 且模式允许 PR）启用引擎尝试判定并设置 `attemptRepo` 为首个仓库；
    report-only / 不建 PR 的运行不启用，不产生误跳过。
  - AC2：平台交付创建 / 更新 PR 时 PR 正文头写入每条参与告警的尝试标记（`key` / `n` / `fp` / `failed` 口径与引擎一致）；
    读取最近已关闭未合并 PR 的同键计数（fail-open），第 3 次同键尝试跳过并落 `alertsSkippedByReason['repeated-failure']`；
    强制重试入口按 D3 明确且不改变尝试上限。
  - AC3：测试覆盖平台模式标记写入、关闭 PR 计数、达到上限跳过、fail-open、report-only / fix 模式不启用与强重试；
    定向 engine / platform 测试、`typecheck` / `lint:check` / `build` 通过；平台文档口径同步。
- **不做什么**：不新建持久计数表；不改尝试上限（2 次已关闭 / 第 3 次跳过）；不改 Code Scanning / Code Quality 不参与计数口径；
  不新增平台 UI（报告 / PR 承载）。
- **依赖**：M83.1 D3 / D4；M83.3 固定分支与指纹标记；`repeated-failure.ts:95-100`；`index.ts:496`；`platform-delivery.ts` `generatePRBody` 调用；
  `fix-fingerprint.ts` / `attempt-history.ts`；`pr-delivery-closure.md §6`。
- **交付物**：2 commits（M83.4.1 引擎平台模式启用与测试 4-6 files / 100-200 行；M83.4.2 平台 PR 正文标记 / 重试入口 / 测试与文档
  4-6 files / 120-220 行）；合计 8-12 files / 220-420 行。
- **风险与缓解**：平台强制 `mode: 'fix'` 下误启用导致 report-only / 无 PR 路径被跳过 → 以 `deliveryOwner` + 是否创建 PR 为显式条件并加负例；
  PR 正文标记被人工改写 → 沿用 fail-open（只少计不多跳过）；多仓 `attemptRepo` 语义一致 → 复用引擎既有首个仓库口径并测试。

#### M83.4.1 引擎平台模式尝试判定

- **目标**：引擎在平台交付路径（`deliveryOwner='platform'` 且将创建 PR）启用 `attemptRepo` 与同告警尝试判定，report-only / fix 模式不启用。
- **验收标准**：AC1 / AC3 引擎侧：平台模式判定启用、首个仓库 `attemptRepo` 与 report-only / 不建 PR 负例；engine 定向单测与 `typecheck` / `lint:check` / `build` 通过。
- **交付物**：1 commit / 4-6 files / 100-200 行。
- **依赖**：M83.1 D3；M83.3.1；`repeated-failure.ts:95-100`；`index.ts:496`。
- **执行记录（2026-12-17）**：`a2597703`（8 files / +206−10）：`RuntimeConfig` 新增内部字段 `platformPrDelivery`（无 CLI / env 通道）并同步 `contract-freeze.md`；`isRepeatedFailureTrackingEnabled` 在 `mode='fix' + deliveryOwner='platform' + platformPrDelivery` 时启用；`executeFixMode` 置 `attemptRepo=repositories[0]`；补平台启用 / report-only / 仅 fix / 缺 deliveryOwner 负例、平台第 3 次跳过与强制重试、平台双仓仅首仓计数、env 无通道断言；注释同步平台口径。验证：定向 3 files / 106 passed；engine typecheck exit 0；改动文件 eslint 通过；`check:contract-freeze` 11 项 OK。审计 standard R1 Pass（2 warning 守卫负例 / 双仓用例 + 2 suggest 注释 / env 断言 → 全收口）→ R2 quick Pass。

#### M83.4.2 平台尝试标记写入与重试入口

- **目标**：平台交付在 PR 正文写入同告警尝试标记、读取关闭 PR 计数并接入强制重试入口，同步文档口径。
- **验收标准**：AC2 / AC3 平台侧：PR 正文标记与关闭 PR 计数（fail-open）、达到上限跳过、强重试入口与负例；定向 platform 测试与 `typecheck` / `lint:check` / `build` 通过。
- **交付物**：1 commit / 4-6 files / 120-220 行。
- **依赖**：M83.4.1；M83.3.2；`platform-delivery.ts`；`pr-delivery-closure.md §6`。
- **执行记录（2026-12-17）**：按交付标记、扫描透传、文档拆三批提交（共 13 files / +162−7）：
  - `bdd968b1`（4 files / +68−3）：容器执行器传 `platformPrDelivery: needsPr` 与 `retryFailed`；`platform-delivery.ts` 用 `collectAttemptMarkers(result.attemptTracking, result.actions)` 写入 PR 正文第三参（固定分支指纹仍第四参）；测试覆盖标记写入（跳过排除）与配置透传。
  - `d7591377`（8 files / +91−2）：`ScanRequest` / `scanRequestSchema` / `batchScanSchema` 增 `retryFailed`，手动单仓与批量扫描透传到编排 `ctx.config`；容器与沙箱执行器注入（沙箱仅 `fix-and-pr` 追加 `--retry-failed`，新增独立测试文件避免新增 max-lines 存量 warning 增量）；schema / 批量 / 沙箱负例测试。
  - `6d9d019f`（1 file / +3−2）：`pr-delivery-closure.md` 同步平台尝试标记、强制重试与 `skip` 不刷新标记的 fail-open 边界。
  - 验证：平台定向 8 files / 238 passed（复审修复后 2 files / 10 passed）；platform typecheck Done；platform build Complete（1m11s）；改动文件 eslint 通过；`lint:check` 0 error / 9 存量 warning；`gates:docs` 23 项；`check-orphan-ids` 0 命中。审计 standard R1 Pass（3 suggest：批量透传断言 / 沙箱收紧负例 / skip 边界文档 → 全收口）→ R2 quick Pass。
  - 已知边界：真实 GitHub API 尝试标记往返仍为 mock 单测覆盖（发布前手工核验残余）；平台 `skip` 复用既有 open PR 不刷新标记（fail-open 已登记）。

### M83.5 自扫描基线红排查与修复（P1 🛠️）

- **目标**：定位平台 self-scan 在 `pnpm install --frozen-lockfile` 中 `better-sqlite3@13.2.0` 原生构建失败（`gyp ERR! node -v v26.15.0`）
  的根因，按 D5 边界修复并取得可复算诊断 / 回归证据，恢复 dogfood 基线红观察告警的可解释性。
- **优先级**：P1（自扫描基线红 / 平台执行环境可用性）。
- **范围**：首步最小诊断（self-scan run `689eee0e1100175a` 及前 5 次日志、26.15.0-alpine / slim / full 容器探针、本地 pnpm install 对照）；
  按诊断结论修改面限定为 `apps/platform/Dockerfile` / `apps/platform/docker/*` / 依赖声明与 lockfile（仅 D5 证明显式需要）/
  平台 self-scan 仓库执行配置或文档（`platform-image-variants.md` / `deployment.md` 对应节）；新增诊断 / 回归测试或脚本（如适用）；
  backlog / 运行文档口径同步（如 D5 确认为环境差异需保留观察，则登记有证据的残余）。
- **观察证据（迁自 backlog，2026-12-17）**：① 2026-12-05 Security Auto Fix run `47481256033` 失败于 `pnpm test` baseline（exit 1）
  并跳过 PR（同 sha push CI 全绿，前序 schedule run `47328973216` 成功）。② 2026-12-14 self-scan run `689c5ae02a001437`
  （buildCommit `9f6bdca5`）`alertsFound=0` / `verificationsFailed=1`，失败命令 `pnpm install --frozen-lockfile`
  （pre-existing failure / stopped at install，4 gates not run），2026-12-09 至 13 连续 5 次同形态，本地 exit 0。③ 2026-12-16 最新 self-scan run
  `689eee0e1100175a`（buildCommit `9437ebd8`）同形态，明细落在 `better-sqlite3@13.2.0` 原生安装（`gyp ERR! node -v v26.15.0` /
  `node-gyp -v v12.4.0` / `not ok`），本地 exit 0（Node v26.13.1 / pnpm 11.17.0），2026-12-11 至 15 连续 5 次同形态。
- **验收标准**：
  - AC1：交付可复算根因结论（命令 / 镜像 tag / 日志关键行 / 对照结果），明确属于 slim 缺编译链、Node 26.15.0 下 better-sqlite3
    prebuild / 源码兼容、依赖版本还是 self-scan 配置路径之一；不得以「平台环境差异」笼统带过。
  - AC2：修复在最小复现中生效（容器内 / 仓库安装步骤从失败变为成功，或按 D5 选定保持 slim 的配置修复使 self-scan 走可用路径），
    并补对应单测 / 脚本或可复算证据；不回归 slim 工具链断言、镜像安全基线与引擎安装诊断。
  - AC3：`lint:check` / `typecheck` / 定向测试 / `gates:docs`（涉及文档时）通过；平台 self-scan 下一次回执若尚未到达，
    登记「待平台 run 回执」残余并保留观察，不提前声称已绿；`platform-image-variants.md` 等文档口径同步。
- **不做什么**：不在未取证前改默认镜像变体 / 工具链 / 基础镜像 tag / digest；不把 `better-sqlite3` 降级到 Node 26 不兼容版本
  （12.2.0 及更早已证实源码编译失败）；不通过 `--ignore-scripts` 或跳过验证链绕过基线红；不修改无关依赖。
- **依赖**：M83.1 D5；上列观察证据（2026-12-05 / 12-14 / 12-16 三次记录）；
  `Dockerfile:31,123`；`platform-image-variants.md` §5 A/B；`better-sqlite3@13.2.0`（`package.json:52`）；`pnpm-lock.yaml`。
- **交付物**：2 commits（诊断取证与最小复现 / 文档记录 2-4 files / 50-150 行；修复与测试 / 回归证据 2-6 files / 70-200 行）；
  合计 4-10 files / 120-350 行。
- **风险与缓解**：根因未证实 → 先最小诊断再改，禁止无证改镜像；slim 体积 / 安全基线回退 → 不改默认 slim，必要时用 self-scan / full 路径；
  平台 run 回执延迟 → 先本地容器 + 单测取证，未回执前保留残余，不声称已绿。
- **执行记录（2026-12-17）**：根因归类 A（slim 缺编译链）叠加 `allowBuilds.better-sqlite3: true` 构建授权误配；按配置修复 + 文档/注释拆两批提交（共 7 files / +93−7）：
  - 诊断证据：无编译链 Node 26.15.0 容器（`caomeiyouren/alpine-nodejs@sha256:4da10…`）+ pnpm 11.18.0 最小复现：`allowBuilds.better-sqlite3: true` → `gyp ERR! find Python …` / `node-gyp -v v12.4.0` / `not ok`（与 self-scan run `689eee0e1100175a` 同形）；改为 `false` 后同容器安装 exit 0、prebuild 就位、`select 1 as x` 返回 `{ x: 1 }`。`better-sqlite3@13.2.0` 为 `gypfile: false` + 全平台 prebuild；排除 Node 26.15.0 不兼容（失败停在 find Python）。
  - `05de4194`（2 files / +33−1）：`pnpm-workspace.yaml` 将 `allowBuilds.better-sqlite3` 改为 `false`；新增 `scripts/check-better-sqlite3-allow-builds.test.mjs`（yaml 解析断言 allowBuilds false + 已安装包 13.x gypfile false）。
  - `7747d3a0`（5 files / +60−6）：`platform-image-variants.md` 新增 §5.1 排查记录（最小复现命令 / 根因 / 修复 / 验证 / 边界）；部署指南中英同步 allowBuilds 提示并锚到 §5.1；`Dockerfile` 与 `docker.yml` 注释改 prebuild 口径。
  - 验证：定向测试 2 passed；`pnpm install --frozen-lockfile` exit 0；`gates:docs` 23 项通过；改动文件 eslint 通过；`lint:check` 0 error / 9 存量 warning；`check-orphan-ids` 0 命中。审计 standard R1 Pass（W01 en-US 同步 / W02 Node 版本证据措辞 / W03 digest 等价说明 / W04 注释过期，S01-S02 → 全收口）→ R2 quick Pass（W05 en-US 链接文字措辞 → 修复）。
  - 残余：平台下一次 self-scan 回执未到达（待平台 run 回执后确认转绿）；未改 slim / 镜像 tag digest / better-sqlite3 版本。

### M83.6 engines 与 CI 运行时一致性门禁（P3 🧪）

- **目标**：新增单测断言 `semver.satisfies(process.versions.node, rootEngines)` 并校验 6 个 package.json engines 一致，
  防止 `node-version: lts/*` 与 engines 基线漂移。
- **优先级**：P3（门禁补强；M82.6 engines 下限调整已触发候选）。
- **范围**：根 scripts / 测试（新增或扩展现有 node 版本相关测试，如 `apps/platform/docker/check-node-version.test.mjs` 或 `scripts/`
  下 node engines 检查测试，最终文件由 D6 冻结）；`package.json` / `packages/*/package.json` / `apps/platform/package.json` engines 读取断言；
  必要时 `.github/workflows/test.yml` 注释或 `node-version` 对齐（D6 决定）；`docs/design/governance/platform-image-variants.md` 或相关规范指针（如需要）。
- **验收标准**：
  - AC1：测试读取根 `package.json` engines 并用 `semver.satisfies(process.versions.node, rootEngines)` 断言当前 Node 满足；
    同时断言 6 个含 engines 的 package.json 值一致；负例（篡改版本 / 不满足）按条件失败，不以硬编码当前版本号代替。
  - AC2：`pnpm test` 相关文件与 `Test` workflow 的 Node 版本配置下该断言通过；若 `lts/*` 不满足 engines，则 D6 钉可达基线版本并留证，不放宽断言。
  - AC3：`lint:check` / `typecheck` 通过；不新增多架构 / 多版本 Node matrix（除非 D6 显式变更并登记容量）；文档口径同步（如涉及）。
- **不做什么**：不改变 `engines.node` 基线值（M82.6 已定稿）；不新增 22 / 24 / 26 多线 CI matrix；不改运行镜像 Dockerfile；
  不重复实现 `check-node-version.mjs` 的发布线判定（只做 engines 声明一致性断言）。
- **依赖**：M83.1 D6；根 `package.json:9-10` 与 6 package.json engines；`.github/workflows/*.yml` `node-version: lts/*`；
  M82.6 `check-node-version.mjs` / 单测。
- **交付物**：1 commit / 2-4 files / 30-80 行。
- **风险与缓解**：`lts/*` 随日期漂移导致断言偶然红 → 断言用 semver 范围并对失败输出可读说明；
  误把运行镜像检查重复写入 → 只断言声明面，镜像仍由 `check-node-version --min-line=26` 负责。
- **执行记录（2026-12-17）**：`85b4b98a`（3 files / +134）：新增 `scripts/check-node-engines.test.mjs`（6 个 package.json engines 一致 + `semver.satisfies` 当前 Node；三 helper 拆分与三类负例，不硬编码版本）；根 `package.json` 增 `devDependencies.semver ^7.8.6`，`pnpm-lock.yaml` 仅同步 root importer 三行。验证：Node v26.15.0 定向测试 4 passed；宿主 26.13.1 按预期失败；`pnpm install --frozen-lockfile` exit 0；`pnpm run typecheck` 7 项目 Done；eslint / `lint:check` 0 error / 9 存量 warning；`check:contract-freeze` 11 项 OK；`check-orphan-ids` 0 命中。审计 standard R1 Pass（W01 头注释 / S01 重复错误 → 全收口）→ R2 quick Pass。
  - CI 实测（`379688ad`）：`lts/*` = 26.13.1 低于基线，Test / Docker QA 按预期失败；按 D6 钉 workflows 与 `action.yml` 到 26.15.0（`7f76c4a7` / `450d28ee`），并将 M83.2 提示文案变更影响的视觉基线重建（`bdc7bca7`）；todo 收敛 `f19df300` / `dd51c0e9`。推送 `dd51c0e9` 后 Test / Visual / Coverage / E2E / Pages / CodeQL / Docker 全绿（Pages 旧 run 外部 500 已随重跑恢复）。宿主 nvm 当前 Node 26.13.1 低于基线，本地复验使用下载的 Node 26.15.0 二进制。
