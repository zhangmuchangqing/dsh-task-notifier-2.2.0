# G7-WINDOWS-ACCEPTANCE-READINESS

日期：2026-12-06。**全部下列项 BLOCKED：无独立 Windows 设备与第二账户。** 本文件只交付可执行方案与证据模板，不得视为任何一项已通过。

## 阻断清单（全部 BLOCKED）

| 项 | 需要的环境 | 当前状态 |
|---|---|---|
| D01–D19 桌面验收矩阵 | 独立设备、真实 DSH Desktop | 未执行 |
| 跨用户 ACL | 第二 Windows 账户 | 未执行（acl-verifier 仅单机单用户读回） |
| Named Pipe 对端认证 | 协议 v4 实现（本候选无 `host/PipeControl.cs`） | NOT IMPLEMENTED |
| Job Object 真实生命周期 | 受管 subprocess 现场观测（Job 句柄、breakaway、父进程中止） | fail-closed 已实现+单测，现场未验 |
| 进程崩溃恢复 | 受控 kill -9 / 断电注入 | journal unknown 语义已单测，现场未验 |
| 物理音频 | 可听设备 + 人耳/采集确认 | played 回执仅证明 SND_ASYNC 启动成功 |
| 多屏 / 混合 DPI | ≥2 显示器 | 单 PrimaryScreen 实现 |
| 睡眠恢复 | 电源控制 | 未验 |
| 正式代码签名 | 证书采购 | 见 G7-CODE-SIGNING-READINESS（脚本就绪） |
| 确定性构建 | — | **已完成（G8）**：三构建字节一致 |

## 执行方案（设备到位后）

每项按 `docs/TASK-NOTIFIER-G5-WINDOWS-ACCEPTANCE.md` / `G3-D-WINDOWS-TEST-PLAN.md` 既有矩阵执行；本轮新增补充：

1. **跨用户 ACL**：以第二账户登录 → `icacls`/`Get-Acl` 读回 IPC 根 → 以第二账户进程尝试写 `ctrl/*.kv` → 期望 `acl-foreign-writer` fail closed 且写入被 NTFS 拒绝。证据：两账户 SID、ACL SDDL、写入失败截图/退出码。
2. **Job 生命周期**：受管启动 Helper → `Get-Process -Id <pid>` 确认 Job 成员（`IsProcessInJob` P/Invoke 探针）→ 杀 Runtime → 确认 Helper 与其子进程全部退出（Job kill-on-close）。
3. **崩溃恢复**：`taskkill /F` Runtime → 重启 → ActionJournal 恢复为 unknown → 确认无重复副作用、History/Journal 交叉一致。
4. **D01–D19**：按 G3-D 矩阵逐项执行；D11/D12（锁定升级、磁盘满）单独授权。

## 证据模板

每项记录：设备/账户、OS build、Helper SHA、命令全文、开始/结束时间、期望、观察、exit code、日志路径、独立复核人。未执行一律标 BLOCKED。
