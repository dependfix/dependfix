# parse5 high 安全告警修复（GHSA-wp8c-jm64-5g84，2026-12-22）

> **状态**：已核实真实命中（dev 链）并通过定向 override 修复；本地验证通过，等待推送后由 GitHub 重新评估 Dependabot 告警状态。
>
> **范围**：仅 dependfix 仓库 `pnpm-workspace.yaml` / `pnpm-lock.yaml` / 回归测试 / 本记录；不改运行时代码、不改其他受影响仓库（caomei-auth / momei / rss-impact-server / rss-to-memos-sync 另属各自仓库任务）。

## 1. 告警与公告

- **告警**：P0 HIGH `parse5` — denial of service through incorrect low-surrogate pairing。
- **Advisory**：`GHSA-wp8c-jm64-5g84` / `CVE-2026-133245`，severity **high**，CWE-248（未捕获异常）。
- **受影响范围**：`parse5 >= 7.0.0 < 8.1.1`；**修复版本**：`8.1.1`（npm latest 为 8.1.1，2026-11-07 发布）。
- **成因**：`Preprocessor#_processSurrogate` 对连续低代理项（如 `U+DC00 U+DC00`）计算得到越界码点 `0x1110000`，在 `parse` / `parseFragment` / 流式解析中抛出未捕获 `RangeError`，可致进程崩溃（DoS）。

## 2. 本仓命中核实（2026-12-22）

- `pnpm why parse5`：唯一实例 `parse5@7.1.2`，链为 `. (devDependencies) → @intlify/eslint-plugin-vue-i18n@4.5.1 → parse5@7.1.2`；根 `package.json` 对插件声明 `4.5.1`（devDependency），插件自身声明 `parse5: ^7.1.2`。
- `pnpm audit --json --registry=https://registry.npmjs.org`（修复前）：1 条 high `parse5`（`vulnerable_versions: >=7.0.0 <8.1.1`，`patched_versions: >=8.1.1`），路径 `.>@intlify/eslint-plugin-vue-i18n>parse5`，`dev: true`；`pnpm audit --prod` 无告警。
- **暴露面**：仅开发 / CI 的 i18n 专项 lint 链（`ESLINT_I18N=true` 时加载 `@intlify/eslint-plugin-vue-i18n`）；插件唯一使用点 `dist/rules/no-html-messages.js` 对 locale JSON / YAML 字符串调用 `parse5.parseFragment(value, { sourceCodeLocationInfo: true })` 并检查 `childNodes` / `tagName` / `sourceCodeLocation.startOffset`。生产运行时（CLI / engine / platform / MCP / skills）不解析 HTML，也不依赖该插件；开发期解析对象为仓库受控的 locale 文本，非远程不可信 HTML，实际利用面低，但按 P0 HIGH 告警要求仍按最小改动修复。
- **上游状态**：`@intlify/eslint-plugin-vue-i18n` 最新版 `4.5.1` 仍依赖 `parse5: ^7.1.2`，暂无上游修复版本；只能通过 pnpm 定向 override 升到 `parse5@8.1.1`。

## 3. 修复与兼容性

- **改动**：`pnpm-workspace.yaml` overrides 新增 `parse5: ^8.1.1`；`pnpm-lock.yaml` 将 `parse5@7.1.2` 替换为 `parse5@8.1.1`（integrity 与 npm registry 一致），并新增其运行时依赖 `entities@9.0.0`（`engines.node >=20.19.0`，满足本仓 Node `^22.24.0 || ^24.24.0 || ^26.15.0`）。
- **兼容性核对**：parse5 8.x 为 ESM-only（`type: module`，无 CJS 构建）；插件的 CJS `require('parse5')` 依赖 Node 22.12+ 的 `require(esm)`，本仓最低 Node 22.24.0 满足；已实测 `parse5.parseFragment`、`sourceCodeLocationInfo`、AST `childNodes` / `tagName` / `sourceCodeLocation` 行为与插件调用一致，插件规则 `no-html-messages` 可加载；在 Node `v22.24.0` 与 `v26.13.1` 实测 `require('parse5')` 可用。
- **对照实验**：修复前 `parse5@7.1.2` 对 `parseFragment('\uDC00\uDC00')` 与 `'\uDC00'.repeat(4)` 抛出 `RangeError: Invalid code point 1114112`；修复后 `parse5@8.1.1` 对相同及更多畸形输入均不抛错且耗时 ms 级。

## 4. 验证与回归

- 新增 `scripts/check-parse5-override.test.mjs`：锁定 overrides `parse5: ^8.1.1`、无 `audit.ignore` / 发布豁免台账豁免、锁文件无 `parse5@7.1.2` 且全部 parse5 实例 ≥8.1.1、插件快照解析 8.1.1；并通过插件 CJS 解析链路验证 `parseFragment` 对连续低代理项 / 超长低代理项 / 截断标签 / 大量 `<` 不崩溃且 <1s。
- 证据工件（gitignored）：`artifacts/dependency-upgrade/2026-12-22-parse5/`（lockfile 更新、frozen install、audit/control 记录）。
- 质量门与独立 Review Gate 证据见交付提交与 `artifacts/review-gate/2026-12-22-parse5-security-override.md`。

## 5. 残余风险与后续

- parse5 8.x 为 ESM-only，若未来有 Node <22.12 的消费者需另行评估；本仓 engines 已排除。
- 上游 `@intlify/eslint-plugin-vue-i18n` 仍声明 `parse5: ^7.1.2`，在本仓 Node 基线满足 `require(esm)` 的前提下保留定向 override 是必要的；触发条件：上游发布声明 parse5 `^8.1.1` / `>=8.1.1` 的版本后，核对插件 dependency/peer 声明并复跑 `pnpm install --frozen-lockfile` 与 `lint:i18n`，再移除 override（保留回归测试）。
- 本次仅修复 dependfix 本仓；其他仓库（caomei-auth / momei / rss-impact-server / rss-to-memos-sync）的同类告警由各自仓库任务处置。
- 本地提交后未 push；GitHub Dependabot 告警状态需推送后重新扫描确认。
