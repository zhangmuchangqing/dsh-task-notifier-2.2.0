# DSH Task Notifier — ORIGINAL-12 全量只读审计汇总报告

审计日期：2026-12-05（Asia/Shanghai）
审计对象（唯一）：`D:\AI\dsh-data\workspace\dsh-task-notifier-v2.1-candidate`
性质：只读审计。除本文件外未创建、修改或删除任何源码、测试、配置、产物或 Git 内容。

---

## 0. 审计对象身份（实测）

| 项 | 实测值 | 证据 |
|---|---|---|
| 工作目录 | `D:\AI\dsh-data\workspace` | `Get-Location` 实测 |
| 项目根 | `dsh-task-notifier-v2.1-candidate` | 目录存在 |
| package.json | `dsh-task-notifier@2.2.0` | 实际读取（目录名含 v2.1 不代表包版本） |
| Git | `fatal: not a git repository`（候选/work/workspace 均无 `.git`） | `git rev-parse`/`status`/`log` 只读实测 |
| HEAD/分支/最近30提交/工作区是否干净 | **NOT FOUND / NOT PROVEN** | 无 Git 元数据，不能猜 |
| 当前 ZIP | `dist/dsh-task-notifier-2.2.0.zip`，136,880 B，32 entries，SHA-256 `7B5F4F748F66F094C615D120019F1515F59663C9B1307ED7E035F82B6E8F0806` | Python zipfile 实测：CRC 全过、manifest 清单闭合、32 项与当前源码逐字节一致、ZIP 内外 Helper 一致 |
| Helper | 56,320 B，SHA-256 `A499408006DCC0A48F05BD176414302A78C573A8F53815B0CF17503AABAD4776` | metadata `protocol 3–3`；metadata 内 provenance 三个源文件哈希与当前源文件一致 |
| 旧基线 ZIP | `dsh-task-notifier-2.1.0.zip` 29 entries，Helper `1632CDC2…`；**与当前源码 12 个文件不一致** | 实测；仅历史基线，不是当前候选 |
| 审计输入指纹 | 103 文件（src/host/test/scripts/docs/bin/locale + 根文档），相对路径+SHA-256 排序后整体 SHA-256 `B21A6D2AE82EB273E5174E86D17ADCF0ED4A62E3669C0C2B29BB147C5641B94F` | 只读计算 |
| 环境 | Windows 11 build 26300，Node v24.19.0，PowerShell 7.7.0 | 实测 |

工具能力恢复：文件读取、glob/grep（受限目录）、PowerShell 均可用。一次全树 grep 因 `test-results/mute-loader-*` 内 15 个失效 fixture junction 返回 rg exit 2（记录原始错误，不计为项目缺陷）；改用定向目录检索完成。

---

## 1. 报告一：原始任务追溯

**结论：ORIGINAL 12+3 的原始逐项文本、首次时间、原始验收在已检索语料中均为 NOT FOUND。**

已检索：workspace `docs/`（39 份 TASK-NOTIFIER-* 报告）、候选根文档、候选 `docs/`、最早 `dsh-task-notifier-work/`（含 2026-11-18 `IMPLEMENTATION-STATUS.md` checkpoint 与 2026-11-21 `DSH-PROJECT-TECHNICAL-HANDOVER.md`）。这两份最早材料是目标/实现/尽调记录，不是原始任务书。G3-A 矩阵自述"没有独立原始代码规格，下表是恢复定义"。因此：

- T01–T12、E01–E03 的**原始逐项验收谓词不可恢复**，本报告按任务书摘要标签审计现有实现，不补写历史需求。
- G2–G6 阶段名称存在历史漂移（2026-11-23 的 G4/G5/G6 含义与 11-25 之后的 G4/G5/G6 完全不同），已逐条按文档日期还原，不按阶段名合并计数。

---

## 2. 报告二：12 项核心任务源码审计

状态词：VERIFIED（代码+针对性测试+运行证据）/ IMPLEMENTED_UNVERIFIED / PARTIAL / DESIGNED_ONLY / NOT_IMPLEMENTED / REGRESSION（相对当前公开契约的行为回退，非历史归因）/ BLOCKED。

| ID | 主状态 | 核心证据（当前候选） | 缺口 |
|---|---|---|---|
| T01 Helper 安装与更新 | **PARTIAL** | 单句柄 PE+SHA 校验 `helper-supervisor.js:106-117`；metadata 强校验 `:211-239`；staging→版本/hash 目录、准备不激活 `:427-494`；运行验证后才 activate `hostlink.js:297-319`；fallback 只认包内清单 `helper-supervisor.js:509-529` | 真实锁定升级/磁盘满/中断/跨 Supervisor 并发安装未证明；D11/D12 BLOCKED |
| T02 打包与发布 | **PARTIAL** | `pack.ps1:27-78` + `pack-support.mjs:67-77,211-234`：allowlist、POSIX glob、依赖闭包、失败保留旧 ZIP（断言 `packaging.test.mjs:161-186`）；当前 ZIP 实测与源码逐字节一致 | 官方当前 ZIP 安装/激活原始证据 **NOT FOUND**（G6 两条 Loader 测试 SKIP：`g6-js-final.log:115,140`）；无签名 |
| T03 Approval 生命周期 | **IMPLEMENTED_UNVERIFIED** | `runtime.js:53-68` → `events.js:29-103`：asked→300ms grace→started 才投递；decided/dispose 取消；Session 对象替换隔离；重复 ask 去重 | 真实 DSH 现场未验；崩溃恢复 NOT PROVEN |
| T04 Action Attempt/Journal | **REGRESSION**（相对当前重试契约） | **确定静态反例，见下节**；Journal 状态机/claim/token/recovery 本身完整（`action-journal.js:86-195`） | 生产组合行为与文档承诺不符；引入版本 NOT PROVEN |
| T05 导航 Profile-HWND | **BLOCKED**（安全拒绝） | `WindowProbe.cs:94-97` `HasTrustedBinding` 固定 `IsTrusted(null,null)`；`Evaluate` 对 null 必 Blocked（`:40-55`）；`RaiseOpen` 在 `NotifierHost.cs:967-974` 直接 `open-failed/window-binding-untrusted`。精确措辞：**RaiseOpen 方法本身可由点击进入；不可达的是可信 FocusAsync→open-request→app-woken→navigation-submitted 成功路径** | 需要 DSH 平台提供可信 Profile/Session/PID/startTime/user 元组；JS Broker/Relay（`navigation.js`、`client.js:75-144`）已实现但被上游阻断 |
| T06 Config CAS | **IMPLEMENTED_UNVERIFIED** | `config-store.js:64-81` HMAC 内容 token；`:174-194` 锁内 revision+逐 op base 比较、clone 后补丁、post-read 验证；`commit-unknown`（`:146-171`）；ABA 是明确契约 | 真实 ConfigEditor/HMR/崩溃证据不足；G6 Loader Mute 测试 SKIP |
| T07 存储维护 | **IMPLEMENTED_UNVERIFIED** | JS 60s 维护只删 ≥24h 的 `.tmp-*`（`storage-maintenance.js:4-33`）；日志 256KiB 轮转+字段白名单（`:36-60`）；Native `MaintainStorage` 配额清扫+30s 保护（`NotifierHost.cs:1120-1154`）；Journal unknown 永不自动删（`action-journal.js:203-224`） | Native 清扫配额/锁重试无测试；`maintenanceFault` 写入 state（`NotifierHost.cs:1324`）却被 JS 投影丢弃（`hostlink.js:248-251`），故障不到 UI |
| T08 Mute 重试 | **REGRESSION** | 同 T04 反例；独立 ActionAttempts 有 200/400ms 重试（`action-attempts.js:69-79`），但生产 Journal 阻断第二次业务执行 | 见 T04 |
| T09 通知状态 | **IMPLEMENTED_UNVERIFIED** | created/queued/shown/suppressed/failed/disposed 全链路：`message.js:111-117`→`engine.js:193-238`→`history.js:12-29,255-274`；shown 必须匹配 id/instance/shownAt；failed 后迟到 paint 不复活 | 普通通知与 sound-only 的 `played` 是两条事实链（见 E11）；无共同事务 |
| T10 文档同步 | **REGRESSION** | `IMPLEMENTATION-STATUS.md:48-71` 称已重编 Helper/出包，`:75` 又称"未重新编译 Helper"；`:69` 记 Helper `EA08…/54,784B` 与当前 metadata `A499…/56,320B` 失配；`:77-85`"Final"证据仍是 2.1.0；`README.md:47` 两次重试承诺与生产链不符；`README.md:41-45` 描述的 Native wake/navigation 当前恒阻断 | docs-contract 测试（`:53-64,105-113`）只比机读常量/关键词，抓不到这些正文矛盾 |
| T11 音频许可 | **IMPLEMENTED_UNVERIFIED** | wood/semantic 确定性合成（`sound.js:19-47,131-185`）；`ensureLeapSuccessSound` 只返空不访问文件（`:187-195`）；包 allowlist 无 WAV（`package.json:57-68`，packaging 测试排除 Leap）；`AUDIO-LICENSE.md:3-11` 明确 Leap 权利未确认 | audition allowlist 仍接受 `cache/sound/leap` 路径（`hostlink.js:537`）但无生产者；真实听感未验 |
| T12 Native UX | **REGRESSION**（open 成功路径关闭） | 卡片/悬停/失败反馈/绘制回执实现存在（`NotifierHost.cs:377-385,467-477,554-565,586-597,770-780`）；但 open 成功路径因 T05 恒拒绝 | 真实桌面交互、多屏/DPI/睡眠恢复未验 |

### T04/T08 确定反例（源码静态证明，未运行复现）

1. 生产 Runtime 总是创建并注入 ActionJournal：`runtime.js:38-48`。
2. ConfigStore 未交接的 EAGAIN/EBUSY/ETIMEDOUT 映射 `retryable`：`config-store.js:146-171`。
3. 第一次业务调用返回 retryable 后，Engine 仍调用 `markResult`：`engine.js:79-90`；Journal 推进为 `result-ready`：`action-journal.js:149-157`。
4. ActionAttempts 按契约安排 200ms 后同 attempt 重试：`action-attempts.js:69-79`。
5. 第二次进入 Engine execute，记录已不是 `prepared`，在 `engine.js:52-65` 返回 `already-started`，**不会再次调用真实 persistMute**；且该失败原因可覆盖原始临时错误。

测试覆盖空洞：`action-attempts.test.js:55-66` 用裸 ActionAttempts（无 Journal）断言三次调用通过；`lifecycle-action-regression.test.js:32-39` 有 Journal 但只测成功；`:24-30` 永久失败测试显式 `actionJournal:null`。最小判别测试应为真实 Engine+ActionJournal + writer 第一次 retryable 第二次成功，断言 writer=2、最终 ok=1（需隔离临时目录，本轮未执行）。

---

## 3. 报告三：3 项增强任务

| ID | 主状态 | 证据 |
|---|---|---|
| E01 通知诊断中心 | **PARTIAL**（若要求完整中心则为 FAILED） | Runtime 生成 `diagnostics:{logFault,helper,lifecycle,generation,unknownActions}`（`runtime.js:90-96`）；但 SettingsBridge status 白名单整体丢弃该字段（`settings-bridge.js:63-72`，响应经 `:222-225` 投影）；UI 仅显 hostReady（`client.js:432`）。日志文件和内存诊断仍存在，准确说法是"诊断不通过当前 Settings DTO 暴露"。`settings-api.test.mjs:50-67` 反而断言额外字段被删除 |
| E02 事件指纹去重 | **PARTIAL**；跨进程/重启持久化 **NOT_IMPLEMENTED** | `eventIdentity` 来自 approval id 或 turn/seq/time（`events.js:61-68,82-89`）；Engine 内存 Map（`engine.js:169-187,246-249`）；无双 Runtime/重启测试（`engine.test.js:26-29` 仅同进程）。ActionJournal 的 `instance:id:attemptId` 是动作副作用身份，不是通知事件指纹，不能混称 |
| E03 Policy/Engine/Host 分离 | **PARTIAL** | 纯函数 `triggerDecision/quietForSound` 仍在 `engine.js:9-22`；Engine 同时管策略/历史/去重/动作/回执；Native 又重复实现显示与声音策略（`NotifierHost.cs:1065-1077,1185-1215`）。Runtime 注入边界清楚（`runtime.js:29-48`）。无独立 policy 模块或架构约束测试。因 E03 原文 NOT FOUND，重复安全复核本身不判 Bug |

---

## 4. 报告四：G2–G6 修复回归矩阵

| 主题 | 当前源码存续 | 前后证据等级 |
|---|---|---|
| G2 exit 优先/队列饥饿 | 存续：`NotifierHost.cs:1396-1415` 先扫 ctrl 的 exit 再处理 queue | 紧邻修复前 C# 副本/diff **NOT FOUND**；无大积压故障注入测试 |
| G2 action-applied 落盘 | 存续：写成功才关卡，失败入 `unemitted`，TickAll 重试（`:1018-1051,1366-1386`） | 前副本 **NOT FOUND**；无 Native 写盘失败注入 |
| G2 IPC 重解析 | 存续：C# exit 21（`:1485-1532`）；JS `ipc-root.js:50-138` fail-closed | G1 JS 有 2.1.0 pre-remediation 包对照（7/8 失败→14/14）；G2 C# 前副本 **NOT FOUND** |
| G2 PID 复用 | 存续：StartTime 入 state/attestation key（`:1485-1491`；`hostlink.js:237-259`） | 前副本 **NOT FOUND**；真实 PID 复用未测；state 非 OS 句柄级认证 |
| G3 IPC v4/Named Pipe/Peer 认证 | **当前未实现**。`ipc-root.js:1-16` 明示 KV 文件非 Named Pipe；metadata protocol 3–3；G3-C 文档自述 DESIGN ONLY。G7 是另一目录，不计入本候选 | — |
| G3/G5 Job/生命周期 | 部分存续：managed adapter 只认 `waitForExit()===true`（`managed-process.js:38-82`；`hostlink.js:94-114`）；**但 `runtime.js:27-31` 在 subprocess 缺失时仍允许 raw spawn（HostLink 默认 `node:child_process.spawn`），强制 Job/owner fail-closed 未完成** | 真实 Job range/breakaway/owner crash BLOCKED（`g5-lifecycle-final.test.js:163-186` 明确未启动真实进程） |
| G4/G5 Ledger | 存续且增强：prepared→claimed、owner/token、fresh disk read、revision 自增、recover fail-closed（`action-journal.js:110-194`） | **有副本级前后证据**：G5 baseline（transition 型，恢复失败静默，J02/J03 复现）→当前。跨崩溃 exactly-once 仍 NOT PROVEN（无外部副作用共同事务） |
| G4/G5 History/Quarantine | 存续且增强：truncated-tail 降级+先保全（`history.js:107-130`）；冲突 quarantine 唯一副本（`:151-167`） | **副本级前后证据**：baseline 忽略无换行尾、同名冲突可覆盖（`baseline-originals/history.js:149-160`）→当前 |
| G6 hostlink ctrl | **存续**：当前写 `root/ctrl`（`hostlink.js:508-530`），Native 只枚举 ctrlDir（`NotifierHost.cs:1435-1464`） | **回归轨迹已证**：早期 G5 baseline 本来正确写 ctrl（`baseline-originals/hostlink.js:490-493`）→ G5 final 错误副本写 IPC 根（`g5-final/provenance/package-final/hostlink.js:523`）→ G6 恢复正确。引入回归的 commit **NOT FOUND** |
| D01–D19 | 0 现场 PASS，17 BLOCKED，D11/D12 NOT RUN（未分别授权）；37 个 Windows 专项不可与 D 项混算 | — |

**G2–G6 是否引入其他回归：INCONCLUSIVE**（无 Git；G6 修复前 134/130/3/1 原始失败日志 NOT FOUND；G6 所述 flake 原始日志 NOT FOUND）。

---

## 5. 报告五：安全与可靠性横向审查

### 已确认问题（附源码位置）

1. **文件控制无对端认证**（结构性，README:67 如实声明）：instance/requestId/nonce 是关联与进程内重放控制，不是凭据；任何能写 IPC 目录的进程都能伪造控制消息。Native 只检查 instance/deadline/type（`NotifierHost.cs:1442-1461`）。
2. **raw spawn 回退**（T01）：`runtime.js:27-31` + `hostlink.js:129-134,356-369`。
3. **Mute retry 截断**（T04/T08）：见上。
4. **Profile-HWND 成功路径恒关闭**（T05/T12）：fail-closed 安全但功能不可用。
5. **maintenanceFault 不到 UI**（T07）：`NotifierHost.cs:1324` 写 state，`hostlink.js:248-251` 投影丢弃。
6. **T10 文档自相矛盾 + 产物身份失配**：见报告二。
7. **Journal unknown 永不自动清理 + 容量满拒绝新动作**：`action-journal.js:86-107,203-224`——安全设计，但长期 unknown 积压无对账出口。

### 已排除/如实声明的边界

- ConfigStore 未深合并 inherited **不构成继承丢失**：安装版 ConfigEditor 的回调收完整 entry raw 并整体替换（`dsh-config-editor/src/index.ts:87-147`）。
- ACL fail-closed 正确：Deny 不救 Allow、外来 owner/写权限拒绝（`acl-verifier.js:45-71`；6/6 单测本轮通过）。
- 当前候选 ZIP 内外 Helper 与 metadata 三方一致；ZIP 与当前源码逐字节一致（独立复核 C00-C02 实测 exit 0）。

---

## 6. 报告六：测试证据矩阵

### 本轮实际运行（唯一本轮 PASS 来源）

`node --test` 9 个零外部副作用文件，cwd=候选根，退出码 0：
**47 tests / 47 pass / 0 fail / 0 skipped**（842ms）。覆盖：action-attempts、approval-lifecycle、config-store、events、navigation、acl-verifier、g5-owned-range、g5-profile-policy、docs-contract。
**边界**：不覆盖 T04 生产反例、T05/T12 正向 open、E01 DTO、双进程去重、Native 配额。

### 另做的只读非测试检查

- PowerShell 3 个 `.ps1` 仅语法解析（Parser.ParseFile），全部 0 错误。
- ZIP/Helper/metadata/源码指纹只读核验（见第 0 节）。

### 历史 G6 结果（仅历史，不冒充本轮 PASS）

| 来源 | 结果 | 等级 |
|---|---|---|
| `g6-js-final.log:173-180` | 168 tests / 166 pass / 0 fail / **2 skip**（两条正是 mute-loader 与 release-loader） | B：原始 console |
| `g6-pack-final.log:14-21` | 7/7 | B |
| `g6-native-final.log:44-63` | native 17/17、engine 4/4、ux 10/10 | B（会启动隔离 Helper，不覆盖桌面/Peer/Job） |
| `native-regression.json` 等 JSON | 17/4/10，绑定 Helper `A499…`、protocol 3、2026-12-02 | A（窄范围结构化） |
| G2 的 120/120、G4 的 134/133/0/1、G6 修复前 3 失败 | 报告级 | C |
| G6 修复前原始失败日志、flake 原始日志 | **NOT FOUND** | — |

### 明确不运行项（只读边界原因）

- `npm test` 全量：含临时文件/仓库 test-results 写入、PowerShell 打包、Loader profile 写入、Native Helper 启动。
- `npm run test:pack` / `build:host` / `pack:zip`：写候选产物。
- Native/Loader/桌面测试：启动 Helper、Electron 载体或桌面组件。
- D01–D19、D11/D12、跨用户、真实 Job：需独立设备与授权。

---

## 7. 完成率（按用户指定权重）

原始 12 项逐项文本 NOT FOUND，以下比率是**按任务书摘要标签的暂定估算**，不是历史原始需求的精确完成率：

| 状态 | 项 | 权重和 |
|---|---|---:|
| REGRESSION | T04、T08、T10、T12 | 0 |
| BLOCKED | T05 | 不计 |
| PARTIAL | T01、T02 | 1.0 |
| IMPLEMENTED_UNVERIFIED | T03、T06、T07、T09、T11 | 3.5 |
| **原始 12 项** | | **4.5/12 = 37.5%**（区间：若 G7 目录的 Pipe 源码不外推、且 E01/E03 按最严口径，实际完成区间约 37.5%–52%） |
| **3 项增强** | E01/E02/E03 均 PARTIAL | **1.5/3 = 50%** |
| **G2–G6 整改** | 主题存续但多数无 commit/前副本证据；hostlink ctrl 与 G5 Journal/History 有副本级前后证据 | 逐主题报告，**不合并为单一完成率** |
| **自动化验证完成率** | 本轮零副作用子集 47/47；按"有针对性测试且本轮通过"口径仅覆盖部分子行为 | **0/12 项完整任务通过；子行为覆盖见第 6 节** |
| **产品级验收** | 官方安装 INCONCLUSIVE（旧安装包用旧 Helper `EA08…/1632…`，不可继承给当前 `A499…`）；全量现场 NOT READY | **NOT READY** |

BLOCKED（T05）不计入已完成，单独报告。

---

## 8. 最终判定（Q1–Q10）

**Q1 最初 12 项实际完成多少？**
按完整验收口径 **0 项 VERIFIED**。有大量真实实现（T03/T06/T07/T09/T11 源码+测试在），但原始验收谓词不可恢复、且 T04/T08 有已证实缺陷，故无一可判完整完成。

**Q2 哪些只是写了代码没真正验证？**
T03（真实 DSH 未验）、T06（真实 ConfigEditor/HMR）、T07（Native 配额）、T09（现场）、T11（听感）——均为 IMPLEMENTED_UNVERIFIED。

**Q3 哪些只有文档没有实现？**
IPC v4/Named Pipe/Peer 认证（G3-C DESIGN ONLY，本候选未实现）；D01–D19 现场验收（仅计划/矩阵）。

**Q4 哪些历史修复仍存在？**
G2 四项（exit 预扫、unemitted、reparse 拒绝、PID startTime）、G5 Journal claim/token/recovery、G5 History tail/quarantine、G6 ctrl 路径修复、G6 unknown 终态时间戳——均在当前源码（附第 4 节行号）。

**Q5 哪些历史修复发生回归？**
**一条有副本证据**：hostlink ctrl 路径"早期正确 → G5 final 写错 IPC 根 → G6 恢复正确"，引入 commit NOT FOUND。
另两条为**相对当前公开契约的行为回退**（不冒充历史归因）：T04/T08 Mute retry 被生产 Journal 截断；T12 Native open 成功路径关闭。
无 Git，不能断言其他历史修复已回归或未回归（INCONCLUSIVE）。

**Q6 G2–G6 实际解决了多少原始问题？**
NOT PROVEN。原始 12+3 不可恢复、无 commit 绑定，无法给出精确数量；只能逐主题给出上表存续矩阵。

**Q7 最严重的五个真实缺陷？**
1. T04/T08：生产 Mute 临时重试被 Journal `already-started` 截断（`engine.js:52-90` + `action-journal.js:149-157`）。
2. T05/T12：Profile-HWND 无可信来源，Native open 成功路径恒关闭（`WindowProbe.cs:94-97` + `NotifierHost.cs:967-974`）。
3. T01：缺 subprocess owner 时 raw spawn 回退，Job/range 保障不完整（`runtime.js:27-31`）。
4. T10：实施文档自相矛盾 + Helper 身份记录失配（`IMPLEMENTATION-STATUS.md:48-71` vs `:75`、`:69` vs 当前 metadata）。
5. E01：Runtime diagnostics 被 SettingsBridge DTO 整体丢弃，无诊断中心数据链（`settings-bridge.js:63-72`）。

**Q8 还需修改多少项？**
按任务书标签：T04/T08（修 Journal 状态机或重试语义 + 集成测试）、T05（平台提供可信绑定或明确降级声明）、T10（文档对齐）、E01（DTO/UI 数据链）为可直接修的代码/文档项；T01/T02/T03/T06/T07/T09/T11/T12 主要缺验证环境；G3-C v4、签名、D01–D19 需另行授权。

**Q9 当前版本是否具备正式发布条件？**
**否，NOT READY。** 依据：两个 Loader 测试在当前候选原始 G6 日志中 SKIP；既有安装包证据全部绑定旧 Helper（`1632…`/`EA08…`），不可继承给当前 `A499…`；T04 缺陷影响生产 Mute；无签名；D01–D19 全部无现场 PASS。独立复核 10a=INCONCLUSIVE、10b=FAILED（对"发布条件成立"的拟结论）。

**Q10 剩余完整工作清单？**
1. 恢复或由用户重申 ORIGINAL 12+3 原始验收，建立需求→代码→测试映射。
2. 修 T04/T08：Engine 对 retryable 结果不 markResult（保留 started 待重试），或 Journal 允许 result-ready 回退；新增真实 Engine+Journal+retryable 集成测试（writer=2、最终 ok=1）。
3. T05/T12：获取 DSH 平台可信 Profile-HWND 元组，或在文档明确"点击导航未实现"并从 UI 移除该承诺。
4. T01：缺 owner 时 fail-closed 而非 raw spawn（或文档如实声明降级）。
5. E01：将 diagnostics 列入 status DTO 白名单并做 UI 中心（含 Journal status、History degraded、maintenanceFault）。
6. T10：修正 IMPLEMENTATION-STATUS/README 的 Helper 身份、重试承诺、open 路径描述；扩展 docs-contract 检测正文矛盾。
7. 补测试：Native MaintainStorage 配额/故障投影、双 Runtime 通知去重、磁盘满/锁恢复故障注入。
8. 在授权隔离环境重跑 mute-loader/release-loader（需 DSH_TEST_* 锚点）、npm test 全量、test:pack、test:native。
9. 用当前 ZIP（`7B5F…0806`）完成官方 plugin manager 隔离安装+激活+客户端证据。
10. 签名/provenance 信任链（无基础设施则保持 BLOCKED）。
11. D01–D19 现场验收（D11/D12 分别授权）。
12. 若需可归因的回归管理，引入 Git 仓库并固化当前基线。

---

## 9. 证据编号汇总

| 编号 | 检查 | 状态 |
|---|---|---|
| E01 | 工作区/版本/Git 只读核验（git 均非仓库） | VERIFIED（限"元数据不存在"） |
| E02 | ZIP×3、Helper、metadata、103 文件指纹只读核验 | VERIFIED |
| E03 | 本轮零副作用测试 47/47（9 文件，exit 0） | VERIFIED（仅所列子行为） |
| E04 | PowerShell 3 脚本语法解析 | VERIFIED（仅语法） |
| E05 | `npm test` 全量/test:pack/build:host/Native/Loader/现场 | INCONCLUSIVE（只读边界，主动未执行） |
| E06 | ORIGINAL 12+3 原始文本检索 | NOT FOUND（已检索语料）；绝对不存在 NOT PROVEN |
| E07 | 独立复核（v21-independent-review，未参与实现的独立 Agent，只读） | 已完成；其 C00-C02 实测 exit 0；本报告按其修正了 RaiseOpen"方法不可达"措辞与 E01"完全无诊断"措辞 |
| G01 | 工具缺口 | 一次全树 rg 因失效 fixture junction exit 2（原始错误已记录）；pstack_review 专用预设在本运行时不可用，独立门槛改由继承父路由的未参与实现子 Agent 承担 |

## 10. 未做项与默认决策

- **本次未做**：未运行任何会写候选产物/启动 Helper/需要外部 DSH 载体的测试与构建（E05，只读边界）；未创建七份独立报告（用户改选单文件）；未修改 Git。
- **默认决策（可逆）**：报告路径定为 `docs/ORIGINAL-AUDIT-REPORT.md`（目标文件写入前实测不存在）；REGRESSION 一律限定为"相对当前公开契约"，不归因历史提交。
