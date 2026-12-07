# G9-WINDOWS-ACCEPTANCE-REPORT

日期：2026-12-07。无独立设备/第二账户/签名证书。**D01–D19 全部 BLOCKED**；自动化可覆盖的子集已由隔离进程测试覆盖（不计入现场验收）。

## 统一验收表

| ID | 验收内容 | 前置条件 | 执行方式 | 预期结果 | 实际结果 | 状态 |
|---|---|---|---|---|---|---|
| D01 | 通知弹出 | 独立设备 | 真实桌面 | paintVerified | 未执行 | **BLOCKED** |
| D02 | 通知关闭 | 独立设备 | 真实桌面 | closed 事件 | 未执行 | **BLOCKED** |
| D03 | 点击唤起 | 独立设备 | 真实桌面 | open-failed（安全拒绝） | 未执行 | **BLOCKED** |
| D04 | 会话导航 | 独立设备+Desktop client | 真实桌面 | navigation-submitted | 未执行 | **BLOCKED** |
| D05 | Mute 持久化 | 隔离 DSH 环境 | **已由 Loader mute-loader 2/2 覆盖** | ConfigEditor 持久化 | **PASS**（隔离，非现场） | **PASS**（隔离） |
| D06 | 物理音频 | 音频设备+人耳 | 真实桌面 | 可闻 | 未执行 | **BLOCKED** |
| D07 | 容量 stackLimit | 隔离进程 | native-ux | 3/5 | 10/10 pass | **PASS**（隔离） |
| D08 | 同键替换 | 隔离进程 | native-ux | id 递增 | 10/10 pass | **PASS**（隔离） |
| D09 | 过期丢弃 | 隔离进程 | native-ux | 不渲染 | 10/10 pass | **PASS**（隔离） |
| D10 | 主题/DPI | 隔离进程+真实桌面 | native-ux | 单屏深浅色 | 单屏 10/10 | **PARTIAL** |
| D11 | 锁定升级 | **需授权** | 破坏性 | 恢复 | 未获批 | **BLOCKED** |
| D12 | 磁盘满 | **需授权** | 破坏性 | fail-closed | 未获批 | **BLOCKED** |
| D13 | Helper 崩溃 | 隔离进程 | native-regression | 拒旧实例 | 17/17 pass | **PASS**（隔离） |
| D14 | Runtime 崩溃 | 隔离进程 | native-regression | epoch 隔离 | 17/17 pass | **PASS**（隔离） |
| D15 | 跨用户拒绝 | **第二账户** | runas | DACL 拒绝 | 未执行 | **BLOCKED** |
| D16 | 跨 Profile | 隔离 DSH_HOME×2 | 并行断言 | instance 不同 | 已由 native-regression 覆盖 | **PASS**（隔离） |
| D17 | 睡眠恢复 | 电源控制 | 挂起/恢复 | 正常 | 未执行 | **BLOCKED** |
| D18 | 多屏 | ≥2 显示器 | 真实桌面 | 副屏定位 | 未执行 | **BLOCKED** |
| D19 | 长稳 24h | 独立设备 | 长跑 | 无泄漏 | 未执行 | **BLOCKED** |

## 补充项

| 项 | 状态 | 说明 |
|---|---|---|
| Named Pipe 跨用户 | **BLOCKED** | DACL 设计正确；需第二账户 |
| Named Pipe 同用户 | **PASS** | pipe-native 3/3（本轮含 ack 闭环） |
| Job Object 现场 | **BLOCKED** | fail-closed 已实现；需现场观测 IsProcessInJob |
| 正式签名 | **BLOCKED** | 无证书 |

## 汇总

| 状态 | 数量 |
|---|---:|
| PASS（隔离/自动化） | 7（D05, D07–D09, D13, D14, D16） |
| PARTIAL | 1（D10） |
| BLOCKED | 12（D01–D04, D06, D11, D12, D15, D17–D19 + 管道跨用户 + Job 现场 + 签名） |
| FAIL | **0** |
| SKIP | 0 |

**"PASS（隔离）"不等同于"独立设备现场 PASS"。** 现场验收仍需独立设备+第二账户+证书。
