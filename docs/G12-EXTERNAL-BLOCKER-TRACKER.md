# G12-EXTERNAL-BLOCKER-TRACKER

日期：2026-12-07。

| ID | 阻断项 | 优先级 | 状态 | 所需资源 | 解除条件 | 对发布影响 |
|---|---|---|---|---|---|---|
| B01 | Authenticode 正式签名 | P0 | **BLOCKED** | OV/EV 代码签名证书 + signtool | 采购证书 → 安装 → 签名 → verify | 无法证明发布者身份 |
| B02 | 独立设备现场验收 D01–D04, D06 | P0 | **BLOCKED** | 独立 Windows 设备 + DSH Desktop | 设备到位 → 执行 G10 Field Kit | 核心功能无现场证据 |
| B03 | 跨用户安全测试 D15 + 管道跨用户 | P0 | **BLOCKED** | 第二 Windows 账户 | 创建账户 → 执行 G10 Cross-User Plan | 跨用户安全边界未实测 |
| B04 | D11/D12 破坏性测试 | P1 | **BLOCKED** | 用户授权 + 隔离设备 | 获授权 → 隔离执行 | 升级/磁盘满 fail-closed 未现场验证 |
| B05 | 24h 稳定性 | P1 | **BLOCKED** | 24h 连续运行窗口 | 设备到位 → 执行 G10 Stability 方案 | 长期可靠性未证明 |
| B06 | 多显示器 D17–D19 | P1 | **BLOCKED** | ≥2 显示器 | 连接显示器 → 执行 D17–D19 | 多屏/混合 DPI 未验证 |
| B07 | protocol 3→4 可信升级 | P2 | **BLOCKED** | 受信 protocol 3 安装包 + 迁移代码 | 产品决策（升级 vs 全新安装） | 升级路径未验证 |

## 资源到位后的执行规则

每次只执行条件已满足的项目，不因其他项 BLOCKED 而重复运行已通过测试。

| 资源到位 | 执行 |
|---|---|
| 证书 | 签名 + verify → 重出包 |
| 设备 | D01–D04, D06 + npm test + native |
| 第二账户 | D15 + 管道跨用户矩阵 |
| 授权 | D11/D12 隔离执行 |
| 24h 窗口 | 稳定性监控 |
| 显示器 | D17–D19 |
