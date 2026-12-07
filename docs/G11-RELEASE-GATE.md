# G11-RELEASE-GATE

日期：2026-12-07。发布候选冻结：`dsh-task-notifier@2.2.0`，protocol 4，源码 commit `6806f8a`。

## 发布条件逐项判定

| # | 条件 | 状态 | 变化 | 依据 |
|---|---|---|---|---|
| 1 | CODE | **VERIFIED** | 维持 | npm 197/195/0/2, native 17/4/10, txn 4/4, pipe 3/3, stability 5/5 |
| 2 | LOADER | **VERIFIED** | 维持 | 真实 Loader 2/2 |
| 3 | INSTALLATION | **VERIFIED** | 维持 | 官方管理器 remove+add exit 0, 33 文件, Helper 一致 |
| 4 | PIPE ACK | **VERIFIED** | 维持 | pipe-native 3/3 含 ack round-trip |
| 5 | SECURITY | **PARTIAL** | 维持 | 同用户 VERIFIED; 跨用户/文件通道/签名未覆盖 |
| 6 | WINDOWS ACCEPTANCE | **BLOCKED** | 维持 | D01-D04, D06, D11, D12, D15, D17-D19 = 12 项需设备 |
| 7 | CROSS-USER | **BLOCKED** | 维持 | 无第二账户（实测确认） |
| 8 | AUTHENTICODE | **BLOCKED** | 维持 | 无证书（实测确认：0 张） |
| 9 | 24H STABILITY | **BLOCKED** | 维持 | 需 24h 窗口 |
| 10 | MULTI-DISPLAY | **BLOCKED** | 维持 | 仅 1 显示器（实测确认） |
| 11 | UPGRADE | **BLOCKED** | 维持 | 无受信旧版本包；protocol 3→4 不兼容 |
| 12 | ROLLBACK | **VERIFIED** | 维持 | G7 实测+本轮确认 |
| 13 | PACKAGE | **VERIFIED** | 维持 | 33/33 逐字节一致（本轮修复 metadata 同步后 0 mismatch） |
| 14 | EVIDENCE | **VERIFIED** | 维持 | G2-G11 完整证据链；11 份 G10 报告+10 份 G11 报告 |

汇总：VERIFIED 8 / PARTIAL 1 / BLOCKED 5 / NOT VERIFIED 0

## 候选身份（G11 终版）

| 项 | 值 |
|---|---|
| Helper | 67,584 B, SHA256 8595B2EF6EC2318B514E6AFACAF64ACEDB1DE099F2EF691A56852670D36D920C |
| ZIP | 150,351 B, 33 entries, SHA256 A701B01411A1868749074AC25112CCC9B1F4648C72A674A791290D592ABF74AB |
| Git | 源码冻结 commit 6806f8a; 报告 commit 9c8558088a084912fec7bb29028f281804d22c8f |
| protocol | 4 |
| 构建 | 确定性（三构建+双生产 字节一致） |

## RELEASE 判定

**RELEASE NOT READY。**

### 剩余阻断（全部需要外部资源，本轮实测确认）

| 优先级 | 阻断 | 需要什么 | 解除后做什么 |
|---|---|---|---|
| **P0** | Authenticode 签名 | OV/EV 代码签名证书 + signtool | 执行 G7 签名脚本 → verify → 重出包 |
| **P0** | D01-D04, D06 独立设备现场 | 独立 Windows 设备 + 真实 DSH Desktop | 执行 G10 Field Kit 脚本 |
| **P0** | D15 跨用户 + 管道跨用户 | 第二 Windows 账户 | 执行 G10 Cross-User Plan |
| **P1** | D11/D12 破坏性注入 | 单独授权 | 隔离设备执行 |
| **P1** | D17/D18/D19 睡眠/多屏/长稳 | 多显示器 + 24h 窗口 | 执行 G10 Stability 方案 |
| **P2** | 可信旧版本升级 | 受信 protocol 3 安装包 + 迁移代码 | 产品决策 |

### 外部资源到位后的发布流程

1. 执行 `docs/G10-WINDOWS-FIELD-KIT.md` 脚本（D01-D19 逐项）→ 记录结果。
2. 执行 `docs/G10-CROSS-USER-TEST-PLAN.md` → 跨用户逐项。
3. 执行 `docs/G10-SIGNING-READINESS.md` 签名脚本 → `signtool verify /pa /all`。
4. 执行 `docs/G10-STABILITY-READINESS.md` → 24h + 多屏。
5. 以上全 PASS → 重跑 `npm test` + `test:pack` + `pipe-native` + `native-*` + Loader + 官方生命周期 → 重出包 → 重评本门禁。
6. 全部 VERIFIED → 判定 RELEASE READY。