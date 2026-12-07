# G11-WINDOWS-ACCEPTANCE-REPORT

日期：2026-12-07。冻结候选 Helper `8595B2EF…`，ZIP `4E16E4EB→A701B014…`（重打包后）。

| ID | 验收内容 | 状态 | 说明 |
|---|---|---|---|
| D01 | 通知弹出 | **BLOCKED** | 需独立设备 |
| D02 | 通知关闭 | **BLOCKED** | 需独立设备 |
| D03 | 点击唤起 | **BLOCKED** | 需独立设备 |
| D04 | 会话导航 | **BLOCKED** | 需 Desktop client |
| D05 | Mute 持久化 | **PASS（隔离）** | Loader mute-loader 2/2 |
| D06 | 物理音频 | **BLOCKED** | 需音频设备+人耳 |
| D07 | 容量 | **PASS（隔离）** | native-ux 10/10 |
| D08 | 同键替换 | **PASS（隔离）** | native-ux 10/10 |
| D09 | 过期丢弃 | **PASS（隔离）** | native-ux 10/10 |
| D10 | 主题/DPI | **PARTIAL** | 单屏覆盖；多屏 BLOCKED |
| D11 | 锁定升级 | **BLOCKED** | 需授权 |
| D12 | 磁盘满 | **BLOCKED** | 需授权 |
| D13 | Helper 崩溃 | **PASS（隔离）** | native-regression 17/17 |
| D14 | Runtime 崩溃 | **PASS（隔离）** | native-regression 17/17 |
| D15 | 跨用户 | **BLOCKED** | 无第二账户 |
| D16 | 跨 Profile | **PASS（隔离）** | native-regression |
| D17 | 睡眠恢复 | **BLOCKED** | 需电源控制 |
| D18 | 多屏 | **BLOCKED** | 仅 1 显示器 |
| D19 | 长稳 24h | **BLOCKED** | 需 24h 窗口 |

汇总：PASS（隔离）7 / PARTIAL 1 / BLOCKED 12 / FAIL 0。
