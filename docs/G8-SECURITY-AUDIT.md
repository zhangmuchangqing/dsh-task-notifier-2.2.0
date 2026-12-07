# G8 安全审计报告

日期：2026-12-07。

## 威胁模型

攻击者=同一 Windows 用户下的任意进程（可读写 `%LOCALAPPDATA%` 与 DSH_HOME 下文件）；不排除同用户恶意插件/脚本。跨用户攻击由 NTFS DACL + 管道 DACL 阻挡（需提权才能绕过）。

## IPC 安全架构（协议 4，本轮实现）

| 层 | 机制 | 测试 |
|---|---|---|
| 管道 DACL | `D:P(A;;GA;;;<ownSid>)(A;;GA;;;SY)(A;;GA;;;BA)` — 只有所有者/SYSTEM/管理员可连接 | ConvertStringSecurityDescriptorToSecurityDescriptorW fail-closed |
| 端点抢占 | `FILE_FLAG_FIRST_PIPE_INSTANCE` — 抢占者创建同名管道失败 | pipe:create False→LastFault |
| 远程连接 | `PIPE_REJECT_REMOTE_CLIENTS` | 同上 |
| 客户端身份 | OS 令牌 SID 必须等于 Helper 自身 SID（`OpenProcessToken`+`GetTokenInformation`） | pipe-native 第 1 例 |
| 进程关系 | 客户端 PID 必须在 Helper 的 OS 祖先链内（Toolhelp32 快照） | 同上 |
| 帧验证 | instance 匹配 + requestId 字符白名单 + 长度 ≤64 KiB | pipe-native 第 2 例（伪造 instance 拒绝并记录） |
| 审计 | state.kv：pipeConnects/pipeRejected/pipeApplied/pipeAcks/pipeRejectReason/pipeFault | pipe-native 断言 pipeRejected>0 |

## 纵深防御（协议 3 文件通道，默认仍用）

| 层 | 机制 | 状态 |
|---|---|---|
| 文件控制开关 | Helper 默认拒绝文件控制；`--allow-file-control` 显式开启 | control-plane-argv 锁定 |
| envelope | instance+deadline+requestId+nonce+profileKey 关联（非认证，如实声明） | 现有回归 |
| IPC 根 | reparse/realpath/canonical/allow-base + Windows DACL fail-closed 读回 | acl-verifier |
| 进程 | managed subprocess fail-closed + waitForExit 仅认显式 true | managed-owner |

## 权限边界与攻击面

- 控制命令授权：exit/dismiss/clear/reload/action-result/play-sound 六类，全部要求 instance 匹配；exit 另有 deadline。
- 注入面：KV 键/值转义（`stringifyKv`）；路径白名单（history/quarantine/journal 均限定 root 内）；无 shell 执行；无 SQL。
- 日志：JS 日志白名单字段（无自由文本）；C# WriteError 限 256 KiB 轮转。
- 崩溃恢复状态污染：journal unknown 语义 + 本轮 result-ready 修复——损坏/未决记录不产生可执行身份。

## 剩余风险（如实声明）

1. 文件通道（默认）无对端认证：同用户进程仍可伪造 queue/state 文件。协议 4 管道可启用但 ack 未证明，故默认关闭——这是**已知且已声明的边界**，不是已修复项。
2. 管道 ack（G7-21）OPEN。
3. 无签名：供应链完整性依赖 file-hash-only。
4. 跨用户：DACL 设计正确但无第二账户实测。
