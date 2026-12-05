# Task Notifier 2.1 接缝变更记录

候选目录与 Desktop 活动链接隔离；当前活动 bundle、profile、Helper、用户历史不参与以下验证。第一阶段审计是状态和接口兼容基线。

**P1 整改（G1 JS 侧 + G2 C# 侧；已升版 2.2.0 并重新出包）**

| 批次 | 入口 → 被调方 | 契约变化 | 验证 |
|---|---|---|---|
| P1-3 世代栅栏 | `Runtime` 生成 `epoch{generation,startedAt,helperInstance}` → `Engine.drain` → `ActionAttempts.begin` | `open-request`/`mute-request` 仅在 "点击时间 ≥ 本 Runtime 启动时间" 且 "实例 = 本世代已验实例" 时执行；否则回写 `action-result ok=0 reason=stale-attempt` 并 ack 源事件。**协议字段不变。** | `test/p1-remediation.test.js`；整改前同用例 7/8 失败 |
| P1-3 结算记忆 | `ActionAttempts.retire` → `settled` → `applied` | 退役的尝试保留有界 tombstone（id/instance/attemptId/action/deadline/result），迟到 `action-applied` 仍可落账（`applied-after-settle`），但**永不重跑**；已结算 attemptId 不能被日志重放重新打开。 | 同上 |
| P1-3 停机对账 | `Engine.dispose` | 顺序改为：拒新工作 → `host.dispose` → 最终 drain（保留 worker 以接收已应用回执）→ `actions.dispose()` → `finalize()` 报告 `unknownActions`。 | 同上 |
| P1-2 停机证明 | `HostLink.dispose` → `stopOwnedProcess` | 生命周期 `idle→running→stop-requested→exit-unconfirmed→released`；**实例变化不再作为退出证据**；exit 投递失败时只终止自有句柄；未证明退出即抛 `HELPER_EXIT_UNCONFIRMED`。managed `waitForExit()` 的布尔结果不再被丢弃。 | 同上 |
| P1-1 根信任 | `HostLink.dirs` → `assertIpcRoot` | IPC 根从包目录迁到 `DATA_DIR/ipc/<profileHash>/protocol-3`；启动前拒绝重解析链、非目录、越界基目录；诊断报告 ACL 依据。**无对端认证。** | 同上 |
| P1-1 Helper 单句柄 | `validateHelperArtifact` → `inspectAndHashHelper` | PE 检查与 SHA-256 在同一次 open 上完成，前后 `fstat` 比对，变化即 `HELPER_CHANGED_DURING_VALIDATION`；安装根拒绝重解析祖先。 | 同上 + supervisor 用例 |
| P1-2 落盘失败 | `Host.ActionResult` → `unemitted` → `TickAll` | `action-applied` 写失败时**不关闭卡片**，事实进入待发队列并按期限重试；C# 另在 `Pump()` 开头优先处理 `exit`，使停机不被队列积压拖延。 | `engine-native`、`native-regression`（新 Helper 2.2.0） |
| P1-2 PID 复用 | `state.kv.processStartTime` → `HostLink.verifiedStates` 键 | 追加字段；同 PID 不同启动时间视为不同进程，旧键不再命中。协议 3 不变。 | `npm test`、原生回归 |
| P1-1 证据来源 | `recoverReceipt` / `drainEvents` | 回执必须匹配**已验实例的 PID**；事件流跳过非本实例记录并保留文件。重启后残留证据不再被当作绘制证明。 | 同上 |

## 历史记录（2.1.0 候选构建期，整改前基线）

| 批次 | 入口/调用方 → 被调方 | 输入、输出、共享状态 | 验证 |
|---|---|---|---|
| C1 Approval | Cordis `session/event`、`session/disposed` → Runtime → `EventRouter.accept`、`disposeSession` → `Engine.deliver/cancelTarget` | DSH session 对象、Session ID、Approval UUID、事件 seq；Router 管 timer/controller 和本地观察状态，Engine 仍管 Native dismiss；不改变 DSH 事件名或决策。Runtime Dispose 等待同一停止结果。 | `test/events.test.js`、`test/runtime.test.js`、`test/engine.test.js` |
| C2 Action | `Card.BeginAction` / `Host.RaiseOpen` / `Host.RaiseMute` → `WriteEvent` → `HostLink.drainEvents` → `Engine.drain` → `ActionAttempts` → Config writer 或 Broker → `HostLink.control` → `Host.ActionResult` → `action-applied` | IPC 共享 `instance,id,attemptId,action,deadline`；`ActionAttempts` 仅在原生 ACK 后移动历史交互证据。 | Engine、ActionAttempts、Navigation、C# native runner |
| C3 投递历史 | `composeNotification` → `Engine.deliver` → `History`/`HostLink.show` → Native paint/close → `Engine.drain` | 创建、入队、绘制/关闭各有证据；v2 历史另存，v1 只读基线；权威 paint 不由输送或超时推断。 | 故障恢复、锁失败、迟到/重复 paint、旧历史 |
| D1 配置 | Client → `SettingsBridge` → Runtime → `ConfigStore` → DSH `ConfigEditor.edit`（Mute 复用 writer） | GET 白名单 config + opaque token；写入为限量路径 patch，锁内比较 raw/inherited；超时后重新读取确认。 | CAS 冲突、Mute/编辑并发、HMR |
| E1 留存 | Runtime tick → 临时 IPC 清理/有限诊断；Native pump → 运行文件限制 | 清理仅作用于自有路径/代际；不删除活动记录或历史；失败可观察。 | 过期、锁定、挂起保存、共享 root 拒绝 |
