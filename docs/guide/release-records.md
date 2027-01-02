# 发布记录

> 各版本发布执行记录（发布包 / tag / 发布后复核 / 镜像 / 校验和）。发布流程、门禁与回滚口径见 [发布指南](release.md)；1.0 门槛台账见 [就绪度台账](../design/governance/release-1.0-readiness.md)。
>
> 迁出说明（2026-11-15）：本页前两节（0.7.0 / 1.0.0）自 `release.md` 的「后续版本」段按连续尾部章节迁出，避免主指南越过行数健康窗口；正文保序，锚点标题不变。

## 各版本记录

### 0.7.0 发布记录（2026-11-02 已执行）

> 目的：补发 `--version` 元数据修复并演练更新后的发布链；锚版本 `0.7.0` 由 `release:plan` 推导（不人工降级为 patch）。**执行方式 = 本地手动发布**（用户 2026-11-02 执行）：发布 4 个 npm 包 + 六个 tag + GitHub Release；镜像另经 `docker.yml` 派发（`--ref v0.7.0`，`platform_version=0.5.0`，运行 `41439905381` success）补齐 `platform-0.5.0`，GHCR / Docker Hub 客户端复核仍 blocked；ACR health 已通过（见 [发布指南 Docker 镜像复核](release.md#docker-镜像复核-0-6-0-0-7-0)）。1.0.0 的差异清单与发布说明骨架见 [1.0.0 发布清单与发布说明骨架](release-1.0.md)。

**发布前门禁（2026-11-01 实测）**

1. `pnpm run check:release-security` PASS：Code Scanning 开放 **0 条**（此前命中的 high `js/incomplete-multi-character-sanitization` = alert 30 已 `fixed`）；Dependabot 开放 2 条 moderate / low（不阻断）。
2. `pnpm verify:changelog` / `pnpm run gates:docs`（20 项）/ `pnpm run lint:check`（0 error）/ `pnpm typecheck`（7 项目）/ 全量 `pnpm test`（5713 passed）全绿。
3. `pnpm release:preflight --out-dir=artifacts/m54.2/preflight` PASS（2026-11-02 复跑留证）：临时工程安装后 `dependfix --version = 0.7.0`（= cli 包版本，元数据修复在打包产物上成立）；`preflight.json` 中 `version` 为 `0.7.0`。

**发布的版本与 tag（2026-11-02）**

| 通道 | 版本 | tag / 产物 |
|:--|:--|:--|
| `dependfix`（CLI，锚版本） | `0.7.0` | `dependfix@0.7.0` + `v0.7.0` |
| `@dependfix/core` | `0.7.0` | `@dependfix/core@0.7.0` |
| `@dependfix/engine` | `0.6.0` | `@dependfix/engine@0.6.0` |
| `@dependfix/mcp` | `0.3.1`（传导） | `@dependfix/mcp@0.3.1` |
| `@dependfix/platform` | `0.5.0`（tag-only） | `@dependfix/platform@0.5.0`；镜像 `platform-0.5.0` 已由 dispatch `41439905381` 发布（含 `latest` / 日期 / `sha-a049a56`）；health 已由 ACR 验证，双架构未验证 |
| `@dependfix/skills` | 无改动不发布 | — |

六个 tag 均指向发布提交 `a049a561`（`chore(release): 0.7.0`）；GitHub Release `v0.7.0` 为 Latest、非 prerelease（`gh release view` `createdAt` = `2026-11-02T10:33:46Z`）。

**发布后复核（2026-11-02 实测）**

- `npx --yes dependfix@0.7.0 --version` → `0.7.0`，**关闭** 0.6.0 的 `--version` 报 `0.1.0` 缺陷候选（tarball / 全局两路由见 [发布指南](release.md) 的 release:preflight 段与 2026-11-01 预演记录）。
- 发布物审计：`pnpm audit --prod --audit-level=moderate --ignore-registry-errors --registry=https://registry.npmjs.org` → exit 0（1 low + 1 被忽略的 moderate = `minimatch`，见[安全规范 §5.7](../standards/security.md#_5-7-无可用修复版本漏洞的审计豁免-audit-ignore-2026-10-05)）；Dependabot 开放 2 条（`minimatch` medium #126 / `deepmerge` low #125）；Code Scanning 开放 **0** 条 → **非豁免 critical / high = 0**。
- 远端镜像：**`platform-0.5.0` 已发布**（dispatch `41439905381`，`--ref v0.7.0` + `platform_version=0.5.0`；四标签、双架构 manifest `sha256:71f6633…a244f1`、build 22m03s）；本环境无法直连 GHCR / Docker Hub（401 / 超时）；`/api/health` 已经 ACR 冒烟验证，**双架构与客户端 manifest 校验未通过**（ACR tag 单架构，见 [发布指南 Docker 镜像复核](release.md#docker-镜像复核-0-6-0-0-7-0)），不记为通过。
- `dependfix@0.6.0` 是否 `npm deprecate`：**未执行**（属用户决策项）。0.7.0 的 Release 正文只含「本轮发布包 + 根 CHANGELOG」，**未包含** 0.6.0 `--version` 缺陷说明与升级指引，也不含指标段。

**产物校验和（`npm view <pkg> dist.integrity`，2026-11-02）**

```text
dependfix@0.7.0          sha512-1yaQaIJ0jr1EeOLS5pXfCN+pHEoYFaWahlQwtIkW87dZOwcD6Yxi4pJnrWrhIFQmroW+SbA/UtelKNCiTHx3OQ==
@dependfix/core@0.7.0    sha512-kDOTkqiz3aae9f/SNyQS6L3Iv1kwpTpA/ZDrnv/Z9U+1DoGarSSPVvZYMREhrhzDLDwKo36cFWG28+wPH9U5jQ==
@dependfix/engine@0.6.0  sha512-stlo8Kg4BheQVTSC54KtKfX4Rgm8TUlPwSbRDmW1hwTKFPCNHPHmG6A2s0yrL/YrkaSwL1LHVHrG+C3lgUH2Gw==
@dependfix/mcp@0.3.1     sha512-9ONe8HKXgFBIUPMoxWTHrlUqH6yUPXq86Uo6Mi8xVmsWfbXVGWBaHCKo4Aq2xeLgv3WBuQAgMiDZyJJAEBRCZA==
```

本轮只采集 `dist.integrity`；tarball `sha256sum` 与 `@dependfix/skills` 预演 tarball **未采集**（手动发布通道未留 tarball 归档），客户端 `RepoDigests` 未取得（manifest list digest 见运行日志 `sha256:71f6633…a244f1`）。三者随 1.0.0 发布一并归档。

**回滚**

- npm：`npm deprecate dependfix@<bad> "<说明>"` 后发修复版；**不要** `npm unpublish`（24 小时限制且破坏已有安装）。
- git tag / Release：删除错 tag（`git push origin :refs/tags/<tag>`）后按修复提交重打；Release 用 `gh release delete` 重建。
- Docker：用 `docker buildx imagetools create` 把 `latest` / `platform-x.y.z` 重指旧 digest，再重跑 docker workflow。
- 数据库：本轮无迁移，不需要备份恢复。

回滚面（npm / git tag / GitHub Release / `@v1` / Docker / 数据库）的逐面演练记录见 [1.0.0 发布清单 §5.1](release-1.0.md#_5-1-演练记录-2026-11-02)。

### 1.0.0 发布记录（2026-11-07 已执行）

> 目的：发布首个稳定版（semver 承诺生效）。**执行方式 = `release.yml` 的 OIDC dispatch**（用户 2026-11-05 决策），不使用本地手动通道；差异面与发布说明骨架见 [1.0.0 发布清单](release-1.0.md)。

**发布链两次失败与修复（过程记录）**

| run | 失败点 | 归因 | 处置 |
|:--|:--|:--|:--|
| `42332948238` | `Pre-check release security alerts` | 仓库 secret `GH_PAT` 无法读取 Dependabot alerts（HTTP 403 `Resource not accessible by personal access token`，fine-grained 缺 `Dependabot alerts: read`） | 用户重配 `GH_PAT` 后门禁通过 |
| `42350661632` | `Run pnpm run test` | 版本提升后 `scripts/create-release-plan.test.mjs` 的「仓库当前为 0.x」断言失效（用例绑定仓库状态） | `f90c11b7`：`isPreMajor(version?)` 支持显式入参，用例按真实版本推导期望值并显式覆盖 0.x / 1.x |

发布提交链：`86108b60`（`chore(release): 1.0.0`，六包版本 + 七份日志）→ `f90c11b7`（用例修复）→ `83c966fd`（1.0.0 日志补首个稳定版 / 契约与迁移 / G8 / 已知限制，同时满足 `release:publish` 的 HEAD 锚点）。发布 run：`42351775424`（success）。

**版本与 tag（2026-11-07）**

| 通道 | 版本 | tag / 产物 |
|:--|:--|:--|
| `dependfix`（锚版本）+ `@dependfix/core` / `engine` / `skills` / `mcp` | `1.0.0` | 各自的 `<pkg>@1.0.0`；`dependfix@1.0.0` 另打 `v1.0.0` |
| `@dependfix/platform`（tag-only，不发 npm） | `1.0.0` | `@dependfix/platform@1.0.0` + 镜像 `platform-1.0.0` |

六个包 tag + `v1.0.0` 均指向 `83c966fd`；`v1` 滚动标签（annotated `097723a7`）同样解引用到 `83c966fd`，`uses: dependfix/dependfix@v1` 自此可用。GitHub Release `v1.0.0` 为 Latest、非 prerelease（`publishedAt` = `2026-11-07T07:38:22Z`），正文含发布包矩阵 + 根 CHANGELOG 1.0.0 段（首个稳定版 / 入口 / 契约与迁移 / G8 当日复算 / 已知限制 / 已知非目标）。

**发布后复核（2026-11-07）**

- 三路安装：`npx --yes --registry=https://registry.npmjs.org dependfix@1.0.0 --version` → `1.0.0`；全局安装（隔离 prefix）→ `1.0.0`；tarball 路由由 `release:preflight` 覆盖（发布前 `PASS`，`--version = 1.0.0`）。
- 发布物审计：`pnpm audit --prod --audit-level=moderate --registry=https://registry.npmjs.org` → 2 条（1 low + 1 条 §5.7 豁免 moderate = `minimatch`）；`pnpm run check:release-security` → **PASS**（critical 0 / high 0 / moderate 1 / low 1）。口径：该命令审计工作区生产依赖图，不是逐包 tarball 审计；镜像面归 G7 复核。
- 本机 `npm` 默认 registry 为 `registry.npmmirror.com`，发布后短时间内尚未同步 1.0.0（`npm view` 404）；官方 registry 已是最新，复核须显式 `--registry=https://registry.npmjs.org`。

**产物校验和（官方 registry `dist.integrity`，2026-11-07）**

```text
dependfix@1.0.0          sha512-F3KrS2AQjio1kG49zlchTudnr+j8yEq09rcbCfUL804TSt6cUJMUywIWzsYG6x/GP7pyofQWeh90GoHXwYg1GQ==
@dependfix/core@1.0.0    sha512-OBTEZe6MBdoKk54XkhUB2mcLS26sMyii7AMz8iC4Dy7ct+aldiaT/1PhO7TjGpmyqtVHpd/gvmnfAqb6q31z9g==
@dependfix/engine@1.0.0  sha512-Kz9LF1NPzT7lM5OCZtCfFRFL7jEGcu84sk5PZAlkom4ns1TduyhI5oem+LAv/KpG93IYm7PI9ViZz65YiniG9Q==
@dependfix/skills@1.0.0  sha512-dfntb5ntotpnfnR8GBgKDHLhJfgI3nq8g2PERuEFUYLnvZHnIp17FPPOJb6YIbKvMaJf1tPw2yJghVMa6AUwbw==
@dependfix/mcp@1.0.0     sha512-jxwzrIKjuD+kuMn3zWrvreCuNUEWPrcrecsEQU5RHKEM1Lh6Rxp/yzr+dQ69axy3SRUqhvigeDNcMRvmmWiOtA==
```

**归档范围说明**：0.7.0 段承诺「tarball `sha256sum` / `@dependfix/skills` 预演 tarball / 客户端 `RepoDigests` 随 1.0.0 一并归档」，本轮改为以官方 registry 的 5 条 `dist.integrity` 作发布物指纹；tarball `sha256sum` 与 `RepoDigests` 未采集（本地发布通道不产 tarball 归档，镜像客户端 manifest 受 GHCR / ACR 权限限制）。

**镜像（`platform-1.0.0`，2026-11-07 发布）**

- **原 QEMU 方案失败**：`docker.yml` 原在单 job 内用 QEMU 跨架构构建，`42351771958`（push 自动触发）与 `42352117141`（release 派发）同时卡在 Nuxt `Bundling client` 近 4 小时，双双触 240 分钟上限被取消，**未产出任何镜像 tag**。
- **方案改为原生多架构**（参照 caomei-auth，`c13f1714`）：amd64 用 `ubuntu-latest`、arm64 用 `ubuntu-24.04-arm` 原生构建，各自 `push-by-digest`，再由 `merge` job 用 `buildx imagetools create` 合成三个 registry 的 manifest。
- **发布 run 链（镜像流水线三次迭代）**：`42371180834`（三仓库 manifest 均产出，merge 的 README 同步因缺 `actions/checkout` 红）→ `42372575641`（补 checkout 后全绿）→ `42373335914`（新增双架构回读门禁 `f7917cab`，全绿）→ `42375268994`（无 `platform_version` 的验证派发暴露 `imagetools create` 不支持 `--annotation`）→ `42376062304`（改为构建阶段写 OCI 标签后，无版本派发全绿：3 tag × 3 仓库 9/9 双架构、无 `platform-` 标签）→ `42376735406`（全绿，但 OCI `version` 仍取 ref 名 `master`）→ **`42381362295`（最终发布 run，全绿，`version=1.0.0`）**。
- **双架构证据**：`42381362295` 中三个 registry × 4 个 tag（`latest` / `2026-11-07` / `platform-1.0.0` / `sha-5c81058`）经 `imagetools inspect --raw` 回读，**12/12 均为 `linux/amd64 + linux/arm64`**；镜像配置 `org.opencontainers.image.version = 1.0.0`（构建日志实测）。
- 镜像 `BUILD_COMMIT = 5c810587…`（派发时 master HEAD，平台代码即 1.0.0）、`BUILD_VERSION = 1.0.0`；耗时（`42381362295`）：QA 4m09s / arm64 5m09s / amd64 3m38s / merge 1m45s；同流程其他轮次为 `42373335914` 3m30s / 1m10s / 2m21s / 1m50s，`42376735406` amd64 **41m32s**（未命中缓存）——**单架构耗时波动约 1m-42m**，故 `timeout-minutes` 取 90 分钟。
- **已知限制**：ACR 个人版按 tag 行为依推送路径而变（0.5.0 为单一 amd64；1.0.0 起 index 回读为双平台，客户端在 amd64 主机按 tag 只取 amd64，arm64 主机未实测）；provenance 三仓库统一关闭（ACR 拒绝 OCI attestation，`imagetools create` 无法跨 registry 传递），1.0.0 起 GHCR 镜像不带 provenance 证明。

### 1.1.0 发布记录（2026-11-15 已执行）

> 目的：发布 1.0.0 之后的第一个 minor（沙箱执行器可用性、平台页面减法、执行可靠性改进）。**执行方式 = `release.yml` 的 OIDC dispatch**（用户 2026-11-15 授权）。

**版本与 tag（2026-11-15）**

| 通道 | 版本 | tag / 产物 |
|:--|:--|:--|
| `dependfix`（锚版本）+ `@dependfix/core` / `engine` / `mcp` | `1.1.0` | 各自的 `<pkg>@1.1.0`；`dependfix@1.1.0` 另打 `v1.1.0` |
| `@dependfix/platform`（tag-only，不发 npm） | `1.1.0` | `@dependfix/platform@1.1.0` + 镜像 `platform-1.1.0` |
| `@dependfix/skills` | 保持 `1.0.0` | 本轮无代码变更，不进入发布链路 |

五个包 tag + `v1.1.0` 均指向发布提交 `80883880`；GitHub Release `v1.1.0` 为 Latest、非 prerelease（`createdAt` = `2026-11-15T08:47:48Z`），正文含发布包矩阵 + 根 CHANGELOG 1.1.0 段。

**发布链**

- 版本推导：`release:plan` 从 `v1.0.0` 基线推导 5 包 minor（`v1.0.0..HEAD` 内 feat 53 / fix 35，无 breaking）。
- 本地流程：`release:version` → `pnpm changelog` → 提交 `chore(release): 1.1.0` → `release:preflight`（`--version = 1.1.0`）→ 门禁全绿（lint / css lint / gates:docs / typecheck / test / build）→ 推送 → `gh workflow run release.yml`。
- 发布 run `43695710933`（workflow_dispatch）success，run 本身约 6 分钟（`08:41:52Z` → `08:47:58Z`；含全量 test 与平台构建）。

**发布后复核（2026-11-15）**

- npm（**官方 registry**）：`dependfix` / `@dependfix/core` / `@dependfix/engine` / `@dependfix/mcp` = `1.1.0`；`@dependfix/skills` 保持 `1.0.0`。本机默认 registry 为镜像站，复核须显式 `--registry=https://registry.npmjs.org`（skills `1.0.0` 在镜像站仍未同步，与 1.0.0 发布记录同现象）。
- 镜像：dispatch run `43696172095` 全绿（QA / amd64 / arm64 / manifest / smoke），push run `43695701428` 同步产出 `latest` / 日期 / `sha-*`。
- 安全：发布前门禁 PASS（critical 0 / high 0 / moderate 1 / low 1）。

**`post-release-smoke` 首次真实运行（回填未证实项）**

- run `43696172095` 的 `Post-release smoke (amd64)` / `(arm64)` 均 **success**（原生 runner，非 QEMU）。
- `/api/health` = `{"version":"1.1.0","commit":"80883880c7016b093c4721cc5a8b2d51eef102a0","schema":"ok"}`（两架构一致）；业务表 15；迁移专用模式通过。
- `Login to GitHub Container Registry` success → 私有 GHCR `packages: read` 可用；`Scan historical image tags` 在 **amd64 腿** success（工作流条件 `matrix.arch == 'amd64'`，arm64 腿不执行该步；全量历史 checkout）；summary 正文 API 不可读，输出形态已在本地 401 场景实证。
- **仍未证实**：冒烟失败分支（Job Summary / `::warning::` 可见性）本轮无失败样本。

**回滚**：逐面命令与判据见 [1.0.0 发布清单 §5.1](release-1.0.md#_5-1-演练记录-2026-11-02)（npm `deprecate` / tag / Release / 镜像 tag 回退）；本轮**未执行**任何回滚演练。

**`@v1` 标签状态（2026-11-15 冻结）**

`v1` 于 2026-11-15 由 `83c966fd`（1.0.0）**补移到 `80883880`（1.1.0）后冻结**（annotated tag 重建为 `a13fe3ac`，force push 推送）。此后 `v1` 不再随发布移动：用户示例改用具体版本 `@v1.1.0`，版本更新由目标仓库的 Dependabot / Renovate bump 引用（决策与理由见 [发布指南 Action 引用策略](release.md#action-引用策略)）。

**产物校验和（官方 registry `dist.integrity`，2026-11-15）**

```text
dependfix@1.1.0          sha512-u1qUwgP3ozU0eqoSK0ZqqElKkCg6yGAEcs+09jzLzhvZuV/N42I02x/E9ZRppTQgKeT3M2CjANrNaIKS7zscLg==
@dependfix/core@1.1.0    sha512-aH9+Hii6Kmay42Jtiw4sQ8xkXA9zBL3PiAfC5QqYQ6CWFCSY2pGE02taNXO8HuevdxCCg9zsDArt/rFGriDTlA==
@dependfix/engine@1.1.0  sha512-3IFpwnWJnLXvbgXwFnYLuq5xbgmw0zbVpPhnQehtBSgdwaCrQKIJ8f0qT1azGHRk22rke6OWvYO1ajMlCqkFWw==
@dependfix/mcp@1.1.0     sha512-oPxBx/TnjW703V5c9RreoACgR84uM2xStXzSWn5/SheK4hghF5TDAI2G+37HdOHXuYYnloxKIxbyvGOeHhkepg==
```

### 1.2.0 发布记录（2026-11-21 已执行）

> 目的：发布 1.1.0 之后的 minor（执行面安全与交付流程、平台对外只读观测面、运行日志复盘与执行成本改进、沙箱可用性、规划文档模型 v1）。**执行方式 = `release.yml` 的 OIDC dispatch**（用户 2026-11-21 授权）。

**版本与 tag（2026-11-21）**

| 通道 | 版本 | tag / 产物 |
|:--|:--|:--|
| `dependfix`（锚版本）+ `@dependfix/core` / `engine` / `mcp` | `1.2.0` | 各自的 `<pkg>@1.2.0`；`dependfix@1.2.0` 另打 `v1.2.0` |
| `@dependfix/platform`（tag-only，不发 npm） | `1.2.0` | `@dependfix/platform@1.2.0` + 镜像 `platform-1.2.0` |
| `@dependfix/skills` | `1.1.0` | `@dependfix/skills@1.1.0` |

六个包 tag + `v1.2.0` 均指向发布提交 `6a28ad0f`；GitHub Release `v1.2.0` 为 Latest、非 prerelease（`publishedAt` = `2026-11-21T13:35:07Z`），正文含发布包矩阵 + 根 CHANGELOG 1.2.0 段（含「支持面变更」与「已知限制」）。

**发布链**

- 版本推导：`release:plan` 从 `@dependfix/mcp@1.1.0` 基线推导六包 minor。唯一 breaking 为 `b33746f4`（仅抬 `engines.node` 补丁下限），按 2026-11-21 用户决策「保留历史 + engines-only 按 minor」处理，计划正文注明并披露支持面；工具侧修正为 `790557e7`（删除大版本线 / 新增约束 / 改名块保守回退 major）。
- 本地流程：`release:version`（1.1.0 → 1.2.0；skills 1.0.0 → 1.1.0）→ `pnpm changelog` → 根 1.2.0 段补支持面变更与已知限制 → `release:preflight`（`--version = 1.2.0`）→ 提交 `6a28ad0f` → push → `gh workflow run release.yml`。
- 发布 run `44909024180` success，`13:28:27Z` → `13:35:13Z`（约 6m46s）；`verify:changelog --fresh` 在手工补段后仍通过（手工段用纯段落，避免被条目集合比对计为「多出项」）。

**发布后复核（2026-11-21）**

- npm（官方 registry）：`dependfix` / `@dependfix/core` / `@dependfix/engine` / `@dependfix/mcp` = `1.2.0`；`@dependfix/skills` = `1.1.0`。本机默认 registry 为镜像站，复核使用 `https://registry.npmjs.org`；首次查询存在传播延迟，以 dist-tags 与 versions 双读命中为准。
- 安全：发布前门禁 PASS（critical 0 / high 0（豁免 0）/ moderate 1 / low 0；另有 stale 豁免告警：picomatch 台账无匹配 high 告警，不阻断）。
- 镜像：dispatch run `44909593356` 全绿（QA / Build amd64 / Build arm64 / Publish multi-arch manifests / Post-release smoke amd64+arm64）；`platform-1.2.0` 已产出。
- push 触发的 docker run `44909002178` 全绿（QA / amd64 / arm64 / manifests；`post-release-smoke` 因无版本入参按预期 skipped），同步产出 `latest` / 日期 / `sha-*` 标签。
- `post-release-smoke`（run `44909593356`）两架构均 success，`/api/health` = `{"version":"1.2.0","commit":"6a28ad0fa07ce3fd4ac439775f33bf4970db0796","schema":"ok"}`（原生 amd64 / arm64 runner）。

**回滚**：本轮未执行回滚演练；逐面命令与判据见 [1.0.0 发布清单 §5.1](release-1.0.md#_5-1-演练记录-2026-11-02)。

**产物校验和（官方 registry `dist.integrity`，2026-11-21）**

```text
dependfix@1.2.0          sha512-muhLd7UDgSIEdgcN9aROu/UfRmfxw7IyhfIy/SD0FUkp35WJuuSiRno5FsAXM/5hqxiiIQKOeMvW2NMp5PWu1w==
@dependfix/core@1.2.0    sha512-Pl2Duoyp4uZVNwYtCA5jQlQ0XxVUvcJam2Vvzh+3Qkm4QYAIFncoLZpo2ZN22IBglRLqV8G/vHh3kSs+2tnLMQ==
@dependfix/engine@1.2.0  sha512-0vZbKnXnsbTyyycO8HeXewEuvCgtUjzRoAX5mp1zOde+O7QOFsdrPv3elU1bJ9NRnKszMLfID7UMGY3moRgLqw==
@dependfix/mcp@1.2.0     sha512-hQWbxcODlBm8Vmgi2tMQzSpbuljPENG+hKcqJqxiGbKifE64Zp9UrmV/Z1taFBYeFemsb1gMIaHxJj+SfLeBgQ==
@dependfix/skills@1.1.0  sha512-H8wQrntFg0nSKdbT1SHIFDqFVGeLKHjRDMwVgvwhEUlSlEUT1HURVs0gVKT3uMrdF2jZZGk7KOTM7lFHF3gf1g==
```

**已知限制**：见根 CHANGELOG 1.2.0「已知限制」段（真实环境矩阵 pending / 沙箱 fix 全链未取证 / MCP remote 仅 mock / PR Check provider 原生日志未接入 / ACR arm64 未实测 / 镜像冒烟失败分支无样本）。

### 1.3.0 发布记录（2026-12-07 手动发布）

- **发布方式**：用户指令「周回归通过后发布」；Weekly Regression run `47683363943` success 后手动 `workflow_dispatch`（非 schedule 自动版本轮）。
- **版本**：`dependfix` / `@dependfix/core` / `@dependfix/engine` / `@dependfix/platform` 1.3.0（platform tag-only）；`@dependfix/mcp` 1.2.1。
- **证据**：发布提交 `2cf2a161`；release run [`47684420367`](https://github.com/dependfix/dependfix/actions/runs/47684420367)；GitHub Release [`v1.3.0`](https://github.com/dependfix/dependfix/releases/tag/v1.3.0)；Docker run `47685053870` success；npm 版本已回读可解析。
- **说明**：本次为手动通道，不改变 `schedule` 首窗口的失败记录；定时窗口取证由 backlog 延期项继续。

### 1.3.1 发布记录（2026-12-13 手动发布）

- **发布方式**：用户指令「时区可用则加上；改完手动发布一次」；定时发布显式时区修正 `9009ea10` 后手动 `workflow_dispatch`（非 schedule 自动版本轮）。
- **版本**：`dependfix` 1.3.1（锚版本）；`@dependfix/core` / `@dependfix/engine` / `@dependfix/platform` 1.4.0（platform tag-only）；`@dependfix/skills` 1.2.0；`@dependfix/mcp` 1.3.0。
- **证据**：发布提交 `1fd57d2f`；release run [`48999508308`](https://github.com/dependfix/dependfix/actions/runs/48999508308)（Release job 6m42s，run 整体 6m48s，success）；GitHub Release [`v1.3.1`](https://github.com/dependfix/dependfix/releases/tag/v1.3.1)；Docker dispatch run `49000202533` success（2026-12-12T17:07:27Z）；npm registry `latest` 已回读可解析（core / engine / skills / mcp / dependfix）。
- **说明**：`check:release-security` PASS（critical 0 / high 0）；保留 stale 豁免 warning（picomatch `GHSA-fc5q-39xc-vjpf`，修复线 `>=4.0.8` 尚未发布）。本轮为手动通道，不替代 schedule 窗口取证；本轮按旧传导策略（根包仅 patch 跟随）发布，2026-12-13 起根包改为跟随本轮最高 bump（见[发布管线设计 §4.1](../design/governance/release-pipeline.md#_4-1-依赖传导-替代-changeset-updateinternaldependencies-patch)），1.3.1 不回滚。发布提交标题 `chore(release): 1.4.0` 为手动轮按最高包版本命名，锚版本仍为 `dependfix@1.3.1`。本轮已消费全部待发布变更，下一 schedule 窗口预计为无变更短路。

### 2.0.0 发布记录（2026-12-19 定时发布）

> 目的：首次由 `schedule` 自动完成版本提升与发布的轮次；保持 2.0.0 已发布结果（不删除 tag / 不 unpublish），补齐 Node 声明支持基线收窄的发布说明与迁移披露。

- **发布方式**：`schedule` 自动发布（run [`50512833975`](https://github.com/dependfix/dependfix/actions/runs/50512833975)，`event=schedule`，`headSha=e5409d20`，创建于 `2026-12-19T16:44:44Z`，较计划 12:00Z 延迟约 4h44m，success `16:53:10Z`）；`workflow_dispatch` 未参与本轮。
- **版本**：`dependfix` / `@dependfix/engine` / `@dependfix/mcp` / `@dependfix/skills` 2.0.0；`@dependfix/platform` 2.0.0（tag-only，镜像 `platform-2.0.0`）；`@dependfix/core` 保持 1.4.0（本轮无 core 变更，不发布）。
- **证据**：发布提交 `18386262`（`chore(release): 2.0.0 [skip ci]`，parent `e5409d20`）；GitHub Release [`v2.0.0`](https://github.com/dependfix/dependfix/releases/tag/v2.0.0)（`createdAt=2026-12-19T16:52:58Z`，`publishedAt=16:53:04Z`，Latest）；`v2.0.0`、`dependfix@2.0.0`、`@dependfix/{engine,mcp,platform,skills}@2.0.0` 均指向 `18386262`；npm 2.0.0 发布时间 `16:54:09Z`（dependfix）/ `16:54:12Z`（mcp）/ `16:54:51Z`（engine）/ `16:55:25Z`（skills）；Docker 派发 run [`50513688811`](https://github.com/dependfix/dependfix/actions/runs/50513688811) success（`updated_at=17:12:06Z`）。
- **破坏性变更与迁移**：触发提交 `0d773866`（`build(deps)!: 抬升 Node 声明支持基线并同步版本门禁`，含 `Breaking-Review: owner 2026-12-16 approved`）。六个 `package.json` 的 `engines.node` 由 `^22.23.5 || ^24.22.3 || ^26.13.1` 收窄为 `^22.24.0 || ^24.24.0 || ^26.15.0`，`apps/platform/docker/check-node-version.mjs` 的 22 / 24 线基线同步为 22.24.0 / 24.24.0、26 线保持 26.15.0。因该提交同时修改了非 `package.json` 的版本门禁脚本，未命中 `engines-only → minor` 例外，`release:plan` 判定 5 包 major；低于各线最低版本（Node 22.23.x / 24.22.x / 26.13.x-26.14.x）不再受支持，请升级到 Node.js 22.24.0+ / 24.24.0+ / 26.15.0+ 后使用。根 CHANGELOG 2.0.0 段已补「支持面变更」与迁移指引。
- **说明**：本轮按用户 2026-12-20 裁定保持 2.0.0，不删除 tag / 不 unpublish；随后加装 `schedule` major 人工确认门禁（详见[发布指南](release.md#定时自动发布-2026-12-01-已启用-push-仍未启用)与[发布管线设计 §4.9](../design/governance/release-pipeline.md#_4-9-定时发布-major-人工确认门禁-2026-12-20)），后续 `schedule` 遇到 major 将停下等待人工确认，常规 minor / patch 保持自动发布。

### 定时发布启用记录（2026-12-01 已启用）

> 目的：把定时自动发布从「配置内嵌但注释」转为受控启用，使每周发布不再依赖人工 dispatch，同时保留一键恢复手动的回滚开关。**执行方式 = 本地提交 workflow 与文档，推送 master 后生效**（用户 2026-11-15 决策「1.1.0 后观察 2 周启用」，观察窗 2026-11-29 到期；1.2.0 已于 2026-11-21 发布）。

**启用范围（2026-12-01）**

| 项 | 变更 |
|:--|:--|
| `.github/workflows/release.yml` | `on.schedule` 解注释（启用时 `cron: "0 12 * * 6"`（UTC）= 每周六 20:00 UTC+8；2026-12-12 改为 `cron: "0 20 * * 6"` + `timezone: "Asia/Shanghai"`，等价时刻、显式时区）；`on.push` **保持注释** |
| 生效前提 | **本 commit 已推送 master**（`schedule` 只在默认分支的 workflow 文件上注册；未推送则首个窗口不会发生） |
| 首个窗口 | **2026-12-05 20:00（Asia/Shanghai；启用时口径为 12:00 UTC）** |
| 观察窗口 | 启用后观察 2 个窗口；异常立即注释 `schedule` 恢复手动 |

**启用清单 8 项现状（2026-12-01 复核；逐项口径见 [发布指南](release.md#自动发布启用清单-1-0-0-后)）**

| # | 前置项 | 结论 |
|:--|:--|:--|
| 1 | 1.0 门槛 G1-G8 | G1 / G2 / G5 / G6 / G8 ✅；G4 / G7 ◐；**G3 ❌ `pending`（1.0 发布豁免延续，待外部资源，不宣称通过）** |
| 2 | 安全告警门禁 | `GH_PAT` 存在（2026-11-07 创建）；`check:release-security` 三处强制，1.2.0 run `44909024180` 绿 |
| 3 | 发布凭据 | 1.2.0 经 `release.yml` OIDC dispatch 发布成功（run `44909024180`），Trusted Publisher 与 `id-token: write` 已实证 |
| 4 | Workflow 权限 | `id-token` / `contents` / `actions` / `security-events` 四项就位 |
| 5 | 直推 master | 已验证可行：经典 protection API 对 ruleset 不可见（`/branches/master/protection` → 404），真实约束来自 active ruleset `19830813`（`include: ~DEFAULT_BRANCH`，rules = `deletion` + `non_fast_forward`，`bypass_actors: []`，无 PR / required status checks 要求）→ 普通 fast-forward 直推可行；force push / 删分支被禁止（`auto-version` 只用普通 push） |
| 6 | 版本与日志一致 | 1.2.0 run 的 `verify:changelog --fresh` 通过；`release:plan --check` 只读探测可用 |
| 7 | 回滚预案 | 已复核（见下「回滚口径复核」） |
| 8 | Action 引用 | `v1` 仍冻结在 `80883880`（1.1.0），1.2.0 发布未漂移 |

**回滚口径复核（2026-12-01 实测）**

- `npm deprecate --dry-run` **无副作用成立**：`npm 11.20.0` 下 `dry-run` 为真时不发 PUT（源码 `lib/commands/deprecate.js`），实测 `npm view dependfix@1.2.0 deprecated` 仍为空、`dist-tags.latest` 仍 `1.2.0`。
- 逐面回退命令（恢复手动 / git tag / npm 弃用 / 镜像 tag 重派 / Release 状态）已登记；证据与命令表落 `artifacts/m71.1/rollback-check.md`（gitignored，与 m54.4 同口径）。
- **未执行**任何破坏性回滚步骤（删 tag / unpublish / 删 Release）。

**首个窗口实测与后续取证**

- 2026-12-01 探测：`node scripts/create-release-plan.mjs --check` → `has_changes=true`（platform / engine / core minor、mcp patch），2026-12-05 首窗口为「有变更轮次」。
- **首窗口失败（2026-12-06 实测）**：run `47560880522`（headSha `f94aa3e3`）实际创建于 `2026-12-05T19:39:49Z`（较计划 12:00Z 延迟约 7h39m；GitHub schedule 为 best-effort），probe 判定 `has_changes=true`，但 `Pre-check release security alerts` 因新披露 high `GHSA-9qc3-h48f-7h96`（`@intlify/core-base`，#137）失败，未产出发布提交 / tag；该告警已由 `bcffd768` 修复。
- **时区显式化（2026-12-12 UTC / 2026-12-13 Asia/Shanghai）**：`9009ea10` 将 schedule 改为 `cron: "0 20 * * 6"` + `timezone: "Asia/Shanghai"`（GitHub Actions 原生 IANA 时区支持，2026-03 上线）；时刻不变，仅消除 UTC 换算歧义，**不改变** best-effort 延迟特性。
- **1.3.0 为手动发布（2026-12-07，用户指令「周回归通过后发布」）**：Weekly Regression `47683363943` success；发布提交 `2cf2a161`，release run `47684420367` success；GitHub Release `v1.3.0`，npm core / engine / dependfix 1.3.0 + mcp 1.2.1，platform tag-only；Docker `47685053870` success。该轮为 `workflow_dispatch`，**不替代** schedule 首窗口取证。
- **待回填**：无变更短路轮与有变更轮全链读数分开取证——1.3.1 已消费全部待发布变更；下一实际触发的 schedule 窗口（12-12 延迟运行则计入，否则顺延 12-19）预计走无变更短路；有变更轮改由下一有变更窗口回填。[backlog 延期项](../plan/backlog.md#延期-暂缓项)「定时发布首窗口取证」承接，回填点 [发布管线设计 §4.8](../design/governance/release-pipeline.md#_4-8-无变更周空跑短路-2026-11-25-d3-决策)。
- **残余边界**：`getUntaggedReleaseVersion` 仅检查 core 版本；若某轮仅 mcp / platform 变更且发布中断，更晚发布的 mcp / platform 未打 tag 不会被 probe 发现（根包按 publishOrder 先发布并打 tag，不受影响）——既有问题，后续评估扩展检查范围。
- 构建复用取证（发布提交 skip 条件 + cold / warm 读数 + 4 tag × 3 registry 回读矩阵）依赖窗口，读数在该项内回填。

### 定时发布人工审批门配置记录（2027-01-02，方案 C）

> 目的：保留每周六 20:00 定时发布，同时用 GitHub Environment 人工审批把定时触发与真正发布隔开，避免未授权自动发布；仅适用于 dependfix（不推广其它仓）。workflow 改动推送 master 后生效；本批不执行正式发布动作。

**环境配置（2027-01-02 API 实配）**

| 项 | 值 |
|:--|:--|
| Environment | `release-approval`（id `32961983698`；仓库 PUBLIC） |
| Required reviewers | `CaoMeiYouRen`（User id `40430746`）；`prevent_self_review=false` |
| Deployment branches | selected branches，仅 `master`（policy id `73743086`；`protected_branches=false`、`custom_branch_policies=true`） |
| Wait timer / secrets | wait_timer=0；environment secrets `total_count=0`（不配置环境 secrets） |
| 配置方式 | `gh api -X PUT .../environments/release-approval` + `POST .../deployment-branch-policies`；复验 `GET` 返回 reviewers / branch policy 一致 |

**Workflow 变更（`.github/workflows/release.yml`）**

- 恢复 `on.schedule`（`cron: "0 20 * * 6"` + `timezone: "Asia/Shanghai"`）；`on.push` 仍注释。
- 新增 `approval` job（`needs: probe`、`environment: release-approval`、`permissions: {}`（不请求 GitHub token）、无 `timeout-minutes` 覆盖），条件 = `schedule` && `probe` 成功 && `has_changes != 'false'` && `requires_manual_confirmation != 'true'`；仅在存在可发布变更且非 major / 探测异常时进入审批。
- `release` job：`needs: [probe, approval]`；条件为 `!cancelled() && (github.event_name != 'schedule' || (probe 成功 && has_changes != 'false' && requires_manual_confirmation != 'true' && approval.result == 'success'))`；`!cancelled()` 使 `workflow_dispatch` 在 `approval` 跳过时仍直接运行。
- 流程：`schedule → probe →（无变更：跳过 approval/release；major/异常：major-guard 失败并跳过；有变更且非 major：approval[release-approval 等待批准]）→ release（auto-version → 质量/文档/安全门禁 → publish/tag/Release/Docker）`。`workflow_dispatch` 跳过 probe/approval。

**行为与边界**

- 未批准：`approval` 处于 `Waiting`，`release` 不启动，因此不会 auto-version、不会打 tag、不会发布 npm / Docker / GitHub Release；
- 拒绝：`approval` 失败、run 失败，`release` 不运行；
- 超时：按 GitHub 文档，等待审批的 job 若 30 天未批准会自动失败，`release` 不运行；
- 审批人：`CaoMeiYouRen`（required reviewer）；审批入口：Actions run → **Review deployments** → `release-approval` → **Approve and deploy** / **Reject**；
- 临时停用：注释 `release.yml` 的 `schedule` 三行并推送 master（仅保留手动发布）；恢复：取消注释并推送 master；审批环境保留；
- 并发与等待：审批 job 处于 Waiting 时占用 workflow 级 `concurrency` 组（<span v-pre>`Release-${{ github.ref }}`</span>，`cancel-in-progress: false`），等待期间新的发布 run 会在同组排队，需先对遗留 Waiting run 执行 Reject / Cancel；
- 已知边界：GitHub 管理员默认可绕过环境保护（`can_admins_bypass=true`；REST API 未提供关闭字段；本仓为单所有者仓，审批人=管理员）；单审批人可用性；未来启用 `on.push` 前必须同步扩展 approval / probe 覆盖，否则 push 发布将跳过审批（当前 `on.push` 仍注释）。

**验证与 Review**

- 环境 API 复验：required_reviewers 含 `CaoMeiYouRen`；branch policy 仅 `master`；secrets 0。
- 单测：`pnpm exec vitest run scripts/release-major-gate.test.mjs` → 5 passed（schedule 恢复、approval 条件、release needs/if、major guard、workflow_dispatch 旁路）。
- 文档门禁：`pnpm run gates:docs` 23 项通过；`git diff --check` 通过。
- 独立 code-reviewer Review Gate Pass（安全角度：审批 gate 未被旁路、schedule/dispatch 条件、权限最小化）；工件 `artifacts/review-gate/2027-01-02-release-approval.md`。
- 首次真实审批将在下周六 20:00 Asia/Shanghai schedule 窗口（GitHub schedule 可能延迟）体现；本次不手动触发 schedule / workflow_dispatch。
