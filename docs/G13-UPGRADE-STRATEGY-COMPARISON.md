# G13-UPGRADE-STRATEGY-COMPARISON

日期：2026-12-07。

## 方案 A：支持 protocol 3→4 升级

| 维度 | 评估 |
|---|---|
| 迁移程序 | 需检测旧 Helper 进程→终止→清理 protocol-3 目录→安装 protocol 4 Helper→保留 dataDir→验证 |
| 版本识别 | 需读取旧 metadata.json 的 protocol 字段 |
| 备份恢复 | 需备份 dataDir（Journal+History+Config）以防迁移失败 |
| 旧 Helper 清理 | 需终止旧进程 + 删除旧版本/哈希目录 |
| Journal 迁移 | **不需要**（SCHEMA=1 跨协议兼容） |
| 配置迁移 | **不需要**（Config v2 跨协议兼容） |
| History 迁移 | **不需要**（SCHEMA=2 跨协议兼容） |
| 失败回滚 | 需保留旧 Helper 二进制 + 回滚脚本 |
| 可信旧包 | **不可得**（2.1.0 基线禁止；无其他受信来源） |
| 额外测试矩阵 | 升级安装、中断恢复、旧 Helper 残留清理、新旧共存 |
| 实现成本 | 高（迁移程序 + Supervisor 扩展 + 多轮测试） |
| 风险 | 中（迁移失败可能丢用户数据；旧 Helper 进程残留竞态） |
| 测试成本 | 高（需可信旧包 + 升级/回滚/中断全覆盖） |
| 长期维护 | 低（一次性迁移） |

## 方案 B：只支持全新安装

| 维度 | 评估 |
|---|---|
| 安装前检测 | Supervisor 已有版本/哈希/协议校验（`HELPER_PROTOCOL_MISMATCH` fail-closed） |
| 旧 Helper 残留 | 旧 Helper 以不同版本/哈希目录 side-by-side 存在，不冲突 |
| 旧进程 | 旧 Helper 的 mutex 按 root 隔离，新 Helper 使用不同 root 不冲突 |
| 用户数据 | dataDir 不随协议变更——Journal/History/Config 自动保留 |
| 用户提示 | 需在 README/发布说明中明确"不支持直接升级" |
| 旧配置 | Config v2 保留，新 Runtime 直接读取 |
| 验证 | `npm test` + Loader + 官方生命周期已在 protocol 4 全通过 |
| 实现成本 | **零**（当前架构已天然支持 side-by-side） |
| 风险 | **低**（fail-closed 校验已存在） |
| 测试成本 | **零**（现有测试已覆盖） |
| 长期维护 | **零** |

## 对比结论

| | 方案 A（升级） | 方案 B（全新安装） |
|---|---|---|
| 实现成本 | 高 | **零** |
| 风险 | 中 | **低** |
| 测试成本 | 高 | **零** |
| 数据安全 | 需额外保护 | **自动保留**（dataDir 跨协议兼容） |
| 当前可行性 | **不可行**（无可信旧包） | **可行**（现有架构已支持） |

**方案 B 显著优于方案 A。**
