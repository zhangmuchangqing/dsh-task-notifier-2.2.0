# G7-DETERMINISTIC-BUILD-REPORT

日期：2026-12-06。**结论：确定性构建已实现并验证（三次构建字节一致）。**

## 根因（实测定位）

两次编译逐字节对比，差异恰好集中在两个元数据字段：

1. **COFF TimeDateStamp**（文件偏移 0x88 = PE 头+8）：构建墙钟时刻（实测一次差 1 字节即为秒进位）。
2. **MVID**（CLI 元数据 `#GUID` 流首 GUID，16 字节，偏移随源码变化——本次 0xC6E8，早前源为 0xC6F4）：每次编译随机。

框架自带 `csc 14.8.10001.0`（.NET Framework 4.x 最后一代编译器）**没有 `/deterministic` 开关**；其 Roslyn 后继才有。排除法：固定这两个字段后其余 56,304 字节完全一致（本轮 `test/g8-deterministic-verify.mjs`）。

## 实现方案（生产接入）

- 新增 `scripts/pin-helper-mvid.mjs`：解析 PE → 可选头 → 数据目录 14 → CLR 头 → 元数据根 → 流头，**动态定位** `#GUID`（无硬编码偏移），用调用方种子覆写 MVID；同时把 COFF TimeDateStamp 固定为种子低 31 位。
- `scripts/build-host.ps1` 在编译后、哈希前调用：种子 = `SHA-256(按序拼接 "相对路径:文件SHA256" 清单)`，输入即 provenance 同源清单（`host/*.cs`、`build-host.ps1`）。**一个输入同时驱动两个字段**，与 Roslyn `/deterministic`（固定时间戳 + 内容哈希 MVID）同构。
- 语义声明：MVID/时间戳不是代码；CLI 元数据格式对二者无校验和；覆写不改变可执行行为。

## 验证

| 实验 | 结果 |
|---|---|
| `node test/g8-deterministic-verify.mjs`：3 次编译（2 个 temp 目录 + 1 个项目内目录，路径不同） | **三次 SHA-256 完全一致：`DECF8548…`** |
| 生产 `scripts/build-host.ps1` 连续两次 | **两次 Helper SHA-256 完全一致：`E9255060…`**，metadata 同步 |
| 回归 | `npm test` 176/174/0/2、`test:pack` 7/7、native 17/4/10 全部通过（Helper 行为未受影响） |

## 产物身份（确定性构建后）

- Helper：56,320 B，`E9255060836A4F84E5D84B655BC533B15C79D2BE6D2EC063027BF7EC652A8A26`
- ZIP：141,201 B，32 entries，`AEE88744E28BB14B73221DA7B22D12179821B0BFD6CA397AB9D5A789BB1ED82F`

## 边界

- 确定性是"同源同字节"，**不等于**签名或信任根（仍 file-hash-only）。
- ZIP 层：`pack.ps1` 已固定 entry 顺序与 DOS 时间戳（G5 起），因此 ZIP 也确定（本轮两次 pack 哈希一致）。
- 未做：跨机器（不同 .NET Framework 补丁版本 csc）复现声明——本报告限定"同机构建确定性"。
