# Task Notifier 2.2.0 — G5 风险登记

- 版本：2.2.0 / G5 continuation
- 日期：2026-11-29（Asia/Shanghai）
- 适用候选：dsh-task-notifier-v2.1-candidate
- 证据范围：当前候选源码、历史审计、g5-20261129。
- 完成状态：高风险与阻断项登记完成。
- 未完成状态：最终 reviewer 复核和 Windows 现场结果为空。
- 风险：见下表；静态风险不描述为已动态漏洞。
- 复核记录：最终独立审计后更新。

| ID | 等级 | 当前判断 | 解除条件 |
|---|---|---|---|
| J-01/J-02/J-03 | P1 | 原风险已复现；claim/recovery便携验证通过 | 独立复核及崩溃矩阵 |
| IPC-AUTH | P0 | protocol-3无双向认证 | Pipe/ACL/SID/重放负向现场证据 |
| PROCESS-RANGE | P0 | adapter约束已测，真实Job未测 | 独立Windows Job现场 |
| PROFILE-HWND | P1 | 缺可信端到端绑定 | 双Profile/HWND复用现场 |
| PROVENANCE | P1 | file-hash-only | 冻结构建、签名/来源链 |
| HISTORY-TAIL | P1 | 保全路径已测，冲突旧契约待决定 | 新契约测试与独立复核 |
| ENV-PTY | 环境 | PTY历史故障未证明修复 | 重新获得可复核PTY证据或保持替代边界 |

## 2026-11-30 续接轮次（历史保留）

- **证据范围**：`test-results/g5-final/**` 当前可读证据与当前源码 manifest；当前 manifest 为 67 文件、SHA-256 `8CB7E32E2F17A5DF33D283670E86C69553D6938BF105F344A8858A6509D9D66C`。`environment-baseline.json` 记录 Node v24.19.0、PowerShell 5.1.26100.9818、`NO_GIT_METADATA`、fileCount 80。
- **环境等级**：风险按 `P`（便携/隔离）与 `W`（授权真实 Windows）分开。P 级源码/fixture/文件证据只能降低局部逻辑不确定性；W 级 ACL、SID、Job、HWND、硬件、DSH/Loader 和故障风险仍需现场证据。
- **状态锁定**：37 项 Windows 专项全部 `BLOCKED`；D11/D12 均 `NOT APPROVED / NOT RUN`；本轮没有代理未完成测试 PASS 可用于关闭风险。

| 风险/门 | 2026-11-30 状态 | 直接阻断 | 解除所需证据 |
|---|---|---|---|
| WINDOWS-37 | `P0 / BLOCKED` | 37 项现场均无授权设备、SID/DACL、进程/系统/硬件原始证据。 | 37 个独立 ID 的当前候选 W 级证据与恢复核验。 |
| D11 | `P1 / NOT APPROVED / NOT RUN` | 无独立批准，不得锁定/切换 Helper。 | D11 单独批准、可信旧/新样本、锁定升级和恢复前后 hash。 |
| D12 | `P1 / NOT APPROVED / NOT RUN` | 无独立批准，不得制造磁盘空间耗尽。 | D12 单独批准、独立配额卷、有限占用、逐类写失败和恢复证据。 |
| PORTABLE-WINDOWS-GAP | `P0 / OPEN` | 便携/隔离证据不能证明真实 Windows。 | 授权物理 Windows、DSH/桌面、账户/ACL、Job、硬件和系统事件证据。 |
| G5-H | `P0 / BLOCKED` | 无未参与实施者的完整 W 级审计闭环。 | 独立审计按 Spec/Standards/覆盖与缺口复核当前候选和原始证据。 |

**风险契约**：风险状态只可由对应证据解除；静态推断、历史结果、代理转述和缺失测试不得降级为已关闭。