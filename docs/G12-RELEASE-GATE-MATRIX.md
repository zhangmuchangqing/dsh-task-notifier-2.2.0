# G12-RELEASE-GATE-MATRIX

日期：2026-12-07。可持续更新的发布门禁矩阵。

| 门禁 | 证据要求 | 通过条件 | 当前状态 | 证据位置 |
|---|---|---|---|---|
| GATE-01 冻结身份 | SHA256+Git+ZIP 清单 | 全部匹配 | **VERIFIED** | G12-ARTIFACT-FREEZE-REPORT |
| GATE-02 核心测试 | 完整测试输出 | 无新增失败 | **VERIFIED** | g10-full-npm.log 197/195/0/2 |
| GATE-03 Loader | 真实部署证据 | VERIFIED | **VERIFIED** | g9-loader.log 2/2 |
| GATE-04 安装 | 真实安装证据 | VERIFIED | **VERIFIED** | g7/logs/g8-add.out |
| GATE-05 正式签名 | Authenticode 验证 | VERIFIED | **BLOCKED** | 无证书 |
| GATE-06 独立设备 | D01–D04, D06 | VERIFIED | **BLOCKED** | 无设备 |
| GATE-07 跨用户 | D15+管道跨用户 | VERIFIED | **BLOCKED** | 无第二账户 |
| GATE-08 破坏性测试 | D11/D12 授权执行 | VERIFIED 或风险豁免 | **BLOCKED** | 未授权 |
| GATE-09 稳定性 | 连续 24h 记录 | VERIFIED | **BLOCKED** | 无窗口 |
| GATE-10 多显示器 | D17–D19 | VERIFIED | **BLOCKED** | 1 显示器 |
| GATE-11 升级策略 | 迁移测试或不支持声明 | 已批准 | **BLOCKED** | 需产品决策 |
| GATE-12 回滚 | 真实回滚证据 | VERIFIED | **VERIFIED** | G7 实测 |

## RELEASE 判定规则

全部 12 项门禁 VERIFIED（或 GATE-08 有正式风险豁免、GATE-11 有正式"不支持升级"声明）→ 重新评估 RELEASE READY。任何一项 BLOCKED → RELEASE NOT READY。

## 当前状态

VERIFIED 6 / BLOCKED 6 → **RELEASE NOT READY**
