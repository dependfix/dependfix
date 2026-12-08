# M76 验证链兼容与安全债收口设计

> **状态**：已闭环（2026-12-08 归档；5 原子全部交付，审计终态见 [todo 归档分片](../../plan/archive/todo-archive-phases-m76.md)）
> **定位**：跨模块专项设计（engine / core / platform / scripts / docs）。阶段 5 原子，覆盖验证链与 HTTP mock 兼容、minimatch 安全面、测试稳定性、运行详情残余与文档门禁尾部。
> **来源**：2026-12-07 自仓 Security Auto Fix 根因取证、Dependabot 现存告警、backlog 持续观察项与 M62 / M59 残余。

## 1. 背景与证据

### 1.1 自仓 dogfood 假红（2026-12-07）

- 审计代理注入 `HTTP(S)_PROXY + ALL_PROXY + NODE_USE_ENV_PROXY=1` 后，Node 内置 fetch/http 也走本地拦截代理。
- 本仓 engine 测试以 nock 拦截 `api.github.com`；代理下 nock 只能看到 `CONNECT <proxy>/api.github.com:443`，报 `Nock: Disallowed net connect`，请求不经 mock。
- 结果：`pnpm test` 在**修复前基线**即假红；默认分支 CI 全绿时既有失败豁免被否决（[dependency-fixer-records.md §12.9](../modules/dependency-fixer-records.md)「交付前验证证据收紧」），Security Auto Fix 12-05 / 12-07 跳过 PR 创建；12-06 因 `release.yml` 红保留豁免才生成 PR #306（已关闭）。
- 复现读数（2026-12-07）：无代理全量 7163 passed / 11 skipped；注入代理后 234 tests 失败；仅加小写 `no_proxy=api.github.com` 后仅剩 1 例宿主 env 敏感测试（已随 `b122b4bb` 修复）。
- 自仓止血已推送：workflow 注入小写 `no_proxy=api.github.com`（`9fb61e21`）；**产品级通用面仍未解决**——目标仓库同为 nock 套件时会同样假红。

### 1.2 依赖安全面

- 现存 3 条 Dependabot 告警，均为 minimatch：`#136` low（`11.0.6–11.0.9`，patched `11.0.10`，当前锁 `11.0.9`）、`#135` medium（`<=11.0.7`，当前锁 `10.2.6`）、`#127` medium（`<11.0.1`，当前锁 `10.2.6`）。
- `#135` / `#127` 的 `10.2.6` 来自 `archiver@8 > readdir-glob@3.0.0`；`readdir-glob@4.0.0` 已发布并改用 minimatch 11，但 `archiver` 仍声明 `readdir-glob ^3.0.0`。
- `pnpm-workspace.yaml` 现有 `audit.ignore`：`GHSA-g3hv-75wg-m249`、`GHSA-c859-jr93-m5j4`；picomatch 豁免仍等上游 `>=4.0.8`（最新 4.0.7）。

### 1.3 测试稳定性与运行详情残余

- `migrations-registry.test.ts` 在 2026-12-07 全量并发中失败 1 次（`STACK_TRACE_ERROR`，单跑 5 passed）；backlog 另有 `auth-flow` 偶发超时与 e2e `scan-config` / `repos-crud` 等待超时观察项。
- `repo-history-dialog.vue` 无 `resource` / `oom` 字段（`rg -c` 0），单 run 详情不展示资源 / OOM；`## Command OOM` 段不区分 `preExisting`；`sandbox-executor.ts` 125 分支返回无 `logsJson`，空回传时运行详情只剩「无执行日志」。
- `check:orphan-ids` 的 `PLANNING_ID_RE` 不含 `AC\d`；实测 `rg -n "AC[0-9]" packages apps scripts --glob '!**/node_modules/**'` = 14 个编号 / 9 文件 / 12 行（生产 4 文件 + 5 个测试文件，测试名与行内注释均在脚本扫描面）。`check:docs` 对「指向 `docs/` 外的相对链接」与「链接文字点名已迁出章节」的盲区仍登记在 backlog。

## 2. 范围与非目标

**范围**：上述五类问题的产品侧修复与证据；阶段总预算 11-20 commits / 38-52 files / 860-1550 行（M76.1 与 M76.5 按独立验收拆子批，单批 ≤7 files）。

**非目标**：

- 不关闭外联审计代理，不把命令输出 URL 当豁免依据，不扩 allowlist。
- 不做目标仓库自声明豁免（避免目标仓自行弱化审计）；只做操作者级配置。
- 不重写全仓历史链接，不新增 en-US 设计全文镜像。
- 不为 minimatch 引入与消费者不兼容的强制大版本覆盖；实验失败即保留豁免并留痕。
- 不把 flake 静默 skip 当作闭环。

## 3. 设计决策

| 决策 | 结论 | 理由 / 边界 |
|:--|:--|:--|
| D1 审计 no-proxy 配置面 | 新增操作者级 `DEPENDFIX_AUDIT_NO_PROXY`（逗号分隔主机、host 校验、拒绝通配 / URL，仅合入 `NO_PROXY` / `no_proxy`） | 目标仓 Test mock 需要直连 mock host；不扩默认 allowlist，非豁免 host 仍 502；不做仓库自声明；需同步 `contract-freeze.md` §4 env 清单与 zh/en `configuration.md`；平台 sandbox `buildSpec` 需在非 report-only 分支转发该 env（显式白名单不继承宿主 env） |
| D2 豁免可见性 | `RunResult` / `summary` / Markdown 报告新增 `networkAuditExemptHosts`；未设置省略、空数组不渲染、Markdown 不渲染空段 | 避免「审计已启用」被读成全量记录；报告字段需登记 `contract-freeze.md` §5 与 `data-model.md` 字段定义；平台运行详情可后续消费同一字段 |
| D3 自仓 dogfood 接线 | 功能落地后 workflow 改用 `DEPENDFIX_AUDIT_NO_PROXY=api.github.com`，保留回退到 step `no_proxy` | 用真实路径自证；推送后记录一次 schedule / dispatch run id 且结论 success、基线不假红作为最终证据；子进程 env 断言作为推送前证据 |
| D4 minimatch 收口 | 先加 `minimatch@11: ^11.0.10` 修 #136；`readdir-glob@4` 以实验覆盖评估 #135 / #127 | 实验只跑 install / build / test / platform build；失败保留 `audit.ignore` 并记录 |
| D5 flake 处置 | 有复现证据则修复；不可复现则隔离并写恢复条件 | 不静默 skip；证据落 artifacts 或测试注释 |
| D6 OOM / 沙箱日志 | 复用既有 `oomKilled` / `preExisting` 字段；125 / 空回传补诊断行（退出码 / 阶段 / 镜像） | 不新增错误类别；空日志不得与「结果缺失」混淆 |
| D7 文档门禁尾部 | `PLANNING_ID_RE` 扩展 `AC\d` 并先加负例；外链规则只覆盖 `docs/` 内相对链接指向 `docs/` 外目标的形态 | 不清洗全仓外部链接；存量 14 个编号 / 9 文件 / 12 行同批清理；「链接文字点名章节」语义盲区保留 |

## 4. 原子映射

| 原子 | 决策 | 主要交付面 |
|:--|:--|:--|
| M76.1 审计代理与 HTTP mock 兼容 | D1 / D2 / D3 | engine env 合并 + sandbox `buildSpec` 转发 + core 报告字段 + 自仓 workflow + 契约 / 配置文档 + 测试 |
| M76.2 minimatch 安全面收口 | D4 | workspace overrides / lock / 豁免记录 / 构建与审计证据 |
| M76.3 测试稳定性收口 | D5 | 迁移测试并发、auth-flow、e2e 等待策略与证据 |
| M76.4 运行详情残余可观测性 | D6 | 单 run 详情资源 / OOM + 报告分段 + 沙箱诊断行 |
| M76.5 文档门禁尾部 | D7 | 孤立编号正则与存量、外链盲区规则、文档规范 |

## 5. 依赖与顺序

1. M76.1（验证链兼容是其余批次的证据基础；自仓 workflow 接线依赖它）。
2. M76.2（独立，可与 M76.1 并行评估；lockfile 改动需避免与 M76.1 同批提交）。
3. M76.3（测试稳定性；不依赖前两项，但需避免与 M76.1 同时改测试配置）。
4. M76.4（UI / 报告；依赖 M76.2 的依赖树稳定后再跑视觉与 e2e）。
5. M76.5（文档门禁；最后做，避免门禁规则变化影响前四项的文档）。

## 6. 测试与门禁

- 每原子：定向测试 + `lint:check` + `typecheck`；改 `packages/*/src` 后先 `pnpm -r build`；涉及报告 / 平台 UI 跑对应单测与 e2e；涉及视觉跑 `test:visual` 并逐张归因。
- 文档批次：`gates:docs` 22 项、`check:docs`、`check-doc-governance`、`check-doc-size`、`lint:md:check`。
- 依赖批次：`pnpm install --frozen-lockfile`、`security:audit-deps`、`build`、全量 `test`、`apps/platform` build。
- 审计：每原子 A 阶段；M76.1（安全 / 外部调用 / 配置面）与 M76.2（依赖变更）用 deep；M76.3 / M76.4 / M76.5 用 standard（M76.4 视觉证据面可升 deep）；跨模块批次并发审计取最严结论。

## 7. 残余与后续

- `readdir-glob@4` 实验失败：保留 `GHSA-g3hv` / `GHSA-c859` 豁免并写复核条件。
- `DEPENDFIX_AUDIT_NO_PROXY` 只解决操作者已知 mock host；目标仓库未知 mock host 仍需操作者配置，长期可评估「配置面发现」。
- 平台运行详情若暂不展示豁免 host，报告与 API 已提供字段，UI 消费可后续小批补齐。
- M75.5 定时发布首窗口取证仍留 backlog 延期项，等 2026-12-12 窗口，不并入本阶段。
- `docs/standards/security.md` 当前 24,938 字符（>24k 健康线，doc-governance warning 1）；M76.1 的新增内容控制在该节内，不调阈值，下一次规范压缩批次等量回收。
