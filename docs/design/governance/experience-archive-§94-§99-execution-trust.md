# 经验归档分片：§九十四 - §九十六（执行结果可信、交付链残余与 M68-M81 累积经验）

> 本分片自 2026-11-25 M66 归档批次起启用（[§79-§85 分片](./experience-archive-§79-§85-ops-release.md) 收录至 §九十三、400 行贴顶）。章节编号**全局唯一、跨文件稳定**，分片仅按范围切分不影响锚点；L3 主题索引见 [experience-archive.md](./experience-archive.md)。

---

## 九十四、M66 归档批次经验沉淀（等价路径检出 / 版本线归因 / 取证口径 / 三态可判读 / 未复现处置）

**批次**：M66（2026-11-25 归档）。**准入依据**：③ 同类复现（视觉取证口径第 2 次订正、兜底回滚路径被上游回滚掩盖）+ ④ 工具 / 环境陷阱（Playwright `=all` 不写盘、子进程 stdio flush、版本化 override 失败线归因）。

1. **等价路径检出与删除建议**——启动期检出「多余目录」并给 `rm -rf` 提示时，纯字符串比较会漏掉尾斜杠 / `./` 段 / 软链，告警里的删除命令可能指向**正在使用**的目录。做法：先做字符串等值快速返回，再用 `readlink -f` 比较真实路径；解析失败时偏保守（多提示一条、不漏报）；命令加引号并附「先用 `pnpm store path` 确认」。落点：`apps/platform/docker/entrypoint.sh`、[pnpm store 治理 §7](./pnpm-store-hygiene.md)。
2. **版本化 override 的失败线必须在回滚前归因**——`rollback` 会把本次已修好的另一条版本线也还原，事后按 lockfile 重算会把单线形态误判成多线，提升永不触发。做法：install 后立即快照失败线（selector major + 该线目标 + 低于目标的实例）；selector 解析覆盖 `8` / `^8` / `~8` / 无 selector（通用 key 覆盖全部实例），跳过 `parent>pkg`。落点：[dependency-fixer-records §12.19](./../modules/dependency-fixer-records.md)、`fixers/dependency/peer-only-promotion.ts`。
3. **兜底 / 回滚分支必须配变异标定**——新增的还原路径常被上游自带回滚掩盖（删掉本模块的实例回读，用例仍全绿）。做法：为每条新增回滚构造「install 成功但实例仍不足」形态，删掉该路径必须至少一例变红；审计结论写 mutation 读数。落点：`peer-only-promotion.test.ts`。
4. **子进程输出断言须等 stdio close**——`exit` 事件早于 stdout / stderr flush，「恰一条 warn」这类计数断言会偶发少一条。做法：`waitExit` 等两个管道 `close`（200ms 上限，防后台子进程继承管道挂住）；「零输出」改为「不输出某告警」以匹配真实语义。落点：`apps/platform/docker/entrypoint.test.mjs`。
5. **视觉取证里 `=all` 不是强制重写**——Playwright 对**内容未变化**的快照同样不写盘，连续 N 轮 sha 不变只证明文件没被改写。做法：删除目标基线后重建（缺快照无条件写盘）并记录 mtime / sha；对比路径自带两帧重试，update 路径直接落首帧。落点：[testing §6.7](../../standards/testing.md)、`tests/visual/README.md`。
6. **未复现的抖动不要硬造稳定化代码**——写「分数像素对齐」后截图逐字节不变（浏览器本就按设备像素对齐），说明假设不成立。做法：先做可证伪实验（几何读数 + 位移注入截图），假设不成立即撤掉 helper，改为「复核未复现 + 归因订正 + 复现取证步骤」入账，不引入无证据的测试侧改动。落点：`tests/visual/README.md`。
7. **关闭 PR 后先回收副作用、再写旁路审计**——关闭后写审计失败会让「回收 head 分支」永不执行（下一轮 PR 已 closed、不会重入）。做法：先回收（自身吞掉删除失败并落清理审计）再写关闭审计；回收守卫 = 本仓 + `dependfix/auto-fix-*` + `head.sha === PRCheck.headSha`。落点：`services/pr-feedback/{service,branch-cleanup}.ts`。
8. **失败细分在发生点做，不做事后模糊解析**——push 现场按 git 关键短语白名单落结构化 code：non-FF / 凭据 → deterministic，网络 → transient（进入 retry / batch-resume），5xx 只认 HTTP 语境，未命中保持 unknown。落点：[run-failure-taxonomy §7](./run-failure-taxonomy.md)、`executor/platform-delivery.ts`。
9. **未交付结论只统计未交付对象**——run 级 `alertsFixed` 会把已正常交付仓库的修复算成「未交付」。做法：汇总只取**被跳过仓库自身**的 `fixed` 之和，为 0 时不输出该结论行；报告与运行详情共用同一交付影响文案。落点：`packages/core/src/report/markdown-generator.ts`、`app/utils/run-view.ts`。

- **落点**：`apps/platform/docker/entrypoint.sh`、`packages/engine/src/fixers/dependency/peer-only-promotion.ts`、`apps/platform/server/services/pr-feedback/`、`apps/platform/server/services/executor/platform-delivery.ts`、`packages/core/src/report/markdown-generator.ts`、`apps/platform/app/utils/run-view.ts`、[testing §6.7](../../standards/testing.md)、`apps/platform/tests/visual/README.md`。

---

## 九十五、M67 归档批次经验沉淀（派生兜底掩盖显式写入 / 平台配置四段接线）

**批次**：M67（2026-11-26 归档）。**准入依据**：③ 同类复现（「测试全绿但接线缺失」在 M22.6 构建产物门控与 M64 §九十二 执行参数三段接线已出现）+ ② 决策需溯源（平台接管交付的内部 `deliveryOwner` 字段为什么存在）。

1. **派生兜底会掩盖显式写入丢失**——同一结论既可由显式记录、又可由属性派生时，集成测试的断言只证明「最终形态正确」，删掉显式写入用例仍绿。做法：在**写入函数**上做直调单测并断言 sink（Map 键/值 / 计数 / 去向），再对每条删改做变异标定；集成用例只负责路径组合。落点：`packages/engine/src/app/{alert-outcomes.ts,not-fixable-outcome.test.ts}`、`packages/core/src/report/alert-outcomes.ts`。
2. **平台仓库级配置必须四段各一条断言**——「实体/迁移 → API → orchestrator ctx → executor 消费点」任一段都可能静默丢字段（本次 B1：执行器单测手写 ctx 全绿，orchestrator 未透传导致运行时恒默认值）。做法：每段至少一条断言，并在最终消费点断言「配置值 → 引擎参数」；JSON 快照扩展字段同时断言写入端与读取渲染端；本模式与 §九十二「参数解析 → 接线 → 消费点」同族，本次扩为四段。落点：`apps/platform/server/services/scan-orchestrator.test.ts`、`executor/container-executor-engine-config.test.ts`、`app/utils/run-view.test.ts`。

- **落点**：`packages/engine/src/app/`、`packages/core/src/report/`、`apps/platform/server/services/scan-orchestrator.service.ts`、`apps/platform/server/services/executor/`、`apps/platform/app/utils/run-view.ts`、[development §5.1.45](../../standards/development.md)（契约字段逐段核对，既有 L2；本次为执行缺口）。

---

## 九十六、M68-M81 累积条目蒸馏（视觉与前端 / 文档门禁 / 规划治理 / 日志与交付凭据）

**批次**：2026-12-16 M81 阶段归档蒸馏（`.session/wisdom.md` 活跃 20 条 → 0；重复条目合并）。**准入依据**：③ 同类复现（对比度 / 视觉标定 / 文档门禁 / 预算计量多次出现）+ ④ 工具 / 环境陷阱（Lightning CSS、`.output` 静态 CSS、git 凭据作用域）+ ② 决策溯源（Axiom flush、M81 隔离与凭据边界）。

1. **对比度脚本必须解析 `color-mix()` 计算值并逐层 alpha 合成**——Chromium 计算值是 `color(srgb r g b / a)`，只认 `rgba()` 会把半透明层读成透明、背景退回白色造成暗色读数假绿；解析失败须 fail loud。落点：`apps/platform/app/assets/styles/main.scss`、`apps/platform/tests/visual/platform-pages.visual.test.ts`（L3 执行经验，未迁入规范正文）。
2. **视觉取景新区域会暴露既有主题缺陷**——日志头沿用亮色 surface 使 soft 档 Tag 在暗色约 1.5:1，改用 `--app-*` 语义 token 比逐组件 `@include dark-mode` 更省行数并避免 max-lines 触顶。落点：`apps/platform/app/assets/styles/main.scss`（`--app-*` token）、`apps/platform/tests/visual/`。
3. **视口单位兜底与构建期重复声明**——生产构建 Lightning CSS 会裁掉同规则内重复声明（`min-height: 100vh; min-height: 100dvh` 只剩后者）；用 `min-height: 100vh` + `@supports (height: 100dvh|100svh)` 分块，并以原始 CSS 文本断言（CSSOM `cssText` 只留最后一条）。落点：`apps/platform/app/assets/styles/main.scss`、`apps/platform/tests/e2e/viewport-units.e2e.test.ts`。
4. **caomei-ui 表格与升级基线**——`DataTableColumn.align` 仅 `left / center / right`，数字列用 `align: 'right'` + `headerClass/bodyClass` + 页面 `:deep(...)` 设 `tabular-nums`；1.7 视觉差异主因（Paginator 区间文案、Select tint 底 teal-800 6.03:1、Toast 继承、旧基线 stale）需显式 `manualSorting` 并重建基线。落点：`apps/platform/app/assets/styles/_caomei-tokens.scss`、[api §4 分页格式](../../standards/api.md)（`manualSorting`）、`apps/platform/tests/visual/`。
5. **DataTable 横向滚动渐变覆盖整个滚动容器（含分页器）**——边缘层高度须按 `.caomei-paginator` 回退，节点 0 行→有数据会重建，实时查询而非挂载期缓存。落点：`apps/platform/app/components/table-scroll-hint.vue`、`apps/platform/app/assets/styles/_caomei-tokens.scss`。
6. **直接改 `.output/public` CSS 不影响渲染**——服务端预计算样式块决定产物样式；视觉反例标定必须运行时 `addStyleTag` 注入或重建 `.output`。落点：`apps/platform/tests/visual/README.md`。
7. **`check-orphan-ids` 覆盖 `apps/**` 测试注释**——新增用例注释写规划编号会打红 CI 并 skip 后续步骤；规划编号只能以带文档路径的导航指针出现。落点：[development §3](../../standards/development.md)、`scripts/check-orphan-ids.mjs`。
8. **进度表只接受 `M\d+.\d+` 行、预算表单位以脚本实测为准**——追加临时待办闭环状态写正文小节而非进度总览表；`doc-governance` 预算表「主约束」列不可按字面采信（archive-log 标行数但阈值实为字符）。落点：`scripts/check-doc-governance.mjs`、`scripts/run-doc-gates.mjs`、[planning §3.1](../../standards/planning.md)（追加临时待办标记口径）。
9. **规划文档密度与跨文档候选指针**——密度按「字符 / 非空行」计量（上限 220，恰好 220 仍超限）；候选上收删条目后必须复扫全仓「见 backlog 候选 xxx」指针，`check:docs` 只核文件存在核不出。落点：`scripts/check-doc-governance.mjs`（密度 / 预算计量）、[planning §4.4](../../standards/planning.md)（外链复扫规范）。
10. **列表无业务 id 时的行锚定**——用「POST 响应 id → `?id=` 深链自动展开 → 唯一 `aria-expanded` 行」；深链只覆盖列表最新窗口，派生对象 id 走列表 API 关联字段反查，不取 `.first()`。落点：`apps/platform/tests/e2e/batch.e2e.test.ts`、`apps/platform/app/pages/`（列表页深链处理）。
11. **文档门禁做表格 / 章节迁移先落双路径兼容层**——门禁同时识别旧页与新页并补旧 / 新 / 双 / 缺四态单测，每个迁移 commit 自身才能过 `gates:docs`；预算阈值从规范阈值表专行解析（复用 `parseThresholdTable`），两道门禁分工同向并用注入行数标定后还原。落点：`scripts/docs/check-guide-parity.mjs`、`scripts/docs/check-contract-freeze.mjs`、`scripts/check-human-docs.mjs`、[M80 设计稿 §6](./human-readable-docs.md)。
12. **Axiom 远程日志的 flush 与批处理边界**——flush 预算逐批 deadline + 外层硬超时（在途请求不能拖住致命冲刷）；熔断冷却到期要清零计数才能再次熔断；BigInt / 超大事件单条隔离，不能毒化整批。落点：`apps/platform/server/utils/axiom.ts`、`apps/platform/server/utils/axiom.test.ts`、[Axiom 设计 §7 / §8](./axiom-remote-logging-m79.md)。
13. **git 交付凭据按主机作用域注入、App 占位 token 不可当凭据**——通用 `http.extraheader` 会把 GitHub token 发给任意 remote，应使用 URL 级 `http.https://github.com/.extraheader` 且仅传给单次交付命令 env；GitHub App 的 `getGitCredential()` 为占位 token，应返回未定义并沿用 origin 凭据。落点：`packages/engine/src/github/git-run.ts`、`packages/engine/src/github/pr-creator-git-credential.test.ts`、[MCP 可信与运行观测收口设计 §3.2](./mcp-trust-observability-m81.md)。

- **落点**：本节全部条目为 L3 执行经验（规则以本节正文为准，未逐条迁入规范正文）；具体证据路径见各条目行与 `apps/platform/tests/visual/README.md`、`apps/platform/server/utils/axiom.ts`、`packages/engine/src/github/git-run.ts`、各门禁脚本。[相关规范小节](../../standards/testing.md)：[testing §6.7](../../standards/testing.md)、[development §3](../../standards/development.md)、[planning §3.1 / §4.4](../../standards/planning.md)、[api §4](../../standards/api.md)。
