# G10-PIPE-STABILITY-REPORT

日期：2026-12-07。基于 G9 串行化管道 ack 路径的稳定性压力测试。

## 测试结果

`node --test test/pipe-stability.test.js` → **exit 0，5 tests / 5 pass / 0 fail**（使用真实编译 Helper + 真实 PipeClient 双进程）。

| 测试 | 覆盖 | 结果 |
|---|---|---|
| 20 次串行往返（单连接） | 长连接可靠性 | ✅ 20/20 ack，pipeFault='' |
| 5 次快速 open→send→close 周期 | 连接生命周期 | ✅ 5/5 ack |
| 过期 deadline 请求 | 服务端时间验证 | ✅ ok=0 reason=expired |
| 重复 requestId 发送 | 串线/串扰防护 | ✅ 管道不损坏，后续正常 |
| Helper 运行中终止 | 客户端不死锁 | ✅ 客户端在 5 s 内返回 |

## 审计确认（任务书§六逐项）

| 项 | 结论 |
|---|---|
| 同一句柄唯一 I/O 所有者 | ✅ Writer 线程已删，管道线程串行 |
| Stop() 正确唤醒等待线程 | ✅ Stop() 补 PulseAll(ackGate) |
| WaitAck 超时释放状态 | ✅ 5 s 超时返回 null→写 ok=0 reason=ack-timeout |
| 重复 requestId 不污染 | ✅ 压力测试验证 |
| ACK 到达与超时竞态 | ✅ Monitor.Wait 原子检查 pendingAcks |
| 管道断开退出等待 | ✅ ReadFrame null → return |
| Helper 崩溃不死锁 | ✅ 压力测试第 5 项 |
| 多请求顺序 | ✅ 串行往返 20 次按序 |
| ACK 丢失不重复执行 | ✅ ack 超时写 ok=0 reason=ack-timeout |
| 日志记录 requestId | ✅ state.kv pipeAcks/pipeApplied/pipeFault |

## 结论

管道 ack 路径在 G9 串行化修复后**稳定性 VERIFIED**。未发现新缺陷。
