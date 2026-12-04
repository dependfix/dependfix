# M73 运行面残余与凭据体验收口（2026-12-03 规划 / 2026-12-04 归档）

> **归档**：2026-12-04（阶段正文自 `todo.md` 迁出；改写限于：1 处相对链接按新目录重算（`../design` → `../../design`）；进度总览的提交 / 审计 / 容量列已在执行收口 commit 回填，本批未改正文）。
>
> **阶段定位**：收敛 M48.2 / M48.4 与 M72.1 / M72.2 留下的五处运行面残余——CI 独有脚本只镜像单一形态、白名单内预存改动与修复改动不可区分、overrides 生命周期无 Action 入口且 kept 误显示为成功、API 密钥到期提醒逐 key 发送且 HTML 未转义、轮换页不暴露 TTL / 宽限期；用户 2026-12-03 决策方案 A（运行面残余收口），从 backlog 上收 2 条并承接 M72 阶段残余 3 条。
>
> **收口结论**：M73.1 / M73.2 / M73.3 / M73.4 / M73.5 五原子全部闭环，审计终态全部 Pass（M73.1 R1 Reject → R2 Pass、M73.2 R1 Reject → R3 Pass、M73.3 quick R1 → R2 Pass、M73.4 R1 → R2 Pass、M73.5 R1 Reject → R2 Pass）；推送 `d8148e0d` 后 Test / CodeQL ×2 / VitePress / Docker / TODO-to-Issue 六个 workflow 全绿。逐原子提交、容量与审计见下表；批次窗口与门禁读数见 [archive-log.md](archive-log.md) 的 2026-12-04 登记。
>
> **残余**：M73.1 仅接受包名 / `./` 路径两种 selector，非仓库根 `working-directory` 的镜像片段整体跳过；M73.2 快照逐文件取内容哈希（大型未跟踪树有启动开销），不可读与缺失共用哨兵（后续 `git add` 兜底），运行中产生的未声明改动只保留单位级用例；M73.4 测试的 subject 断言依赖默认 zh-CN locale；M73.5 轮换弹窗无视觉基线、输入 hint 未挂 `aria-describedby`、viewer 用例未断言无「轮换」按钮。

## 当前阶段：M73 运行面残余与凭据体验收口（2026-12-03 规划）

> **目标**：把 M48.2 / M48.4 与 M72.1 / M72.2 留下的五处运行面残余收敛——CI 独有脚本只镜像单一形态、白名单内预存改动与修复改动不可区分、overrides 生命周期无 Action 入口且 kept 状态误显示为成功、API 密钥到期提醒逐 key 发送且 HTML 未转义、轮换页不暴露 TTL / 宽限期。
>
> **来源**：用户 2026-12-03 决策「方案 A：运行面残余收口」。从 backlog 上收 2 条候选（镜像脚本只覆盖根 scripts 单一形态；白名单内运行前未提交改动的归属），并从 M72.1 / M72.2 的「阶段残余」上收 3 条（Action 入口与 kept 状态 / 到期提醒合并与转义 / 轮换页 TTL 与宽限期）。发布窗口两项仍受 2026-12-05 窗口阻塞，Axiom 受外部账号阻塞，en-US 全量镜像与 major tag 维持候选池；均不纳入本阶段。
>
> **§3.4 交叉核验（三重核验 + 决策前提 / backlog 同步两项补充，2026-12-03 实测）**：
> ① 归档扫描：`rg -l "镜像脚本只覆盖|预存改动|override-lifecycle|到期提醒|轮换.*宽限" docs/plan/archive/ docs/plan/todo-archive.md` 命中 M48 / M66 / M72 分片与 `archive-log.md`，逐条为历史边界 / 残余登记，无五条原子闭环；
> ② `git log --all --grep`：`镜像脚本` 仅命中 M48.2 基线 `7ae4b57a` / `57a7ac76`，无多形态实现；`预存改动` / `override-lifecycle` / `到期提醒` 无实现提交；
> ③ 代码 anchor：`packages/engine/src/github/ci-alignment.ts:436` 的 `parseMirrorScript` 只接受 `plain` 单一形态；`packages/engine/src/github/commit-scope.ts:74` 的 `ROOT_WHITELIST` 未区分运行前改动；`action.yml:119` 有 `mirror-ci-scripts`、无 `override-lifecycle`；`apps/platform/server/services/api-key-expiry.ts` 逐 key 发送且 `buildMail` 直接插值名称；`apps/platform/app/pages/api-keys.vue:169` 轮换请求体为空 `{}`；
> ④ 决策前提：D1（M73.1）支持形态与 env / 递归披露边界；D2（M73.2）预存改动与修复同文件冲突的 fail-closed 语义；D3（M73.3）kept 状态展示形态；D4（M73.4）合并邮件格式与 locale；D5（M73.5）TTL / 宽限期 UI 形态；
> ⑤ backlog 同步：上收候选 2 条（候选评估中 5 → 3），M72 残余摘除 3 条（保留 `parent>child` 建图边界与真实仓库整批回滚观察）；无新增候选、无阶段编号外溢。
>
> **容量基线（逐原子交付物求和，规划轮估算；执行期以 `git diff --shortstat` 校准）**：9-13 commits / **26-38 files** / 990-1,740 行。逐原子 files 求和：M73.1 6-8 + M73.2 5-8 + M73.3 5-6 + M73.4 4-6 + M73.5 6-10。**类型（按主类型计数）**：🛠️2（M73.1 / M73.3）+ 🛡️2（M73.2 / M73.4）+ 🎨1（M73.5）；独立 🧪 / 📚 缺口显式登记（候选池无 test / docs 类候选；各原子自带定向用例与文档回填）。
>
> **用户可达性判定（规划规范 §2.6）**：M73.1 为 API-only ①（CLI / Action 执行链消费；`mirrored` / `mirrorSkipped` 与报告即交付面）；M73.2 为 API-only ②（PR / commit 正确性，警告与提交失败类别承载）；M73.3 为 API-only ③（Action input + 报告状态即交付形态）；M73.4 为 API-only ②（邮件通知通道）；M73.5 为 UI（API 密钥页轮换弹窗与列表状态）。
>
> **执行顺序**：M73.1（解析面，先收敛假绿）→ M73.2（提交面，防混入）→ M73.3（Action / 报告）→ M73.4（通知）→ M73.5（UI，最后避免视觉基线反复重建）。
>
> **D 阶段决策点**（条目已给默认值，D 阶段确认或调整并留痕）：D1（M73.1）支持 `--filter` / corepack 两形态，env 前缀与递归仍明确披露不执行；D2（M73.2）预存改动与修复同文件冲突默认中止提交（fail-closed）；D3（M73.3）kept 用独立文本状态而非成功图标；D4（M73.4）同一管理员一次列表合并一封；D5（M73.5）TTL 预设 + 宽限期 0-30 数字输入。
>
> **前置 / 风险**：M73.1 放宽执行形态可能扩大执行面 → 只允许包管理器脚本形态、保留首失败 / 超时 / 取消 / 上限；M73.2 整文件排除可能丢失修复 → 同文件冲突 fail-closed 并披露；M73.3 Action 新 input 影响契约清单 → 同步 contract-freeze 与 quick-start；M73.4 合并邮件可能漏发部分 key → 逐 key CAS claim 保留；M73.5 UI 改动触视觉基线 → 最后执行并复查。

### 进度总览

| 大条目 | 小条目 | 状态 | 提交 | 审计 | 容量 |
|:--|:--|:--|:--|:--|:--|
| M73.1 CI 镜像脚本多形态支持 | — | ✅ 已闭环 | `60b382ce` | standard R1 Reject → R2 Pass | 实际 1 commit / 14 files / +918 −462 行（含模块提取） |
| M73.2 白名单内预存改动归属 | — | ✅ 已闭环 | `32730040` | standard R1 Reject → R3 Pass | 实际 1 commit / 15 files / +493 −56 行 |
| M73.3 overrides 生命周期 Action 入口与 kept 状态 | — | ✅ 已闭环 | `0bce0bd9` | quick R1 Pass → R2 Pass | 实际 1 commit / 9 files / +59 −5 行 |
| M73.4 API 密钥到期提醒合并与 HTML 转义 | — | ✅ 已闭环 | `0cd37058` | standard R1 Pass → R2 Pass | 实际 1 commit / 3 files / +160 −38 行 |
| M73.5 API 密钥页轮换参数与状态展示 | — | ✅ 已闭环 | `b420855b` | standard R1 Reject → R2 Pass | 实际 1 commit / 5 files / +167 −17 行 |

> 状态 / 提交 / 审计由执行与归档批次回填（M73 五原子已于 2026-12-04 闭环并随本批归档）；`提交` 列填该条目自身全链 commit 区间与数量（含 docs 登记与审计返工），`审计` 列填 Review Gate 终态结论。

### M73.1 CI 镜像脚本多形态支持（P2 🛠️）

- **目标**：让 `--mirror-ci-scripts` 覆盖 CI 中常见的 `pnpm --filter <selector> run <script>` 与 `corepack pnpm@<version> run <script>`，减少「本地验证链假绿」；其余形态仍逐条披露不执行。
- **优先级**：P2（候选池重要 2 / 紧急 1；M48.2 仅覆盖根 `scripts` 单一形态）。
- **范围**：`packages/engine/src/github/ci-alignment.ts`（`parseMirrorScript` / 脚本存在性校验 / 命令归一）、`packages/engine/src/app/verify-project.ts`（执行接线按需）、定向单测、`docs/design/governance/pr-delivery-closure.md §5` 与 `dependency-fixer-records.md` 镜像口径、backlog 候选关闭。
- **验收标准**：
  - AC1：`pnpm --filter <selector> [run] <script>` 在目标包存在该 script 时可镜像执行，selector 保留在归一命令中；目标 script 不存在 → `script-not-found` 披露；
  - AC2：`corepack pnpm@<version> [run] <script>` 保留版本钉定执行；非法版本 / 非脚本子命令仍 `unsupported-command`；
  - AC3：env 前缀与递归 `-r` / 多 flag / 任意 shell 仍不执行，但必须带明确 `unsupported-command`（或新增 reason）披露，不静默；
  - AC4：既有单一形态行为零变化（现有 mirror 用例全绿），仍受最多 3 条 / 首失败即停 / 超时 / 取消 / 基线归因约束。
- **不做什么**：不解析 matrix / secrets / services；不执行 `docker build` / `gh` / 任意 shell；不放开任意命令或 env 注入；不改默认链语义项判定。
- **依赖**：M48.2 的 `planCiMirrorCommands` / `parsePackageManagerInvocation`；`verify-project` 执行链；依据 2026-12-03 候选复评。
- **交付物**：2-3 commits / 6-8 files / 250-400 行——① 解析与存在性校验 ② 执行接线与披露 ③ 用例与文档。
- **风险与缓解**：放宽形态扩大执行面 → 只允许包管理器脚本形态并保留全部既有门禁；filter selector 解析错误 → 只接受 `目录路径` / 包名两种确定形态，无法定位即披露；corepack 下载失败 → 按验证命令失败归因，不静默降级。

### M73.2 白名单内预存改动归属（P2 🛡️）

- **目标**：运行前已存在的白名单文件改动（`package.json` / `pnpm-lock.yaml` / `pnpm-workspace.yaml` / `.npmrc` / `.gitignore`）不得被当作本次修复静默提交；与修复同文件的冲突显式中止。
- **优先级**：P2（候选池重要 2 / 紧急 1；M48.4 边界，用户已反馈 PR 混入无关改动的风险形态）。
- **范围**：`packages/engine/src/github/commit-scope.ts`（提交集合判定）、`packages/engine/src/app/index.ts` / `helpers.ts`（运行前快照与传递）、`FixError` 类别、定向单测、`docs/design/governance/pr-delivery-closure.md` 提交面口径、backlog 候选关闭。
- **验收标准**：
  - AC1：运行开始时记录预存脏文件路径（`git status --porcelain`，含未暂存 / 已暂存 / 冲突），并在提交前与当前改动集合比对；
  - AC2：预存脏、本次修复未触碰的白名单路径不进入提交，并在日志 / 报告披露（计数 + 路径）；
  - AC3：预存脏且本次修复也改动同一路径时 fail-closed：不 commit / 不 push / 不建 PR，错误类别可判读（如 `PRE_EXISTING_CHANGES`），修复改动保留在工作区供人工处理；
  - AC4：干净工作区、无预存改动的既有行为零变化（现有 commit-scope / fix-and-pr 用例全绿）。
- **不做什么**：不做 hunk 级拆分；不自动 stash / 丢弃用户改动；不改变未跟踪文件与生成物黑名单语义；不改变零修复守卫。
- **依赖**：M48.4 的 `stageAndCommit` / `CommitScopeError`；运行级 `preExistingDirty` 布尔（升级为路径集合）；2026-12-03 候选复评。
- **交付物**：2-3 commits / 5-8 files / 250-450 行——① 快照与判定 ② 失败类别与披露 ③ 用例与文档。
- **风险与缓解**：整文件排除丢失修复 → 同文件冲突 fail-closed 而非静默排除；多仓共享 workDir 时快照归属 → 沿用运行级语义并在报告注明；预存改动被用户中途修改 → 以运行开始快照为准，冲突即中止。

### M73.3 overrides 生命周期 Action 入口与 kept 状态（P3 🛠️）

- **目标**：把 M72.1 的 `--override-lifecycle` 开关接入 Action input，并让报告中的 kept 条目显示为「Kept」而非成功 ✅，避免把「保留」误读为「已修复」。
- **优先级**：P3（M72.1 残余；Action 用户目前只能用 step env 开启；kept 状态存在误读）。
- **范围**：`action.yml`（input / env / args）、`packages/core/src/report/markdown-generator.ts`（状态渲染）、相关快照 / 单测、`docs/guide/quick-start.md` 与 `docs/guide/contract-freeze.md`、`docs/design/modules/dependency-fixer-records.md §12.21`。
- **验收标准**：
  - AC1：`action.yml` 新增 `override-lifecycle` 布尔 input（默认 `false`），步骤正确映射 env / CLI 参数；contract-freeze 清单与 zh / en quick-start 同步；
  - AC2：报告 Fix Actions 对 `strategy=override-lifecycle` 且 kept 的动作显示独立状态（如 `Kept` / `⏸️`），removed 仍为成功；
  - AC3：关闭时行为与现状一致（零读取 / 零改动），既有 engine 用例全绿；
  - AC4：新增报告渲染用例 + `lint` / `typecheck` / `build` 通过。
- **不做什么**：不改 L0 / L2 判据与回滚语义；不改 report JSON 字段；不新增 Action 默认开启。
- **依赖**：M72.1（`strategy=override-lifecycle` 动作与 `removalReason`）；既有 Action input 模式（`mirror-ci-scripts` / `retry-failed`）。
- **交付物**：2 commits / 5-6 files / 120-220 行——① Action 与契约 ② 报告状态与用例。
- **风险与缓解**：Action input 漏映射 → 同步 contract-freeze 机检；状态渲染误伤 removed → 仅对 kept 分支生效并加混合用例；文档双语漂移 → quick-start zh / en 同批。

### M73.4 API 密钥到期提醒合并与 HTML 转义（P3 🛡️）

- **目标**：同一管理员一次列表只收到一封汇总提醒（覆盖全部即将到期 key），并对 key 名称做 HTML 转义；逐 key 去重与失败回滚语义不变。
- **优先级**：P3（M72.2 残余；多 key 同时到期会逐封发送，名称直接拼 HTML）。
- **范围**：`apps/platform/server/services/api-key-expiry.ts`（批量渲染 / 转义 / claim 循环）、定向单测、`docs/design/governance/platform-public-api.md §5.7`。
- **验收标准**：
  - AC1：一次列表命中 N 个未提醒 key 时只发送 1 封汇总邮件（N ≥ 1），内容逐条列出名称 / 到期时间；
  - AC2：逐 key CAS claim 保留；SMTP noop / 发送失败时回滚本次 claim，允许下次重试；
  - AC3：key 名称含 `< > & " '` 时 HTML 已转义、text 版本不注入标记；审计 / 日志不含明文；
  - AC4：既有「7 天窗口 / 去重 / 旧 key 跳过」用例全绿，新增批量与转义用例。
- **不做什么**：不改 7 天窗口与到期判定；不把多收件人拆成多封；不改邮件 transport / 超时预算。
- **依赖**：M72.2 的 `notifyExpiringApiKeys` / `sendMail`；locale 解析沿用既有实现。
- **交付物**：1-2 commits / 4-6 files / 120-220 行——① 批量渲染与转义 ② 用例与文档。
- **风险与缓解**：合并后部分 key claim 失败 → 只对成功 claim 的 key 发送并披露；转义遗漏 → 单测覆盖五类字符；noop 回滚误删新 claim → 保持 CAS 条件更新。

### M73.5 API 密钥页轮换参数与状态展示（P3 🎨）

- **目标**：轮换弹窗可显式选择新 key 有效期（预设 30 / 90 / 180 / 365 / 永不过期）与宽限期（0-30 天，默认 7），列表继续展示即将到期 / 宽限期 / 已失效状态。
- **优先级**：P3（M72.2 残余；当前轮换固定继承 TTL + 默认宽限，页面不暴露）。
- **范围**：`apps/platform/app/pages/api-keys.vue`（轮换弹窗）、`apps/platform/app/types/platform.ts`、i18n zh / en、e2e / 视觉基线（如触发）、`docs/guide/api-v1.md` 与 [platform-public-api.md §5.7](../../design/governance/platform-public-api.md#_5-7-key-管理接口)。
- **验收标准**：
  - AC1：轮换入口打开弹窗，TTL 预设与宽限期 0-30 可选，默认 90 天 / 7 天；确认后请求体带 `expiresInDays` / `gracePeriodDays`；
  - AC2：参数校验（0-30、预设值）与错误态、空态、权限可见性保持；新 key 明文仍只显示一次；
  - AC3：列表展示 `expiresSoon` / `graceEndsAt` / `graceExpired` 与旧 key 失效状态；
  - AC4：e2e 覆盖自定义 TTL / 宽限期轮换与旧 key 失效；zh / en 文案齐全；视觉基线如触发则重建并复跑。
- **不做什么**：不改轮换后端语义；不新增 scope 模型；不做批量轮换。
- **依赖**：M72.2（轮换端点与列表字段）；caomei-ui 表单 / 弹窗组件。
- **交付物**：2-3 commits / 6-10 files / 250-450 行——① 弹窗与请求 ② i18n 与列表状态 ③ e2e / 视觉。
- **风险与缓解**：UI 改动触视觉基线 → 最后执行并复跑；TTL 预设与后端 1-365 不一致 → 只提交预设值；宽限期误解为旧 key 有效期 → 弹窗文案明确「旧 key 宽限期」。
