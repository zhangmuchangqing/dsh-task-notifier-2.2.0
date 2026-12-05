# Task Notifier 2.2.0 — G5 Final Status Report

- 版本：2.2.0 / G5 continuation
- 日期：2026-11-29（Asia/Shanghai）
- 适用候选：`dsh-task-notifier-v2.1-candidate`
- 证据范围：候选源码、测试、`test-results/g5-20261129`、候选 G5 文档、历史 workspace/docs 清单。候选无 Git 元数据。
- 完成状态：**PARTIAL / BLOCKED；不可发布**。
- 未完成状态：独立 Windows 现场、protocol-3 双向认证、真实 Job Object、Profile-HWND 端到端绑定、签名/可复现构建、全部现场矩阵未闭环。
- 风险：仍存在 P0/P1 发布阻断；便携测试和隔离构建不能替代 Windows 现场。
- 复核记录：round2 独立审计 verdict = **BLOCKED / NOT READY**；当前源码、59/59 回归及 g5-final Provenance 已核对。

## 1. 总体结论

| 项目 | 结论 |
|---|---|
| G5 总体 | **PARTIAL / BLOCKED** |
| G5-A | CONDITIONAL：基线和源码审计材料已形成；无 Git 身份，独立复核已完成但发布证据仍有限 |
| G5-B | PARTIAL / BLOCKED：路径、junction 和 ACK 一致性收紧；双向认证未实现 |
| G5-C | PARTIAL / BLOCKED：managed range 退出接缝收紧；真实 Job Object 未验收 |
| G5-D | CONDITIONAL：Journal claim/token/recovery 便携证据通过；外部副作用 exactly-once 和 Windows 崩溃矩阵未证明 |
| G5-E | BLOCKED：完整 Profile-HWND 信任链未证明 |
| G5-F | CONDITIONAL：隔离构建与 ZIP provenance 闭合通过；来源真实性/签名/可复现构建/运行时真实性未证明 |
| G5-G | PARTIAL：定向便携回归通过；最终全量和现场矩阵未完成 |
| G5-H | BLOCKED：独立审计返回 BLOCKED |
| 未修复 P0/P1 | 有：IPC 双向认证、真实进程范围、Profile-HWND、Provenance 和现场验收 |
| 正式发布 | **否** |
| 替换生产 2.0.0 | **否** |

## 2. 实际完成情况

### 代码和测试

已实际读回并验证的整改包括：

- `src/action-journal.js`：磁盘 fresh read、claim owner/token、revision 更新、token fencing、recover 失败抛出。
- `src/engine.js`：唯一 Journal recovery、recovery error fail-closed、claim token 传递到 started/result/applied/unknown。
- `src/runtime.js`：移除重复 recovery 调用，避免先吞掉恢复失败再由 Engine 使用第二视图。
- `src/ipc-root.js`：对现存组件补充 `realpathSync.native` 与请求路径比较，覆盖 junction 在 Node 中表现为普通目录的情况。
- `src/managed-process.js`：拒绝不完整 provider handle；direct completion 不替代 managed range；只接受 `waitForExit() === true`。
- `src/hostlink.js`：managed range 退出确认和完整事件字段 ACK 比较。

实际测试证据：

- Journal 原有：9/9 PASS。
- Journal ownership：4/4 PASS。
- Journal/Engine/lifecycle/P1 定向：35/35 PASS；新增 Journal boundary、lifecycle-final、Profile policy、History 和 ACK 测试已合入最终 59/59 组合。
- History/boundary：13/13 PASS。
- HostLink 定向：19/19 PASS。
- 基线全套：132 PASS、1 FAIL、1 SKIP；失败是整改前 junction 漏检基线。
- 最终便携组合：59/59 PASS，使用 `node --test --test-isolation=none`；普通 `node --test` 因测试 runner pipe child spawn 返回 `EPERM`，未将其计为产品失败。
- 打包测试：存在 junction 漏检与 PowerShell 子进程 `EPERM` 记录；不计为打包通过。

### 文档

候选 `docs/` 已包含本轮要求的 16 份 G5 文档：

1. `TASK-NOTIFIER-G5-A-AUDIT.md`
2. `TASK-NOTIFIER-G5-A-BASELINE.md`
3. `TASK-NOTIFIER-G5-IPC-SECURITY.md`
4. `TASK-NOTIFIER-G5-PROCESS-LIFECYCLE.md`
5. `TASK-NOTIFIER-G5-JOURNAL-LEDGER.md`
6. `TASK-NOTIFIER-G5-PROFILE-HWND.md`
7. `TASK-NOTIFIER-G5-PROVENANCE.md`
8. `TASK-NOTIFIER-G5-TEST-MATRIX.md`
9. `TASK-NOTIFIER-G5-WINDOWS-ACCEPTANCE.md`
10. `TASK-NOTIFIER-G5-FAULT-INJECTION.md`
11. `TASK-NOTIFIER-G5-REGRESSION.md`
12. `TASK-NOTIFIER-G5-INDEPENDENT-AUDIT.md`
13. `TASK-NOTIFIER-G5-RELEASE-READINESS.md`
14. `TASK-NOTIFIER-G5-REMEDIATION-LOG.md`
15. `TASK-NOTIFIER-G5-RISK-REGISTER.md`
16. `TASK-NOTIFIER-G5-FINAL-REPORT.md`

### 产物和 Git

已在 test-results/g5-final/provenance 隔离生成 Helper、metadata、ZIP 和 SBOM，并验证 31 entries、Helper→metadata→ZIP→源码 provenance 闭合；最终 ZIP SHA 为 `16A2AD8C53A25F4B1DB48CEAD882DAE847A453BB84AF8FEC53D74908839872FF`，Helper SHA 为 `F34A7AE2B27C3CFFCD6D1025C7FCF3DC7BC6091297B776C0A2A370593E123315`，metadata SHA 为 `8A07B3305077E09958A2BE1E9ECBE2EA592731262F313203ECADD2CA91344D96`。根 `bin` 与 `dist` 未覆盖；签名和依赖锁文件仍缺失。候选目录没有 `.git`，所以 branch、HEAD、origin/main、clean diff 和 commit provenance 均不可提供。本轮没有 commit、push、安装或发布。

## 3. 风险与阻断

| 风险 | 等级 | 当前证据 | 修复/测试 | 剩余解除条件 |
|---|---|---|---|---|
| J-01/J-02/J-03 | P1 | J-02 重复 started 与 J-03 recovery 写失败已隔离复现；J-01 reserve 竞争已观察 | claim/token/recovery 定向通过 | 独立复核、更多故障注入和 Windows 崩溃证据 |
| IPC-AUTH | P0 | protocol-3 可写 KV，无写者/SID 认证 | 路径与 ACK 一致性测试通过 | Named Pipe/ACL/SID/nonce/replay 的实现和现场负向测试 |
| PROCESS-RANGE | P0 | direct child 退出不等于 range 退出 | managed-range 定向通过 | 独立 Windows Job 成员、breakaway、crash 现场 |
| PROFILE-HWND | P1 | 同名唯一窗口不证明 Profile 归属 | 代码边界已审计，现场未测 | PID/creation-time/SID/Profile/Helper 链及双 Profile 现场 |
| PROVENANCE | P1 | 历史旧包文件 hash 可核验 | 新产物未构建 | 冻结 source snapshot、独立构建、签名/来源和运行时关联 |
| HISTORY-TAIL | P1 | 截断尾保全测试通过；旧冲突 quarantine 断言与安全目标冲突 | 未修改旧断言 | 明确新契约后增加不覆盖副本的测试并独立复核 |
| WINDOWS-G5 | P0 | 37 项 Windows 专项均 BLOCKED | 未伪造现场结果 | 独立设备、隔离环境、完整原始证据 |
| D01-D19 | P0/P1 | 17 BLOCKED，D11/D12 NOT RUN | 未执行危险注入 | 独立批准、隔离磁盘/Helper 和回滚证据 |

## 4. 测试统计

状态严格分开：

- PASS：本轮已实际通过的便携定向测试，见上文日志。
- FAIL：基线 junction 漏检；打包筛选中 PowerShell 子进程创建被 `EPERM` 拒绝并保留失败记录。
- BLOCKED：37 项 Windows 专项、D01-D10、D13-D19、真实 ACL/SID、Job Object、HWND/Profile、真实 Helper/native/UI。
- NOT RUN：D11、D12；正式根产物构建/打包；真实生产相关操作。
- INCONCLUSIVE：PTY 历史故障是否修复、完整 provenance 和外部 exactly-once。

不同命令存在重叠，不把各组数字相加为唯一总数。

## 5. 独立审计

独立审计读取了最终源码、基线原件、测试原始输出和 G5 文档，专门检查 claim 权属、错误路径、ACK 绑定、managed range、C# 构建和历史证据继承。其最终结论为 **BLOCKED**：便携测试和隔离构建通过，但现场安全能力、运行时信任链和正式发布条件未完成。

## 6. 发布准入

2.2.0 当前不能正式发布，也不能替换生产 2.0.0。独立审计结论为 BLOCKED。仍需要独立 Windows 设备或等效受授权现场条件，且必须先完成：

1. Journal 最终独立复核和故障矩阵。
2. IPC 双向认证或明确接受 protocol-3 威胁边界并取得批准；当前要求仍未满足。
3. 真实 Job Object 进程树、breakaway、崩溃与多实例验证。
4. Profile-HWND 端到端绑定和复用/销毁/重启验证。
5. 新源码快照到 Helper、metadata、ZIP 的隔离构建和身份核验。
6. 37 项 Windows 专项与 D01-D19 的逐项原始证据。
7. G5-H 独立 PASS 或 CONDITIONAL PASS，且不得存在未解决 P0/P1。

**本次未做（及原因）：** 未安装候选、未访问生产 IPC/数据、未执行 D11/D12、未覆盖根 bin/dist、未提交推送、未完成独立 Windows 和最终发布身份链；现场条件与最终工具连接不足。

**默认决策（可逆取舍）及依据：** 保留旧产物和失败记录，按当前源码与真实测试证据推进；旧 hash、历史 PASS、静态设计和便携 fixture 均不替代当前发布身份或 Windows 现场验收。

## 2026-11-30 续接轮次（历史保留）

- **轮次/证据范围**：2026-11-30（Asia/Shanghai）；本轮使用 `test-results/g5-final/**` 当前可读证据及当前源码清单指纹。环境基线：Node v24.19.0、PowerShell 5.1.26100.9818、`NO_GIT_METADATA`、fileCount 80；源码 manifest：67 文件，SHA-256 `8CB7E32E2F17A5DF33D283670E86C69553D6938BF105F344A8858A6509D9D66C`。该指纹不替代 ZIP/Helper/metadata/运行时映像身份。
- **环境等级分开**：`P`=便携/隔离源码与 fixture 证据；`W`=授权独占真实 Windows/DSH/桌面/账户/ACL/进程/硬件证据。P 级历史或本轮材料不升级 W 级状态。本轮没有代理未完成测试可计为 PASS。
- **现场计数锁定**：Windows 专项 37/37 全部 `BLOCKED`；D01–D10、D13–D19 为 17 项 `BLOCKED`；D11、D12 均 `NOT APPROVED / NOT RUN`。这 56 条是独立记录，不与便携数字相加，不改写成现场通过率。

| G5 段 | 2026-11-30 状态 | 阻断与下一门槛 |
|---|---|---|
| G5-A | `CONDITIONAL / BLOCKED` | 基线与指纹可复核；无 Git/最终候选运行身份。 |
| G5-B | `PARTIAL / BLOCKED` | protocol-3 双向认证、SID/DACL、nonce/replay 和 Windows 负向证据未闭合。 |
| G5-C | `PARTIAL / BLOCKED` | 真实 Job Object/range/breakaway/崩溃与多实例未闭合。 |
| G5-D | `CONDITIONAL / BLOCKED` | 便携 Journal 约束可辅助；外部 exactly-once、A–J 故障矩阵未证明；D11/D12 未批准。 |
| G5-E | `BLOCKED` | Profile-HWND 端到端绑定及复用/销毁/重启未验证。 |
| G5-F | `INCOMPLETE / BLOCKED` | 隔离文件闭合材料存在；来源真实性、签名、可复现构建、运行时映射未证明。 |
| G5-G | `PARTIAL / BLOCKED` | 便携定向回归材料与现场矩阵分开；37 项及 D 项现场未执行。 |
| G5-H | `BLOCKED` | 当前轮次仅完成文档/证据核对，独立行为审计门未通过。 |

**本轮结论**：保持 `PARTIAL / BLOCKED`、`NOT READY`；不可正式发布，不可替换生产 2.0.0。

## 2026-11-30 round2 final evidence

- 当前源码指纹：`8CB7E32E2F17A5DF33D283670E86C69553D6938BF105F344A8858A6509D9D66C`，文件清单见 `test-results/g5-final/final-source-fingerprint.tsv`。
- 最终便携回归：`test-results/g5-final/final-regression-round2.log`，59/59 PASS，JS syntax 0 failures。
- 最终隔离构建：`test-results/g5-final/provenance/g5-final-result.json`，ZIP 31 entries，ZIP SHA `16A2AD8C53A25F4B1DB48CEAD882DAE847A453BB84AF8FEC53D74908839872FF`，Helper SHA `F34A7AE2B27C3CFFCD6D1025C7FCF3DC7BC6091297B776C0A2A370593E123315`，metadata SHA `8A07B3305077E09958A2BE1E9ECBE2EA592731262F313203ECADD2CA91344D96`。
- round2 独立审计：等待独立 verifier；在其返回前 G5-H = INCONCLUSIVE，发布仍 BLOCKED。
