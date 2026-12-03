# M71 发布窗口启用与文档债收口（2026-11-30 规划 / 2026-12-03 归档）

> **归档**：2026-12-03（阶段正文自 `todo.md` 迁出；改写限于：进度总览的提交 / 容量 / 审计 / 状态四类列与表下注记按终态回填；④ 决策前提、容量 / 可达性 / 执行顺序 / D 阶段 / 前置风险五处补「两项移出」注记；两项移出原子正文补入留档并加注记；分片内相对链接按新目录重算；另追加「归档后追加修复」三节（2026-12-03，不占阶段编号）。
>
> **阶段定位**：把「定时发布仍靠人工」「发布构建在两腿重复」「企业私服独立 CDN 域被拦」「扫描偏好跨设备不生效」「设计文档与规范体量超健康线」「git 隔离模块命名滞后」六处收敛；执行期因 2026-12-05 发布窗口依赖，将「定时发布启用」与「发布构建复用取证」两项移出至 [backlog 延期项](../backlog.md#延期-暂缓项)，其余 4 原子交付。
>
> **收口结论**：M71.3 / M71.4 / M71.5 / M71.6 四原子全部闭环；两项移出原子与两条追加临时待办（交付前验证证据收紧 / GitHub App 凭据导入与扫描认证修复）随本分片归档。阶段窗口 commits、唯一 diff 与本批门禁读数见 [archive-log.md](archive-log.md) 的 2026-12-03 登记。
>
> **残余**：M71.4 跨库仅 SQLite 实跑、三方并发第二次冲突直接 500、账号默认仅挂载时读取一次；GitHub App 修复的 installation token 1h 窗口、多进程缓存各自一份、App 认证实现与 engine 重复；发布窗口两项的取证条件见 backlog 延期项。

## 当前阶段：M71 发布窗口启用与文档债收口（2026-11-30 规划）

> **目标**：把「定时发布仍靠人工」「发布构建在两腿重复」「企业私服独立 CDN 域被拦」「扫描偏好跨设备不生效」「设计文档与规范体量超健康线」「git 隔离模块命名滞后」六处收敛，使发布进入可自动化的受控节奏、外联白名单覆盖企业私服真实形态、偏好可跨设备生效、文档体量回到健康带、模块命名与职责一致。
>
> **来源**：用户 2026-11-30 决策「方案 A + B + C 并集」——A（发布与文档债收口：定时发布启用 / CDN 域补录 / 文档体量治理 / `git-signing` 更名）、B（在 A 上补 UX：扫描偏好服务端跨设备默认）、C（发布窗口专项：M68.4 遗留 AC2 / AC3 构建复用取证与清单回填）。候选池复核（2026-11-30 实测）后上收：待上收 2 条（定时发布启用 / `git-signing` 更名）+ 候选评估中 3 条（企业私服 CDN 域补录 重要 4 / 紧急 2；扫描偏好跨设备默认 重要 3 / 紧急 2；发布窗口构建复用取证，M68.4 残余转正后登记）+ 残余转正 1 条（文档体量，M66 / M70 残余两条同题合并）。合计 6 条候选 → 6 原子，与 ⑤ 的「候选池 9 → 6」同源。`typescript-eslint 8.73.0` 候选经复核已事实闭环（`e3f5b010` 升至 8.74.0；`343fdb7a` 将新增检查随 unsafe 系列同策略关闭，`apps/platform/eslint.config.js:120`；CI 绿），按[规划规范 §3.1](../../standards/planning.md#_3-1-新需求默认走-评估-→-backlog-原则-hard-requirement)「完全闭环 → 删除」处置。
>
> **§3.4 交叉核验（三重核验 + 决策前提 / backlog 同步两项补充，2026-11-30 实测；已有实现只列缺口，不重复上收）**：
> ① 归档扫描：`rg -l "定时发布|构建复用|CDN 域|扫描偏好|git-signing|文档体量" docs/plan/archive/ docs/plan/todo-archive.md`（2026-11-30 实测）命中 M36 / M37 / M42 / M50 / M51 / M54 / M61 / M67 / M68 的 todo 分片、M0-M38 / M61 / M67 / M68 的 roadmap 分片，以及 `archive-log.md` / `index.md`；逐条为设计、启用清单、观测项或残余登记，无六条的原子闭环（`git-signing` 无分片命中）；
> ② `git log --all --grep`：`release:auto-version` / `M68.4` / `registry-discovery` / `use-scan-preferences` / `git-signing` 近 20 次无同题修复提交；`typescript-eslint` 命中 `e3f5b010` / `343fdb7a`（候选已闭环依据）；
> ③ 代码 anchor：`.github/workflows/release.yml:8` 的 `on.schedule` 仍为注释（`cron: "0 12 * * 6"`）；`packages/engine/src/runners/registry-discovery.ts` 只发现配置面 registry 键 host（无 302 Location 观测）；`apps/platform/app/composables/use-scan-preferences.ts` 为 localStorage 设备级；`docs/design/modules/dependency-fixer-records.md` 40,557 字符 / 333 行、`docs/guide/deployment.md` 525 行、`docs/standards/platform.md` 25,873 字符 / 208 行（2026-11-30 实测；测量方 = 规划角色；字符用 `node scripts/check-doc-governance.mjs --json`、行数用 `wc -l`）；`packages/engine/src/github/git-signing.ts` 文件名仍只表达签名（已含 4 个 hooks 隔离常量；2026-12-01 已更名为 `git-isolation.ts`）；
> ④ 决策前提：D1（M71.1）启用时点与 G3 / G4 披露口径记录方式；D2（M71.2）skip 条件实现形态与矩阵输出格式（D1 / D2 已于 2026-12-03 随两项移出本阶段）；D3（M71.3）302 自动补录 vs 显式配置；D4（M71.4）偏好载体与默认值语义；D5（M71.5）拆分边界与压缩方式；D6（M71.6）更名兼容策略；
> ⑤ backlog 同步：移除 2 条待上收 + 3 条候选评估中（CDN 域 / 扫描偏好 / 构建复用），关闭 1 条候选（typescript-eslint），新增 1 条候选（源码与设计稿指针漂移，实测 110 文件 / 198 处）；候选池 9 → 6、待上收 2 → 0。
>
> **容量基线（逐原子交付物求和，规划轮估算；行 = diff 改动量含删除；测量方 = 规划角色；执行期以 `git diff --shortstat` 校准）**：18-26 commits / 40-61 files / 1,380-2,350 行。**类型（按主类型计数）**：🚀2（M71.1 / M71.2，两项已于 2026-12-03 移出）+ 🛠️1（M71.3）+ 🎨1（M71.4）+ 📚1（M71.5）+ 🛡️1（M71.6）；类型平衡建议的「测试覆盖 ≥ 1」以各原子同批用例承载；**独立 🧪 原子缺口**与 **🎨 仅 1 条（建议 ≥ 2）** 均显式登记（候选池无 test 类候选，e2e flaky 与 `auth-flow` 偶发超时仍为观察项，按 backlog §已知边界跟踪）。容量超过 M58（560-970 行）等历史阶段的量级，执行期若触 §3.1.1 再平衡阈值，按「重要度最低优先移出」处置（首选 M71.5 / M71.6 后置）。
>
> **用户可达性判定（规划规范 §2.6）**：M71.1 / M71.2 为 API-only ①（只被 CI / 发布流程消费；workflow 结论、Release 记录与回读矩阵即交付面；两项已于 2026-12-03 移出本阶段）；M71.3 为 API-only ②（已由既有界面承载：`apps/platform/app/components/run-detail-dialog.vue:413` 的网络审计面板展示注入状态，本原子只补补录来源字段，UI 侧随该面板回归用例覆盖）；M71.4 为 UI + API（设置页入口 + 扫描页来源提示 + 空态 / 错误态）；M71.5 为 API-only ②（文档站既有页面与 `check-doc-size` 门禁承载，不新增入口）；M71.6 不适用（纯内部重命名，不新增用户可见能力，交付面为公开导出与类型声明）。
>
> **执行顺序**：M71.1（先解锁 2026-12-05 定时窗口）→ M71.3 → M71.5 → M71.6 → M71.2（窗口后取证）→ M71.4（最大，独立推进；与窗口取证冲突时窗口优先）。（M71.1 / M71.2 已于 2026-12-03 移出本阶段，实际执行顺序为 M71.3 → M71.5 → M71.6 → M71.4。）
>
> **D 阶段决策点**：D1（M71.1）启用时点、观察窗口数与 G3 / G4 披露口径落点；D2（M71.2）skip 条件形态（工作流条件 vs 提交标记）与 4 tag × 3 registry 矩阵输出格式（D1 / D2 随两项移出，转入 backlog 延期项）；D3（M71.3）302 自动补录 / 显式配置 / 二者组合与安全边界；D4（M71.4）偏好载体（独立用户偏好表 vs 扩展既有配置）与「默认值」语义；D5（M71.5）拆分边界（迁出章节）与压缩方式；D6（M71.6）直接更名 vs 保留 deprecated 别名。
>
> **前置 / 风险**：定时发布属生产行为变更，用户已于 2026-11-15 决策「1.1.0 后观察 2 周启用」（观察窗 2026-11-29 到期，1.2.0 已于 2026-11-21 发布），本批按该决策执行且需在启用清单显式记录 G3 `pending` / G4 豁免延续；首个窗口无变更时取证顺延，最多等 2 个窗口，之后改用用户已批准的「只冒烟不发布 + manifest-only dry-run」；自动发布与当前推送节奏可能冲突，启用后观察 2 个窗口，异常立即注释恢复手动；M71.4 触新实体与迁移，须设计先行、迁移幂等，跨库仅 SQLite 实跑按既有边界登记；M71.5 不得靠调阈值或删内容换绿灯。（定时发布启用 / 发布构建复用取证两项已于 2026-12-03 移出本阶段，相关风险随 backlog 延期项追踪。）
>
> **2026-12-03 范围调整**：定时发布启用与发布构建复用取证两项（原 D1 / D2 决策点）依赖 2026-12-05 首个发布窗口，已移出本阶段并登记 backlog 延期项；两原子的启用清单 / 回滚口径 / 现有 `probe` 短路等已完成部分作为恢复起点保留。

### 进度总览

| 大条目 | 小条目 | 状态 | 提交 | 审计 | 容量 |
|:--|:--|:--|:--|:--|:--|
| M71.1 定时发布启用 | — | 移出本阶段（2026-12-03 至 backlog 延期项；正文留档见下） | — | — | 计划 2-3 commits / 5-7 files / 150-250 行 |
| M71.2 发布构建复用取证 | — | 移出本阶段（2026-12-03 至 backlog 延期项；正文留档见下） | — | — | 计划 3-4 commits / 4-6 files / 200-350 行 |
| M71.3 企业私服独立 CDN 域补录 | — | ✅ 已完成 | `6b31257f` → `c9661438`（7 commits / 15 files） | Pass（deep，R1 Reject → R2 Reject → R3 Pass → R4 quick Pass） | 实际 7 commits / 15 files / 约 +1.76k −22 行（口径见执行记录） |
| M71.4 扫描偏好服务端跨设备默认 | 3（M71.4.1-3） | ✅ 已完成 | `ea3ba7ce` / `fb9d65a9` / `4d0207f7`（3 commits / 25 files） | Pass（standard，两路并行：服务端契约 R1 Reject → R2 Pass → R3 确认；前端与文档 R1 Reject → R2 Pass → R3 确认） | 实际 3 commits / 25 files / 约 +0.85k −0.11k 行（口径见执行记录） |
| M71.5 设计文档与规范体量治理 | — | ✅ 已完成 | `75a9eedf` → `569a9c21`（4 commits / 23 files） | Pass（standard，R1 Reject → R2 Reject → R3 Pass） | 实际 4 commits / 23 files / 239+ 200- 行 |
| M71.6 `git-signing.ts` 更名为 `git-isolation.ts` | — | ✅ 已完成 | `1ae063cb`（1 commit / 8 files） | Pass（standard，W1 / W2 已落） | 实际 1 commit / 8 files / 12+12 行 |

> 状态 / 提交 / 审计由执行与归档批次回填；`提交` 列填该条目自身全链 commit 区间与数量（含 docs 登记与审计返工），`审计` 列填 Review Gate 终态结论。
>
> **2026-12-03 范围调整**：原「定时发布启用」与「发布构建复用取证」两原子因发布时间窗口依赖（首个窗口 2026-12-05）移出本阶段，登记至 [backlog](../backlog.md#延期-暂缓项) 延期项，避免阻塞后续阶段与归档；本阶段剩余 4 原子全部闭环，2026-12-03 归档（原「具备归档条件（需用户决策）」状态已结束）。

> **移出正文留档（2026-12-03）**：下列两节为移出至 backlog 延期项前的原文，保留以便追溯；当前执行口径以 [backlog 延期项](../backlog.md#延期-暂缓项) 为准。

### M71.1 定时发布启用（P2 🚀）

- **目标**：把定时自动发布从「配置内嵌但注释」转为「受控启用并完成首个窗口取证」，使每周发布不再依赖人工 dispatching，同时保留可一键恢复手动的回滚开关。
- **优先级**：P2（生产行为变更；用户 2026-11-15 决策「1.1.0 后观察 2 周启用」，观察窗已于 2026-11-29 到期）。
- **范围**：`.github/workflows/release.yml`（`on.schedule` 解注释、`probe` 与 `Auto version` 步骤口径）、`docs/guide/release.md`「定时自动发布」与「自动发布启用清单」8 项现状表、`docs/guide/release-records.md`、`docs/plan/backlog.md`（关闭候选）、`docs/design/governance/release-pipeline.md §4.8`（首个窗口回填点）。
- **验收标准**：
  - AC1：`gh run list --workflow=release.yml` 出现 `schedule` 事件 run，无变更轮 `probe` 在 install 前短路（`has_changes=false`、release job skipped、run 绿）；
  - AC2：有变更轮产出 `chore(release): x.y.z [skip ci]` 提交并走完整质量门与 OIDC 发布（记录 run id、版本、tag）；
  - AC3：启用清单 8 项现状表逐项刷新，G3 `pending` 与 G4 豁免按已披露口径显式记录，无「未记录即放行」项；
  - AC4：回滚口径复核完成且成文——`npm deprecate --dry-run` 无副作用、tag 与镜像 tag 回退命令、注释 `schedule` 恢复手动的步骤；证据落 `artifacts/m71.1/`。
- **不做什么**：不启用 `on.push` 自动发布（保留注释，按启用清单「schedule 稳定 2 周后再评估」）；不重做发布脚本与门禁；不执行破坏性回滚步骤（删 tag / unpublish）。
- **依赖**：`release.yml` 既有 `probe` 短路（M67.3）与安全告警门禁（M58）；用户 2026-11-15 决策；1.2.0 已发布（2026-11-21）。
- **交付物**：2-3 commits / 5-7 files / 150-250 行——① workflow 与启用清单 ② 发布文档与记录 ③ backlog 关闭与文档回填。
- **风险与缓解**：自动发布与手动推送节奏冲突 → 启用后观察 2 个窗口，异常立即注释恢复手动；G3 / G4 非全绿 → 在启用清单与 release-records 显式记录豁免口径，不写成全绿；首个窗口无变更 → 最多等 2 个窗口，之后转 M71.2 的 dry-run 取证方案。

### M71.2 发布构建复用取证（M68.4 AC2 / AC3，P2 🚀）

- **目标**：消除发布提交触发的重复镜像构建（push 腿与 release 派发腿），并取得 cold / warm 构建时长与 4 tag × 3 registry 回读矩阵的真实读数，使 M68.4 的 AC2 / AC3 从「移出待取证」转为闭环。
- **优先级**：P2（M68.4 用户 2026-11-27 裁决移出时明确「需一次发布派发才能取证」，M71.1 启用后恢复条件满足）。
- **范围**：`.github/workflows/docker.yml`（发布提交的 skip 条件或 skip 语义）、`.github/workflows/release.yml`（派发参数与 `latest` / 版本 tag 关系）、`scripts/`（矩阵回读脚本或复用既有回读命令）、`docs/design/governance/release-pipeline.md §4.6.1`（口径与读数回填）。
- **验收标准**：
  - AC2（M68.4 原文）：发布提交不再同时触发 push 腿与 release 派发构建，或给出明确 skip 条件，且 `latest` 与版本 tag 不漂移；
  - AC3（M68.4 原文）：cold / warm 构建时长前后读数 + 4 tag × 3 registry 回读矩阵；
  - AC4（新增，承接 AC2 / AC3 可证伪化）：skip 条件有自动化用例或负例标定（构造发布提交与普通提交两形态，断言触发集合）；回读矩阵落到脚本输出并断言 12/12 命中、digest 与 manifest 一致。
- **不做什么**：不改镜像内容与多架构构建来源（M68.3 拉取式周检不变）；不为取证而额外发布版本；不引入新的 registry。
- **依赖**：M71.1 首个定时窗口（或用户批准的「只冒烟不发布 + manifest-only dry-run」）；M68.4 AC1 已闭环（构建腿 9 → 3）。
- **交付物**：3-4 commits / 4-6 files / 200-350 行——① skip 条件与用例 ② 矩阵脚本与读数 ③ 设计稿与发布记录回填。
- **风险与缓解**：窗口无变更导致 AC3 无读数 → 最多等 2 个窗口后改用 dry-run 方案，并把「无读数」按未证实项登记而非声称闭环；ACR 长停滞 → 按失败 job 重跑并记录（经验归档 §九十）；矩阵脚本只读 → 不写 registry。

### M71.3 企业私服独立 CDN 域补录（P2 🛠️）

- **目标**：企业私服 registry 的 tarball 经 302 跳转到独立 CDN 域时不再被 deny-by-default 拦截，且补录行为可审计、不扩大默认白名单的按次新增压力。
- **优先级**：P2（候选池重要 4 / 紧急 2「计划」；当前唯一处置为显式 `DEPENDFIX_ALLOWED_DOMAINS`，交付时已登记为已知限制）。
- **范围**：`packages/engine/src/runners/registry-discovery.ts`（发现来源扩展或观测输出）、`packages/engine/src/runners/network-audit.ts`（302 观测与白名单追加点）、定向 fixture 与单测、[安全规范 §2](../../standards/security.md) / network-audit 设计口径。
- **验收标准**：
  - AC1：夹具模拟 tarball 经 302 跳到与 registry 不同域的 CDN，安装成功且网络审计记录标明补录来源（registry + 302 Location）；
  - AC2：仅「受信 registry 的 302 跨域跳转」触发补录；非 302、同域跳转、命令输出里出现的 URL 均不扩白名单（反向用例）；
  - AC3：未命中任何规则的域名仍 deny-by-default（拦截用例保持）；补录事件可在日志 / 审计中复算；
  - AC4：D3 决策（自动补录 / 显式配置 / 组合）与安全边界写入设计稿，含「自动补录是否需用户确认」的结论。
- **不做什么**：不做 SRI 哈希钉定与完整白名单治理（长期主线 #1 其余方向保留）；不改默认预置清单策略；不因为「构建工具文档站」类诉求扩白名单。
- **依赖**：长期主线 #1（network-audit 默认白名单）；M42.1 注册表域预置与动态发现；`DEPENDFIX_ALLOWED_DOMAINS` 既有显式通道。
- **交付物**：3-4 commits / 5-8 files / 250-400 行——① 发现 / 观测实现 ② 用例（含反例） ③ 安全与设计文档。
- **风险与缓解**：自动信任 302 目标域扩大攻击面 → 只接受受信 registry 触发的跨域跳转 + 只读配置面 + 审计留痕；fail-open 掩盖发现失败 → 与既有回退链一致并 warn；跨域 CDN 无固定域 → 保留显式配置通道作为兜底。

> **执行记录（2026-12-02，7 commits / 15 files）**：方案 A（CLI 侧元数据探测补录，用户 2026-12-01 裁定）落地——只探配置面发现的受信 registry 的 `package.json` 直接依赖，取 `dist.tarball` 后 `redirect: 'manual'` 只读 302 Location，仅跨域且通过**两层内网排除**（字符串面 + DNS 面）才补录；补录域仅本次运行生效，审计记 `registry-redirect`（`<registry> -> <host>`，含实际 HEAD/GET），引擎日志同一映射。
> **容量与拆分依据**：计划 3-4 commits / 5-8 files / 250-400 行，实际 7 commits / 15 files / 约 +1.76k −22 行（口径 `git diff --shortstat 6b31257f~1 HEAD`，读数含本条回填并随回填文本浮动数行；实现 1 + 安全修复 3 + 文档 1 + 收口 2）。超出原因是新增独立模块与端到端夹具（真实审计代理 + 本地 registry 302 夹具）本身即约 700 行，安全复审（两轮 Reject）又追加两层内网排除与 20 余个反向/边界用例；按 `feat / fix / docs` 三段拆分，代码与用例同 commit 保证提交态自洽，不再拆。
> **审计**：deep 三轮（R1 B1 allowlist poisoning → R2 B2 公共通配 DNS 绕过 → R3 Pass）+ R4 quick 收口 Pass；R3 的 3 条通过条件（预算重算 / 5 类断言 / 文档同步）与 4 条建议（IPv6 内嵌 / 提示 / 归一化 / 缓存 TTL）均已在收口 commit 处理。
> **已知边界**：平台运行详情只展示补录计数（`networkAudit` 明细不落库，backlog 已登记）；非 302 形态与解析到内网的 CDN 走显式 `DEPENDFIX_ALLOWED_DOMAINS`。

### M71.4 扫描偏好服务端跨设备默认（P2 🎨）

- **目标**：扫描配置偏好从设备级 localStorage 扩展为用户级服务端默认，使同一用户在不同设备上获得一致的默认筛选 / 选项，且本地显式选择仍可覆盖。
- **优先级**：P2（候选池重要 3 / 紧急 2；补 M71 的 UX 缺口，属用户 2026-10-06 延后决策的恢复条件「多设备切换痛点」）。
- **范围**：新实体与迁移（用户级偏好）、`apps/platform/server/api/` 读写端点（会话鉴权，仅本人）、`apps/platform/app/composables/use-scan-preferences.ts`（回退链）、设置页入口与 i18n（zh / en）、`apps/platform` e2e 与会话夹具、governance 设计稿（数据模型 / 权限 / 默认值语义）。
- **验收标准**：
  - AC1：同一用户两个浏览器上下文读到同一服务端默认（e2e 断言；本地无显式选择时生效）；
  - AC2：本地显式选择优先且不被服务端默认覆盖；清除本地选择后回落服务端默认；
  - AC3：未登录 / 无默认 / 请求失败三种情况均回退既有行为（不阻塞扫描）；
  - AC4：跨用户隔离——A 不能读写 B 的偏好（越权返回 403/404），写接口校验字段枚举；
  - AC5：设置页有入口、空态、错误态与 zh / en 文案；扫描页标注当前偏好来源（本地 / 服务端默认）。
- **不做什么**：不做组织级统一默认（依赖 D3 多租户 / D1 仓库级角色，未上收）；不改扫描页既有筛选与记忆交互；不把服务端默认做成强制策略。
- **依赖**：`use-scan-preferences.ts` 设备级方案 C（M37.2）；better-auth 会话；TypeORM 迁移链；§2.6 UI 交付判定。
- **交付物**：5-8 commits / 12-18 files / 500-800 行——小条目 3 个：① 实体 / 迁移 / API（含越权与校验用例）② 前端回退链与设置页（含 i18n）③ e2e 与设计稿。每小条目 ≤ 10 文件、≤ 800 行。
- **风险与缓解**：默认值被误读为强制 → UI 标注「默认值，可在扫描页覆盖」；偏好漂移导致参数意外变化 → 展示来源并保留一键清除；跨库差异（PG / MySQL）→ 迁移只新增表与唯一键，SQLite 实跑、其余按既有边界登记。

#### M71.4.1 实体 / 迁移 / API（含越权与校验用例）

- **目标**：建立用户级偏好存储与本人读写的服务端契约，跨用户访问被拒绝。
- **验收标准**：① 迁移幂等（重复执行不报错、不丢数据）；② GET / PUT 仅本人可读写（越权 403/404 用例）；③ 写入字段按枚举校验、未知键拒绝（`.strict()`）；④ 定向服务端用例覆盖读写与越权。
- **交付物**：2-3 commits / 4-6 files / 200-300 行——实体 + 迁移 + 端点 + 用例。
- **依赖**：TypeORM 迁移链；better-auth 会话；D4 决策（偏好载体与默认值语义）。

#### M71.4.2 前端回退链与设置页（含 i18n）

- **目标**：`use-scan-preferences` 形成「本地显式选择 → 服务端默认 → 系统默认」回退链，设置页可管理服务端默认。
- **验收标准**：① 本地显式选择优先，清除后回落服务端默认；② 设置页有入口、空态、错误态与 zh / en 文案；③ 扫描页标注当前偏好来源；④ 请求失败不阻塞扫描。
- **交付物**：2-3 commits / 5-8 files / 200-350 行——composable 改造 + 设置页 + i18n。
- **依赖**：M71.4.1 端点；`use-scan-preferences.ts` 既有设备级方案 C。

#### M71.4.3 e2e 与设计稿

- **目标**：用跨上下文 e2e 锁定跨设备默认与本地覆盖语义，并把数据模型 / 权限 / 默认值语义写入设计稿。
- **验收标准**：① 同一用户两个浏览器上下文读到同一默认；② 本地覆盖用例通过；③ 视觉 / 页面回归不因设置页新增而失配（必要时重建基线）；④ 设计稿含实体字段、权限边界与回退链。
- **交付物**：1-2 commits / 3-4 files / 100-150 行——e2e + governance 设计稿。
- **依赖**：M71.4.1 / M71.4.2 完成。

> **执行记录（2026-12-02，3 commits / 25 files）**：用户级扫描偏好（跨设备默认）三子条目一并交付。
> ① M71.4.1 实体 / 迁移 / API：新表 `scan_preference`（每用户一行，`user_id` 唯一索引；两维度可空 = 未设置），
> `GET/PUT /api/scan-preferences`（userId 恒取会话、`.strict()` 拒绝未知键、`null` 清除维度、唯一冲突重读合并）；
> 迁移改用 `Table` / `TableIndex` + `hasTable` 保持方言安全，专属测试覆盖幂等（含重放不丢数据）/ 空前缀 / down / 唯一索引。
> ② M71.4.2 前端回退链：`本设备显式默认 > 账号跨设备默认 > 上次选择 > 系统兜底`（两维度独立）；
> 设置页拆「跨设备默认（账号）」与「本设备覆盖」两块，账号侧**字段级补丁** + 保存中待补跑 + 读取失败可重试；
> 单仓库 / 批量入口打开弹窗前 `await` 首次加载，弹窗展示「默认值来源」。
> ③ M71.4.3 e2e 与设计稿：跨浏览器上下文沿用账号默认 / 本设备覆盖优先 / 重置回落、读取失败与保存失败路径、批量入口同源；
> 设计稿 §3.6 记录 D4 决策（独立表 / 默认值语义 / 权限边界）与残余。
> **AC 口径偏差（显式登记，不改写 AC 原文）**：AC② 原文「GET / PUT 仅本人可读写（越权 403/404 用例）」——实现按
> 「结构上不存在他人 userId 通道」落地：请求体注入 `userId` 被 `.strict()` 拒绝返回 400，不提供 403/404 语义；
> 替代证据为「注入拒绝」与「跨用户隔离（B 读 A 视为未设置、B 写不覆盖 A）」两条服务端用例。
> **容量与拆分依据**：计划 5-8 commits / 12-18 files / 500-800 行；实际 3 commits / 25 files（`git diff --shortstat ea3ba7ce~1 fb9d65a9`：
> +844 −93）。子条目按「服务端契约 / 前端与用例 / 文档收口」三提交落地；文件数超单条目 10 的拆分依据为
> 「枚举单一事实源、错误码穷举断言、双 locale、契约清单、e2e 与视觉基线、设计稿均须与实现同批保持提交态自洽」。
> **审计**：两路并行 standard——服务端契约（R1 Reject：迁移无专属测试 → R2 Pass，附 `isUniqueViolation` 表驱动加固 → R3 Pass）；
> 前端与文档（R1 Reject：读取失败时整份快照 PUT 会清空另一维度 → 修复为字段级补丁 + R2 Pass → R3 确认）。
> **残余**：跨库（MySQL / PG）仅 SQLite 实跑；三方并发时第二次冲突直接 500（重试一次防活锁）；账号默认在页面挂载时读取一次，跨标签页修改需刷新。

### M71.5 设计文档与规范体量治理（P3 📚）

- **目标**：把三处超健康线的文档（依赖修复记录 / 部署指南 / 平台规范）收回健康带，为后续扩写腾出预算，且不靠调阈值或删内容换绿灯。
- **优先级**：P3（维护性；2026-11-30 实测 `dependency-fixer-records.md` 40,557 字符 / 333 行、`deployment.md` 525 行、`platform.md` 25,873 字符 / 208 行，三处均在 warning 带）。
- **范围**：`docs/design/modules/dependency-fixer-records.md`（按归档规范 §4.4 拆分分片 + 索引）、`docs/guide/deployment.md`（旁支外移或等量压缩）、`docs/standards/platform.md`（等量压缩）、`docs/design/governance/doc-governance.md §4.2` 与 `archive/index.md §4` 基线读数、相关链接与锚点。
- **验收标准**：
  - AC1：三处均回健康线且同时满足字符与行数口径（`docs/design/modules/*.md` 健康 = ≤ 40,000 字符且 ≤ 300 行；`docs/guide/*.md` ≤ 500 行；`docs/standards/*.md` ≤ 24,000 字符且 ≤ 200 行）——依赖修复记录、部署指南、平台规范三处退出 `pnpm run check-doc-size` 的 warning 列表，`check-doc-governance` 的 character warning 只剩 `security.md` 存量；
  - AC2：拆分分片有索引行与相对链接修正，`pnpm run check:docs` 通过；迁出内容逐段核对无丢失（迁移前后章节标题集合比对）；
  - AC3：`check-doc-governance` 阻断 0；压缩不删除规范性条款，只做下沉 / 合并 / 删重复。
- **不做什么**：不调高阈值；不删除规范条款换体量；不做 en-US 镜像补齐（体量远超单阶段，保留候选）。
- **依赖**：归档规范 §4.4；[文档治理执行规范 §4.2](../../design/governance/doc-governance.md#_4-2-字符与密度预算)；M70 残余与 M66 残余两条同题登记。
- **交付物**：3-4 commits / 8-12 files / 200-400 行（多为搬移）——① 依赖修复记录拆分 ② 部署指南压缩 ③ 平台规范压缩与基线回填。
- **风险与缓解**：拆分后锚点失效 → 先 `rg -n "^## "` 实证标题目录再迁出，迁出后全仓 `rg` 旧段标题；压缩误删条款 → 逐条 diff 核对并保留条款编号；门禁只覆盖 docs 面 → 分片目录同步补入检查面。

> **执行记录（2026-12-01，4 commits / 23 files / 239+ 200-）**：
> ① 依赖修复记录迁出 §12.1-§12.8 为 [dependency-fixer-evolution.md](../../design/modules/dependency-fixer-evolution.md)（274 行 / 35,064 字符，非空行与标题集合零丢失）；② 部署指南 R1-R7 迁出为 [deployment-ops-drills.md](../../design/governance/deployment-ops-drills.md)（434 行）；③ 平台规范 196 行 / 23,174 字符——§7.5 归因流程、§12 决策记录、§10.1/§10.2 构建期工具链、§7.2 i18n 配置单点四处下沉 + §11 收敛为分组指针 + §7.4 去重。
> **偏差与口径**：文件数 23 超计划 8-12，原因是 §-级指针改指波及 6 个引用方（含 review 检查点矩阵与安全规范）并新增 2 个分片与 3 处索引 / 台账 / 镜像清单；行数在计划区间内。**审计**：standard 三轮（R1 8 处 § 指针 + 2 处直删 + 提交边界 → R2 代码注释残留 → R3 Pass）。
> **残余（已知）**：`docs/design/governance/experience-archive-*.md` 属经验归档，后续迁出复扫须纳入该目录；`platform.md` 余 826 字符 / 4 行、`i18n.md` 余 5 行，再增补须同步迁移。

### M71.6 `git-signing.ts` 更名为 `git-isolation.ts`（P3 🛡️）

- **目标**：让模块名与实际职责（签名 + hooks 双向隔离）一致，消除「文件名只表达签名」的长期误导。
- **优先级**：P3（治理；候选池待上收项，2026-10-13 M43.5 已把语义扩到 hooks，更名因触及公开 API 单独批次保留）。
- **范围**：`packages/engine/src/github/git-signing.ts`（更名）、`packages/engine/src/github/index.ts`（re-export）、`commit-scope.ts` / `pr-creator.ts` / `git-signing.test.ts` 的 import 与注释、`apps/platform/server/services/executor/platform-delivery.ts:259` 注释、`docs/standards/git.md:182`、`docs/design/governance/ai-delivery-protocols.md:46/:56`、检查点矩阵路径引用。
- **验收标准**：
  - AC1：实现面与规范面零残留——`rg -n "git-signing" packages/ apps/ docs/standards docs/design --glob '!packages/cli/sandbox/**'` 0 命中（`docs/plan/**` 的归档与阶段叙事、`docs/index.md` 的路线图卡片按历史事实保留；`packages/cli/sandbox/**` 为 gitignored 构建产物，须在 `pnpm -r build` 后另行复核或按该 glob 排除）；
  - AC2：公开导出面不变（4 个隔离常量与函数名不变；如需别名，按 `@deprecated` 标注并登记移除条件）；
  - AC3：`pnpm typecheck` / 定向测试 / `lint:check` / `pnpm -r build` 通过；
  - AC4：`git.md §3.8` 与 code-quality-checklist 的路径引用同步更新。
- **不做什么**：不改隔离常量语义与实现；不改 commit / push 隔离行为；不合并其它 git 模块。
- **依赖**：M43.5 语义扩展；公开 API re-export 面。
- **交付物**：2-3 commits / 6-10 files / 80-150 行——① 文件更名与 re-export ② import 与测试 ③ 规范路径与检查点。
- **风险与缓解**：下游 / 外部 import 旧路径 → 保留 re-export 别名一个发布周期，并在 CHANGELOG 记一条；`git mv` 后大小写 / 路径残留 → 更名后 `rg` + build 复核。

### 追加临时待办（不占阶段条目编号）

#### 交付前验证证据收紧（2026-12-02，用户报告 + 明确授权）

> **状态**：✅ 已完成（2026-12-02，3 commits：`08b686ee` / `05267b9f` / `49841463`）

- **目标**：阻止「验证未全绿」的 dependfix PR 被创建。用户报告 `CaoMeiYouRen/momei#1136`、`caomei-ui#105`、`rss-impact-server#1207` 均在沙箱验证未通过（lint 堆 OOM / test 11 例失败 / test 600s 超时）时被提为普通 PR；根因是既有失败豁免以「dependfix 自己沙箱再红一次」为判据，环境受限假红被误判成目标仓库既有失败，且首失败短路后未执行的门禁命令不参与交付判定。
- **范围**：`packages/engine/src/app/verify-project.ts`（环境受限排除、CI 健康证据、`VERIFICATION_INCOMPLETE`）与定向用例；`docs/design/modules/dependency-fixer-records.md §12.9/§12.12`、`docs/design/governance/verification-ci-alignment.md §5/§6` 口径同步。**不做**：不改命令链顺序 / 默认链内容；不改安装基线红的 `on-baseline-red` 三档降级；不做命令 ↔ CI job 精确映射；不动 `--wait-pr-checks` 默认值。
- **验收标准**：① 环境受限结果（`timedOut` / `oomKilled` / `terminationUnconfirmed`）在基线与修复后两侧均不豁免；② CI 全绿否决豁免、CI 红支持豁免、有客户端但取不到健康不豁免、无客户端维持原口径；③ 非安装命令首失败短路后补 `verification chain` 失败动作 + `VERIFICATION_INCOMPLETE` 审计，`noChanges` 与安装短路不补；④ engine 定向用例与全量测试通过，`lint:check` / `typecheck` 0 error；⑤ 文档口径与实现一致（`check:docs` 通过）。
- **风险与依赖**：长测试仓（>10 分钟）与无 CI workflow 的仓库会更常被判定「未验证 → 不交付」，属「宁可少交付」方向；CI 未覆盖的命令类别（`typecheck` / `nuxt prepare` 等）在 CI 全绿时同样会被否决豁免；缓解 = 目标仓提高 `DEPENDFIX_VERIFY_TIMEOUT_MS` / 补 CI workflow；修复需发版并更新各仓 workflow 钉的 `dependfix/dependfix` tag 才对历史仓生效。依赖 M34.6 既有失败基线、M47.1 CI 口径与健康预检、M67.2 基线红载体。**阶段容量**：本条约 650 行 ≈ M71 基线（1,380–2,350 行）的 28%、3 commits，未触发阶段容量再平衡阈值。
- **交付物**：3 commits / 14 files / 约 650 行——① 引擎判定 + 用例（含选择性回滚守卫与 CHECKPOINT 用例）② 平台失败分类映射 ③ 设计 / 指南 / 计划文档同步（含 en 镜像）；跨 engine + platform 两模块，按治理阈值以 deep R2 复审修复点。

> **执行记录（2026-12-02，3 commits / 15 files）**：
> ① `fix(engine)`：环境受限（`timedOut` / `oomKilled` / `terminationUnconfirmed`）在基线与修复后两侧都排除出豁免集合；
> 默认分支 CI 健康参与归因（全绿否决 / 红支持 / 取不到按未知不豁免 / 无客户端维持原口径）；首失败短路后未执行的门禁命令补
> `verification chain` 失败动作与 `VERIFICATION_INCOMPLETE` 审计（`noChanges` 与安装短路不补，按仓库先清后写）；
> 选择性回滚守卫忽略验证尝试派生条目（`verification-checkpoint`）。
> ② `fix(platform)`：`VERIFICATION_INCOMPLETE` 映射为 `verify / deterministic`，避免平台失败聚合落到 `unknown`。
> ③ `docs`：`dependency-fixer-records.md §12.9/§12.12/§12.13/§12.14`、`verification-ci-alignment.md §5/§6`、
> `pr-delivery-closure.md` 与指南（zh/en）同步证据约束与 `on-baseline-red` 的环境受限边界。
> **验收对照**：①-③ 由 `verify-project-delivery-evidence.test.ts`（OOM / 超时 / 终止未确认、CI 全绿否决 / CI 红支持 /
> 未知不豁免 / 无客户端、首失败短路补未验证、`noChanges` 与安装短路不补）与 `verification-checkpoint.test.ts` 覆盖；
> ④ engine 定向 4 文件 70 passed，`lint:check` 0 error、`typecheck` 全绿；⑤ `gates:docs` 22 项通过。
> **残余**：需发版并更新各仓 workflow 钉的 `dependfix/dependfix` tag 才对历史仓生效；CI 未覆盖的命令类别（`typecheck` / `nuxt prepare` 等）
> 在 CI 全绿时同样否决豁免（「宁可少交付」方向）；长测试仓可提高 `DEPENDFIX_VERIFY_TIMEOUT_MS` 或补 CI workflow。

#### GitHub App 凭据导入与扫描认证修复（2026-12-02，用户报告 500）

> **状态**：✅ 已完成（2026-12-02/03，`f187433a` 代码 + `2e2258d1` 文档）

- **目标**：修复 GitHub App 凭据在批量导入 / 扫描触发 / PR 轮询上的认证缺口——App 凭据的 `encryptedToken` 按设计恒为空，旧代码对所有凭据直接解密，导致「密文格式非法」500（`/api/repos/importable`），且扫描触发时 App 凭据拿不到 token。
- **范围**：`apps/platform/server/services/credential-auth.ts`（新增 PAT / App 统一令牌解析：installation token 5 分钟提前刷新、并发合并、配置失败负缓存、条目上界）、`api/repos/importable.get.ts`（App 走 `/installation/repositories` 推导 owner / 仓库）、`scan-orchestrator.service.ts`（配置错误快速失败；交付模式 fail-closed）、`scheduler.service.ts` + `monitor/polling-source.ts`（App token + botLogin 过滤）、`app/pages/credentials.vue`（App 隐藏 Token 字段 + 配置说明）、定向单测（含真实 `@octokit/auth-app` 冒烟）与 e2e、`docs/guide/quick-start.md`（zh/en 权限清单）、`docs/standards/platform.md §5`、检查点矩阵。**不做**：Manifest flow；不把 engine 的 App 认证下沉复用（登记残余）。
- **验收标准**：① App 凭据导入能取 owner / 仓库（不再解密空 token）；② 缺 PEM / Installation ID 错 / PAT 为空映射 4xx 可读文案（不是 500）；③ App 扫描与 PR 轮询可用（自定义 `botLogin` 参与作者过滤，漏 `[bot]` 后缀也命中）；④ token 按「凭据 id + updatedAt」缓存、剩 5 分钟刷新、并发合并一次换取、配置失败 60s 负缓存、条目上界；⑤ `pnpm i --frozen-lockfile` / lint / typecheck / 单测 / e2e / build 通过。
- **风险与边界**：installation token 有效期 1h，单次运行应低于 ~55 分钟（执行上限约束）；多进程各自缓存一份（HTTP / worker），凭据编辑后其它进程旧 token 仍可用至过期；`fix` / `fix-and-pr` 无 token 已 fail-closed。
- **容量**：2 commits（代码 + 文档）／约 20 文件；依赖新增 `@octokit/auth-app`（与 workspace override / engine 同版本 8.3.0）。

> **执行记录**：`credential-auth` 统一 PAT / App 令牌解析（installation token 按「凭据 id + updatedAt」缓存、剩 5 分钟刷新、
> 并发合并一次换取、配置失败 60s 负缓存、条目上界 200）；批量导入 App 改走 `GET /installation/repositories` 推导 owner 与仓库，
> 不再解密恒为空的 `encryptedToken`；orchestrator 令牌解析抽为 `resolveScanExecutionToken`（配置错误快速失败，交付模式 fail-closed，
> report-only 降级无 token）；错误按 reason 映射 `CREDENTIAL_APP_CONFIG_INVALID` / `CREDENTIAL_TOKEN_EMPTY`（403 先排除限流，
> 5xx / 429 原样上抛）；scheduler 支持 App token，PR 轮询按 `botLogin` 过滤（漏 `[bot]` 后缀亦命中）；凭据页 App 隐藏 Token 字段。
> **审计**：standard R1 Reject（`@octokit/auth-app` specifier 与 workspace override 不一致导致 frozen-lockfile 失败等）→
> R2 Pass（补缓存边界 / 错误分类 / 真实 auth-app 冒烟 / botLogin / 文档事实）→ R3 Pass（补模式矩阵用例）。
> **证据**：平台单测 3084 passed / 10 skipped；credential-auth 单测 20 + 真实 auth-app 冒烟 3；importable 24；scan-execution-token 5；
> credentials e2e 27；`pnpm i --frozen-lockfile` 通过；`lint:check` 0 error；`typecheck` 7 项目；`gates:docs` 22 项；platform build 成功；
> push `2e2258d1` 的 6 个 workflow 全绿。
> **真实环境确认（2026-12-03 用户实测）**：GitHub App 凭据（App ID / Installation ID / PEM）完成批量导入与单仓扫描，确认可用；凭据编辑页补官方创建文档链接。
> **残余**：installation token 1h，单次运行应低于 ~55 分钟；多进程（HTTP / worker）各缓存一份，凭据编辑后其它进程旧 token 可用至过期；
> App 认证实现与 engine 重复，可下沉复用（未做）。


## 归档后追加修复（2026-12-03，不占阶段条目编号）

> 以下三项为 M71 归档后由用户报告 / 请求产生的修复与增强，随本分片留档，不在 M72 阶段计数。

### GitHub App 提交归属到安装 bot（用户报告）

- **目标**：App 凭据的提交作者关联到安装 bot，而非 PAT 固定 `dependfix[bot]`。
- **实现**：`GET /users/{botLogin}` 取 bot user ID（未填时经 App JWT 读取 `GET /app` slug）；平台仅在交付模式注入 `commitAuthor`（容器 config / sandbox `DEPENDFIX_COMMIT_AUTHOR`，不透传 PEM）；引擎作者优先级 `githubApp > commitAuthor > PAT 固定`，并支持 `GITHUB_APP_CONFIG.botUserId`。
- **状态**：✅ 已完成（`fd833a08` / `e2a69838`）。**残余验证**：真实环境一次 fix 后核对 `git log` 与 GitHub commit / PR 的 bot 归属（需用户环境）。

### GitHub App 仓库列表全量分页与倒序（用户报告）

- **目标**：批量导入不再只返回首页 100 个仓库，且与 PAT 路径一致按更新时间倒序。
- **实现**：显式按 `page` 翻页至 `total_count`（上限 2000 + `truncated`）、按 id 去重、客户端 `updated_at` 倒序、owner 推导只取首页。
- **状态**：✅ 已完成（`1eb4f057`）。**残余验证**：>100 仓库的真实 App 安装导入端到端。

### API 密钥权限范围与有效期（用户请求）

- **目标**：创建 API 密钥可选权限范围与有效期；轮换机制先入 backlog。
- **实现**：`scope` = `read` / `logs`（日志端点任一命中）、`expiresInDays` = 30/90/180/365/永不过期；列表展示权限与到期；审计记录 `scopes` / `expiresAt`。
- **状态**：✅ 已完成（`a6a1bf90`）；轮换机制转入 M72.2。
