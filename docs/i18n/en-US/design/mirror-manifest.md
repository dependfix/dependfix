# Design Mirror Manifest (en-US)

> 中文入口页见 [design/mirror-manifest.md](https://github.com/dependfix/dependfix/blob/master/docs/design/mirror-manifest.md)（站点根 locale 入口）。
> 本文件是 en-US 设计镜像的**唯一登记处**：哪些 zh 设计分片被镜像、哪些没有、每个镜像页的 H2 如何对应，都在这里。
> 背景与决策见 [文档规范 §6 「设计镜像结构映射」](https://github.com/dependfix/dependfix/blob/master/docs/standards/documentation.md)（结构映射 + 索引补全，不逐字重译 60+ 篇）。
> 机检：`pnpm run docs:check:mirror`（`scripts/docs/check-design-mirror.mjs`）会校验三方一致——zh 文件集、
> 本清单登记、en 设计页集合；同时校验每页 H2 映射与两侧真实标题逐条对应。**新增 / 删除 zh 分片或 en 镜像时必须同步本文件**，
> 否则门禁失败。
> 阅读提示：未镜像的 zh 分片不是「不存在」，只是没有英文版；需要英文说明时请以 zh 为准（或按需提交翻译 PR）。

## Mirrored pages

### docs/design/governance/architecture.md → docs/i18n/en-US/design/governance/architecture.md

| zh H2 | en H2 |
|:---|:---|
| 项目组成 | 1. Project composition |
| 总体方案 | 2. Overall plan |
| 功能模块 | 3. Functional modules |
| 仓库列表获取 | — 未镜像（zh §仓库列表获取） |
| 修复优先级 | — 未镜像（zh §修复优先级） |
| 运行模式 | 4. Run modes |
| 专用 Agent 设计 | — 未镜像（zh §专用 Agent 设计） |
| pnpm frozen-lockfile 自动修复 | — 未镜像（zh 同名节） |
| 报告设计 | — 未镜像（报告结构见 modules/report-generator.md） |
| 技术选型 | 5. Tech stack |
| 分片索引（迁出章节） | — 仅索引，无正文 |

### docs/design/governance/spec-and-doc-governance.md → docs/i18n/en-US/design/governance/spec-and-doc-governance.md

| zh H2 | en H2 |
|:---|:---|
| 1. 背景与问题 | 1. Background & problems |
| 2. 文档分类与分流规则 | 2. Three-category governance boundaries |
| 3. 写作规范 | 3. Writing conventions |
| 4. 文档分片规则 | — 未镜像（现行口径见 doc-governance.md §4.2） |
| 5. 经验归档（experience-archive）维护规则 | — 未镜像（现行口径见 doc-governance.md） |
| 6. 审计与合规 | — 未镜像（现行口径见 doc-governance.md §6） |
| 7. 实施计划（治理批次 G1-G6） | 4. Implementation plan |
| 8. 修订历史 | — 未镜像（zh 侧修订记录） |
| 9. 相关文档 | 6. Related docs |

### docs/design/governance/platform-ai-integration.md → docs/i18n/en-US/design/governance/platform-ai-integration.md

| zh H2 | en H2 |
|:---|:---|
| 1. 背景与目标 | 1. Background & goals |
| 2. 现状盘点 | 2. Current status (after M25.2a closure) |
| 3. 架构决策 | 3. Architecture decision |
| 4. 范围 | 4. Scope |
| 5. 数据模型详情 | 5. Data model details |
| 6. API 契约 | 6. API contract |
| 7. UI 改造详情 | 7. UI transformation details |
| 分片索引（迁出章节） | — 仅索引（迁出内容见 zh platform-ai-integration-governance.md） |

### docs/design/governance/index.md → docs/i18n/en-US/design/governance/index.md

| zh H2 | en H2 |
|:---|:---|
| 文档索引 | Document index |
| 使用约定 | Usage conventions |

## English-side sections

> 英文页面里存在、但 zh 事实源把内容放在**别的分片**（或确为英文独有）的小节。第三列写清 zh 落点，
> 避免「英文独有的内容其实 zh 早就有」这种误判；确无 zh 对应的写 `—（英文版独有）`。

| en page | en H2 | zh 对应 |
|:---|:---|:---|
| `docs/i18n/en-US/design/governance/architecture.md` | 6. Platform architecture (apps/platform) | `docs/design/governance/architecture-platform.md` §平台架构（apps/platform） |
| `docs/i18n/en-US/design/governance/architecture.md` | 7. Major risks and mitigations | `docs/design/governance/architecture-platform.md` §主要风险与应对 |
| `docs/i18n/en-US/design/governance/architecture.md` | 8. apps/platform end-to-end AI assessment integration (M26 phase) | `docs/design/governance/architecture-platform.md` §apps/platform 端到端 AI 研判集成（M26 阶段） |
| `docs/i18n/en-US/design/governance/spec-and-doc-governance.md` | 5. Success metrics | —（英文版独有） |
| `docs/i18n/en-US/design/governance/platform-ai-integration.md` | 8. Security & governance | `docs/design/governance/platform-ai-integration-governance.md` §8. 安全性与治理 |
| `docs/i18n/en-US/design/governance/platform-ai-integration.md` | 9. Acceptance criteria | `docs/design/governance/platform-ai-integration-governance.md` §9. 验收标准 |
| `docs/i18n/en-US/design/governance/platform-ai-integration.md` | 10. Adopt trigger condition (when to enter todo.md current stage) | `docs/design/governance/platform-ai-integration-governance.md` §10. 上收触发条件（何时纳入当前阶段待办） |
| `docs/i18n/en-US/design/governance/platform-ai-integration.md` | 11. Key decision review (to be filled when user adopts stage) | `docs/design/governance/platform-ai-integration-governance.md` §11. 关键决策回顾 |
| `docs/i18n/en-US/design/governance/platform-ai-integration.md` | 12. Related docs | `docs/design/governance/platform-ai-integration-governance.md` §12. 关联文档 |
| `docs/i18n/en-US/design/governance/platform-ai-integration.md` | 13. Document metadata | `docs/design/governance/platform-ai-integration-governance.md` §13. 文档元数据 |

## Not mirrored

> 以下 zh 分片**没有** en 版本，逐条登记以消除静默缺口。en 治理索引中对应行直接指向 zh 文件。

| zh source | 理由 |
|:---|:---|
| `docs/design/mirror-manifest.md` | 中文入口页（正文在 en 侧清单，站点要求 en 页有根 locale 对应页） |
| `docs/design/governance/ai-delivery-protocols.md` | 未重译（结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/alert-outcome-writeback.md` | 未重译（结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/architecture-platform.md` | 部分镜像：§平台架构 / §主要风险与应对 / §端到端 AI 研判集成 已译入 en `architecture.md`（见 §English-side sections）；其余未译 |
| `docs/design/governance/audit-ledger.md` | 审计台账（台账表格机检依赖固定表头；结构映射口径见文档规范 §6） |
| `docs/design/governance/c22-manifest-flow-feasibility.md` | 未重译（结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/c22-pat-backward-compat-records.md` | 记录 / 落地分片（随主文档演进，暂不翻译） |
| `docs/design/governance/c22-pat-backward-compat.md` | 未重译（结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/caomei-ui-migration.md` | 未重译（结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/caomei-ui-migration-mapping.md` | 未重译（§12-§15.9 映射与评估补记；随主档不镜像） |
| `docs/design/governance/caomei-ui-migration-m31-proof.md` | 未重译（§15.10-§15.13 M31 实施实证；随主档不镜像） |
| `docs/design/governance/caomei-ui-migration-upgrades.md` | 未重译（§15.14-§15.19 版本升级实证 + §17 上游问题归因；随主档不镜像） |
| `docs/design/governance/deployment-ops-drills.md` | 实测证据分片（随主文档演进，暂不翻译） |
| `docs/design/governance/doc-governance.md` | 治理执行规范（现行权威；en 索引行指向 zh，1.0 后评估） |
| `docs/design/governance/docs-and-readme-i18n-rollout.md` | 记录 / 落地分片（随主文档演进，暂不翻译） |
| `docs/design/governance/docs-and-readme-i18n.md` | 未重译（结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/duration-input-and-env-units.md` | 未重译（结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/engineering-practice-notes.md` | 未重译（结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/executor-process-isolation.md` | 未重译（结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/executor-sandbox-implementation.md` | 未重译（结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/executor-sandbox-deployment-observability.md` | 未重译（§7.5 / §7.9-§7.10 部署预留与运行观测；随主档不镜像） |
| `docs/design/governance/executor-sandbox.md` | 未重译（结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/experience-archive-§1-§21-spec-compliance.md` | 经验归档分片（中文判例语料，翻译无收益） |
| `docs/design/governance/experience-archive-§22-§28-ci-environment.md` | 经验归档分片（中文判例语料，翻译无收益） |
| `docs/design/governance/experience-archive-§29-§35-integration.md` | 经验归档分片（中文判例语料，翻译无收益） |
| `docs/design/governance/experience-archive-§36-§40-toolchain.md` | 经验归档分片（中文判例语料，翻译无收益） |
| `docs/design/governance/experience-archive-§41-§48-archive-batch.md` | 经验归档分片（中文判例语料，翻译无收益） |
| `docs/design/governance/experience-archive-§49-§69-recent-investigation.md` | 经验归档分片（中文判例语料，翻译无收益） |
| `docs/design/governance/experience-archive-§70-§78-delivery-correctness.md` | 经验归档分片（中文判例语料，翻译无收益） |
| `docs/design/governance/experience-archive-§70-§99-delivery-platform.md` | 经验归档分片索引（中文判例语料，翻译无收益） |
| `docs/design/governance/experience-archive-§79-§85-ops-release.md` | 经验归档分片（中文判例语料，翻译无收益） |
| `docs/design/governance/experience-archive-§94-§99-execution-trust.md` | 经验归档分片（中文判例语料，翻译无收益） |
| `docs/design/governance/experience-archive.md` | 经验归档分片（中文判例语料，翻译无收益） |
| `docs/design/governance/github-action-workflow.md` | 未重译（结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/human-readable-docs.md` | 未重译（M80 人类文档分层设计；结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/gitignore-management.md` | 未重译（结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/global-skill-dedup-and-audit-cadence.md` | 未重译（#304 / #305 治理落地设计；结构映射口径见文档规范 §6） |
| `docs/design/governance/mcp-server.md` | 未重译（结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/override-protect-policy.md` | 未重译（结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/platform-ai-integration-governance.md` | 部分镜像：§8-§13 已译入 en `platform-ai-integration.md`（见 §English-side sections）；其余未译 |
| `docs/design/governance/platform-auth-users.md` | 未重译（结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/platform-image-variants.md` | 未重译（结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/platform-logging.md` | 未重译（结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/platform-notification.md` | 未重译（结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/platform-observability.md` | 未重译（结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/platform-page-decomposition.md` | 未重译（结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/platform-public-api.md` | 未重译（结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/platform-scheduled-batch-rollout.md` | 记录 / 落地分片（随主文档演进，暂不翻译） |
| `docs/design/governance/platform-scheduled-batch.md` | 未重译（结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/platform-ui-polish-m75.md` | 未重译（M75 细节体验与发布取证设计；结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/platform-ui-quality-remediation.md` | 未重译（M74 UI 整改设计；结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/pnpm-store-hygiene.md` | 未重译（结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/pr-build-deploy-signals.md` | 未重译（结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/pr-delivery-closure.md` | 未重译（结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/pr-delivery-closure-history.md` | 未重译（§13-§16 决策 / 边界 / 历史实证；随主档不镜像） |
| `docs/design/governance/pr-feedback-loop.md` | 未重译（结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/primeui-themes-v2-downgrade.md` | 未重译（结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/queue-stale-recovery.md` | 未重译（结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/release-1.0-readiness.md` | 1.0 台账（内部发布计划；en 索引行指向 zh） |
| `docs/design/governance/release-pipeline.md` | 未重译（结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/run-conclusion-semantics.md` | 未重译（结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/release-security-gate.md` | 未重译（结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/repo-auto-inference.md` | 未重译（结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/repo-execution-limits.md` | 未重译（结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/run-failure-taxonomy.md` | 未重译（结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/runtime-surface-weekly-scan.md` | 未重译（结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/sandbox-security-governance.md` | 未重译（结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/scan-preferences.md` | 未重译（结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/security.md` | 未重译（结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/session-wisdom-distillation.md` | 未重译（结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/skill-distribution.md` | 未重译（结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/source-pointer-governance.md` | 未重译（源码 / 设计稿指针治理策略；全量镜像属 1.0 后评估项） |
| `docs/design/governance/standards-experience-refactor.md` | 未重译（结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/verification-ci-alignment.md` | 未重译（结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/verification-compat-security-debt-m76.md` | 未重译（M76 验证链兼容与安全债收口设计；结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/platform-observability-ux-and-doc-budget-m77.md` | 未重译（M77 平台可观测性与 UX 补齐 + 文档预算收口设计；结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/platform-observability-security-m78.md` | 未重译（M78 平台可观测性与凭据安全边界收口设计；结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/axiom-remote-logging-m79.md` | 未重译（M79 Axiom 远程日志聚合设计；结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/mcp-trust-observability-m81.md` | 未重译（M81 MCP 可信与运行观测收口设计；结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/docs-readability-and-support-m82.md` | 未重译（M82 文档可读性与支持面收口设计；结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/platform-permission-delivery-m83.md` | 未重译（M83 平台权限与交付链路可信收口设计；结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/2026-12-19-next-stage-candidates.md` | 未重译（下一阶段候选规划（待用户裁定）；结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/2026-12-19-docs-p2-evaluation.md` | 未重译（人类文档 P2 评估；结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/2026-12-20-m85-parallel-verification.md` | 未重译（M85.5 并行验证与安全评估记录；结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/2026-12-20-m86-closing-verification.md` | 未重译（M86 收尾验证记录；结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/delete-confirmation.md` | 未重译（删除类操作统一二次确认交互设计；结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/2026-12-21-planning-inventory.md` | 未重译（规划盘点与下一阶段候选建议；结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/2026-12-22-issue-331-n1-acceptance.md` | 未重译（issue #331 n=1 人工可用性验收准备与 2027-01-02 所有者豁免关闭记录；结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/2026-12-22-parse5-security-override.md` | 未重译（parse5 high 安全告警修复记录；结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/2026-12-22-self-scan-lint-root-cause.md` | 未重译（平台 self-scan lint 预存失败根因复现与修复记录；结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/2026-12-22-platform-side-feedback.md` | 未重译（2026-12-22 巡检平台侧问题反馈接收与登记；结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/2026-12-23-node-baseline-policy-confirmation.md` | 未重译（Node 运行时安全基线策略确认记录；结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/2026-12-25-alert-waiver-config-evaluation.md` | 未重译（告警忽略 / 豁免配置可行性与方案评估；结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/2026-12-25-dependfix-waivers-spec-v0.1.md` | 未重译（dependfix 告警豁免文件规范 v0.1；结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/2026-12-25-generic-security-gate-feasibility.md` | 未重译（dependfix 通用依赖风险检查脚本 / 包 / Action 可行性评估；结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/2026-12-25-next-stage-planning.md` | 未重译（2026-12-25 M87 归档后下一阶段规划评估；结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/2026-12-25-platform-runtime-declaration-f1.md` | 未重译（F1 平台运行时声明解析与失败归因；结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/2026-12-26-next-stage-planning.md` | 未重译（2026-12-26 F1 本地交付后下一阶段规划评估；结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/2026-12-26-weekly-audit.md` | 未重译（2026-12-26 周期审计记录：周回归 / 安全 / UI；结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/2027-01-02-prerelease-audit.md` | 未重译（2027-01-02 发布前检查记录：周回归 / 安全 / UI / 发布预备；结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/2027-01-02-release-approval-environment.md` | 未重译（定时发布 Environment 人工审批门（方案 C）治理记录；结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/2026-12-26-f2-alert-status.md` | 未重译（F2 告警状态探测与报告口径校正；结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/2026-12-26-f3-long-running.md` | 未重译（F3 长耗时验证预算与超时披露；结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/2026-12-29-s1-waiver-report.md` | 未重译（S1 告警豁免只读报告实现记录；结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/2026-12-29-dependfix-waivers-spec-v0.2.md` | 未重译（Code Scanning 豁免规范 v0.2；结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/2026-12-29-s2-readonly-gate.md` | 未重译（S2 通用只读安全门禁与 legacy-release 实现记录；结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/2026-12-29-v02-runtime-release-repo-v1-migration.md` | 未重译（Code Scanning v0.2 运行时、release repo-v1 受控路径与迁移准备；结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/2026-12-30-platform-waiver-v02-p0.md` | 未重译（平台 v0.2 告警豁免 P0 实现记录；结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/2026-12-30-platform-waiver-v02-p1.md` | 未重译（平台 v0.2 告警豁免 P1 与验证预算夹取实现记录；结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/2026-12-31-unified-security-patrol-phase1.md` | 未重译（统一安全巡查第一阶段实现记录；结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/2026-12-31-unified-security-patrol-dispatch-takeover.md` | 未重译（统一安全巡查派发接线与 caomei-auth/momei 定时任务接管记录；结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/governance/platform-container-isolation.md` | 未重译（M85.6 平台容器执行器仓库级隔离设计；结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/modules/data-model.md` | 未重译（结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/modules/dependabot-fetcher-runtime.md` | 未重译（结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/modules/dependabot-fetcher.md` | 未重译（结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/modules/dependency-fixer-evolution.md` | 记录 / 演进分片（随主文档演进，暂不翻译） |
| `docs/design/modules/dependency-fixer-records.md` | 记录 / 落地分片（随主文档演进，暂不翻译） |
| `docs/design/modules/dependency-fixer.md` | 未重译（结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/modules/dependency-grouping.md` | 未重译（结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/modules/github-client-testing.md` | 未重译（结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/modules/github-client.md` | 未重译（结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/modules/index.md` | 未重译（结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/modules/pnpm-audit-fallback.md` | 未重译（结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/modules/pnpm-lockfile-fixer-records.md` | 记录 / 落地分片（随主文档演进，暂不翻译） |
| `docs/design/modules/pnpm-lockfile-fixer.md` | 未重译（结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
| `docs/design/modules/report-generator-records.md` | 记录 / 落地分片（随主文档演进，暂不翻译） |
| `docs/design/modules/report-generator.md` | 未重译（结构映射口径见文档规范 §6；全量镜像属 1.0 后评估项） |
