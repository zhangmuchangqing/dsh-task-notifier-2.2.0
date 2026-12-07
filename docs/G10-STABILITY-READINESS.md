# G10-STABILITY-READINESS

日期：2026-12-07。

## 24h 稳定性测试

**状态：方案就绪，执行 BLOCKED（需 24h 连续运行窗口）。**

### 监控脚本框架

```powershell
# scripts/stability-monitor.ps1
# 每小时采样：
# - state.kv 的 pumpCount/cards/pipeFault
# - 进程句柄数（Get-Process -Id <pid>).HandleCount
# - 工作集内存 (Get-Process -Id <pid>).WorkingSet64
# - 子进程数量
# - events/ 和 rejected/ 文件计数
# - IPC 连接状态（pipeConnects, pipeRejected）
# PASS 判据：句柄数无持续增长；无 pipeFault；无异常退出
```

## 多显示器测试

**状态：方案就绪，执行 BLOCKED（需 ≥2 显示器）。**

| 测试 | 验证 |
|---|---|
| 副屏弹出 | 通知位置在 WorkArea 内 |
| DPI 切换 | 卡片缩放正确 |
| 主副屏切换 | 窗口位置更新 |
| 拔插显示器 | 不崩溃、位置回退到主屏 |
| 分辨率变化 | 位置重新计算 |
