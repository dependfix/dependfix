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

## 维护规则

1. 每次专项审计追加一行，日期用 `YYYY-MM-DD`，不覆盖历史行。
2. `范围` 取 `security` / `ui` / `both`；`结论` 取 `pass` / `reject`；`blocker` 为非负整数。
3. 证据优先给本仓 Markdown 指针；issue / run 链接放在备注。
4. 发版前 UI 门禁读取「日期不早于上个 `v*` tag 日期」的最新 `ui` / `both` 行；`reject` 或 `blocker > 0` 阻断。
5. blocker 关闭并复验后才可新增 `pass` 行；不得把旧行改写为 `pass`。
6. 含密钥、token、用户隐私数据的原始证据不得入库。
