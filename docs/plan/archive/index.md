# 规划文档深度归档治理

本文档负责定义 `roadmap.md`、`todo.md` 与 `todo-archive.md` 的深度归档管理规则。

## 1. 阈值引用（指向文档规范 §3）

本目录涉及文档的行数阈值以 [文档规范 §3 文档行数阈值](../../standards/documentation.md#_3-文档行数阈值) 为**唯一权威**（`todo.md` / `roadmap.md` / `todo-archive.md` 的取值见该表，本文件不再重复声明）。

## 2. 归档策略

- `roadmap.md`：保留里程碑概览与当前阶段；已闭环阶段详情迁移到 `archive/roadmap-phases-*.md` 分片（按阶段区间合并）。
- `todo-archive.md`：**只保留阶段索引**（按阶段倒序，覆盖 `archive/todo-archive-phases-*.md` 全部分片）；阶段正文一律在分片，批次操作记录在 `archive-log.md`。
- 索引结构由 `check-doc-governance` 机检：分片全覆盖、无重复、倒序、分片含阶段正文、索引不含阶段标题。
- **分片命名式（规划文档模型 v1，2026-11-21）**：`todo-archive-phases-<起>[-<止>].md`（起止均为 `m<数字>`；覆盖单阶段用单段、跨阶段用 `m<起>-m<止>`）。机检按同一命名式校验，遗留名白名单 3 项（不改名）：`todo-archive-phases-m2-m55.md`（名实歧义，靠排序覆盖表定位）、`todo-archive-phases-m6-m7-t711.md` / `todo-archive-phases-m10-c53-c59c61.md`（含任务号段，不合式）。新增分片不得进入白名单。

## 3. 阶段归档流程

1. 确认当前阶段全部任务已完成。
2. 将阶段正文写入 `archive/todo-archive-phases-<阶段>.md`（按 `^##` 边界切片，保留原文）。
3. 在 `todo-archive.md` §阶段索引追加一行（阶段 / 主题 / 分片 / 归档日期），保持倒序。
4. 更新 `roadmap.md` 中对应里程碑状态；已闭环阶段详情迁入 `archive/roadmap-phases-*.md`。
5. 在 `archive-log.md` 追加批次记录（日期 / 范围 / 结论 / commits / 导航）。
6. 运行 `check:docs` + `check:doc-governance` + `check:doc-size`，全绿后提交。
7. **全部编辑完成后**（含 backlog 清理、残余登记、速查表与沉淀）再复测 §4 基线（`wc -l` + `check-doc-governance --json` 字符读数），写入 §4 与 `archive-log.md`；测量早于最后一次编辑会让下一批拿到过期基准。

## 4. 当前基线

> 测量时点：2026-12-30（平台告警豁免 P1 + 验证预算夹取收口批次，全部编辑完成后复测）；字符数为 JS `length`（UTF-16 码元）。

- `roadmap.md`：里程碑概览 + 当前阶段（**无进行中阶段（M88 已归档；独立批次已收口）；`wc -l` 实测 126 行 / 24,999 字符**）；M0-M38 详情见 [roadmap-phases-m0-m38.md](roadmap-phases-m0-m38.md)，M39-M48 见 [roadmap-phases-m39-m48.md](roadmap-phases-m39-m48.md)，
M49-M60 依次见 [m49](roadmap-phases-m49.md) / [m50](roadmap-phases-m50.md) / [m51](roadmap-phases-m51.md) / [m52](roadmap-phases-m52.md) / [m53](roadmap-phases-m53.md) / [m54](roadmap-phases-m54.md) / [m55](roadmap-phases-m55.md) / [m56](roadmap-phases-m56.md) /
[m57](roadmap-phases-m57.md) / [m58](roadmap-phases-m58.md) / [m59](roadmap-phases-m59.md) / [m60](roadmap-phases-m60.md)，
M61 见 [roadmap-phases-m61.md](roadmap-phases-m61.md)（2026-11-16 迁出），M62 见 [roadmap-phases-m62.md](roadmap-phases-m62.md)（2026-11-19 迁出），M63 见 [roadmap-phases-m63.md](roadmap-phases-m63.md)（2026-11-20 迁出），M64 见 [roadmap-phases-m64.md](roadmap-phases-m64.md)（2026-11-21 迁出），
M65 见 [roadmap-phases-m65.md](roadmap-phases-m65.md)（2026-11-23 迁出），M66 见 [roadmap-phases-m66.md](roadmap-phases-m66.md)（2026-11-25 迁出），M67 见 [roadmap-phases-m67.md](roadmap-phases-m67.md)（2026-11-26 迁出），
M68 见 [roadmap-phases-m68.md](roadmap-phases-m68.md)（2026-11-28 迁出），M69 见 [roadmap-phases-m69.md](roadmap-phases-m69.md)（2026-11-28 迁出），M70 见 [roadmap-phases-m70.md](roadmap-phases-m70.md)（2026-11-30 迁出），M71 见 [roadmap-phases-m71.md](roadmap-phases-m71.md)（2026-12-03 迁出），
M72 见 [roadmap-phases-m72.md](roadmap-phases-m72.md)（2026-12-03 迁出），M73 见 [roadmap-phases-m73.md](roadmap-phases-m73.md)（2026-12-04 迁出），M74 见 [roadmap-phases-m74.md](roadmap-phases-m74.md)（2026-12-05 迁出），M75 见 [roadmap-phases-m75.md](roadmap-phases-m75.md)（2026-12-07 迁出），
M76 见 [roadmap-phases-m76.md](roadmap-phases-m76.md)（2026-12-08 迁出），M77 见 [roadmap-phases-m77.md](roadmap-phases-m77.md)（2026-12-10 迁出），M78 见 [roadmap-phases-m78.md](roadmap-phases-m78.md)（2026-12-10 迁出），M79 见 [roadmap-phases-m79.md](roadmap-phases-m79.md)（2026-12-12 迁出），
M80 见 [roadmap-phases-m80.md](roadmap-phases-m80.md)（2026-12-15 迁出），M81 见 [roadmap-phases-m81.md](roadmap-phases-m81.md)（2026-12-16 迁出），M82 见 [roadmap-phases-m82.md](roadmap-phases-m82.md)（2026-12-16 迁出），M83 见 [roadmap-phases-m83.md](roadmap-phases-m83.md)（2026-12-18 迁出），
M84 见 [roadmap-phases-m84.md](roadmap-phases-m84.md)（2026-12-19 迁出），M85 见 [roadmap-phases-m85.md](roadmap-phases-m85.md)（2026-12-20 迁出），M86 见 [roadmap-phases-m86.md](roadmap-phases-m86.md)（2026-12-21 迁出），M87 见 [roadmap-phases-m87.md](roadmap-phases-m87.md)（2026-12-25 迁出），M88 见 [roadmap-phases-m88.md](roadmap-phases-m88.md)（2026-12-29 迁出）。
行数与字符预算见 [文档规范 §3](../../standards/documentation.md#_3-文档行数阈值) / [文档治理执行规范 §4.2](../../design/governance/doc-governance.md#_4-2-字符与密度预算)。
- `todo.md`：**无进行中阶段（M88 已归档；F2 + F3 2/2 完成；S1 / S2 / v0.2 / test-only observe / 平台豁免 P0 已按用户裁定作为独立批次收口并推送，P1 随 2026-12-30 收口提交推送；骨架 17 行 / 1,514 字符）**；
  M0-M88 已归档；1.0 门槛台账见 [release-1.0-readiness.md](../../design/governance/release-1.0-readiness.md)（1.0.0 已发布，转为发布记录）。
- `todo-archive.md`：**只保留阶段索引**（77 个阶段索引行，文件 88 行 / 7,255 字符，覆盖 `archive/todo-archive-phases-*.md` 全部分片，倒序）；正文按阶段存放于分片，索引由 `check-doc-governance` 校验。
- `backlog.md`：长期主线 / 回归层 / 短期候选 / 待人工验收 / 已知边界活跃；候选条目数 **3**（`### 候选评估中` 段内 `^- \*\*` 机械复算，双轴标签 3/3）；待上收候选 **0**（M88 归档 + S1/S2 实现后移除已完成 F1 / S1 / S2；S2 残余 / P1 残余单列）；
  M75.5 定时发布首窗口取证 AC2 已由 v2.0.0（run `50512833975`）证实、AC1 待无变更窗口；M83 残余（self-scan / GitHub API 契约）、M87 归档残余与 M88 归档残余（F1 真实仓复验 / M88.2 披露边界）、S2 残余（release repo-v1 切换 / v0.2 运行时 / enforce / 旧台账迁移）及 P1 残余（P2 / 跨库迁移 / UI 边界 / 真实环境 / summary 体积）待人工验收或后续裁定；E3 semver moderate 已由 overrides 闭环（2026-12-20）；
  M86 归档残余（E1 n=1 / E2 deferred / rootless blocked）保留跟踪；issue #331 保持 open；`wc -l` 492 行 / 59,434 字符（UTF-16，超 45,000 健康上限，既有 warning；阈值见 [文档治理执行规范 §4.2](../../design/governance/doc-governance.md#_4-2-字符与密度预算)）。
- `archive-log.md`：追加型批次日志（261 行）；本文件与 `todo-archive.md` 不再承载批次流水账。

## 5. 批次记录

批次操作历史统一存放于 [archive-log.md](archive-log.md)（追加型日志；2026-10-26 由 `archive/index.md §4/§5` 与 `todo-archive.md` 的「主窗口保留范围」合并迁入）。

本文件只保留：阈值引用、归档策略、归档流程、当前基线。
