# G15-GATE-06-INDEPENDENT-DEVICE

状态：**BLOCKED**（需独立 Windows 设备）。

## 设备要求

| 项 | 要求 |
|---|---|
| OS | Windows 10/11（独立于当前开发机） |
| DSH Desktop | 已安装且可运行 |
| 权限 | 普通用户（非管理员也可，但管理员可测 D15） |
| 磁盘 | ≥100 MB 可用空间 |
| 网络 | 可访问文件系统（安装候选） |

## 测试步骤（使用 G10 Field Kit）

1. 解压 ZIP 到独立目录。
2. 通过官方管理器安装（`dsh plugin add`）。
3. 启动 DSH Desktop → 确认插件激活。
4. 发送测试通知 → 确认弹出（D01）。
5. 等待 durationMs → 确认关闭（D02）。
6. 点击卡片 → 确认安全拒绝或唤起（D03）。
7. 验证 Helper 进程退出（D13/D14 崩溃恢复）。
8. 卸载 → 确认文件删除、用户数据保留。
9. 重装 → 确认正常。

## 证据要求

每步记录：命令、开始/结束时间、Helper SHA、state.kv 快照、events/ 文件、exit code、截图。
