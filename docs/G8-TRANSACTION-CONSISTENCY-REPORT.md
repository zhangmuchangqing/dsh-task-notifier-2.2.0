# G8 事务一致性报告

日期：2026-12-07。

## 状态机

```
prepared ──claim──▶ claimed ──start──▶ started ──markResult──▶ result-ready ──markApplied──▶ applied
    │                   │                  │                        │
    └──────────────── markUnknown ─────────┴────────────────────────┘──▶ unknown（终态，永不自动 prune）
    └──（release：仅 retryable 失败、claim owner、deadline 内）──▶ prepared（可重新 claim）
    refused（Native ok=0 ack 落账，终态）
```

## 持久化方案

- Journal：每记录一个 JSON 文件（`actions-v1/<sha256>.json`），临时文件+rename 原子写，`.lock` 排他锁串行化并发。
- 关键字段：state、claimOwner/claimToken（执行权）、revision（乐观并发）、outcome（业务结果，publicOutcome 白名单化）、unknownAt。
- 磁盘优先：所有转换走 `updateLocked`（锁内重读磁盘→转换→校验→原子写→更新内存索引）。内存 Map 只是索引，从不是执行权威。

## 崩溃恢复机制（本轮更新）

| 恢复时状态 | 处置 |
|---|---|
| prepared / claimed / started | fence→unknown（`previous-generation-recovery`）；不能持久 fence 则 fail closed（`journal-recovery-failed`） |
| result-ready 且 outcome.status≠unknown | **存活（本轮修复）**：持久化业务结果跨重启保留，Engine 从记录回答重放，永不重执行 |
| result-ready 无持久化 outcome（torn/legacy） | fence→unknown |
| unknown | 终态，永不自动 prune；重放回 `action-unknown`，用户重试产生新 attemptId |

## 幂等设计

- Mute：`ConfigStore.mute` 检查 `current.includes(sessionId)` → 已静音时 `changed:false, ok:true`——重放不产生重复副作用。
- Open：NavigationBroker claim 单向栅栏 + completed tombstone——不重导航。
- 结果投递：`markApplied` 幂等（重复 ACK 不重复落账）。

## 故障注入结果（test/g8-txn-fault-injection.test.js 4/4）

| 注入点 | 验证 |
|---|---|
| claim/start 后崩溃 | fence→unknown；重放 0 次执行、`action-unknown` |
| markResult(成功) 后崩溃 | result-ready 存活；重放 0 次执行、从记录回 `{ok:1,stage:'mute-committed'}` |
| 同一 mute-request 重放 | store effect ≤1；回执 ok=1（幂等），从不误报失败 |
| Journal torn write | 记录隔离；重放不产生可执行身份（fail-closed） |

## exactly-once 可实现性结论

**不可实现（如实声明）**：ConfigEditor 的配置写入与 Journal 记录是两个独立存储，无分布式事务。当前架构提供的是：

- **至多一次执行**（journal claim + 世代栅栏 + unknown fence）；
- **幂等重放**（mute 幂等、导航栅栏、结果从记录回答）；
- **诚实 unknown**（不可判定时永不伪装成功）。

要达到真正跨崩溃 exactly-once 需要：下游幂等键（DSH 会话/配置层提供）或事务性 outbox——超出单插件能力。**保持 NOT PROVEN，不升 VERIFIED。**
