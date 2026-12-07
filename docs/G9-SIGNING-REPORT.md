# G9-SIGNING-REPORT

日期：2026-12-07。

## 证书检查

| 项 | 结果 |
|---|---|
| 当前用户证书库（Cert:\CurrentUser\My） | **0 张证书** |
| 本机信任根中代码签名证书 | 无自定义信任根导入 |
| PE 证书表（数据目录[4]） | Helper RVA=0 size=0 → **无 Authenticode 签名** |
| provenance.trust | `file-hash-only`（如实声明） |

## 签名准备度

| 项 | 状态 |
|---|---|
| signtool 脚本 | `docs/G7-CODE-SIGNING-READINESS.md` §CI/CD——脚本草案就绪 |
| SHA-256 摘要 + RFC3161 时间戳 | 方案已定义（`/fd SHA256 /td SHA256 /tr <TSA>`） |
| 签名后验证 | `signtool verify /pa /all` + `Get-AuthenticodeSignature` 方案已定义 |
| 证书轮换/失效 | 双证书并行 + Supervisor 信任清单双哈希——方案已定义 |
| 确定性构建兼容 | **兼容**：签名发生在 build-host.ps1 的 MVID pin 之后，Authenticode 签名附加在 PE 末尾，不改变已验证的确定性字节序列 |

## 实际签名结果

**未执行**（无证书）。**BLOCKED——需采购 OV/EV 代码签名证书。**

## 发布包身份验证（无签名替代方案，当前）

| 层 | 验证 |
|---|---|
| Helper SHA-256 | metadata 声明=实测一致 |
| provenance | 源文件哈希→构建输入 |
| 确定性构建 | 同源同字节 |
| ZIP | 33 entries，SHA-256 实测=pack 输出 |
| Supervisor | 运行时 SHA-256+PE/CLR 校验 |

这套 file-hash-only 信任链是当前无证书条件下的最大可验证完整性——**不等同于**签名（无法证明发布者身份、无法抵御同用户替换），README/audit 如实声明。
