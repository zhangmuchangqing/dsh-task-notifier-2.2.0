# G10-UPGRADE-READINESS

日期：2026-12-07。

## 旧版本来源

| 来源 | 可信度 | 判定 |
|---|---|---|
| dist/dsh-task-notifier-2.1.0.zip | 整改前基线 | **不可信**（任务书禁止） |
| dist/dsh-task-notifier-2.2.0.zip（32 entries `7B5F4F74…`） | G6 产物，protocol 3 | **不可信**（protocol 4-4 不匹配） |
| test-results/ 各轮历史 ZIP | 同上 | **不可信** |

**结论：无可信旧版本安装包。升级验收 BLOCKED——不得伪造。**

## 回滚

G7 已 VERIFIED（中断安装→官方恢复→重装成功）。本轮确认：回滚机制不受 protocol 3→4 升级影响（回滚操作在 pnpm/profile 层，不涉及 Helper 协议），证据仍成立。
