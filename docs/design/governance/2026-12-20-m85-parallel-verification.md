# M85 并行验证与安全评估记录（E1/E2/E3，2026-12-20）

> **状态**：M85.5 执行记录；E1 / E2 外部条件未就绪，登记 deferred；E3 评估完成，并于 2026-12-20 用户批准后闭环（overrides `semver@7: ^7.8.6`，见 §3.1）。
> **范围**：按 [M85.5 归档执行记录](../../plan/archive/todo-archive-phases-m85.md) 与用户 2026-12-19 最终裁定（A+B+C，E1/E2 并行，D 留 backlog，E3 只读评估）记录；2026-12-19 裁定范围为只读评估、不关闭 issue #331、不修改安全豁免台账、不升级依赖；E3 后续经用户 2026-12-20 批准另行闭环（见 §3.1）。

## 1. E1：M82 P1 人工可用性测试与 docs:dev 搜索冒烟（deferred）

- **验收内容**：1 名未使用过 dependfix 的受试者在干净环境按文档首页 quick start 完成 `report-only`（≤5 分钟通过 / 6-10 分钟或 2 次求助 warning / >10 分钟或 >2 次求助 fail），并在 `pnpm docs:dev` 搜索 `403`、`OOM`、`lockfile`、`token` 核对前 3 条相关结果。
- **状态**：**deferred（未执行）**。
- **原因**：当前自动化会话没有可用的 n=1 人工受试者，也没有人工浏览器交互条件；自动化门禁不能替代人工可用性验证。
- **责任人与触发条件**：责任人为项目所有者 / 用户协调受试者与浏览器环境；触发条件为受试者与 `pnpm docs:dev` 人工浏览器可用，或用户明确安排验收。
- **边界**：不写入通过结论，不关闭 issue #331；[backlog.md](../../plan/backlog.md)「M82 P1 人工可用性测试与 docs:dev 搜索冒烟」继续保持待执行。

## 2. E2：M83.5 平台 self-scan lint 差异复核（deferred）

- **验收内容**：取得平台 self-scan 完整 `pnpm lint` stderr 与本地输出对照，确认 `verificationsFailed=1` 的根因；若差异持续，记录用户对 `max-warnings` / 镜像口径的裁决，不把未证实 self-scan 写成绿。
- **已知回执**：2026-12-19 平台 self-scan run `68a2cad312401aeb`（buildCommit `e7b296d9`）设置 `NODE_OPTIONS=--max-old-space-size=8192` 后不再 OOM（`commandOomKills=0`），但 `pnpm lint` 仍 `verificationsFailed=1`、exit code 1；平台完整 stderr 仅见 `@stylistic/eslint-plugin` 弃用提示。
- **本地对照（2026-12-20 实测）**：`NODE_ENV=production NODE_OPTIONS=--max-old-space-size=8192 pnpm exec eslint . --max-warnings 10` → **exit 0**，输出 `✖ 10 problems (0 errors, 10 warnings)`（达到根脚本 `max-warnings 10` 上限，未超限）。
- **状态**：**deferred（未证实）**。缺少平台完整 lint stderr，无法判定平台环境与本地差异是 warning 数、eslint 版本 / 配置还是镜像文件面引起。
- **责任人与触发条件**：责任人为项目所有者 / 平台运维；触发条件为下一轮平台 self-scan 回执或可读取完整 stderr / 容器复现环境；差异复现后由用户裁决 `max-warnings` 或镜像口径，本记录不修改平台代码。
- **边界**：不写入 self-scan 通过，不修改修复逻辑 / 平台镜像；[backlog.md](../../plan/backlog.md)「M83 平台权限与交付链路可信收口残余」继续保持观察。

## 3. E3：`semver` moderate `GHSA-rfgr-cjwv-66j6` 只读评估（已完成）

- **Advisory**：`GHSA-rfgr-cjwv-66j6` / `CVE-2026-137201`，medium；`node-semver` 在解析包含大量 `v` / `=` 的版本范围时存在二次复杂度 ReDoS（DoS，阻塞事件循环）；受影响 API 为 `new Range()` / `validRange()` / `satisfies()` / `maxSatisfying()` / `minSatisfying()` 等范围解析入口，未限制输入长度时暴露。
- **修复版本**：`5.7.3`、`6.3.2`、`7.8.6`（advisory 声明）。
- **当前仓库影响面（`pnpm audit --json --registry=https://registry.npmjs.org` 只读实测）**：
  - 审计结果仅 **1 条 moderate**：dev 传递链 `.>@intlify/eslint-plugin-vue-i18n>semver` 解析到 `semver@7.8.5`（`@intlify/eslint-plugin-vue-i18n@4.5.1` 声明 `semver: ^7.5.4`）。
  - 根 devDependency 与 `@dependfix/engine` 生产依赖解析到 `semver@7.8.6`（已修复）；平台 / engine 其他传递链为 `semver@7.8.6` 或 `semver@6.3.2`（均已修复）。当前 lockfile 的**生产运行面**没有命中 advisory 的 `semver` 实例。
  - 风险面集中在开发期 i18n / lint 工具链；若未来该工具处理不可信超长范围字符串仍可能触发 ReDoS，但不在用户运行时请求链路。
- **建议（只读结论，待用户决策）**：
  1. 下一次依赖维护窗口在 `pnpm-workspace.yaml` 的 `overrides` 增加 `semver: ^7.8.6`（同 major 补丁线，与现有 overrides 安全补丁惯例一致）并重新生成 lockfile，验证 `pnpm audit --json` 归零；或升级 `@intlify/eslint-plugin-vue-i18n` 到新的补丁依赖解析。（最终按 §3.1 采用版本化 key `semver@7: ^7.8.6`，避免跨 major 覆盖已修复的 6.x 链。）
  2. 不将 `moderate` 告警作为发布阻断（按 [安全规范 §5.9](../../standards/security.md#_5-9-发布前安全告警门禁-dependabot-alerts-code-scanning-2026-10-29-用户决策) moderate / low 不阻断）；不修改 `audit.ignore` 或 `.github/release-security-exemptions.json`。
  3. 若用户选择豁免，必须另批按 §5.9 登记台账并写明复核条件；本轮不执行升级 / 豁免 / lockfile 修改。
- **边界**：仅只读查询 advisory、`pnpm audit --json` 与 `pnpm why`；未改依赖、未升级、未改豁免台账。

### 3.1 闭环记录（2026-12-20 用户批准 E3 后）

- **处置**：`pnpm-workspace.yaml` 的 `overrides` 新增 `semver@7: ^7.8.6`（只钉 7.x 补丁线；`semver@6.3.2` 已修复且被 `@babel/core` 等 6.x 链消费，不跨 major 覆盖）；`pnpm-lock.yaml` 移除 `semver@7.8.5`，`@intlify/eslint-plugin-vue-i18n@4.5.1` 的 `semver` 快照解析改为 `7.8.6`。
- **验证**：新增 `scripts/check-semver-override.test.mjs` 锁定 override 版本线、无 `audit.ignore` / 发布豁免台账豁免、锁文件全部 semver 实例均为修复版本且 i18n eslint 插件解析为 `7.8.6`；`pnpm install --frozen-lockfile` 通过；`pnpm audit --json --registry=https://registry.npmjs.org` → 0 advisories / 0 moderate；`pnpm run security:audit-deps` → No known vulnerabilities found。未修改 `audit.ignore` 与 `.github/release-security-exemptions.json`。

## 4. 残余与回填点

- E1 / E2 保持 deferred，待在 [backlog.md](../../plan/backlog.md) 对应条目取得外部证据后回填；阶段归档时按残余披露，不写成已闭环。
- E3 已于 2026-12-20 经用户批准闭环（见 §3.1），[backlog.md](../../plan/backlog.md)「依赖审计残余（semver moderate GHSA-rfgr-cjwv-66j6）」已知边界段已移除；后续依赖变更按常规窗口执行。
