---
# https://vitepress.dev/reference/default-theme-home-page
layout: home

hero:
    name: "dependfix"
    text: "自动修复 GitHub 安全告警"
    tagline: "Dependabot / Code Scanning 告警的批量、可控修复与 PR 自动创建"
    actions:
        - theme: brand
          text: 快速开始
          link: /guide/quick-start
        - theme: alt
          text: GitHub
          link: https://github.com/dependfix/dependfix

features:
    - title: CLI 一键使用
      details: report-only / fix / fix-and-pr / cleanup-branches 四类命令，npx 零依赖上手，支持 owner / topic 多仓库治理。
      link: /guide/quick-start
    - title: GitHub Action 集成
      details: "通过 uses: dependfix/dependfix@v1.1.0 一行接入 CI，支持定时、手动、PR 触发，可自定义验证命令。"
      link: /guide/quick-start
    - title: AI 研判 breaking change
      details: 跨大版本升级时自动采集 Changelog，多 provider 研判（DeepSeek / OpenAI），输出结构化 patch 与安全门建议。
      link: /guide/quick-start
    - title: 本地无 token 回退
      details: 无 GITHUB_TOKEN 时自动回退 pnpm audit 数据源（--alerts-source pnpm-audit），单机离线即可扫描。
      link: /design/modules/pnpm-audit-fallback
    - title: 独立管理平台
      details: Nuxt 全栈 Web UI：仓库/凭据管理、扫描触发、仪表板、RunDetailDialog、PR Check 监测；支持 Docker 一键部署。
      link: /design/governance/architecture
    - title: 自动修复 frozen-lockfile
      details: 7 类 pnpm i --frozen-lockfile 失败分类 + 多策略修复链（按文档审计与供应链信号披露）。
      link: /design/modules/pnpm-lockfile-fixer
    - title: 安全与治理
      details: PR 内容指纹去重（关旧开新）+ Token 不落盘 + 凭据最小权限注入 + 出子白名单审计 + 危险 PR 阈值阻断；安全设计入口见治理索引。
      link: /design/governance/index
    - title: 架构与数据模型
      details: 模块边界、依赖分组升级、依赖图与执行矩阵；系统级设计见架构文档。
      link: /design/governance/architecture
    - title: 路线图
      details: M0-M79 已归档；**M79 Axiom 远程日志聚合已于 2026-12-12 归档**（6 原子全部闭环：配置闸门与发送器 / 进程级日志转发 / run·job 关联上下文 / 运行详情查询入口 / 文档与部署接线 / 门禁与验证；阶段窗口内另完成运行列表告警数对齐 + PR 交付列临时待办；包含 `38536c72` 的推送 tip `4f758993` 后 Test / CodeQL / Docker / VitePress / TODO 全绿，`fe74279f` 后 Test / CodeQL / VitePress / TODO 全绿（无 Docker））；**M78 平台可观测性与凭据安全边界收口已于 2026-12-10 归档**（6 原子全部闭环：运行详情暗色日志视觉 / API 密钥失效态与可达性 / liveness 依赖图守卫 / MCP 最近报告取数 / 测试稳定性定性 / 文档治理小项；push `dd029192` 后 Test / CodeQL / Pages / TODO 全绿（Docker 镜像 workflow 报告时点仍在运行））；**M77 平台可观测性与 UX 补齐 + 文档预算收口已于 2026-12-10 归档**（5 原子全部闭环：日志区 light/dark 基线与暗色可读性 / API 密钥页视觉与无障碍 / health 队列降级快照 / `batch.e2e` 行定位清收 / 规范预算压缩与 archive-log 规则校准；push `1d626e83` CI 全绿）；**M76 验证链兼容与安全债收口已于 2026-12-08 归档**（5 原子全部闭环：`DEPENDFIX_AUDIT_NO_PROXY` 操作者豁免与报告披露 / minimatch 安全债清零 / e2e 行定位稳定性 / 运行详情资源与 OOM 可观测性 / `AC\d` 与指南外链门禁；dispatch run `48077584094` 自证验证链不再假红）；**M75 平台细节体验与发布窗口取证已于 2026-12-07 归档**（4 原子 + 2 条追加待办闭环；定时发布首窗口取证移入 backlog 延期项）；**M74 平台 UI 质量整改已于 2026-12-05 归档**（同日规划，6 原子：移动导航 / 浮层响应式 / 亮暗对比度与首帧 / 文档语义与 H1 / 可访问性与列宽 / 390 基线与守卫）；**M73 运行面残余与凭据体验收口已于 2026-12-04 归档**（2026-12-03 规划，5 原子：CI 镜像脚本多形态 / 白名单预存改动归属 / overrides 生命周期 Action 与 kept 状态 / API 密钥提醒合并与转义 / 轮换页参数与状态）；**M72 平台鉴权与依赖治理已于 2026-12-03 归档**（2026-12-03 规划，4 原子：pnpm overrides 生命周期 / API 密钥轮换 / v1 scope 必填化 / 指针漂移治理）；**M71 发布窗口启用与文档债收口已于 2026-12-03 归档**（2026-11-30 规划，6 原子中 4 项闭环：企业私服独立 CDN 域补录 / 扫描偏好服务端跨设备默认 / 设计文档与规范体量治理 / `git-signing` 更名；另 2 项〔定时发布启用、发布构建复用取证〕因发布窗口依赖，于 2026-12-03 移出至 backlog 延期项）；**M70 交付回环与候选池治理已于 2026-11-30 归档**（4 原子：升级探针合批与回滚粒度 / PR 回环有界重试 / 候选池双轴评分 / backlog 容量治理）；**M69 执行链与并发正确性收口已于 2026-11-28 归档**（4 原子：`pnpm_audit` 无 token 回退 / 默认链 Nuxt `prepare` 前置 / 批次续跑并发互斥 / 契约抽取器嵌入列判据）；**M68 运行面安全与镜像供应链已于 2026-11-28 归档**（2026-11-26 规划，5 原子：独立 installer 已闭环〔slim 默认镜像 + full 变体回退〕 / 运行面漏洞周检已闭环〔Node + Alpine 周检，首跑命中 zlib〕 / 沙箱双架构冒烟已闭环〔拉取式四组合 + GHCR 私有包登录实证〕 / 镜像构建去重第一期（AC1）已闭环〔构建腿 9 → 3；AC2 / AC3 已于 2026-11-30 上收，2026-12-03 移出至 backlog 延期项，等首个定时发布窗口取证；dependabot PR #279 已事实闭环〕 / 发布采集时点已闭环）；**M67 交付与发布链可信残余已于 2026-11-26 归档**（2026-11-25 规划，5 原子：无补丁版本告警稳定结论 / 平台基线红交付载体与仓库级配置 / 发布工作流无变更周空跑短路 / 破坏性提交机检 / 备份 `.tmp` 清扫年龄门槛；`gates:docs` 22 项、最终 push CI 全绿）；**1.0.0 已于 2026-11-07 发布**（npm 5 包 + `v1.0.0` + `@v1` + 镜像 `platform-1.0.0`）；**M60 平台减法与沙箱可用性已于 2026-11-15 归档**（5 原子：页面体量 / 死代码 / 筛选与级别单源 / 沙箱自检与 opt-in / 启用排障文档；M60.4 gated 真实容器取证仍为未证实项）；**M61 文档与 AI 治理（第四期）已于 2026-11-16 归档**（6 原子：归档链接前缀治本 / 大文档保序拆分 / 文档体量回归 / AI 资产机检门禁 / skill 分发面准确性 / 文档口径收口；`gates:docs` 扩至 21 项）；**M62 运行日志复盘与执行成本收口已于 2026-11-19 归档**（6 原子：红仓库 baseline 短路 / 命令级 OOM 分层 / 跨 major 判定前移 / 只读验证链 / 安装失败逐告警结论 / 收尾未 settle 假超时）；**M63 平台对外只读观测面已于 2026-11-20 归档**（5 原子：日志聚合与丢弃披露 / 共享视图层与 v1 骨架 / API key 与安全面 / 其余 v1 端点与契约守卫 / MCP remote；9 个 v1 只读端点与 9 个 MCP tool）；**M64 执行面安全与交付闭环已于 2026-11-21 归档**（5 原子：执行子进程 env 硬化 / 外联审计覆盖面收口 / 沙箱 install 快速失败与预算透传 / 批次级续跑入口 / 规划文档模型 v1；全部 Review Gate Pass）；**M65 平台可观测性与健康已于 2026-11-23 归档**（5 原子：Sentry 接入 / 健康检查与 uptime / 邮件超时约束 / provider 原生日志富化 / 可观测性门禁；容器健康探针 `docker inspect healthy` 已实测回填）；**M66 执行结果可信与失败归因已于 2026-11-25 归档**（6 原子 + pnpm store 治理与 API 安全审计两个临时批：peer-only 同 major 回退 / checkpoint 未知失败有界重试 / PR 关闭后分支回收与 `push_failed` 非快进·凭据·网络细分 / 验证跳过交付影响与未交付结论 / 门户亚像素复核与取证口径订正 / API 密钥管理入口；原「无补丁告警口径」已于 2026-11-24 阶段容量再平衡移出 backlog，2026-11-25 重新上收进 M67）；1.0 门槛终态见 design/governance/release-1.0-readiness，插队容量治理规则见规划规范 §3.1.1。
      link: /plan/roadmap
    - title: 当前任务
      details: 查看下一阶段规划与归档历史、验收指标与依赖；待办积压与已知边界。
      link: /plan/todo
    - title: 项目规范
      details: AI 协作、开发、测试、文档、安全、Git、规划、API、平台、i18n 等 13 项规范的索引入口。
      link: /standards/index
---