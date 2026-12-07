# G15-GATE-05-SIGNING

状态：**BLOCKED**（实测确认：0 证书、signtool 未安装）。

## 现有签名验收方案（证书到位后执行）

1. `signtool sign /fd SHA256 /td SHA256 /tr http://timestamp.digicert.com bin\dsh-notifier-host.exe`
2. `signtool verify /pa /all bin\dsh-notifier-host.exe`
3. `Get-AuthenticodeSignature bin\dsh-notifier-host.exe` → Status=Valid, TimeStamperCertificate≠null
4. 确认签名后 Helper 仍能通过 `npm run test:pack` 和 `pipe-native`
5. 确认签名后 SHA-256 与签名前不同（签名附加数据），metadata 需更新
6. 脚本：`docs/G7-CODE-SIGNING-READINESS.md` §CI/CD

## 证书要求

OV/EV Code Signing、EKU=Code Signing、SHA-256、RFC 3161 TSA、私钥 HSM/令牌（EV 强制）。
