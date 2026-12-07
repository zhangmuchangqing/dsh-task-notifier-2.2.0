# G10-RELEASE-GATE

日期：2026-12-07。发布候选冻结：`dsh-task-notifier@2.2.0`，protocol 4，HEAD `6806f8a`。

## 发布条件

| # | 条件 | 状态 | 变化 |
|---|---|---|---|
| 1 | CODE | **VERIFIED** | 维持 |
| 2 | LOADER | **VERIFIED** | 维持 |
| 3 | INSTALLATION | **VERIFIED** | 维持 |
| 4 | SECURITY | **PARTIAL** | 维持（跨用户未实测） |
| 5 | PIPE ACK | **VERIFIED** | 维持（G9 修复确认） |
| 6 | PIPE STABILITY | **VERIFIED** | **新增**（G10 压力 5/5） |
| 7 | WINDOWS ACCEPTANCE | **BLOCKED** | D01–D04, D06, D11, D12, D15, D17–D19 = 12 项 |
| 8 | CROSS-USER | **BLOCKED** | 方案就绪，需第二账户 |
| 9 | AUTHENTICODE | **BLOCKED** | 采购清单就绪，需证书 |
| 10 | UPGRADE | **BLOCKED** | 方案就绪，无可信旧包 |
| 11 | REGRESSION | **VERIFIED** | 全量回归全绿 |
| 12 | PACKAGE | **VERIFIED** | 确定性构建 ×3 构建一致 |
| 13 | ROLLBACK | **VERIFIED** | 维持 |

## 发布候选冻结

| 项 | 值 |
|---|---|
| Helper | 67,584 B, `8595B2EF6EC2318B514E6AFACAF64ACEDB1DE099F2EF691A56852670D36D920C` |
| ZIP | 150,363 B, 33 entries, `4E16E4EB61E5D9097DEC296528676378542188C3D8A61A914FC0EC7743941D73` |
| Git | `6806f8a`, main, 工作区干净, 未 push |
| 确定性 | ✅ 三构建 + 双生产重建 字节一致 |

## RELEASE 判定

**RELEASE NOT READY。**

### 硬条件缺口（全部需要外部资源）

1. **Authenticode 签名**：需采购 OV/EV 代码签名证书。
2. **D01–D04, D06 独立设备现场**：需独立 Windows 设备 + 真实 DSH Desktop。
3. **D15 跨用户 + 管道跨用户**：需第二 Windows 账户。
4. **D11/D12**：需单独授权。
5. **D17–D19**：需多显示器 + 24h 窗口。
6. **升级**：需受信旧版本包或产品决策放弃。

### 设备到位后的发布清单

1. 执行 `docs/G10-WINDOWS-FIELD-KIT.md` 脚本 → D01–D19 逐项。
2. 执行 `docs/G10-CROSS-USER-TEST-PLAN.md` → 跨用户逐项。
3. 执行 `docs/G10-SIGNING-READINESS.md` 签名脚本 → verify。
4. 执行 `docs/G10-STABILITY-READINESS.md` → 24h + 多屏。
5. 以上全 PASS 后重跑全量回归 → 重出包 → 重评本门禁 → 判定 RELEASE READY / NOT READY。
