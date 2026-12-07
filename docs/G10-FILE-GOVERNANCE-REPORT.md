# G10-FILE-GOVERNANCE-REPORT

日期：2026-12-07。

## 盘点

| 指标 | 值 |
|---|---:|
| 文件总数 | 1803 |
| 总大小 | 13818315 B |
| test-results/ | 略（隔离日志与测试产物，全部 gitignored） |
| .git/ | 略 |

## 本轮清理

| 对象 | 理由 | 处置 |
|---|---|---|
| scripts/_g8-patch-recover.mjs | 一次性补丁脚本 | 已删（G9 清理时遗漏） |
| scripts/_g9-patch-pipe.mjs | 一次性补丁脚本 | 已删 |
| .tmp-script.js | 历史一次性脚本 | 已删（G9 前清理） |

无其他新增可删项。G7 清理已到位（183 个一次性测试运行根已删，2,323 条 SHA-256 清单在案）。
