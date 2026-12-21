# 验证链排障

> **本页解决什么**：排查「修复后验证失败」「安装超时 / OOM」「既有失败（基线红）」「与目标仓库 CI 口径不一致」等问题，按「症状 → 原因 → 修复 → 验证」给出可复制判断与处置。
> 适合：使用 CLI / GitHub Action / 平台执行修复时遇到验证失败的开发者与运维。任务入口见 [修复并提 PR](../guide/fix-and-pr.md)；参数见 [CLI 使用](../guide/cli.md)。

## 验证链与失败分类速览

默认验证链（`fix` / `fix-and-pr` 修复后强制运行）：`pnpm install` → `pnpm lint` → `pnpm build` → `pnpm typecheck` → `pnpm test`；根级 Nuxt 项目在 install 后自动插入 `nuxt prepare`。失败自动回滚并写入报告。

| 报告 / 平台信号 | 含义 | 典型原因 | 处置 |
|:--|:--|:--|:--|
| `VERIFICATION_FAILED`（`failureStage=verify`、`failureKind=deterministic`） | 本次修复引起的验证失败 | 升级引入编译 / 类型 / 测试回归，或脚本本身失败 | 人工研判该告警；回滚后重跑或放弃自动修复 |
| `PRE_EXISTING_FAILURE` | 修复前基线即失败的同一命令（不归因本次改动） | 目标仓库既有红 / 锁文件损坏 | 按基线红交付方式处置；不要当作本次引入 |
| `ENVIRONMENT_ERROR`（报告审计条目；平台通常记为「环境性失败」计数、不把该次运行判失败） | 环境性安装失败（被信号终止 / 超时 / 无诊断） | 网络不可达、内存不足、命令超时 | 修复环境与资源后重试；不归因本次改动 |
| `execution_timeout` | 运行级执行超时 | 安装或验证命令耗尽运行预算 | 调整超时 / 资源，或拆分仓库与验证范围 |
| `SCRIPT_NOT_FOUND` | 验证命令对应的 `package.json` 脚本不存在 | 自定义 `--commands` 写了不存在的脚本，或目标仓库缺脚本 | 修正命令或改用默认链 |
| `network_violation` | 验证链外联审计命中黑名单 | 目标仓库测试访问未允许的域名 | 调整允许域名或 no-proxy 配置（见下方） |
| `BUDGET_EXHAUSTED` | 运行预算不足以继续 | 单仓/运行预算耗尽，未开始的工作被跳过 | 提高运行预算或缩小单次范围 |
| `ROLLBACK_GRANULARITY_DEGRADED` | 单元回滚不可用，降级整仓回滚 | 缺检查点或回滚路径异常 | 检查工作区脏状态；必要时用整仓逃生路径 |

> 平台运行列表可按失败阶段与可重试类型筛选；`deterministic`（需研判）不提供一键重试，`transient`（环境 / 网络类）可按受约束重试入口重跑。

## 修复后验证失败（本次引入）

**症状**：运行 / PR 报告显示验证失败并已回滚；失败命令输出表明编译、类型或测试断言失败；平台归因为 `VERIFICATION_FAILED` + `deterministic`。

**原因**：依赖升级引入破坏性变更，或默认链 / 自定义链中的命令本身失败（测试用例、类型不兼容、构建脚本报错等）。AI 研判只给出建议，不替代人工确认。

**修复**：

1. 打开 `dependfix-reports/` 最新 Markdown / JSON 报告，定位失败命令与截断后的输出摘要。
2. 在本机 / 容器内复现该命令，判断是否为本次依赖升级引入。
3. 若属该告警的破坏性升级：保留人工处理，或用 `--override-protect` 把目标包加入 overrides 保护名单（阻止自动写入该包的 override，见 [CLI 使用](../guide/cli.md)）；若属自定义验证链配置错误：修正 `--commands` 或 `--mirror-ci-scripts`。
4. 需要缩小回滚影响面时使用默认 `--rollback-granularity unit`；需要整仓兜底时用 `--rollback-granularity repo`。

**验证**：修正后重跑 `dependfix fix-and-pr --repo owner/repo --github-token $GITHUB_TOKEN`；报告显示验证通过并生成 / 更新 PR。

## 既有失败（基线红）与交付降级

**症状**：修复前基线采样就失败同一命令；修复后仍失败，但报告标为 `PRE_EXISTING_FAILURE`（不归因本次改动）；或平台显示基线红交付被跳过 / 转 issue / 草稿 PR。

**原因**：目标仓库默认分支本身已有失败（例如长期红测试、损坏的 lockfile）。以下情形**不**视为既有失败豁免：安装命令超时 / OOM / 终止未确认（环境受限）；目标仓库默认分支 CI 全绿而本地验证红。

**修复**：

- 默认 `skip`：回滚改动并留痕，不自动交付。
- 需要留单跟进：CLI 用环境变量 `DEPENDFIX_ON_BASELINE_RED=issue`，GitHub Action 用 `on-baseline-red: issue`，平台在仓库设置的「基线红交付载体（`baselineRedCarrier`）」选择 `issue`；按「仓库集 + 失败命令集」指纹开 issue（同指纹只开一次，需 `issues: write`），改动仍回滚。
- 需要草稿 PR：CLI 设 `DEPENDFIX_ON_BASELINE_RED=draft`，Action 用 `on-baseline-red: draft`，平台仓库设置选 `draft`；不回滚、照常提交并建草稿 PR，正文带既有失败说明。
- 若默认分支 CI 已红而非本次引入，可保留既有失败豁免；健康检测结果以报告 / PR 正文的 CI 口径为准。

**验证**：查看报告 `PRE_EXISTING_FAILURE` 条目与平台运行详情的「交付跳过」/ 载体链接；重跑时基线红状态与处置档位一致。

## 安装超时 / OOM（环境受限）

**症状**：`ENVIRONMENT_ERROR`、`execution_timeout`，或日志出现 `gyp ERR!` / OOM / 命令被信号终止。

**原因**：默认 `DEPENDFIX_VERIFY_TIMEOUT_MS` 为每条验证命令 10 分钟、`DEPENDFIX_INSTALL_TIMEOUT_MS` 为 5 分钟；容器内存不足（默认建议 ≥ 8 GB）、网络不可达、缺少编译工具链都会表现为环境性失败。

**修复**：

1. 检查运行资源与容器内存上限（参考 [Docker 部署 · 资源规格](../guide/deployment.md#资源规格)）；容器内存不足会直接 OOM。
2. 网络不可达时配置 registry 镜像或代理（见 [平台环境变量](../reference/platform-environment.md) 的 `SANDBOX_NPM_REGISTRY` / `DEPENDFIX_ALLOWED_DOMAINS`）。
3. 单条命令确需更长时间时显式调高 `DEPENDFIX_VERIFY_TIMEOUT_MS`（10 秒–30 分钟），不要超过整体运行预算。
4. 缺少原生编译链时使用 full 镜像变体或带 prebuilt 的依赖版本（见 [Docker 部署 · 镜像变体](../guide/deployment.md#镜像变体-默认-slim-与-full-工具链)）。

**验证**：重跑后命令在超时内完成、报告不再出现环境受限摘要；平台运行详情 `memory_max_bytes` / `peak_rss_bytes` / `oom_killed` 无异常。

## 原生模块安装失败（`gyp ERR!` / `allowBuilds`）

**症状**：安装阶段日志出现 `gyp ERR! find Python`、`native module build failed`，或包本身带 prebuild 却仍触发 `node-gyp rebuild`。

**原因**：先区分两类根因（完整对照与命令见 [平台镜像工具链变体设计 §5.2](../design/governance/platform-image-variants.md)）：

- **目标仓库 `allowBuilds` 误配**：`pnpm-workspace.yaml` 用 `allowBuilds` 批准了自带 prebuild 的包（如 `better-sqlite3: true`），pnpm 11.18 仍执行隐式 `node-gyp rebuild`，slim 镜像无 `python3` 即失败；日志停在 `find Python`，尚未进入编译。
- **上游确实需要编译**：包没有当前平台 prebuild，或源码与当前 Node 不兼容（如旧版 better-sqlite3 在 Node 26 报 V8 API 错误），才会真正需要编译链或升级依赖。

**修复**：

1. 在目标仓库内确认包是否自带 prebuild 与 `allowBuilds` 配置：`gypfile: false` 且 `prebuilds/linuxmusl-x64.node` 存在时，将 `allowBuilds.better-sqlite3` 设为 `false` 使用包内 prebuild，无需 full 变体。
2. 确认缺当前平台 prebuild 且 Node 兼容时，改用 full 变体（[Docker 部署 · 镜像变体](../guide/deployment.md#镜像变体-默认-slim-与-full-工具链)），或改用带 prebuilt 的依赖版本。
3. 编译阶段报 Node / V8 API 错误时，升级或替换依赖（或等上游修复），full 变体不能解决上游源码不兼容。
4. 不使用 `--ignore-scripts` 绕过构建授权检查；本平台不代改目标仓库配置。

**验证**：重跑安装后不再出现 `find Python` / `node-gyp rebuild`；走包内 prebuild 时可在目标仓库执行 `node -e 'const D=require("better-sqlite3"); new D(":memory:").prepare("select 1").get()'` 确认可加载；仍失败时保留完整 `prebuild-install` / `node-gyp` 日志以区分是否进入了编译阶段。npm/npx 保留回归见 [平台镜像工具链变体设计 §3.3](../design/governance/platform-image-variants.md)（slim / full 均保留 npm/npx；未取得实仓新回执时不声称实仓复验）。

## 目标仓库 CI 口径不一致

**症状**：PR 正文 / 报告出现「CI 口径：不一致（CI 运行、本次未执行：test）」或「未能读取 CI 配置」。

**原因**：引擎本地验证链与目标仓库 CI 的 workflow 命令集不重合；或目标仓库没有 GitHub Actions workflow、YAML 不可解析。默认链含 `typecheck` 而 CI 未跑时会在正文另行披露（属本次更严格，不是失败）。

**修复**：

1. 需要对齐 CI 独有脚本时开启 `--mirror-ci-scripts`（Action `mirror-ci-scripts`）；它只追加最多 3 条 `pnpm/npm/yarn` 脚本，**整链替换**请用 `--commands`。
2. 自定义 `--commands` 会替换默认链：需显式保留 `install` / `lint` / `build` / `typecheck` / `test` 中需要的条目。
3. 无 GitHub Actions 的仓库属正常降级，报告只作披露、不阻断；但「默认分支 CI 全绿」会在本地验证红时否决既有失败豁免。

**验证**：重新运行后检查报告 / PR 正文的 CI 口径区块：`一致` 或如实披露 `不一致` / `无法比对`；默认分支健康预检失败时正文标注「非本 PR 引入」。

## 外联审计拦截（network_violation）

**症状**：验证阶段测试失败并记 `network_violation`，或沙箱执行报外联禁止。

**原因**：执行期外联审计（`DEPENDFIX_NETWORK_AUDIT`，默认开启）对未列入白名单的域名按 deny-by-default 阻断；目标仓库测试使用 nock / 本地 mock 时，审计代理可能拦截 `CONNECT`。

**修复**：

- 常规外联域名加入 `DEPENDFIX_ALLOWED_DOMAINS`（只写裸 host，支持 `*.example.com`）。
- 目标仓库测试需要绕过代理的 mock 域名加入 `DEPENDFIX_AUDIT_NO_PROXY`（裸 host，逗号分隔；该名单完全绕过审计，仅用于测试 mock，记录进报告 `networkAuditExemptHosts`）。
- 沙箱内安装源被阻断时配置 `SANDBOX_NPM_REGISTRY`（自动并入出站白名单）。
- 不建议为排障全局关闭 `DEPENDFIX_NETWORK_AUDIT`：沙箱 fix / fix-and-pr 会因此被拒绝。

**验证**：重跑后 `network_violation` 消失；报告显示生效的豁免 / 出站名单。

## 快速定位命令

```bash
# 查看最新报告目录（失败命令、验证结论、CI 口径）
ls -t dependfix-reports/*/*.md | head
# 平台运行详情日志与失败字段（需要只读 API 密钥，见 API v1）
curl -sS -H "Authorization: Bearer dfk_xxx" https://<host>/api/v1/runs/<id>
```

平台运行列表支持按失败阶段（`source` / `clone` / `install` / `fix` / `verify` / `deliver` / `runtime` / `cleanup`）与可重试类型筛选；`deterministic` 类失败需人工研判后再重试，`transient` 类可用受约束重试入口。
