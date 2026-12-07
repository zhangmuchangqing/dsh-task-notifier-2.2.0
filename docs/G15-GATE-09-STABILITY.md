# G15-GATE-09-STABILITY

状态：**BLOCKED**（需 24h 连续运行窗口）。

## 测试方案

1. 启动 Helper（隔离 root）→ 记录开始时间。
2. 每 30 分钟采样：pumpCount、pipeFault、cards、visible、process.HandleCount、WorkingSet64、子进程数。
3. 每 2 小时发送一条测试通知 → 验证 paint receipt。
4. 连续运行 ≥24 小时。
5. 结束时：对比开始/结束句柄数（增长 <10%）、无 pipeFault、Journal status 一致、无异常退出。

## 监控脚本

`docs/G10-STABILITY-READINESS.md` §框架——每小时采样 state.kv + 进程指标 + events/ 文件计数。
