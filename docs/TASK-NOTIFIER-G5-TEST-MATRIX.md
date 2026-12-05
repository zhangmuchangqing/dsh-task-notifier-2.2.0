# Task Notifier 2.2.0 — G5 现场测试映射矩阵（候选续作）

- 版本：2.2.0 / G5 continuation。
- 日期：2026-11-29（Asia/Shanghai）。
- 适用候选：dsh-task-notifier-v2.1-candidate。
- 完成状态：37 项 Windows 专项与 D01–D19 映射已保留；现场未执行。
- 未完成状态：最终候选产物与 Windows 现场证据未完成。
- 风险：自动化、静态审计与历史结果不替代现场 PASS。
- 复核记录：本轮矩阵已读回；原始清单来源保留。

- 编制日期：2026-11-29（Asia/Shanghai）；工作包：候选 G5 文档准备；本文件不授予安装、运行、故障注入或生产操作许可。
- 候选：`package.json` 声明 Task Notifier 2.2.0 / protocol 3 / Windows；本轮未重新计算 ZIP、Helper、metadata 或源码指纹，故版本声明不等于候选字节身份复核。验收证据须先绑定现场实际 SHA/size。
- 证据范围：只读候选源码、测试/脚本和 workspace/docs 的既有矩阵/报告；未运行本轮自动化、Helper、DSH/Loader、桌面测试或构建。自动化映射是后续可能的辅助入口，不是现场结果。
- 原始范围：D01–D19 共19条；独立 Windows 专项37条（IPC 9 + HELP 8 + JOUR 7 + ACL 5 + DSH 8）。两组不合并，不互相冲销；重叠操作仍逐ID单独判谓词。旧现场基准为 17 BLOCKED + D11/D12 2 NOT RUN/未批准 + Windows 专项37 BLOCKED，共56条记录，而不是一个混合“37项”口径。
- 来源优先级：37行名称/目标/最低观察来自 workspace/docs/TASK-NOTIFIER-G3-D-ACCEPTANCE-MATRIX.md:29-71；D01–D19 来自 workspace/docs/TASK-NOTIFIER-G3-D01-D19-MATRIX.md:1-27，并由 G3-D 总矩阵 workspace/docs/TASK-NOTIFIER-G3-D-ACCEPTANCE-MATRIX.md:7-27 细化。逐项 G5 映射对照 workspace/docs/TASK-NOTIFIER-G5-TEST-MATRIX.md:16-106。G3-A 曾复用/漂移 IPC 编号，引用时必须写清 G3-D 来源文件，不能只写 ID。
- 现场状态：本轮所有实际结果为“未执行、无现场证据”。D01–D10、D13–D19、37个专项标 BLOCKED（现场门未满足）；D11、D12 标 NOT RUN / NOT APPROVED（须分别取得批准）。自动化列仅为源码静态映射，不改变现场状态。

## 统一记录字段与关门规则

下表每行即独立记录模板：`ID / 需求 / 目标 / 前置与操作 / 预期 / 实际 / 证据 / 状态 / 阻断`。实际、证据均明确为本轮未采集，不可将空白或历史自动化补写成 PASS。现场记录还须追加候选ZIP/Helper/metadata SHA与size、run-id、日期时区、Windows edition/build/架构、设备归属/授权、账户SID/权限、DSH版本、所有隔离根canonical path、合成数据标记、PID/父PID/start time/exit code/Job、测试前后ACL与文件快照、日志/截图/系统证据SHA、恢复结果、操作者/见证人。

- **PASS** 仅限当前冻结字节在符合设备/授权/隔离前置的真实目标环境中由原始证据证明全部谓词成立；FAIL须真实失败复现；条件缺失为BLOCKED；条件齐备而未开始为NOT RUN；证据不足为INCONCLUSIVE。
- 测试数据只用唯一 run-id 合成内容；不可将生产 Profile、History、IPC、Helper、进程或卷当测试目标。未知归属对象不读写/停止/替换/删除。
- 现场原始证据与自动化日志分栏。Mock、纯源码审查、单测、isolated Helper、成功构建/打包都不能替代需要真实 Windows SID/DACL、DSH Host、Desktop、硬件或现场流程的判据。

## A. 原始 D01–D19（19项）

| ID | 需求 / 目标 | 前置与拟执行步骤（限获准隔离环境） | 预期 | 自动化关联（非现场PASS） | 实际 / 证据 | 现场状态 / 阻断 |
|---|---|---|---|---|---|---|
| D01 | 真实通知显示：created/enqueued 与同 instance/id 的 Native paint 对应，可见且无重复。 | 独立授权 Windows DSH/真实桌面；合成Session和事件。触发一次，关联事件、队列、receipt、History、截图并核重投。 | 同一候选和实例一张可见卡片；paint receipt 与 id/instance一致，无重复/假shown。 | `test/engine.test.js`、`test/engine-native.mjs`、`test/native-regression.mjs`有隔离逻辑；须按最终源码/Helper重核。 | 未执行；无现场截图/receipt。 | **BLOCKED**：无已确认独立设备/授权及候选现场身份。 |
| D02 | 通知关闭：自然超时、手动关闭、清空各有close事实，paint历史保留。 | 独立桌面及合成卡片；分别观察超时、用户关闭、clear；前后对账Native事件与History。 | 每种关闭原因可区分；已paint仍保留，不把关闭当业务完成。 | `test/lifecycle-regression.test.js`、`test/native-regression.mjs`仅部分隔离覆盖。 | 未执行；无真实交互证据。 | **BLOCKED**：缺真实桌面/人机操作。 |
| D03 | 通知点击：正文、打开、静音实际点击关联正确card/action/attempt/ACK。 | 先审查并批准适用protocol3 harness；合成Session/配置；人工分别点击正文/按钮，核目标与失败重试链。 | 目标正确；关联attempt与ACK；未确认动作不假成功，失败可安全重试。 | `action-attempts.test.js`、`navigation.test.js`、native UX不能替真实点击。旧 `test/desktop-click-smoke.mjs`不适用当前protocol3，不得直接运行。 | 未执行；无受控点击证据。 | **BLOCKED**：缺授权桌面及有效协议匹配harness。 |
| D04 | DSH窗口前置：后台/最小化/已前台状态下定位正确目标HWND并恢复/保持。 | 独立物理Desktop；记录窗口句柄→PID→进程实例/Profile绑定；分别设置三种状态后触发。 | 只操作测试Profile归属窗口，状态转换可观察；不能靠进程名推断归属。 | `test/native-ux.mjs`声明无真实foreground/user interaction；无现场断言。 | 未执行；无HWND/PID/截图证据。 | **BLOCKED**：缺独立桌面和可信Profile-HWND绑定。 |
| D05 | 目标Session导航：初选B，点击A通知后核实主视图实际选择A。 | 独立DSH，live合成Session A/B；采集初态、真实点击、主视图实际Session ID。 | A确实被选中；失效目标拒绝；submitted不等于opened。 | `test/navigation.test.js`覆盖broker/lease/route逻辑，不证明真实主视图。 | 未执行；无主视图证据。 | **BLOCKED**：缺独立DSH/真实Session观察。 |
| D06 | 目标内容加载：A唯一合成内容标记实际显示且非B。 | 在D05隔离环境给A/B不同唯一标记；导航后独立读/观察内容。 | 只能在A看到A标记；未有内容加载证据时不得宣称成功。 | `test/navigation.test.js`未验证真实内容；无公开CONTENT_LOADED ACK。 | 未执行；无内容标记证据。 | **BLOCKED**：缺真实UI和独立内容观察。 |
| D07 | 混合DPI：不同缩放屏上的尺寸、坐标、可达性、点击命中、计时。 | 真实双屏且不同缩放；记录每屏DPI/拓扑，移动窗口并显示/交互卡片。 | 所有位置/布局/命中/计时符合策略、可见可达。 | `test/native-ux.mjs`只声明单Windows/DPI；自动化不覆盖硬件。 | 未执行；无拓扑/截图。 | **BLOCKED**：未确认双屏物理设备。 |
| D08 | 多显示器拓扑：不同分辨率、负坐标、主屏切换、断开/恢复。 | 有物理多屏设备；逐项切主屏、断开/恢复；记录显示枚举和卡片位置。 | 不越界、可达且策略一致；无错屏残留。 | 目前隔离/native用例不证明真实拓扑变化。 | 未执行；无系统枚举/截图。 | **BLOCKED**：缺物理多屏与操作许可。 |
| D09 | 休眠恢复：卡片/动作中真实Windows sleep/wake。 | 独立且支持睡眠的设备；安排合成卡片/动作并记录电源事件、前后Helper/Timer/Queue。 | 配对睡眠/唤醒证据；无错超时、重复或卡死。 | 常规timer/重启测试不可替代。 | 未执行；无Power事件证据。 | **BLOCKED**：设备及电源能力未确认。 |
| D10 | 物理音频：success/fail/approval、mute、设备不可用并区分播放调用与听感。 | 实际输出设备；按授权切换设置，逐项人工听测并记录调用/receipt/设备。 | 预期声音可闻；mute/设备不可用正确处理；调用receipt不代替听测。 | `test/native-ux.mjs`用零振幅PCM并明示不证明听见。 | 未执行；无听测/设备记录。 | **BLOCKED**：无物理音频与见证。 |
| D11 | Helper锁定升级：被占用测试Helper不被覆盖/误切/不可信fallback。 | **单独批准D11**；独立版本根和可信旧/新样本；核PID/start/image/hash后只在测试根锁定并试升级，保存指针与恢复前后hash。 | 锁定映像不覆盖；不可信回退拒绝；活动指针与原件可核；可信回滚样本不足则不判回退成功。 | `test/supervisor.test.mjs`仅静态/模拟安装场景，不是锁定现场。 | 未执行；无锁定/更新日志。 | **NOT RUN / NOT APPROVED**：D11未获独立批准；禁止生产Helper/目录/Profile。 |
| D12 | 磁盘空间不足：逐类写入失败安全、无半写/假成功/无界重试。 | **单独批准D12**；先核独立配额卷GUID/配额/canonical根/恢复人，再以有限合成占用逐类测EXE、日志、History、Queue、配置、临时写；不得循环填盘。 | 失败可见；原有效数据完整、无无界重试；释放本run占用后hash/状态可恢复。 | `test/storage-maintenance.test.js`、`test/packaging.test.mjs`不模拟真实卷耗尽。 | 未执行；无卷/余量/恢复证据。 | **NOT RUN / NOT APPROVED**：D12未获独立批准；绝不触系统/宿主/生产卷。 |
| D13 | Helper异常退出：已归属测试Helper崩溃后的新instance、恢复、无孤儿/旧动作重放。 | 独立测试进程；经单项批准后核PID+start time+image/hash，合成在途动作，受控中止并重启对账进程树/队列。 | 只中断owned Helper；新instance，旧动作不误重放，无未知残留。 | `test/native-regression.mjs`有isolated raw-child crash fixture，非现场managed provider证据。 | 未执行；无授权现场进程/树证据。 | **BLOCKED**：缺现场授权和归属/恢复责任人。 |
| D14 | Runtime/DSH退出：卡片/Approval/action在途时退出并核实Helper与ACK/unknown。 | 独立Desktop/Runtime；合成在途动作，按批准正常退出/异常退出分开，采集managed owner wait、进程树、ACK/Journal。 | owned Helper真实退出或明确unconfirmed；未决结果保留unknown，不报假成功。 | `test/p1-remediation.test.js`、`test/runtime.test.js`为fixture；不证明真实受管进程树。 | 未执行；无Desktop/managed wait记录。 | **BLOCKED**：缺真实Host生命周期及进程归属。 |
| D15 | 重复点击：快速连点/终态重试不得令同attempt副作用重复；新attempt独立。 | 真实卡片/输入设备；合成action；快速点击、终态后retry；对账Native/Engine/Journal/目标副作用计数。 | 同attempt至多一次业务副作用；新attempt身份独立。 | `test/action-attempts.test.js`、`test/lifecycle-action-regression.test.js`只覆盖软件链。 | 未执行；无真实点击/副作用计数。 | **BLOCKED**：缺真实交互和合成业务目标。 |
| D16 | 迟到ACK：A过期、B新attempt后释放A ACK，不结算B。 | 隔离双方IPC/真实进程顺序；分别保持A/B状态、延迟A ACK后释放并存档。 | A事实只归A或unknown；B不能被A结算；不丢原始ACK、不重做副作用。 | `test/p1-remediation.test.js`、`test/navigation.test.js`有自动化时序fixture。 | 未执行；无现场IPC时序证据。 | **BLOCKED**：缺隔离IPC现场和授权。 |
| D17 | 配置并发冲突：双客户端/外部变更与Mute并发，旧写冲突且草稿保留。 | 独立Loader/ConfigEditor双客户端与合成配置；执行同/异字段、外部更新/Mute竞争并读回持久结果。 | 过期patch显式conflict；草稿保留；无静默覆盖/假成功。 | `test/config-store.test.js`、`test/mute-loader.test.mjs`(需外部loader条件)为fixtures/可选Loader。 | 未执行；无本轮Loader/双客户端结果。 | **BLOCKED**：缺获准独立Loader/Profile与双客户端。 |
| D18 | Approval生命周期：grace/决定/Session Dispose/Runtime Dispose/重复决定组合。 | 独立DSH Session/Runtime；合成approval，采集时间线、决定数、卡片与History；逐项dispose/重复决定。 | 只有一次有效决定；dispose后无迟发/重复卡片。 | `test/approval-lifecycle.test.js`、`test/events.test.js`模拟事件/Timer。 | 未执行；无真实生命周期时间线。 | **BLOCKED**：缺真实Session/Runtime。 |
| D19 | Mute重试：临时/永久/unknown与手动retry；次数/期限有界且unknown不盲写。 | 隔离真实ConfigEditor与合成配置，受控产生已分类错误；分别执行自动重试与人工新attempt，读回磁盘状态。 | 临时失败最多两业务retry且deadline有效；永久/unknown不盲写；手动重试新attempt。 | `test/action-attempts.test.js`、`test/config-store.test.js`、`test/lifecycle-action-regression.test.js`覆盖模拟写入/attempt。 | 未执行；无实际ConfigEditor错误分类/持久化证据。 | **BLOCKED**：缺独立Loader及可控隔离writer。 |

## B. 历史 Windows 专项（37项；均为D01–D19之外的独立记录）

| ID | 需求 / 目标 | 前置与拟执行步骤（仅审批后的隔离环境） | 预期 | 自动化关联（非现场PASS） | 实际 / 证据 | 现场状态 / 阻断 |
|---|---|---|---|---|---|---|
| IPC-01 | 跨用户访问：另一普通用户访问IPC根/消息对象，记录真实读写结果与SID。 | 独立测试根、两个标准账户；核SID/DACL后用合成只读/写探针逐路径实际验证。 | OS实际拒绝未经授权访问；ACL声明与结果一致。 | `test/p1-remediation.test.js`只测路径结构；无跨用户用例。 | 未执行；无SID/DACL/访问日志。 | **BLOCKED**：无第二账户和授权设备。 |
| IPC-02 | 未授权进程：访问/创建合成文件并对照实际DACL。 | 隔离IPC根；核进程身份，再由预先审批的同/异用户进程做最小读/创建探针。 | 未授权进程被拒；无根外副作用；DACL/实际结果一致。 | 无OS ACL自动化可替现场。 | 未执行；无进程/DACL证据。 | **BLOCKED**：缺授权探针与账户隔离。 |
| IPC-03 | 伪造Peer/消息：格式合法但来源/身份不匹配应拒绝；协议3不得称认证。 | 安全审查和授权驱动先行；仅合成KV、禁业务副作用；记录请求身份/拒绝/副作用数。 | 未认证消息不得被误当已认证；若协议3接纳，则按安全缺陷记录，不伪报通过。 | `test/lifecycle-regression.test.js` identity fixture仅校验关联，不是peer认证。 | 未执行；无攻击/拒绝记录。 | **BLOCKED**：须单独审查驱动；协议3无peer认证。 |
| IPC-04 | 旧协议Peer：protocol/version/generation不匹配的合成交互被拒绝。 | 隔离两端与旧/新合成消息矩阵；只读/非副作用调用。 | 不兼容消息明确拒绝且副作用0。 | `test/hostlink`/supervisor相关测试仅静态映射待主代理核验具体断言；不代表现场。 | 未执行；无两端拒绝记录。 | **BLOCKED**：缺现场双端与身份绑定。 |
| IPC-05 | 路径穿越：`..`、绝对路径、分隔符混淆不得访问IPC根外对象。 | 合成路径和外部哨兵只读；逐种输入，未经批准不得外部写入。 | 拒绝/安全规范化；根外对象不变。 | `test/lifecycle-regression.test.js`测试部分IPC身份/遍历拒绝；现场OS边界未证明。 | 未执行；无外哨兵前后hash。 | **BLOCKED**：缺隔离OS验证及路径边界授权。 |
| IPC-06 | Reparse Point：根/祖先/子目录/文件reparse/junction拒绝或安全跳过。 | 创建junction本身为状态变更，须另行审查批准；使用专用根，记录target/链接状态和根外哨兵。 | fail closed；重定向target无副作用/新建目录。 | `test/p1-remediation.test.js`可创建隔离junction fixture，仍非现场路径/竞态证明。 | 未执行；无reparse证据。 | **BLOCKED**：不得未经单独批准创建junction。 |
| IPC-07 | IPC目录权限：根及queue/ctrl/events/receipts/rejected owner、DACL、继承及各账户结果。 | 独立目录；采集SID/owner/DACL/继承并执行经批准的合法/拒绝操作。 | 权限符合预声明威胁模型；不能由路径名推断安全。 | 当前源码/fixture不等同DACL读取或跨用户验证。 | 未执行；无ACL dump/操作结果。 | **BLOCKED**：缺多账户/OS权限现场。 |
| IPC-08 | IPC文件替换：隔离合成对象受控替换时fail closed并留before/after hash。 | 仅获准隔离根；逐步确认目标归属后执行替换驱动，期间不触候选ZIP/生产数据。 | 替换对象拒绝或安全处理；根外/候选字节无变化。 | `test/p1-remediation.test.js`有本地文件替换/Helper校验fixture，不是IPC race现场。 | 未执行；无替换前后hash。 | **BLOCKED**：需单独审查/授权替换驱动。 |
| IPC-09 | 连接/文件中断：短时锁定/访问中断或进程断连时无假ACK/跨代重放。 | 仅隔离文件IPC和合成action；先批准故障方式，再采集request/ACK/Journal/副作用数。 | 失败/unknown诚实；旧代不重放；无误确认。 | `test/navigation.test.js`测试丢ACK逻辑为软件fixture，不能替OS断连。 | 未执行；无故障注入记录。 | **BLOCKED**：需故障方式审查与授权。 |
| HELP-01 | Helper正常启动：PID/父PID/image hash/start time/instance/generation绑定候选。 | 授权独立DSH/Helper根；运行后采集OS进程信息并与候选hash/state核对。 | 实际执行映像、启动实例、候选身份一致。 | `test/native-regression.mjs`、`test/engine-native.mjs`可作隔离原生关联，不等于DSH-managed现场。 | 未执行；无现场进程证据。 | **BLOCKED**：无独立DSH与候选身份复核。 |
| HELP-02 | Helper正常退出：退出码/时间、进程消失、状态清理；exit请求不等于已退出。 | 只操作owned test Helper；记录退出请求、wait、OS查询和全进程范围前后。 | 退出码/进程消失经OS证实；未确认则标unconfirmed，不清理。 | `test/p1-remediation.test.js`对wait布尔值有fixture；不可证明Windows退出。 | 未执行；无OS退出证据。 | **BLOCKED**：缺受管现场与归属。 |
| HELP-03 | Helper重复启动：同root互斥、不同root隔离并行。 | 两个独立合成root；启动同root第二实例及另一root实例，观察状态/退出。 | 同root互斥；独立root不互停/覆盖。 | `test/native-regression.mjs`有isolate root raw host用例。 | 未执行于现场；无进程树证据。 | **BLOCKED**：缺经授权独立运行。 |
| HELP-04 | Helper异常退出：隔离owned进程中止、重启、新generation且无旧消息重放。 | 单独审查/批准故障注入；PID+start+image/hash复核；仅合成action，kill后重启并对账。 | 只中断目标；恢复到新instance；无孤儿/旧动作副作用。 | `test/native-regression.mjs`隔离child kill用例，仅进程fixture。 | 未执行；无现场中断证据。 | **BLOCKED**：未经批准不得中止任何现场进程。 |
| HELP-05 | 进程残留：按PID+start+image核父子树；未知进程不终止/清理。 | 真实owned tree快照；比较停止前后进程/Job membership；只读核查未知项。 | 所有owned预期进程状态明确；未知归属保持不动。 | `test/native-regression.mjs`有raw child管理；不证明DSH provider Job树。 | 未执行；无树/Job证据。 | **BLOCKED**：无现场managed process观测。 |
| HELP-06 | 锁文件残留：锁owner/时间/hash与进程对应；无活动writer证明前不删。 | 只读扫描登记根，关联进程/句柄；删除或恢复另需批准。 | 归属和活动writer明确；未知锁保留。 | `test/action-journal.test.js`局部并发/保留用例，不测OS句柄/现场恢复。 | 未执行；无锁/进程证据。 | **BLOCKED**：无独立锁根和writer确认。 |
| HELP-07 | 资源释放：退出后句柄/窗口/计时器/子进程与测试根状态可核。 | owned Helper退出后采集进程、窗口、handle/测试根快照。 | 可观察资源释放；仅UI消失不算。 | `test/native-regression.mjs`/`native-ux.mjs`有isolated stop路径；无完整OS句柄判据。 | 未执行；无资源快照。 | **BLOCKED**：缺授权现场与OS工具证据。 |
| HELP-08 | 重启恢复：新generation启动后旧未决动作unknown/拒绝且不盲重放。 | 合成未决action；关停/重启隔离Runtime/Helper；核generation/Journal与副作用数。 | 未决保持unknown或明确拒绝；不得自动重放副作用。 | `test/action-journal.test.js`、`test/p1-remediation.test.js`相关软件用例可辅助。 | 未执行；无现场恢复记录。 | **BLOCKED**：缺授权隔离运行/重启。 |
| JOUR-01 | Journal正常写：每状态转换、临时/最终文件、hash/时间可追溯。 | 独立测试data root；合成attempt逐状态执行，采集磁盘前后清单/hash。 | 记录、时间与状态转换一致；无未解释落盘差异。 | `test/action-journal.test.js`多项本地文件断言。 | 未执行本轮；无当前候选新日志。 | **BLOCKED**：现场磁盘证据未采集。 |
| JOUR-02 | Journal并发：两个独立实例同key更新无静默丢失。 | 独立进程/实例竞争合成key；记录锁、读回与最终磁盘值。 | 冲突显式/串行；终态依最新磁盘事实，无丢失。 | `test/action-journal.test.js`的prune stale instance用例为软件fixture，不等于OS进程竞争。 | 未执行；无并行进程记录。 | **BLOCKED**：缺进程级/现场时序。 |
| JOUR-03 | prune并发：与新状态更新交错不删新状态，仅删符合retention终态。 | 独立实例并发更新与prune；保存before/after bytes/hash/record identity。 | 新状态不丢；只清retention命中终态。 | `test/action-journal.test.js`有stale journal instance测试，非当前现场实测。 | 未执行；无现场快照。 | **BLOCKED**：缺并发现场证据。 |
| JOUR-04 | 异常中断：写入被中断后的临时/最终形态明确，坏记录不报成功。 | 单独批准故障驱动；只合成journal；记录中断点、目录bytes及恢复过程。 | 原件留存；坏记录拒绝/降级可见，无假成功。 | 静态/单测不代表真实IO中断。 | 未执行；无中断证据。 | **BLOCKED**：故障注入须审查/批准。 |
| JOUR-05 | 崩溃后恢复：合成action未决收敛unknown，不重放副作用。 | 单独批准隔离进程中断/重启；记录崩溃点、Journal/History/副作用计数。 | unknown保留且不盲重试；日志/历史可对账。 | `test/action-journal.test.js`重开/恢复fixture提供部分软件证据。 | 未执行；无真实crash/restart证据。 | **BLOCKED**：缺独立设备及crash授权。 |
| JOUR-06 | 状态丢失/新状态删除：前后快照证实新状态不丢且差异可解释。 | 独立Journal根，执行更新/retention/prune后逐条hash对照。 | 所有新状态保留；被删者均满足已登记终态策略。 | `test/action-journal.test.js`有容量/prune本地测试。 | 未执行；无现场清单。 | **BLOCKED**：缺现场数据快照。 |
| JOUR-07 | 损坏记录：检出合成坏记录并保留原bytes/hash，不吞有效行。 | 合成journal/quarantine路径；获准损坏注入后采集原件、修复副本和有效邻居。 | 降级可见；原bytes/hash保留；有效记录仍可读。 | `test/action-journal.test.js`有本地损坏记录隔离；History反例另见G5矩阵。 | 未执行；无现场原件/hash。 | **BLOCKED**：需隔离数据根/注入授权。 |
| ACL-01 | 当前用户：SID/owner/DACL/继承与实际允许操作。 | 独立测试账户和canonical root；只读记录安全描述符并测试获准合法操作。 | 权限数据完整，OS允许结果与预期一致。 | 代码路径或路径分类不等于真实DACL验证。 | 未执行；无ACL/访问日志。 | **BLOCKED**：设备/账户未登记。 |
| ACL-02 | 其他标准用户：独立登录验证IPC根/文件实际访问边界。 | 两个实际标准Windows账户；跨会话核访问，逐路径记录拒绝/允许。 | 未授权账户按策略被OS拒绝。 | 无第二用户fixture可替代OS账户。 | 未执行；无SID证据。 | **BLOCKED**：缺第二用户与授权。 |
| ACL-03 | 非管理员：普通用户运行合法读取/运行并记录权限结果。 | 独立非管理员测试账户、合成root；同一操作集采集错误/成功。 | 权限边界明确；不能外推管理员结论。 | 自动化未提供普通账户OS实测。 | 未执行；无账户/进程记录。 | **BLOCKED**：普通测试账户未建立/授权。 |
| ACL-04 | 管理员：独立检查ACL/继承及提升上下文。 | 仅在单独获准管理员账户与隔离数据根执行；记录token/SID/DACL。 | 管理员结果单列，不外推普通用户安全。 | 自动化不覆盖真实提升token。 | 未执行；无管理员上下文证据。 | **BLOCKED**：管理员测试未授权。 |
| ACL-05 | 未授权进程：同/异用户探测隔离路径并记录OS允许/拒绝。 | 先审查探针与身份，使用合成目录，最低权限执行读写访问测试。 | 非授权进程按策略拒绝；不接触生产路径。 | 无跨用户/进程身份真实OS自动化。 | 未执行；无探针输出。 | **BLOCKED**：未审查授权探针/账户。 |
| DSH-01 | 插件加载：独立DSH准确版本实际加载候选路径和manifest hash。 | 独立安装/测试Profile须另获授权；启动Loader并记录真实resolved path/hash。 | 加载对象与冻结候选一致，不读生产Profile。 | `test/release-loader.test.mjs`仅环境变量齐备时Loader fixture；不算现场安装。 | 未执行；无Loader/Profile证据。 | **BLOCKED**：安装/运行许可和隔离Profile未确认。 |
| DSH-02 | Native入口：Helper来自核验ZIP路径，记录hash/PID/start time。 | 先核ZIP/Helper/metadata identity；授权独立DSH启动，采OS映像和进程信息。 | 运行映像与包内Helper逐字节对应。 | `test/native-artifact.mjs`在原生用例入口做artifact验证；启动仍是测试程序而非DSH。 | 未执行；无现场image证明。 | **BLOCKED**：无候选实际启动授权。 |
| DSH-03 | Engine加载：Runtime/Engine日志对应候选instance/config root，无生产Profile。 | 独立DSH/Profile/data root；使用合成事件并记录instance、日志、路径。 | 事件/日志/配置根绑定当前候选及run-id。 | `test/engine-native.mjs`有isolated Engine流程；不等同真实DSH加载。 | 未执行；无运行日志。 | **BLOCKED**：缺授权独立Runtime。 |
| DSH-04 | Helper启动：受管启动返回真实PID/path/hash/ready。 | 独立Host service owner；记录调用方、provider、Helper与OS信息、ready state。 | managed owner和真实进程同一映像/实例；ready不是仅有spawn返回。 | `test/engine-native.mjs`可能使用Supervisor/Host fixture；不证明DSH subprocess provider。 | 未执行；无现场managed启动记录。 | **BLOCKED**：缺独立DSH/provider现场。 |
| DSH-05 | 消息通信：Native paint/receipt与Engine/History的id/instance对应。 | 双端隔离DSH/Helper，合成消息；对账enqueue/paint/receipt/history及PID。 | 每个事实同一对象链；不得把文件关联冒称Peer认证。 | `test/engine-native.mjs`真实隔离Engine+Helper有局部集成证据，但本轮未运行；协议3仍无对端认证。 | 未执行；无现场链路证据。 | **BLOCKED**：缺独立双端/设备。 |
| DSH-06 | 停止任务：用户stop后记录managed wait、真实退出和in-flight action。 | 隔离Host/Runtime，合成在途动作；正常停止并采集全range进程/ACK/unknown。 | 全部owned范围确认退出后才released；未确认则停止后续/切换。 | `test/p1-remediation.test.js`有wait布尔fixture，不能证明完整Job/range。 | 未执行；无managed range证据。 | **BLOCKED**：缺真实owner/Job观察。 |
| DSH-07 | 异常退出：隔离故障后状态可观察、unknown诚实、新instance且旧命令不重放。 | 独立进程故障需批准；记录owned PID/start/image、IPC和重启序列。 | 故障归属明确；未决unknown、不假成功；新instance不执行旧动作。 | `test/native-regression.mjs`对隔离raw Helper的crash不等同DSH/Runtime crash。 | 未执行；无现场故障/恢复日志。 | **BLOCKED**：需故障注入授权与现场。 |
| DSH-08 | 重启恢复：独立DSH重启后Config/History/Journal正确、旧命令不重放、生产根未触达。 | 隔离Profile/Data/IPC；重启前后保存清单、instance、状态/副作用计数。 | 持久状态契约成立；旧代不重放；生产根无触达。 | `test/action-journal.test.js`仅模块级重开fixture。 | 未执行；无前后快照。 | **BLOCKED**：缺独立安装/重启授权。 |

## C. 自动化入口与安全分层（只读静态分析；本轮未运行）

候选 `package.json:42-48` 定义：`npm test` 调用显式列举的Node测试；`npm run test:pack` 调用 `test/packaging.test.mjs`；`npm run test:native` 依次启动 native-regression、engine-native、native-ux；`npm run pack:zip` 改写候选 `dist`；`npm run build:host` 编译并发布覆盖 `bin` Helper/metadata；`npm run simulate` 显示通知。当前这轮只读地判断副作用，不宣称任何完整suite结果。

- 主代理消息报告普通 `node --test` runner pipe spawn 收到 `EPERM`；消息称使用 `--test-isolation=none` 跑 `action-journal` 为9/9。此为主代理转述而非本代理执行观察。不得重试被拒绝的pipe路线，不提权。全套是否可用同一参数、可安全完整运行，仍待主线程按明确隔离前置评估并填入结果。
- `npm test`不是无副作用命令：测试会创建/删除系统临时目录；可选Loader测试（`DSH_TEST_RUNTIME_*`）在候选`test-results`建临时Runtime/IPC/Profile fixture并会落盘；启动它们前须清理或审核相关环境变量并确认不会指向现存生产/用户根。普通测试若运行应对照stdout/stderr和退出码，并检查预期临时目录清理；不得假定中断后一定清理。
- `npm run test:pack`总体上使用合成fixture；Windows子测把测试副本放候选内临时目录执行fixture版打包并替换fixture ZIP、随后清理。它不是纯读取，需确认测试源确为当前候选、临时目录不与已有用户数据同名冲突并允许向候选根创建/删除fixture；不应以包装测试为名直接运行`pack:zip`。
- 暂不运行`test:native`、`native-regression.mjs`、`engine-native.mjs`、`native-ux.mjs`、`verify-installed.mjs`、`simulate`/`bin/notify.js --wait`：它们会在`test-results`写数据/报告并启动当前编译Helper/WinForms进程。即使路径隔离，也超出本轮未执行现场/Helper范围；任何后续运行需明确允许当前候选Helper执行、明确唯一测试根、清理/恢复条件及无外部路径环境变量。
- 不运行`test/desktop-click-smoke.mjs`：读取候选默认`RUNTIME_DIR/state.kv`取得窗口句柄，使用PowerShell probe点击真实窗口，再写报告/清临时根；旧脚本与当前protocol3 action契约不匹配。历史报告 workspace/docs/TASK-NOTIFIER-2.1.0-FINAL-RELEASE-READINESS.md:68 明确指出不应直接执行。
- 不运行`npm run pack:zip`/`scripts/pack.ps1`：会创建或替换候选`dist/dsh-task-notifier-2.2.0.zip`及临时stage/extract，最后清理临时树；不是只读检查。也不运行`npm run build:host`/`build-host.ps1`：写入/替换`bin/dsh-notifier-host.exe`与metadata并清理temp build。两者皆为候选产物变更，须单独授权和版本冻结。

## D. 汇总（历史口径，未更新为本轮现场结论）

- 原始D集合19项：D01–D10、D13–D19为17 BLOCKED；D11/D12分别NOT RUN / NOT APPROVED。
- 原始Windows专项集合37项：9 + 8 + 7 + 5 + 8 = 37，全BLOCKED。
- 两集合的交叉映射可共享证据文件，但需要每个ID独立判断；总数56是独立记录数，不是“37项覆盖D项”或自动化计数。
- 当前候选源码状态、历史自动化通过数和实际现场状态必须分开记录；候选字节身份在本轮未复验。

## 2026-11-30 续接轮次（保留 2026-11-29 历史）

- **轮次**：2026-11-30（Asia/Shanghai）；本文只追加本轮结论，不改写上方历史记录。
- **证据范围**：`test-results/g5-final/**` 当前可读证据（`environment-baseline.json`、`ipc/baseline-sha256.txt`、`profile/original-hashes.txt`、`baseline/package.json`）与当前源码清单指纹；未把代理未完成测试、历史转述或缺失日志当成本轮 PASS。
- **当前源码指纹**：对当前 `src/`、`host/`、`scripts/`、`test/` 文件清单计算，`fileCount=67`，manifest SHA-256 `8CB7E32E2F17A5DF33D283670E86C69553D6938BF105F344A8858A6509D9D66C`。该指纹不证明 ZIP、Helper、metadata 或运行时映像身份。
- **环境等级分开**：便携/隔离层 `P` 只可承载源码、静态、Node/fixture 和文件证据；Windows 现场层 `W` 必须是获授权、独占的真实 Windows/DSH/桌面/账户/ACL/进程/硬件环境。`P` 的历史结果不能晋级为 `W` PASS；当前 `W` 未满足前置，现场状态继续按下表判定。
- **当前现场汇总**：D01–D10、D13–D19 = 17 项 `BLOCKED`；D11、D12 = `NOT APPROVED / NOT RUN`；Windows 专项 IPC-01..09、HELP-01..08、JOUR-01..07、ACL-01..05、DSH-01..08 共 37 项**全部 `BLOCKED`**。总计 56 条独立历史现场记录，不把 37 与 D01–D19 合并计数。

| G5 段 | 2026-11-30 状态 | 当前阻断/契约 |
|---|---|---|
| G5-A | `CONDITIONAL / BLOCKED` | 源码/证据索引可复核；无 Git 身份、现场身份与最终运行链，不得发布。 |
| G5-B | `PARTIAL / BLOCKED` | 文件路径与消息字段约束可由便携证据辅助；protocol-3 双向认证、SID/DACL、nonce/replay 现场未证明。 |
| G5-C | `PARTIAL / BLOCKED` | managed range 接缝有便携约束；真实 Job Object、breakaway、崩溃/多实例 Windows 证据缺失。 |
| G5-D | `CONDITIONAL / BLOCKED` | Journal claim/token/recovery 便携证据可作为辅助；外部副作用 exactly-once 与 Windows 故障矩阵未证明；D11/D12 未批准未运行。 |
| G5-E | `BLOCKED` | Profile→DSH instance→PID/start/SID→HWND→Helper 的端到端信任链、复用/销毁/重启现场缺失。 |
| G5-F | `INCOMPLETE / BLOCKED` | 隔离文件闭合材料可读；Git/source provenance、签名、可复现构建与运行时映射未证明。 |
| G5-G | `PARTIAL / BLOCKED` | 便携结果与环境边界可分栏；全量/Windows/native/UI/现场矩阵未完成。 |
| G5-H | `BLOCKED` | 本轮只有文档与证据范围核对；未形成未参与实施者的行为 PASS，安全与发布门仍阻断。 |

**契约**：本矩阵只接受当前冻结候选在真实目标环境的逐 ID 原始证据作为现场 `PASS`；`BLOCKED`、`NOT APPROVED / NOT RUN`、缺证据或环境等级不匹配均不得计入通过率。
