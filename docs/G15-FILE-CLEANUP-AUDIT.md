# G15-FILE-CLEANUP-AUDIT

日期：2026-12-07。只读文件审计（本轮不实际删除）。

## 项目体量

| 区域 | 文件 | 大小 |
|---|---:|---:|
| **总计** | **1,894** | **13,961,612 B (13.3 MB)** |
| test-results/ | 1,558 | 11.15 MB |
| .git/ | 142 | 0.74 MB |
| docs/ | 91 | 0.30 MB |
| test/ | 53 | 0.29 MB |
| dist/ | 2 | 0.25 MB |
| src/ | 21 | 0.24 MB |
| host/ | 3 | 0.12 MB |
| 其他（bin/scripts/client/locale/config） | 20 | 0.13 MB |

## 分类

| 分类 | 文件 | 说明 |
|---|---|---|
| A 生产必需 | src/21, host/3, client.js, locale/2, package.json, cordis.patch.yml, icon.svg, bin/3, dist/dsh-task-notifier-2.2.0.zip | **禁止删除** |
| B 开发/测试必需 | test/53（含 pipe-stability 等）, scripts/9, .gitignore | **禁止删除** |
| C 历史归档 | docs/91（G2–G15 全部报告） | **保留** |
| C 历史归档 | test-results/ 命名日志（g7-*.log, g8-*.log, g9-*.log, g10-*.log, remediation-*.log, native-regression.json 等） | **保留** |
| C 历史归档 | test-results/ 隔离目录（loader-anchor/, loader-home/, g7/） | **保留**（Loader/官方安装测试依赖） |
| D 可删除候选 | test-results/ 部分本轮新增临时目录（pipe-stress-* 等） | **保留**（本轮证据） |
| D 可删除候选 | IMPLEMENTATION-STATUS.md 中过期历史段落 | **保留**（历史审计证据） |
| E 用途不明 | 无 | — |

## 大文件

| 文件 | 大小 | 引用 | 分类 |
|---|---|---|---|
| test-results/loader-anchor/ | — | Loader 测试依赖 | C 保留 |
| test-results/g7/pkg/ | — | 官方生命周期测试依赖 | C 保留 |
| dist/dsh-task-notifier-2.2.0.zip | 150,351 B | **当前冻结候选** | A 保留 |
| dist/dsh-task-notifier-2.1.0.zip | 116,865 B | 整改前基线 | C 保留 |

## 结论

**无可安全删除的 D 类文件。** G7 轮已清理 183 个过期测试根目录（2,323 文件 / 1.93 MB）。当前项目体量 13.3 MB 已接近最小化。`test-results/` 占 11.15 MB，其中大部分为本轮验收证据（pipe-stability、loader-anchor、g7/），不可删除。
