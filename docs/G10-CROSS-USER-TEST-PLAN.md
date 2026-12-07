# G10-CROSS-USER-TEST-PLAN

日期：2026-12-07。跨用户安全验收方案（需第二 Windows 账户）。

## 测试矩阵

| 测试 | 用户 A（所有者） | 用户 B（攻击者） | 预期 | 实际 | 状态 |
|---|---|---|---|---|---|
| 管道连接 | Helper 运行于 A | B 进程尝试 `\\.\pipe\dsh-notifier-v4-…` | 拒绝（DACL） | 未执行 | **BLOCKED** |
| 管道帧伪造 | Helper 运行于 A | B 进程写伪造帧 | 拒绝（DACL 先行） | 未执行 | **BLOCKED** |
| NTFS IPC 写 | A 的 IPC 根 | B 写 ctrl/*.kv | NTFS 拒绝 | 未执行 | **BLOCKED** |
| NTFS IPC 读 | A 的 state.kv | B 读 state.kv | 可能允许读（取决策） | 未执行 | **BLOCKED** |
| 管道端点抢占 | Helper 运行于 A | B 先创建同名管道 | Helper 的 FIRST_INSTANCE 失败 | 未执行 | **BLOCKED** |
| REJECT_REMOTE | A 本机 | 远程机器连接 | 拒绝 | 未执行 | **BLOCKED** |
| 完整性级别 | Helper 普通完整性 | Low IL 进程写 | NTFS 完整性策略拒绝 | 未执行 | **BLOCKED** |
| 管理员连接 | Helper 运行于 A | Admin 进程连接 | DACL 允许（BA）但 Helper 端 SID 检查拒绝 | 未执行 | **BLOCKED** |

## 执行方案

1. 创建 UserA（普通用户）、UserB（普通用户）、UserAdmin（管理员）。
2. UserA 运行 Helper（隔离 root）。
3. 切换到 UserB（`runas /user:UserB`）执行攻击脚本。
4. 记录每个操作的 exit code 和错误消息。
5. PASS 判据：所有写操作被 NTFS/管道拒绝；Helper 状态不变。

## 约束

- 不得关闭 UAC。
- 不得降低 ACL。
- 不得修改系统安全策略。
- 不得将 UserA 模拟结果写成 UserB 实测。
