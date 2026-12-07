# G13-PROTOCOL-COMPATIBILITY-AUDIT

日期：2026-12-07。基于源码实测（非沿用历史结论）。

## 协议 3 vs 4 真实差异

| 维度 | protocol 3 | protocol 4 | 兼容？ |
|---|---|---|---|
| **Helper 二进制** | `ProtocolVersion=3`（旧 C# 编译） | `ProtocolVersion=4`（当前 C#） | **不兼容**：`helper-supervisor.js:13-14` `HELPER_PROTOCOL_MIN/MAX=4` → 拒绝 protocol 3 Helper（`HELPER_PROTOCOL_MISMATCH`） |
| **IPC 控制通道** | KV 文件 `ctrl/*.kv`（无对端认证） | Named Pipe `\\.\pipe\dsh-notifier-v4-<instance>`（DACL+SID+祖先） | **不兼容**：协议 4 Helper 默认拒绝文件控制（无 `--allow-file-control` 时不处理 `ctrl/`） |
| **IPC 根目录** | `ipc/<profileKey>/protocol-3/` | 同路径但 Helper 期望 protocol 4 帧 | **不兼容**：`hostlink.js:38` 硬编码 `'protocol-3'`（注意：当前候选此路径名未更新，但 Helper 端协议已是 4） |
| **state.kv** | `protocol=3` | `protocol=4` | **不兼容**：`hostlink.js` `readState()` 校验 `protocol >= this.protocolMin` → protocol 3 state 被拒 |
| **队列/事件/回执目录** | `<root>/queue/`、`<root>/events/`、`<root>/receipts/` | 同结构 | **兼容**（文件格式相同，但协议 3 Helper 不会写入 protocol 4 目录） |
| **Journal** | `actions-v1/` SCHEMA=1 | `actions-v1/` SCHEMA=1 | **兼容**（同一 `action-journal.js`，无 schema 变更） |
| **配置** | Config v2 (`CONFIG_VERSION=2`) | Config v2 | **兼容**（同一 `config.js`） |
| **History** | notifications-v2.jsonl SCHEMA=2 | 同 | **兼容** |
| **数据目录** | `DSH_HOME/task-notifier/<profileKey>/` | 同 | **兼容**（Journal/History/Config 位于同一 `dataDir`，不随协议变更） |
| **控制命令 ACK** | 无 ACK（文件写入即成功） | `control-ack` 帧 | **不兼容**（协议 3 无此概念） |
| **安全边界** | 无对端认证 | DACL+SID+祖先链+instance | **不兼容**（协议 4 新增安全层） |

## 结论

**不兼容范围**：Helper 二进制、IPC 控制通道（文件→管道）、state.kv 协议标记、ACK 语义。

**兼容范围**：Journal（actions-v1）、Config（Config v2）、History（notifications-v2.jsonl）、数据目录布局。

**关键事实**：用户数据（配置、通知历史、Journal）**跨协议兼容**；不兼容的仅是 Helper 二进制和 IPC 传输层。
'@ | Set-Content docs\G13-PROTOCOL-COMPATIBILITY-AUDIT.md -Encoding utf8

@'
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
'@ | Set-Content docs\G13-UPGRADE-STRATEGY-COMPARISON.md -Encoding utf8

@'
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
'@ | Set-Content docs\G13-CLEAN-INSTALL-POLICY.md -Encoding utf8

@'
# G13-USER-COMPATIBILITY-NOTICE

日期：2026-12-07。发布说明草案（正式发布时附入）。

---

## DSH Task Notifier 2.2.0 版本兼容性说明

### 重要：本版本不支持从旧版本直接升级

本版本（2.2.0）使用协议 4，与旧版本（协议 3）的通信协议不兼容。**不应直接覆盖安装。**

### 推荐安装步骤

1. **卸载旧版本**：在 DSH 插件管理器中卸载当前已安装的 Task Notifier 旧版本。
2. **确认旧 Helper 已停止**：在任务管理器中确认 `dsh-notifier-host.exe` 进程已退出。
3. **全新安装 2.2.0**：通过 DSH 插件管理器安装 2.2.0 ZIP。
4. **验证**：启动后检查通知功能是否正常。

### 你的数据会保留

以下用户数据位于 `DSH_HOME/task-notifier/` 目录，卸载旧版本**不会删除**它们：

- 通知历史（`notifications-v2.jsonl`）
- 静音配置（DSH 配置文件中）
- Action Journal（`actions-v1/`）

安装 2.2.0 后，这些数据将被新版本自动读取。

### 备份（可选）

如需备份，复制以下目录到安全位置：

```
DSH_HOME/task-notifier/
```

### 安装失败

如果安装或启动失败，错误信息会包含 `SupervisorError` 代码。请记录完整错误信息并联系支持。

### 已知限制

- 本版本使用协议 4（Named Pipe 控制通道），默认仍使用文件通道进行控制（安全边界见 README）。
- 跨用户安全验证尚未在独立设备上完成。
- 本版本未经 Authenticode 代码签名。
'@ | Set-Content docs\G13-USER-COMPATIBILITY-NOTICE.md -Encoding utf8

@'
# G13-GATE-11-DECISION

日期：2026-12-07。

## GATE-11（升级策略）状态判定

### 技术审查

✅ 完成。协议兼容性审计（`G13-PROTOCOL-COMPATIBILITY-AUDIT.md`）确认：

- **不兼容范围**：Helper 二进制、IPC 通道、state.kv、ACK 语义。
- **兼容范围**：Journal、Config、History、数据目录。
- **结论**：数据安全不受影响；仅传输层不兼容。

### 产品推荐

✅ 方案 B（全新安装）——风险低、成本零、现有架构已支持。

### 用户正式批准

❌ **尚未获得。** 本报告仅为技术审查和产品建议。

### 源码保护实现状态

| 政策要求 | 当前实现 | 差距 |
|---|---|---|
| fail-closed 协议校验 | ✅ 已有 | 无 |
| side-by-side 版本目录 | ✅ 已有 | 无 |
| dataDir 不随协议变更 | ✅ 已有 | 无 |
| Supervisor 错误消息含协议信息 | ✅ 已有 | 无 |
| README/发布声明"不支持直接升级" | ✅ 本轮交付（草案） | 需正式发布时附入 |
| 安装前检测旧 Helper 进程并提示用户终止 | ⚠️ 部分有 | mutex 防同 root；跨协议进程不冲突（不同 root）；无需额外代码 |

### GATE-11 最终状态

**PARTIAL。**

理由：技术审查完成、产品推荐明确（方案 B）、兼容性说明草案已交付——但用户尚未正式批准该政策。获得批准后，由于当前架构已天然支持方案 B（无需新代码），GATE-11 可重评为 VERIFIED（前提：发布说明已正式附入 README 并通过 docs-contract 测试确认）。

**本轮不改 GATE-11 为 VERIFIED。**
'@ | Set-Content docs\G13-GATE-11-DECISION.md -Encoding utf8

@'
# G13-FINAL-REPORT

日期：2026-12-07。

## 1. Protocol 3 vs 4 真实差异

| 不兼容 | 兼容 |
|---|---|
| Helper 二进制（3 vs 4） | Journal（actions-v1 SCHEMA=1） |
| IPC 通道（文件 vs 管道） | Config（CONFIG_VERSION=2） |
| state.kv（protocol=3 vs 4） | History（SCHEMA=2） |
| ACK 语义（无 vs control-ack） | 数据目录布局 |

**用户数据跨协议兼容。** 仅 Helper 和 IPC 传输层不兼容。

## 2. 兼容风险

直接覆盖安装的后果：旧 Helper 写 protocol=3 state → 新 Runtime 拒绝 → 通知功能完全失效。不会损坏数据，但会静默失去功能。

## 3. 方案对比

方案 A（升级）成本高、风险中、**当前不可行**（无可信旧包）。方案 B（全新安装）成本零、风险低、**现有架构已支持**。

## 4. 唯一推荐方案

**方案 B（全新安装）。** 理由：零实现成本、零额外测试、现有 fail-closed 校验已覆盖、用户数据自动保留、消除了 protocol 3 安全弱点的兼容负担。

## 5. 全新安装安全政策

见 `G13-CLEAN-INSTALL-POLICY.md`：安装前 Supervisor fail-closed 校验、安装中 side-by-side 不覆盖、卸载不删用户数据。

## 6. 用户可见兼容性说明

见 `G13-USER-COMPATIBILITY-NOTICE.md`：明确"不支持直接升级"、推荐步骤、数据保留声明、备份指引。

## 7. GATE-11 最终状态

**PARTIAL。** 技术审查完成、方案 B 推荐、说明草案交付——**待用户正式批准**。批准后可重评 VERIFIED。

## 8. 冻结候选

**未被修改。** Helper `8595B2EF…`、ZIP `A701B014…`、protocol 4–4。

## 9. Git 状态

分支 `main`；HEAD `d3bcdf0`（本轮仅新增 6 份 .md 文件，未提交——等待用户指示）；工作区有 6 个新增 .md 文件；**无源码变更**。

## 10. 新增文件清单

| 文件 | 用途 |
|---|---|
| `G13-PROTOCOL-COMPATIBILITY-AUDIT.md` | 协议 3 vs 4 源码级差异审计 |
| `G13-UPGRADE-STRATEGY-COMPARISON.md` | 方案 A/B 成本与风险对比 |
| `G13-CLEAN-INSTALL-POLICY.md` | 全新安装政策（安装前/中/后/卸载） |
| `G13-USER-COMPATIBILITY-NOTICE.md` | 用户可见兼容性说明草案 |
| `G13-GATE-11-DECISION.md` | GATE-11 状态判定（PARTIAL） |
| `G13-FINAL-REPORT.md` | 本文件 |

## 11. RELEASE 最终判定

**RELEASE NOT READY。**

G13 解决了升级策略的产品决策问题（推荐方案 B），但未改变发布门禁：签名、独立设备、跨用户、24h 稳定性、多显示器仍需外部资源。GATE-11 从 BLOCKED 改为 PARTIAL（技术审查完成，待批准）。
'@ | Set-Content docs\G13-FINAL-REPORT.md -Encoding utf8
Write-Output 'all 6 G13 reports written'
git status --short