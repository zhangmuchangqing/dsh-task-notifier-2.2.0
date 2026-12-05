# Task Notifier 2.2.0 — G5 故障注入与 D11/D12 独立验收记录

- 版本：2.2.0 / G5 continuation。
- 日期：2026-11-29（Asia/Shanghai）。
- 适用候选：dsh-task-notifier-v2.1-candidate。
- 完成状态：现场故障注入未执行；D11/D12 为 NOT RUN / NOT APPROVED，A–J 为 BLOCKED。
- 未完成状态：真实 Windows 故障、断电、磁盘和 Helper 现场证据未采集。
- 风险：不得把计划、模拟或便携测试写成现场 PASS。
- 复核记录：本轮文档写入后由主线程读回；原始来源保留如下。

- 版本/日期：候选 2.2.0、protocol 3、Windows；2026-11-29（Asia/Shanghai）。
- 范围：D11 Helper 锁定升级、D12 磁盘空间不足，以及 G5-D 新增 crash-point A–J 计划记录。D11/D12 继承 `workspace/docs/TASK-NOTIFIER-G3-D-WINDOWS-TEST-PLAN.md:73-95` 的原始目的/恢复/停止条件；D11/D12 也见 `workspace/docs/TASK-NOTIFIER-G3-D-ACCEPTANCE-MATRIX.md:17-18` 与 `workspace/docs/TASK-NOTIFIER-G5-TEST-MATRIX.md:108-128`。A–J 不属于旧37项或D01–D19，不能并入56条现场历史记录。
- 证据范围：本轮只写候选内验收模板；未执行Helper、DSH/Loader、构建、D11/D12或任何故障注入；未重新核验候选ZIP/Helper/metadata SHA。现场执行必须另填实际候选身份、run-id、OS/账户/卷/路径和证据SHA。
- 当前状态：D11、D12 均 `NOT RUN / NOT APPROVED`；A–J 均 `BLOCKED`（无批准独立故障环境且G5-D未实施）。任何自动化/单测只能做局部辅助，不改变这些现场状态。
- 禁止边界：不触生产Helper、生产Profile、生产卷、系统/宿主卷、未知进程/锁或真实用户数据；不循环填盘、不强杀同名进程、不删除未知锁或原始/quarantine文件；故障注入每次只做一个停止点，并由恢复负责人确认归属和可回退。

## 统一故障证据字段

每行实际执行时必须保存：候选ZIP/Helper/metadata SHA与长度；run-id、日期时区、Windows edition/build/架构；设备/授权编号、账户SID与权限；独立Profile/DSH_HOME/userData/Helper/IPC/data/evidence canonical路径；卷GUID/配额/余量（D12）；目标PID/父PID/start time/image/hash/Job；注入前磁盘/内存/文件/ACL快照；精确停止点与操作日志；重启后Journal/History/Helper/Config/queue状态；不可逆副作用计数；原始日志/系统事件/截图/文件hash；恢复动作及见证人。

`PASS` 只在符合单项批准与隔离前置的真实现场由原始证据证明；`FAIL`需真实复现；缺设备/授权为`BLOCKED`；条件已齐但尚未开始为`NOT RUN`；证据不足为`INCONCLUSIVE`。本轮所有实际/证据栏均未采集。

## A. D11/D12 独立批准记录

| ID | 需求 | 目标 | 前置 | 步骤（只在批准隔离根） | 预期 | 实际 | 证据 | 状态 | 阻断 |
|---|---|---|---|---|---|---|---|---|---|
| D11 | Helper锁定升级：被占用测试Helper不被覆盖/误切换，不采用不可信fallback，原状态可核 | 验证更新器在owned Helper占用/锁定时fail-closed并可恢复 | 用户对D11单独明确批准；独立物理Windows；TaskNotifierTest账户/测试Profile；独立Helper/version root；可信当前与兼容旧样本；恢复负责人；生产路径排除 | 1) 登记root canonical/卷/授权；2) 启动唯一run-id候选Helper并核PID/start/image/hash/metadata；3) 由受控隔离流程保持映像占用；4) 在测试版本根尝试更新/切换到已核验目标；5) 记录拒绝/指针/旧新hash；6) 结束owned进程并确认退出，再只用已核验备份恢复并复核 | 被占用映像不覆盖；活动指针不误切；不可信fallback拒绝；错误可观察；原状态/字节保全；无兼容可信旧样本时不得宣称回退成功 | 未执行；无D11批准或现场操作 | 待填单独批准、PID/start、旧/新hash、active pointer、错误日志、恢复前后清单 | **NOT RUN / NOT APPROVED** | D11未获独立批准；本轮无设备；禁止生产Helper/目录/Profile |
| D12 | 磁盘空间不足：EXE、日志、History、queue、配置、临时写失败安全且可恢复 | 验证有界余量下所有写失败无半写/假成功/无界重试并保留有效数据 | 用户对D12单独明确批准（不继承D11）；独立物理Windows；专用卷/配额容器（非系统/宿主/生产/共享）；记录卷GUID、配额、canonical根、恢复人；有界合成占用；证据卷不在被耗尽卷 | 1) 记录卷/余量/前置hash；2) 仅创建本run可归属有界占用，逐类触发EXE、日志、History、queue、Config、temp写失败；3) 每类保存错误/临时文件/最终文件/hash/重试次数；4) 停止写入，释放仅本run占用；5) 复采余量与所有状态并按备份恢复 | 明确失败；无半写、损坏替换、假成功、无界重试；既有有效数据留存；释放本run占用后hash/Journal/History/Queue/Config恢复可核；不影响OS/宿主/其他数据 | 未执行；无D12批准、卷或余量证据 | 待填批准、卷GUID/配额/余量、每类写入结果、hash、重试计数、恢复快照 | **NOT RUN / NOT APPROVED** | D12未获独立批准；严禁循环填盘和系统/宿主/生产卷 |

D11 与 D12 批准完全互斥：任一批准不覆盖另一项；缺批准时不创建测试占用、不锁定Helper、不切换指针、不运行故障注入。

## B. G5-D 新增 crash-point A–J（10条新增计划记录，不属于旧56）

| ID | 需求 | 目标 | 前置 | 步骤（仅获准独立故障环境） | 预期 | 实际 | 证据 | 状态 | 阻断 |
|---|---|---|---|---|---|---|---|---|---|
| A | Action持久化前停止 | 请求丢失时不假报成功/不产生执行 | G5-D实施；唯一合成action；可观测调用方与副作用计数器；单点故障批准 | 在prepare/持久化前精确停止；重启并读回调用方、Journal、History | 不产生业务执行；请求丢失/未决状态明确；不报成功 | 未执行 | 待填停止点、前后Journal/History、计数、重启日志 | BLOCKED | G5-D未实施；无授权故障环境 |
| B | 已持久化、开始执行前停止 | 防止恢复误执行旧授权 | 同A，另需可区分prepared/started | 在prepared落盘后、worker开始前停止；重启恢复 | 明确拒绝或按批准策略重试；不得无授权误执行 | 未执行 | 待填prepared记录、worker观察、恢复决策/hash | BLOCKED | 缺实施/设备/授权 |
| C | 执行期间停止 | 外部结果未知时诚实unknown | 可观察worker和副作用；故障批准；隔离外部fixture | worker执行窗口停止；重启并核外部fixture/Journal/History | 外部未知→unknown；不盲目重放 | 未执行 | 待填worker/PID、外部fixture、unknown记录 | BLOCKED | 缺故障驱动与外部幂等观察 |
| D | 副作用产生、resultAt前停止 | 无幂等/查询时不伪造确定结果 | 隔离可计数副作用fixture；禁止生产动作 | 在副作用后、resultAt前停止；重启核副作用与状态 | unknown或明确受限语义；副作用不重复，限制写清 | 未执行 | 待填副作用计数、停止点、重启记录 | BLOCKED | 缺真实副作用隔离与批准 |
| E | resultAt后、appliedAt前停止 | ACK/Journal协调不得二次执行 | 可读result-ready/applied状态；独立action | 在resultAt后停止；重启协调并释放重复ACK | 不产生第二次业务副作用；事实可对账 | 未执行 | 待填result/applied记录、ACK、计数 | BLOCKED | 缺G5-D实施与故障环境 |
| F | appliedAt后、最终确认前停止 | 重复消息不得新副作用 | 可重放合成ACK；隔离副作用计数器 | 在applied后停止；重启发送重复/迟到消息 | 终态可对账；重复消息0新增副作用 | 未执行 | 待填ACK序列、Journal/History、计数 | BLOCKED | 缺实施/现场授权 |
| G | Ledger写入中停止 | 原子替换/临时文件/解析安全 | IO故障驱动批准；仅合成Journal/quarantine | 在临时写/rename边界停止；重启读取目录 | 不吞有效记录、不伪造结果；坏/临时状态诊断可见 | 未执行 | 待填目录bytes、tmp/final、解析和恢复日志 | BLOCKED | 缺IO故障驱动和设备 |
| H | 磁盘空间不足停止 | 所有失败可见且数据留存 | 独立配额卷与D12批准边界；一次性有界占用 | 在Ledger/History写入边界触发有限空间失败；释放本run占用 | 无半写/假成功/无界重试；既有数据留存 | 未执行 | 待填卷GUID/余量、写错误、hash、恢复 | BLOCKED | D12未批准；禁止系统/宿主卷 |
| I | Ledger数据损坏 | 降级可见且原bytes/hash保全 | 合成坏记录/quarantine；损坏注入批准 | 注入一条损坏记录并重启；读取邻居/重写前保全 | 原bytes/hash保全；有效邻居可读；不假报恢复 | 未执行 | 待填原件/quarantine/hash/诊断 | BLOCKED | 缺故障注入批准 |
| J | 同Action重复投递/重放 | 一个幂等身份最多一次副作用；attempt区分 | 可计数隔离副作用；明确旧/新attempt身份 | 重复发送同attempt，再发送新attempt；重启/迟到顺序 | 同attempt最多一次；新attempt显式独立；结果不串线 | 未执行 | 待填请求/attempt/ACK序列、计数、Journal | BLOCKED | 缺G5-D实施/真实隔离执行 |

## C. 安全门、自动化与完成状态

- D11/D12 的原始操作、预期、恢复和停止条件保留于 `workspace/docs/TASK-NOTIFIER-G3-D-WINDOWS-TEST-PLAN.md:73-95`；本文件只在候选内提供本轮记录模板，不扩大授权。
- `npm test`、`npm run test:pack`、native/Loader/构建结果即使将来通过，也只能作为自动化关联；不覆盖D11/D12的锁定/磁盘现场或A–J的真实故障语义。主线程已报告普通Node test runner的pipe spawn受EPERM影响，并用`--test-isolation=none`单独验证action-journal 9/9；本文件不重新运行或预言完整suite。
- 完成前置：独立设备/账户/卷/恢复责任、候选SHA复核、逐项授权、可归属进程/文件、证据落盘和停止条件全部满足。任一未知归属、生产路径、候选变化、恢复失败、假成功或数据损坏立即停止并保全原件。
- 本轮未完成：D11、D12及A–J全部现场执行；未运行Helper/DSH/Loader/native、未构建/打包、未做生产或Git写；风险仍包括协议3无Peer认证、file-hash-only不等于签名/运行身份、跨崩溃exactly-once未证明。

## 2026-11-30 续接轮次（历史保留）

- **轮次/证据范围**：2026-11-30（Asia/Shanghai）；仅引用 `test-results/g5-final/**` 当前可读基线和当前源码清单指纹。环境基线记录 Node v24.19.0、PowerShell 5.1.26100.9818、`NO_GIT_METADATA`、`fileCount=80`；当前源码 manifest 为 67 文件、SHA-256 `8CB7E32E2F17A5DF33D283670E86C69553D6938BF105F344A8858A6509D9D66C`。
- **环境等级分开**：`P` 便携/隔离层只能证明代码/fixture/文件级行为；`W` 真实 Windows 故障层需要独占设备、账户、卷、Helper/DSH 归属、恢复责任和单项批准。P 证据不升级 W 状态。
- **D11/D12**：两项继续明确为 **`NOT APPROVED / NOT RUN`**，互不继承批准；未批准时不锁定 Helper、不切换指针、不创建配额占用、不运行故障注入。
- **A–J**：G5-D 新增 crash-point A–J 共 10 项全部 **`BLOCKED`**；G5-D 未实施且没有获批独立故障环境。不得把计划、模拟、代理未完成测试或历史便携结果写成 A–J PASS。
- **当前 G5 关系**：A `CONDITIONAL/BLOCKED`；B `PARTIAL/BLOCKED`；C `PARTIAL/BLOCKED`；D `CONDITIONAL/BLOCKED`；E `BLOCKED`；F `INCOMPLETE/BLOCKED`；G `PARTIAL/BLOCKED`；H `BLOCKED`。

**契约**：本文件只记录批准边界、停止条件和实际证据；`PASS` 必须由对应 W 现场原始证据证明，缺审批、设备、归属、恢复或证据链时保持 `BLOCKED`/`NOT APPROVED / NOT RUN`。
