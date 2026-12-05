# FINAL REMEDIATION BASELINE — dsh-task-notifier-v2.1-candidate

生成时间：2026-12-05T18:30+08:00（Asia/Shanghai）。整改开始前实测，全部为本轮只读命令输出，不沿用历史结论。

## 身份表

| 项目 | 实际值 | 证据 | 结论 |
|---|---|---|---|
| 包名 | `dsh-task-notifier` | `package.json` 实读 | — |
| 包版本 | `2.2.0` | `package.json:3` 实读 | 目录名 v2.1 不代表包版本 |
| 协议版本 | `3`（min=3, max=3） | `bin/dsh-notifier-host.metadata.json` protocol 字段实读；`src/helper-supervisor.js:13-14` HELPER_PROTOCOL_MIN/MAX=3 | 无协议 v4/Named Pipe 源码（host/PipeControl.cs 不存在） |
| 源码身份 | engine `682C8ED32A84C8A4228CF619C5BA41DE9DE1D8C2280EF57D05E14D11D292D33B`；action-journal `FF0D671849B2F467AFE320B46C9F0DE8485BA69D45727D97B04CE632134FD825`；action-attempts `C1B17D4F8C65559388050F8C069EFD8538DBF70CA6934F890C33BE223A6B15DF`；runtime `8EF15E28742407154FCFA72461ED65EE7D0F65D1892B8108C632160BEB6638C6`；hostlink `F15F4EF18851607376B415007E7802DEE9673E654425AE7B2E73DE2EA5B5DBAA`；settings-bridge `6387306F280D64842DD04D31BE1236F6CC9CE26AB5215ABEA83D19607607FE60`；client `D0B651767933B9E4C01291C587322CB8A5A376BECF188B565844C404B2BD0809`；NotifierHost.cs `807AABC2CDF62BDAB7A3473FD91F747B95F1459FB20C24CF6070135F68A699F4`；WindowProbe.cs `B3D3F1DF8FC13D65810D8D8BD7D976FCCAD5A5081A773875B1DF142E377E0613` | `Get-FileHash -Algorithm SHA256` 本轮实测 | 与 ORIGINAL-AUDIT-REPORT 基线一致，无外部漂移 |
| ZIP 身份 | `dist/dsh-task-notifier-2.2.0.zip`，136,880 B，32 entries，SHA-256 `7B5F4F748F66F094C615D120019F1515F59663C9B1307ED7E035F82B6E8F0806` | 本轮 Get-Item + Get-FileHash；ZIP 逐项核验沿用 2026-12-05 只读核验记录（CRC 过、manifest 闭合、与源码逐字节一致） | 整改前基线产物，整改后将保留副本再重建 |
| Helper 身份 | 56,320 B，SHA-256 `A499408006DCC0A48F05BD176414302A78C573A8F53815B0CF17503AABAD4776`；metadata `F423B10BAF45497A6577D0207BE58B5E0683BC1BE539C8BB24EA34134261480B`；provenance 三源哈希与当前 host/*.cs、scripts/build-host.ps1 一致 | 本轮实测 + metadata 实读 | Helper 与当前 C# 源码对应 |
| Git 状态 | `fatal: not a git repository`（候选/work/workspace 均无 `.git`） | `git rev-parse` 本轮实测 | 无 HEAD/分支/提交可引用；本轮将建立本地 Git 基线（见下） |
| 工作区状态 | 无 Git，无法报告 clean/dirty；以 103 文件 SHA-256 指纹代替：整体指纹见 ORIGINAL-AUDIT-REPORT §0（`B21A6D2A…B94F`） | 只读指纹计算 | 用内容清单代替 Git 状态声明 |
| ORIGINAL-AUDIT-REPORT.md | 存在，239 行 | 实读 | 本轮整改的事实依据 |

## 环境实测

Windows 11 build 26300；Node v24.19.0；PowerShell 7.7.0。生产 DSH 安装位于 `D:\AI\Deepseek Harness\resources\app.asar\dsh`（ASAR）。DSH 运行时目录 `D:\AI\dsh-data\dsh-home\dsh-runtimes\dsh-primary-runtime`（Loader 测试锚点候选，待核验）。

## 本轮 Git 基线决策（默认决策，可逆）

候选目录无 Git。依据任务书第八部分"评估建立 Git 基线的必要性……如果建立 Git：记录初始文件清单、建立可追溯的基线、记录修改前后差异"，本轮将：

1. `git init`（仅本地，无 remote，不 push）；
2. 以**显式文件清单**（禁止 `git add .` / `git add -A`）纳入：package.json、cordis.patch.yml、根文档、src/、host/、scripts/、test/、bin 元数据与 Helper、docs/*.md；
3. 创建**一个**整改前基线提交（任务书"建立可追溯的基线"即为本授权范围）；此后每项整改以 `git diff` 相对基线呈现，最终整改完成后创建整改提交；
4. `test-results/` 不入库（沿用现有 `.gitignore` 语义）。

禁止事项遵守：不覆盖远端、不 push、不创建 Release。旧 ZIP/旧 Helper 在重建前先复制到 `test-results/pre-remediation-baseline-7B5F4F74/` 保全（"不覆盖旧产物"以保全副本满足）。

## 已确认缺陷（本轮整改输入，摘自 ORIGINAL-AUDIT-REPORT）

| 编号 | 缺陷 | 关键源码位置 |
|---|---|---|
| T01/T08-P0 | Mute 临时重试被 Journal `result-ready` 截断为一次 | `src/engine.js:52-90`、`src/action-journal.js:149-157`、`src/action-attempts.js:69-79` |
| T02/T05-P0 | Profile-HWND 无可信来源，Native open 成功路径恒关闭 | `host/WindowProbe.cs:94-97`（IsTrusted(null,null)）、`host/NotifierHost.cs:967-974` |
| T03-P0 | 缺 subprocess owner 时 raw spawn 回退 | `src/runtime.js:27-31`、`src/hostlink.js:131`（默认 spawn）、`:356-369` |
| T04-P0 | Runtime diagnostics 被 SettingsBridge DTO 丢弃 | `src/runtime.js:90-96` → `src/settings-bridge.js:63-72` |
| T05-P0 | 点击导航 UI 承诺与实际能力不符 | `client.js:467-470`、`README.md:41-45` |
| T06 | Helper 身份记录失配（文档记 EA08…/54,784B vs 实际 A499…/56,320B） | `IMPLEMENTATION-STATUS.md:69` vs metadata |
| T07 | 文档矛盾（重编/未重编、Final 证据仍是 2.1.0、README 重试承诺） | `IMPLEMENTATION-STATUS.md:48-75,77-85`、`README.md:47` |
| T08 | hostlink ctrl 已恢复正确，需回归测试锁定 | `src/hostlink.js:525`、`host/NotifierHost.cs:1435` |
| T09 | ORIGINAL 12+3 原文 NOT FOUND | 全语料检索记录 |
| Loader | mute-loader / release-loader 因缺 `DSH_TEST_RUNTIME_ANCHOR/MODULES/INSTALLED_HOME` SKIP | `test/mute-loader.test.mjs:8-11`、`test/release-loader.test.mjs:8-10`、`test-results/g6-js-final.log:115,140` |
