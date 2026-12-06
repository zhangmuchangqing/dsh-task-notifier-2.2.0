# HELPER-IDENTITY-REPORT

日期：2026-12-06。

## 身份链（本轮实测）

| 对象 | 值 | 核验 |
|---|---|---|
| 源码 `host/NotifierHost.cs` | SHA-256 见 metadata provenance | metadata `provenance.sources` 与当前文件一致（本轮实测 3/3 匹配） |
| 源码 `host/WindowProbe.cs` | 同上 | 一致 |
| `scripts/build-host.ps1` | 同上 | 一致 |
| Helper | 56,320 B，`1FE279E5FA3C2B160A2BAB558C5B0236DA626A8465FAC8A1AABD98EAB6550BFA` | metadata `sha256` 相等 |
| ZIP 内 Helper | 同上 hash | 与外部 Helper 及 metadata 三方一致（本轮解包读取实测） |
| ZIP | `dist/dsh-task-notifier-2.2.0.zip`，140,942 B，32 entries，`3C20CEDE4D8DB0AB2BCDA5DFC0C9764FFBDA9628F584BF892D3263BDDDCD19F6` | `pack.ps1` 自检 + 独立解包核对 |
| 协议 | 3–3 | metadata + `helper-supervisor.js:13-14` |
| 架构 | anycpu | metadata + PE/CLR 校验 |

## 整改前身份（保全）

`test-results/pre-remediation-baseline-7B5F4F74/` 保留：旧 ZIP `7B5F4F74…`（136,880 B）、旧 Helper `A4994080…`（56,320 B）、旧 metadata `F423B10B…`。旧产物未被覆盖。

## 构建环境与命令

- `pwsh -File scripts/build-host.ps1`（PowerShell 7.7.0）
- 编译器：`%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe`，`/target:winexe /optimize+ /warnaserror+`，C# 5 / .NET Framework 4.x，AnyCPU
- 打包：`pwsh -File scripts/pack.ps1`（固定 DOS 时间戳与稳定次序）

## 真实缺口

1. **构建不可复现**：连续两次编译同一源码得到不同字节（`8834F7F328F8D612…` 与 `1FE279E5FA3C2B16…`），因为 `csc` 未固定 `MVID`/PE 时间戳（需要 `/deterministic` 或后处理，本机 csc 版本不支持）。因此 metadata 里的哈希只能证明"这一次构建的字节"，不能证明"任何一次构建都得到这些字节"。
2. **无签名**：`provenance.trust = file-hash-only`，不提供发布者身份或信任根。
3. **无 Git 提交绑定**（整改前）；本轮已建立本地 Git 基线（见仓库 `git log`），但该仓库仅存在于本机工作副本。
4. 历史文档曾记载 `EA08…/54,784 B` 与 `A499…/56,320 B`，均非当前字节；已在 `IMPLEMENTATION-STATUS.md` 顶部以"当前身份"节澄清，历史小节按原文保留。
