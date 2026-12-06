# FINAL-REMEDIATION-REPORT

日期：2026-12-06。对象：`dsh-task-notifier-v2.1-candidate`（实际 `dsh-task-notifier@2.2.0`，protocol 3）。

## 结论

| 项 | 判定 |
|---|---|
| 代码整改 | **PARTIAL**（T01/T03/T04/T08 已修并有测试；T02/T05 采用方案 B 移除未实现承诺；T06 身份统一；T07 文档对齐；T09 追溯文档） |
| 产品发布 | **NOT READY**（Loader 两条测试仍不能真实通过；无当前 ZIP 的官方管理器安装证据；无签名；无 Windows 现场） |
| 独立验收 | 见 FINAL-RELEASE-READINESS 与独立复核记录 |

## 缺陷整改总表

| 编号 | 缺陷 | 原始状态 | 修改内容 | 测试结果 | 最终状态 |
|---|---|---|---|---|---|
| T01/T08 | Mute 临时失败重试被 Journal `result-ready` 截断 | 已确认（静态） | `engine.js` 对 `retryable` 结果改走 `journal.release()`（仅当前 owner、deadline 内），第二次仍可进入 writer；`action-journal.js` 新增 `release()` / `markRefused()`；`send()` 允许失败回执跟随 released/unknown；`onResult()` 对 prepared 的失败 ack 落 `refused`、对 unknown 直接 ack | `mute-retry-journal.test.js` 7/7；相关套件 32/32 | **FIXED**（本地 Engine+Journal 真实组合） |
| T02/T05 | Profile-HWND 无可信来源，Native open 恒关闭 | 已确认 | 采用方案 B：新增 `Host.OpenAvailable = ClickToOpen && CanAuthorizeDangerousAction()`，两条渲染路径改为门控；`RaiseOpen` 守卫保留；README 明确"原生点击不提供，设置页历史 openSession 是唯一入口" | `g5-profile-policy` 5/5（新增 1 项门控断言） | **FIXED（方案 B，非功能实现）** |
| T03 | 缺 subprocess owner 时 raw spawn | 已确认 | `runtime.js` 计算 `requireManagedProcess`（win32 且未显式 `DSH_NOTIFIER_ALLOW_RAW_SPAWN=1`）；`hostlink.js` 在 spawn 前 fail closed `MANAGED_PROCESS_REQUIRED` | `managed-owner.test.js` 4/4；`engine-native` 4/4（经受管适配器） | **FIXED** |
| T04 | Runtime diagnostics 被 DTO 丢弃 | 已确认 | `settings-bridge.js` 新增 `projectDiagnostics()` 白名单投影（**丢弃绝对路径**，仅保留有界代码/版本/计数/generation），并接入 status DTO；`client.js` 增加诊断摘要行与 en/zh 词典 | `diagnostics-dto.test.js` 5 项；`settings-api` 13/13 | **FIXED** |
| T06 | Helper 身份记录失配 | 已确认 | 重建 Helper 并重出 ZIP；metadata/provenance 三方一致；IMPLEMENTATION-STATUS 顶部加"当前身份"权威锚点，历史小节保留原文不篡改 | 构建/打包命令与哈希见下 | **FIXED（附不可复现构建事实）** |
| T07 | 文档矛盾 | 已确认 | README 导航段与限制行改为方案 B 事实并恢复 `CONTENT_LOADED` 边界陈述；IMPLEMENTATION-STATUS 增加当前身份节说明历史小节为日期标记证据 | `docs-contract` 5/5 | **FIXED** |
| T08 | hostlink ctrl 历史回归 | 已确认（副本级） | 当前实现本已正确；新增 `ctrl-path-regression.test.js` 锁定"绝不写入 IPC 根"与拒绝路径 | 2 项通过 | **VERIFIED（锁定）** |
| T09 | ORIGINAL 12+3 原文 | NOT FOUND | 产出 `docs/ORIGINAL-REQUIREMENTS-TRACEABILITY.md`，按标签映射证据，不补写原文 | — | **NOT FOUND（如实记录）** |
| Loader | mute-loader / release-loader | SKIP → 可执行但失败 | 用 Electron-as-Node + ASAR 锚点使两条测试**真实执行**；失败发生在 `dsh-app-boot.collectInstallationScopePackages`（EISDIR），需完整 DSH 安装树 | 0/2 FAIL | **BLOCKED（原始错误已记录）** |

## 验证命令与结果

| 命令 | 结果 |
|---|---|
| `node --test test/mute-retry-journal.test.js` | 7/7 pass |
| `npm test`（29 文件） | **176 tests / 174 pass / 0 fail / 2 skipped** |
| `npm run test:pack` | 7/7 |
| `node test/native-regression.mjs` | 17/17 |
| `node test/engine-native.mjs` | 4/4 |
| `node test/native-ux.mjs` | 10/10 |
| `pwsh -File scripts/build-host.ps1` | exit 0，Helper 56,320 B |
| `pwsh -File scripts/pack.ps1` | 32 files，ZIP 140,942 B |
| Loader（Electron-as-Node + ASAR 锚点） | 2 项真实执行、均 FAIL（EISDIR in dsh-app-boot） |

## 未解决问题

1. **Loader 阻塞**：`dsh-app-boot` 安装域枚举需要完整 DSH 安装树；本机只有打包 ASAR（459 MB / 20,564 文件），未复制。
2. **构建不可复现**：同一源码两次 `csc` 编译产出不同字节（`8834F7F3…` → `1FE279E5…`），MVID/PE 时间戳未固定。这是 provenance 的真实缺口。
3. **无签名**：metadata `trust=file-hash-only`，不是发布者身份。
4. **无 Windows 现场**：D01–D19、跨用户 ACL、真实 Job、真实崩溃、物理音频、多屏/DPI 均未执行。
5. **协议 v4 / Named Pipe 未实现**（本候选无 `host/PipeControl.cs`），文件控制面仍无对端认证（README 如实声明）。
6. **exactly-once 跨崩溃**仍未证明（无外部副作用与本地账本的共同事务）。
