# SECURITY-REMEDIATION-REPORT

日期：2026-12-06。只列本轮实际核查到的证据；猜测不计入。

## 已确认并修复

| 项 | 问题 | 修复 | 证据 |
|---|---|---|---|
| 受管进程回退 | 缺 `ctx.subprocess` 时 `HostLink` 默认 `child_process.spawn`，无 Job/range 保障 | win32 下默认 `requireManagedProcess=true`，无受管 launcher 即 fail closed（`MANAGED_PROCESS_REQUIRED`）；仅 `DSH_NOTIFIER_ALLOW_RAW_SPAWN=1` 显式降级 | `src/hostlink.js` 守卫；`test/managed-owner.test.js` 4/4 |
| 动作状态机 | retryable 失败被写成 `result-ready`，阻断合法重试；失败回执可能挂住 drain | 用 `release()` 区分"可证明无副作用"；`markRefused()` 落终态；`onResult()` 对 unknown 直接 ack | `test/mute-retry-journal.test.js` 7/7（含 release 权限/期限/幂等断言） |
| 诊断泄露 | DTO 白名单丢弃 diagnostics（功能缺失），若直接透传则可能泄露安装路径 | `projectDiagnostics()` 仅放行有界代码、版本、计数与 generation；**绝对路径与自由文本一律丢弃** | `test/diagnostics-dto.test.js`（含 hostile 用例断言 `C:\\`、`secret` 不外泄） |
| 未实现承诺 | 原生点击在无可信绑定时静默失败，UI 仍展示可用按钮 | `OpenAvailable` 门控禁用按钮，`RaiseOpen` 守卫与审计事件保留 | `g5-profile-policy` 5/5 |

## 仍然存在（未解决，如实记录）

1. **控制面无对端认证**：协议 3 的 `ctrl/` 是同一用户可写目录，`instance/requestId/nonce` 只是关联标识不是凭据。README 已明确声明，未伪装为已认证。
2. **协议 v4 / Named Pipe 不存在于本候选**（`host/PipeControl.cs` 缺失），因此 Named Pipe DACL/SID/祖先链等能力在本候选上**不可验证**。
3. **Profile-HWND 无可信元组**：`WindowTrustPolicy.IsTrusted(null,null)` 恒 Blocked，属 fail-closed；功能未实现（方案 B 已移除承诺）。
4. **Job Object 现场未验**：受管适配器只接受 `waitForExit()===true`，真实 Job 成员、breakaway、父进程中止未在本机执行。
5. **跨崩溃 exactly-once 未证明**：无外部副作用与本地 Journal 的共同事务；`unknown` 为唯一诚实终态。
6. **无签名/无信任根**：哈希一致只证明文件身份。
7. **D01–D19、跨用户 ACL、物理音频、多屏 DPI、睡眠恢复**：全部未执行（无独立设备/授权）。

## 边界声明

- IPC 根结构校验（reparse/realpath/canonical/allow-list）与 Windows DACL 读回（`acl-verifier.js`）仍在；后者对 `Everyone/Users/Authenticated Users/外来 SID` 写权限 fail closed，但本机只有单用户，**未验证真实的跨用户拒绝**。
