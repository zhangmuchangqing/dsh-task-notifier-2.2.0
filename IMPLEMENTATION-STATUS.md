# Task Notifier 历史实施记录

## 当前发布身份（2026-12-31）

| 对象 | 值 |
|---|---|
| 包 | dsh-task-notifier@2.2.2-rc.1 |
| Helper | 69,632 B，SHA-256 `9810E1033448C3073C00F5B955CDBF97C6C71A6E2A262477366AEB6E81D8A6A0` |
| Native Helper 协议 | 4（Named Pipe） |
| 会话导航协议 | 3 |
| 当前身份依据 | `package.json`、`README.md`、`bin/dsh-notifier-host.metadata.json` 与发布校验清单 |

**下文均为带日期的历史快照，不再描述当前发布字节，也不是当前产物的权威身份。** 历史章节中的 2.1/2.2.0、protocol 3、旧 Helper 哈希和当时未完成的验收项只用于追溯，不得据此判断 2.2.1 的协议或验证状态。

## 历史身份（2026-12-05 G-remediation）

> 本节由 2026-12-05 整改轮加入，记录当时候选的身份；下文所有历史小节（含 2026-11-21 "Final version/run evidence" 与 2026-11-23/24 P1/G2 记录）均为**日期标记的历史证据**，不描述当前字节。

| 对象 | 值 |
|---|---|
| 包 | dsh-task-notifier@2.2.0，protocol 3 |
| Helper（整改后重建） | 56,320 B，SHA-256 `A66C52A2BD8387846A8F628EE356619C57292CC9E9A16D090965918728D13A61` |
| Helper（整改前，test-results/pre-remediation-baseline-7B5F4F74/ 保全） | 56,320 B，`A499408006DCC0A48F05BD176414302A78C573A8F53815B0CF17503AABAD4776` |
| 构建命令 | `pwsh -File scripts/build-host.ps1`（`npm run build:host` 依赖的 powershell.exe 5.1 在本机缺失 Get-FileHash，原始错误已记录） |
| 整改内容 | T01 Mute 重试协作修复；T03 受管 owner fail-closed；T04 diagnostics DTO；T02/T05 方案 B（原生 open 门控）——详见 docs/FINAL-REMEDIATION-REPORT.md |

历史小节中与当前不符的陈述（Helper EA08…/未重编等）保留原文，不回写。

## Scope and authority

This checkpoint replaces the obsolete 2026-11-18 integration TODOs. It describes the independent `dsh-task-notifier-v2.1-candidate` source, whose manifest currently declares 2.2.0. The existing installed plugin and running Helper have not been replaced by this candidate work. No active-profile edits, automatic publication, broad process termination, or deployment are authorized by a candidate test result.

Status terms: **source present** means implemented code was read; **locally checked** means a named command ran against this candidate; **unverified** means no current-version execution evidence is asserted here. Historical 2.0 reports and old UX binaries are not 2.1 acceptance evidence. The integration lead will append the final source fingerprint, Helper hash, command output and environment after integration stabilizes.

## 历史源码契约（非 2.2.1 发布清单）

| Area | Source present | Limits / remaining validation |
|---|---|---|
| Configuration/defaults | Config v2 keeps always/wood, width 380, opacity .97, stack 3, durations 8000/25000/0, history 200. V1 values remain readable without a load-time migration write. | Manifest compatibility is a declared rc.3–<0.3.0 range; public API inspection used installed rc.5. Do not claim all releases were exercised. |
| Events/Approval | Three kinds: chat.completed, chat.failed, task.confirmationRequired. Router owns per-Session approval grace cancellation and Runtime forwards Session Dispose. | The asked audit event is not proof a prompt was presented. No public passive pending-approval API is invented. Live aborted is intentionally not mapped to failure; task-board switches are compatibility fields, not an implemented board producer. |
| Notification/History | Schema 2 adds created and successful-enqueue evidence; Native paint/close observations are distinct facts. History can retain paint after a later terminal disposition. | shown does not mean read. Legacy state semantics remain legacy evidence; old timestamps are not synthesized into verified paint. File limits/locks are not protection against arbitrary same-user writers. |
| Legacy data | Runtime writes notifications-v2.jsonl; notifications.jsonl remains a read-only baseline if the new snapshot is absent. Successful first mutation may copy readable baseline rows into the new file. | Clear writes an empty new snapshot, preserving the original baseline. Old writers must not write schema 2 files. Stale crash locks require verified recovery; no automatic lock stealing. |
| Action/Mute | One ActionAttempts owner correlates instance/card/action/attemptId/deadline; applied ACK gates the recorded result. Transport result retries do not repeat the action. Transient Mute failures may retry at 200/400 ms before deadline, at most two retries. | Unknown commits and permanent refusals must not be blindly retried. Native timeout, late ACK, duplicate click and Runtime disposal need current-version integration evidence. |
| Navigation/Wake | Protocol 3 offer/claim/release/result; unclaimed offers release/expire, claimed requests are not reassigned. app-woken and navigation-submitted are distinct history stages. | openSession submission is not reference.ready or content loading. No CONTENT_LOADED claim. Current relay requires a known live Session; Desktop capability checks are client-side and owner auth alone is not Desktop proof. |
| Config CAS | Path patches with revision/ops/path/value/base, allowlisted leaves, lock-callback comparison of actual raw/inherited snapshots and an editor-keyed HMAC token. Config GET projects known fields and writable status. | This is a content snapshot token, not durable monotonic generation. ABA of identical content is not detected; editor rebuild invalidates old tokens. ConfigEditor can commit before route teardown; commit-unknown requires a fresh read. Expression-owned paths refuse writes. Old full-object save payloads return upgrade-required. |
| Helper Supervisor | Protocol 3 metadata, SHA-256, size/PE/CLR/platform checks, version/hash side-by-side preparation, OS process-image inspection, active pointer and fail-closed trust. Fallback must be authorized by package trust manifest and revalidated. | Hashes do not sign a publisher. Candidate raw-spawn fixtures can bypass production supervision, so they do not establish managed startup or upgrade. No assertion here that every lock/permission/disk-full/interruption/fallback scenario passed. |
| Native UX | Current source includes correlated action results, cooperative focus progress, per-card paint receipts and visible failure feedback. | Current primary-work-area/system-DPI behavior does not establish mixed-DPI, all monitor arrangements, sleep/resume, hidden-window or full Desktop navigation behavior. Native Windows testing must use the current build and its metadata. |
| Audio | wood/semantic are project-generated banks; system requests OS aliases; none is silent. Runtime no longer applies Leap. Compatibility ensureLeapSuccessSound returns empty without accessing files. | No custom-audio import feature. A successful native playback call does not prove audible sound. Leap redistribution/commercial/attribution rights are unconfirmed, so no Leap in pack; original user resource is preserved. See AUDIO-LICENSE.md. |
| Packaging | Manifest allowlist, POSIX glob expansion, package.json inclusion, regular-file checks, production closure/Helper verification, deterministic ZIP staging and independent extraction/byte comparison are present. | Pack/unpack validation is not an official DSH install. Install the extracted directory using official manager in an isolated profile; do not edit profile files. Final install/activation and client evidence must be recorded separately. |
| Storage | Bounded History, redacted JS log rotation, in-memory logging fault indicator; budgeted sweep of stale recognized temporary files in known IPC directories. | Native error-log rotation retains one previous log. Age/count/byte sweeps cover rejected files and older receipts/events. Old Helper version cleanup and provably stale History lock recovery remain deferred. Recent IPC receives a grace window. Directory budgets do not imply all stored bytes are bounded. |

## API and lifecycle guardrails

The Host exports a narrow volatile schema for `filters.mutedSessionIds` using the Schemastery peer supplied by DSH. This preserves the originating Runtime during a Mute edit. The other preferences use the existing path-patch Settings Bridge. Settings routes remain on DSH's authenticated Connection carrier: GET status/history/config and POST clear/test/replay/config-save. Config save accepts only the path-patch contract. Navigation has four POST routes under `/api/task-notifier/navigation/`: poll, claim, release, result, all protocol 3. Request failures remain structured codes; config conflict/readonly/stale-entry/commit-unknown are meaningful outcomes.

Display requires matched Native paint; playback requires its separate played receipt. app-woken only means verified window restoration/foreground; navigation-submitted only means synchronous official selection submission. Unknown commit and submission-unknown are observations of uncertainty, never success aliases. Client drafts survive refusals; refresh/discard must read current config before continuing.

Candidate validation uses its own data, IPC and Supervisor roots. Old Helper, old IPC and old history are not automatically promoted into the new protocol's trust. Candidate schema/DTO changes require all production and test callers to move together. No test may clear a running production root or kill every same-named Helper.

## Validation available at this checkpoint

The docs-only owner changed README.md, IMPLEMENTATION-STATUS.md and test/docs-contract.test.mjs. The document contract tests import real pure constants and mount real route registrars with in-memory callbacks; they compare the README's machine-readable summary to defaults, kinds, history states, protocol ranges, API paths and manifest version. They exercise snapshot-token path updates, stale saves and old-payload refusal without a real DSH profile, native launch, or disk-backed ConfigEditor.

Locally checked: `node --test test/docs-contract.test.mjs` on 2026-11-21 (this candidate): **5 passed, 0 failed**, 341 ms reported by Node. This check is documentation/API consistency only, not evidence that Windows UI, Helper installation, complete tests, packaging or isolated activation passed. No build was performed by the docs task. The package test script is owned by the integration lead; this standalone test must be invoked explicitly or added to the lead's full regression command.

## Final acceptance and rollback gate

Before release, the lead must record: plugin version; source inventory/hash or an actual commit if one exists; Helper version/metadata/SHA-256; Node/.NET/Windows versions; commands, times, pass/fail and sanitized failure evidence. Required evidence includes JS tests, JS/C# contract and adjacent integration tests, native compile, current-native UX, managed Supervisor fault cases, ZIP extraction validation and official isolated installation/activation. Record any missing desktop topology, focus, crash, Runtime restart, upgrade or sleep/resume scenarios as unverified.

Rollback is restricted to verified compatible package/Helper artifacts. Keep original legacy history and preserve candidate schema 2 data separately; an older Helper or writer must not silently reinterpret new protocol/state. Do not restore unknown executable bytes, overwrite a running Helper, reset/clean an unrelated tree, delete the entire IPC/data root, or modify the active profile by hand. Installation to the existing production profile requires separate deployment authorization even after candidate tests pass.

## P1 整改实施记录（2026-11-23，源码已改）

针对发布准入审计的三项 P1，已在不链接生产的工作区实施修复。阶段 G1 完成 JS 侧；阶段 G2 完成 C# 侧、重新编译 Helper、升版 2.2.0 并重新出包。**未安装到生产、未替换生产 2.0.0、未执行真实桌面 D01–D19。**

| 项 | 状态 | 证据 |
|---|---|---|
| P1-3 Runtime 世代栅栏 | 已实施 | `src/runtime.js` 生成 epoch；`src/engine.js` 拒绝早于本世代的动作请求并回 `stale-attempt`；`test/p1-remediation.test.js` |
| P1-3 结算记忆（迟到 ACK） | 已实施 | `src/action-attempts.js` tombstone；`applied-after-settle`；`finalize()` 报告未知结果 |
| P1-2 停机证明 | 已实施 | `src/hostlink.js` 生命周期状态机、`HELPER_EXIT_UNCONFIRMED`、managed `waitForExit` 布尔结果 |
| P1-1 IPC 根信任 | 已实施（结构性） | 新增 `src/ipc-root.js`；IPC 根迁出包目录；**无对端认证**，ACL 仅报告依据 |
| P1-1 Helper 单句柄校验 | 已实施 | `inspectAndHashHelper` 单次 open + 前后 `fstat` |
| P1-1 证据来源 | 已实施 | 回执绑定已验 PID；跨实例事件跳过并保留 |

**判别证据：** 把同一批用例放到整改前的 2.1.0 包（ZIP 解压）上运行，8 项中 **7 项失败**、1 项对照通过；整改后 **14/14 通过**。整包 `npm test` **120/120 通过**，`npm run test:pack` 7/7 通过。

### 阶段 G2：C# 侧与 2.2.0 重新出包（2026-11-24）

| 项 | 状态 | 证据 |
|---|---|---|
| 停机不被积压阻塞 | 已改 | `Pump()` 先用独立预扫描处理 `exit` 控制，再处理队列；正在退出的实例不再等 32 条队列 |
| 未落盘的事实不关卡片 | 已改 | `ActionResult` 仅在 `action-applied` 写成功后关闭卡片；失败进入 `unemitted` 并由 tick 重试，直到期限 |
| IPC 根拒绝重解析 | 已改 | `Program.Main` 逐级检查 `ReparsePoint`，命中即 `root-rejected` 并以退出码 21 结束 |
| PID 复用 | 已改 | `state.kv` 新增 `processStartTime`；JS 把它纳入验证缓存键，同 PID 不同启动时间即视为不同进程 |
| 产物 | 已重建 | Helper **2.2.0** `EA08AB0F4A3923A65503216B40F3566D87BD69F02FD94DFE5CA2321AA9B2F6F0`（54,784 B）；ZIP **30 个文件** `4A0B82E4280F79DEBB9C32055602BE3841F49FA7D331FBA9D49EF72A2132E736` |

**G2 验证：** `npm test` 120/120；`test:pack` 7/7；`engine-native` 4/4；`native-regression` 16/16（新 Helper）；官方 CLI 在独立 `DSH_HOME` 安装 2.2.0 解压目录后，真实 Loader 挂载与 ConfigEditor 静音回归 2/2。

**2.1.0 的 ZIP 仅作整改前基线保留，不得用作交付或安装候选。**

**未完成且不得据此外推：** 未在真实 Windows 上验证 ACL/跨用户隔离（需第二账户，`BLOCKED`）；未做 Named Pipe 等对端认证（协议 v4，未获批准）；未重新编译 Helper；`dist/` 中的 ZIP 仍是**整改前**产物，不得作为交付候选；真实桌面 D01–D19 仍未执行。

## Final version/run evidence

Acceptance ran on 2026-11-21 (Asia/Shanghai), Windows 11 build 26300, Node 24.19.0, .NET Framework 4.8.10008 (Release 534296). The real DSH fixture used the packaged 0.2.2-rc.5 Electron carrier and its Node 24.21.0 runtime.

- Task Notifier 2.1.0. The sorted 60-file source, manifest, and test fingerprint is `bf21c65d72413cf05d2becf70dea57cccdc752b72107b48481740d8b9fc38424` (SHA-256 over path and per-file digest pairs).
- `scripts/build-host.ps1` compiled Helper 2.1.0, protocol 3, AnyCPU, 53,248 bytes. SHA-256 `1632cdc2a476ada1a007c0fb6ce4c18c545b85197831e2cac36e9286116c283c`.
- `npm test` passed 106 checks. `npm run test:pack` passed seven. `npm run test:native` passed 16 native regression, four Engine integration, and ten native UX process checks. The separately compiled WinForms control harness passed 18 checks.
- `scripts/pack.ps1 -OutputDirectory dist` published a verified 29-file ZIP with SHA-256 `f4e8b959dab8db78cba668bd249da81e21fd212363060ce9ac4902d5ff80e339`. Official `dsh plugin --profile notifier-acceptance add link:...` installed the extracted directory in an independent home. Two Electron tests passed, covering the installed Runtime creating isolated IPC and the real Loader and ConfigEditor persisting Mute without remount.
- pnpm warned about ordinary linked-peer resolution. The DSH resolution fixture used the bundled Schemastery peer successfully. The optional CLI schema dump emitted two loose-schema warnings and partial-schema status. Loose object validation intentionally preserves unknown user config fields, and runtime acceptance used actual mounting and writes in fixtures.

Remaining checks require suitable test environments or fault injection. These include interactive Desktop Client target navigation and foreground wake, mixed-monitor DPI, sleep/resume, physical audio, a real locked update and disk-full write. The stock manifest currently authorizes only the shipped candidate hash. Compatible previous releases require explicit trusted release metadata to become eligible for fallback. Old Helper directories and stale history locks remain subject to manual maintenance pending a safe ownership check.
