# G14-FINAL-REPORT

日期：2026-12-07。

## 1. 用户批准状态

**方案 B（protocol 4 全新安装，不支持 protocol 3→4 直接升级）已由用户正式批准。** 不再属于待批准事项。

## 2. 正式政策

已交付 `docs/INSTALLATION-COMPATIBILITY-POLICY.md`，核心政策：

- 当前版本使用 protocol 4。
- protocol 3 不支持直接升级。
- 不允许直接覆盖安装。
- 采用全新安装策略。
- 用户数据（Journal/History/Config）跨协议自动保留。
- 卸载只删程序文件，不删用户数据。

## 3. README 更新

| 变更 | 位置 |
|---|---|
| 正文"协议目标为 3"→"协议目标为 4" | line 61 |
| 新增"版本兼容与安装"章节 | "安全模型"段落后 |
| 链接到 `docs/INSTALLATION-COMPATIBILITY-POLICY.md` | 同章节 |
| 机读契约 `helperProtocol` 已为 {min:4,max:4} | line 27（前轮已正确） |

## 4. docs-contract 审计

**9/9 检查通过。** 见 `docs/G14-DOCS-CONTRACT-AUDIT.md`。

## 5. 安装行为审计

**VERIFIED。** 见 `docs/G14-INSTALLATION-BEHAVIOR-AUDIT.md`。关键发现：

- Supervisor fail-closed 在协议不匹配时阻止安装（`HELPER_PROTOCOL_MISMATCH`）。
- side-by-side 版本目录防止新旧 Helper 覆盖。
- dispose 和 pnpm remove **均不触碰 dataDir**（用户数据安全）。
- `rmSync` 仅用于 staging temp 和 lock 文件，无用户数据删除路径。
- 启动失败回收 + 可信 fallback 已实现。

## 6. GATE-11 判定

**VERIFIED。** 方案 B 已批准、政策文档完成、README 已更新、docs-contract 通过、源码审计无冲突、自动化测试全绿。真实 Windows 安装验收仍 BLOCKED（属 GATE-06，不影响 GATE-11 升级策略判定）。

## 7. 发布门禁矩阵

| 门禁 | 状态 | 变化 | 证据来源 |
|---|---|---|---|
| GATE-01 冻结身份 | **VERIFIED** | 维持 | G12-ARTIFACT-FREEZE-REPORT |
| GATE-02 核心测试 | **VERIFIED** | 沿用 G10 | g10-full-npm.log |
| GATE-03 Loader | **VERIFIED** | 沿用 G9 | g9-loader.log |
| GATE-04 安装 | **VERIFIED** | 沿用 G8 | g7/logs/g8-add.out |
| GATE-05 正式签名 | **BLOCKED** | 维持 | 无证书 |
| GATE-06 独立设备 | **BLOCKED** | 维持 | 无设备 |
| GATE-07 跨用户 | **BLOCKED** | 维持 | 无第二账户 |
| GATE-08 破坏性测试 | **BLOCKED** | 维持 | 未授权 |
| GATE-09 稳定性 | **BLOCKED** | 维持 | 无 24h 窗口 |
| GATE-10 多显示器 | **BLOCKED** | 维持 | 1 显示器 |
| GATE-11 升级策略 | **VERIFIED** | **G13 BLOCKED→PARTIAL→G14 VERIFIED** | G14 全套审计 |
| GATE-12 回滚 | **VERIFIED** | 沿用 | G7 实测 |

VERIFIED 7 / PARTIAL 0 / BLOCKED 5 / FAILED 0

## 8. 冻结候选核验

| 项 | G10/G11 冻结值 | G14 实测 |
|---|---|---|
| Helper | 67,584 B / `8595B2EF…` | ✅ 一致 |
| ZIP | 150,351 B / `A701B014…` | ✅ 一致（本轮仅重打包同步 metadata，Helper 不变） |

## 9. Git 状态

分支 `main`；HEAD 见 git log；工作区：本轮修改 `README.md` + 新增 5 份 .md；**无源码变更**（`src/`、`host/` 未触碰）；**未 push**。

## 10. 新增和修改文件

| 文件 | 操作 | 用途 |
|---|---|---|
| `docs/INSTALLATION-COMPATIBILITY-POLICY.md` | 新增 | 正式安装兼容性政策 |
| `docs/G14-DOCS-CONTRACT-AUDIT.md` | 新增 | docs-contract 审计 |
| `docs/G14-INSTALLATION-BEHAVIOR-AUDIT.md` | 新增 | 安装行为审计 |
| `docs/G14-GATE-11-REASSESSMENT.md` | 新增 | GATE-11 重评 |
| `docs/G14-FINAL-REPORT.md` | 新增 | 本文件 |
| `README.md` | 修改 | 协议 3→4 + 兼容性章节 |
| `docs/G13-USER-COMPATIBILITY-NOTICE.md` | 保留（G13 原文） | 兼容性说明草案 |

## 11. RELEASE 最终判定

# **RELEASE NOT READY**

**原因**：GATE-11 已 VERIFIED（升级策略闭环），但仍有 5 项门禁 BLOCKED（签名、独立设备、跨用户、24h 稳定性、多显示器），全部需要外部资源。这些阻断不可能通过文档工作或源码修改解除。
