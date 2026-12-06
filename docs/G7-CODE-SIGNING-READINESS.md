# G7-CODE-SIGNING-READINESS

日期：2026-12-06。**当前状态：无签名（未伪造、未自签冒充）。**

## 现状

- Helper 与 ZIP 均无 Authenticode 签名；metadata `provenance.trust='file-hash-only'`（不提供发布者身份）。
- 本机无代码签名证书（`Get-ChildItem Cert:\CurrentUser\My` 无 Code Signing EKU 项；未访问任何证书存储进行写操作）。

## 签名方案（准备就绪，待证书）

| 对象 | 方案 |
|---|---|
| Helper EXE | Authenticode `signtool sign /fd SHA256 /td SHA256 /tr <RFC3161 TSA>` |
| ZIP | 同上（签名 .zip 作为 PE 不适用；替代：对 ZIP 附带 `.sha256` 清单 + 对 Helper 签名；或改用 catalog 签名——建议只签 Helper + 提供 ZIP 清单签名文件） |
| 时间戳 | RFC3161 TSA（必须；否则证书过期后签名失效）。主/备两家 TSA。 |
| 验证 | `signtool verify /pa /all` + PowerShell `Get-AuthenticodeSignature`（Status=Valid，TimeStamper 有效） |

## 证书要求

| 项 | 要求 |
|---|---|
| 类型 | OV 或 EV 代码签名证书（EV 免除 SmartScreen 信誉积累期）；证书私钥保管在 HSM/令牌（EV 强制） |
| EKU | Code Signing (1.3.6.1.5.5.7.3.3) |
| 主题 | 与发布者身份一致的法人实体 |

## CI/CD 集成（脚本就绪）

```powershell
# scripts/sign-helper.ps1（草案；证书到位后启用）
param([string]$PfxPath,[securestring]$PfxPassword,[string]$TsaUrl='http://timestamp.digicert.com')
$signtool = "$env:WindowsSdkVerBinPath\x64\signtool.exe"   # 或定位已安装 Windows SDK
& $signtool sign /f $PfxPath /p $PfxPassword /fd SHA256 /td SHA256 /tr $TsaUrl bin/dsh-notifier-host.exe
& $signtool verify /pa /all bin/dsh-notifier-host.exe
```

签名后 `build-host.ps1` 需把 `provenance.trust` 从 `file-hash-only` 升级为 `authenticode` 并记录证书指纹（Thumbprint）+ TSA，**不得**在无证书时预写。

## 证书轮换/过期

- 签名必须始终带 RFC3161 时间戳：TSA 有效期内签名永久有效。
- 轮换：新旧证书并行签名一个过渡版本（双签名 /s3 机制或分别发布），Supervisor 信任清单同时列两哈希后切换。
- 过期：只要时间戳有效，旧签名继续验证；新构建必须换用未过期证书。

## 判定

**Signing = NOT VERIFIED（无证书，BLOCKED 等待采购）**。本候选的信任模型保持 `file-hash-only`，README/audit 已如实声明。
