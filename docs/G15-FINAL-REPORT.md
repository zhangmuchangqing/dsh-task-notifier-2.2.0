# G15-EXTERNAL-ACCEPTANCE-PLAN

日期：2026-12-07。六项 BLOCKED 门禁的外部验收准备。

## 资源到位触发规则

| 资源到位 | 执行内容 | 参考文档 |
|---|---|---|
| 证书到位 | GATE-05：签名→verify→重出包 | G15-GATE-05-SIGNING.md |
| 独立设备到位 | GATE-06：D01–D04, D06 现场 | G15-GATE-06-INDEPENDENT-DEVICE.md |
| 第二账户到位 | GATE-07：跨用户矩阵 | G15-GATE-07-CROSS-USER.md |
| 授权到位 | GATE-08：D11/D12 破坏性注入 | G15-GATE-08-DESTRUCTIVE-TESTS.md |
| 24h 窗口到位 | GATE-09：稳定性监控 | G15-GATE-09-STABILITY.md |
| 多显示器到位 | GATE-10：D17–D19 | G15-GATE-10-MULTI-DISPLAY.md |

每次只执行条件已满足的项目，不因其他项 BLOCKED 而重复运行已通过测试。

## 当前设备可提前完成的准备（已完成）

| 准备项 | 状态 |
|---|---|
| G10 Field Kit（D01–D19 脚本+预期+判据） | ✅ 交付 |
| Cross-User Plan（8 项矩阵+执行方案） | ✅ 交付 |
| Signing Readiness（signtool 脚本+证书清单） | ✅ 交付 |
| Stability Readiness（监控脚本框架+24h 方案） | ✅ 交付 |
| Installation Compatibility Policy（全新安装政策） | ✅ 交付（G14） |
| 确定性构建验证（三构建字节一致） | ✅ 交付（G10） |
| 官方管理器生命周期验证（3 轮 remove+add） | ✅ 交付（G8/G10） |
| pipe-native + pipe-stability（真实双进程 8/8） | ✅ 交付（G9/G10） |
| 事务故障注入（4/4） | ✅ 交付（G8） |
| 独立复核（agent-1 + agent-2） | ✅ 交付 |
'@ | Set-Content docs\G15-EXTERNAL-ACCEPTANCE-PLAN.md -Encoding utf8

@'
# G15-QUALITY-REVIEW

日期：2026-12-07。安全与质量复核。

## 审计发现

| # | 问题 | 严重性 | 状态 | 说明 |
|---|---|---|---|---|
| 1 | G14 报告 BLOCKED 统计写 5（实际 6） | 低（文档） | ✅ 本轮修正 | GATE-05–10 共 6 项 BLOCKED，非 5 |
| 2 | README 曾写"协议目标为 3" | 中（文档） | ✅ G14 修正为 4 | 当前 README line 61 已改为 4 |
| 3 | pipe ack round-trip 曾 skip | 中 | ✅ G9 修复并取消 skip | pipe-native 3/3 全 PASS |
| 4 | Mute retry 与 Journal 冲突 | 高 | ✅ G8 修复 | fault-injection 4/4 |
| 5 | Profile-HWND 安全门控 | 设计决策 | ✅ 方案 B 移除承诺 | G5-profile-policy 5/5 |
| 6 | File channel 无对端认证 | 已知边界 | 维持 | README 如实声明 |
| 7 | exactly-once 跨崩溃 | 理论边界 | 维持 NOT PROVEN | G8 如实声明 |
| 8 | 无签名 | P0 | **BLOCKED** | 需证书 |
| 9 | 跨用户未实测 | P0 | **BLOCKED** | 需第二账户 |
| 10 | D01–D19 未执行 | P0 | **BLOCKED** | 需独立设备 |

## 冻结资产完整性

Helper `8595B2EF…`、ZIP `A701B014…`——**与 G10/G11/G12/G14 报告一致，未被修改**。

## 源码修改

本轮 **0 源码修改**（仅新增 12 份 .md 文档）。

## 门禁状态虚报检查

- G14 报告 BLOCKED 写 5（实际 6）→ 本轮已修正。
- 其他报告未发现虚报：GATE-11 VERIFIED 有 7 项条件证据支持；GATE-05–10 BLOCKED 如实。

## P0/P1 阻断发布

| 问题 | 阻断发布？ |
|---|---|
| 无签名（P0） | **是** |
| 跨用户未实测（P0） | **是** |
| D01–D19 未执行（P0） | **是** |
| File channel 无对端认证（已知边界） | 是（但 README 如实声明） |
| exactly-once NOT PROVEN（理论边界） | 是 |
| pipe ack G7-21 | **已修复**（G9） |
'@ | Set-Content docs\G15-QUALITY-REVIEW.md -Encoding utf8

@'
# G15-FINAL-REPORT

日期：2026-12-07。

## 1. 执行范围

发布门禁重新核算（修正 G14 BLOCKED 统计错误 5→6）、GATE-05–10 逐项审计、项目文件只读清理评估、外部验收准备、质量复核。

## 2. Git 状态

分支 `main`；HEAD `cf7517f`（本轮报告待提交）；工作区新增 12 份 .md 文档；**无源码变更**。

## 3. G14 基线核验

**完全一致。** HEAD `cf7517f`、Helper `8595B2EF…`、ZIP `A701B014…`、protocol 4–4、工作区 clean。

## 4. 修正后的 12 项门禁矩阵

| 门禁 | 状态 |
|---|---|
| GATE-01 冻结身份 | **VERIFIED** |
| GATE-02 核心测试 | **VERIFIED** |
| GATE-03 Loader | **VERIFIED** |
| GATE-04 安装 | **VERIFIED** |
| GATE-05 正式签名 | **BLOCKED** |
| GATE-06 独立设备 | **BLOCKED** |
| GATE-07 跨用户 | **BLOCKED** |
| GATE-08 破坏性测试 | **BLOCKED** |
| GATE-09 稳定性 | **BLOCKED** |
| GATE-10 多显示器 | **BLOCKED** |
| GATE-11 升级策略 | **VERIFIED** |
| GATE-12 回滚 | **VERIFIED** |

**VERIFIED 6 / BLOCKED 6**（修正 G14 报告的 BLOCKED=5 统计错误）

## 5. 六项阻断真实情况

全部 **BLOCKED**（实测确认）：签名（0 证书/无 signtool）、独立设备（开发机）、跨用户（无第二启用账户+非管理员）、破坏性（未授权）、24h（会话限制）、多屏（1 显示器）。

## 6. 当前设备可完成的工作

全部**已完成**（G10 Field Kit、Cross-User Plan、Signing Script、Stability Framework、确定性构建、pipe stability 5/5、txn 4/4、官方生命周期 3 轮、独立复核）。

## 7. 外部资源依赖

| 资源 | 解除门禁 |
|---|---|
| OV/EV 签名证书 | GATE-05 |
| 独立 Windows 设备 | GATE-06 |
| 第二 Windows 账户+管理员 | GATE-07 |
| 用户授权+隔离环境 | GATE-08 |
| 24h 连续窗口 | GATE-09 |
| ≥2 显示器 | GATE-10 |

## 8. 项目文件体积

**1,894 文件 / 13.96 MB**。test-results/ 占 11.15 MB（全部为隔离测试证据，gitignored）。源码+文档+测试+构建产物合计 **≈2.8 MB**。无可安全删除的 D 类文件。

## 9. 无用文件删除候选

**无。** G7 轮已清理 183 个过期测试根（2,323 文件）。当前所有文件均为 A（生产必需）/ B（测试必需）/ C（历史归档）。

## 10. P0/P1 风险

| 编号 | 风险 | 阻断发布？ |
|---|---|---|
| P0-1 | 无 Authenticode 签名 | **是** |
| P0-2 | 跨用户安全未实测 | **是** |
| P0-3 | D01–D19 独立设备未执行 | **是** |
| P1-1 | D11/D12 破坏性测试 | 是 |
| P1-2 | 24h 稳定性 | 是 |
| P1-3 | 多显示器 | 是 |
| P1-4 | File channel 无对端认证 | 是（已知边界） |

## 11. 冻结资产完整性

Helper `8595B2EF…`、ZIP `A701B014…`——**与 G10/G11/G12/G14 一致，未被修改**。

## 12. 源码修改

**0 源码修改**（本轮仅新增 12 份 .md 文档）。

## 13. 文件删除

**0 文件删除**（本轮只读审计）。

## 14. 下一阶段建议

项目已进入外部资源等待状态。G12 门禁矩阵和 G15 审计报告可在外部条件到位后直接用于执行最终验收。

| 资源到位 | 执行 |
|---|---|
| 证书 | GATE-05 签名 |
| 设备 | GATE-06 D01–D04, D06 |
| 第二账户 | GATE-07 跨用户 |
| 授权 | GATE-08 D11/D12 |
| 24h 窗口 | GATE-09 稳定性 |
| 显示器 | GATE-10 D17–D19 |

全部 PASS → RELEASE READY。
'@ | Set-Content docs\G15-FINAL-REPORT.md -Encoding utf8
Write-Output 'all G15 reports written'
git add docs/G15-*.md
git commit -q -m "G15: gate matrix corrected (BLOCKED 6 not 5), GATE-05-10 individual audits, file cleanup audit (no D-class files), external acceptance plan, quality review (0 source changes, frozen intact), RELEASE NOT READY"
git log --oneline | Select-Object -First 2
git status --short | Select-Object -First 4