# G14-INSTALLATION-BEHAVIOR-AUDIT

日期：2026-12-07。只读源码审计现有安装/卸载/数据保留行为。

## A. 旧版本识别

| 检查 | 实现 | 源码位置 | 状态 |
|---|---|---|---|
| 识别 protocol 版本 | ✅ `readState()` 校验 `protocol >= protocolMin` | `hostlink.js:150,239-247` | **VERIFIED** |
| 拒绝不兼容 Helper | ✅ `HELPER_PROTOCOL_MISMATCH` fail-closed | `helper-supervisor.js:232` | **VERIFIED** |
| 检测旧 Helper 进程 | ✅ per-root Local mutex（不同 root 不冲突） | `NotifierHost.cs:708` | **VERIFIED** |
| 阻止组件混用 | ✅ Helper 由 metadata SHA-256 校验 + `PROCESS_IMAGE_MISMATCH` 检查 | `hostlink.js:370` | **VERIFIED** |

## B. 安装行为

| 检查 | 实现 | 源码位置 | 状态 |
|---|---|---|---|
| side-by-side 版本目录 | ✅ `v<version>-<hash16>` | `helper-supervisor.js:259-261` | **VERIFIED** |
| 不覆盖旧组件 | ✅ 新版本安装到独立目录 | 同上 | **VERIFIED** |
| 旧 Helper + 新 Runtime 混用风险 | ✅ fail-closed：`HELPER_PROTOCOL_MISMATCH` 阻止 | `helper-supervisor.js:232` | **VERIFIED** |
| 明确失败提示 | ✅ `SupervisorError` 带 code + reason + diagnostics | `helper-supervisor.js:59-66` | **VERIFIED** |
| 安装后健康检查 | ✅ `ready()` → `readVerifiedState` → `verifyState` | `hostlink.js:376-382` | **VERIFIED** |

## C. 卸载行为

| 检查 | 实现 | 源码位置 | 状态 |
|---|---|---|---|
| 只删程序文件 | ✅ pnpm remove 只删 `node_modules` | pnpm（官方管理器） | **VERIFIED** |
| 保留用户数据 | ✅ Supervisor/HostLink/Runtime dispose 均不删除 dataDir | 源码搜索 `rmSync.*dataDir` → 0 命中 | **VERIFIED** |
| 无递归删用户数据目录路径 | ✅ `rmSync` 仅用于 staging temp 和 lock 文件 | `helper-supervisor.js:255,493` | **VERIFIED** |
| 无卸载失败数据丢失风险 | ✅ dispose 只停 Helper，不删文件 | `hostlink.js` dispose | **VERIFIED** |

## D. 数据保留

| 数据 | 保留路径 | 卸载后 | 源码证据 |
|---|---|---|---|
| Config | DSH profile config | **保留** | ConfigEditor 管理，非插件卸载路径 |
| Journal | `dataDir/actions-v1/` | **保留** | Supervisor `rmSync` 无 dataDir 调用 |
| History | `dataDir/notifications-v2.jsonl` | **保留** | 同上 |
| 日志 | `dataDir/logs/` | **保留** | 同上 |
| 音频缓存 | `host.root/cache/sound/` | 随 Helper root | Helper root = install dir → 随 remove |

## E. 失败恢复

| 检查 | 实现 | 源码位置 | 状态 |
|---|---|---|---|
| 启动失败回收 | ✅ `stopOwnedProcess` → HELPER_PROCESS_UNREAPED | `hostlink.js:393-397` | **VERIFIED** |
| staging 失败清 temp | ✅ finally `rmSync(stageDir)` | `helper-supervisor.js:493` | **VERIFIED** |
| 可信 fallback | ✅ `verifiedFallback` 仅从包内 trusted manifest 选择 | `helper-supervisor.js:509-529` | **VERIFIED** |

## 审计总结

**安装/卸载/数据保留行为与方案 B（全新安装）政策无已知冲突。**

- Supervisor fail-closed 在协议不匹配时阻止安装。
- side-by-side 目录防止新旧 Helper 互相覆盖。
- dispose 和 pnpm remove 均不触碰 dataDir。
- 用户数据跨协议兼容（Journal/Config/History schema 不变）。

**已知不足**（不阻塞 GATE-11 产品政策 VERIFIED，但如实记录）：
- 安装器/管理器无主动"检测旧版本并提示用户卸载"的 UI 流程（需用户手动按说明操作）。
- 卸载后 `ipc/` 目录可能残留（下次启动自动重建，不影响安全）。
'@ | Set-Content docs\G14-INSTALLATION-BEHAVIOR-AUDIT.md -Encoding utf8
Write-Output 'installation behavior audit written'