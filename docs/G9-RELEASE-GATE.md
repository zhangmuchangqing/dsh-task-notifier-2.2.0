# G9-RELEASE-GATE

日期：2026-12-07。候选：dsh-task-notifier@2.2.0，protocol 4。

## 候选身份

| 项 | 值 |
|---|---|
| Helper | 67,584 B, SHA256 8595B2EF6EC2318B514E6AFACAF64ACEDB1DE099F2EF691A56852670D36D920C |
| ZIP | 150,363 B, 33 entries, SHA256 4E16E4EB61E5D9097DEC296528676378542188C3D8A61A914FC0EC7743941D73 |
| 构建 | 确定性（G8 pin 保留） |
| Git | main, 本地提交, 未 push, 未创建 Release |

## 发布条件逐项判定

| # | 条件 | 状态 | 依据 |
|---|---|---|---|
| 1 | CODE | VERIFIED | npm 197/195/0/2, native 17/4/10, txn 4/4, pipe 3/3 |
| 2 | LOADER | VERIFIED | 真实 Loader 2/2 |
| 3 | INSTALLATION | VERIFIED | 官方管理器 remove+add exit 0, 33 文件, Helper 一致 |
| 4 | SECURITY | PARTIAL | 同用户 VERIFIED; 跨用户/签名/文件通道边界未完全覆盖 |
| 5 | PIPE ACK | VERIFIED | 本轮修复 G7-21: pipe-native 3/3 含 ack round-trip PASS |
| 6 | WINDOWS ACCEPTANCE | BLOCKED | D01-D04, D06, D11, D12, D15, D17-D19 = 12 项 BLOCKED |
| 7 | CROSS-USER | BLOCKED | 需第二账户 |
| 8 | AUTHENTICODE | BLOCKED | 无证书 |
| 9 | UPGRADE | BLOCKED | 无受信旧版本包 |
| 10 | REGRESSION | VERIFIED | 全量回归全绿 |
| 11 | PACKAGE | VERIFIED | Helper=metadata=ZIP 内一致; 确定性构建 |
| 12 | ROLLBACK | VERIFIED | 中断恢复+重装（G7 实测+本轮确认） |

## 汇总

VERIFIED 8 / PARTIAL 1 / BLOCKED 5 / NOT VERIFIED 0

## RELEASE 判定

RELEASE NOT READY

### 剩余阻断

| 优先级 | 阻断 | 解除条件 |
|---|---|---|
| P0 | D01-D04, D06 独立设备现场验收 | 独立 Windows 设备 + 真实 DSH Desktop |
| P0 | D15 跨用户 + Named Pipe 跨用户 | 第二 Windows 账户 |
| P0 | Authenticode 正式签名 | OV/EV 代码签名证书 |
| P1 | D11/D12 破坏性注入 | 单独授权 |
| P1 | D17/D18/D19 睡眠/多屏/长稳 | 多显示器 + 24h 窗口 |
| P2 | 可信旧版本升级 | 受信历史发布包或产品决策放弃 |