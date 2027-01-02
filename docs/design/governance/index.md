# 专项设计与治理（governance）

> 本目录收录**专项设计、治理边界、迁移方案与跨模块杂项**文档，不按模块拆分。
> 已实现/正在实现的模块设计见 [modules](../modules/index.md)。

## 文档索引

| 文档 | 类型 | 状态 |
|:-----|:-----|:-----|
| [系统架构](./architecture.md) | 整体架构 | ✅ 已落地（2026-08-05 修正） |
| [安全设计](./security.md) | 安全治理 | ✅ 已落地 |
| [GitHub Action 工作流](./github-action-workflow.md) | 专项设计（Action 接入） | ✅ 已落地（M2） |
| [.gitignore 自动管理](./gitignore-management.md) | 杂项治理 | ✅ 已落地 |
| [仓库名自动推断](./repo-auto-inference.md) | 杂项设计 | ✅ 已落地 |
| [Session Wisdom 蒸馏机制](./session-wisdom-distillation.md) | AI 治理（知识沉淀） | ✅ 已落地（2026-08-06） |
| [源码与设计稿指针治理](./source-pointer-governance.md) | 文档治理（todo 文件级指针退出策略 + 复扫规则 + 批次回滚点） | ✅ 已落地（2026-12-03，M72.4；复扫 0 命中） |
| [AI 工作流与交付细则](./ai-delivery-protocols.md) | 治理细则（阶段归档 / 自检 / 审计校准 / CI 修复 / git 隔离；自 standards 下沉） | ✅ 已落地（2026-11-09，M56.6） |
| [经验归档](./experience-archive.md) | 经验备份（持续追加，准入标准见文件头；§1-§96 共 96 条，按内容逻辑分片为 9 个分片文件（§70 起为分片索引 + 三片正文），章节编号全局唯一） | ✅ 持续追加 |
| [Skill 分发治理](./skill-distribution.md) | 专项治理（M5.5 Skill 编排） | ✅ 已落地（2026-08-07） |
| [执行器设计与沙箱评估](./executor-sandbox.md) | 专项设计（T607 设计先行） | ✅ 设计已落地（M10 隔离基础设施 + M38 执行进程隔离；沙箱内真实执行 M57.1 闭环、M59.1 起 fix / fix-and-pr 同路径放行；平台入口 2026-11-09 已恢复） |
| [沙箱与恶意依赖防护治理](./sandbox-security-governance.md) | 专项治理（2026-08-14 安全评估） | ✅ 已落盘（2026-08-14） |
| [MCP Server 设计](./mcp-server.md) | 专项设计（M6） | ✅ 已落地（`@dependfix/mcp` 已发布（≥1.0.0），10 个 tool） |
| [平台认证与用户体系设计](./platform-auth-users.md) | 专项设计（M7.1 T701/T707 设计先行） | ✅ 已落地（2026-08-09，Review Gate Pass） |
| [定时扫描与批量处理设计](./platform-scheduled-batch.md) | 专项设计（M7.2 T704 设计先行） | ✅ 已落地（T704 实现 + M21.5 async/e2e；真实环境验收见 backlog T704） |
| [平台 AI 研判集成设计](./platform-ai-integration.md) | 专项设计（apps/platform AI 研判端到端联通） | ✅ 已落地（M25.2a 基础层 + M26.1 应用层，见 [M26](../../plan/archive/todo-archive-phases-m26.md)） |
| [文档站 + 包 README 多语言实施设计](./docs-and-readme-i18n.md) | 专项设计（en-US 接入，参照 momei） | ✅ 已实施（M26.3 文档站 + 包 README en-US P0，见 [M26](../../plan/archive/todo-archive-phases-m26.md)） |
| [apps/platform PrimeUI 主题库降级设计](./primeui-themes-v2-downgrade.md) | 专项设计（@primeuix/themes 3.x → 2.x MIT 降级） | ✅ 已实施（M25.1 完成 3.x → 2.x MIT 降级；M31.5 全链卸载 PrimeVue 后本方案载体退役，主题能力见 [caomei-ui 迁移评估](./caomei-ui-migration.md)） |
| [apps/platform UI 组件库迁移评估（PrimeVue → caomei-ui）](./caomei-ui-migration.md) | 迁移方案（规避 PrimeUI 商业许可 + 下游组件库统一） | ✅ 已实施（M31 迁移闭环 / 2026-09-29 归档，见 [M31](../../plan/archive/todo-archive-phases-m31.md#m31-apps-platform-ui-组件库迁移-primevue-→-caomei-ui-m31-1-m31-6-全部已闭环-2026-09-29-归档)） |
| [overrides 保护名单](./override-protect-policy.md) | 方案 B / A1 载体（按仓库粒度） | ✅ 已实施（M29.4） |
| [C22 PAT 无感升级评估](./c22-pat-backward-compat.md) | 评估报告（M18.0 P0 docs only 子阶段） | ✅ 已落地（2026-08-29，Review Gate Pass） |
| [文档治理执行规范](./doc-governance.md) | 文档治理（字符/条数预算 + 处置矩阵 + 8 步流程 + 归档不变量） | ✅ 已落地（2026-10-26 首版；`check:doc-governance` 机检） |
| [工程实践判例](./engineering-practice-notes.md) | 规范配套（从 `development.md §5.1` 迁出的实现细节与旧编号映射） | ✅ 持续追加（非规范，不作为放行依据） |
| [规范与文档治理设计](./spec-and-doc-governance.md) | 专项设计（文档治理边界 + modules/governance 分流依据 + 写作规范 + 实施计划） | 📚 历史参考（2026-09-09 v1；现行流程见 doc-governance） |
| [规范与经验管理体系重构设计](./standards-experience-refactor.md) | 专项设计（规范方法论层化 + 经验三层收敛 + 导航分层 + 阈值/门禁统一；承接 spec-and-doc-governance v2） | ✅ 已落地（2026-10-10：M41.1~M41.5 全部闭环归档，见 [M41](../../plan/archive/todo-archive-phases-m41.md#m41-规范与经验管理体系重构-m41-1-m41-5-全部已闭环-2026-10-10-归档)） |
| [运行失败分类与筛选设计](./run-failure-taxonomy.md) | 专项设计（运行失败阶段分类 + 可重试判定 + 筛选 / 重试入口） | ✅ 已落地（2026-10-07：分类 + 落库回填 + 筛选 + 展示；2026-10-16 补受约束重试入口） |
| [扫描偏好（设备级 + 账号跨设备默认）设计](./scan-preferences.md) | 专项设计（设备级 localStorage 偏好 + 用户级服务端默认：优先级 / 写入时机 / SSR 与可测性 / 权限边界） | ✅ 已落地（设备级 2026-10-07 M37.2；跨设备默认 2026-12-02 M71.4） |
| [平台执行模型隔离设计](./executor-process-isolation.md) | 专项设计（M38 设计先行：BullMQ 锁续期失败根因 + 三方案选型） | ✅ 已落地（2026-10-09 M38 闭环归档，选型 ①′ 独立 worker 进程；2026-10-30 M51.5 增量：交付类 git 异步化 + 运行预算契约 §8.5/§8.6） |
| [PR 构建与部署信号采集设计](./pr-build-deploy-signals.md) | 专项设计（PR 构建 / 部署多源聚合：GitHub Checks + Commit Statuses + Deployments，可选 provider 日志富化） | ✅ 已实施（M43.2a/b 采集与持久化 + M45.6 关注集；2026-10-30 M51.2 增量：结论口径统一与同 ref 收敛 §3.10） |
| [队列僵尸任务终结与去重键释放设计](./queue-stale-recovery.md) | 专项设计（宿主机重启后 pending/running 收敛 + BullMQ 去重键释放 + 触发自愈 + worker 慢重试） | ✅ 已落地（2026-10-18，Review Gate R2 Pass） |
| [平台通知与邮件推送设计](./platform-notification.md) | 专项设计（事件分层 + 组织 / 个人配置 + 收件人分流 + 合并降噪；issue #190） | ✅ 已落地（2026-10-22 M46 归档；B1-B4 闭环，B5 已随 M47.5 进入规划） |
| [平台可观测性设计](./platform-observability.md) | 专项设计（Sentry 事件 + uptime 探针 + provider 日志三通道；未配置零出网 + 必须脱敏） | ✅ 三通道均已落地（2026-11-22 M65.1 / M65.2；2026-11-23 M65.4 provider 日志） |
| [验证链与目标仓库 CI 口径对齐设计](./verification-ci-alignment.md) | 专项设计（M47.1：workflow 命令口径解析 / 差异披露 / 默认分支健康预检） | ✅ 已落地（2026-10-23，M47.1；Review Gate R2 Pass） |
| [平台本地日志通道统一设计](./platform-logging.md) | 专项设计（进程级日志统一 + 本地文件轮转 + 致命错误落盘） | ✅ 已实施（2026-10-28，M49 追加临时待办；Review Gate R3 Pass） |
| [设计镜像清单（en-US）](../mirror-manifest.md) | 文档治理（en 镜像结构映射 / 未镜像分片登记） | ✅ 已落地（由 `docs:check:mirror` 机检，随 `gates:docs` 执行） |
| [1.0 发布门槛与就绪度台账](./release-1.0-readiness.md) | 发布治理（G1-G8 门槛 / P0-P1 分档 / 真实环境矩阵 / 批次计划） | 🔶 进行中（2026-10-25 立项；目标 1.0.0） |
| [发布前安全告警门禁设计](./release-security-gate.md) | 发布治理（Dependabot + Code Scanning 发布级阻断 / 豁免台账 / fail-closed 决策） | ✅ 已落地（2026-10-29，`release.yml` 接线 + 单测） |
| [对外 PR 交付闭环设计](./pr-delivery-closure.md) | 专项设计（M48：家族锁步 / CI 独有脚本 / 失败指纹 / 提交面 / PR 回环 / 归因） | ✅ 已落地（2026-10-25，M48.1-M48.6 六原子闭环；2026-10-30 M51.4 增量：基线红交付降级见 [§16](./pr-delivery-closure-history.md#_16-m51-4-基线红-安装失败的交付降级-2026-10-30)） |
| [告警级修复结果回写设计](./alert-outcome-writeback.md) | 专项设计（1.0-F1：`ScanResult.fixStatus` 回写契约 / 产出优先级 / 通知口径） | ✅ 已实施（2026-10-30，M51.1；Review Gate R1 两分区 Reject → R2 A Reject / B Pass → R3 A Pass） |
| [平台 PR 回环反馈设计](./pr-feedback-loop.md) | 专项设计（1.0-F1：观察态 / 幂等评论 / 关闭与重试边界 / 与监测器分工） | ✅ 已实施（2026-10-30，M51.3 a/b；人工重试 2026-11-29 以「用户显式触发 + 配额」形态落地，见 §8） |
| [仓库级执行预算与超时配置设计](./repo-execution-limits.md) | 专项设计（四个超时仓库级覆盖 + 平台封顶 + Worker 锁 / 孤儿阈值同源 + 前端设置面） | ✅ 已落地（2026-11-08，M55.4；批 0 文档外移 + 4a 四片 + 4b；2026-11-09 增量见下条） |
| [时长输入与环境变量单位设计](./duration-input-and-env-units.md) | 专项设计（可读时长输入 + env 单位兼容 + 表单字段级错误定位） | ✅ 已落地（2026-11-09，用户授权追加） |
| [运行结论语义与锁文件前置不变式](./run-conclusion-semantics.md) | 专项治理（无写入语义 / 按包聚合 / 基线已知损坏的锁文件修复 / 收尾异常不翻转成功结论 / 外联审计与违规判失败） | ✅ 已落地（2026-11-13） |
| [平台页面体量治理与组件 / 组合式分层设计](./platform-page-decomposition.md) | 专项设计（M60：三列表页 max-lines 治理 + 展示块 / 组合式 / 纯函数分层口径） | 🔶 部分落地（2026-11-15 建档；M60.1–M60.5 已闭环，M60.4 的 gated report-only 与 `WITH_DOCKER_CLI` 真实镜像构建未证实） |
| [平台对外 API 与远程 MCP 设计](./platform-public-api.md) | 专项设计（日志可消费化 + 只读观测接口 `/api/v1` + `@dependfix/mcp` platform profile；写能力分两期后置） | ✅ 只读面已实施（2026-11-20；期 3 / 4 后置） |
| [pnpm store 双份并存与无界增长治理](./pnpm-store-hygiene.md) | 专项治理（per-filesystem store 成因 / 遗留判定 / 清理 runbook / 入口检出告警） | ✅ 已落地（2026-11-24，入口检出告警 + zh / en-US 文档更正；一次性清理属运维动作） |
| [平台镜像工具链变体（slim 默认 / full 回退）](./platform-image-variants.md) | 专项设计（M68.1：运行镜像去编译链 + full 变体可获取 / 可判读 + 构建期与冒烟双向断言） | ✅ 已落地（2026-11-26） |
| [平台容器执行器仓库级隔离设计（M85.6）](./platform-container-isolation.md) | 专项设计（共享镜像风险 / 默认 container-only / rootless sandbox opt-in / 每仓执行器与降级披露 / 回退与安全护栏） | 🔶 部分落地（2026-12-19；部署口径与静态护栏，真实 rootless 取证未证实） |
| [运行面漏洞周检](./runtime-surface-weekly-scan.md) | 专项设计（M68.2：Node / Alpine 数据源实证 + 判定语义 + fail-closed 退出码 + 豁免路径 + weekly workflow） | ✅ 已落地（2026-11-26） |
| [部署运维实测记录（2026-10-31）](./deployment-ops-drills.md) | 实测证据（R1-R7：镜像启动 / 备份恢复 / 迁移前后滚 / 队列收敛 / 发布 dry-run / 两处阻断缺陷；自部署指南迁出） | ✅ 已迁出（2026-12-01，内容保序） |
| [平台 UI 质量整改（M74 设计稿）](./platform-ui-quality-remediation.md) | 专项设计（原审计 4 blocker + 8 warning + 同源 F13 的根因 / 修复面 / 390 基线与对比度守卫） | ✅ 已落地（2026-12-05；M74） |
| [平台细节体验与发布窗口取证（M75 设计稿）](./platform-ui-polish-m75.md) | 专项设计（6 条 UI suggest 合并为 4 原子 + 发布窗口取证；决策 D1–D7、基线策略、测试与门禁） | ✅ 已归档（2026-12-07；M75.5 移 backlog） |
| [验证链兼容与安全债收口（M76 设计稿）](./verification-compat-security-debt-m76.md) | 专项设计（M76：审计代理 × HTTP mock 兼容、minimatch 安全面、测试稳定性、运行详情残余、文档门禁尾部；决策 D1–D7） | ✅ 已闭环（2026-12-08 归档，5 原子；见 [todo 分片](../../plan/archive/todo-archive-phases-m76.md)） |
| [平台可观测性与 UX 补齐 + 文档预算收口（M77 设计稿）](./platform-observability-ux-and-doc-budget-m77.md) | 专项设计（M77：运行日志视觉 / API 密钥视觉与无障碍 / 队列降级可观测性 / e2e 列表假设清收 / 规范预算与门禁规则；决策 D1–D5） | ✅ 已归档（2026-12-10；5 原子，见 [todo 分片](../../plan/archive/todo-archive-phases-m77.md)） |
| [平台可观测性与凭据安全边界收口（M78 设计稿）](./platform-observability-security-m78.md) | 专项设计（M78：运行详情暗色日志 / API 密钥失效态与可达性 / liveness 依赖图守卫 / MCP 最近报告取数 / 测试稳定性 / 文档治理；决策 D1–D6） | ✅ 已归档（2026-12-10；6 原子全部闭环） |
| [Axiom 远程日志聚合（M79 设计稿）](./axiom-remote-logging-m79.md) | 专项设计（M79：配置闸门与发送器 / 进程级日志转发 / run·job 关联上下文 / 运行详情查询入口 / 文档部署 / 门禁；决策 D1–D6） | ✅ 已归档（2026-12-12，6 原子闭环） |
| [人类可读文档分层（M80 设计稿）](./human-readable-docs.md) | 专项设计（M80：两个平面 / 5 类页面与页面合同 1-8 / 导航与三条读者路径 / P0-P2 范围 / `check:human-docs` 扫描面与 quick-start 预算；决策 D1–D8） | ✅ 已归档（2026-12-15；7 原子 + 1 追加临时待办，见 [todo 分片](../../plan/archive/todo-archive-phases-m80.md)） |
| [MCP 可信与运行观测收口（M81 设计稿）](./mcp-trust-observability-m81.md) | 专项设计（M81：MCP 工作目录隔离 / history 状态与失败字段 / 验证失败日志摘要 / 跳过计数告警级 / 运行面 Node 基座；决策 D1–D5） | ✅ 已归档（2026-12-16；6 原子，见 [todo 分片](../../plan/archive/todo-archive-phases-m81.md)） |
| [文档可读性与支持面收口（M82 设计稿）](./docs-readability-and-support-m82.md) | 专项设计（M82：人类文档分层 P1 / 平台 Web 页脚 / Node 声明支持基线同步；决策 D1–D7） | ✅ 已归档（2026-12-16；6 原子，见 [todo 分片](../../plan/archive/todo-archive-phases-m82.md)） |
| [平台权限与交付链路可信收口（M83 设计稿）](./platform-permission-delivery-m83.md) | 专项设计（M83：`repo_admin` 与 `RepositoryAccess` / 固定分支单线 / 平台尝试计数 / self-scan 排查 / engines 门禁；决策 D1–D6） | ✅ 已归档（2026-12-18；6 原子，见 [todo 分片](../../plan/archive/todo-archive-phases-m83.md)） |
| [下一阶段候选规划（2026-12-19）](./2026-12-19-next-stage-candidates.md) | 规划评估（M84 归档后的候选 A-E：文档 P2 / 回滚计数修复 / 平台执行器隔离 / 发布窗口取证 / 验证残余；含验收、成本、风险、决策点） | ✅ 已裁定（2026-12-19 最终组合 A+B+C、E1/E2 并行；已立项 M85） |
| [规划盘点与下一阶段候选建议（2026-12-21）](./2026-12-21-planning-inventory.md) | 规划盘点（仓库 / CI / issue / 安全 / backlog 现状核对 + 候选 A-D：平台运行环境与自扫描 / 发布验收残余 / 依赖供应链卫生 / MCP 远程执行评估；推荐组合与决策点） | ✅ 已裁定（2026-12-21 选择 A+C，立项 M87；M86 已归档，B 待确认、D 未授权） |
| [人类文档 P2 评估（2026-12-19）](./2026-12-19-docs-p2-evaluation.md) | 规划评估（M85.3：llms.txt / 全量 frontmatter / 中文分词搜索逐项结论与重开条件） | ✅ 已完成（2026-12-19，M85.3） |
| [M85 并行验证与安全评估记录（2026-12-20）](./2026-12-20-m85-parallel-verification.md) | 验证记录（M85.5：E1/E2 deferred 原因与触发条件；E3 semver moderate 影响面评估与 overrides 闭环） | ✅ 已记录（2026-12-20，E1/E2 deferred、E3 已闭环） |
| [M86 收尾验证记录（2026-12-20）](./2026-12-20-m86-closing-verification.md) | 验证记录（M86：E1 搜索冒烟自动化与 n=1 blocked；E2 本地对照与平台 deferred；rootless 探测 blocked；Node engines 边界与 CI 声明核验） | ✅ 已归档（2026-12-21；外部阻塞项保留 blocked / deferred） |
| [issue #331 n=1 人工可用性验收准备（2026-12-22）](./2026-12-22-issue-331-n1-acceptance.md) | 验收准备与豁免关闭记录（2026-12-22 按 n=1 验收准备；fixture `CaoMeiYouRen/caomei-auth`、token 边界、受试者步骤、Node 26.15.0 自动化预检；2027-01-02 所有者豁免 n=1） | ✅ 已关闭（2027-01-02 所有者豁免 n=1 人工测试，接受现有证据关闭 issue #331） |
| [parse5 high 安全告警修复（2026-12-22）](./2026-12-22-parse5-security-override.md) | 安全修复记录（`GHSA-wp8c-jm64-5g84` / CVE-2026-133245：dev 链 parse5 7.1.2 → override 8.1.1、兼容性与畸形输入回归） | ✅ 已修复（2026-12-22；待推送后 Dependabot 重扫） |
| [平台 self-scan `pnpm lint` 预存失败根因复现与修复（2026-12-22）](./2026-12-22-self-scan-lint-root-cause.md) | 根因复现与修复记录（干净检出缺 workspace `dist` 致 lint 22 warnings exit 1；`prelint` / `prelint:check` 前置 `pnpm build`；backlog 候选事实核实） | 🟡 已本地修复（2026-12-22；待下一轮平台 self-scan 复验） |
| [2026-12-22 巡检平台侧问题反馈接收与登记](./2026-12-22-platform-side-feedback.md) | 平台侧反馈登记（momei Node 运行时解析偏差、express-template npm/告警状态口径、rss-impact-server 超时预算联动、self-scan 归属澄清） | 🟡 已登记（2026-12-22；候选评估中，不进入实现阶段） |
| [Node 运行时安全基线策略确认（2026-12-23）](./2026-12-23-node-baseline-policy-confirmation.md) | 决策记录（现代化审计 P1：用户 2026-12-23 确认保留现行 26.15 Node 安全基线；不改变 engines/CI/Docker/依赖） | ✅ 已确认（2026-12-23；无运行配置改动） |
| [告警忽略 / 豁免配置可行性与方案评估（2026-12-25）](./2026-12-25-alert-waiver-config-evaluation.md) | 规划评估（仓库级标准豁免 + 中心策略；schema、匹配优先级、到期复现、报告口径、分阶段路线与测试计划；评估时未实现读取） | 🟢 阶段 0 已实现并推送（2026-12-29 S1 + S2 只读 gate + v0.2 运行时 / 受控 repo-v1 / 双跑 / 迁移候选 dry-run；2026-12-30 平台 P0 已推送、P1 随收口提交推送（持久化 / API / UI）；默认 release 未切换；enforce / 实际迁移未授权） |
| [dependfix 告警豁免文件规范 v0.1（2026-12-25）](./2026-12-25-dependfix-waivers-spec-v0.1.md) | 安全治理规范草案（固定路径 `.github/dependfix-waivers.json`、schema/枚举、Critical 永不豁免、安全读取与 fail-closed、报告口径、借鉴来源、现有台账迁移路线；附非运行时草案 schema / 示例；Code Scanning 边界已移交 v0.2） | 🟢 阶段 0 已实现并推送（2026-12-29 S1；Code Scanning 边界移交 v0.2；enforce / 旧格式 / release 切台账未实现） |
| [dependfix 通用依赖风险检查脚本 / 包 / Action 可行性评估（2026-12-25）](./2026-12-25-generic-security-gate-feasibility.md) | 规划评估（现状矩阵、release/daily/weekly 场景、CLI/包/Action 方案对比、token/权限/输出契约、5 仓迁移路线与待裁定项；方案 D 已落地 S2 只读 gate 部分） | 🟢 方案 D 已实现并推送 S2 只读 gate / legacy-release / Action 模板 + v0.2 运行时 / 受控 repo-v1 / 双跑 / 迁移候选（2026-12-29，`b7b7e49c`；默认 release 未切换；enforce / 实际迁移未授权） |
| [下一阶段规划评估（2026-12-25，M87 归档后）](./2026-12-25-next-stage-planning.md) | 规划评估（M87 归档基线、8 项候选核查与详情矩阵、平台反馈 / 安全治理组合方案对比、推荐顺序与 ≤6 待裁定项；未创建阶段 / 未改候选） | 🟡 部分裁定（2026-12-25 选择方案 I；F1 实施） |
| [下一阶段规划评估（2026-12-26，F1 本地交付后）](./2026-12-26-next-stage-planning.md) | 规划评估（F1 本地 7 提交与 12-26 巡检基线、8 项候选复核、F2/F3/S1/S2 切片与验收、A-D 组合对比、6 项待裁定；docs-only） | 🟢 已落档（M88 已归档；S1 与 S2 已实现并推送；残余未授权） |
| [统一安全巡查与本机定时任务收敛规划草案（2026-12-31）](../../plan/drafts/2026-12-31-unified-security-patrol.md) | 规划草案（统一安全巡查/本机采集与状态/local-super-agent 排队派发；公开仓库告警+issue/PR/私有漏洞边界，私有仓库仅 Dependabot alerts；候选清单 70 个与排除统计） | 🟢 第一阶段影子采集已实现（2026-12-31）；后续增量已做仓库白名单、`--dispatch` 派发接线与 caomei-auth/momei 任务接管（momei 任务保留） |
| [统一安全巡查第一阶段（影子采集与建议队列）实现记录（2026-12-31）](./2026-12-31-unified-security-patrol-phase1.md) | 实现记录（只读采集 / 本机 SQLite 0600 / 影子建议队列；Critical 禁止 waiver / High 60 天候选 / Unknown 不当作无告警；未接线派发） | ✅ 第一阶段已本地实现并验证（2026-12-31；后续派发接线见下条；未 push / 未发布） |
| [统一安全巡查派发接线与 caomei-auth/momei 定时任务接管记录（2026-12-31）](./2026-12-31-unified-security-patrol-dispatch-takeover.md) | 实现与操作记录（`repos` 白名单 / `--dispatch` + `--dry-run` local-super-agent 派发 / 本机配置 0600 / caomei-auth `44fd425a` 暂停 / 新任务 `0d26cabf` 每日 12:30 / momei 任务保留 / dry-run 验证） | ✅ 已实现并完成本机接管（2026-12-31；未 push / 未发布） |
| [2026-12-26 周期审计记录（周回归 / 安全 / UI）](./2026-12-26-weekly-audit.md) | 周期审计证据与状态（`regression:weekly`、安全告警 / 依赖 / 发布门禁 / 权限脱敏、UI 真实浏览器 / 视觉 / 亮暗 / 移动 / 对比度；含边界与残余） | ✅ 已完成（2026-12-26；security + ui standard pass；docs-only） |
| [2027-01-02 发布前检查记录（周回归 / 安全 / UI / 发布预备）](./2027-01-02-prerelease-audit.md) | 发布前审计证据（`regression:weekly` 29 步、安全告警 / 依赖 / 发布门禁 / 最近变更复核、UI 真实浏览器 / 视觉 / E2E / 对比度，发布版本推导与门禁现状） | ✅ 已完成（2027-01-02；security + ui standard pass；未发布，等待用户授权） |
| [定时发布 Environment 人工审批门（方案 C，2027-01-02）](./2027-01-02-release-approval-environment.md) | 治理记录（GitHub Environment `release-approval` reviewers/branch policy、`release.yml` approval job 与 schedule/dispatch 条件、未批准/拒绝/30 天超时行为、安全边界与恢复） | ✅ 已实施（2027-01-02；仅 dependfix；未发布） |
| [F2 告警状态探测与报告口径校正（M88.1，2026-12-26）](./2026-12-26-f2-alert-status.md) | 专项设计（六态只读探测 / vulnerability-alerts / 报告与平台运行详情展示 / 历史快照边界；不改告警处置） | ✅ 已实现并归档（2026-12-26；M88.1 F2） |
| [F3 长耗时验证预算与超时披露（M88.2，2026-12-26）](./2026-12-26-f3-long-running.md) | 专项设计（验证超时记录 / `[verify]` 日志定位 / 运行级 `execution_timeout` 合成摘要 / 报告与平台运行详情展示；环境受限不豁免） | ✅ 已实现并归档（2026-12-26；M88.2 F3） |
| [S1 告警豁免只读报告实现记录（2026-12-29）](./2026-12-29-s1-waiver-report.md) | 实现记录（Dependabot scope/精确版本映射、`.github/dependfix-waivers.json` v0.1 安全读取/校验/匹配、`waiverMode=off\|report` 报告口径与安全边界；无 enforce / S2 / 旧格式） | ✅ 阶段 0 已实现并推送（2026-12-29，`b7b7e49c`） |
| [dependfix 告警豁免文件规范 v0.2（Code Scanning 扩展，2026-12-29）](./2026-12-29-dependfix-waivers-spec-v0.2.md) | 安全治理规范（Code Scanning 静态分析来源豁免格式/策略/边界；固定路径与安全读取、`ruleId`+`location` 精确匹配、180 天审批与到期、旧台账关系、caomei-auth #20 / momei #43 / rss-impact-server 迁移路径；release 受控路径边界） | 🟢 运行时已实现并推送（2026-12-29，`b7b7e49c`）；P1 平台持久化 / API / UI 已收口；release 默认未切换、旧台账仍权威；实际迁移 / enforce 未授权 |
| [S2 通用只读安全门禁与 legacy-release 实现记录（2026-12-29）](./2026-12-29-s2-readonly-gate.md) | 实现记录（只读 `dependfix gate` CLI / reportVersion 1 / legacy-release 固定白名单 / repo-v1 非 release 预览 / Secret 优先级 / Action 与模板 / momei+rss-impact-server 只读对账；v0.2 运行时与受控 repo-v1 见下条） | ✅ 阶段 0 已实现并推送（2026-12-29，`b7b7e49c`；v0.2 运行时与受控 repo-v1 见下条） |
| [Code Scanning v0.2 运行时、release repo-v1 受控路径与迁移准备（2026-12-29）](./2026-12-29-v02-runtime-release-repo-v1-migration.md) | 实现记录（v0.2 混合豁免校验与匹配、release 显式受控 repo-v1 + 审批/审计 fail-closed、`gate-reconcile` 等价双跑、`gate-migrate` 候选 dry-run、momei / rss-impact-server / dependfix 只读对账与迁移缺口；2026-12-30 追加固定内置 test-only observe（非豁免、critical 永不 observe）与 momei #39–#42 等价重跑；未切换默认 release / 未迁移） | ✅ 已实现并推送（2026-12-30 追加 test-only observe，`b7b7e49c`；release 默认未切换） |
| [平台 v0.2 告警豁免 P0 实现记录（2026-12-30）](./2026-12-30-platform-waiver-v02-p0.md) | 实现记录（engine `waivers` 共享核心、NormalizedSecurityAlert/fetcher 字段、open+dismissed 快照、app report v0.2 口径、平台受控 opt-in env 与 Action 透传；默认 off、无 P1 持久化 / UI / 通知、无 P2 enforce） | ✅ P0 已实现并推送（2026-12-30，`b7b7e49c`；默认行为不变） |
| [平台 v0.2 告警豁免 P1 与验证预算夹取实现记录（2026-12-30）](./2026-12-30-platform-waiver-v02-p1.md) | 实现记录（验证预算夹取、ScanResult 豁免结构化列+多后端迁移、summary/reconcile、API/v1 additive 契约、alerts/run UI+i18n、通知 report 现状/enforce 预留；未实现 P2） | ✅ P1 随 2026-12-30 收口提交推送（`84cb1e81..3663163f` + 收口提交；P2 未授权） |
| [平台运行时声明解析与失败归因（F1，2026-12-25）](./2026-12-25-platform-runtime-declaration-f1.md) | 专项设计（目标仓 `.nvmrc` / `engines.node` / `packageManager` 安全解析、回退 / 来源披露、run 快照 / 日志、安装 / 验证失败归因矩阵；不切换运行时） | ✅ 已实现（2026-12-25；F1 两原子，不创建阶段编号） |
| [删除类操作统一二次确认（2026-12-20）](./delete-confirmation.md) | 交互设计（删除入口盘点 / confirm-delete-dialog + useDeleteConfirmation 合同 / a11y 与 i18n / 测试与浏览器验证口径） | ✅ 已落地（2026-12-20） |
| [全局技能去重与审计节奏落地](./global-skill-dedup-and-audit-cadence.md) | 治理设计（#305 全局技能覆盖层 + #304 审计节奏 / 证据 / 发版门禁） | ✅ 已落地（2026-12-05） |
| [审计台账](./audit-ledger.md) | 审计证据（周期审计与发版审计的精简摘要） | ✅ 持续追加 |

## 使用约定

- 本目录只存放**专项讨论、治理边界、迁移方案与执行治理**文档（参照 momei governance 惯例）。
- 某个专项文档已无法对应当前实现时，应修正为治理 delta 文档，或直接归档 / 删除。
- 过时但暂不删除的文档归档到 `governance/archive/`（当前暂无，按需创建）。
- 单篇超出行数健康窗口时按**连续尾部章节**迁出为同级分片（主文档保留设计本体 + 分片索引，分片章节编号跨文件稳定）；分片规则与阈值以 [文档规范 §3](../../standards/documentation.md#_3-文档行数阈值) 为准。
