---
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
    - title: 本地跑一次扫描或修复
      details: npx 零安装。先用 report-only 看告警清单，再决定 fix 或 fix-and-pr；支持 owner 批量巡检与无 token 的 pnpm audit 回退。
      link: /guide/cli
    - title: 接入 CI 自动修复
      details: "一行 uses: dependfix/dependfix 接入 GitHub Actions，按计划或手动触发，自动开 PR、跑验证并等待 CI 结果。"
      link: /guide/github-action
    - title: 自托管平台与隔离执行
      details: Docker 一键部署管理平台，集中管理多仓库与凭据；沙箱执行把依赖脚本关进独立 rootless 容器。
      link: /guide/platform
---

## 工作原理

1. **拉取**：从 GitHub 读取 Dependabot / Code Scanning 告警，或在本地用 `pnpm audit` 取数。
2. **过滤**：按严重级别、仓库名单与 topic 过滤，合并重复告警。
3. **修复**：升级受影响的依赖，必要时修复 lockfile 与 pnpm overrides。
4. **验证**：执行目标仓库的安装、lint、构建、类型检查与测试；失败自动回滚。
5. **交付**：本地提交、推送分支并创建 PR；重复运行按修复内容去重。
6. **报告**：输出 Markdown + JSON 报告与趋势索引，可归档、可审计。

## 版本

<img alt="Version" src="https://img.shields.io/github/v/tag/dependfix/dependfix" /> <img alt="Node" src="https://img.shields.io/badge/node-%5E22.23.5%20%7C%7C%20%5E24.22.3%20%7C%7C%20%5E26.13.1-blue.svg" />

发布说明见 [GitHub Releases](https://github.com/dependfix/dependfix/releases) 与[发布记录](./guide/release-records.md)；本页未列出的内容可在[参考](./reference/index.md)或侧栏「项目规范」「规划」「设计」中找到。
