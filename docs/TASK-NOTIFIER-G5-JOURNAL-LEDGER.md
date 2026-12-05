# Task Notifier 2.2.0 — G5-D Journal/Ledger

- 版本：2.2.0 / G5 continuation
- 日期：2026-11-30（Asia/Shanghai）
- 适用候选：dsh-task-notifier-v2.1-candidate
- 证据范围：`src/action-journal.js`、`src/engine.js`、`test/g5-journal-boundary.test.js`、`test/action-journal.test.js`、`test/g5-journal-ownership.test.js`、`test-results/g5-final/journal/`。
- 完成状态：PORTABLE Journal claim/recovery/expiry/Engine drain 边界已验证；59/59 汇合回归通过。
- 未完成状态：真实外部副作用 exactly-once、Windows 崩溃矩阵和现场恢复未验证。
- 风险：只能保证 at-most-once/effectively-once 边界，不能宣称数学 exactly-once。
- 复核记录：原始 hash 见 `test-results/g5-final/journal/original-sha256.txt`；独立审计待 round2 回报。
- 原文件 hash：见 `test-results/g5-final/journal/original-sha256.txt`。

## 状态机与边界

`prepared -> claimed -> started -> result-ready -> applied`。恢复中的 `prepared/claimed/started/result-ready` 进入 `unknown`。只有当前 claim token 持有者可以触发外部动作及推进本地状态；旧 token、错误 token、过期 token 不能写入 `result-ready` 或 `applied`。`applied` 还必须满足有效 ACK 时间早于 action deadline。

Engine 通过真实 `drain()` 入口把同一 journal identity 交给两个 Engine 时，磁盘锁与 fresh read 只允许一个 claim 执行。result 或 applied 的本地持久化失败时，外部副作用可能已经发生，因此 Engine 将记录封存为 `unknown`，并拒绝同一 attempt 的自动重做。

## 交付语义

本实现提供 **at-most-once execution attempt**，在可重放消息与本地 journal 约束下提供 **effectively-once** 的业务重做抑制：同一 identity 只允许一个 token 进入外部执行，已 `unknown` 或 `applied` 的记录不会自动再次执行。跨断电、外部 Navigation/ConfigEditor 与本地 journal 不是同一事务，因此不能宣称数学上的 exactly-once；外部副作用后本地持久化失败只能诚实返回 unknown。

任何外部副作用模拟均标记为 **PORTABLE**，仅证明 Engine/Journal 软件边界，不证明真实 Windows Helper、Runtime/HostLink、进程崩溃或 OS 级 fsync/rename 行为。Runtime/HostLink 未在本轮修改。

## 验证记录

运行入口：

```text
node --test --test-isolation=none test/g5-journal-boundary.test.js
node --test --test-isolation=none test/action-journal.test.js test/g5-journal-ownership.test.js
```

边界测试 4/4 通过；既有 Journal/ownership 定向测试 13/13 通过。完整结果与 stdout/stderr 由交付代理写入 `test-results/g5-final/journal/`。

G5-D = **CONDITIONAL / BLOCKED for release**：portable ownership/token、expiry fencing、双 Engine 竞抢、result/applied persistence failure 的 unknown/fail-closed 证据通过；真实外部 exactly-once、Windows 崩溃矩阵和 Runtime/HostLink 现场证据仍未关闭。
