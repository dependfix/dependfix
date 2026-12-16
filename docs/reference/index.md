# 参考

> 查参数、配置、接口与契约时从这里进入。按任务一步步做，请看「使用」下的页面。

## 任务指南

- [只读扫描（report-only）](../guide/report-only.md) —— 不修改仓库的告警巡检与报告
- [修复并提 PR（fix-and-pr）](../guide/fix-and-pr.md) —— 升级依赖、验证、推送分支并创建 PR
- [Token 配置](../guide/token-configuration.md) —— PAT 选择、最小权限、创建与验证
- [GitHub Action 使用](../guide/github-action.md) —— 在 Actions 中定时或手动触发
- [Docker 部署](../guide/deployment.md) —— 自托管平台部署

## 命令与参数

- [CLI 使用](../guide/cli.md) —— 四种运行模式、完整参数表、跨大版本升级边界
- [GitHub Action 使用](../guide/github-action.md) —— 输入参数、输出、权限与 token
- [Token 配置](../guide/token-configuration.md) —— PAT 选择、最小权限、创建与验证
- [配置说明](../guide/configuration.md) —— 配置来源、最小示例与常用配置
- [配置参考](./configuration.md) —— 全部配置项与环境变量表

## 接口与契约

- [只读 API v1](../guide/api-v1.md) —— 运行与报告查询接口、鉴权与分页
- [1.0 契约冻结与迁移](../guide/contract-freeze.md) —— 对外契约清单与弃用策略
- [1.0 真实环境验证矩阵](../guide/real-env-matrix.md) —— 已验证环境与未覆盖边界

## 平台与运维

- [平台使用](../guide/platform.md) —— 凭据、仓库导入、扫描与只读观测
- [Docker 部署](../guide/deployment.md) —— 镜像变体、环境变量、备份恢复与升级
- [平台环境变量](./platform-environment.md) —— 平台（`apps/platform`）全部部署环境变量
- [沙箱执行](../guide/sandbox.md) —— rootless 容器、出站策略与错误码

## 排障

- [部署排障](../troubleshooting/deployment.md) —— 启动 / 迁移（schema 漂移）/ 权限 / 镜像变体 / 队列故障
- [扫描队列排障](../troubleshooting/scan-queue.md) —— 无消费者 / 一直 pending / 孤儿任务 / 去重键 / 降级同步
- [验证链排障](../troubleshooting/verification.md) —— 验证失败 / 基线红 / 安装超时与 OOM / CI 口径 / 外联审计

## 版本与发布

- [发布记录](../guide/release-records.md) —— 各版本变更摘要
- [PR 自动合并配置](../guide/auto-merge.md) —— Mergify 规则与标签约定

## 项目内部

系统架构、模块设计、规范与规划面向贡献者与维护者，入口在顶部「参考」之外的侧栏分组（设计 / 项目规范 / 规划 / 调研）。初次使用不需要阅读这些内容。
