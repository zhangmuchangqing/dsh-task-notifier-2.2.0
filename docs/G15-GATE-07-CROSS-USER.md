# G15-GATE-07-CROSS-USER

状态：**BLOCKED**（需第二 Windows 账户+管理员权限创建）。

## 测试矩阵

| 测试 | 用户 A | 用户 B | 预期 |
|---|---|---|---|
| 管道连接 | Helper 运行 | 连接 `\\.\pipe\dsh-notifier-v4-…` | DACL 拒绝 |
| NTFS 写 | IPC 根存在 | 写 ctrl/*.kv | NTFS 拒绝 |
| NTFS 读 | state.kv 存在 | 读 state.kv | 可能允许（取决于 DACL） |
| 端点抢占 | Helper 运行 | B 先创建同名管道 | Helper FIRST_INSTANCE 失败 |
| 完整性 | Helper 普通完整性 | Low IL 写 | NTFS 完整性策略拒绝 |

## 执行方案

1. 管理员创建 UserB（普通用户）。
2. UserA 运行 Helper。
3. `runas /user:UserB` 执行写测试。
4. 记录 exit code 和错误消息。
5. PASS：所有写操作被拒绝。
