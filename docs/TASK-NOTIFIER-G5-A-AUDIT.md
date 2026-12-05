# Task Notifier 2.2.0 — G5-A 全链路审计

- 版本：2.2.0 / G5 continuation
- 日期：2026-11-29（Asia/Shanghai）
- 适用候选：dsh-task-notifier-v2.1-candidate
- 证据范围：当前候选源码、历史 workspace/docs 文档、候选测试和 test-results/g5-20261129；候选无 Git 元数据。
- 完成状态：源码链路和主要风险已审计；Windows 现场及最终独立复核未完成。
- 未完成状态：无法给出 commit、签名、真实 SID/ACL、Job Object、HWND/Profile 或运行期 provenance 证明。
- 风险：Journal、IPC 文件信任、进程范围、Profile-HWND、Provenance 均不能据此宣布发布关闭。
- 复核记录：待 G5-H 独立审计补充；本轮已有静态代理审查与主线程定向测试。

## 调用链

```mermaid
flowchart LR
 E[DSH session events] --> R[EventRouter]
 R --> N[NotificationEngine]
 N --> H[History]
 N --> A[ActionAttempts]
 A --> J[ActionJournal claim/token]
 A --> B[NavigationBroker or ConfigStore]
 N --> L[HostLink protocol-3 KV]
 L --> C[Helper control/events/receipts]
 C --> L
 L --> N
```

数据来源是 DSH session events、配置和 Helper receipts；Engine、History、Journal、ConfigStore、NavigationBroker、HostLink 和 Helper 都能修改各自边界内的状态。外部副作用由 NavigationBroker/ConfigEditor/Helper window path 执行，Journal 只能在副作用前后记录本地事实，不能与外部事务原子提交。Helper 事件由 HostLink 读取，Engine 在 instance、session、attempt、deadline 和 History 条件满足时确认；恢复由 Engine 单点调用 Journal.recover，失败应阻断动作执行。清理由 HostLink ACK、History/Journal 保留策略和 Runtime dispose 负责。

## 信任边界

```mermaid
flowchart TB
 DSH[DSH host/profile] --> JS[Plugin runtime]
 JS --> KV[User-directory protocol-3 KV]
 KV --> HELPER[Native Helper]
 JS --> EXT[Navigation/Config side effects]
 USER[Same-user writers] -. KV can be forged .-> KV
 WIN[Windows SID/ACL/HWND/Job evidence] -. not proven .-> KV
```

protocol-3 KV 文件不是对端认证通道；路径位于用户目录也不是 DACL 证明。Named Pipe v4、双向 SID 认证、nonce/replay protection 和旧协议迁移均未在候选中落地。

## 状态机

```mermaid
stateDiagram-v2
 [*] --> prepared
 prepared --> claimed: durable claim(owner, token)
 claimed --> started: matching token
 started --> result_ready: matching token/result persisted
 result_ready --> applied: matching token + native ACK
 prepared --> unknown: recovery
 claimed --> unknown: recovery
 started --> unknown: recovery or result write failure
 result_ready --> unknown: recovery or ACK uncertainty
```

重复状态成功不等于执行权；只有 claim token 当前匹配者可以调用外部副作用。跨崩溃 exactly-once 未证明，非事务副作用采用 unknown/fail-closed 语义。

## 模块审计索引

| 模块 | 观察 | 状态 |
|---|---|---|
| index/runtime/router | Runtime 创建、事件订阅、单点 Journal recovery、dispose | 源码已查；运行期 DSH 未测 |
| engine/attempts/journal | claim/token、result/applied fencing、旧回执处理 | 便携测试通过，外部 exactly-once 未证明 |
| history/config/navigation | 历史事实、配置写入、navigation lease | History 截断/冲突副本仍需最终契约复核 |
| hostlink/helper/IPC | protocol-3 KV、instance/deadline/ACK、文件信任边界 | 双向认证与 ACL BLOCKED |
| managed process | provider handle、managed range wait true | adapter 测试通过，真实 Job BLOCKED |
| profile/provenance | process-name fallback、file-hash metadata | Profile-HWND/签名链 BLOCKED |
| tests/packaging | isolated Node tests、manifest/ZIP checker | final package not rebuilt |