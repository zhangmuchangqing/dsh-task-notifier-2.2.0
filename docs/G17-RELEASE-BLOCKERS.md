# G17-RELEASE-BLOCKERS

日期：2026-12-11（距 G16 实测 4 天）。六项发布阻断逐项审计。

## GATE-05 正式签名

| 检查 | 2026-12-07 (G16) | 2026-12-11 (G17 复查) | 变化 |
|---|---|---|---|
| 证书库 | 0 张 | 0 张 | 无 |
| signtool | 未安装 | 未安装 | 无 |
| PE 证书表 | 空 | 空 | 无 |
| trust | file-hash-only | file-hash-only | 无 |

**状态：BLOCKED。** 需采购 OV/EV 证书 + 安装 signtool。方案与脚本已就绪（`G10-SIGNING-READINESS.md`）。

## GATE-06 独立 Windows 设备

| 检查 | 状态 |
|---|---|
| 当前机器为独立设备？ | **否**（开发机） |
| DSH Desktop 运行中？ | 是（8 进程） |
| G10 Field Kit 就绪？ | 是 |

**状态：BLOCKED。** 需独立设备。Field Kit 脚本已就绪。

## GATE-07 跨用户

| 检查 | 状态 |
|---|---|
| 当前用户 | ZBZ20（非管理员） |
| 启用账户数 | 3（ZBZ20 + 系统账户） |
| 无第二测试账户 | 确认 |
| 非管理员无法创建 | 确认 |

**状态：BLOCKED。** 需第二账户 + 管理员权限。Cross-User Plan 已就绪。

## GATE-08 破坏性测试

| 检查 | 状态 |
|---|---|
| 用户授权 | **未获得** |
| 隔离环境 | 可创建（临时 DSH_HOME） |
| 测试方案 | 已就绪（`G15-GATE-08-DESTRUCTIVE-TESTS.md`） |

**状态：BLOCKED。** 等待授权。方案已就绪。

## GATE-09 24h 稳定性

| 检查 | 状态 |
|---|---|
| 24h 连续窗口 | **不可用**（会话时间限制） |
| 监控脚本框架 | 已就绪 |
| 短时压力替代 | 不等价 |

**状态：BLOCKED。** 需 24h 稳定运行窗口。

## GATE-10 多显示器

| 检查 | 2026-12-07 | 2026-12-11 | 变化 |
|---|---|---|---|
| 显示器数 | 1 | 1 | 无 |

**状态：BLOCKED。** 需 ≥2 显示器。
'@ | Set-Content docs\G17-RELEASE-BLOCKERS.md -Encoding utf8
Write-Output 'blockers written'