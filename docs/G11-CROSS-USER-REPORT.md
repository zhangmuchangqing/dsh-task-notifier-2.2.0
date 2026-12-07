# G11-CROSS-USER-REPORT

日期：2026-12-07。

| 检查 | 结果 | 原因 |
|---|---|---|
| 管道 DACL 跨用户拒绝 | **BLOCKED** | 无第二账户；`Get-LocalUser` 仅 ZBZ20 |
| SID 校验 | 设计正确 | 管道服务端 OpenProcessToken 校验 SID=ownSid；同用户 pipe-native 通过 |
| NTFS IPC 写拒绝 | **BLOCKED** | 同上 |
| 端点抢占 | 设计正确 | FIRST_INSTANCE 机制存在 |
| REJECT_REMOTE | 设计正确 | PIPE_REJECT_REMOTE_CLIENTS 标志存在 |
| 完整性级别 | **BLOCKED** | 需 Low IL 进程 |
| 管理员边界 | **BLOCKED** | 当前会话非管理员 |

**全部保持 BLOCKED。** 设计已实现，实测需外部资源。
