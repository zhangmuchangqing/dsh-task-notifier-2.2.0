# G11-ARTIFACT-INTEGRITY-REPORT

日期：2026-12-07。

## 冻结身份

| 项 | 值 | 核验 |
|---|---|---|
| Helper | 67,584 B, SHA256 8595B2EF6EC2318B514E6AFACAF64ACEDB1DE099F2EF691A56852670D36D920C | ✅ metadata 声明=实测 |
| ZIP | 150,351 B, 33 entries, SHA256 A701B01411A1868749074AC25112CCC9B1F4648C72A674A791290D592ABF74AB | ✅ 33/33 逐字节与源码一致（本轮修复 metadata 同步后 0 mismatch） |
| protocol | 4–4 | ✅ |
| Git commit | 9c8558088a084912fec7bb29028f281804d22c8f（冻结源码=6806f8a） | ✅ |

## ZIP 逐条目验证

本轮使用 `[IO.Compression.ZipFile]::OpenRead` 对 33 entries 逐条计算 SHA-256 并与当前源文件比较。初始发现 1 处 mismatch（`bin/dsh-notifier-host.metadata.json`，因 G9 后续 build-host.ps1 运行更新了本地 metadata 但未重打包），已通过重打包修复。修复后 **0 mismatches**。

## provenance 链

metadata `provenance.sources` 三源（NotifierHost.cs、WindowProbe.cs、build-host.ps1）与当前源文件 SHA-256 一致。

## 敏感信息扫描

全项目跟踪文件扫描 `api[_-]?key|password|BEGIN (RSA|EC) PRIVATE|ghp_` — 命中 2 处，均为签名脚本的参数占位符（`$PfxPassword`）和测试 fixture，**非真实凭据**。
