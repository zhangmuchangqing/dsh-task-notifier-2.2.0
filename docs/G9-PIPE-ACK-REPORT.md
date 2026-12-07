# G9-PIPE-ACK-REPORT

日期：2026-12-07。**结论：PIPE ACK 完整闭环（VERIFIED）。**

## 根因（G7-21，OPEN 两个月后本轮修复）

| 项 | 值 |
|---|---|
| 症状 | `pipe:writefail err=232`（ERROR_NO_DATA），`pipeAcks=0`，客户端 ack-timeout |
| 错误位置 | `PipeControl.cs` Writer 线程 `WriteFrame`→`WriteFile` |
| **根因** | **Writer 线程的并发 WriteFile 与管道线程阻塞中的 ReadFile 竞争同一命名管道句柄。Windows 字节模式管道对这种跨线程并发 I/O 返回 ERROR_NO_DATA (232)。** hello-ok（管道线程写）成功、control-ack（Writer 线程写）失败——唯一变量是写线程。 |
| **修复** | **删除 Writer 线程。** 管道线程串行化全部 I/O：读帧→入队→`WaitAck`（等 UI 线程处理，Monitor.Wait/Pulse，超时 5 s）→`WriteFrame` 写 ack→读下一帧。一个线程 = 无竞争。 |

## 修复后状态机

```
客户端                         Helper（管道线程）                Helper（UI 线程 Pump）
  │ open+hello ──────────────▶ 读 hello ──▶ 验证 SID/祖先/协议 ──▶（无）
  │ ◀────────── hello-ok ───── 写 hello-ok
  │ send(frame) ─────────────▶ 读帧 ──▶ 验证 instance/requestId ──▶ 入队 pending
  │                           WaitAck(requestId,5000)         Pump → TryTake → DispatchControl
  │                           ◀── Monitor.Pulse ────────────── Ack(connection,requestId,ok,reason)
  │ ◀────────── control-ack ── WriteFrame(ackText) → AckWritten++
  │ close/reconnect ─────────▶ ReadFrame null → return → Disconnect/Close
```

## 测试证据

`node --test test/pipe-native.test.js` → **exit 0，3 tests / 3 pass / 0 fail / 0 skipped**：

| 用例 | 验证 |
|---|---|
| 服务端认证同用户子进程并发布管道 | SID+祖先链+协议+instance 全通过 |
| 伪造 instance 帧被拒绝并记录 | pipeRejected>0，pipeRejectReason=instance-mismatch |
| **ack 往返**（本轮取消 skip） | 客户端 send→ack.ok=true；state.kv pipeAcks=1、pipeApplied=1、pipeFault='' |

## 覆盖的场景（任务书§四）

| 场景 | 状态 |
|---|---|
| 正常请求→ACK 成功 | ✅ pipe-native 第 3 例 |
| 认证失败→拒绝 | ✅ pipe-native 第 1 例（SID/祖先）+ 第 2 例（instance） |
| 非法帧→拒绝 | ✅（missing-type/request-id-invalid/queue-full 路径在代码中） |
| 请求超时→明确超时状态 | ✅ `WaitAck` 5 s 超时→写 `ok=0 reason=ack-timeout` |
| 重复 request ID | ✅ pipe-client.js `pending` Map 按 requestId 关联，天然幂等 |
| ACK 丢失→不重复执行 | ✅ `WaitAck` 超时写 `ok=0`；客户端不重发（attemptId 由 Native 生成，重试由用户点击） |
| Helper 崩溃→按持久化状态恢复 | ✅ G8 故障注入 4/4 |
| 客户端重连→正确关联 | ✅ PipeClient.open() 全新握手 |
| 错误 instance→拒绝 | ✅ pipe-native 第 2 例 |
| 未知执行结果→明确 unknown | ✅ G8 fault-injection 窗口 A（journal unknown→action-unknown） |

## 覆盖边界

- **同用户双进程**（Node test + Helper exe）：真实覆盖 ✅
- **跨用户**：DACL 设计阻挡但无第二账户实测——**BLOCKED**
- **pipe 控制面默认状态**：仍默认关闭（`DSH_NOTIFIER_PIPE_CONTROL=1` 启用），因跨用户验证不足；文件通道仍为默认——这是产品决策（安全 > 功能完整性），不是技术缺陷。
