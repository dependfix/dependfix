# 当前阶段待办

> 本文件**仅**登记当前阶段活跃待办；已闭环阶段归档于 [todo-archive.md](todo-archive.md)；未排期 / 延期 / 远期 / 长期主线 / 已知边界登记于 [backlog.md](backlog.md)。

---

## 文档位置速查

| 内容类型 | 位置 |
|:--|:--|
| 当前阶段任务 | 无活跃阶段（M71 已于 2026-12-03 归档；下一阶段待规划） |
| 已完成阶段归档 | [todo-archive.md](todo-archive.md)（阶段索引 + [archive/](archive/) 分片；M0-M71 已归档） |
| 里程碑与阶段交付 | [roadmap.md](roadmap.md)（M0-M71 已归档；下一阶段未规划） |
| 未排期 / 延期 / 远期 / 长期主线 / 已知边界 | [backlog.md](backlog.md) |
| 历史归档索引 | [archive/index.md](archive/index.md) |

---

## 当前阶段

**无活跃阶段**（M71 发布窗口启用与文档债收口已于 2026-12-03 归档）。下一阶段由 [backlog.md](backlog.md) 候选池重新评估后立项（需用户决策）；「定时发布启用」「发布构建复用取证」两项与其余延期项保持 backlog 登记，不占阶段编号。

> M71 归档正文（含两条追加临时待办：交付前验证证据收紧 / GitHub App 凭据导入与扫描认证修复）见 [archive/todo-archive-phases-m71.md](archive/todo-archive-phases-m71.md)。

### 追加临时待办（不占阶段条目编号）

#### GitHub App 提交归属到安装 bot（2026-12-03，用户报告）

- **目标**：使用 GitHub App 凭据时，提交作者应关联到该 App 的安装 bot，而不是 PAT 固定 `dependfix[bot]`。
- **范围**：`credential-auth`（用 `GET /users/{botLogin}` 取 bot user ID；未填时经 App JWT 读取 `GET /app` slug）、orchestrator（仅交付模式解析并注入 `commitAuthor`）、容器 `RuntimeConfig.commitAuthor` / sandbox `DEPENDFIX_COMMIT_AUTHOR`、引擎作者优先级（`githubApp > commitAuthor > 固定`）与 `GITHUB_APP_CONFIG.botUserId`、文档与测试。
- **验收**：① noreply 邮箱数字前缀为 bot user ID（不是 App ID）；② report-only 不解析 / 不注入；③ 解析失败回退固定作者；④ 作者优先级单测；⑤ lint / typecheck / 单测 / build 通过。
- **状态**：✅ 已完成（`fd833a08`）。**残余验证**：真实环境一次 fix 后核对 `git log` 与 GitHub commit / PR 归属（需用户环境，见 backlog 待人工验收）。
- **不做**：不把 PEM 透传执行器；不改 PAT 路径。

#### API 密钥有效期与权限范围（2026-12-03，用户请求）

- **目标**：创建 API 密钥时可选择有效期与权限范围；轮换机制先入 backlog。
- **范围**：`apikey` 创建接口（`scope` / `expiresInDays`）、`api-key-guard` 任意 scope 命中、日志端点 `read|logs`、密钥页表单 / 列表、i18n、审计 payload、API 指南与设计稿；backlog 新增轮换与 `requireScope` 必填化候选。
- **验收**：① `logs` key 不能读其它只读端点；② 有效期含永不过期且鉴权一致；③ 非法参数 400；④ 列表展示权限与到期；⑤ e2e / 单测 / 门禁通过。
- **状态**：✅ 已完成（`a6a1bf90`）。

#### GitHub App 仓库列表全量分页与倒序（2026-12-03，用户报告）

- **目标**：批量导入的 App 仓库列表不再只返回首页 100 个，且与 PAT 路径一样按更新时间倒序。
- **范围**：`importable.get.ts` 显式翻页（上限 2000 + `truncated`）、按 id 去重、客户端 `updated_at` 倒序、owner 推导只取首页；测试与快速上手文档。
- **验收**：① 多页合并为全量（含边界用例）；② 排序与 PAT 一致；③ 超过上限标记 `truncated`；④ typecheck / 单测通过。
- **状态**：✅ 已完成（`1eb4f057`）。**残余验证**：状态超过 100 个仓库的真实 App 安装端到端冒烟。
