# G8 总体整改报告

日期：2026-12-07。对象：`dsh-task-notifier@2.2.0`（现 protocol 4）。

## G7 基线校验

起点 HEAD `f15ca6c`、Helper `E9255060…`、ZIP `AEE88744…`（141,201 B / 32）——与本任务书§二完全一致，本轮实测确认。protocol 3、无 PipeControl.cs 的前置条件也确认。

## G8-P0-01 协议 v4 对端身份认证（已实现）

**移植与适配**（源自 G7 候选已验证实现，按 v2.1 代码基座适配）：

| 文件 | 内容 |
|---|---|
| `host/PipeControl.cs`（新增） | Named Pipe 服务端：DACL `D:P(A;;GA;;;<ownSid>)(A;;GA;;;SY)(A;;GA;;;BA)`、`FILE_FLAG_FIRST_PIPE_INSTANCE`+`PIPE_REJECT_REMOTE_CLIENTS`、三重认证（客户端 SID=自身 SID、客户端 PID∈祖先链、instance 匹配）、帧长 ≤64 KiB、requestId 校验、ack 线程 |
| `host/NotifierHost.cs` | `ProtocolVersion=4`；`Host` 构造启动管道；`Pump()` 消费认证帧走 `DispatchControl`；`WriteState()` 输出 `pipeConnects/pipeRejected/pipeApplied/pipeAcks/pipeRejectReason/pipeName/pipeFault` 审计计数；`Shutdown()` 停管道 |
| `src/pipe-client.js`（新增） | 帧编解码、握手、open/send/close、ack 关联、超时 |
| `src/hostlink.js` | `pipeControlEnabled()`（仅 `DSH_NOTIFIER_PIPE_CONTROL=1`）、`usesPipeTransport()`、`sendPipeControl/drainControls`、启动参数单控制面判定（默认传 `--allow-file-control`，pipe 启用时 Helper 拒绝文件控制） |
| `src/helper-supervisor.js` | `HELPER_PROTOCOL_MIN/MAX` 3→4 |
| `scripts/build-host.ps1` | 编译 `PipeControl.cs`、引用 System.Security、provenance 加源 |

**认证边界（任务书特别要求）**：绝不只凭 PID——服务端通过 OS 令牌读客户端 SID 必须等于自身 SID，且客户端 PID 必须在 Helper 的 OS 进程祖先链内（Toolhelp 快照计算），再验证帧内 instance。DACL 只允许当前用户/SYSTEM/Administrators 连接。伪造帧测试实测拒绝并记录。

**默认状态**：pipe 控制面**默认关闭**（`DSH_NOTIFIER_PIPE_CONTROL=1` 才启用），默认文件通道带 `--allow-file-control` 显式开关。ack 往返（G7-21）仍为已知 OPEN 项，测试显式 skip 并注明——未伪装通过。

**测试**：`pipe-client.test.js` 13 项（协议层）、`pipe-native.test.js` 2 pass/1 skip（真实 Helper 管道认证+伪造拒绝）、`control-plane-argv.test.js`（单控制面参数锁定）。

## G8-P0-02 跨崩溃事务一致性

**故障注入测试**（`test/g8-txn-fault-injection.test.js` 4 项全过）覆盖：

| 崩溃窗口 | 行为（本轮验证并修复） |
|---|---|
| A：claim/start 后、业务效果前 | 恢复 fence→unknown；重放永不重执行（executions=0，`action-unknown`） |
| B：markResult(成功) 后、applied ACK 前 | **本轮修复**：持久化 result-ready 存活（不再误 fence），重放从记录回答 `{ok:1,stage:'mute-committed'}`，零重执行 |
| 重放同一 mute-request | 幂等：store effect ≤1 次，回执始终 ok=1 |
| Journal 损坏（torn write） | 损坏记录隔离、不被当作可执行身份 |

**引擎修复**（`src/engine.js`、`src/action-journal.js`）：`execute()` 对 `result-ready` 记录从持久化结果回答（at-most-once 结果投递，永不重执行）；`recover()` 不再把带持久化结果的 result-ready 误 fence 为 unknown。G5 断言同步更新（原"unfinished result becomes unknown"改为"durable result-ready survives"，并新增无持久化结果的 result-ready 仍被 fence 的伴随用例 11/11）。

**exactly-once 理论边界（如实声明）**：ConfigEditor 写入与 Journal 记录是两个存储，无共同事务。当前保证是 **at-most-once 执行 + 幂等重放 + 诚实 unknown**，不是跨存储 exactly-once。要达到真正 exactly-once 需下游幂等键或事务协调器——超出单插件能力，如实保持 NOT PROVEN。

## G8-P0-03 安全审计（本轮）

- Helper↔Node 通信：协议 4 认证管道已实现（上）；文件数据通道（queue/state/events）保持无认证声明（README 如实）。
- `ctrl/` 路径、reparse、ACL fail-closed、managed process、路径穿越：前轮已修，本轮回归确认无回退。
- 新增审计计数 `pipeAcks/pipeFault` 可观测。
- 本轮未发现新 P0/P1 安全缺陷。

## 测试汇总

| 套件 | 结果 |
|---|---|
| `npm test` | **197 / 194 pass / 0 fail / 3 skipped** |
| `npm run test:pack` | 7/7 |
| native-regression | 17/17 |
| engine-native | 4/4 |
| native-ux | 10/10 |
| pipe-native | 2 pass / 1 skip（G7-21 ack 如实 skip） |
| 事务故障注入 | 4/4 |
| 官方管理器生命周期 | remove+add exit 0，33 文件，Helper `943E1726…` 一致 |
| Loader | 2/2 pass |

3 项 skip：mute-loader/release-loader（需 `DSH_TEST_*` 锚点，已单独真实执行 2/2）、ack round-trip（G7-21 如实 skip）。SKIP 未计入 PASS。

## 候选身份（G8 后）

| 项 | 值 |
|---|---|
| 协议 | **4** |
| Helper | 67,584 B，`943E1726EF3DFA1688BADD0D8CA07BCD7E30E7000CC12004C8303B974E02F335` |
| ZIP | **150,665 B，33 entries，`7D6F2FC2BA176F7E63FB74C8FA262887D7E1149BA172081A050D583D3A118C6C`** |
| 构建 | 确定性（G8 pin 保留；`pin-helper-mvid.mjs` 种子含 PipeControl.cs） |

## 未完成事项

1. ack 往返（G7-21）：pipe 控制面默认仍关闭。
2. 签名/证书（G9）：BLOCKED。
3. D01–D19 独立设备：BLOCKED。
4. 升级路径：BLOCKED（无受信旧版本包）。
