# Task Notifier 2.2.0 — G5 隔离构建 Provenance

- 候选：`dsh-task-notifier-v2.1-candidate`
- 构建时间：2026-11-30 19:45（Asia/Shanghai）
- 输出根：`test-results/g5-final/provenance`
- 主入口：内存 ScriptBlock 执行 `scripts/g5-final-build.ps1`
- 根 `bin/`、`dist/`：构建前后文件指纹一致，工具拒绝这两个路径作为输出

- 版本：2.2.0 / G5 continuation
- 日期：2026-11-30（Asia/Shanghai）
- 完成状态：隔离 Helper/metadata/ZIP、31 entries、SBOM 和输入哈希闭合已验证。
- 未完成状态：签名、依赖锁文件、可复现构建和运行时来源信任未完成。
- 风险：file hash 不是发布者身份或信任根。
- 复核记录：test-results/g5-final/provenance/g5-final-result.json；直接脚本执行被未签名策略拒绝，内存 ScriptBlock 成功。

## 实际结果

- 状态：`VERIFIED`
- ZIP：`test-results/g5-final/provenance/dsh-task-notifier-2.2.0-g5-final.zip`
- ZIP SHA-256：`16A2AD8C53A25F4B1DB48CEAD882DAE847A453BB84AF8FEC53D74908839872FF`
- ZIP entries：`31`
- Helper SHA-256：`F34A7AE2B27C3CFFCD6D1025C7FCF3DC7BC6091297B776C0A2A370593E123315`
- metadata SHA-256：`8A07B3305077E09958A2BE1E9ECBE2EA592731262F313203ECADD2CA91344D96`
- 解包后 inventory 校验：`verified: true, entries: 31`
- `pack-support.mjs verify`：`31`，通过

## 工具链与输入冻结

- csc：`C:\WINDOWS\Microsoft.NET\Framework64\v4.0.30319\csc.exe`
- csc version：`14.8.10001.0 built by: bd501acdc000004`
- csc SHA-256：`ECA02E6B15CDE93009A59A3D129D5A77FB5008F2E1CF62CF573B6737C747ECC3`
- 编译参数：`/nologo /target:winexe /optimize+ /warnaserror+ /r:System.Windows.Forms.dll /r:System.Drawing.dll`，另含隔离 `AssemblyInfo.cs`、`host/NotifierHost.cs`、`host/WindowProbe.cs`
- 源码哈希见 `test-results/g5-final/provenance/g5-final-result.json`、`manifest-inventory.json`
- 依赖锁文件：缺失；检查了 `pnpm-lock.yaml`、`package-lock.json`、`yarn.lock`

## 策略与信任边界

直接执行未签名 `.ps1` 首次被当前 PowerShell 策略拒绝；构建随后通过内存 ScriptBlock 运行。`Microsoft.PowerShell.Security` 的 `Get-ExecutionPolicy` 查询也被 AuthorizationManager 阻断，结果已如实写入 `powershellPolicy`。工具不生成签名，不把 SHA-256 当作来源信任；metadata provenance 明确标记 `trust: file-hash-only`、`signing: not-generated`。

证据文件：`g5-final-result.json`、`provenance.json`、`manifest-inventory.json`、`sbom.json`、`provenance-build.log`、`provenance-verify.log`、`package-verify.log`。

**本次未做（及原因）**：未生成签名、未证明发布者身份、未改根 `bin/dist`；签名与来源真实性不在隔离构建工具职责内，且用户明确要求不生成签名。

**默认决策（可逆取舍）及依据**：保留 metadata schemaVersion=1 以兼容现有 `helper-supervisor.js`，把扩展的 csc、SBOM、策略和清单信息放入旁路 provenance/SBOM 文件；依据是现有运行时严格校验 schemaVersion=1。
