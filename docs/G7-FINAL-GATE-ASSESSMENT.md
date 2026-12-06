# G7-FINAL-GATE-ASSESSMENT

日期：2026-12-06。对象：`dsh-task-notifier@2.2.0`（protocol 3）。HEAD：`344ac18` + 本文件提交（见 git log）。

## 当前候选身份

| 项 | 值 |
|---|---|
| Helper | 56,320 B，`E9255060836A4F84E5D84B655BC533B15C79D2BE6D2EC063027BF7EC652A8A26`（**确定性构建**） |
| ZIP | 141,201 B，32 entries，`AEE88744E28BB14B73221DA7B22D12179821B0BFD6CA397AB9D5A789BB1ED82F` |
| 构建 | `build-host.ps1` + `pin-helper-mvid.mjs`（COFF 时间戳 + MVID 由源内容哈希驱动） |

## 门禁矩阵

| 门禁 | 状态 | 依据 |
|---|---|---|
| Discovery | **VERIFIED** | 官方管理器正确识别候选包（名称/版本/manifest/32 文件/Helper/协议） |
| Installation | **VERIFIED** | 官方 `dsh plugin add file:…`，注册/清单/目录/Helper 四方一致；独立复核复现 |
| Activation | **VERIFIED** | 真实 cordis Loader 挂载官方 profile，插件 entry 真实执行（`g7-activation.mjs`，独立复核复现）；Desktop GUI 路径未验 |
| Core Function | **VERIFIED**（音频除外） | Loader 2/2（真实 Mute 持久化）+ npm 174 pass + native 17/4/10；**物理音频 BLOCKED** |
| Uninstall | **VERIFIED** | 官方 remove：目录真实删除、注册清空 |
| Reinstall | **VERIFIED** | 单实例、单注册、Helper 一致 |
| Upgrade | **BLOCKED** | 无受信旧版本包（禁止伪造） |
| Rollback | **VERIFIED** | 中断安装→官方恢复→重装成功 |
| Lifecycle | **VERIFIED** | 当前 Helper 3/3（+前批 3/3，共 6 轮记录） |
| File Cleanup | **VERIFIED** | −2,324 文件 / −1.56 MB；2,323 条 SHA-256 清单；复核修正已落实 |
| Regression | **VERIFIED** | npm 176/174/0/2、pack 7/7、native 17/4/10（清理与确定性构建后） |
| Deterministic Build | **VERIFIED** | 三构建字节一致；独立复核复现 |
| Signing | **NOT VERIFIED** | 无证书；方案与脚本就绪（`G7-CODE-SIGNING-READINESS.md`）；未伪造 |
| Independent Review | **VERIFIED** | `agent-2` 独立复核，全部七项检查完成；3 处数字问题已修正 |

## 产品状态（任务书§十四的独立门禁，全部未解决）

| 项 | 状态 |
|---|---|
| 控制面对端认证 | **NOT IMPLEMENTED**（协议 3；协议 v4 不在本候选） |
| exactly-once 跨崩溃 | **NOT PROVEN**（unknown 语义正确，无共同事务） |
| Job Object 真实生命周期 | **BLOCKED**（fail-closed 已实现，现场未验） |
| 跨用户 ACL | **BLOCKED**（无第二账户） |
| D01–D19 | **BLOCKED**（无独立设备） |
| 物理音频 | **BLOCKED**（无设备） |
| 多屏 | **BLOCKED** |
| 睡眠恢复 | **BLOCKED** |
| 正式代码签名 | **BLOCKED**（无证书） |
| （已解决）确定性构建 | **VERIFIED** |

## 六项状态汇总

| 项 | 状态 |
|---|---|
| CODE | **PARTIAL**（功能与测试全绿；协议 v4 对端认证缺失） |
| LOADER | **VERIFIED** |
| INSTALLATION | **VERIFIED**（官方管理器全生命周期；升级 BLOCKED、Desktop GUI 未验） |
| SECURITY | **PARTIAL**（fail-closed/审计投影已实现；无签名、无对端认证） |
| WINDOWS ACCEPTANCE | **BLOCKED**（D01–D19 等 11 项） |
| RELEASE | **NOT READY** |

## 发布判定

**NOT READY。** 依据：签名缺失、控制面无对端认证（协议 3 固有）、exactly-once 跨崩溃未证明、D01–D19 与跨用户/Job/音频/多屏/睡眠现场验收全部未执行。Loader 与官方安装生命周期的 VERIFIED 只证明"候选包可被官方管理器正确安装、激活并运行核心链路"，不构成产品发布就绪。
