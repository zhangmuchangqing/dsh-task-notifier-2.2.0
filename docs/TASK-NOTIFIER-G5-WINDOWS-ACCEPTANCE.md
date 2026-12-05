# Task Notifier 2.2.0 — G5 Windows 专项现场验收记录

- 版本：2.2.0 / G5 continuation。
- 日期：2026-11-29（Asia/Shanghai）。
- 适用候选：dsh-task-notifier-v2.1-candidate。
- 完成状态：37 条现场记录模板已保留，全部 BLOCKED。
- 未完成状态：独立 Windows 现场未执行。
- 风险：自动化与静态证据不替代现场；不得触碰生产对象。
- 复核记录：本轮文档写入后由主线程读回核验。

- 版本/日期：候选 2.2.0、protocol 3、Windows；2026-11-29（Asia/Shanghai）。
- 范围：仅历史 Windows 专项37条（D01–D19之外）；原始来源为 `workspace/docs/TASK-NOTIFIER-G3-D-ACCEPTANCE-MATRIX.md:29-71`，G5映射对照 `workspace/docs/TASK-NOTIFIER-G5-TEST-MATRIX.md:42-106`。G3-A早期IPC编号可能漂移，本文件坚持G3-D ID及来源文件。
- 候选/证据锚：本轮只读候选源码、测试、脚本与外层历史文档；未重新核验ZIP/Helper/metadata SHA，未运行现场或本文件对应自动化。任何现场记录必须填入实际候选SHA、size、run-id及日志SHA；空字段不表示通过。
- 当前完成度：37/37 记录模板已建立；现场实际 0/37，全部 `BLOCKED`。这不是自动化通过率，也不替代D01–D19。D11/D12在另一份故障注入文件中保持 `NOT RUN / NOT APPROVED`。
- 共同现场前置：明确授权、独占物理Windows、账户/SID/权限、独立DSH/Profile/DSH_HOME/userData/Helper/IPC/data/evidence canonical路径；合成唯一run-id；传输/解包/启动前复核候选SHA/size；逐项记录OS build、PID/父PID/start time/exit code/Job、ACL/文件前后快照、原始事件/截图/日志及恢复。生产Profile、生产Helper、生产卷、未知进程和未知锁不得触碰。
- 结果规则：`PASS`仅由当前候选的现场原始证据证明；`FAIL`需真实缺陷；`BLOCKED`为设备/权限/安全前置缺失；`INCONCLUSIVE`为证据不足。自动化、静态审查、Mock、单用户模拟ACL、孤立raw Helper均不得替现场PASS。

## 逐项记录（37条）

表内每行严格包含：ID、需求、目标、前置、步骤、预期、实际、证据、状态、阻断。实际/证据为本轮占位，现场执行后只能追加，不得把历史自动化填入现场结果。

| ID | 需求 | 目标 | 前置 | 步骤 | 预期 | 实际 | 证据 | 状态 | 阻断 |
|---|---|---|---|---|---|---|---|---|---|
| IPC-01 | 跨用户访问IPC根/消息对象并记录SID | 验证OS真实跨用户边界，而非路径推断 | 两个标准账户；隔离IPC根；DACL只读快照 | 以账户A启动候选；账户B按批准探针逐项读/创建/写；保存访问结果 | 未授权SID按威胁模型拒绝；无根外副作用 | 未执行 | 待填SID、DACL、访问日志、前后hash | BLOCKED | 无授权独立设备/第二账户 |
| IPC-02 | 未授权进程访问/创建合成文件 | 验证进程身份边界和实际DACL | 同/异用户最小探针；只在隔离根 | 核进程PID/start/image；尝试读、创建、改写；核旁路对象 | 未授权进程拒绝；合法结果与DACL一致；副作用0 | 未执行 | 待填探针命令、PID、DACL、hash | BLOCKED | 未批准进程探针/账户 |
| IPC-03 | 合法格式但来源/身份不匹配的伪造Peer/消息 | 区分文件关联与Peer认证；协议3不得冒称认证 | 安全评审批准驱动；无业务副作用 | 注入合成伪造KV/来源标识；记录接收、拒绝、side-effect计数 | 无Peer认证不得被写成已认证；任何接纳按安全缺陷记录 | 未执行 | 待填输入、身份、拒绝/副作用日志 | BLOCKED | 需单独审阅驱动；protocol3无Peer认证 |
| IPC-04 | protocol/version/generation不匹配旧Peer交互 | 验证旧代/不兼容消息拒绝 | 隔离两端与版本矩阵；只读/无副作用 | 发送不匹配帧/文件；观察拒绝、断开、业务计数 | 明确拒绝；副作用0；不降级执行 | 未执行 | 待填两端版本、输入、响应和计数 | BLOCKED | 缺现场双端和授权 |
| IPC-05 | `..`、绝对路径、分隔符混淆输入 | 验证路径不会越过隔离根 | 隔离根外只读哨兵；禁止未经批准外部写 | 逐种构造合成路径；检查根内/根外前后hash | 拒绝或安全规范化；根外哨兵无变化 | 未执行 | 待填输入、错误码、哨兵hash | BLOCKED | 缺OS现场；外部写需另批 |
| IPC-06 | 根/祖先/子目录/文件reparse/junction | 验证重解析链fail-closed | 仅专用测试根；建立junction须单独批准 | 记录target与reparse属性；尝试启动/创建/读写；保留target快照 | 拒绝或安全跳过；target无副作用；不得生产路径 | 未执行 | 待填reparse链、target、退出/错误、hash | BLOCKED | 不得未经批准创建junction |
| IPC-07 | IPC根及queue/ctrl/events/receipts/rejected权限 | 验证owner、DACL、继承和实际访问 | 独立根；当前/标准/管理员账户按批准登记 | 只读采集安全描述符；用每账户执行合法与拒绝操作 | 实际OS结果符合预声明策略；不以路径名推断 | 未执行 | 待填SID/owner/DACL/继承/操作日志 | BLOCKED | 缺多账户/管理员设备 |
| IPC-08 | 受控替换IPC合成文件 | 验证读写端替换时fail-closed | 故障驱动审批；只隔离文件；候选/生产不碰 | 记录before hash；按批准替换/rename/占用；观察读取和恢复 | 拒绝异常对象或安全失败；无假ACK/跨根写；after可对账 | 未执行 | 待填驱动、before/after hash、事件/ACK | BLOCKED | 需替换驱动审阅/批准 |
| IPC-09 | 文件锁/短中断/进程断开 | 验证失联不假成功、不跨代重放 | 隔离IPC与合成action；先批准中断方式 | 在请求/ACK各阶段施加受控短中断；记录Journal和副作用数 | 失败/unknown诚实；旧代不重放；无误ACK | 未执行 | 待填停止点、request/ACK/Journal、计数 | BLOCKED | 需故障方式审查 |
| HELP-01 | 正常启动PID、父PID、image hash、start time、instance/generation | 绑定实际执行映像与候选 | 独立DSH/Helper根；候选SHA已复核 | 启动后采OS进程、state、metadata；核父子和hash | 真实映像/实例/候选一致；ready有证据 | 未执行 | 待填进程快照、state、metadata、hash | BLOCKED | 无独立DSH/现场授权 |
| HELP-02 | 正常退出码/时间/消失/清理 | 区分exit请求与已退出 | owned Helper；全range观测；未知进程不清理 | 发受控exit；记录请求、wait、OS查询、状态清理 | OS证实全owned退出；否则exit-unconfirmed且停止后续 | 未执行 | 待填exit control、wait、PID树、状态快照 | BLOCKED | 无受管现场 |
| HELP-03 | 同root重复启动与独立root并行 | 验证互斥和跨root隔离 | 两个独立canonical测试根 | 同root启动第二实例；另root并行；记录双方状态与退出 | 同root按契约互斥；独立root互不停止/覆盖 | 未执行 | 待填两root、PID/instance、事件 | BLOCKED | 无授权独立运行 |
| HELP-04 | owned Helper异常退出/重启 | 验证新generation和不重放 | 单独中断批准；固定PID/start/image/hash；合成未决action | 中止owned进程；重启；对账旧IPC/Journal/队列/副作用 | 仅目标中止；新instance；无孤儿/旧消息重放 | 未执行 | 待填中断授权、PID树、generation、计数 | BLOCKED | 未获进程中断授权 |
| HELP-05 | 进程残留与未知归属保护 | 验证PID+start+image树和未知对象不处理 | 可观察Job/进程树；只读扫描 | 停止前后采父子/Job；逐项归属；未知项不终止不删 | owned状态可解释；未知对象保持原样 | 未执行 | 待填树、Job成员、句柄/未知项清单 | BLOCKED | 缺managed process现场 |
| HELP-06 | 锁文件owner/时间/hash | 防止无活动writer证明前删除 | 隔离锁根；只读扫描；删除另行批准 | 关联锁文件与PID/句柄/更新时间；模拟恢复观察但不删除未知锁 | 活动writer/归属明确；未知锁保全 | 未执行 | 待填锁hash、owner、PID/句柄、时间线 | BLOCKED | 缺独立锁根/owner证据 |
| HELP-07 | 退出后句柄/窗口/Timer/子进程/根状态 | 验证资源完整释放 | owned进程；OS观察工具；恢复负责人 | 正常退出后采进程/窗口/句柄/Timer/目录快照 | 全部owned资源按契约释放；UI消失不单独算 | 未执行 | 待填OS资源快照、前后目录hash | BLOCKED | 缺现场OS工具/授权 |
| HELP-08 | 新generation恢复旧未决动作 | 验证unknown/拒绝而非盲重放 | 隔离Runtime/Helper；合成action；可恢复证据目录 | 关停/重启；采generation、Journal、History、side-effect计数 | 未决保持unknown或明确拒绝；不自动重放 | 未执行 | 待填重启时序、记录、计数、恢复日志 | BLOCKED | 缺授权隔离重启 |
| JOUR-01 | Journal每状态转换及临时/最终文件可追溯 | 证明磁盘状态、hash、时间与attempt一致 | 独立data root；合成attempt | 逐态执行，保存before/after文件清单和SHA | 状态、时间、文件和attempt一致；无未解释差异 | 未执行 | 待填状态日志、文件清单、hash | BLOCKED | 无现场磁盘证据 |
| JOUR-02 | 两实例同key并发更新 | 验证无静默丢失和终态依据 | 独立进程/实例；合成同key | 并发prepare/start/result/prune；读回磁盘并记录锁序 | 冲突显式/安全串行；终态按磁盘事实 | 未执行 | 待填进程时序、锁、最终记录/hash | BLOCKED | 缺进程级现场 |
| JOUR-03 | prune与新状态交错 | 验证不删除新状态，仅删符合retention终态 | 两实例；预置终态/未决记录 | 并发prune和更新；记录被删/保留身份 | 新状态不丢；仅命中retention且可解释 | 未执行 | 待填前后目录、记录ID、hash、prune日志 | BLOCKED | 缺并发现场 |
| JOUR-04 | 写入异常中断 | 验证临时/最终形态与坏记录处理 | 单独故障注入批准；仅合成数据 | 在批准停止点中断；重启读取并保存原目录 | 原件保留；坏记录拒绝/降级可见；无假成功 | 未执行 | 待填停止点、原bytes、恢复日志/hash | BLOCKED | 需故障注入批准 |
| JOUR-05 | 崩溃后未决action恢复 | 验证unknown、不重放副作用 | 真实隔离进程；单独crash批准；副作用计数器 | 在各批准窗口中止/重启；对账Journal/History/副作用 | unknown保留；不盲重试；记录可解释 | 未执行 | 待填crash点、重启、计数、记录hash | BLOCKED | 缺设备与crash授权 |
| JOUR-06 | 状态丢失/新状态被删除 | 验证快照差异和prune边界 | 独立Journal根；预置记录 | 更新、prune、重启后逐记录对照 | 新状态不丢；删除均符合预案并可解释 | 未执行 | 待填前后快照、保留/删除判定 | BLOCKED | 无现场快照 |
| JOUR-07 | 损坏记录检测与原bytes保全 | 验证不吞有效记录、不假报恢复 | 合成损坏/邻居记录；quarantine根 | 注入损坏；读取/降级/重写前后保存原件和hash | 原bytes/hash保留；有效邻居可读；诊断可见 | 未执行 | 待填原文件、quarantine、日志及hash | BLOCKED | 需隔离注入批准 |
| ACL-01 | 当前用户SID/owner/DACL/继承和实际允许操作 | 建立基线权限事实 | 独立账户/根；安全描述符只读能力 | 采集描述符和继承；执行最小合法读写 | SID/owner/DACL与实际结果完整一致 | 未执行 | 待填安全描述符、SID、访问日志 | BLOCKED | 设备/账户未登记 |
| ACL-02 | 其他标准用户实际访问边界 | 验证跨用户拒绝而非同用户推断 | 两标准账户；分离登录 | 账户B访问账户A根/文件；记录每路径结果 | 按策略拒绝未授权；不影响A数据 | 未执行 | 待填两SID、DACL、拒绝日志 | BLOCKED | 缺第二账户/授权 |
| ACL-03 | 非管理员运行合法流程并记录权限 | 验证普通用户上下文 | 独立非管理员账户/根 | 同一流程在非管理员执行；记录成功/拒绝及原因 | 结果明确；不从管理员成功外推 | 未执行 | 待填token/SID、命令和日志 | BLOCKED | 普通账户未建立 |
| ACL-04 | 管理员ACL/继承和提升上下文 | 单列管理员边界 | 独立管理员账户；独立根；单独授权 | 记录提升token/SID/DACL并执行最小合法操作 | 管理员结果单列；不宣称普通用户安全 | 未执行 | 待填管理员身份、DACL、操作记录 | BLOCKED | 管理员测试未授权 |
| ACL-05 | 未授权同/异用户进程访问隔离路径 | 验证进程身份控制 | 探针审查批准；合成根；不触生产 | 由未授权进程尝试读写；记录OS结果和副作用 | 按策略拒绝；未知对象不清理 | 未执行 | 待填探针PID/start/SID、OS结果 | BLOCKED | 无审查探针/设备 |
| DSH-01 | 独立DSH加载准确候选路径/manifest hash | 验证Loader/Profile实际身份 | 独立DSH/Profile；安装和运行另授权 | 官方流程加载；采resolved path、manifest、Profile/Loader日志 | 只加载核验候选；生产Profile未触达 | 未执行 | 待填DSH/Loader版本、路径、hash、日志 | BLOCKED | 未授权安装/运行 |
| DSH-02 | Native入口来自核验ZIP并记录image/PID/start | 验证运行映像身份 | 候选SHA/metadata复核；独立DSH | 启动后采OS image path/hash/PID/start与包内Helper对照 | 实际映像与候选字节一致 | 未执行 | 待填ZIP/Helper/metadata及进程hash | BLOCKED | 无候选实际启动许可 |
| DSH-03 | Engine/Runtime日志绑定候选instance/config root | 排除生产Profile和错根 | 独立data/IPC/log根；合成事件 | 启动/发事件；采日志、instance、canonical根并对照 | 全部对象绑定run-id/候选；无生产路径 | 未执行 | 待填日志/hash、根清单、instance | BLOCKED | 缺独立Runtime授权 |
| DSH-04 | 受管Helper启动返回真实PID/path/hash/ready | 验证DSH subprocess owner接线 | 独立DSH provider/Helper；OS进程观察 | 通过真实owner启动；记录caller/provider/Helper/state/ready | managed owner与实际进程/实例一致；ready非spawn假象 | 未执行 | 待填provider、PID树、state/hash、ready时间 | BLOCKED | 缺DSH provider现场 |
| DSH-05 | Native paint/receipt与Engine/History id/instance对应 | 验证真实双端事实链，并区分认证 | 隔离DSH/Helper；合成消息；候选身份核验 | 发送一次；对账enqueue/paint/receipt/history/PID | 同一对象链完整；不把文件关联称Peer认证 | 未执行 | 待填各事件、receipt、History、PID及hash | BLOCKED | 缺独立双端设备 |
| DSH-06 | stop后managed wait/真实退出/in-flight状态 | 验证全范围停机和未决动作 | 独立Host/Runtime；合成在途action；授权停止 | stop；记录控制、wait、全进程/Job、ACK/unknown | 全owned range确认退出才released；不确认则冻结 | 未执行 | 待填控制/等待/Job/进程树/状态 | BLOCKED | 缺真实owner/Job观测 |
| DSH-07 | 异常退出后状态可观察、unknown诚实、新instance | 验证故障与恢复边界 | 单独故障批准；固定owned身份；合成action | 中止/重启；采IPC、Journal、state、旧消息和副作用 | 只影响owned；unknown不假成功；新instance不重放 | 未执行 | 待填故障授权、PID/start/hash、恢复证据 | BLOCKED | 未授权故障注入 |
| DSH-08 | 独立DSH重启后Config/History/Journal正确 | 验证旧命令不重放、生产根不触达 | 独立Profile/data/IPC；前后快照；恢复负责人 | 重启前后采根/配置/History/Journal/instance/副作用 | 状态边界正确；旧代不重放；生产根无变化 | 未执行 | 待填前后清单/hash、日志、instance | BLOCKED | 无独立安装/重启许可 |

## 自动化关联与复核边界

- `npm test` 与 `npm run test:pack` 的脚本定义见候选 `package.json:42-48`；本文件不把它们的历史或主线程结果写成现场37项通过。
- 现有软件/隔离用例可作辅助：action/journal/config/navigation/supervisor/native各自证明局部逻辑；它们不能证明跨用户SID/DACL、managed Job、真实DSH Loader/Profile、物理显示/音频/睡眠或现场恢复。
- `test:native`、`simulate`、真实Helper/桌面入口、D11/D12和构建均不属于本文件已执行证据；现场执行前须另行登记授权、候选身份和恢复责任。

## 复核与停止条件

- 复核者须独立检查37个ID、每项实际证据、候选SHA、环境/授权、恢复记录和状态分类；任何缺日志/截图/系统事实或版本不一致均为`INCONCLUSIVE`，不补造PASS。
- 出现生产/共享路径、未知进程或锁、无法证明Helper/Job全范围退出、候选SHA变化、真实数据、证据落盘失败、旧动作重放、假成功或数据损坏，立即停止并保全原始对象。
- 未完成：现场37项、第二账户ACL、真实DSH/managed process、Job/崩溃恢复、跨进程Journal故障、真实设备能力、独立审计。风险：protocol3无Peer认证；file-hash-only不等于签名/运行身份；自动化不等于现场。

## 2026-11-30 续接轮次（历史保留）

- **轮次与证据**：2026-11-30（Asia/Shanghai）；证据范围限定为 `test-results/g5-final/**` 当前可读基线和当前源码指纹。当前源码 manifest 为 67 文件、SHA-256 `8CB7E32E2F17A5DF33D283670E86C69553D6938BF105F344A8858A6509D9D66C`；这不是现场 ZIP/Helper 身份证明。
- **环境等级分开**：`P`=便携/隔离证据（源码、Node、fixture、文件快照）；`W`=授权独占真实 Windows 现场（DSH、桌面、SID/DACL、Job、硬件和系统事件）。P 级结果不替代 W 级验收。
- **37 项当前状态**：IPC-01..09（9）、HELP-01..08（8）、JOUR-01..07（7）、ACL-01..05（5）、DSH-01..08（8）合计 37/37，全部 `BLOCKED`；现场实际 0/37。阻断是独立设备/授权/账户/OS 证据链未满足，不是测试失败，也不是 PASS。
- **禁止升级**：不得因为便携测试、静态审查、Mock、孤立 Helper、历史自动化、代理未完成测试或本轮文档写入而把任一 W 项改为 PASS。出现候选哈希不符、生产路径、未知进程/锁、无法证明退出或证据落盘失败时立即停止。

| G5 段 | W 级现场关系 | 当前结论 |
|---|---|---|
| A | 候选源码/身份基线 | `CONDITIONAL / BLOCKED`；无 Git 与现场候选映像链。 |
| B | IPC、ACL、协议负向现场 | `PARTIAL / BLOCKED`；37 项 IPC/ACL 仍全 BLOCKED。 |
| C | Helper/managed process | `PARTIAL / BLOCKED`；真实 Job/进程范围未验收。 |
| D | Journal/故障恢复 | `CONDITIONAL / BLOCKED`；D11/D12 及故障矩阵未运行。 |
| E | Profile-HWND | `BLOCKED`；无真实 Profile-HWND 链。 |
| F | 构建/provenance | `INCOMPLETE / BLOCKED`；隔离材料不等于 W 运行身份。 |
| G | Windows 回归与 D 项 | `PARTIAL / BLOCKED`；37 项仍未执行。 |
| H | 独立审计 | `BLOCKED`；缺未参与实施者的 W 级独立行为证据。 |

**契约**：只有逐 ID、当前候选、真实 W 环境、原始系统证据和恢复核验齐全时才可将单项改为 `PASS`；本轮不改变任何 37 项状态。
