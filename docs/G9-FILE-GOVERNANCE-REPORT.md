# G9-FILE-GOVERNANCE-REPORT

日期：2026-12-07。

## 清理前后

| 指标 | G7 清理后 | G9 清理后 | 变化 |
|---|---:|---:|---|
| 文件总数 | 1,438 | **1,492** | +54（新增 pipe 测试 3 + g7-activation + g8-txn 4 + pin-helper-mvid + G7/G8/G9 docs 19 + .git 对象增长） |
| 总大小 | 13,169,512 B | **≈13.4 MB** | +≈0.2 MB（全部为新增功能文件与证据） |
| 删除 | — | `scripts/_g8-patch-recover.mjs`（一次性补丁脚本） | 1 文件 |

## 本轮清理判定

| 对象 | 理由 | 处置 |
|---|---|---|
| `scripts/_g8-patch-recover.mjs` | 一次性补丁脚本，内容已提交到 action-journal.js | **删除** |
| `scripts/_g9-patch-pipe.mjs` | 一次性补丁脚本 | **删除** |
| `.tmp-script.js` | 上轮已删 | 确认不存在 |
| dist/dsh-task-notifier-2.1.0.zip | 整改前基线 | **保留**（§5.2 要求保留） |
| test-results/ 各命名日志 | 审计证据 | **保留** |
| docs/ G2–G9 报告 | 审计证据 | **保留** |

无其他新增可删项（前轮已清理到位）。
