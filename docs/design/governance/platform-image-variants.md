# 平台镜像工具链变体（slim 默认 / full 回退）

> **状态**：✅ 已落地（2026-11-26，M68.1）
> **来源**：M68 主题 A「运行面安全与镜像供应链」首原子；候选来自 2026-10-18 运行镜像审计（同 digest 基础镜像 content size +约 110MB、disk +约 421MB）
> **关联**：`apps/platform/Dockerfile`、`apps/platform/docker/check-toolchain.mjs`、`apps/platform/docker/Dockerfile.toolchain`、`apps/platform/docker/smoke-test.sh`、[部署指南镜像变体](../../guide/deployment.md#镜像变体-默认-slim-与-full-工具链)

## 1. 问题

平台镜像曾长期内置 `python3` / `make` / `g++`。该工具链的唯一用途是**被修复仓库**的原生模块在
没有 prebuild 时回退 `node-gyp` 源码编译；平台自身没有任何运行期编译需求（`better-sqlite3` 的 musl
prebuild 已由 Nitro trace 打进 `.output`）。代价是：运行镜像的攻击面（编译器 / Python 解释器 /
可被不可信仓库调用的构建链）与体积（content size +约 110MB，disk +约 421MB）无条件承担，而
绝大多数仓库并不需要编译。

**目标**：默认平台镜像不含原生编译链；需要编译的仓库仍有一条**可判读、可切换**的 full 路径。
**非目标**：不改变 `sandbox-full` 的编译能力，不改基础镜像 tag / digest（除 §3.3 基座回归），不引入 QEMU，不改变目标仓库验证链语义。

## 2. 决策 D1：slim 默认 + full 回退（不引入独立 installer 容器）

| 方案 | 结论 | 理由 |
|:--|:--|:--|
| A. 独立 installer 容器（安装阶段在旁挂容器执行） | ❌ 不采纳 | 平台默认镜像**不内置 docker CLI**（M60.4 决策 D3）。installer 容器会迫使默认部署挂载 rootless socket，把「编译期一次性需求」变成常态化的 socket 暴露面，与 M60.4 / security §5.3 的默认最小化取向冲突 |
| B. 多阶段 + full 变体回退 | ✅ 采纳 | 同一 Dockerfile 经 `ARG` 切换基底（`executor-base-slim` / `executor-base`），单一 stage 定义不漂移；不与 docker socket 耦合；回滚只需切变体或拉回官方镜像 |
| C. 维持 full 默认 | ❌ 不采纳 | 攻击面与体积长期由「少数需要编译的仓库」决定，与「运行面安全」主题相反 |

方案 B 的代价是**能力默认关闭**，因此必须同时交付三件事：full 变体可获取、变体可判读、失败提示可落地（§3-§4）。

## 3. 交付形态

| 镜像 / 变体 | 基底 stage | 编译链 | 获取方式 |
|:--|:--|:--|:--|
| 平台默认（`dependfix:latest` 等发布 tag） | `executor-base-slim` | 无 | `docker compose pull` |
| 平台 full | `executor-base` | `python3` / `make` / `g++` | ① `--build-arg PLATFORM_VARIANT=full`；② 对已发布镜像叠加 `docker/Dockerfile.toolchain` |
| `dependfix-sandbox`（默认） | `executor-base-slim` | 无 | 发布镜像 |
| `dependfix-sandbox-full` | `executor-base` | 有 | 发布镜像 |

- **单一 stage 定义**：平台阶段写 `FROM executor-base-${PLATFORM_VARIANT} AS platform`，`full` 只是
  `executor-base` 的别名 stage，避免把整段平台阶段复制两份。`PLATFORM_VARIANT` 必须在首个 `FROM`
  之前声明（Docker 只把第一个 `FROM` 之前的 `ARG` 视为可插值进 `FROM`），平台 stage 内再声明一次用于 `RUN` / `LABEL`。
- **叠加层**（`docker/Dockerfile.toolchain`）等价于 full 构建，只多一个 apk 层，用于「已拉取官方镜像 +
  目标仓库需要编译」的场景，不必重跑 Nuxt / CLI 构建。叠加层的 tag **必须与部署用的 `DEPENDFIX_IMAGE` 同名**：
  沙箱镜像解析按平台镜像名推导同 registry 仓库，换成自定义名会让推导失效（解析顺序见
  [executor-sandbox-implementation.md §7.2](./executor-sandbox-implementation.md#_7-2-镜像策略)）。
- **compose 不变**：变体通过 `PLATFORM_VARIANT` 构建参数与镜像 tag 表达，服务契约（端口 / 卷 / env）不变。

### 3.1 基底 apk 包的构建期刷新（2026-11-26 历史记录，现行基座见 §3.3）

当时 `FROM` 固定 `node:26.13.1-alpine@sha256:6bd9ab43…`，但 `runtime` 基底在构建时执行 `apk upgrade --no-cache`，
把基底内 apk 包刷到**同一 Alpine 分支**（3.24）的最新版本。原因：官方该 tag 在 2026-11-11 Node 安全发布后
没有重建（2026-11-26 复查仍解析为同一 digest），而 Alpine 仓库已有更晚的安全修复——周检实测
`zlib 1.3.2-r1` 落后 secdb 修复版 `1.4-r0`（CVE-2026-4738）；同批还带上了 `libssl3 3.5.9-r1`、
`busybox r31`、`musl 1.2.6-r3`。刷新后 `zlib 1.4-r0`，运行面周检从「红」转「绿」（见 §5 验证）。

- **取舍**：包版本随「构建时仓库状态」前进，构建不再仅由 FROM digest 决定；这是「基座 digest 固定 + 上游不重建」
  与「运行面必须带最新修复」之间的显式选择。FROM tag / digest 不变，回滚 = 删掉该 `apk upgrade` 层。
- **实测（2026-11-26 重建）**：slim `zlib 1.4-r0` / `libssl3 3.5.9-r1` / `busybox 1.37.0-r31` / `musl 1.2.6-r3`，
  `node v26.13.1`；镜像 417 MB（+9 MB）；`smoke-test.sh` PASS（17 表，better-sqlite3 在新 musl 下可用）；
  运行面周检 `PASS`（此前 `apk:zlib` finding 消除）。
- **可持续复核**：由 `scripts/check-runtime-surface.mjs` 每周比对 secdb，新漂移会重新变红（不依赖人工记忆）。
- **不做什么**：不在此钉死具体包版本（会立刻过期）；不改 Alpine 分支；不在 deps 阶段刷新（该阶段工具链不进运行镜像）。

### 3.2 构建期工具链口径（corepack / node-gyp / registry 前缀）

> 自 [平台规范 §10.1](../../standards/platform.md#_10-1-镜像自足性优先于部署侧-env) 迁出（2026-12-01 文档体量治理，语义未变）；规范侧只留指针。

- **corepack shim**：官方 Node 镜像 24 线及更早默认启用 corepack shim（会覆盖镜像内 pnpm 版本），26 线起不再内置 corepack（pnpm shim 随之消失）——钉定 pnpm 版本前先清理残留。
- **node-gyp headers**：默认回源 `nodejs.org` 下载 headers，受限网络需 `npm_config_nodedir=/usr/local`。
- **registry 覆盖前缀**：pnpm 11 的 registry 覆盖使用 `pnpm_config_*` 前缀（`npm_config_registry` 不保证生效），构建期切 registry 时两种前缀同时导出以兼容。

### 3.3 基座回归与 npm 保留（2026-12-18）

- **背景**：目标仓库 `package.json` scripts 常以 `npm run <script>` 组织子脚本；2026-10-22 起 runtime 移除 npm/npx 后，修复后终验在 `pnpm test` 处报 `sh: line 0: npm: not found`，`express-template` 与 `eslint-config-cmyr` 复现；后者 `alertsFound=1` 且 quick verify 通过，却因终验失败整仓回滚、`exitCode=2` 平台判 `failed`（非目标仓库自身测试红）。
- **决定**：基座回归 `docker.io/caomeiyouren/alpine-nodejs:26.15.0-alpine3.23@sha256:4da10ccce52e4d165453d4366e957a512e292d3d55c81bcbe3c82de05c0440d7`（docker-builder 2026-12-14 构建：官方 musl tarball node 26.15.0 + npm 11.21.3 + git + pnpm；Alpine 3.23.8 / musl 1.2.5；多架构 manifest list）；runtime 保留 npm / npx，仅移除 corepack / yarn；pnpm 仍钉 11.18.0。构建期断言 `npm --version` / `npx --version` 可用，冒烟场景 0d 复核。
- **风险与后续**：slim / full 均把 npm/npx 暴露给目标仓库脚本（container 执行器共享平台镜像）；仓库级隔离功能上已由 sandbox 执行器 + `Repository.sandboxImage` / `sandbox-full` 支撑，但默认部署未启用（compose 不内置 docker CLI / rootless daemon），部署路径、回退与安全护栏见 [platform-container-isolation.md](./platform-container-isolation.md)（2026-12-19 M85.6；默认部署仍保持 container-only，仓库级隔离需 rootless sandbox opt-in）。
- **复核（2026-12-21）**：npm/npx 保留由两处构建不变量锁定——`apps/platform/Dockerfile` runtime 阶段构建期断言 `npm --version >/dev/null && npx --version >/dev/null`，以及 `apps/platform/docker/smoke-test.sh` 场景 0d（`command -v npm` / `command -v npx`）；`scripts/check-better-sqlite3-allow-builds.test.mjs` 同步静态锁定这两处与 `better-sqlite3` prebuild 存在性。实仓复验边界：2026-12-20 巡检 momei / rss-image-download 仍为 `better-sqlite3@13.2.0` slim 安装失败（不是 `npm: not found`）；express-template 的 `npm: not found` 样本（2026-12-18 run `68a1d3a26d8013d3`）早于 2026-12-18 基座回归，尚无该仓新 run 回执，npm 保留修复的实仓效果未获复验，按未证实登记，不伪造实仓结论。
- **2026-12-22 平台侧反馈**：momei 项目核实仓库基线 `.nvmrc=26.13.1` / `engines.node=26.x` / `packageManager=pnpm@11.17.0`，`better-sqlite3@13.2.0` 自带预编译 N-API 二进制、本地 Node 26.13.1 / 26.x 正常，仓库侧无需改动；momei 安装失败（run `68a6d771f98011b6`）改判为平台运行时未按项目声明解析与归因偏差（rss-image-download 未获新回执，不追改），登记候选「平台运行时按仓库声明解析与安装失败归因」；详见 [平台侧反馈记录](./2026-12-22-platform-side-feedback.md)。
- **不做什么**：不加回 yarn / corepack；不改变 slim / full 编译链边界；不把 PATH 隐藏当作容器级安全隔离。

## 4. 断言与诊断

| 层 | 机制 | 失败语义 |
|:--|:--|:--|
| 构建期 | `docker/check-toolchain.mjs --variant=${PLATFORM_VARIANT}` | slim 出现任一编译工具 → 构建失败（基底漂移 / 误用 full 基底）；full 缺任一项 → 构建失败 |
| 镜像标签 | `org.opencontainers.image.dependfix.toolchain` | 运维侧 `docker inspect` 判读变体 |
| 冒烟 | `smoke-test.sh` 场景 0b（`SMOKE_EXPECT_TOOLCHAIN`，默认 slim）+ 标签一致性 + 0d（npm/npx 可用） | CI 推送前拦下变体错配与 npm 再次缺失；full 镜像必须显式 `SMOKE_EXPECT_TOOLCHAIN=full` |
| 运行期诊断 | `classifyInstallFailure` 的原生构建提示 | 提示指向 `PLATFORM_VARIANT=full` / `sandbox-full`，而不是只让用户「装工具链」 |

`check-toolchain.mjs` 逐项探测 PATH（busybox `command -v a b c` 只在三项全缺时非零，不能当门禁），
`slim` 与 `full` 两侧都 fail-closed。

## 5. 实测读数（2026-11-26，linux/amd64，本机 Docker 29.7.2）

| 读数组 | 变更前（full 默认） | 变更后（slim 默认） | 差值 |
|:--|:--|:--|:--|
| `docker images` 磁盘占用 | 832 MB | 408 MB | −424 MB（−51%） |
| `docker image inspect .Size` | 207,292,005 B（207 MB） | 95,811,958 B（96 MB） | −111,480,047 B（−54%） |
| `python3` / `make` / `g++` | 三项存在 | 三项不存在 | `[toolchain] variant=slim python3:absent make:absent g++:absent` |
| full 变体（`PLATFORM_VARIANT=full`） | — | 832 MB / 207,343,202 B | 与变更前等价（+51 KB 含断言脚本、label 与层元数据差异） |
| 构建耗时（warm cache，含 Nuxt / CLI 缓存） | 未单独测（历史构建按同日量级） | 4m42s（slim）/ 3m00s（full） | — |
| **基底包刷新后**（§3.1，同日二次构建） | — | slim 417 MB / 98,358,199 B；full 842 MB / 210,079,060 B | 刷新 apk 包（zlib 1.4-r0 等）+约 9 MB |

变更前读数取自 2026-11-23 由同一 Dockerfile 构建的本地镜像 `dependfix-smoke:real`（当时的默认 target 即 full）。

**体积基线（显式，代替构建期体积门禁；2026-11-26 基底包刷新后更新）**：slim 交付基线 = `docker images` 417 MB /
`docker image inspect .Size` 98,358,199 B；full 变体 = 842 MB / 210,079,060 B。基线漂移 > 10%（slim 约 ±41.7 MB /
±9.8 MB；full 约 ±84 MB / ±21 MB）时须在本节追加新读数并说明来源（新增 apk 包、
基础镜像抬升、`.output` 体积变化），否则视为未登记的体积回归。读数命令：
<span v-pre>`docker images <镜像> --format '{{.Size}}'`</span> 与 <span v-pre>`docker image inspect <镜像> --format '{{.Size}}'`</span>。

**行为 A/B（同一镜像内 `npm_config_build_from_source=true pnpm add better-sqlite3@13.2.0`，强制走源码编译）**：

| 变体 | 结果 |
|:--|:--|
| slim | `gyp ERR! find Python … Could not find any Python installation to use` → `classifyInstallFailure` 输出含 `PLATFORM_VARIANT=full` 的可读提示 |
| full | `gyp info find Python` → 编译通过 → `node -e 'new Database(":memory:")'` 输出 `SQLITE_OK 3.54.1` |
| 叠加层（`Dockerfile.toolchain` 叠 slim） | `[toolchain] variant=full python3:present make:present g++:present` |

> 12.2.0 及更早的 better-sqlite3 在 Node 26 下**源码编译本身**就失败（V8 移除 `Object::GetPrototype` 等），
> 与镜像变体无关——排查时先区分「缺工具链」与「上游源码不兼容当前 Node」。

### 5.1 自扫描基线红排查（2026-12-17，slim 镜像 / Node 26.15.0）

**现象**：平台 self-scan 连续在修复前基线采样 `pnpm install --frozen-lockfile` 失败（pre-existing failure，4 gates 未跑），
日志停在 `better-sqlite3@13.2.0` 安装：`gyp ERR! node -v v26.15.0` / `node-gyp -v v12.4.0` / `not ok`；
本地 `pnpm install --frozen-lockfile` exit 0（宿主带 python3 / make / g++）。

**最小复现**（无编译链的 Node 26.15.0 容器 + 平台镜像内置 pnpm 11.18.0）：

> 等价说明：复现使用本地已缓存镜像 `caomeiyouren/alpine-nodejs@sha256:4da10ccce52e4d165453d4366e957a512e292d3d55c81bcbe3c82de05c0440d7`
> （Node v26.15.0 / Alpine / 无 `python3` `make` `g++`）；平台基底 `node:26.15.0-alpine@sha256:86e5f875…` 未在本地重复拉取执行，
> 但双方关键面一致（同 Node 版本 / musl / 无编译链），且命令内显式安装同版本 pnpm 11.18.0。

```bash
docker run --rm --entrypoint sh caomeiyouren/alpine-nodejs@sha256:4da10ccce52e4d165453d4366e957a512e292d3d55c81bcbe3c82de05c0440d7 -c '
  npm i -g pnpm@11.18.0 >/dev/null 2>&1
  mkdir -p /tmp/t && cd /tmp/t
  printf "%s\n" "{\"name\":\"t\",\"private\":true,\"dependencies\":{\"better-sqlite3\":\"13.2.0\"}}" > package.json
  printf "%s\n" "packages: []" "allowBuilds:" "  better-sqlite3: true" > pnpm-workspace.yaml
  pnpm install --no-frozen-lockfile'
```

关键输出：`gyp ERR! find Python … Could not find any Python installation to use` → 与本仓 self-scan 日志一致。

**根因归类**：A（slim 缺编译链）**叠加** `allowBuilds.better-sqlite3: true` 的构建脚本授权误配——`better-sqlite3@13.2.0`
已声明 `gypfile: false` 并随包携带全平台 prebuild（含 `prebuilds/linuxmusl-x64.node`，`node lib/binding.js` 在 Node 26.15.0/musl 容器内返回 `1`），
但 pnpm 11.18（平台镜像）在批准构建后仍执行隐式 `node-gyp rebuild`，无 `python3` 即失败。**不是本次失败的 Node 26.15.0 不兼容**：
失败停在 `find Python`、未进入编译器阶段，且关闭构建授权后同一 Node 26.15.0 容器可直接加载 musl prebuild；
既有 §5 A/B 表为 Node 26.13.1 镜像的 full 源码编译实测（13.2.0 通过，12.2.0 失败），本轮未在 Node 26.15.0 full 上重跑源码编译。

**修复**：`pnpm-workspace.yaml` 将 `allowBuilds.better-sqlite3` 由 `true` 改为 `false`（保留其他包批准不变；不通过 `--ignore-scripts`
或跳过验证链）。不改默认 slim、不改基础镜像 tag / digest、不改 `better-sqlite3` 版本。

**最小复现验证**（同镜像 digest / 同 Node / 同 pnpm，`allowBuilds.better-sqlite3: false`）：

```bash
docker run --rm --entrypoint sh caomeiyouren/alpine-nodejs@sha256:4da10ccce52e4d165453d4366e957a512e292d3d55c81bcbe3c82de05c0440d7 -c '
  npm i -g pnpm@11.18.0 >/dev/null 2>&1
  mkdir -p /tmp/t && cd /tmp/t
  printf "%s\n" "{\"name\":\"t\",\"private\":true,\"dependencies\":{\"better-sqlite3\":\"13.2.0\"}}" > package.json
  printf "%s\n" "packages: []" "allowBuilds:" "  better-sqlite3: false" > pnpm-workspace.yaml
  pnpm install --no-frozen-lockfile && node -e "const D=require(\"better-sqlite3\"); const db=new D(\":memory:\"); console.log(db.prepare(\"select 1 as x\").get())"'
```

结果：安装 exit 0、`prebuilds/linuxmusl-x64.node` 就位、`select 1 as x` 返回 `{ x: 1 }`；本仓 `pnpm install --frozen-lockfile`
（pnpm 11.17.0）exit 0 且不改 lockfile。回归护栏：`scripts/check-better-sqlite3-allow-builds.test.mjs`。
平台下一次 self-scan 回执未到达前登记残余「待平台 run 回执」，不提前声称已绿。

**边界**：该修复只消除自带 prebuild 包的多余源码编译；目标仓库原生模块**确无 prebuild** 时仍按 §2/§3 走 full 变体。

### 5.2 目标仓库原生模块安装失败：两类根因与区分（2026-12-21）

目标仓库在平台容器内 `pnpm install` 出现 `gyp ERR! find Python` / `node-gyp rebuild` 时，先区分两类根因，避免把「目标仓库批准了自带 prebuild 的包」误判为「上游无 prebuild / 不兼容」：

| 根因 | 典型日志与判据 | 处置 |
|:--|:--|:--|
| 目标仓库 `pnpm-workspace.yaml` 的 `allowBuilds` 批准了**自带 prebuild** 的包（如 `better-sqlite3: true`），pnpm 11.18 仍触发隐式 `node-gyp rebuild` | 日志停在 `gyp ERR! find Python`、尚未进入编译阶段；包 manifest `gypfile: false` 且 `prebuilds/linuxmusl-x64.node` 存在 | 将该包 `allowBuilds` 设为 `false`（或移除批准），直接使用包内 prebuild；无需 full 变体 |
| 上游包确实没有当前平台 prebuild，或源码与当前 Node 不兼容 | `prebuild-install` 404 / 超时后进入 `node-gyp` 编译；或编译阶段报 V8 / Node 头文件错误；`prebuilds/` 缺目标平台文件 | 无 prebuild 且 Node 兼容 → 改用 full 变体（平台 `--build-arg PLATFORM_VARIANT=full` / 沙箱 `sandbox-full`）；源码不兼容（如旧版 better-sqlite3 在 Node 26 触发 V8 API 移除）→ 升级 / 替换依赖或等上游修复，full 变体不能解决上游源码不兼容 |

可复制排查（在目标仓库或同一镜像容器内）：

```bash
node -e 'const p = require("better-sqlite3/package.json"); console.log(p.version, "gypfile=", p.gypfile)'
ls node_modules/better-sqlite3/prebuilds
grep -n -A3 'allowBuilds' pnpm-workspace.yaml
pnpm why better-sqlite3
```

变体选择顺序：先排除 `allowBuilds` 误配 → 再确认目标平台 prebuild 是否缺失 → 仅在确需源码编译且 Node 版本兼容时启用 full 变体。不通过 `--ignore-scripts` 绕过构建授权检查；不改默认 slim、基底 digest 或目标仓库配置（目标仓库由使用者自行修改）。

## 6. 回退与边界

- **回退路径**：① 部署侧 `docker compose pull` 拉回官方镜像；② 自建镜像改回 `PLATFORM_VARIANT=full`；
  ③ 恢复旧 Dockerfile（最后一次工具链变更 `957bc58f`，2026-10-18；注意该提交早于 Node 26 基线，恢复后仍须满足
  Dockerfile 顶部的 `--min-line=26` / Node 26.13.1 安全基线门禁；基座回归见 §3.3）。
- **已知边界**：
  - 编译链不是充分条件——node headers / prebuild 源（`nodejs.org`、GitHub Releases、`~/.cache/node-gyp`）
    仍需可达，部分模块另需 `linux-headers`（当前未装）；
  - 叠加层依赖已发布镜像可拉取；离线环境需先 `docker save` / `load` 官方镜像；
  - 变体只影响**平台容器执行器**的安装面；沙箱执行器的镜像选择仍走 `sandbox` / `sandbox-full` 既有解析；
  - container 执行器共享平台镜像，npm/npx 等运行工具无法按仓库隐藏（见 §3.3）。
- **不做什么**：不改 `sandbox-full` 编译能力；不引入 QEMU；不改目标仓库验证链语义；除 §3.3 基座回归外不改基础镜像 tag / digest。

## 7. 验证证据

- **构建期断言**：slim / full 两次构建分别在 `check-toolchain` 处产生预期结论；负例（full 镜像按 slim 期望冒烟）在场景 0b 失败并点名 `python3, make, g++`。
- **冒烟**：`smoke-test.sh` 对 `dependfix-smoke:m68-slim`（默认 slim）与 `m68-full`(`SMOKE_EXPECT_TOOLCHAIN=full`) 均 PASS（首次启动自动建表 / HTTP 200 / 17 表）。
- **npm 回归（2026-12-18）**：基座切回 `caomeiyouren/alpine-nodejs:26.15.0-alpine3.23` 后，构建期 `npm --version` / `npx --version` 断言与冒烟场景 0d 共同守护 npm/npx 可用。本机 linux/amd64 slim 构建 + 冒烟实测：Node 26.15.0 / npm 11.21.3 / pnpm 11.18.0、场景 0d PASS；体积 `docker image inspect .Size` 105,479,344 B（基线 98,358,199 B，+7.2%）、`docker images` 451 MB（基线 417 MB，+8.2%），均在 10% 漂移线内；full 变体未在本机重建（CI Docker job 覆盖）。
- **单元测试**：`apps/platform/docker/check-toolchain.test.mjs`（变体解析 / 双向判定 / PATH 探测 / 退出码）；`packages/engine/src/fixers/dependency/overrides-io.test.ts` 锁定提示含 `PLATFORM_VARIANT=full`。
- **诊断链**：真实 slim 安装失败日志经 `classifyInstallFailure` 得到指向 full 变体的提示（§5 A/B 表）。
- **叠加层**：`Dockerfile.toolchain` 叠加 slim 后 `--variant=full` 断言通过（§5）。
- **构建缓存**：slim 4m42s / full 3m00s（warm cache，linux/amd64）。
- **CI 可持续验证**：`docker.yml` 的 amd64 腿新增 `executor-base-full` 别名 stage 断言 + `Dockerfile.toolchain` 叠加层
  `--variant=full` 断言（不触发 Nuxt / CLI 构建），删除别名或改坏叠加层即红。
- **AC2 的覆盖范围（等价论证）**：本变体只改变**安装阶段的可执行文件面**，`packages/engine` 的 fix / verify 链
  （验证命令采样、基线判定、交付）没有任何代码改动；A/B 表已证明 full 变体具备源码编译能力（模块编译成功并可加载），
  slim 变体在需要编译时以可读诊断终止而不是静默失败。故「原生模块仓库仍能完成 fix / verify」在 full 变体上成立，
  端到端 fixture 运行留作后续 gated docker 批次（不改变本原子的判定）。
- **AC4 的 configuration 指南**：`PLATFORM_VARIANT` 是**构建参数**而非运行时 env，`docs/guide/configuration.md`
  无运行时键变更；镜像变体的用户面只在部署指南承载。
- **原生模块根因区分与 npm 保留回归（2026-12-21）**：§5.2 两类根因与可复制排查；`scripts/check-better-sqlite3-allow-builds.test.mjs` 锁定 `better-sqlite3` 的 `gypfile: false` / musl prebuild 存在，以及 Dockerfile runtime 的 npm/npx 断言与 smoke-test 场景 0d；`classifyInstallFailure` 既有原生构建提示单测（`packages/engine/src/fixers/dependency/overrides-io.test.ts`）继续覆盖指向 full 变体的诊断。
- **文档预算**：部署指南新增变体小节后进入 `check:doc-size` warning 带（>500 行）。细节继续留本设计稿、指南只留
  指针式说明；该指南的「运维实测记录（2026-10-31）」历史证据已于 2026-12-01 迁出至 [deployment-ops-drills.md](./deployment-ops-drills.md)。
