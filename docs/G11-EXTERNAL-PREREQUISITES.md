# G11-EXTERNAL-PREREQUISITES

日期：2026-12-07。本轮**实际检查**了每项资源（非沿用历史结论）。

| 资源 | 检查方法 | 实测结果 | 状态 |
|---|---|---|---|
| 独立 Windows 设备 | 当前机器=开发机 | **不可用**：本轮在同一台机器执行 | **BLOCKED** |
| DSH Desktop 正式环境 | 进程扫描 | **可用**：DeepSeek Harness 进程运行中 | 可用 |
| 第二 Windows 用户 | `Get-LocalUser` | **不可用**：仅 ZBZ20 启用；`IsAdmin=False` 无法创建新用户 | **BLOCKED** |
| 管理员测试权限 | `IsInRole(Administrator)` | **不可用**：当前会话非管理员 | **BLOCKED** |
| OV/EV 代码签名证书 | `Get-ChildItem Cert:\CurrentUser\My` + `Cert:\LocalMachine\My` | **不可用**：0 张证书（两处均无 HasPrivateKey 项） | **BLOCKED** |
| signtool | `Get-Command signtool` | **不可用**：未安装 | **BLOCKED** |
| 第二显示器 | `[System.Windows.Forms.Screen]::AllScreens.Count` | **不可用**：1 台（\\.\DISPLAY1 1493x933） | **BLOCKED** |
| 24h 测试窗口 | 任务时间约束 | **不可用**：本轮会话无法保证 24h 连续运行 | **BLOCKED** |
| 破坏性测试授权 | 未获明确用户授权 | **不可用** | **BLOCKED** |
| 可信旧版本包 | 协议 3 vs 4 不兼容 | **不可用**：2.1.0 基线 protocol 3，当前 Helper protocol 4 | **BLOCKED** |
| 磁盘空间 | 61.7 GB 可用 | **可用** | — |
