# 审计台账（audit-ledger）

> 安全 / UI 周期审计与发版审计的精简证据台账；原始工件在 gitignored `artifacts/`。
> 口径：[审计规范](../../standards/audit.md)；参数：[AGENTS.md 审计策略](../../../AGENTS.md#审计策略)。
> `check:audit-cadence` 与 `check:release-audit` 解析本表；表头与取值不得改动。
> 审计状态：`lastAudit` = 本表最新记录日期；`nextAudit` = `lastAudit` + `securityCadence`（见 [AGENTS.md 审计策略](../../../AGENTS.md#审计策略)），由 `check:audit-cadence` 推导，不单独存储。

## 记录

| 日期 | 范围 | 深度 | 结论 | blocker | 证据 | 备注 |
|:--|:--|:--|:--|:--:|:--|:--|
| 2026-12-04 | ui | deep | reject | 4 | [M74 设计稿](./platform-ui-quality-remediation.md) | 平台 UI 审计：4B+9W+6S，覆盖 15 视口与明暗主题 |
| 2026-12-05 | ui | standard | pass | 0 | [M74 设计稿](./platform-ui-quality-remediation.md) | M74 整改复核：blocker 全部 fixed，suggest 转 M75 |
| 2026-12-05 | security | quick | pass | 0 | [本批治理设计](./global-skill-dedup-and-audit-cadence.md) | #304 / #305 治理改动复核：无新增敏感代码路径 |
| 2026-12-11 | ui | standard | pass | 0 | [M79 归档分片追加临时待办](../../plan/archive/todo-archive-phases-m79.md#追加临时待办-不占阶段条目编号) | scans 告警数单元格局部对齐（非页面布局重构）：1440 light/dark 真实渲染 + 390 light/dark 一次性核对（390 无永久基线，页面 `scrollWidth=clientWidth`）；逐行右缘几何断言，mutation 实测偏差在对齐阶段 114.64px、并入 PR 列后复测 84.83px 均被击杀；视觉全量连跑两遍 38 passed。未覆盖 en-US（徽标宽度差异由同一右对齐规则兜底） |
| 2026-12-11 | ui | standard | pass | 0 | [M79 归档分片追加临时待办](../../plan/archive/todo-archive-phases-m79.md#追加临时待办-不占阶段条目编号) | scans 运行列表 PR 交付列（新组件 `run-delivery-link`）：1440 light/dark + 390 light/dark 一次性核对；PR #42 / 分支 / — 三态可见，390 页面 `scrollWidth=clientWidth`；视觉全量连跑两遍 38 passed。未覆盖 en-US（i18n key 已同步，文案长度未实测） |
| 2026-12-12 | security | standard | pass | 0 | [M79 设计稿](./axiom-remote-logging-m79.md) + [安全规范 §5.9](../../standards/security.md#_5-9-发布前安全告警门禁-dependabot-alerts-code-scanning-2026-10-29-用户决策) | M79 + caomei 1.7 专项：Dependabot / Code Scanning open = 0；`pnpm audit`（prod + full）无已知漏洞；`check:release-security` PASS（picomatch 豁免仍有效，4.0.8 未发布）；Axiom token 仅服务端、未配置时零出网、域校验/脱敏、token 未进入 `NUXT_PUBLIC_*` / 响应 / 日志复核通过；diff 无真实密钥。残余：真实 Axiom 摄取未触网、镜像线上实际版本未复核。证据 `artifacts/review-gate/2026-12-12-security.md` |
| 2026-12-12 | ui | standard | pass | 0 | [caomei 1.7 升级实证 §15.20](./caomei-ui-migration-upgrades.md#_15-20-caomei-ui-1-7-0-升级实证-2026-12-12) | caomei-ui 1.7 升级：1440 light/dark 视觉全量两轮、390 永久基线仅 header/alerts/repos/settings、320/390/768 关键页 `scrollWidth=clientWidth` 与 320 弹窗不越界（临时 e2e 4 passed，结论留在 §15.20）；表单/排序/暗色 e2e 47（含对比度守卫 4）、弹窗层级 14；残余 manualSorting 直接断言、真机手势、en-US 长文案未覆盖。证据 `artifacts/review-gate/2026-12-12-caomei-1.7.md` |
| 2026-12-19 | ui | standard | pass | 0 | [caomei 1.8 升级实证 §15.21](./caomei-ui-migration-upgrades.md#_15-21-caomei-ui-1-8-0-升级实证-2026-12-19) | caomei-ui 1.8 升级：按影响面抽样（非完整笛卡尔积）浮层堆叠 7 组、焦点 1440 light/dark zh、响应式 390/1440、Toast 基础态 1100，共 4 passed（控制台 0 error）；视觉 38×2、e2e 295 passed/2 skipped、单测 3274；`run-detail` 2 张基线因 Dialog 自动分层压暗 Drawer 重建；残余 DatePicker hover / Message 条件态 / TimeInput 段位 / Toast 模态动态层级无实测，真机未验 |
| 2026-12-26 | security | standard | pass | 0 | [2026-12-26 周期审计记录](./2026-12-26-weekly-audit.md) | 告警 open 0（Dependabot / Code Scanning / Secret Scanning）；`pnpm audit` prod + full 无已知漏洞；`check:release-security` PASS（既有 stale picomatch `GHSA-fc5q-39xc-vjpf`，4.0.7 仍 latest）；审计节奏到期本次完成；权限 / 脱敏 / F1 安全面抽检无 blocker；未 push / 发布 / release |
| 2026-12-26 | ui | standard | pass | 0 | [2026-12-26 周期审计记录](./2026-12-26-weekly-audit.md) | F1 运行详情运行时解析区块 + 页面矩阵：light/dark zh、light en、390 mobile 临时浏览器 5 passed（对比度 5.7–13.4、overflow 0），截图 `artifacts/audits/2026-12-26/`；视觉回归 38 passed；无障碍/主题/响应式 e2e 45 passed；`axe-core` 未安装与 dark+en/全 15 视口边界如实记录 |
| 2026-12-26 | ui | standard | pass | 0 | [caomei 1.9.1 升级实证 §15.22](./caomei-ui-migration-upgrades.md#_15-22-caomei-ui-1-9-1-升级实证-2026-12-26) | caomei-ui 1.8.0 → 1.9.1：移除平台 reduced-motion 旧脉冲覆盖，改用 1.9.1 内建静态虚线环 + 中心点（新 e2e 1 passed：`animationName: none` / 虚线边框 / `::after` 中心点 / `aria-busy`）；视觉 38 passed ×2 无基线改动；全量 e2e 303 passed / 2 skipped；单测 3333 passed / 10 skipped；残余真机 / 非 Chromium 未验证。证据 `artifacts/review-gate/2026-12-26-caomei-1.9.1.md` |
| 2027-01-02 | ui | standard | pass | 0 | [caomei 1.9.2 升级实证 §15.23](./caomei-ui-migration-upgrades.md#_15-23-caomei-ui-1-9-2-升级实证-2027-01-02) | caomei-ui 1.9.1 → 1.9.2：无平台源码改动（FormItem / Slider 未使用，SelectButton 移动端折行修复由既有 390 浮层不越界与 320/390/768 无横向滚动 e2e 间接覆盖）；视觉 38 passed ×2 无基线改动；全量 e2e 306 passed / 2 skipped；单测 3362 passed / 10 skipped；残余真机 / 非 Chromium 未验证。证据 `artifacts/review-gate/2027-01-02-caomei-1.9.2.md` |
| 2027-01-02 | security | standard | pass | 0 | [2027-01-02 发布前检查记录](./2027-01-02-prerelease-audit.md) | 告警 open/dismissed：Dependabot 0 / Code Scanning 0 / Secret Scanning open 0；`pnpm audit` prod + full 无已知漏洞；`check:release-security` PASS（critical 0/high 0，既有 stale picomatch `GHSA-fc5q-39xc-vjpf`，4.0.7 仍 latest，未放宽豁免）；检查权限 / gate 只读 / 豁免 v0.2 读取 / 迁移 / 通知 / 脱敏与 secret 扫描无新增 blocker；运行面周检本机 UNKNOWN（镜像源 403）；周回归 Pass；未发布 |
| 2027-01-02 | ui | standard | pass | 0 | [2027-01-02 发布前检查记录](./2027-01-02-prerelease-audit.md) | 发布前 UI 审计：alerts 豁免 / 观察列、侧栏卡片、运行详情（亮 / 暗 × zh / en 1440 + 390 dark zh）5 passed 并截图；对比度 5.18–7.63（均 ≥4.5）；列表 320–1440 无横向溢出、390 抽屉 / 弹窗在视口内；视觉 38 passed、全量 e2e 306 passed / 2 skipped、`check:ui-guards` OK；`axe-core` 未安装、真机 / 非 Chromium 未验；未发布 |

## 维护规则

1. 每次专项审计追加一行，日期用 `YYYY-MM-DD`，不覆盖历史行。
2. `范围` 取 `security` / `ui` / `both`；`结论` 取 `pass` / `reject`；`blocker` 为非负整数。
3. 证据优先给本仓 Markdown 指针；issue / run 链接放在备注。
4. 发版前 UI 门禁读取「日期不早于上个 `v*` tag 日期」的最新 `ui` / `both` 行；`reject` 或 `blocker > 0` 阻断。
5. blocker 关闭并复验后才可新增 `pass` 行；不得把旧行改写为 `pass`。
6. 含密钥、token、用户隐私数据的原始证据不得入库。
