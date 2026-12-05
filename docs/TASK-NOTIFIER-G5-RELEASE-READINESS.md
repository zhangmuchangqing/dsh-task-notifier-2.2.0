# Task Notifier 2.2.0 — G5 发布准入

- 版本：2.2.0 / G5 continuation
- 日期：2026-11-29（Asia/Shanghai）
- 适用候选：dsh-task-notifier-v2.1-candidate
- 证据范围：当前候选与 g5-20261129。
- 完成状态：发布阻断已列明，未批准发布。
- 未完成状态：独立 Windows、IPC 双向认证、真实 Job Object、Profile-HWND、最终 ZIP/Helper、独立审计和全部文档未闭环。
- 风险：P0/P1 发布阻断仍存在。
- 复核记录：本文件必须由独立审计回报后更新；当前结论 NOT READY。

结论：2.2.0 不可正式发布，不可替换生产 2.0.0。需要独立 Windows 设备和完整证据链。

## 2026-11-30 续接轮次（历史保留）

- **轮次与证据范围**：2026-11-30（Asia/Shanghai）；本轮只读 `test-results/g5-final/**` 当前证据和当前源码指纹。源码 manifest：67 文件，SHA-256 `8CB7E32E2F17A5DF33D283670E86C69553D6938BF105F344A8858A6509D9D66C`；不替代 ZIP/Helper/metadata 或运行时身份。
- **环境等级**：`P` 便携/隔离证据与 `W` 授权真实 Windows 现场分开判定。P 级定向/fixture/静态结果不得关闭 W 级发布门；本轮未获得新的 W 级行为证据。
- **硬阻断**：Windows 专项 37/37 全部 `BLOCKED`；D01–D10、D13–D19 17 项 `BLOCKED`；D11、D12 均 `NOT APPROVED / NOT RUN`。因此发布结论保持 **NOT READY / BLOCKED**。

| G5 段 | 状态 | 发布含义 |
|---|---|---|
| A | `CONDITIONAL / BLOCKED` | 基线可读，但无 Git/最终候选运行身份。 |
| B | `PARTIAL / BLOCKED` | 双向 IPC 认证、SID/DACL、nonce/replay 未闭合。 |
| C | `PARTIAL / BLOCKED` | 真实 Job Object、range、breakaway、崩溃未闭合。 |
| D | `CONDITIONAL / BLOCKED` | 便携 Journal 约束不能替代外部 exactly-once/Windows 故障证据；D11/D12 未批准。 |
| E | `BLOCKED` | Profile-HWND 端到端信任链未闭合。 |
| F | `INCOMPLETE / BLOCKED` | 隔离文件链不等于签名、可复现构建和运行时来源链。 |
| G | `PARTIAL / BLOCKED` | 37 项与 D 项现场未完成。 |
| H | `BLOCKED` | 独立审计/发布门仍未通过。 |

**发布契约**：只有当前候选身份、授权 W 现场、逐项原始证据、恢复记录和独立审计全部闭合，且无未解决 P0/P1，才可改为 READY；本轮不把代理未完成测试或历史便携 PASS 计入发布通过。