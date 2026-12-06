# 产品门禁重评（Loader 解除后）

日期：2026-12-06。本文件只更新门禁判定；细节见 `LOADER-FINAL-VERIFICATION-REPORT.md` 等。

| 项 | 状态 | 依据 |
|---|---|---|
| **CODE STATUS** | **PARTIAL** | T01/T03/T04/T08 已修并有针对性测试；T02/T05 采用方案 B 移除未实现承诺（功能本身未实现）。无生产代码缺陷遗留于已覆盖范围，但协议 v4/Peer 认证不在本候选。 |
| **LOADER STATUS** | **VERIFIED** | 两项 Loader 测试在真实 DSH Loader（ASAR 安装域、Electron-as-Node）下真实执行并 2/2 通过，连续两轮可重复；使用当前 ZIP（`A6906004…`）解包内容。 |
| **INSTALLATION STATUS** | **PARTIAL / BLOCKED** | 已完成"ZIP 解包到隔离 profile + 真实 Loader 挂载 + 真实 ConfigEditor Mute 持久化"。**未**执行官方 `dsh plugin` 管理器安装/激活；未验证卸载、重装、升级、回滚。 |
| **SECURITY STATUS** | **PARTIAL（含已知边界）** | 受管进程 fail-closed 已实施并测试；诊断投影不泄露路径；ACL fail-closed 单测通过。仍未解决：控制面无对端认证、无签名、构建不可复现、exactly-once 跨崩溃未证明、跨用户/C2 现场未验。 |
| **WINDOWS ACCEPTANCE STATUS** | **BLOCKED** | D01–D19、跨用户 ACL、真实 Job、物理音频、多屏 DPI、睡眠恢复均未执行（无独立设备/授权）。 |
| **RELEASE STATUS** | **NOT READY** | 见下。 |

## 为什么 Loader VERIFIED 仍不足以发布

1. 官方安装器路径（`dsh plugin add`）未验证 —— 当前是等价夹具，不是产品安装路径。
2. 无代码签名与信任根；哈希一致只证明文件身份。
3. 协议 3 控制面无对端认证（README 已如实声明），协议 v4 不在本候选。
4. 构建不可复现（同源码多次编译哈希不同），provenance 无法覆盖"可重建"。
5. D01–D19 现场验收 0 项通过。
6. exactly-once 仅有 at-most-once 初始化 + unknown 语义，无外部副作用与账本的共同事务。

## 门禁通过率

- 13 项发布门禁中：**PASS 5**（Mute、Diagnostics、hostlink、回归、Loader）、**PARTIAL 4**（Helper、subprocess、Navigation、独立审计）、**FAILED 3**（原始需求可追溯性、安装、安全）、**N/A→承诺移除 1**（Profile-HWND 原生能力）。
- 结论：**NOT READY**。
