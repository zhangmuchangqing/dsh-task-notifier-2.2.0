# G12-RESOURCE-READINESS

日期：2026-12-07。

| 资源 | 检查方法 | G11 实测 | G12 复核 | 状态 |
|---|---|---|---|---|
| 独立设备 | — | 不可用 | 未变 | **BLOCKED** |
| DSH Desktop | 进程扫描 | 运行中 | 运行中 | **可用** |
| 第二用户 | Get-LocalUser | 仅 ZBZ20 | 未变 | **BLOCKED** |
| 管理员 | IsInRole | False | 未变 | **BLOCKED** |
| 签名证书 | Cert:\My | 0 张 | 未变 | **BLOCKED** |
| signtool | Get-Command | 未安装 | 未变 | **BLOCKED** |
| 第二显示器 | Screen.AllScreens | 1 台 | 未变 | **BLOCKED** |
| 24h 窗口 | — | 不可用 | 未变 | **BLOCKED** |
| 可信旧包 | 协议 3 vs 4 | 不兼容 | 未变 | **BLOCKED** |
| 磁盘 | 61.7 GB | 可用 | 可用 | — |
