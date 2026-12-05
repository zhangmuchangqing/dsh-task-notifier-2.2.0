# Task Notifier 2.2.0 — G5-B IPC 安全

- 版本：2.2.0 / G5 continuation
- 日期：2026-11-29（Asia/Shanghai）
- 适用候选：dsh-task-notifier-v2.1-candidate
- 证据范围：src/ipc-root.js、src/hostlink.js、Helper C#、定向测试和 g5-20261129 日志。
- 完成状态：路径规范化、junction realpath 检测、实例/字段绑定 ACK 和 fail-closed 文件处理已实现/测试。
- 未完成状态：Named Pipe v4、双向身份认证、真实 DACL/SID、nonce/replay 保护未实现或未验收。
- 风险：同用户可写 IPC 根的进程仍可伪造 protocol-3 KV；位置标签不是 ACL 证明。
- 复核记录：`g5-event-binding.test.js` 和 P1 remediation 定向测试通过；Windows ACL 现场 BLOCKED。

## 当前边界

当前通道是 protocol-3 queue/ctrl/events/receipts/state 文件。`instance`、PID、deadline、attempt 和全字段 ACK 比较提供一致性约束，不提供写者认证。`findRedirectedComponent` 同时检查 reparse 标记和 `realpathSync.native` 与请求路径差异，以覆盖 Windows junction 在 Node 中表现为普通目录的情况。

## Named Pipe v4 设计（未实现）

若迁移，必须服务端验证客户端用户 SID、客户端验证服务端 PID/image/start time，Pipe DACL 限定目标用户并拒绝远程；消息需版本、session/profile、request ID、nonce、时间戳、过期时间、方向绑定和重放缓存；断线、超时、错误码、旧协议兼容与回滚需先有隔离实现和负向测试。仅替换 KV 为 Pipe 不足以关闭同用户伪造风险。

## 结论

G5-B = PARTIAL / BLOCKED。当前可验证的是本地路径与消息一致性，不是双向认证。