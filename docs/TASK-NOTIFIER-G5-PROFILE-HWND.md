# Task Notifier 2.2.0 — G5-E Profile-HWND

- 版本：2.2.0 / G5 continuation
- 日期：2026-11-29（Asia/Shanghai）
- 适用候选：dsh-task-notifier-v2.1-candidate
- 证据范围：host/WindowProbe.cs、host/NotifierHost.cs、HostLink 配置、Profile 相关测试准备。
- 完成状态：`WindowTrustPolicy` 已接入危险入口；`Find()`、`FocusAsync()`、`Host.RaiseOpen()` 在可信 binding tuple 缺失时 fail closed。
- 未完成状态：Node 端和 OS 仍未提供可验证的 profile/session/PID/start-time/user-SID tuple；双 Profile、HWND 复用/销毁/重启现场均未验证。
- 风险：同名唯一窗口不能证明属于原 Profile；不可将 HWND 数值当作身份。
- 复核记录：未启动真实窗口或 Helper；Windows 现场 BLOCKED。

安全链应为 Profile ID -> 已验证 DSH session/client -> OS 进程 PID + creation time + user SID -> HWND owner -> Helper instance -> action receipt。缺任何一环必须拒绝聚焦/导航。

- 纯策略/源码接入：已完成；未伪造 Profile/SID 来源，也未把显式 `targetPid` 视为授权。
- 真实 HWND/SID/Profile/Helper 现场：BLOCKED（按要求未启动 Helper、真实窗口或生产）。
- G5-E = BLOCKED（现场证据缺失）；源码 fail-closed 门槛已落地。
