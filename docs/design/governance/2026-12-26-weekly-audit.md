# 2026-12-26 周期审计记录（周回归 / 安全 / UI）

> **状态**：本记录为 docs-only 审计证据与状态落档；未修改 `AGENTS.md`、未放宽任何门禁、未改执行器 / 配置 / 依赖、未 push / 发布 / 触发 release / 打 tag。
>
> **参数**：`tier=important`、`externalExposure=public-web`；周周期（`securityCadence=weekly` / `uiCadence=weekly + release`）；本次安全审计 `standard`、UI 审计 `standard`、周回归 `weekly` profile。
>
> **基线**：`HEAD = 28cc5e41`（`origin/master = 65849458`，本地领先 9 提交，未 push）；工作区除本审计记录 / 台账 / 治理索引 / 镜像清单更新外无改动。

## 1. 周级周期性回归（`pnpm run regression:weekly`）

| 项 | 结果 |
|:--|:--|
| 入口 | `pnpm run regression:weekly`（profile=weekly / mode=error / dry-run 否） |
| 尝试 1（本机默认 Node 26.13.1） | **Reject**：`test:coverage` 唯一失败为 `scripts/check-node-engines.test.mjs` 断言当前 Node 26.13.1 不满足根 `engines.node="^22.24.0 \|\| ^24.24.0 \|\| ^26.15.0"`；其余 7560 passed / 11 skipped（537 文件），属本地 Node 版本环境限制，非代码缺陷；未放宽 `engines` / 门禁 |
| 尝试 2（Node 26.15.0，与 UI 浏览器套件并行） | **Reject**：3 个 5s 用例超时（`scripts/docs/check-contract-freeze.test.mjs` ×1、`packages/engine/src/app/git-exclude.test.ts` ×2），7561 passed；并发争用下瞬态，未改测试超时 |
| 尝试 3（Node 26.15.0，独立执行） | **Reject（1 项未过）**：`test:coverage` **PASS**（534 passed files / 7561 passed / 11 skipped，244.0s）；`security:audit-deps` PASS；20 项文档门禁全部 PASS（含 `docs:build` 41.0s）；`lint:check` 在根 ESLint 通过（0 error / 10 warnings）后于平台子命令处 exit 1 且无诊断输出 → 脚本按门禁记 blocker / Reject。随后独立复跑 `pnpm --filter @dependfix/platform lint:check` **PASS**（8 warnings）、`lint:css:check` PASS、`typecheck` PASS、`build` PASS，未放宽任何阈值 |
| 结论 | **周回归脚本未全绿：Reject（1 项非确定性 lint 步骤 + 2 项环境/瞬态已说明）**；全部等价单步已独立通过。Blocker 登记：`lint:check` 复合步骤在 Node 26.15.0 下出现一次无诊断 exit 1（独立复跑通过），需在 CI/下一次 Node 26.15.0 回归复验；本次不放宽门禁、不改超时阈值 |
| 证据 | `artifacts/review-gate/2026-12-26-weekly-regression.md` / `.json`（最新尝试 3）；`artifacts/regression/current.md`（回归日志窗口，含历次条目）；`artifacts/audits/2026-12-26/regression-weekly-attempt{1,2,3}.log` 与独立复跑日志 `artifacts/audits/2026-12-26/{platform-lint-check,lint-css-check,typecheck,build}.log` |

**未覆盖 / 边界**：本机默认 Node 26.13.1 与仓库 engines 不一致（CI / 镜像使用 26.15.0）；本地共 9 个提交未 push（F1 7 个 `65849458..3dfd111f` + 巡检 `bd396d06` + 规划 `28cc5e41`），远端 CI 不覆盖这些本地提交；`regression:weekly` 不包含 e2e / 视觉套件（另由 UI 审计执行）。

## 2. 安全审计（2026-12-26，standard）

| 检查 | 实测 / 证据 | 结论 |
|:--|:--|:--|
| 告警扫描 | `gh api repos/dependfix/dependfix/{dependabot,code-scanning,secret-scanning}/alerts?state=open&per_page=1`：Dependabot 0 / Code Scanning 0 / Secret Scanning 0 | 干净（2026-12-26 只读查询） |
| 依赖审计 | `pnpm audit --prod --audit-level=moderate --ignore-registry-errors --registry=https://registry.npmjs.org` → `No known vulnerabilities found`；`pnpm audit --audit-level=moderate ...`（full）→ `No known vulnerabilities found` | 无已知漏洞 |
| 发布安全门禁 | `pnpm run check:release-security`（采集时点 2026-12-26T06:40:00.302Z）→ **PASS**；open + dismissed：critical 0 / high 0（豁免 0）/ moderate 0 / low 0 / 无法判定 0；WARN：stale 豁免 `GHSA-fc5q-39xc-vjpf`（picomatch <=4.0.7） | PASS（1 既有 warning） |
| 豁免复核 | `npm view picomatch version dist-tags --json` → `4.0.7` / latest `4.0.7`（4.0.8 未发布）；`pnpm-workspace.yaml` audit.ignore 与 `.github/release-security-exemptions.json` 一致；未修改任何豁免 | stale 条件未解除，保留既有豁免与追踪 |
| 审计节奏 / UI 发布门禁 | `pnpm run check:audit-cadence`（本次更新前台账 8 条 / lastAudit 2026-12-19 / nextAudit 2026-12-26）；`pnpm run check:release-audit` → OK（命中原 2026-12-19 UI 记录，tag v2.0.0）；本记录落账后由 2026-12-26 记录接续 | 本次完成到期审计；未触发 release |
| 权限边界 | 复核 `.github/workflows/{audit-cadence,docker,docs,image-smoke,regression-weekly,release,security-auto-fix,test,runtime-surface-weekly}.yml`：`audit-cadence` 仅 contents:read + issues:write；`regression-weekly` contents:read + security-events:read；`release.yml` probe/block job 只读，publish job 的 contents:write / id-token:write / actions:write / security-events:read 仅用于发布且门禁在 publish 前；`/api/runs/[id]` 仍 `requireAuth` | 无新增越权面 |
| 密钥 / 脱敏 | 对 tracked 源码 / docs / workflows 执行 secret 模式扫描：命中均为测试 fixture 或文档占位（PEM 示例、`ghp_abcdef...`、`github_pat_xxxx...`、safety-gate 单测），无真实凭据；无 `.env` 读取；F1 日志 / 错误 / runtimeJson 只落白名单版本、来源与固定 warning code，不回显仓库声明原文 | 无泄露证据 |
| F1 安全敏感面抽检 | `runtime-declaration.ts` 纯白名单解析（无 eval/执行/插值、长度上限、恶意输入回显负例）；`runtime-declaration-probe.ts` 本地 `lstat + O_NOFOLLOW + fstat + 同 fd 读取` / 远端 GitHub contents 固定两路径 + `AbortSignal.timeout(5s)` + 无 token 零请求 + 大小上限 + 不落错误原文；`run-detail-dialog` / `run-runtime-summary` 全部文本插值（无 v-html）；2026-12-25 独立 security-guardian 复审 Pass（R1 blocker 已关闭） | 无新增 blocker |

### 安全 Findings

- **Blockers**：无。
- **Warnings（既有，未放宽）**：`GHSA-fc5q-39xc-vjpf`（picomatch <=4.0.7）为既有发布豁免 stale warning；`picomatch 4.0.8` 仍未发布，按复核条件保留，不新增 / 不移除豁免。
- **Suggest / 后续**：真实 GitHub contents API 超时 / 目标仓复验未在线执行（F1 文档已标未验证）；既有建议（`parseRuntimeResolution` raw 长度上限、AbortSignal 中止路径单测）留后续非阻塞项；Secret Scanning 仍未接入任何仓库（仅计数 0，non-goal）。

## 3. UI 审计（2026-12-26，standard）

- **审查对象**：`apps/platform`（F1 新增 `run-runtime-summary.vue` + `run-detail-dialog.vue` + i18n zh-CN/en-US；周边页面与浮层）。本轮为 `standard` 深度：覆盖新增运行详情组件 + 既有页面 / 浮层 / 主题 / 响应式复核；未做 `deep` 全 15 视口 × 全页面笛卡尔积。
- **真实浏览器 / 视觉 / 亮暗 / 移动证据**：
  - 构建产物 `.output`（F1 代码已含）上运行临时审计用例（route mock run 含 `runtime`）5 passed（30.9s）：
    - light zh 1440：`运行时解析` 区块可见、版本 / 声明 / 来源 / 偏差与归因文案正确；截图 `artifacts/audits/2026-12-26/ui-runtime-light-zh-1440.png`；
    - dark zh 1440：`html.dark` 生效；截图 `ui-runtime-dark-zh-1440.png`；
    - light en 1280：`Runtime resolution` / `Platform runtime deviation` 文案正确、无横向溢出；截图 `ui-runtime-light-en-1280.png`；
    - mobile 390×844 zh：`docOverflow=0`、`sectionOverflow=0`、弹窗在 390 视口内；截图 `ui-runtime-mobile-390-zh.png`；
    - unknown attribution 状态：显示 `声明未读取（回退平台默认）` / `未知（声明未核实）`。
  - 对比度实测（正文 / 标签，按实际 surface）：light zh label 7.24 / value 9.90 / hint 7.24 / tag 6.78；dark zh label 5.71 / value 13.35 / hint 5.71 / tag 8.76（均 ≥4.5，见 `artifacts/audits/2026-12-26/ui-runtime-audit.log`）。
  - 视觉回归：`pnpm exec playwright test --config=playwright.visual.config.ts` → **38 passed（1.4m）**（1440 light/dark 主页面 / 浮层 / 运行详情 + 390 移动视觉基线；纯视觉回归只作漂移证据，不替代本审计）。
  - 既有无障碍 / 主题 / 响应式 e2e（Chromium）：`alerts-sidebar`、`dark-mode`、`contrast-tokens`、`theme-tokens`、`accessibility-details`、`auth-a11y`、`dialog-responsive`、`i18n`、`mobile-nav`、`viewport-units` 合计 **45 passed（1.0m）**；包含 320 / 390 / 768 无横向滚动、键盘 Esc 焦点归还、主题 token 对比度、i18n 切换。
  - 静态 UI 守卫：`pnpm --filter @dependfix/platform check:ui-guards` OK（无 inline width / `.dark :scope`）；`lint:css:check` 通过（见 §1 门禁）。
- **覆盖矩阵与边界**：覆盖 light/dark（zh）、light en、390 mobile；未覆盖 dark+en 交叉组合、全 15 视口 × 全页面（`deep` 才要求）；`axe-core` 未安装（仓库无该依赖，未新增依赖），以既有 `accessibility-details` / `auth-a11y` / 对比度与键盘焦点用例替代，自动 axe 规则扫描未执行；临时审计用例运行后已删除，未作为永久回归资产保留（建议后续补入永久 e2e，见建议）。

### UI Findings

- **Blockers**：无。
- **Warnings**：无。
- **Suggest（后续）**：将运行详情 `runtime` 区块的 dark / en / 390 / unknown 状态断言纳入永久 e2e（当前仅 zh light 写入永久 `alerts-sidebar` 用例，其余为本次临时审计证据）；后续在具备 `axe-core` 或专项 UI 深度审计时补自动 a11y 规则扫描。

## 4. 落档与残余

- 本记录作为 `audit-ledger.md` 2026-12-26 `security` 与 `ui` 两条 standard pass 的精简摘要证据；原始截图 / 回归 artifact 在 gitignored `artifacts/`。
- **未覆盖 / 残余**：**周回归脚本 `regression:weekly` 最新尝试仍为 Reject（`lint:check` 复合步骤一次无诊断 exit 1，独立复跑通过；Node 26.13.1 环境限制与并发超时均已如实记录），已在本审计记录登记 blocker / 跟踪**（`backlog.md` 当前 59,951 字符，避免越过 60,000 字符阻断线未追加；待 M88 上收 F2/F3 释放字符后回填 backlog 已知边界）；真实 momei / rss-image-download 平台 run 复验未执行；本地共 9 个提交未 push（F1 7 个 + 巡检 1 + 规划 1，不含本次审计提交）/ 未过远端 CI；M87.3 rootless / M87.1 self-scan 外部复验仍 blocked；#331 n=1 缺受试者；§5.9 / 豁免 v0.1 边界与旧格式发布路径待用户裁定；S1/S2 未实现；Secret Scanning 未接入。未放宽任何门禁、未改超时阈值。
- **发布 / 推送状态**：本地 commit 记录审计结果；**未 push、未发布、未触发 release、未打 tag**；任何推送 / release 仍需用户按 2026-12-26 git 规则单独确认。
