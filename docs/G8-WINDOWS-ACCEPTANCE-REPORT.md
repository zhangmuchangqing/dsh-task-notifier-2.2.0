# G8-WINDOWS-ACCEPTANCE-REPORT（D01–D19 逐项状态）

日期：2026-12-07。无独立 Windows 设备/第二账户，**全部 BLOCKED**；每项附可执行 PowerShell 验收脚本草案与失败判据。本轮无一项标记通过。

| 项 | 验收标准 | 状态 | 脚本要点（设备到位后执行） |
|---|---|---|---|
| D01 通知弹出 | 卡片可见且 paint 回执匹配 | BLOCKED | `& helper.exe $root; 写 queue/*.kv; 读 state.kv cards/visible；判据 paintVerified=true 且 cards=1` |
| D02 通知关闭 | 超时/手动关闭回执 | BLOCKED | duration 到期后 events/closed 存在 |
| D03 点击唤起 | app-woken 或明确拒绝 | BLOCKED | 当前安全门控下预期 open-failed（诚实拒绝），不要求伪成功 |
| D04 会话导航 | navigation-submitted + openSession 调用 | BLOCKED | 需真实 Desktop client |
| D05 静音 | mutedSessionIds 持久化 | BLOCKED | **已由 Loader mute-loader 真实覆盖（非现场）** |
| D06 声音 | 物理可闻 | BLOCKED | 需音频设备+人耳/采集确认；played≠可闻 |
| D07 容量 | stackLimit 遵守 | 已由 native-ux 覆盖（隔离进程） | 现场确认待做 |
| D08 同键替换 | 内容替换 id 递增 | 已由 native-ux 覆盖 | 同上 |
| D09 过期丢弃 | 过期 queue 不渲染 | 已由 native-ux 覆盖 | 同上 |
| D10 主题/DPI | 深浅色+系统 DPI | BLOCKED（混合 DPI 多屏未验） | 单屏已由 native-ux 覆盖 |
| D11 锁定升级 | 升级中断恢复 | **需单独授权**（破坏性） | 未获批不执行 |
| D12 磁盘满 | 写失败 fail-closed | **需单独授权** | 同上 |
| D13 Helper 崩溃 | 重启+journal 恢复 | 隔离进程已测；现场未验 | `taskkill /F` 后重启断言 unknown |
| D14 Runtime 崩溃 | Helper 存活+世代隔离 | 隔离已测；现场未验 | 杀 Runtime 后 state.kv 仍有效 |
| D15 跨用户拒绝 | 第二账户写 IPC 被拒 | **BLOCKED（需第二账户）** | `runas` 第二用户写 ctrl/*.kv → 拒绝 |
| D16 跨 Profile 隔离 | 双 profile IPC 互不可见 | 隔离已测；现场未验 | 两 DSH_HOME 并行断言 instance 不同 |
| D17 睡眠恢复 | 挂起恢复后正常 | BLOCKED | `psshutdown -d` 或手动 |
| D18 多屏 | 副屏定位 | BLOCKED | 需 ≥2 显示器 |
| D19 长稳 | 24h 无泄漏 | BLOCKED | 长跑+句柄计数 |
| 跨用户 ACL（补充） | DACL 拒绝外来写 | BLOCKED | `Get-Acl` + 第二账户写测试 |
| Job Object | 真实 Job 成员/breakaway | BLOCKED | `IsProcessInJob` P/Invoke 探针 |
| Named Pipe 跨用户 | 管道 DACL 拒绝外来连接 | BLOCKED | 第二账户 `Test-Path \\.\pipe\...` |

## 证据规范

每项执行时记录：设备/OS build、账户、Helper SHA、命令全文、开始/结束时间、期望 vs 观察、exit code、日志路径、独立复核人。未执行一律 BLOCKED，不得由自动化 PASS 升格。

## 与 G7 的变化

- D05（Mute 持久化）：Loader mute-loader 2/2（真实 ConfigEditor）——这是**隔离 Loader 证据**，非独立设备现场；现场确认仍 BLOCKED。
- Named Pipe 跨用户：协议 4 管道已实现（DACL+SID+祖先），**单机同用户已验**；跨用户需第二账户，BLOCKED。
