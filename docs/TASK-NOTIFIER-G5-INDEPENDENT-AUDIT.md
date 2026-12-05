# Task Notifier 2.2.0 — G5-H 独立审计

- 版本：2.2.0 / G5 continuation
- 日期：2026-11-29（Asia/Shanghai）
- 适用候选：dsh-task-notifier-v2.1-candidate
- 证据范围：最终源码指纹 `8CB7E32E2F17A5DF33D283670E86C69553D6938BF105F344A8858A6509D9D66C`、69 文件清单、45/45 JS 语法、59/59 便携回归、g5-final Provenance 产物和全部 G5 文档。
- 完成状态：round2 独立只读核验已完成；便携逻辑、Profile fail-closed、Journal 边界、managed adapter 和隔离 ZIP 闭合通过。
- 未完成状态：Windows 现场、双向 IPC 认证、真实 Job Object、Profile-HWND 端到端、签名/可复现构建/运行时映像映射及 D01-D19/37 专项仍未完成。
- 风险：Windows、IPC、进程范围、Profile 和供应链信任阻断仍为 P0/P1。
- 复核记录：round2 独立 verdict = **BLOCKED / NOT READY**；当前 59/59 与冻结指纹匹配。

独立者必须分别报告 Spec、Standards、覆盖与缺口，列实际读过的文件和执行命令；任一轴 FAIL 即阻断发布。

## 2026-11-30 续接轮次（历史保留）

- **审计轮次与范围**：2026-11-30（Asia/Shanghai）；本附录记录文档/证据范围核对，不冒充新的未参与实施者行为测试。范围为 `test-results/g5-final/**` 当前可读基线、canonical 37/D 矩阵、当前候选 G5 文档，以及当前源码 manifest（67 文件，SHA-256 `8CB7E32E2F17A5DF33D283670E86C69553D6938BF105F344A8858A6509D9D66C`）。
- **环境等级分开**：`P` 便携/隔离层的历史材料与源码审查只能支持局部逻辑观察；`W` 授权真实 Windows 层需要独立设备、DSH/桌面、SID/DACL、Job、HWND、硬件和系统事件原始证据。P 不替代 W。
- **Spec 轴**：`BLOCKED`。37 项 Windows 专项全部 `BLOCKED`；D01–D10、D13–D19 仍 `BLOCKED`；D11/D12 均 `NOT APPROVED / NOT RUN`。没有当前候选 W 级原始证据证明需求在真实入口成立。
- **Standards 轴**：`INCONCLUSIVE / BLOCKED`。文档契约要求区分候选身份、便携与现场环境，并保留历史；当前源码无 Git 元数据，且源码指纹不等于签名/运行映射。未执行新的独立构建、安装、Loader、Job、ACL 或故障注入。
- **覆盖与缺口**：未宣称代理未完成测试 PASS；未获得新的 Windows 现场、双向 IPC 认证、真实 Job Object、Profile-HWND、D11/D12 或 A–J 证据。G5-A `CONDITIONAL/BLOCKED`、B `PARTIAL/BLOCKED`、C `PARTIAL/BLOCKED`、D `CONDITIONAL/BLOCKED`、E `BLOCKED`、F `INCOMPLETE/BLOCKED`、G `PARTIAL/BLOCKED`、H `BLOCKED`。

**独立审计契约**：本附录的 `BLOCKED`/`INCONCLUSIVE` 结论只能由新的、可复核的 W 级原始证据和未参与实施者审计解除；历史便携 PASS、静态材料、代理转述和文档写入均不构成独立行为 PASS。