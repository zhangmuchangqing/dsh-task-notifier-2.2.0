# G13-FINAL-REPORT

日期：2026-12-07。

## 1. Protocol 3 vs 4 真实差异

| 不兼容 | 兼容 |
|---|---|
| Helper 二进制（3 vs 4） | Journal（actions-v1 SCHEMA=1） |
| IPC 通道（文件 vs 管道） | Config（CONFIG_VERSION=2） |
| state.kv（protocol=3 vs 4） | History（SCHEMA=2） |
| ACK 语义（无 vs control-ack） | 数据目录布局 |

**用户数据跨协议兼容。** 仅 Helper 和 IPC 传输层不兼容。

## 2. 兼容风险

直接覆盖安装的后果：旧 Helper 写 protocol=3 state → 新 Runtime 拒绝 → 通知功能完全失效。不会损坏数据，但会静默失去功能。

## 3. 方案对比

方案 A（升级）成本高、风险中、**当前不可行**（无可信旧包）。方案 B（全新安装）成本零、风险低、**现有架构已支持**。

## 4. 唯一推荐方案

**方案 B（全新安装）。** 理由：零实现成本、零额外测试、现有 fail-closed 校验已覆盖、用户数据自动保留、消除了 protocol 3 安全弱点的兼容负担。

## 5. 全新安装安全政策

见 `G13-CLEAN-INSTALL-POLICY.md`：安装前 Supervisor fail-closed 校验、安装中 side-by-side 不覆盖、卸载不删用户数据。

## 6. 用户可见兼容性说明

见 `G13-USER-COMPATIBILITY-NOTICE.md`：明确"不支持直接升级"、推荐步骤、数据保留声明、备份指引。

## 7. GATE-11 最终状态

**PARTIAL。** 技术审查完成、方案 B 推荐、说明草案交付——**待用户正式批准**。批准后可重评 VERIFIED。

## 8. 冻结候选

**未被修改。** Helper `8595B2EF…`、ZIP `A701B014…`、protocol 4–4。

## 9. Git 状态

分支 `main`；HEAD `d3bcdf0`（本轮仅新增 6 份 .md 文件，未提交——等待用户指示）；工作区有 6 个新增 .md 文件；**无源码变更**。

## 10. 新增文件清单

| 文件 | 用途 |
|---|---|
| `G13-PROTOCOL-COMPATIBILITY-AUDIT.md` | 协议 3 vs 4 源码级差异审计 |
| `G13-UPGRADE-STRATEGY-COMPARISON.md` | 方案 A/B 成本与风险对比 |
| `G13-CLEAN-INSTALL-POLICY.md` | 全新安装政策（安装前/中/后/卸载） |
| `G13-USER-COMPATIBILITY-NOTICE.md` | 用户可见兼容性说明草案 |
| `G13-GATE-11-DECISION.md` | GATE-11 状态判定（PARTIAL） |
| `G13-FINAL-REPORT.md` | 本文件 |

## 11. RELEASE 最终判定

**RELEASE NOT READY。**

G13 解决了升级策略的产品决策问题（推荐方案 B），但未改变发布门禁：签名、独立设备、跨用户、24h 稳定性、多显示器仍需外部资源。GATE-11 从 BLOCKED 改为 PARTIAL（技术审查完成，待批准）。
