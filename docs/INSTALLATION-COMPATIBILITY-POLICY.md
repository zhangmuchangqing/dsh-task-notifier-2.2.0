# G14-INSTALLATION-COMPATIBILITY-POLICY

日期：2026-12-07。**正式产品政策（用户已批准方案 B）。**

## 1. 适用版本

当前正式候选采用 **protocol 4**（`dsh-task-notifier@2.2.0`，Helper `min=4, max=4`）。

## 2. 兼容性声明

- protocol 3 **不支持**直接升级到 protocol 4。
- **不允许**通过直接覆盖安装将 protocol 3 替换为 protocol 4。
- **不提供** protocol 3→4 自动迁移。
- protocol 4 采用**全新安装**策略。

## 3. 安装前检查

| 检查 | 实现状态 | 说明 |
|---|---|---|
| 检测 protocol 版本 | ✅ 已实现 | `HELPER_PROTOCOL_MISMATCH` fail-closed（`helper-supervisor.js:232`） |
| 检测 Helper 哈希/PE | ✅ 已实现 | 单句柄 SHA-256 + PE/CLR 校验 |
| 检测旧 Helper 进程 | ✅ 已有 | per-root Local mutex；跨协议不同 root 不冲突 |
| 主动提示用户卸载旧版 | ❌ 未实现 | 需在安装说明/发布说明中人工指引（已交付草案） |

## 4. 卸载旧版本

| 步骤 | 说明 |
|---|---|
| 卸载插件文件 | 通过 DSH 插件管理器 remove（`dsh plugin --profile <p> remove <name>`） |
| 旧 Helper 进程 | Helper 由 Runtime 生命周期管理；remove 后 Helper 随 dispose 退出 |
| 旧 Helper 文件 | 版本/哈希目录 side-by-side，不会被新版本覆盖 |
| 旧 IPC 目录（protocol-3/） | 不与新 IPC（不同路径）冲突；可选择性手动清理 |
| **用户数据** | **保留**：`dataDir`（Journal、History、Config）不随协议变更 |

## 5. 数据保留

| 数据类型 | 路径 | 卸载行为 | 跨协议兼容 | 源码证据 |
|---|---|---|---|---|
| 程序文件 | `node_modules/` | 随插件 remove 删除 | — | pnpm |
| Helper | `bin/dsh-notifier-host.exe` | 随插件 remove 删除 | — | pnpm |
| Config | DSH profile config | **保留**（ConfigEditor 管理，非插件卸载路径） | ✅ Config v2 | `config.js:2` |
| Journal | `dataDir/actions-v1/` | **保留**（Supervisor/HostLink 均不删除 dataDir） | ✅ SCHEMA=1 | `action-journal.js:5` |
| History | `dataDir/notifications-v2.jsonl` | **保留**（同上） | ✅ SCHEMA=2 | `history.js:9` |
| 日志 | `dataDir/logs/` | **保留** | — | `storage-maintenance.js` |
| IPC | `dataDir/ipc/` | 卸载后残留（下次启动自动重建） | — | `hostlink.js:37` |

**注意：数据文件格式兼容不等于整个升级流程已经验证。** 本政策基于格式审计和 side-by-side 架构分析，非真实升级/恢复现场测试。

## 6. 新版本安装

使用 protocol 4 安装包。安装后验证：

1. Helper SHA-256 与 metadata 一致。
2. `state.kv` `protocol=4`。
3. Loader `ready()` 返回有效 state。
4. IPC 连接正常。
5. 配置和 Journal 可读。

安装后健康检查已由现有测试覆盖（`npm test` 197/195/0/2、native 17/4/10、pipe 3/3、Loader 2/2、官方生命周期 remove+add exit 0）。

## 7. 失败处理

安装或启动失败时：**停止操作，保留数据，收集日志**。不得建议用户直接删除整个数据目录。

错误代码示例：`HELPER_PROTOCOL_MISMATCH`、`MANAGED_PROCESS_REQUIRED`、`HELPER_READINESS_TIMEOUT`。

## 8. 已知限制

- 不支持 protocol 3→4 直接升级（本政策核心声明）。
- 管道控制面默认关闭（ack 闭环已实现但跨用户未验证）。
- 本版本未经 Authenticode 代码签名。
- 跨用户 DACL 拒绝未实测。
'@ | Set-Content docs\INSTALLATION-COMPATIBILITY-POLICY.md -Encoding utf8
Write-Output 'policy written'