# M72 平台鉴权与依赖治理（2026-12-03 规划 / 2026-12-03 归档）

> **归档**：2026-12-03（阶段正文自 `todo.md` 迁出；改写限于：进度总览的提交 / 容量 / 审计列按终态回填、M72.1 风险项的注释处置改为实际实现、分片内相对链接按新目录重算、重复的当前阶段标题与状态行清理（状态由归档头承接））。
>
> **阶段定位**：把「overrides 只增不删导致 provenance 丢失」「API 密钥到期只能人工换」「v1 新端点漏传 scope 即放行」「源码 / 设计稿的 todo 指针随归档失效」四处治理缺口收敛；用户 2026-12-03 决策方案 A（依赖治理 + 鉴权加固），从 backlog 上收 4 条，发布窗口两项与 Axiom 不在本阶段。
>
> **收口结论**：M72.1 / M72.2 / M72.3 / M72.4 四原子全部闭环；审计终态 M72.1 R2 Pass（B1 结构比对 / W8 注释取证已修）、M72.2 R2 Pass、M72.3 R2 Pass、M72.4 quick + R2 Pass。推送 `37c408b7` 后 6 个 workflow 全绿（首轮 Test 因 `env-events` 审计类型计数 19→20 失败，`37c408b7` 修复后通过）。逐原子提交、容量与审计见下表；批次窗口与门禁读数见 [archive-log.md](archive-log.md) 的 2026-12-03 登记。
>
> **残余**：M72.1 `action.yml` 未新增 input（可用 step env 开启）、kept 动作沿用成功图标、`parent>child` 只从 lockfile `snapshots` 建图（workspace 成员父级可能误列候选，L2 会整批回滚）；M72.2 邮件 HTML 未转义、多 key 未合并一封、已失效 key 轮换语义未收紧、页面不暴露 TTL / 宽限期；M72.3 无；M72.4 例外清单为空（复扫 0 命中）。

## 当前阶段：M72 平台鉴权与依赖治理（2026-12-03 规划）

> **目标**：把「overrides 只增不删导致 provenance 丢失」「API 密钥到期只能人工换」「v1 新端点漏传 scope 即放行」「源码 / 设计稿的 todo 指针随归档失效」四处治理缺口收敛，使依赖覆盖可验证地退出、API 密钥可轮换、鉴权默认拒绝、文档指针可追溯。
>
> **来源**：用户 2026-12-03 决策「方案 A：依赖治理 + 鉴权加固」，从 backlog 上收 4 条——pnpm overrides 生命周期与冗余清理（待上收，2026-12-02 评估）、API 密钥轮换机制（延期项，2026-12-03 API 密钥交付衍生）、v1 鉴权 scope 必填化（待上收，2026-12-03 审计衍生）、源码与设计稿文件级指针漂移（候选评估中，2026-11-30 登记）。**发布窗口两项**（定时发布启用 / 发布构建复用取证）仍受 2026-12-05 窗口阻塞，保持 backlog 延期项，不纳入本阶段；Axiom 仍受外部账号阻塞。
>
> **§3.4 交叉核验（三重核验 + 决策前提 / backlog 同步两项补充，2026-12-03 实测）**：
> ① 归档扫描：`rg -l "overrides 生命周期|scope 必填|密钥轮换|文件级指针" docs/plan/archive/ docs/plan/todo-archive.md` 命中 M11 / M44 / M61 分片与 `archive-log.md`，逐条为历史设计或残余登记，无四条原子闭环；
> ② `git log --all --grep`：`overrides 生命周期` 仅命中候选登记 `c45e291a`；`scope 必填` / `密钥轮换` / `指针漂移` 无实现提交；
> ③ 代码 anchor：`pnpm-workspace.yaml` overrides **41 条 / 块内 61 行（文件 103 行）/ 11 条带紧邻 GHSA 或 CVE 注释**（2026-12-03 实测：`awk '/^overrides:/{f=1;next} /^[a-zA-Z]/{f=0} f && /^  [^#]/{c++} END{print c}' pnpm-workspace.yaml`；注释计数按「紧邻 override 的注释块」）；`api-key-guard.ts:168` 的 `requireScope` 仍为可选参数；`apikey.metadata` 无 `rotatedFrom` / `expiresSoonNotifiedAt`（`rg` 0 命中）；`rg -o "todo\.md" apps/platform/server packages/*/src docs/design --glob '!docs/plan/**'` = **110 文件 / 219 处**；
> ④ 决策前提：D1（M72.1）判据分级与开关形态；D2（M72.2）宽限期 / 到期提醒 / 旧 key 禁用语义；D3（M72.3）必填化形态与空数组语义；D4（M72.4）指针治理策略（改指归档分片 / 去编号 / 规范声明）；
> ⑤ backlog 同步：上收 4 条（候选评估中 6 → 5、待上收 2 → 0、延期项移除 API 密钥轮换），无新增候选、无阶段编号外溢。
>
> **容量基线（逐原子交付物求和，规划轮估算；行 = diff 改动量含删除；测量方 = 规划角色；执行期以 `git diff --shortstat` 校准）**：13-20 commits / **20-30 files（不含 M72.4）/ 132-142 files（含 M72.4 的 112 files）** / 1,600-2,700 行。逐原子 files 求和：M72.1 8-12 + M72.2 8-12 + M72.3 4-6 + M72.4 112（110 指针文件 + 治理稿 + 规范登记）。**类型（按主类型计数）**：🛠️1（M72.1）+ 🛡️2（M72.2 / M72.3）+ 📚1（M72.4）；**独立 🎨 / 🧪 缺口显式登记**（候选池无 UX / test 类候选；M72.2 的 UI 面随该原子承载）。
>
> **用户可达性判定（规划规范 §2.6）**：M72.1 为 API-only ①（只被 CLI / 平台执行链消费；报告段、退出码与 CLI 帮助即交付面）；M72.2 为 UI + API（API 密钥页「即将过期 / 轮换」入口、空态与错误态、e2e）；M72.3 不适用（内部鉴权守卫契约与负例，无用户可见能力）；M72.4 为 API-only ②（文档站既有页面与 `check:docs` 门禁承载）。
>
> **执行顺序**：M72.3（最小，先收敛鉴权默认拒绝）→ M72.1（依赖治理）→ M72.2（跨端轮换，含 UI）→ M72.4（全仓指针治理，最后，避免被前序文档改动静默作废）。
>
> **D 阶段决策点**（条目已给默认值，D 阶段确认或调整并留痕）：D1（M72.1）L0 / L1 / L2 判据与默认关闭方式（默认 false）；D2（M72.2）宽限期长度（默认 7 天）、到期提醒渠道与节拍、旧 key 自动禁用边界；D3（M72.3）类型必填 vs 运行时断言、空数组语义（默认拒绝）；D4（M72.4）改指归档分片 / 去编号 / 规范声明三选一或组合。
>
> **前置 / 风险**：M72.1 删除 override 可能复现告警或解析失败 → 前后快照 + 完整验证链 + 默认关闭、只产 PR；M72.2 双 key 重叠期扩大凭据面 → 宽限期有上限 + 到期提醒去重 + 审计；M72.3 必填化可能漏改端点 → 8 个既有端点显式传参零行为变化 + 负例；M72.4 批量改指针易引入死链 → 按目录分 3 批、每批以 `check:docs` 为门禁，并保留路径级回滚点。

### 进度总览

| 大条目 | 小条目 | 状态 | 提交 | 审计 | 容量 |
|:--|:--|:--|:--|:--|:--|
| M72.1 pnpm overrides 生命周期与冗余清理 | — | ✅ 完成 | `970735ed` / `ca89f092` / `b910361a` / `e9fd3144`（4） | R1 Reject → R2 Pass（B1 结构比对、W8 注释取证已修） | 实际 4 commits / 20 files / 约 1,260 行（含测试） |
| M72.2 API 密钥轮换机制 | — | ✅ 完成 | `dbda91a8` / `537ea30d` / `37c408b7`（3） | R1 Pass（W01-W07）→ R2 Pass（回滚 CAS 已修） | 实际 3 commits / 22 files / 约 920 行（含测试、e2e 与 CI 修复） |
| M72.3 v1 鉴权 scope 必填化 | — | ✅ 完成 | `3921d4e4`（1） | R1 Pass → R2 Pass（W1-W4 关闭） | 实际 1 commit / 4 files / 101 行 |
| M72.4 源码与设计稿文件级指针漂移治理 | 3（M72.4.1-3） | ✅ 完成 | `8432f94b`……`f007de8c`（15，含三批改指与收口） | Pass（quick + R2；复扫 0 / gates:docs 全绿） | 实际 15 commits / 110 files / 约 250 行（机械改写 + 治理稿） |

> 状态 / 提交 / 审计由执行与归档批次回填；`提交` 列填该条目自身全链 commit 区间与数量（含 docs 登记与审计返工），`审计` 列填 Review Gate 终态结论。阶段合计（`36a243aa^..37c408b7`）：24 commits / 165 files / +2,679 −345（含规划与 CI 修复；本归档批次另计）。

### M72.1 pnpm overrides 生命周期与冗余清理（P2 🛠️）

- **目标**：给安全驱动的 pnpm overrides 建立可验证的生命周期，在父级 / 直接依赖已达安全线后自动产出「移除冗余 override」的候选 PR，默认关闭且只产 PR。
- **优先级**：P2（候选池重要 4 / 紧急 2「计划」；当前仓库 41 条 override 中仅 11 条带紧邻 GHSA / CVE 注释，provenance 已大量丢失）。
- **范围**：`packages/engine/src/`（override 冗余检测、批量试删与回滚、报告段）、`packages/core/src/report/`（移除理由字段）、定向 fixture 与单测、`docs/design/modules/dependency-fixer-evolution.md`（判据与证据口径）、`docs/design/modules/dependency-fixer-records.md`（报告字段）。
- **验收标准**：
  - AC1：L0 判据（selector 对应 major 线已不存在 / 父级已不再依赖 child）仅读 lockfile 即可判定，零误删（试删后依赖解析结果无 diff 才视为候选，不直接改）；
  - AC2：L2 实证移除前后依赖解析结果（`importers` / `packages` / `snapshots`）一致且目标 advisory 未复现（`overrides` 段仅少去被删条目），否则整批回滚；报告逐条给出 removed / kept + 原因；
  - AC3：配置开关默认 `false`，关闭时零出网、零文件改动；开启时复用 fix-and-pr 管道与既有验证门禁；
  - AC4：功能性 pin（`@nuxt/kit` / `vite` 等）不得参与过期判定，有负例断言。
- **不做什么**：不按「告警已关闭」直接删 override；不动无 provenance 的功能性 pin；不在默认分支直接提交；不改既有 override 写入校验。
- **依赖**：`dependency-fixer-evolution.md §12.3`（只增不删现状）；既有 lockfile 版本读取、告警快照、验证门禁；候选评估（2026-12-02）。
- **交付物**：3-4 commits / 8-12 files / 500-800 行——① 检测与判据 ② 试删 / 回滚 / 报告 ③ 用例与文档。
- **风险与缓解**：`minimumReleaseAge` 阻止解析到 patched 版本 → 保留条目并说明；删除后告警复现 → 依赖解析结果结构比对阻断并整批回滚；YAML 注释归属 → 删除前抓取节点注释写入报告（首条注释挂在 `overrides` 映射节点时归到首条 key）。

### M72.2 API 密钥轮换机制（P2 🛡️）

- **目标**：API 密钥到期前可提示并按「新建 → 重叠期 → 旧 key 自动禁用」完成轮换，避免静默失效或长期双活。
- **优先级**：P2（候选池重要 3 / 紧急 2；2026-12-03 已交付有效期与权限范围，轮换仍靠人工）。
- **范围**：`apps/platform/server/entities/api-key.ts` 或 `metadata`（`rotatedFrom` / `expiresSoonNotifiedAt`）、`apps/platform/server/api/v1/keys/`（列表到期状态 / 轮换端点）、`apps/platform/app/pages/api-keys.vue`（即将过期提示、轮换按钮、空态 / 错误态）、`apps/platform/server/services/api-key-audit.ts`（`api_key_rotated`）、`apps/platform/server/services/mailer` 通知通道、`docs/design/governance/platform-public-api.md §5`、e2e 与视觉基线。
- **验收标准**：
  - AC1：到期前 7 天提示一次（同 key 去重，记录 `expiresSoonNotifiedAt`）；
  - AC2：轮换生成新 key 并保留旧 key 宽限期（默认 7 天，可配），宽限期结束自动禁用；审计记 `api_key_rotated`（不含明文 / 哈希）；
  - AC3：旧 key 在宽限期内仍可用、超期 401；轮换不改变既有 key 的 scope / 有效期语义；
  - AC4：页面入口、权限可见性、确认、空态 / 错误态与 zh / en 文案；新 key 明文仅创建响应返回一次且不落盘 / 不回显；e2e 覆盖「即将过期 → 轮换 → 旧 key 失效」。
- **不做什么**：不做自动无限续期；不改 scope 模型；不在无会话场景自动轮换。
- **依赖**：2026-12-03 交付的 `scope` / `expiresInDays`；既有 `ApiKey` / 审计 / 邮件通知；backlog 延期项（本次上收）。
- **交付物**：3-4 commits / 8-12 files / 400-700 行——① 数据与端点 ② 页面与 i18n ③ 到期提示与 e2e。
- **风险与缓解**：重叠期扩大凭据面 → 宽限期上限 + 到期强制禁用 + 审计；提醒重复 → 同 key 去重字段；旧 key 误禁用 → 宽限期从轮换时刻起算并可在列表看到状态。

### M72.3 v1 鉴权 scope 必填化（P3 🛡️）

- **目标**：把 v1 端点的 scope 声明从可选改为必填（类型 + 运行时断言），未来新增端点漏传即失败而不是默认放行。
- **优先级**：P3（候选池重要 2 / 紧急 1；现存 8 个 v1 业务端点均显式传参，属防御性加固）。
- **范围**：`apps/platform/server/utils/api-key-guard.ts`（签名与空数组语义）、`apps/platform/server/api/v1/**`（8 个端点调用点）、定向单测 / 负例、[公开 API 设计稿 §5.2](../../design/governance/platform-public-api.md)。
- **验收标准**：
  - AC1：`requireScope` 在类型层必填，空数组视为拒绝（403 并写访问日志）；
  - AC2：8 个既有端点行为零变化（现有 keys / guard 用例全绿）；
  - AC3：新增「漏传 scope 即拒绝」负例（类型编译失败或运行时 403，按实现形态取证）；
  - AC4：`health` 免认证与 `keys` 走会话的边界不变。
- **不做什么**：不改 scope 模型（read / logs）；不改限流档位；不引入新端点。
- **依赖**：`api-key-guard.ts:168` 现状；8 处 `requireScope` 调用；2026-12-03 审计衍生候选（待上收）。
- **交付物**：1-2 commits / 4-6 files / 100-200 行——① 守卫签名与端点 ② 用例与文档。
- **风险与缓解**：类型必填波及测试桩 → 同步更新测试 helper；运行时断言生产开销 → 只在缺省时报错，无热路径成本；误伤会话路径 → 会话不注入 scopes 的既有分支保持。

### M72.4 源码与设计稿文件级指针漂移治理（P3 📚）

- **目标**：把源码注释与设计稿中指向 `todo.md §Mxx` 的失效文件级指针改为可追溯形态（归档分片 / 描述性引用 / 规范声明三选一或组合），并建立复扫规则。
- **优先级**：P3（候选池重要 2 / 紧急 2；2026-12-03 实测 110 文件 / 219 处，阶段归档后持续失效）。
- **范围**：`apps/platform/server/**`、`packages/*/src/**`、`docs/design/**`（排除 `docs/plan/**`）中的 `todo.md` 指针；新增 `docs/design/governance/source-pointer-governance.md`（策略与复扫规则）并登记归档规范 §4.4 复扫清单。
- **验收标准**：
  - AC1：治理策略成文（改指归档分片 / 去编号 / 规范声明），并明确例外形态（历史叙事、归档分片内引用）；
  - AC2：按目录分 3 批（platform server / engine+core / design docs）完成改指；每批同时跑 `pnpm run check:docs`（md 面）与本条 AC3 的源码复扫命令（`.ts` 面），0 新增死链 / 0 残留指针；
  - AC3：复扫命令与终态写死——`rg -n "todo\.md" apps/platform/server packages/*/src docs/design --glob '!docs/plan/**'` 命中 **0**（例外清单须在治理稿逐条列明，默认空）；批次结束时复跑并记录读数；
  - AC4：源码注释阶段编号扫描 `pnpm run check:orphan-ids` 保持 0；**历史归档分片正文不改**——M72.4 批次内 `git diff --name-only <M72.4 首 commit>^..HEAD -- docs/plan/archive` 为 0（须带批次范围，避免工作区干净后恒为 0 的假通过）（归档分片里的 `[todo.md](../todo.md)` 等导航链接是合法引用，不纳入 0 命中判据；`check-orphan-ids` 不覆盖 docs，不得作为 docs 面证据）。
- **不做什么**：不改历史归档分片正文（M71 归档后追加修复除外）；不改 `docs/plan/**` 的规划叙事；不做全库编号重写。
- **依赖**：M71 归档（2026-12-03）；`check:docs` / `check:orphan-ids`；归档规范 §4.4 第 2 / 19 条。
- **交付物**：6-10 commits / 约 112 files（分 3 批，单批建议 ≤10-15 files 再切子批；批量机械改写例外与逐批回滚点写入治理稿）/ 600-1,000 行——① 治理稿与基线 ② 三批改指 ③ 规范登记与复扫。
- **风险与缓解**：批量改链接产生死链 → 每批 `check:docs` + 相对路径按目录重算 + 分片内裸 § 指针独立复扫；锚点形态误判 → 先 `rg -n "^## "` 实证再写链接；改动面大难以回滚 → 按目录提交，保留逐批回退点。

#### M72.4.1 platform server 指针改指（第 1 批）

- **目标**：`apps/platform/server/**` 的 `todo.md` 指针改为归档分片 / 描述性引用。
- **验收标准**：`rg -n "todo\.md" apps/platform/server` 命中 0（例外列明）；`check:docs` / `check:orphan-ids` 通过。
- **交付物**：2-3 commits / 约 70 files / 250-400 行。
- **依赖**：M72.4 AC1 策略成文。

#### M72.4.2 engine / core 指针改指（第 2 批）

- **目标**：`packages/engine`、`packages/core` 的 `todo.md` 指针按同一策略处理。
- **验收标准**：`rg -n "todo\.md" apps/platform/server` 命中 0（例外列明）；`check:docs` / `check:orphan-ids` 通过。
- **交付物**：1-2 commits / 约 15 files / 80-150 行。
- **依赖**：M72.4.1 策略与写法确定。

#### M72.4.3 设计稿指针与规范登记（第 3 批）

- **目标**：`docs/design/**`（排除 plan）指针改指，并把复扫命令与例外形态登记进归档规范 §4.4。
- **验收标准**：`docs/design` 命中处理完毕；规范登记可从命令复现；`gates:docs` 全绿。
- **交付物**：2-3 commits / 约 25 files / 150-300 行。
- **依赖**：M72.4.1 / M72.4.2。

---

## 阶段收口

- **执行顺序**：M72.3（最小，先收敛鉴权默认拒绝）→ M72.1（依赖治理）→ M72.2（跨端轮换，含 UI）→ M72.4（全仓指针治理，最后，避免被前序文档改动静默作废）。
- **验证终态**：`pnpm test` 501 files（498 passed / 3 skipped）/ 7,093 tests（7,082 passed / 11 skipped）；`pnpm run typecheck` 7 项目；`pnpm run build` 全 workspace；`lint:check` 0 error（8 存量 warning）；platform `api-keys.e2e` 9 passed；`gates:docs` 22 项；`check:orphan-ids` 0；指针复扫 0 命中。
- **CI**：`37c408b7` 推送后 Test / CodeQL ×2 / VitePress / Docker / TODO-to-Issue 六个 workflow 全部 success。
- **M72.4 批次校验边界**：AC4 的 `docs/plan/archive` diff 0 以 M72.4 收口 commit `f007de8c` 为界；本次阶段归档按定义新增 `docs/plan/archive` 分片，不复用该命令。
