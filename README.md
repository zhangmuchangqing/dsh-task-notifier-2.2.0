# 通知提醒 / DSH Task Notifier 2.2.1

Windows Desktop 通知插件，提供三种通知事件：`chat.completed`（回复已结束）、`chat.failed`（运行失败）、`task.confirmationRequired`（仍待确认的审批）。回复已结束不证明整个任务目标或待办均已完成；点击不会自动审批或重跑任务。看板事件没有生产适配器，配置中保留的 task 开关用于兼容，不表示看板通知已实现。

本目录对应 **2.2.1 发布版本**。设置页使用 DSH 原生卡片、开关、分段控件与语义令牌，Windows 通知卡片使用对应的原生视觉层次；协议 4、安全配置写入、审批和动作生命周期保持不变。下文区分源码契约、局部验证和仍待最终验收的能力；最终版本、源码指纹、Helper SHA-256、环境和测试结果由集成报告记录。

## 使用与默认行为

在隔离安装并启用后，在「设置 → 通知提醒」调整偏好。默认 `always`（始终提醒）、`wood`（合成轻木音）、成功 8 秒、失败 25 秒、待确认 0 毫秒（保持）、最多 3 张。可显式选择 background；精确托盘状态仍未验证，tray-only 在界面禁用，最小化不等于托盘。

卡片不主动抢焦点；悬停可暂停倒计时，同来源卡片可更新内容，保持卡片在满栈时受保护。勿扰与聚焦规则控制声音，不将静音推断成未显示。音量由 Windows 管理。声音可选择 wood、semantic（经典电子）、system 或 none。

设置页分为「常规设置」「通知事件」「提示音」以及可展开的高级选项、测试和历史。五项事件偏好均可编辑，其中任务完成和任务失败仅保存兼容偏好，不会触发看板通知。输入显示有效范围；无效草稿与测试通知回执可同时查看。主题跟随系统时，单独的主题选择不可编辑。

以下可机读摘要由文档契约测试与实际导出核对，不能代替原生验收：

<!-- docs-contract:start -->
```json
{
  "version": "2.2.1",
  "defaults": {
    "trigger": { "mode": "always" },
    "appearance": { "width": 380, "opacity": 0.97, "position": "bottom-right", "followTheme": true },
    "behavior": { "durationMs": { "success": 8000, "failure": 25000, "confirm": 0 }, "stackLimit": 3, "pauseOnHover": true },
    "sound": { "enabled": true, "scheme": "wood", "quietWhenFocused": true, "quietWhenDoNotDisturb": true },
    "advanced": { "historyLimit": 200 }
  },
  "eventKinds": ["chat.completed", "chat.failed", "task.confirmationRequired"],
  "helperProtocol": { "min": 4, "max": 4 },
  "navigationProtocol": 3,
  "settingsRoutes": ["GET /api/task-notifier/config", "GET /api/task-notifier/history", "GET /api/task-notifier/status", "POST /api/task-notifier/clear", "POST /api/task-notifier/config-save", "POST /api/task-notifier/replay", "POST /api/task-notifier/test"],
  "navigationRoutes": ["POST /api/task-notifier/navigation/claim", "POST /api/task-notifier/navigation/poll", "POST /api/task-notifier/navigation/release", "POST /api/task-notifier/navigation/result"],
  "historySchema": 2,
  "deliveryStates": ["created", "queued", "shown", "suppressed", "failed", "disposed"]
}
```
<!-- docs-contract:end -->

## 显示、唤醒与导航是不同事实

新记录以 created 开始；queued 需要成功写入 Queue 的证据。shown 需要匹配通知、Native 实例与真实绘制回执。进程启动、就绪、入队或窗口存在都不能代替 paint。关闭后保留已验证绘制事实；卡片显示不证明用户看见或读过。

`app-woken` 与 `navigation-submitted` 是为本协议定义的回执状态。**当前版本没有可信的 Profile-窗口绑定来源，因此原生卡片不提供点击打开/导航入口**：open 按钮在无可信绑定时禁用（`OpenAvailable` 门控），点击卡片不会发出导航请求，也不会伪造已唤醒事实。会话跳转请使用设置页通知历史中的「打开会话」（直接调用官方 `uiWorkspace.openSession`，不经过原生窗口信任）。若未来平台提供可信绑定，原生入口将随同一门控自动恢复。本版不报告 CONTENT_LOADED；结果未知一律返回 submission-unknown，不会伪造会话加载成功。

Protocol 3 的点击以 `attemptId`、实例和统一 deadline 关联。导航先 offer，再 claim，未 claim 的 offer 可释放/过期重派；claim 是不可逆提交栅栏，丢失响应会成为 `submission-unknown`，不自动重派以免重复导航。Client 的 Desktop 能力检查不是对同一 owner 内所有调用者的强身份认证。

**Runtime 世代栅栏：** 每次 Runtime 启动生成新的世代（启动时间 + 已验证 Helper 实例）。点击时间早于本世代的动作请求**不会执行**：它可能属于已经处理过该点击的上一个进程，重放会造成重复副作用。这类请求会收到明确的 `stale-attempt` 失败结果，卡片恢复为可重试——用户重试会产生新的 attemptId 与时间戳，因而被正常接纳。代价是：Runtime 崩溃重启后，遗留卡片上的第一次点击需要重试一次，而不是被静默重放。

Mute 使用同一配置写入口。只有明确临时且未交接的失败才有有限退避；当前初次调用后最多两次业务重试，延迟 200/400 ms，并受 attempt deadline 限制。永久拒绝与未知提交不盲写。传输结果重发不会重新执行配置修改；用户手动重试创建新的 attempt。

## 配置与兼容

设置页复用 DSH 已认证、owner-only 的 Connection HTTP carrier，没有新增端口。Host 通过 DSH 随附的 Schemastery 将 `filters.mutedSessionIds` 声明为热更新字段，静音写入可保留发起操作的 Runtime。客户端使用本插件配置路由。GET config 返回 `{config,revision,writable}`；POST config-save 使用 `{revision,ops:[{path,value,base}]}`，仅允许已定义叶路径。旧 `{config,expectedRevision}` 整对象写入返回 `upgrade-required`，需要刷新旧页面。

revision 是 `v1.<64 hex>` 的实际快照 token：基于 entry ID、原始配置和 inherited 层，使用 editor 生命周期内的密钥计算；保存时在 ConfigEditor 的 change 回调内再次比较。它不是持久单调 generation，内容回到原样的 ABA 不会被当成不同版本，editor 重建也会令旧 token 失效。路径补丁保留未编辑字段；冲突保留草稿并返回可用的冲突字段。表达式控制的路径拒写。缺少权威快照时只读。

配置写入已交接给 ConfigEditor 后若取消、重载或无法观察确认，结果为 `commit-unknown`。这不是保存成功，也不是确定未保存；先刷新权威配置再决定是否重试。UI 保留草稿，获取最新快照；放弃草稿会重新读取。450 ms 自动保存只在有效且未暂停的草稿上触发，拒绝后停止自动循环。

V1 timeoutMs、dedupeMs、sound:boolean、mutedSessionIds 与旧事件键继续按现有规则读取迁移，启动不主动写回或触发重组。历史使用独立 `notifications-v2.jsonl`；旧 `notifications.jsonl` 是只读基线，当前文件不存在时可读它，首次成功写入可将可读基线带入新快照。旧原件不覆盖，历史旧时间/状态不升级为新的 Native 验证证据。清空只写当前历史，不能作为删除旧基线的声明。

## Helper、存储与已知限制

Supervisor 以包内 metadata 为信任起点，核对 SHA-256、字节数、PE/CLR 架构、平台、协议范围和运行镜像路径，再采用版本/哈希目录。协议目标为 4；旧平铺 EXE 的存在、mtime 或相同大小不构成信任。新版本健康确认前不把准备完成当激活完成；只有包内可信清单允许且再次验证通过的兼容版本才可回退，无可信版本就失败。哈希不是发布者签名，也不能防御能改写整个用户包和清单的同用户代码。

本地候选验证必须使用候选 EXE、metadata 和独立的 Supervisor/IPC/data 根；显式测试路径可以绕过生产默认 Supervisor，所以 raw-spawn 测试成功不代表生产受管启动链已通过。版本化安装、锁定、磁盘满、安装中断和新版本失败后的恢复需要对应故障注入，不能从文件复制成功推断通过。

持久数据默认位于 `DSH_HOME/task-notifier/<profile-hash>`；IPC 默认位于 `DSH_HOME/task-notifier/<profile-hash>/ipc/<profile-hash>/protocol-3`，可用 `DSH_NOTIFIER_DATA_DIR` / `DSH_NOTIFIER_RUNTIME_DIR` 隔离。

**安全模型（不要高估）：** 这里的“IPC”是同一用户共享目录中的小型 KV 文件投递，**不是** Named Pipe 或套接字，**没有对端身份认证**。实例 ID、卡片 ID、尝试 ID 只用于**关联**（防串线和重复执行），不能当作凭据：任何能写该目录的进程都能写这些文件。启动时会校验 IPC 根不是重解析点、规范化路径稳定、位于允许的基目录内，并在诊断中如实报告 ACL 依据（用户私有位置或未验证）。这不构成跨用户隔离的证明，也不应存放额外会话正文。
## 版本兼容与安装

公开发布页提供 `dsh-task-notifier-2.2.1.zip`。下载后完整解压到长期保留的独立目录，在 DSH **插件 → 添加插件 → 本地目录** 中选择直接包含 `package.json` 的文件夹并启用。ZIP 内的 Helper 未做 Authenticode 签名；安装前应核对发布页的 SHA-256，Windows 可能显示未知发布者提示。

本版本使用 **协议 4**（Named Pipe 控制通道），与旧版本使用的协议 3 **不兼容**。不支持从 protocol 3 直接升级。

**不要直接覆盖安装。** 应先卸载旧版本，确认旧 Helper 进程已退出，再全新安装本版本。

安装 2.2.1 后，以下用户数据将自动保留（位于 `DSH_HOME/task-notifier/` 目录，不随协议变更）：

- 通知历史（`notifications-v2.jsonl`）
- 静音配置（DSH 配置文件）
- Action Journal（`actions-v1/`）

卸载旧版本不会自动删除这些数据。如需备份，可复制 `DSH_HOME/task-notifier/` 目录。完整安装政策见 [INSTALLATION-COMPATIBILITY-POLICY](docs/INSTALLATION-COMPATIBILITY-POLICY.md)。

- History 默认 200 条、可配 20–2000，单条 8 KiB、快照 4 MiB，原子替换并用排他锁；崩溃遗留锁不会被自动抢占，需确认无写者后人工恢复。
- 绘制/关闭证据只对**本进程已验证过的** Helper 实例和 PID 成立。重启后残留的回执不会被当作绘制证明；跨实例的事件会被跳过并保留在磁盘上供检查，不会被删除或采信。
- JS 日志按约 256 KiB 轮转至一个 previous；写失败以内存诊断保留。状态 API 当前只投影有限状态，不等于完整诊断中心。
- 当前轻量维护仅轮扫已知目录、清理至少 24 小时的特定 .tmp-* 残留，每次有扫描预算。它不删除活动 KV、WAV、历史或 Helper。
- 原生诊断日志按 256 KiB 轮转。拒绝项按数量、总字节和年龄清扫。回执和事件保留至少 30 秒供活动交付结算，随后按配额和年龄清扫。锁定项会在后续清扫重试。旧 Helper 版本留待确认所有使用方退出后维护。
- 窗口识别模糊时拒绝猜测；托盘、系统勿扰范围、主显示器之外的布局、混合 DPI、睡眠恢复仍需真实桌面验收。原生卡片点击打开因无可信 Profile-窗口绑定而禁用（见「显示、唤醒与导航」）；设置页历史的「打开会话」是当前唯一会话导航入口。Windows 之外不提供相同原生能力。

## 音频与许可证

2.2 分发包不包含 Leap 或其他第三方录音。此前 Leap 来源和再分发/商用/归属条件未确认，插件 MIT 不授予其权利；原用户资源保持不动。wood 和 semantic 使用项目合成 WAV，system 使用 Windows alias，none 静音。兼容的 ensureLeapSuccessSound 导出返回空值且不访问文件；本版没有自定义音频导入功能。详情见 [音频许可决策](AUDIO-LICENSE.md)。

## 候选验证、打包和隔离安装

开发命令仅在候选副本使用，发布包只保留 manifest 所列生产文件，不包含开发源码宿主目录、脚本、测试或运行残留。Node 测试会写隔离临时目录；Native 测试会启动隔离进程并弹卡，需有真实交互桌面。

```powershell
node --test test/docs-contract.test.mjs
npm test
npm run test:pack
npm run build:host
npm run test:native
npm run pack:zip
```

build:host 为 Framework C#5 构建并生成候选 metadata；不要把旧 EXE 的历史测试当当前源构建结果。pack:zip 使用 package manifest 展开 POSIX 路径，强制含 package.json、验证模块/资源/Helper 闭包，生成 ZIP，再独立解压并逐文件比对和验证。ZIP 生成或静态加载验证均不等于 DSH 安装成功。

正式验证另将生成 ZIP 解压到新的临时目录，在独立 DSH 测试 profile 中，通过官方「插件 → 添加插件 → 本地目录」或官方 plugin manager 安装解压目录；不得手改 profile 文件。记录管理器的 saved/applied/restart-required 和实际激活/客户端结果。未获单独生产部署批准，不在当前在用 profile 安装或覆盖，也不替换其运行 Helper。

回滚只使用保留的已验证兼容包/Helper，通过官方管理器在已授权的测试 profile 切换；确认旧实例退出后才处理文件。不能把不明旧 EXE 自动加入信任，不能将 schema 2 历史交给旧写者重写，不能删旧历史或批量终止同名进程。当前目录无可靠 Git 回滚点，使用内容清单和独立备份。

## 验证记录

文档契约测试只校验当前导出的默认值、事件/API/协议/历史枚举和本说明一致，使用内存配置替身，不证明 DSH Loader、Native 窗口或可安装性。局部测试与最终集成结果分别列入 [实施状态](IMPLEMENTATION-STATUS.md)；独立安装、真实 Desktop、各 DPI/显示器、崩溃/升级和睡眠恢复没有当前版本证据时必须标记未验证。最终版本与运行环境证据由集成负责人追加。
