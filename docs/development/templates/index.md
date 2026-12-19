# 页面模板

> **本页解决什么**：为不同用途的文档提供可直接复制的最小骨架。**适合谁**：准备新增或重写文档页面的贡献者。

## 模板清单

| 类型 | 适用场景 | 模板 |
|:--|:--|:--|
| 教程（tutorial） | 带读者走通第一件事 | [tutorial.md](./tutorial.md) |
| 任务（how-to） | 完成一件具体任务，可跳读 | [how-to.md](./how-to.md) |
| 参考（reference） | 查参数、字段、端点与契约 | [reference.md](./reference.md) |
| 解释（explanation） | 讲清概念、取舍与安全边界 | [explanation.md](./explanation.md) |
| 排障（troubleshooting） | 症状 → 原因 → 修复 → 验证 | [troubleshooting.md](./troubleshooting.md) |

## 使用方式

1. 先按读者的任务选择类型；一页只服务一个主要任务。
2. 复制对应模板到目标目录，保留章节顺序，删除不适用的小节时在页首说明原因。
3. 页面合同与长度预算见[人类可读文档分层设计](../../design/governance/human-readable-docs.md)；写完后运行 `pnpm run gates:docs` 与 `pnpm docs:build`。
4. 试用页面：[开发入口](../index.md) 使用本目录的解释 / 任务结构组织。

## 下一步

- [开发入口](../index.md)
- [文档规范](../../standards/documentation.md)
- [项目概览](../../project/index.md)
