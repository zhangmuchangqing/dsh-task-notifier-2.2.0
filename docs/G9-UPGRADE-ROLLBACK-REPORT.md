# G9-UPGRADE-ROLLBACK-REPORT

日期：2026-12-07。

## 旧版本来源审计

| 来源 | 可信度 | 判定 |
|---|---|---|
| `dist/dsh-task-notifier-2.1.0.zip`（29 entries，`F4E8B959…`） | 整改前基线，任务书明确"不得用作交付或安装候选" | **不可信** |
| `dist/dsh-task-notifier-2.2.0.zip`（历史 32 entries `7B5F4F74…`） | G6 产物， protocol 3 | **不可信**（protocol 不匹配当前 Helper min=4） |
| `test-results/*/dsh-task-notifier-2.2.0.zip` 多轮 | 各轮历史候选 | **不可信**（协议/安全边界不同） |
| Git 历史 | 无远程、无 tag、无 Release | **无发布级锚点** |

**结论：无可信旧版本安装包。升级验收 BLOCKED——不得伪造。**

## 升级逻辑静态审计（非运行验收）

| 方面 | 实现 |
|---|---|
| Supervisor 安装 | 版本/哈希目录 side-by-side（`v<ver>-<hash16>`），staging→校验→rename→activate |
| 安装失败回滚 | staging 失败→清 temp；installed 校验失败→新 UUID 后缀目录，不覆盖旧版 |
| Helper 替换 | `verifiedFallback` 仅从包内 trusted manifest 选择兼容旧版并重新校验 |
| 配置迁移 | `Config v2` 读取 V1 不主动写回；runtime read-time migration |
| 用户数据 | history（notifications-v2.jsonl）与 Journal（actions-v1）独立于 Helper 安装目录，升级不触碰 |
| 回滚 | README 明确"只使用保留的已验证兼容包/Helper"，确认旧实例退出后处理；不删旧历史 |
| 协议 | Helper metadata `protocol: {min:4,max:4}`；旧 Helper protocol 3 会被 `HELPER_PROTOCOL_MISMATCH` 拒绝 |

## 回滚测试（G7 已验，本轮确认仍成立）

中断安装（add 启动 60ms 后 kill）→ 官方 remove（exit 0）→ re-add（exit 0，32→33 文件，Helper 一致）→ manifest 正常。日志 `test-results/g7/logs/rollback-*.out`。

## 判定

- 升级运行验收：**BLOCKED**（无可信旧版本来源）
- 回滚机制：**VERIFIED**（G7 实测 + 本轮确认仍成立）
- 升级逻辑静态审计：完成，未发现明显缺陷
