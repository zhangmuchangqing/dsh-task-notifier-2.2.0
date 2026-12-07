# G13-CLEAN-INSTALL-POLICY

日期：2026-12-07。方案 B 全新安装政策。

## 安装前

| 检查 | 实现状态 | 说明 |
|---|---|---|
| 检测已安装版本 | ✅ 已有 | Supervisor `readActive()` + 版本/哈希目录 |
| 检测 protocol 版本 | ✅ 已有 | `HELPER_PROTOCOL_MISMATCH` fail-closed |
| 检测旧 Helper 运行中 | ✅ 已有 | per-root Local mutex；旧 Helper 用不同 root 不冲突 |
| 检测旧进程残留 | ✅ 已有 | `stopOwnedProcess` + managed range wait |
| 用户配置和 Journal | ✅ 自动保留 | `dataDir` 不随协议变更 |
| 提示不兼容 | ❌ 需补充 | README/发布说明应明确声明（本轮交付） |

## 安装过程中

| 原则 | 实现状态 |
|---|---|
| 不混用新旧协议组件 | ✅ side-by-side 版本/哈希目录 |
| 不静默覆盖 | ✅ `HELPER_PROTOCOL_MISMATCH` fail-closed |
| 不删用户数据 | ✅ Supervisor 只操作 `installRoot`，不触碰 `dataDir` |
| 失败时明确错误 | ✅ `SupervisorError` 带 code + diagnostics |
| 保留可恢复数据 | ✅ staging 失败清 temp，不影响已安装版本 |

## 安装后

| 检查 | 实现状态 |
|---|---|
| Helper 版本 | ✅ `verifyState` + `supervisor.activate` |
| protocol 版本 | ✅ state.kv `protocol=4` + `readState` 校验 |
| Loader | ✅ `ready()` → `readVerifiedState` |
| IPC 连接 | ✅ pipe 或文件通道（按配置） |
| 配置和 Journal | ✅ 同 dataDir，自动恢复 |

## 卸载策略

| 数据类型 | 默认 | 用户可选择删除 |
|---|---|---|
| 程序文件（node_modules） | 卸载时删除 | — |
| Helper 二进制（bin/） | 卸载时删除 | — |
| 配置文件（config.kv / DSH profile） | **保留** | 用户可选择 |
| Journal（actions-v1/） | **保留** | 用户可选择 |
| 历史（notifications-v2.jsonl） | **保留** | 用户可选择 |
| 日志（logs/） | **保留** | 用户可选择 |
| IPC 目录（ipc/） | 卸载时删除 | — |
| 音频缓存（cache/sound/） | 卸载时删除 | — |

**核心原则：卸载只删程序文件和运行时缓存，不自动删除用户数据。**
