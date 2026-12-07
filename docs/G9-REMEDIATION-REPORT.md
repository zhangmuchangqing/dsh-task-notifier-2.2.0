# G9-REMEDIATION-REPORT

日期：2026-12-07。HEAD：`HEAD`（见 git log）。

## G8 基线校验

起点 HEAD `09d89e9`、Helper `943E1726…`、ZIP `7D6F2FC2…`（150,665 B / 33）——与 G8 报告一致，实测确认。工作区有遗留 `scripts/_g8-patch-recover.mjs`（已清理）。

## 本轮唯一代码变更：G9-P0 Pipe ACK 闭环

**问题**：G7-21 OPEN——pipe ack 写回 `ERROR_NO_DATA (232)`，`pipeAcks=0`，客户端 ack-timeout。

**根因**：Writer 线程并发 WriteFile 与管道线程阻塞 ReadFile 竞争同一句柄。证据：hello-ok（管道线程写）成功、control-ack（Writer 线程写）失败 232。

**修复**：删除 Writer 线程；管道线程串行化全部 I/O（读帧→WaitAck→写 ack）；`Ack()` 改为 `Monitor.Pulse` 信号；`Stop()` 补 Pulse。净删 ~50 行。

**文件**：`host/PipeControl.cs`（重写 ack 路径）、`test/pipe-native.test.js`（取消 skip，新增 ack 往返断言，修 Number() 类型比较）。

**结果**：`pipe-native` 3/3 全 PASS（含首次真实 ack 往返）。

## 无其他代码变更

G8 全量回归在本轮全部通过（npm 197/195/0/2、native 17/4/10、pack 7/7、故障注入 4/4、Loader 2/2、官方生命周期 remove+add exit 0），**无新缺陷需要修复**。签发/设备/跨用户/升级全部外部 BLOCKED，如实保留。

## 测试汇总

| 套件 | PASS | FAIL | SKIP | 退出码 |
|---|---:|---:|---:|---|
| npm test | 195 | 0 | 2 | 0 |
| test:pack | 7 | 0 | 0 | 0 |
| native-regression | 17 | 0 | 0 | 0 |
| engine-native | 4 | 0 | 0 | 0 |
| native-ux | 10 | 0 | 0 | 0 |
| pipe-native | 3 | 0 | 0 | 0 |
| 事务故障注入 | 4 | 0 | 0 | 0 |
| Loader（真实） | 2 | 0 | 0 | 0 |
| 官方生命周期 | remove+add exit 0 | — | — | 0 |

SKIP 2 项：mute-loader/release-loader（需 `DSH_TEST_*` 锚点；已单独真实执行 2/2）。未计 PASS。
