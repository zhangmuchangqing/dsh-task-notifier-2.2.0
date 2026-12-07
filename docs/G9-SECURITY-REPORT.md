# G9-SECURITY-REPORT

日期：2026-12-07。

## 威胁模型

攻击者=同一 Windows 用户下任意进程（可读写 DSH_HOME 与 LOCALAPPDATA）。跨用户攻击由 NTFS+管道 DACL 阻挡。不排除同用户恶意脚本/插件。

## 同用户安全

| 面 | 防护 | 状态 |
|---|---|---|
| 管道控制面 | DACL + SID + 祖先链 + instance 四重认证 | **VERIFIED**（pipe-native 3/3） |
| Pipe ACK | 串行化管道线程写（本轮修复 232） | **VERIFIED**（ack round-trip PASS） |
| 文件 queue/state/events | 无对端认证——**已知边界，README 如实声明** | 维持 |
| 文件 ctrl/（默认关闭） | Helper 默认拒绝；`--allow-file-control` 显式开启 | control-plane-argv 锁定 |
| IPC 根 | reparse/realpath/canonical/allow-base + DACL fail-closed 读回 | 维持 |
| 受管进程 | fail-closed + waitForExit 仅认显式 true | 维持 |
| Journal | 至多一次执行 + 幂等 + 诚实 unknown | 故障注入 4/4 |
| 路径穿越 | History/Quarantine/Journal 均限定 root 内 | 维持 |
| 日志 | JS 白名单字段；C# 256 KiB 轮转 | 维持 |

## 跨用户安全

| 层 | 设计 | 实测 |
|---|---|---|
| 管道 DACL | 只允许 all者/SYSTEM/Admins 连接 | 设计正确；**跨用户实测 BLOCKED（无第二账户）** |
| NTFS IPC 根 | 用户私有位置 + acl-verifier fail-closed | 设计正确；**同上** |
| REJECT_REMOTE | 拒绝远程连接 | 设计正确；本机无远程场景 |
| 完整性级别 | Helper 运行于普通用户完整性 | 未测 Low IL 写入拒绝 |

**不得因同用户通过而宣称跨用户安全已验证。** 跨用户保持 BLOCKED。

## 管理员/普通用户边界

- Helper 以普通用户运行（managed subprocess，无提升）。
- DACL 中 `(A;;GA;;;BA)` 允许 Administrators 连接——管理员可写是 Windows 常规边界，不构成提权。
- 未见权限提升路径。

## 文件通道边界（如实声明）

协议 3/4 的 queue/state/events 目录是同一用户共享目录中的 KV 文件投递，**没有对端认证**。任何能写该目录的进程都能伪造通知。instance/attemptId 只是关联标识，不是凭据。README §安全模型已如实声明。

## 未解决风险

1. 文件通道（默认）无对端认证——已知边界；pipe 可启用但跨用户未验。
2. 无签名——供应链完整性依赖 file-hash-only。
3. 跨用户 DACL/SID 拒绝未实测。
