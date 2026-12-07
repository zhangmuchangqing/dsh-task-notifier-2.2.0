# G11-AUTHENTICODE-REPORT

日期：2026-12-07。

| 检查 | 结果 |
|---|---|
| 证书库 | **0 张**（CurrentUser\My 与 LocalMachine\My 均无 HasPrivateKey 项） |
| signtool | **未安装** |
| PE 证书表 | Helper RVA=0 size=0 → **无签名** |
| provenance.trust | `file-hash-only`（如实声明） |

**Authenticode = BLOCKED。** 需采购 OV/EV 证书并安装 signtool。方案与脚本见 `G7-CODE-SIGNING-READINESS.md`。
