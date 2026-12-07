# G10-SIGNING-READINESS

日期：2026-12-07。**无证书，保持 BLOCKED。**

## 证书采购清单

| 项 | 推荐 | 说明 |
|---|---|---|
| 类型 | EV Code Signing | SmartScreen 免除信誉积累期；私钥强制 HSM |
| CA | DigiCert / Sectigo / GlobalSign | 任选一家受信任根 |
| EKU | Code Signing (1.3.6.1.5.5.7.3.3) | 必须 |
| 平台 | Windows | 必须 |
| 有效期 | 1–3 年 | 按发布计划 |
| 成本 | ~$300–700/年 | EV 较高 |

## 签名脚本（证书到位后）

见 `docs/G7-CODE-SIGNING-READINESS.md` §CI/CD——`scripts/sign-helper.ps1` 草案就绪。

## 签名后完整性检查

```powershell
$sig = Get-AuthenticodeSignature bin\dsh-notifier-host.exe
assert $sig.Status -eq 'Valid'
assert $sig.SignerCertificate.Thumbprint -ne $null
assert $sig.TimeStamperCertificate -ne $null
```

## 私钥保护

- EV：HSM/令牌强制。
- OV：PFX 文件加密存储于安全位置；密码不入仓库。

## 判定

**Signing = BLOCKED（无证书）。** 不得伪造。
